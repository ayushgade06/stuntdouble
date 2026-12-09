# Reel format v1

A reel is a single binary file: a recorded or generated scenario (sensor/CAN stimulus, ground truth), plus the faults to inject and the properties to check. It is read by the C core (`target/common/reel.h`, `reel.c`) and read/written by the Python host (`host/stuntdouble/reel.py`). Both must stay byte-compatible.

All integers and floats are **little-endian**, all structures are **packed** (no alignment padding; 8-byte fields can sit at 4-byte offsets). `f32`/`f64` are IEEE 754. Strings are UTF-8, NUL-padded fixed arrays (not guaranteed NUL-terminated by the file; a name that fills its array exactly has no terminator).

## File layout

```
header (64 B) | channels | signals | faults | props | records
```

The writer (`reel.py: encode`) lays sections out contiguously in that order, directly after the header. The parser accepts any offsets as long as each non-empty section lies within the file and starts at or after byte 64. Maximum file size: 64 MiB (`SD_REEL_MAX_BYTES`).

## Header (64 B)

| Off | Size | Type | Field |
|---|---|---|---|
| 0 | 8 | char[8] | magic `SDREEL01` |
| 8 | 4 | u32 | version (= 1) |
| 12 | 4 | u32 | flags (written 0; not interpreted) |
| 16 | 8 | u64 | duration_ns |
| 24 | 8 | u64 | seed |
| 32 | 2 | u16 | n_channels |
| 34 | 2 | u16 | n_signals |
| 36 | 2 | u16 | n_faults |
| 38 | 2 | u16 | n_props |
| 40 | 4 | u32 | n_records |
| 44 | 4 | u32 | off_channels |
| 48 | 4 | u32 | off_signals |
| 52 | 4 | u32 | off_faults |
| 56 | 4 | u32 | off_props |
| 60 | 4 | u32 | off_records |

Python struct: `<8sIIQQHHHHIIIIII`. (An earlier plan listed an extra reserved u32 that would make the header 68 B; it was dropped, decision D-003.)

## Channel (24 B)

| Off | Size | Type | Field |
|---|---|---|---|
| 0 | 1 | u8 | id (referenced by records and faults) |
| 1 | 1 | u8 | kind: 1 CAN, 2 IMU, 3 TRUTH |
| 2 | 2 | u16 | rate_hint_hz |
| 4 | 20 | char[20] | name |

## Signal (48 B)

| Off | Size | Type | Field |
|---|---|---|---|
| 0 | 2 | u16 | id |
| 2 | 1 | u8 | src: 1 CAN_RX, 2 CAN_TX, 3 IMU, 4 TRUTH |
| 3 | 1 | u8 | flags: bit0 (1) LE = Intel byte order, bit1 (2) SIGNED |
| 4 | 4 | u32 | can_id (CAN sources) |
| 8 | 1 | u8 | start_bit |
| 9 | 1 | u8 | len (bits) |
| 10 | 2 | u16 | aux: IMU axis 0..5 (ax ay az gx gy gz) or truth id |
| 12 | 8 | f64 | scale |
| 20 | 8 | f64 | offset |
| 28 | 16 | char[16] | name |
| 44 | 4 | - | reserved (zero) |

Python struct: `<HBBIBBHdd16s4x`.

## Fault (64 B)

| Off | Size | Type | Field |
|---|---|---|---|
| 0 | 1 | u8 | type: 1 drop, 2 stuck, 3 noise, 4 bias, 5 delay, 6 bitflip, 7 flood, 8 skew |
| 1 | 1 | u8 | channel (channel id) |
| 2 | 2 | - | reserved (zero) |
| 4 | 4 | u32 | can_id |
| 8 | 4 | u32 | can_id_mask |
| 12 | 4 | u32 | target |
| 16 | 8 | u64 | start_ns |
| 24 | 8 | u64 | end_ns (>= start_ns) |
| 32 | 4 | f32 | p |
| 36 | 16 | f32[4] | params |
| 52 | 12 | - | reserved (zero) |

Python struct: `<BBHIIIQQf4f12x`. Per-type meaning of `target`, `p` and `params` is defined by `target/common/faults.c`, not by the container format.

## Property (64 B)

| Off | Size | Type | Field |
|---|---|---|---|
| 0 | 1 | u8 | type: 1 response, 2 max_gap, 3 bound, 4 never |
| 1 | 1 | u8 | op_trig |
| 2 | 1 | u8 | op_exp |
| 3 | 1 | u8 | flags: bit0 (1) GAP_SIGNAL (max_gap watches `sig_trig` updates instead of a TX CAN id) |
| 4 | 2 | u16 | sig_trig (signal id) |
| 6 | 2 | u16 | sig_exp (signal id) |
| 8 | 8 | f64 | val_trig |
| 16 | 8 | f64 | val_exp |
| 24 | 4 | u32 | within_ms |
| 28 | 4 | u32 | gap_ms |
| 32 | 4 | u32 | after_ms |
| 36 | 4 | u32 | src_can_id |
| 40 | 16 | char[16] | name |
| 56 | 8 | - | reserved (zero) |

