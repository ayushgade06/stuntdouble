# StuntDouble bridge protocol (v0.1)

This is the protocol between the host (`sd` CLI and server) and the target daemon `sdd`. It runs over TCP
port 7357 (`sdd -p`) and uses JSON lines: one UTF-8 JSON object per line, terminated by `\n`. The only
exception is the raw reel bytes that follow a `load` request.

- **Server side:** `target/sdd/bridge.c`, with the request parser in `target/sdd/json.c`.
- **Event lines:** formatted by `target/common/events.c`. The host simulator (`common/sim.c`) uses the same
  code, so a simulated take and a QNX take produce the same wire format.
- **`timebase` field:** `"monotonic"` on QNX and `"virtual"` in the simulator.

## Session rules

- **One client at a time.** While a client is connected, a second connection receives one `E_BUSY` error
  line and is closed.
- **`hello` comes first.** Any other op before a successful `hello` gets `E_AUTH`, and the connection is
  closed. A `hello` with the wrong token also gets `E_AUTH` and closes the connection.
- **Token:** the contents of the `sdd -t` file with surrounding whitespace removed, at least 32 characters
  (the images use 32 random bytes as 64 hex characters). It is compared in constant time.
- **Line length:** at most 8192 bytes. A longer line gets `E_FORMAT` and closes the connection.
- **Unknown fields** are ignored. String fields that are too long, and fields of the wrong JSON type, get
  `E_FORMAT`.
- **Disconnects:** if the client disconnects while a take is running, the take is aborted (verdict
  `invalid`).
- **Event delivery:** events are streamed to the connected client while a take runs (see Events). They
  arrive interleaved with replies to any `status` or `abort` sent during the take.

## Errors

```json
{"ok":false,"error":{"code":"E_FORMAT","msg":"malformed JSON"}}
```

| code | when |
|---|---|
| `E_AUTH` | missing or wrong token; op before `hello` (connection closed) |
| `E_BUSY` | `load` or `go` while a take runs; a second client connects |
| `E_SIZE` | `load.size` > 64 MiB (connection closed, since the stream cannot be resynchronised); out of memory |
| `E_HASH` | SHA-256 of the received reel bytes ≠ `load.sha256` |
| `E_SUT_NOT_ALLOWED` | `go.sut.path` is not exactly one of the `sdd -s` paths; `msg` is the path |
| `E_STATE` | `go` with no reel loaded |
| `E_FORMAT` | malformed JSON, wrong field type, line too long, unknown op, reel parse error (`msg` = parser error), bad `sha256` syntax |

## Requests and replies

### hello
```json
{"op":"hello","token":"<token>","client":"sd/0.1"}
```
```json
{"ok":true,"server":"sdd/0.1","qnx":"8.0.0","arch":"x86_64","cpus":4,
 "devices":["/dev/stuntdouble/can0","/dev/stuntdouble/imu0","/dev/stuntdouble/ctl","/dev/can0","/dev/imu0"],
 "suts":["/data/stuntdouble/bin/aebd","/data/stuntdouble/bin/aebd-bug"],"sim":false}
```
- `qnx` and `arch` come from `uname()` (release and machine).
- `cpus` is `sysconf(_SC_NPROCESSORS_ONLN)`.
- `devices` lists every attached path, including the `-a` aliases.
- `suts` is the allowlist.

### load
```json
{"op":"load","size":123456,"sha256":"<64 lowercase hex>"}
```
The line is followed immediately by exactly `size` raw bytes (a reel v1, `docs/REEL_FORMAT.md`).

```json
{"ok":true,"reel":{"duration_ms":30000,"records":61234,"faults":1,"props":4,"sha256":"<hex>"}}
```
- The reel replaces any previously loaded reel.
- It stays loaded across takes, so repeated takes with different seeds or SUTs need no re-upload.
- If bytes stop arriving for 10 s, the connection is closed.

### go
```json
{"op":"go","take_id":"t_01H...","seed":42,
 "sut":{"path":"/data/stuntdouble/bin/aebd","args":[],"prio":40},
 "signal_rate_hz":50,"tail_ms":1000,"lead_in_ms":300}
```

| field | default | notes |
|---|---|---|
| `take_id` | `"take"` | ≤ 63 bytes |
| `seed` | reel header seed | u64; fault PRNG seed |
| `sut` | none | `null` or absent means no SUT is spawned (device-only take, e.g. `dev_smoke`) |
| `sut.args` | `[]` | ≤ 16 strings of ≤ 127 bytes |
| `sut.prio` | 40 | SCHED_FIFO priority, clamped to 1..63 |
| `purpose` | none | Advisory, host-only hint (`baseline`, `search`, `manual`, `minimize`, `verify`). sdd ignores it; the host simulator uses it to skip cosmetic pacing on minimize/verify takes |
| `signal_rate_hz` | 50 | `sig` event rate; 0 disables them |
| `tail_ms` | 1000 | runs after the reel's `duration_ns` |
| `lead_in_ms` | 300 | time between `armed` and reel time 0; the SUT is spawned during it |

There is no `ok` line on success: the reply is the `armed` event. Errors use the error shape above.

