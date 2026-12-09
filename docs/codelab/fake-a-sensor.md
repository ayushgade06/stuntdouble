id: fake-a-sensor
title: Fake a sensor: write a QNX 8.0 resource manager that replays IMU data with timer pulses
summary: Build /dev/fakeimu, a single-file resource manager that replays recorded IMU samples on time, blocks readers until the next sample is due, and supports select()/poll().
categories: Drivers & Resource Managers, Testing
tags: intermediate
platforms: QEMU
published: 2026-12-09
status: draft
authors: StuntDouble team
feedback_link: https://github.com/qnx/codelabs/issues

# Fake a sensor: write a QNX 8.0 resource manager that replays IMU data with timer pulses

## Overview

Duration: 3:00

> aside negative
>
> **Honesty note.** This codelab was written against the QNX SDP 8.0 documentation without access to an SDP, so
> the code has not been compiled or run by the authors. Every API was checked against the 8.0 reference
> pages; the few points we could not confirm are listed in [Verification notes](#verification-notes). The
> expected output shown is what the program prints; verify it on your target. We show no timing numbers:
> measure them yourself.

Your application reads an IMU from `/dev/imu0`. You want to test it against a recorded drive, or a tilt you
can't safely reproduce, without the board. On QNX this is easy: a **resource manager** is an ordinary process
that owns a path. If you own `/dev/fakeimu`, your application's `open()`, `read()` and `select()` calls become
messages to your process, and you decide what to answer and when.

In this codelab you build `fakeimu`, about 200 lines of C in one file. It:

- attaches `/dev/fakeimu` and uses the `iofunc` defaults for everything it doesn't care about,
- replays a table of IMU samples at their recorded timestamps, driven by a `CLOCK_MONOTONIC` timer that
  delivers a **pulse**,
- makes `read()` **block** until the next sample is due, by keeping the client's receive ID and calling
  `MsgReply()` later,
- handles Ctrl-C on a blocked reader, and supports `select()`/`poll()`.

You'll also write a small client, a tilt monitor, that can't tell the device is fake.

### What you'll learn

- The resource manager skeleton: `dispatch_create()`, `iofunc_func_init()`, `iofunc_attr_init()`,
  `resmgr_attach()`, and the dispatch loop
- Pulses from a timer to your own dispatch channel: `pulse_attach()`, `message_connect()`,
  `SIGEV_PULSE_INIT()`, `timer_create()`, `timer_settime(TIMER_ABSTIME)`
- Deferred replies: `_RESMGR_NOREPLY` now, `MsgReply()` later
- Unblock and close handling: `io_unblock`, `io_close_ocb`, `MsgError()`
- `select()`/`poll()` support: `io_notify`, `iofunc_notify()`, `iofunc_notify_trigger()`

### What you'll need

- QNX SDP 8.0 on a Linux host (a free [non-commercial license](https://www.qnx.com/products/everywhere/)
  works), with `qcc` and `mkqnximage`
- A QNX 8.0 target. This codelab uses an x86_64 QEMU image built with `mkqnximage`. A Raspberry Pi or an
  aarch64 image works too; only the compiler variant changes.
- Basic C and a terminal. You don't need prior resource manager experience.

The finished server is in [`fakeimu.c`](./fakeimu.c), next to this file.

---

## How it fits together

Duration: 4:00

```
   imu_client / cat                     fakeimu (one thread)
   ----------------                     ------------------------------------------------
   read(fd, buf, 96)  --- _IO_READ --->  io_read():  new sample?  yes -> MsgReply() now
        |                                            no  -> remember rcvid, return
        | (REPLY-blocked)                                   _RESMGR_NOREPLY
        |                                                          |
        |                               timer (CLOCK_MONOTONIC, absolute) fires
        |                                   |  SIGEV_PULSE to our own channel
        |                                   v
        |                               on_tick(): publish the next row of the table,
   read() returns  <---- MsgReply() ---  reply to every parked reader,
   one CSV line                          wake select()/poll() clients, arm the timer again
```

Three QNX ideas carry the whole design:

1. **`read()` is a message.** The C library turns `read()` into an `_IO_READ` message sent with
   `MsgSend()`. The client stays REPLY-blocked until the server replies. Nothing forces the server to reply
   right away.
2. **A pulse is a tiny, non-blocking message.** A timer can deliver one to any channel, including the one your
   resource manager already listens on. One `dispatch_block()` loop then serves both clients and the clock,
   so no threads and no locks are needed.
3. **Absolute timers don't drift.** Each sample is scheduled at `t0 + timestamp`, not "100 ms after the last
   one", so a late wakeup doesn't push back every later sample.

Each sample is one CSV text line, so you can test with `cat`:

```
seq,t_ms,ax,ay,az,gx,gy,gz          (m/s^2, rad/s; t_ms = replay time of the sample)
```

---

## Set up the target and a build loop

Duration: 6:00

1. Set up the SDP environment on your host. The path depends on where you installed the SDP:

    ```bash
    source ~/qnx800/qnxsdp-env.sh
    ```

2. Build and boot an x86_64 QEMU image in its own directory:

    ```bash
    mkdir -p ~/fakeimu-vm && cd ~/fakeimu-vm
    mkqnximage --type=qemu --arch=x86_64 --ssh-ident=$HOME/.ssh/id_ed25519.pub --build
    mkqnximage --run=-h          # headless, in the background
    export TARGET=$(mkqnximage --getip)
    ssh root@$TARGET uname -a
    ```

    Without `--ssh-ident`, log in as `root` with password `root`. `/data` is a read-write partition in
    `mkqnximage` images, so we copy binaries there.

3. Make a work directory on the host:

    ```bash
    mkdir -p ~/fakeimu && cd ~/fakeimu
    ```

You'll use the same three commands after every step:

```bash
qcc -Vgcc_ntox86_64 -Wall -o fakeimu fakeimu.c      # build
scp fakeimu root@$TARGET:/data/                       # copy
ssh -t root@$TARGET /data/fakeimu                     # run (Ctrl-C stops it)
```

For an aarch64 target (Raspberry Pi 4/5, or `mkqnximage --type=qemu --arch=aarch64le`), only the variant
changes:

```bash
qcc -Vgcc_ntoaarch64le -Wall -o fakeimu fakeimu.c
```

> aside positive
>
> Use two ssh sessions to the target: one runs `fakeimu`, the other runs the clients. Attaching under `/dev`
> needs the `PROCMGR_AID_PATHSPACE` ability, which `root` has.

---

## Step 1: Attach /dev/fakeimu

Duration: 5:00

Start with a resource manager that does nothing but exist. Create `fakeimu.c`:

```c
#include <errno.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <sys/iofunc.h>
#include <sys/dispatch.h>
#include <sys/neutrino.h>

#define DEV_PATH "/dev/fakeimu"

static iofunc_attr_t attr;              /* one attribute structure = one device */

int main(void) {
    static resmgr_connect_funcs_t cfuncs;
    static resmgr_io_funcs_t      iofuncs;

    dispatch_t *dpp = dispatch_create();
    if (!dpp) { perror("dispatch_create"); return EXIT_FAILURE; }

    iofunc_func_init(_RESMGR_CONNECT_NFUNCS, &cfuncs, _RESMGR_IO_NFUNCS, &iofuncs);
    iofunc_attr_init(&attr, S_IFCHR | 0444, NULL, NULL);

    if (resmgr_attach(dpp, NULL, DEV_PATH, _FTYPE_ANY, 0, &cfuncs, &iofuncs, &attr) == -1) {
        perror("resmgr_attach " DEV_PATH); return EXIT_FAILURE;
    }

    /* (step 2 adds the timer here) */

    dispatch_context_t *ctp = dispatch_context_alloc(dpp);
    if (!ctp) { perror("dispatch_context_alloc"); return EXIT_FAILURE; }
    printf("fakeimu: attached %s\n", DEV_PATH);
    fflush(stdout);
    for (;;) {
        if (dispatch_block(ctp) == NULL) {
            if (errno == EINTR) continue;
            perror("dispatch_block"); return EXIT_FAILURE;
        }
        dispatch_handler(ctp);
    }
}
```

What each call does:

- `dispatch_create()` makes the dispatch handle. Its channel is where all messages for our path arrive.
- `iofunc_func_init()` fills the connect and I/O tables with the `iofunc_*_default` handlers, so `open`,
  `stat`, `close` and the rest already work. Later steps replace single entries.
- `iofunc_attr_init()` describes the device: a read-only character device (`S_IFCHR | 0444`).
- `resmgr_attach()` registers `/dev/fakeimu` with the process manager. Passing `NULL` for the
  `resmgr_attr_t` takes the defaults.
- `dispatch_context_alloc()` must come after the attach calls; it fails if nothing is attached yet.
  `dispatch_block()` waits for a message or pulse, and `dispatch_handler()` routes it to the right handler.

Build, copy and run it. Then, in the second session:

```bash
ls -l /dev/fakeimu
cat /dev/fakeimu; echo "cat exited with $?"
```

Expected output, in the `fakeimu` session:

```
fakeimu: attached /dev/fakeimu
```

In the second session, `ls` lists `/dev/fakeimu` as a character device (`cr--r--r--`), owned by root.
`cat` prints nothing and exits right away with status 0: the default read handler reports end of file. You
now own a path. Stop `fakeimu` with Ctrl-C; the path goes away with the process.

---

## Step 2: Replay a table with timer pulses

Duration: 6:00

Now give the device a clock. Add this above `main()`:

```c
#define REC_MAX     96           /* longest line we produce; read() buffers must be at least this big */
#define LOOP_MS     1000u        /* the table repeats every LOOP_MS of replay time */

/* ---- the recording: one tilt-and-back manoeuvre (timestamps need not be uniform) ---- */
typedef struct { unsigned t_ms; float ax, ay, az, gx, gy, gz; } imu_row;

static const imu_row TABLE[] = {
    /* t_ms    ax     ay     az     gx     gy     gz  */
    {   0,  0.00f, 0.00f, 9.81f, 0.00f,  0.00f, 0.00f },
    { 100,  0.05f, 0.01f, 9.81f, 0.00f,  0.01f, 0.00f },
    { 200,  0.85f, 0.02f, 9.77f, 0.00f,  0.35f, 0.00f },
    { 300,  2.50f, 0.03f, 9.48f, 0.00f,  0.60f, 0.00f },
    { 350,  3.40f, 0.02f, 9.20f, 0.00f,  0.55f, 0.00f },
    { 400,  4.90f, 0.01f, 8.50f, 0.00f,  0.40f, 0.00f },
    { 500,  4.91f, 0.00f, 8.49f, 0.00f,  0.00f, 0.00f },
    { 600,  3.20f, 0.00f, 9.27f, 0.00f, -0.45f, 0.00f },
    { 800,  0.40f, 0.00f, 9.80f, 0.00f, -0.30f, 0.00f },
    { 900,  0.00f, 0.00f, 9.81f, 0.00f,  0.00f, 0.00f },
};
#define NROWS (sizeof TABLE / sizeof TABLE[0])

static char     line[REC_MAX];          /* the latest published sample */
static size_t   line_len;
static uint64_t seq;                    /* samples published so far */

static timer_t  timer_id;
static uint64_t t0_ns;                  /* CLOCK_MONOTONIC time of replay time 0 */
static uint64_t row;                    /* next row to publish, counting across loops */

static uint64_t now_ns(void) {
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (uint64_t)ts.tv_sec * 1000000000ull + (uint64_t)ts.tv_nsec;
}

/* Replay time of a row, in ms since start: loop number * LOOP_MS + the row's own timestamp. */
static uint64_t row_ms(uint64_t r) { return (r / NROWS) * LOOP_MS + TABLE[r % NROWS].t_ms; }

/* Arm the one-shot timer for the next row at an ABSOLUTE time, so lateness never accumulates. */
static void arm_next(void) {
    uint64_t due = t0_ns + row_ms(row) * 1000000ull;
    struct itimerspec it;
    memset(&it, 0, sizeof it);
    it.it_value.tv_sec  = (time_t)(due / 1000000000ull);
    it.it_value.tv_nsec = (long)(due % 1000000000ull);
    if (timer_settime(timer_id, TIMER_ABSTIME, &it, NULL) == -1) perror("timer_settime");
}

/* ---- timer pulse: publish one sample ---- */
static int on_tick(message_context_t *ctp, int code, unsigned flags, void *handle) {
    const imu_row *r = &TABLE[row % NROWS];
    seq++;
    line_len = (size_t)snprintf(line, sizeof line, "%llu,%llu,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f\n",
                                (unsigned long long)seq, (unsigned long long)row_ms(row),
                                r->ax, r->ay, r->az, r->gx, r->gy, r->gz);
    fputs(line, stdout); fflush(stdout);           /* step 2 only: step 3 replaces this line */

    row++;
    arm_next();
    return 0;
}
```

Then, in `main()`, replace the `/* (step 2 adds the timer here) */` comment with:

```c
    /* Timer -> pulse -> our own dispatch channel -> on_tick() */
    int code = pulse_attach(dpp, MSG_FLAG_ALLOC_PULSE, 0, on_tick, NULL);
    int coid = message_connect(dpp, MSG_FLAG_SIDE_CHANNEL);
    if (code == -1 || coid == -1) { perror("pulse_attach/message_connect"); return EXIT_FAILURE; }
    struct sigevent ev;
    SIGEV_PULSE_INIT(&ev, coid, SIGEV_PULSE_PRIO_INHERIT, code, 0);
    if (timer_create(CLOCK_MONOTONIC, &ev, &timer_id) == -1) { perror("timer_create"); return EXIT_FAILURE; }
    t0_ns = now_ns();
    arm_next();
```

and change the banner `printf` to:

```c
    printf("fakeimu: replaying %u samples every %u ms on %s\n", (unsigned)NROWS, LOOP_MS, DEV_PATH);
```

How the pulse finds its way home:

- `pulse_attach(..., MSG_FLAG_ALLOC_PULSE, ...)` reserves an unused pulse code in the
  `_PULSE_CODE_MINAVAIL`..`_PULSE_CODE_MAXAVAIL` range and makes `dispatch_handler()` call `on_tick()`
  whenever a pulse with that code arrives.
- `message_connect(dpp, MSG_FLAG_SIDE_CHANNEL)` gives us a connection ID to our **own** dispatch channel. The
  side-channel flag keeps it out of the file-descriptor range.
- `SIGEV_PULSE_INIT()` builds a `struct sigevent` that says "send pulse `code` on `coid`".
  `SIGEV_PULSE_PRIO_INHERIT` delivers it at the process's initial priority.
- `timer_create(CLOCK_MONOTONIC, ...)` makes a timer that delivers that event. `CLOCK_MONOTONIC` can't be
  set back, unlike `CLOCK_REALTIME`. In QNX 8.0 a `sigevent` must usually be registered before use
  (`MsgRegisterEvent()`), but the `timer_create()` reference states that its event doesn't need to be.
- `arm_next()` uses `TIMER_ABSTIME` with `it_interval` left at zero: a one-shot timer at an absolute
  deadline. The table's timestamps aren't uniform (note the 350 ms and 800 ms rows), so a periodic timer
  wouldn't do.

Build, copy and run. Expected output (the values come straight from the table; one line per sample, at the
sample's replay time):

```
fakeimu: replaying 10 samples every 1000 ms on /dev/fakeimu
1,0,0.000,0.000,9.810,0.000,0.000,0.000
2,100,0.050,0.010,9.810,0.000,0.010,0.000
3,200,0.850,0.020,9.770,0.000,0.350,0.000
4,300,2.500,0.030,9.480,0.000,0.600,0.000
5,350,3.400,0.020,9.200,0.000,0.550,0.000
6,400,4.900,0.010,8.500,0.000,0.400,0.000
7,500,4.910,0.000,8.490,0.000,0.000,0.000
8,600,3.200,0.000,9.270,0.000,-0.450,0.000
9,800,0.400,0.000,9.800,0.000,-0.300,0.000
10,900,0.000,0.000,9.810,0.000,0.000,0.000
11,1000,0.000,0.000,9.810,0.000,0.000,0.000
...
```

Watch the rhythm: lines 4 and 5 arrive close together, and there's a pause before line 9.

> aside positive
>
> How precisely the pulse arrives depends on the system clock tick: by default a timer expires on a tick
> boundary. StuntDouble's `sdd` asks for a high-resolution timer by setting a `TIMER_TOLERANCE` below the
> tick with `timer_settime()`, which needs the `PROCMGR_AID_HIGH_RESOLUTION_TIMER` ability. Measure before
> you tune.

---

## Step 3: Block the reader until a sample is due

Duration: 7:00

This is the core trick. When a reader has already seen the latest sample, we **don't reply**. We store its
receive ID (`rcvid`) and return `_RESMGR_NOREPLY`. The client stays REPLY-blocked in `read()` until
`on_tick()` replies.

To know what each reader has seen, we use the `offset` field of its OCB (the per-open state that the
`iofunc` layer already keeps): it holds the `seq` of the last sample that reader got. A reader that falls
behind gets the newest sample, like a real sensor register (latest-value semantics).

Add above `on_tick()`:

```c
#define MAX_WAITERS 16

static struct { rcvid_t rcvid; iofunc_ocb_t *ocb; } waiters[MAX_WAITERS];
static int nwaiters;

/* Give reader `ocb` the current line: read() returns line_len. */
static void reply_line(rcvid_t rcvid, iofunc_ocb_t *ocb) {
    ocb->offset = (off_t)seq;
    MsgReply(rcvid, (long)line_len, line, line_len);
}

static void drop_waiter(int i) { waiters[i] = waiters[--nwaiters]; }
```

In `on_tick()`, replace the `fputs(...)` line with:

```c
    for (int i = 0; i < nwaiters; i++)             /* wake every blocked reader */
        reply_line(waiters[i].rcvid, waiters[i].ocb);
    nwaiters = 0;
```

Add the read handler after `on_tick()`:

```c
/* ---- I/O handlers ---- */
static int io_read(resmgr_context_t *ctp, io_read_t *msg, iofunc_ocb_t *ocb) {
    int nonblock = 0, st;
    if ((st = iofunc_read_verify(ctp, msg, ocb, &nonblock)) != EOK) return st;
    if ((msg->i.xtype & _IO_XTYPE_MASK) != _IO_XTYPE_NONE) return ENOSYS;
    if (msg->i.nbytes < REC_MAX) return EINVAL;    /* we only ever return whole lines */

    if ((uint64_t)ocb->offset < seq) {             /* there is a sample this reader hasn't seen */
        reply_line(ctp->rcvid, ocb);
        return _RESMGR_NOREPLY;                    /* we replied ourselves */
    }
    if (nonblock) return EAGAIN;
    if (nwaiters == MAX_WAITERS) return EBUSY;
    waiters[nwaiters].rcvid = ctp->rcvid;          /* park the client: it stays REPLY-blocked */
    waiters[nwaiters].ocb = ocb;
    nwaiters++;
    return _RESMGR_NOREPLY;
}
```

and hook it up in `main()`, right after `iofunc_func_init()`:

```c
    iofuncs.read      = io_read;
```

Walk through `io_read()`:

- `iofunc_read_verify()` checks the client opened the device for reading, and sets `nonblock` to
  `O_NONBLOCK` if the client doesn't want to wait.
- We only serve plain reads (`_IO_XTYPE_NONE`), and only into buffers that can hold a whole line. A sensor
  that returns half a record invites bugs.
- `MsgReply(rcvid, status, buf, len)`: `status` becomes `read()`'s return value, and `buf` is copied straight
  into the client's buffer. Returning `_RESMGR_NOREPLY` tells the library we've handled the reply, now or
  later.
- `O_NONBLOCK` readers get `EAGAIN` instead of waiting, as POSIX expects.

Build, copy and run `fakeimu`. In the second session:

```bash
cat /dev/fakeimu
```

Expected output: the first line arrives at once (the reader hasn't seen the current sample yet), then one
line per sample, at the table's rhythm. Your `seq` and `t_ms` values depend on when you start `cat`; the
sensor columns repeat every 10 lines:

```
41,4000,0.000,0.000,9.810,0.000,0.000,0.000
42,4100,0.050,0.010,9.810,0.000,0.010,0.000
43,4200,0.850,0.020,9.770,0.000,0.350,0.000
44,4300,2.500,0.030,9.480,0.000,0.600,0.000
45,4350,3.400,0.020,9.200,0.000,0.550,0.000
...
```

While `cat` waits, look at both processes from a third session:

```bash
pidin -p cat
pidin -p fakeimu
```

Between samples, `cat`'s thread is in the **REPLY** state (waiting for our `MsgReply()`), and `fakeimu`'s
thread is in **RECEIVE** (waiting in `dispatch_block()`). Neither uses CPU while waiting.

Now press Ctrl-C in the `cat` session. `cat` exits, but only once the next sample is published. Step 4
explains why.

---

## Step 4: Let go of readers on Ctrl-C and close

Duration: 4:00

A REPLY-blocked client can't act on a signal until the server replies. The kernel tells the server with an
unblock pulse, and the resource manager library turns it into a call to the `unblock` I/O handler. The default
handler doesn't know about our `waiters[]`, so the client waits for the next tick. With a 100 ms sensor you
barely notice. With a 1 Hz sensor, or a recording that goes silent, Ctrl-C would appear to hang.

Add these two handlers after `io_read()`:

```c
/* A blocked reader got a signal (Ctrl-C) or a timeout: fail its read() with EINTR. */
static int io_unblock(resmgr_context_t *ctp, io_pulse_t *msg, iofunc_ocb_t *ocb) {
    int st = iofunc_unblock_default(ctp, msg, ocb);
    if (st != _RESMGR_DEFAULT) return st;
    for (int i = 0; i < nwaiters; i++)
        if (waiters[i].rcvid == ctp->rcvid) {
            drop_waiter(i);
            MsgError(ctp->rcvid, EINTR);
            break;
        }
    return _RESMGR_NOREPLY;
}

/* Last close of an open file: forget its waiters and notification requests. */
static int io_close_ocb(resmgr_context_t *ctp, void *reserved, iofunc_ocb_t *ocb) {
    for (int i = nwaiters - 1; i >= 0; i--)
        if (waiters[i].ocb == ocb) {
            MsgError(waiters[i].rcvid, EBADF);
            drop_waiter(i);
        }
    return iofunc_close_ocb_default(ctp, reserved, ocb);
}
```

Register them in `main()`:

```c
    iofuncs.unblock   = io_unblock;
    iofuncs.close_ocb = io_close_ocb;
```

Notes:

- `iofunc_unblock_default()` runs first, for generic cases such as clients blocked on file locks. It returns
  `_RESMGR_DEFAULT` when it found nothing to do.
- In the unblock handler, `ctp->rcvid` identifies the blocked client's original request, so we match it
  against our parked receive IDs and fail that `read()` with `EINTR` using `MsgError()`.
- `io_close_ocb()` runs when the last descriptor for an open is closed. Its OCB is about to be freed, so no
  `waiters[]` entry may keep pointing at it.

> aside positive
>
> To see the difference, set `LOOP_MS` to `10000u` before and after this step. The table then goes silent for
> about 9 s after the 900 ms row. Ctrl-C on `cat` during the silence takes effect immediately only with
> `io_unblock` in place.

---

## Step 5: Support select() and poll()

Duration: 3:00

Real sensor clients rarely sit in `read()`. They wait in `select()` or `poll()` on several devices at once.
Both turn into an `_IO_NOTIFY` message. The `iofunc` layer keeps the bookkeeping; you say which conditions
hold now, and you trigger the list when they change.

Add the notification lists next to `attr`:

```c
static iofunc_notify_t notify[3];       /* input / output / out-of-band lists for select()/poll() */
```

Initialize them in `main()`, right after `iofunc_attr_init()`:

```c
    IOFUNC_NOTIFY_INIT(notify);
```

Add the handler after `io_read()`:

```c
static int io_notify(resmgr_context_t *ctp, io_notify_t *msg, iofunc_ocb_t *ocb) {
    int trig = (uint64_t)ocb->offset < seq ? _NOTIFY_COND_INPUT : 0;
    return iofunc_notify(ctp, msg, notify, trig, NULL, NULL);
}
```

Register it with `iofuncs.notify = io_notify;`. In `on_tick()`, right after `nwaiters = 0;`, add:

```c
    iofunc_notify_trigger(notify, 1, IOFUNC_NOTIFY_INPUT);   /* wake select()/poll() clients */
```

and in `io_close_ocb()`, just before the `return`, add:

```c
    iofunc_notify_remove(ctp, notify);
```

- If this reader has an unseen sample, `iofunc_notify()` reports `_NOTIFY_COND_INPUT` and `select()` returns
  at once. Otherwise it arms the client's event on the input list.
- On each new sample, `iofunc_notify_trigger()` delivers the event to every armed client and disarms it.
- `iofunc_notify_remove()` drops a closing client's entries, so no event goes to a stale connection.
- The `iofunc_notify_trigger()` reference asks you to lock the attribute first. Our single dispatch thread
  is the only code that touches the lists, so there is nothing to lock. Add `iofunc_attr_lock()` if you
  move to a thread pool.

Your file is now equivalent to [`fakeimu.c`](./fakeimu.c) (same code, possibly in a different order). Build,
copy, run, and check that `cat` still streams.
The client in the next step exercises `select()`.

---

## Step 6: Write a client that can't tell it's fake

Duration: 5:00

The client is a tilt monitor: it reads samples, computes the pitch angle from gravity, and flags anything
past 20°. It uses `select()` with a timeout, the pattern a real sensor consumer uses to detect a dead sensor.
Create `imu_client.c`:

```c
/* imu_client.c - tilt monitor for /dev/fakeimu */
#include <fcntl.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>
#include <sys/select.h>

#define TILT_DEG 20.0
#define RAD2DEG  57.29577951308232

int main(int argc, char **argv) {
    int n = argc > 1 ? atoi(argv[1]) : 20;          /* samples to print */
    int fd = open("/dev/fakeimu", O_RDONLY);
    if (fd == -1) { perror("open /dev/fakeimu"); return 1; }

    char buf[96 + 1];                                 /* REC_MAX + NUL */
    for (int i = 0; i < n; ) {
        fd_set rf; FD_ZERO(&rf); FD_SET(fd, &rf);
        struct timeval tv = { 2, 0 };
        int r = select(fd + 1, &rf, NULL, NULL, &tv);
        if (r == -1) { perror("select"); return 1; }
        if (r == 0) { printf("no sample for 2 s: sensor dead?\n"); continue; }

        ssize_t k = read(fd, buf, sizeof buf - 1);
        if (k <= 0) { perror("read"); return 1; }
        buf[k] = '\0';
        unsigned long long seq, t_ms;
        float ax, ay, az, gx, gy, gz;
        if (sscanf(buf, "%llu,%llu,%f,%f,%f,%f,%f,%f", &seq, &t_ms, &ax, &ay, &az, &gx, &gy, &gz) != 8) {
            fprintf(stderr, "bad line: %s", buf); continue;
        }
        double tilt = atan2(ax, az) * RAD2DEG;
        printf("seq %5llu  t=%6llu ms  ax=%5.2f az=%5.2f  tilt=%5.1f deg%s\n",
               seq, t_ms, ax, az, tilt, tilt > TILT_DEG ? "  TILT!" : "");
        i++;
    }
    close(fd);
    return 0;
}
```

Build it (it needs the math library) and run it with `fakeimu` running:

```bash
qcc -Vgcc_ntox86_64 -Wall -o imu_client imu_client.c -lm
scp imu_client root@$TARGET:/data/
ssh root@$TARGET /data/imu_client 10
```

Expected output. Your `seq` and `t` values depend on when you start; the `ax`/`az`/`tilt` columns follow the
table in this order:

```
seq    23  t=  2200 ms  ax= 0.85 az= 9.77  tilt=  5.0 deg
seq    24  t=  2300 ms  ax= 2.50 az= 9.48  tilt= 14.8 deg
seq    25  t=  2350 ms  ax= 3.40 az= 9.20  tilt= 20.3 deg  TILT!
seq    26  t=  2400 ms  ax= 4.90 az= 8.50  tilt= 30.0 deg  TILT!
seq    27  t=  2500 ms  ax= 4.91 az= 8.49  tilt= 30.0 deg  TILT!
seq    28  t=  2600 ms  ax= 3.20 az= 9.27  tilt= 19.0 deg
seq    29  t=  2800 ms  ax= 0.40 az= 9.80  tilt=  2.3 deg
seq    30  t=  2900 ms  ax= 0.00 az= 9.81  tilt=  0.0 deg
seq    31  t=  3000 ms  ax= 0.00 az= 9.81  tilt=  0.0 deg
seq    32  t=  3100 ms  ax= 0.05 az= 9.81  tilt=  0.3 deg
```

Now break the sensor on purpose:

- Run two clients at once: each gets every sample, because each open has its own OCB and its own `offset`.
- Make the sensor go quiet: set `LOOP_MS` to `10000u`, rebuild and restart `fakeimu`. After each 900 ms row
  the table is silent for about 9 s, and the client prints `no sample for 2 s: sensor dead?` until the next
  loop starts.
- Edit a row of `TABLE` to make a spike (say `ax = 30.0f`) and check that your consumer reacts the way your
  requirements say it should.

That last bullet is fault injection, and it's what the production version of this idea automates.

---

## Step 7: The production version, StuntDouble's sdd

Duration: 2:00

[StuntDouble](../../README.md) is a hardware-in-the-loop test harness for QNX 8.0 built on exactly this idea.
Its daemon, `sdd` (`target/sdd/`), serves `/dev/stuntdouble/imu0` and `/dev/stuntdouble/can0` (and, with
`-a imu0=/dev/imu0`, your application's real path), so the application under test runs unmodified. Compare
it with what you built:

| This codelab | `sdd` | Why |
|---|---|---|
| One dispatch thread, no locks | Resmgr thread pool plus a dedicated **SCHED_FIFO 60** player thread (`player.c`) on a private channel (`ChannelCreate(_NTO_CHF_PRIVATE)`, `ConnectAttach(..., _NTO_SIDE_CHANNEL, ...)`), waiting in `MsgReceivePulse()` | Replay timing can't wait behind a slow client; pool threads inherit each client's priority |
| Latest-value, `ocb->offset` as cursor | A 4096-record ring per device and a per-reader cursor in an extended OCB (`IOFUNC_OCB_T`, `ocb_calloc`/`ocb_free`), with overrun counting (`dev_ring.c`) | Every reader sees every record; loss is counted, not silent |
| CSV text lines | Fixed 40-byte binary `sd_imu_sample` records, plus a `devctl` (`SD_DCMD_IMU_INFO`, `dev_imu.c`, `sd_dcmd.h`) | Same layout a real driver would expose |
| Hard-coded table | A "reel" recording streamed from the host | Real drives, any length |
| Edit the table to inject a fault | **Stunts** applied below the application: DROP, STUCK, NOISE, BIAS, DELAY, BITFLIP, FLOOD, SKEW, seeded and replayable | Faults the application can't detect as fake |
| You read the output | An **oracle** checks requirements (for example "brake within N ms") against ground truth and reports a verdict | Pass/fail, minimized to the smallest failing scenario |
| Runs as root | Drops abilities with `procmgr_ability()` after attaching paths; optional `secpol` policy | Least privilege |

The same deferred-reply rule holds there: `sdd` never calls `MsgReply()` while holding a lock
(`sd_dev_wake()` in `dev_ring.c`). `target/tests/dev_smoke.c` is an on-target test of the behaviour you built
by hand: blocking reads, `EAGAIN` with `O_NONBLOCK`, `EINVAL` on short buffers, `select()` wakeups, and two
readers each getting every record.

---

## Wrap-up

Duration: 1:00

You built a fake sensor that a QNX application can't tell from a real one:

- a resource manager that owns `/dev/fakeimu` with a few lines of `iofunc` defaults,
- a `CLOCK_MONOTONIC` timer that delivers **pulses** into the same dispatch loop, armed at absolute times so
  the replay doesn't drift,
- **deferred replies**: park the `rcvid`, return `_RESMGR_NOREPLY`, `MsgReply()` when the data is due,
- clean `EINTR` on Ctrl-C through `io_unblock`, and `select()`/`poll()` through `io_notify`.

Ideas to take it further: load the table from a CSV file given on the command line, add a `devctl` that
reports the sample rate, return binary records, or make the replay speed adjustable.

Share what you build on the QNX [Discord](https://discord.gg/Jj4EkkrFTT) or [Reddit](https://www.reddit.com/r/qnx).

### Verification notes

Checked against the QNX SDP 8.0 reference: the prototypes of `resmgr_attach`, `iofunc_func_init`,
`iofunc_attr_init`, `iofunc_read_verify`, `iofunc_notify`, `iofunc_notify_trigger`, `iofunc_notify_remove`,
`iofunc_unblock_default`, `iofunc_close_ocb_default`, `dispatch_create`, `dispatch_context_alloc`,
`dispatch_block`, `dispatch_handler`, `pulse_attach` (incl. `MSG_FLAG_ALLOC_PULSE`), `message_connect`
(`MSG_FLAG_SIDE_CHANNEL`), `MsgReply` (`rcvid_t`), `SIGEV_PULSE_INIT`, `timer_create`; the
`resmgr_io_funcs_t` handler signatures; the `qcc -V` variant names; and the `mkqnximage` options.

Not confirmed on a real target or stated explicitly in the docs:

1. Nothing here has been compiled or run (no SDP was available to the authors).
2. That the read buffer `cat` uses on QNX 8.0 is at least 96 bytes. If `cat` reports `Invalid argument`,
   use `imu_client`.
3. That `ctp->rcvid` in the unblock handler is the blocked client's receive ID. The 8.0 "Handling client
   unblocking" page implies it (`MsgInfo(ctp->rcvid, ...)` checks `_NTO_MI_UNBLOCK_REQ`), and `sdd` relies
   on it too.
4. The default timer granularity and tick size on your image. Check `ClockPeriod()` and measure.
5. Whether `--ssh-ident` wants the public or the private key file. The reference says "identity file"; we
   followed StuntDouble's `image/mkqnximage.md`, which passes the `.pub` file.
6. The exact `ls -l` and `pidin` output layouts, which we describe rather than quote.
7. `MsgRegisterEvent()` is named only in passing (the code doesn't call it); we did not open its 8.0
   reference page.
