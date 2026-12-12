# QNX evidence map

This document lists every QNX OS 8.0 mechanism StuntDouble uses (plan §17.3). For each one it gives the code
location and a command to verify it on a target.

> **Status: compiles with QNX SDP 8.0; target output pending.** The whole tree builds with `qcc` 12.2.0
> against the real QNX 8.0 headers and libraries for x86_64 and aarch64le (see *Build evidence* below).
> None of it has run on QNX yet: no target has been booted. The portable core (`common/`, `sdd/json.c`) is
> unit-tested with host gcc (`make -C target test`). Every "Captured output" cell stays *pending* until
> someone pastes real output from a booted image (`image/mkqnximage.md`).

## Build evidence (2026-12-12)

QNX SDP 8.0 on Windows 11, `qcc` 12.2.0, CMake + Ninja:

```
QNX_HOST=/d/qnx800/host/win64/x86_64 QNX_TARGET=/d/qnx800/target/qnx sh scripts/build-target.sh x86_64 -G Ninja
[34/34] Linking C executable sdd
$ file build-qnx-x86_64/sdd
ELF 64-bit LSB pie executable, x86-64, ... interpreter /usr/lib/ldqnx-64.so.2
$ file build-qnx-aarch64le/sdd
ELF 64-bit LSB pie executable, ARM aarch64, ... interpreter /usr/lib/ldqnx-64.so.2
```

- 0 errors, 2 warnings: `sdd/dev_ring.c:35` (`attr_lock` left zero in `iofunc_funcs_t`, intended) and
  `sdd/player.c:102` (take id may be truncated to 64 bytes).
- Built: `sdd`, `sdctl`, `aebd`, `aebd-bug`, `tiltalarm`, `tiltalarm-bug`, `dev_smoke`.
- `sdd` links `libslog2` and `libsocket.so` from the SDP.
- `secpolcompile -o sdd.bin target/sdd/secpol/sdd.secpol` succeeds (576-byte binary policy).
- On Windows, set the two variables inline as above: sourcing `qnxsdp-env.sh` in Git Bash can fail to export
  them when `PATH` is very long.

Not used, because they are removed or discontinued in QNX 8.0: APS, HAM, PPS, Qnet, io-pkt, ISRs, `/dev/mem`.
Networking uses io-sock.

Line numbers refer to the files as committed with this document. Use `grep -n <function>` if they drift.

## Mechanism → code → how to verify

