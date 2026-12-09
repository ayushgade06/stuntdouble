# aebd: demo AEB ECU (system under test)

`aebd` is a small automatic-emergency-braking controller that runs as an ordinary QNX 8.0 process. It is the
proof target for StuntDouble. It opens `/dev/can0` and `/dev/imu0` (aliases that `sdd -a` attaches to
`/dev/stuntdouble/*`), waits in `select()` until data arrives or its next 20 ms period starts, and writes
brake frames. It does not know it is being tested. By default it runs SCHED_FIFO priority 40. If sdd spawned
it with an explicit FIFO priority, it keeps that one; `-p` overrides both.

| | |
|---|---|
| Inputs | radar `0x120`: distance cm u16 LE, rel_speed cm/s i16 LE, alive counter u8. Wheel `0x130`: speed 0.01 km/h u16 LE. IMU ax (logged only) |
| Logic | TTC = distance / closing speed. TTC < 2.0 s → brake 0.4. TTC < 1.2 s → brake 1.0 |
| Output | brake `0x220`: u8, 1/250 per bit, every 20 ms |
| Safety (fixed build) | if the radar alive counter has not advanced for more than 60 ms, it uses a conservative estimate (last TTC minus elapsed time) and pre-brakes at 0.4 or more |

All control logic is in `aebd_logic.c`. The host simulator compiles the same file, so a take run on the host
and a take run on QNX execute the same code.

```
aebd [-c /dev/can0] [-i /dev/imu0] [-p prio]
```

Build (QNX SDP 8.0): `scripts/build-target.sh` produces `aebd` and `aebd-bug`.

## Planted bug: disclosure

**`aebd-bug` contains a deliberately planted defect for the demo.** It is the same source built with
`-DAEBD_BUG_STALE_RADAR` (logic variant 1). The buggy build trusts the last radar value whatever its age. If
the radar freezes (a STUCK stunt on `0x120`, so the alive counter stops) or drops out, `aebd-bug` keeps
computing TTC from stale data and brakes late or not at all. The fixed build detects the stale data and
pre-brakes.

The bug is latent. With an un-faulted reel, both builds pass every requirement (R1–R4 in
`scenes/specs/aebd.md`).

**The Stunt Coordinator (the AI agent) is never told about this bug.** It receives only the requirement spec
(`scenes/specs/aebd.md`) and the stunt catalog. It never sees this README, the source, or the build flag.
Whatever failure it finds, it finds by running takes against the binary. Verdicts come from the on-target
oracle, never from the model.