### status
```json
{"op":"status"}
```
```json
{"ok":true,"state":"running","take_id":"t_01H...","elapsed_ms":11840,"sut_pid":5853229,
 "records":{"released":2961,"dropped":12,"injected":0},"violations":1,"rx_overrun":0,
 "dropped_sig_events":0,"takes":3}
```
`state` is one of `idle`, `loaded` or `running`. The same data is available on the target with
`sdctl status`.

### abort
```json
{"op":"abort"}
```
```json
{"ok":true,"aborted":true}
```
`aborted` is `false` if no take was running. An aborted take still ends with a `done` event, with verdict
`invalid`.

## Events (target → host, during a take)

These are the exact shapes written by `common/events.c`. All `t_ms` values are reel time in ms: 0 is reel
time 0 (`t0`) and fractional values are allowed. Numbers use `%.6g`, and NaN/inf become `null`.

```json
{"ev":"armed","t0_ns":1234567890123,"timebase":"monotonic"}
{"ev":"stunt","idx":0,"state":"on","t_ms":11800}
{"ev":"sig","t_ms":11820,"v":{"true_distance":18.2,"radar_distance":31,"brake":0}}
{"ev":"tx","t_ms":11840.2,"id":544,"data":"00"}
{"ev":"violation","idx":0,"prop":"R1_brake_response","t_ms":12010,"detail":{"latency_ms":null,"within_ms":150,"gap_ms":0}}
{"ev":"done","verdict":"fail","timebase":"monotonic","props":[{"idx":0,"name":"R1_brake_response","type":"response","verdict":"fail","vacuous":false,"margin":-40,"first_violation_ms":12010,"latency_ms":190,"triggers":1,"violations":1}],"lateness_us":{"p50":4.2,"p99":18.9,"max":61.0,"n":61234,"hist":[0,0,812,...]},"stream_sha256":"<hex>","sut":{"exit":"terminated"},"dropped_sig_events":0,"rx_overrun":0,"records":{"released":61222,"dropped":12,"injected":0}}
```

| event | notes |
|---|---|
| `armed` | always first. `t0_ns` is the CLOCK_MONOTONIC time of reel time 0 (in the simulator: 0) |
| `stunt` | sent at each stunt window edge. `t_ms` is the stunt's configured start or end time, not the observed wake-up time. Stunts still active at the end get an `off` at min(end, stop time) |
| `sig` | decimated at `signal_rate_hz`. `v` holds each reel signal that has a value so far: CAN RX/TX decoded, IMU, truth |
| `tx` | one per CAN frame the SUT wrote. `id` is decimal and `data` is hex over the DLC. `t_ms` is when sdd received the `write()` |
| `violation` | the first 64 per property are streamed; every violation is counted in `done` |
| `done` | always last. `verdict` is `pass`, `fail`, `crash` (the SUT died from a signal sdd did not send) or `invalid` (abort, client disconnect, overload guard, spawn failure, out of memory). `lateness_us` holds release lateness from ClockCycles(): p50, p99, max and n, plus a 22-bucket log2 histogram (`[0]` < 1 µs, `[k]` = [2^(k-1), 2^k) µs). It is `null` in the simulator. `stream_sha256` hashes the records actually delivered (`sd_stream_hash_add` in `common/sim.h`). `sut.exit` is `terminated`, `exited:N`, `signal:NAME`, `spawn_failed` or `none` |

Delivery guarantees:
- **Droppable:** `sig` and `tx` go through a 256 KiB ring. If it fills, lines are dropped and counted in
  `dropped_sig_events`.
- **Never dropped:** `armed`, `stunt`, `violation` and `done` use a ring sized at `go` from the reel's fault
  and property counts, so it cannot fill. They are never dropped and never block the player.
- **Ordering:** the bridge drains the droppable ring before the critical ring, so `done` is always the last
  line of a take. Across the two classes, lines can be reordered by up to about 5 ms (the bridge poll
  period), so consumers should order by `t_ms`.

## Device API (for SUTs on the target)

| path | `read()` | `write()` | `devctl()` |
|---|---|---|---|
| `/dev/stuntdouble/can0` (alias `/dev/can0`) | whole `sd_can_frame` (24 B) | whole frames: timestamped, sent to the oracle and as `tx`; looped back only with `-L` | none (`ENOTTY`) |
| `/dev/stuntdouble/imu0` (alias `/dev/imu0`) | whole `sd_imu_sample` (40 B) | `EBADF` | `SD_DCMD_IMU_INFO` |
| `/dev/stuntdouble/ctl` | `EBADF` | `EBADF` | `SD_DCMD_STATUS`, `SD_DCMD_ABORT` (needs `O_RDWR`) |

The structs are in `target/common/reel.h` and the devctls in `target/sdd/sd_dcmd.h`.

`read()` behaviour:
- A buffer smaller than one record gets `EINVAL`.
- With no data, an `O_NONBLOCK` read gets `EAGAIN`; otherwise it blocks until the player releases data.
- One read returns at most 64 records.
- Each open file descriptor has its own cursor, so every reader sees every record.
- A reader more than 4096 records behind skips ahead, and the lost records are counted in `rx_overrun`.
- `select()` and `poll()` work on all three nodes.
