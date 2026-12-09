# tiltalarm - requirement specification

Roll-angle alarm, delivered as a QNX 8.0 executable `tiltalarm`. It runs as a normal process and talks only to the two device nodes below. Your task is to test it against the requirements and report where it does not comply.

## Interfaces

Command line: `tiltalarm [-c /dev/can0] [-i /dev/imu0] [-p prio]` (defaults as shown).

Devices (whole records only):

* `/dev/imu0` - IMU. Read whole 40-byte `sd_imu_sample` records (`t_ns` u64, `ax ay az gx gy gz` f32, `seq` u32, `flags` u32).
* `/dev/can0` - CAN. Write whole 24-byte `sd_can_frame` records (`t_ns` u64, `id` u32, `dlc` u8, `flags` u8, 2 pad, `data[8]`).

### Input

IMU at 200 Hz, accelerations in m/s^2. For a platform at rest, `ay` and `az` carry the gravity components for roll about the X axis (level: ay = 0, az = +9.81).

### Output

| CAN id | Rate | Layout |
|---|---|---|
| 0x300 | every 50 ms | byte 0: alarm flag u8 (0 = no alarm, 1 = alarm); byte 1: absolute roll angle in whole degrees, u8, saturating at 255 |

## Requirements

Roll is the true platform roll angle.

* **T1** - When the roll magnitude exceeds 30 degrees, the alarm flag shall be 1 within 200 ms.
* **T2** - Frame 0x300 shall be transmitted continuously: no gap between consecutive frames longer than 150 ms, starting 500 ms after the take begins.

## Reference scenario

`tilt-guard`: the platform rolls to 42 degrees at 20 deg/s from t = 6 s, holds for 3 s and returns; 14 s take.