| # | Mechanism | Code (file:line — function) | How to verify on target | Captured output |
|---|---|---|---|---|
| 1 | Resource-manager framework: `dispatch_create`, `iofunc_func_init`, `iofunc_attr_init`, `resmgr_attach`, thread pool | `sdd/dev_ring.c:133` `sd_dev_init` (iofunc_func_init, iofunc_mount_init, iofunc_attr_init); `sdd/dev_ring.c:158` `sd_dev_attach` (resmgr_attach); `sdd/main.c:89` dispatch_create; `sdd/main.c:94-102` attaches + `-a` aliases (same handle → shared ring); `sdd/main.c:111-124` thread_pool_create/start | `ls -l /dev/stuntdouble /dev/can0 /dev/imu0`; `pidin -p sdd` (pool threads) | pending |
| 1a | OCB and attribute extension (`IOFUNC_OCB_T`/`IOFUNC_ATTR_T` overrides, `iofunc_funcs_t` ocb_calloc/ocb_free on the mount) | `sdd/sdd.h` (struct `sd_ocb`, `sd_dev`); `sdd/dev_ring.c:18` `ocb_calloc`, `:27` `ocb_free`, `:35` `ocb_funcs` | `dev_smoke` "two readers each get every record" | pending |
| 2 | Deferred replies: `_RESMGR_NOREPLY` and later `MsgReply`, never while holding a lock | `sdd/dev_ring.c:51` `io_read` (blocks at :65, immediate reply outside the lock at :70); `sdd/dev_ring.c:173` `sd_dev_wake` (deferred `MsgReply` at :190); `sdd/dev_ring.c:95` `io_unblock` (`MsgError(EINTR)` for signalled clients); called from `sdd/player.c:247-248` | `dev_smoke` "blocking read returned…" (blocks until the take starts); `pidin -p dev_smoke` shows `REPLY` state while blocked | pending |
| 3 | Priority inheritance through message passing | Resmgr pool threads run at the client's priority. The SUT is spawned at FIFO 40 (`sdd/sut.c:38` `sd_sut_spawn`). Device mutexes use the default PI protocol (`sdd/dev_ring.c:151`) | During a take: `pidin -p sdd` shows a pool thread at priority 40 while it serves `aebd`'s read/write; `pidin -p aebd` shows `40f` | pending |
| 4 | Timers delivering pulses: `timer_create(CLOCK_MONOTONIC, SIGEV_PULSE_INIT)`, `TIMER_ABSTIME`, private channel | `sdd/player.c:48` `sd_player_init` (ChannelCreate `_NTO_CHF_PRIVATE` :50, SIGEV_PULSE_INIT :53, timer_create :54, HRT tolerance `TIMER_TOLERANCE` :58); `sdd/player.c:63` `arm_abs` (TIMER_ABSTIME); `sdd/player.c:201` `run_take` (arm at min(next record, fault-engine release, oracle deadline, stunt edge, sig sample, end) :252, `MsgReceivePulse` :263) | `pidin -p sdd` (player thread RECEIVE-blocked on its channel); `hil-smoke.sh timing` lateness numbers | pending |
| 5 | `io_notify` / `iofunc_notify*` for `select()`/`poll()` | `sdd/dev_ring.c:83` `io_notify` (`iofunc_notify` :89); `sdd/dev_ring.c:185` `iofunc_notify_trigger` in `sd_dev_wake`; `sdd/dev_ring.c:110` `iofunc_notify_remove` in `io_close_ocb`; client side `examples/aebd/aebd.c` `select()` loop | `dev_smoke` "select() woke…"; `aebd` brakes in time (`hil-smoke.sh aeb`) | pending |
| 6 | `devctl` (`__DIOF`/`__DION`, `_DEVCTL_DATA`, `iofunc_devctl_default`; unknown → `ENOTTY`) | `sdd/sd_dcmd.h` (SD_DCMD_*); `sdd/dev_ring.c:116` `io_devctl`; `sdd/dev_imu.c:7` `sd_imu_devctl`; `sdd/dev_ctl.c:6` `sd_ctl_devctl`; `sdctl/sdctl.c:20,26` | `sdctl status`; `sdctl abort` during a take → `done` verdict `invalid`; `dev_smoke` "unknown devctl -> ENOTTY" | pending |
| 7 | SCHED_FIFO plus runmask (`ThreadCtl(_NTO_TCTL_RUNMASK_GET_AND_SET)`) | `sdd/player.c:323` `sd_player_start` (FIFO `-P`, default 60); `sdd/player.c:312` runmask pin (`-c cpu`); bridge RR 10 `sdd/bridge.c:288`; reaper RR 10 `sdd/sut.c:115` | `pidin -p sdd` → `sd-player` thread `60f`, `sd-bridge`/`sd-reaper` `10r`; start with `-c 1` and check the runmask with `pidin -p sdd -F "%b %h %r"` (or `pidin -p sdd threads` output, depending on the pidin version) | pending |
| 8 | `procmgr_ability()` privilege drop after init | `sdd/main.c:60` `drop_abilities` (keeps spawn, connection, prot_exec; `PROCMGR_AID_EOL` deny + lock for the rest, :63-66), called at `sdd/main.c:109` after every path attach, the HRT timer and the socket bind | `pidin -p sdd abilities` (or `pidin -p sdd -f A`, depending on the pidin version); an extra `resmgr_attach` after init would fail with `EPERM` | pending |
| 9 | `secpol` policy | `sdd/secpol/sdd.secpol` (types `sdd_t`, `sut_t`; `allow_attach` limited to the five device paths; `default_spawn_type sdd_t sut_t`) | `image/mkqnximage.md` §3b; with the policy on, `sdd -a can0=/dev/evil` logs `resmgr_attach /dev/evil: Operation not permitted` in `slog2info -b stuntdouble` | pending |
| 10 | Buildfile / IFS boot integration | `image/buildfile.snippet` (data-partition files + `post_start` launch), `image/mkqnximage.md`, `image/qemu-run.sh` | Fresh boot → `ls /dev/stuntdouble` without logging in; `sd target ping qemu` | pending |
| 11 | `TraceEvent` user events plus slog2 | `sdd/trace.c:36` `sd_trace` (`TraceEvent(_NTO_TRACE_INSERTUSRSTREVENT, _NTO_TRACE_USERFIRST+code, …)` :40); `sdd/trace.c:14` `sd_log_init` (`slog2_register`, buffer set `stuntdouble` :23). Events: take start `sdd/player.c` `run_take`, stunt on/off `step`, violation `on_violation` :123, take end `run_take` | `tracelogger -n 1 -s 10 &` during a take, then `traceprinter \| grep STUNTDOUBLE` (or open the .kev in the System Profiler); `slog2info -b stuntdouble` | pending |
| 12 | `ClockCycles()` + `SYSPAGE_ENTRY(qtime)->cycles_per_sec` | `sdd/player.c:32` `sd_cyc2ns`, `:41` `now_abs`, anchor at take start `:219`; lateness per released record in `step` (:161-165) → `common/stats.c` (portable histogram) | `done.lateness_us` (p50/p99/max/hist); `slog2info -b stuntdouble` "take … done … lateness" line | pending |
| 13 | `posix_spawn` with sched attributes | `sdd/sut.c:38` `sd_sut_spawn` (`POSIX_SPAWN_SETSCHEDULER\|SETSCHEDPARAM\|SETSIGMASK\|SETSIGDEF`, SCHED_FIFO, prio from `go.sut.prio`, :48-57); reaper `sdd/sut.c:97`; SIGTERM → SIGKILL after 500 ms `sd_sut_stop` :81 | `hil-smoke.sh sut` (pidin shows `40f`; `slay -s SIGSEGV aebd` → verdict `crash`, `signal:SIGSEGV`) | pending |

