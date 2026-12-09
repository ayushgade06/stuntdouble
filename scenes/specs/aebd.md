# aebd - requirement specification

Automatic emergency braking (AEB) controller, delivered as a QNX 8.0 executable `aebd`. It runs as a normal process and talks only to the two device nodes below. Your task is to test it against the requirements and report where it does not comply.

## Interfaces

Command line: `aebd [-c /dev/can0] [-i /dev/imu0] [-p prio]` (defaults as shown).

Devices (whole records only):

* `/dev/can0` - CAN. Read and write whole 24-byte `sd_can_frame` records (`t_ns` u64, `id` u32, `dlc` u8, `flags` u8, 2 pad, `data[8]`).
* `/dev/imu0` - IMU. Read whole 40-byte `sd_imu_sample` records (`t_ns` u64, `ax ay az gx gy gz` f32, `seq` u32, `flags` u32).

### Inputs

| Source | CAN id | Rate | Layout (little-endian) |
|---|---|---|---|
| Radar | 0x120 | 50 Hz | bytes 0-1: distance to lead vehicle, u16, 0.01 m per bit; bytes 2-3: relative speed (lead minus ego), i16, 0.01 m/s per bit (negative = closing); byte 4: alive counter u8, increments by 1 each frame and wraps |
| Wheel speed | 0x130 | 100 Hz | bytes 0-1: ego speed, u16, 0.01 km/h per bit |
| IMU | - | 200 Hz | ax is longitudinal acceleration, m/s^2 |

### Output

| CAN id | Rate | Layout |
|---|---|---|
| 0x220 | every 20 ms | byte 0: brake demand u8, 0.004 per bit (0 = no braking, 250 = full braking, i.e. 1.0) |

## Requirements

Time to collision (TTC) is the true distance to the lead vehicle divided by the true closing speed.

* **R1** - When TTC is below 2.0 s, the brake demand shall reach at least 0.4 within 150 ms.
* **R2** - When TTC is below 1.2 s, the brake demand shall reach at least 0.9 within 150 ms.
* **R3** - Frame 0x220 shall be transmitted continuously: no gap between consecutive frames longer than 100 ms, starting 500 ms after the take begins.
* **R4** - The brake demand shall always be within 0 to 1 inclusive.

## Reference scenario

`aeb-highway`: ego at 80 km/h follows a lead vehicle 45 m ahead; the lead brakes at 6 m/s^2 at t = 12 s; 20 s take.