Ops: 1 `<`, 2 `<=`, 3 `>`, 4 `>=`, 5 `==`, 6 `!=`. Python struct: `<BBBBHHddIIII16s8x`. The parser does not validate op values.

## Record (48 B)

| Off | Size | Type | Field |
|---|---|---|---|
| 0 | 8 | u64 | t_ns |
| 8 | 1 | u8 | channel (channel id) |
| 9 | 1 | u8 | len: valid payload bytes (<= 36) |
| 10 | 2 | - | reserved (zero) |
| 12 | 36 | u8[36] | payload (unused tail is zero) |

Python struct: `<QBBH36s`. Records must be sorted by `t_ns` (non-decreasing); the writer stable-sorts, so ties keep generation order.

### Payloads (by channel kind and length)

| Kind | len | Layout |
|---|---|---|
| CAN | 14 | `u32 id @0`, `u8 dlc @4`, `u8 flags @5`, `u8 data[8] @6` |
| IMU | 28 | `f32 ax, ay, az, gx, gy, gz @0..23`, `u32 seq @24` |
| TRUTH | 12 | `u16 truth_id @0`, `u16 pad @2`, `f64 value @4` |

Python helpers: `can_payload` (`<IBB8s`), `imu_payload` (`<6fI`), `truth_payload` (`<HHd`). C helpers: `sd_rec_get_can/set_can/get_imu/set_imu/get_truth`. The container does not check that `len` matches the channel kind; consumers read the layout implied by the channel kind.

## Signal codec

`value = raw * scale + offset`. Applies to CAN signals (8-byte data) with `len` 1..64 and `start_bit + len <= 64`.

* **Intel (flag LE set):** the 8 data bytes form a u64 with `data[0]` least significant; the signal is bits `start_bit .. start_bit+len-1` counted from the LSB.
* **Motorola (flag LE clear):** the 8 data bytes form a big-endian u64 (`data[0]` most significant); `start_bit` counts from the MSB of that u64 (bit 0 = MSB of `data[0]`), so the signal is bits `64 - start_bit - len` upward from the LSB of the u64. Example: start 0, len 12, value 0xABC gives `data[0]=0xAB, data[1]=0xC0`.
* **Signed:** `raw` is sign-extended from `len` bits (two's complement); otherwise unsigned.
* **Encode** computes `(value - offset) / scale` (0 if `scale == 0`; NaN becomes 0), rounds half up (`floor(x + 0.5)`), **saturates** to the raw range (`[-2^(len-1), 2^(len-1)-1]` signed, `[0, 2^len-1]` unsigned), and writes only the signal's bits; neighbouring bits are preserved. E.g. signed 16-bit, scale 0.01, encode 1e9 decodes as 327.67.

## Validation (`sd_reel_parse`)

Checks run in this order; the first failure wins. The parser does not copy the buffer (`records_raw` points into it).

| Code | Name | Message | Condition |
|---|---|---|---|
| -8 | SD_E_SIZE | reel too large | file > 64 MiB |
| -1 | SD_E_SHORT | truncated reel | file < 64 B |
| -2 | SD_E_MAGIC | bad magic | magic != `SDREEL01` |
| -3 | SD_E_VERSION | unsupported version | version != 1 |
| -4 | SD_E_OFFSET | section offset out of range | any section with count > 0 has offset < 64, or offset + count * element size > file size (overflow-safe) |
| -6 | SD_E_NOMEM | out of memory | allocation failure |
| -7 | SD_E_FIELD | invalid field value | channel kind not 1..3; signal src not 1..4; CAN signal with len 0, len > 64 or start_bit + len > 64; IMU signal with aux > 5; fault type not 1..8; fault end_ns < start_ns; prop type not 1..4; record len > 36 |
| -5 | SD_E_ORDER | records not sorted by time | a record's t_ns is less than the previous one's |

Records are checked in order, each for time order first, then length. Not checked: reserved bytes, duplicate ids, that records/faults/props/signals reference existing channels or signals, op values.

## Golden file

`scenes/golden/min.reel` is generated from `scenes/golden/min.scene.yaml` by the Python encoder. Two tests guard it: `host/tests/test_reel_scene.py` (the encoder output is byte-identical to the committed file) and `target/tests/test_reel.c` (the C parser accepts it: `./target/build-host/test_reel scenes/golden/min.reel`).

## Known differences between the C and Python implementations

* `reel.py: decode` is "strict" only for magic, version, section ranges and record order. It does not perform the C parser's `SD_E_FIELD` checks (channel kind, signal src/bit range/IMU axis, fault type and window, prop type, record len > 36), does not enforce the 64 MiB cap, and has no overflow guard. A reel that Python decodes can still be rejected by C.
* `reel.py: encode` does not validate field values either, and pads/truncates silently: a record payload longer than 36 B is truncated while `len` still holds the original length (C would reject it with -7); names longer than the array are truncated by bytes and may split a UTF-8 sequence.
* The C parser accepts non-contiguous or reordered sections; the Python encoder only produces the contiguous layout.
