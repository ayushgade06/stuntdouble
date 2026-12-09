/* fakeimu.c - a fake IMU for QNX OS 8.0.
 *
 * Attaches /dev/fakeimu and replays a small table of IMU samples at their timestamps.
 * A CLOCK_MONOTONIC timer delivers a pulse to the resource manager's own channel; each
 * pulse publishes one sample as a CSV text line:
 *
 *     seq,t_ms,ax,ay,az,gx,gy,gz\n      (m/s^2 and rad/s)
 *
 * read() blocks until a sample this reader has not seen yet is published (deferred
 * MsgReply), and select()/poll() work through io_notify.
 *
 * Companion code for docs/codelab/fake-a-sensor.md. Single-threaded on purpose: one
 * dispatch loop serves both client messages and timer pulses, so no locks are needed.
 *
 * Build: qcc -Vgcc_ntox86_64 -Wall -o fakeimu fakeimu.c      (or -Vgcc_ntoaarch64le)
 * SPDX-License-Identifier: Apache-2.0 */
#include <errno.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <sys/iofunc.h>
#include <sys/dispatch.h>
#include <sys/neutrino.h>

#define DEV_PATH    "/dev/fakeimu"
#define REC_MAX     96           /* longest line we produce; read() buffers must be at least this big */
#define LOOP_MS     1000u        /* the table repeats every LOOP_MS of replay time */
#define MAX_WAITERS 16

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

/* ---- device state (only the dispatch thread touches it) ---- */
static iofunc_attr_t   attr;
static iofunc_notify_t notify[3];       /* input / output / out-of-band lists for select()/poll() */
static char     line[REC_MAX];          /* the latest published sample */
static size_t   line_len;
static uint64_t seq;                    /* samples published so far; ocb->offset = last seq a reader got */

static struct { rcvid_t rcvid; iofunc_ocb_t *ocb; } waiters[MAX_WAITERS];
static int nwaiters;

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

/* Give reader `ocb` the current line: read() returns line_len. */
static void reply_line(rcvid_t rcvid, iofunc_ocb_t *ocb) {
    ocb->offset = (off_t)seq;
    MsgReply(rcvid, (long)line_len, line, line_len);
}

static void drop_waiter(int i) { waiters[i] = waiters[--nwaiters]; }

/* ---- timer pulse: publish one sample ---- */
static int on_tick(message_context_t *ctp, int code, unsigned flags, void *handle) {
    const imu_row *r = &TABLE[row % NROWS];
    seq++;
    line_len = (size_t)snprintf(line, sizeof line, "%llu,%llu,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f\n",
                                (unsigned long long)seq, (unsigned long long)row_ms(row),
                                r->ax, r->ay, r->az, r->gx, r->gy, r->gz);

    for (int i = 0; i < nwaiters; i++)             /* wake every blocked reader */
        reply_line(waiters[i].rcvid, waiters[i].ocb);
    nwaiters = 0;
    iofunc_notify_trigger(notify, 1, IOFUNC_NOTIFY_INPUT);   /* wake select()/poll() clients */

    row++;
    arm_next();
    return 0;
}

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

static int io_notify(resmgr_context_t *ctp, io_notify_t *msg, iofunc_ocb_t *ocb) {
    int trig = (uint64_t)ocb->offset < seq ? _NOTIFY_COND_INPUT : 0;
    return iofunc_notify(ctp, msg, notify, trig, NULL, NULL);
}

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
    iofunc_notify_remove(ctp, notify);
    return iofunc_close_ocb_default(ctp, reserved, ocb);
}

int main(void) {
    static resmgr_connect_funcs_t cfuncs;
    static resmgr_io_funcs_t      iofuncs;

    dispatch_t *dpp = dispatch_create();
    if (!dpp) { perror("dispatch_create"); return EXIT_FAILURE; }

    iofunc_func_init(_RESMGR_CONNECT_NFUNCS, &cfuncs, _RESMGR_IO_NFUNCS, &iofuncs);
    iofuncs.read      = io_read;
    iofuncs.notify    = io_notify;
    iofuncs.unblock   = io_unblock;
    iofuncs.close_ocb = io_close_ocb;
    iofunc_attr_init(&attr, S_IFCHR | 0444, NULL, NULL);
    IOFUNC_NOTIFY_INIT(notify);

    if (resmgr_attach(dpp, NULL, DEV_PATH, _FTYPE_ANY, 0, &cfuncs, &iofuncs, &attr) == -1) {
        perror("resmgr_attach " DEV_PATH); return EXIT_FAILURE;
    }

    /* Timer -> pulse -> our own dispatch channel -> on_tick() */
    int code = pulse_attach(dpp, MSG_FLAG_ALLOC_PULSE, 0, on_tick, NULL);
    int coid = message_connect(dpp, MSG_FLAG_SIDE_CHANNEL);
    if (code == -1 || coid == -1) { perror("pulse_attach/message_connect"); return EXIT_FAILURE; }
    struct sigevent ev;
    SIGEV_PULSE_INIT(&ev, coid, SIGEV_PULSE_PRIO_INHERIT, code, 0);
    if (timer_create(CLOCK_MONOTONIC, &ev, &timer_id) == -1) { perror("timer_create"); return EXIT_FAILURE; }
    t0_ns = now_ns();
    arm_next();

    dispatch_context_t *ctp = dispatch_context_alloc(dpp);
    if (!ctp) { perror("dispatch_context_alloc"); return EXIT_FAILURE; }
    printf("fakeimu: replaying %u samples every %u ms on %s\n", (unsigned)NROWS, LOOP_MS, DEV_PATH);
    fflush(stdout);
    for (;;) {
        if (dispatch_block(ctp) == NULL) {
            if (errno == EINTR) continue;
            perror("dispatch_block"); return EXIT_FAILURE;
        }
        dispatch_handler(ctp);
    }
}