## Other design points a reviewer may want to check

- **Lock discipline.** The lock order is `g_take.lock` → `sd_dev.lock`. Critical sections only copy
  records. No `MsgReply`/`MsgError` happens while holding a lock (`dev_ring.c` `io_read`, `sd_dev_wake`,
  `io_close_ocb`, `io_unblock`).
- **Overload guard.** If records are released more than 50 ms late for more than 100 consecutive records,
  the verdict is `invalid` (`sdd/player.c:24-25`, check at :164-165).
- **One wire format.** `sdd` emits every event through `common/events.c`, the same formatter as the host
  simulator. The stream hash (`sd_stream_hash_add`, `common/sim.h`) is shared too, so a host-computed
  `stream_sha256` can be compared with the target's.
- **CAN Mode A (dev-can compat via `<sys/can_dcmd.h>`) is not implemented.** Only Mode B (native 24-byte
  frames) exists. The plan left it as an M0 verification item: whether SDP 8.0 ships the header, its struct
  layout, and its path names.

## API decisions verified against the QNX 8.0 documentation

| API | 8.0 doc fact used |
|---|---|
| `iofunc_notify(ctp, msg, nop[3], trig, notifycounts, armed)` | 3-element array (input/output/oband), `trig` = `_NOTIFY_COND_*` |
| `iofunc_notify_trigger(nop, count, index)` | non-strict variant, called from the player thread (no `ctp`) with `IOFUNC_NOTIFY_INPUT` |
| `iofunc_notify_remove(ctp, nop)` | called in `io_close_ocb` |
| `iofunc_read_verify(ctp, msg, iofunc_ocb_t*, int *nonblock)` | `*nonblock` is `O_NONBLOCK` or 0 |
| `resmgr_attach(dpp, attr, path, file_type, flags, cfuncs, iofuncs, handle)` | returns a link id or -1 |
| `MsgReply(rcvid_t, long status, const void*, size_t)` | `rcvid_t` (64-bit in 8.0) stored in the OCB |
| `resmgr_msgget(ctp, buf, size, offset)` | used for CAN TX payloads beyond the header |
| OCB extension | `iofunc_funcs_t { _IOFUNC_NFUNCS, ocb_calloc, ocb_free }` on an `iofunc_mount_t` from `iofunc_mount_init` |
| `procmgr_ability(0, …, PROCMGR_AID_EOL)` | EOL + DENY + LOCK applies to every unlisted, unlocked ability; abilities are kept by name from the 8.0 abilities reference |
| `TraceEvent(_NTO_TRACE_INSERTUSRSTREVENT, event, str)` | event in `_NTO_TRACE_USERFIRST.._NTO_TRACE_USERLAST`; needs no `PROCMGR_AID_TRACE` |
| `slog2_register(config, handles, flags)` + `slog2c` | link `-lslog2` |
| `ThreadCtl(_NTO_TCTL_RUNMASK_GET_AND_SET, unsigned *)` | ≤ 32 CPUs (`_64` variant for more); in 8.0 the runmask must match a scheduler cluster |
| `timer_settime(..., TIMER_TOLERANCE, ...)` | tolerance below the tick → high-resolution timer; needs `PROCMGR_AID_HIGH_RESOLUTION_TIMER`; only on an inactive timer |
| secpol language | `type`, `allow T self:ability {…}`, `allow_attach T path`, `allow A B:channel connect`, `default_spawn_type` |

## Still to confirm on a real SDP (tracked in PROGRESS)

1. ~~The whole tree compiles with `qcc` for x86_64 and aarch64le.~~ **Confirmed 2026-12-12** (Build evidence).
2. ~~Whether `socket()` needs `-lsocket` on 8.0.~~ SDP 8.0 ships `libsocket.so`; CMake finds and links it.
3. `io_unblock` receives the blocked client's rcvid in `ctp->rcvid`. Test: `dev_smoke` interrupted by
   SIGINT returns `EINTR`.
4. The single-CPU runmask matches an 8.0 scheduler cluster. If not, `ThreadCtl` fails with `EINVAL`; this is
   logged, and the player keeps running unpinned.
5. `mkqnximage` snippet file names, `--policy` semantics, the QEMU disk file name and the NIC model.
6. ~~`secpolcompile` accepts `sdd.secpol`~~ (confirmed), and `on -T sdd_t` starts sdd with that type.
