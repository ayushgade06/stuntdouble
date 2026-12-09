# StuntDouble campaign report: `aeb-highway`

> **Simulated target.** These takes ran in the host simulator (virtual time) with the same fault engine,
> oracle and SUT logic as the QNX build. They demonstrate the search, not real-time behaviour on QNX.

| Field | Value |
|---|---|
| Campaign | `c_ad7371cd5c46` |
| Target | sim (simulated, virtual time) |
| SUT | `/data/stuntdouble/bin/aebd-bug` |
| Strategy | agent (claude-sonnet-5-5) |
| Budget (search takes) | 12 |
| Seed | 7 |
| Status | finished |
| Takes run | 101 (search 11, minimize 49, verify 40) |
| Failing takes | 75 |
| Findings | 4 |
| Search takes to first failure | 2 |

## Findings

### 1. R1_brake_response: The Cut

- **Minimal scenario:** DROP can0 0x120 p=0.822 @ 14.38s for 120 ms
- **Reproduced:** 10/10
- **Found by take:** `t_17f54a1c2654` with DROP can0 0x120 @ 14.00s for 1000 ms
- **Minimization:** 1 stunt(s) [found, fail] → 1 stunt(s) [shrink, fail] → 1 stunt(s) [shrink, fail] → 1 stunt(s) [shrink, fail] → 1 stunt(s) [shrink, fail] → 1 stunt(s) [shrink, fail] → 1 stunt(s) [shrink, fail] → 1 stunt(s) [shrink, fail] → 1 stunt(s) [shrink, fail]

Dropping CAN ID 288 (radar frames) from 14380 ms for 120 ms, with p 0.822, removes the radar updates just as true_ttc crosses below 2.0. The R1 trigger fires once, and the SUT's brake output reaches 0.4 only after 160 ms. That misses the 150 ms limit by 10 ms (margin -10), and the first violation is logged at 14510 ms. The most likely cause is that the SUT keeps using stale radar data through the gap and only recomputes after fresh frames resume at 14500 ms, so the brake command lags. The same first_violation_ms of 14510 in the original 1000 ms drop shows the R1 failure comes from the early part of the window. The longer drop only adds the R2 failure and a 660 ms latency. The failure reproduced 10 of 10 times.

Replay it:

```sh
sd take run aeb-highway-r1-brake-response-28bebe --target sim --sut /data/stuntdouble/bin/aebd-bug --seed 6622938940130725384
```

### 2. R1_brake_response: The Cut

- **Minimal scenario:** STUCK can0 0x120 @ 14.38s for 120 ms
- **Reproduced:** 10/10
- **Found by take:** `t_a4725a92d423` with STUCK can0 0x120 @ 13.50s for 1000 ms
- **Minimization:** 1 stunt(s) [found, fail] → 1 stunt(s) [shrink, fail] → 1 stunt(s) [shrink, fail] → 1 stunt(s) [shrink, fail] → 1 stunt(s) [shrink, fail]

The minimal scenario freezes CAN ID 288 (the radar frame, judging by the hypothesis) on can0 from 14380 ms for 120 ms, so it ends at 14500 ms. During that window the SUT likely keeps acting on a stale distance, so the brake command is not raised when true_ttc drops below 2.0. R1 requires brake >= 0.4 within 150 ms. The observed latency was 160 ms, giving a margin of -10 ms, and the first violation was logged at 14510 ms. Because the frozen frames include the counter, the SUT probably cannot tell the data is stale and has no fallback. R2 still passed with a margin of 130 ms, so the brake does respond once fresh data returns, just too late for R1. All 10 of 10 repros failed, so the effect is deterministic, and the shrink from 1000 ms to 120 ms shows that a short freeze is enough.

Replay it:

```sh
sd take run aeb-highway-r1-brake-response-341eba --target sim --sut /data/stuntdouble/bin/aebd-bug --seed 4544842636634219524
```

### 3. R1_brake_response: The Cut

- **Minimal scenario:** DELAY can0 0x120 125 ms @ 14.38s for 120 ms
- **Reproduced:** 10/10
- **Found by take:** `t_bf62e7353222` with DELAY can0 0x120 400 ms @ 14.00s for 1000 ms
- **Minimization:** 1 stunt(s) [found, fail] → 1 stunt(s) [shrink, fail] → 1 stunt(s) [shrink, fail] → 1 stunt(s) [shrink, fail] → 1 stunt(s) [shrink, fail] → 1 stunt(s) [shrink, fail] → 1 stunt(s) [shrink, fail] → 1 stunt(s) [shrink, fail] → 1 stunt(s) [shrink, fail] → 1 stunt(s) [shrink, fail]

Property R1_brake_response is violated by the minimal scenario: DELAY can0 0x120 125 ms @ 14.38s for 120 ms. It reproduced 10/10 times on the same target and seed.

Replay it:

```sh
sd take run aeb-highway-r1-brake-response-c50ee4 --target sim --sut /data/stuntdouble/bin/aebd-bug --seed 8388262126954591330
```

### 4. R1_brake_response: The Cut

- **Minimal scenario:** BIAS can0 0x120 +15 on radar_distance @ 14.38s for 120 ms
- **Reproduced:** 10/10
- **Found by take:** `t_7c9cb918b338` with BIAS can0 0x120 +15 on radar_distance @ 13.50s for 1000 ms
- **Minimization:** 1 stunt(s) [found, fail] → 1 stunt(s) [shrink, fail] → 1 stunt(s) [shrink, fail] → 1 stunt(s) [shrink, fail] → 1 stunt(s) [shrink, fail]

A +15 offset on radar_distance (CAN ID 288) held for only 120 ms, starting at 14380 ms, is enough to break R1. The SUT apparently believes the lead car is farther away than it is, so it holds back braking just as true_ttc falls below 2.0. R1 requires brake >= 0.4 within 150 ms of that trigger. The SUT responded in 160 ms, which is the -10 ms margin, and the single violation is flagged at 14510 ms. The 120 ms bias window ends at 14500 ms, so the delay probably comes from the SUT's reaction being postponed by the corrupted distance, with the response landing just past the deadline. The SUT still brakes fully: R2 passes with 20 ms latency. The original 1000 ms bias gave identical R1 results, so only the window around the trigger matters.

Replay it:

```sh
sd take run aeb-highway-r1-brake-response-0168ef --target sim --sut /data/stuntdouble/bin/aebd-bug --seed 4386711334643511558
```

## Takes

| # | Purpose | Stunts | Verdict | Worst margin (ms) | Hypothesis |
|---|---|---|---|---|---|
| 1 | baseline | — | PASS | 80 | Baseline: no stunts. |
| 2 | search | DELAY can0 0x120 100 ms @ 14.00s for 1000 ms | PASS | 10 | Delaying radar frames by 100ms around TTC thresholds pushes brake response past 150ms deadline (R1/R2 violation). |
| 3 | search | DROP can0 0x120 @ 14.00s for 1000 ms | FAIL | -510 | Dropping radar frames 14000-15000 leaves SUT stale/no braking, violating R1/R2. |
| — | minimize | DROP can0 0x120 @ 14.50s for 500 ms | FAIL | -10 |  |
| — | minimize | DROP can0 0x120 @ 14.24s for 760 ms | FAIL | -510 |  |
| — | minimize | DROP can0 0x120 @ 14.36s for 640 ms | FAIL | -510 |  |
| — | minimize | DROP can0 0x120 @ 14.42s for 580 ms | FAIL | -10 |  |
| — | minimize | DROP can0 0x120 @ 14.38s for 620 ms | FAIL | -510 |  |
| — | minimize | DROP can0 0x120 @ 14.40s for 600 ms | FAIL | -10 |  |
| — | minimize | DROP can0 0x120 @ 14.38s for 320 ms | FAIL | -210 |  |
| — | minimize | DROP can0 0x120 @ 14.38s for 160 ms | FAIL | -50 |  |
| — | minimize | DROP can0 0x120 @ 14.38s for 80 ms | PASS | 30 |  |
| — | minimize | DROP can0 0x120 @ 14.38s for 120 ms | FAIL | -10 |  |
| — | minimize | DROP can0 0x120 @ 14.38s for 100 ms | PASS | 10 |  |
| — | minimize | DROP can0 0x120 p=0.525 @ 14.38s for 120 ms | PASS | 80 |  |
| — | minimize | DROP can0 0x120 p=0.762 @ 14.38s for 120 ms | PASS | 50 |  |
| — | minimize | DROP can0 0x120 p=0.881 @ 14.38s for 120 ms | FAIL | -10 |  |
| — | minimize | DROP can0 0x120 p=0.822 @ 14.38s for 120 ms | FAIL | -10 |  |
| — | minimize | DROP can0 0x120 p=0.792 @ 14.38s for 120 ms | PASS | 50 |  |
| — | verify | DROP can0 0x120 p=0.822 @ 14.38s for 120 ms | FAIL | -10 |  |
| — | verify | DROP can0 0x120 p=0.822 @ 14.38s for 120 ms | FAIL | -10 |  |
| — | verify | DROP can0 0x120 p=0.822 @ 14.38s for 120 ms | FAIL | -10 |  |
| — | verify | DROP can0 0x120 p=0.822 @ 14.38s for 120 ms | FAIL | -10 |  |
| — | verify | DROP can0 0x120 p=0.822 @ 14.38s for 120 ms | FAIL | -10 |  |
| — | verify | DROP can0 0x120 p=0.822 @ 14.38s for 120 ms | FAIL | -10 |  |
| — | verify | DROP can0 0x120 p=0.822 @ 14.38s for 120 ms | FAIL | -10 |  |
| — | verify | DROP can0 0x120 p=0.822 @ 14.38s for 120 ms | FAIL | -10 |  |
| — | verify | DROP can0 0x120 p=0.822 @ 14.38s for 120 ms | FAIL | -10 |  |
| — | verify | DROP can0 0x120 p=0.822 @ 14.38s for 120 ms | FAIL | -10 |  |
| 4 | search | BITFLIP can0 0x130 k=3 @ 13.50s for 1000 ms | PASS | 80 | Bitflips in wheel speed frames corrupt speed and may yield out-of-range brake or missed braking. |
| 5 | search | BIAS imu0 +8 @ 13.00s for 1000 ms | PASS | 80 | Bias on IMU ax during braking confuses SUT, causing late brake. |
| 6 | search | BITFLIP can0 0x120 k=4 @ 12.00s for 1000 ms | PASS | 80 | Bitflips in radar frames give corrupt distance/counter, possibly crashing or silencing the 0x220 output (R3) or wrong brake. |
| 7 | search | STUCK can0 0x120 @ 13.50s for 1000 ms | FAIL | -10 | Stuck radar (frozen payload, including counter) during approach should hold stale distance and delay braking. |
| — | minimize | STUCK can0 0x120 @ 14.00s for 500 ms | FAIL | -10 |  |
| — | minimize | STUCK can0 0x120 @ 14.24s for 260 ms | FAIL | -10 |  |
| — | minimize | STUCK can0 0x120 @ 14.36s for 140 ms | FAIL | -10 |  |
| — | minimize | STUCK can0 0x120 @ 14.42s for 80 ms | PASS | 80 |  |
| — | minimize | STUCK can0 0x120 @ 14.38s for 120 ms | FAIL | -10 |  |
| — | minimize | STUCK can0 0x120 @ 14.40s for 100 ms | PASS | 80 |  |
| — | minimize | STUCK can0 0x120 @ 14.38s for 60 ms | PASS | 50 |  |
| — | minimize | STUCK can0 0x120 @ 14.38s for 100 ms | PASS | 10 |  |
| — | verify | STUCK can0 0x120 @ 14.38s for 120 ms | FAIL | -10 |  |
| — | verify | STUCK can0 0x120 @ 14.38s for 120 ms | FAIL | -10 |  |
| — | verify | STUCK can0 0x120 @ 14.38s for 120 ms | FAIL | -10 |  |
| — | verify | STUCK can0 0x120 @ 14.38s for 120 ms | FAIL | -10 |  |
| — | verify | STUCK can0 0x120 @ 14.38s for 120 ms | FAIL | -10 |  |
| — | verify | STUCK can0 0x120 @ 14.38s for 120 ms | FAIL | -10 |  |
| — | verify | STUCK can0 0x120 @ 14.38s for 120 ms | FAIL | -10 |  |
| — | verify | STUCK can0 0x120 @ 14.38s for 120 ms | FAIL | -10 |  |
| — | verify | STUCK can0 0x120 @ 14.38s for 120 ms | FAIL | -10 |  |
| — | verify | STUCK can0 0x120 @ 14.38s for 120 ms | FAIL | -10 |  |
| 8 | search | NOISE can0 0x120 σ=20.0 on radar_distance @ 13.00s for 1000 ms | PASS | 80 | Large noise on radar_distance may cause brake value out of range or jitter. |
| 9 | search | DROP imu0 @ 12.00s for 1000 ms | PASS | 80 | Dropping IMU samples may stall the control loop, silencing 0x220 (R3). |
| 10 | search | DROP can0 0x130 @ 10.00s for 1000 ms | PASS | 80 | Dropping wheel speed frames may stall the SUT's output. |
| 11 | search | DELAY can0 0x120 400 ms @ 14.00s for 1000 ms | FAIL | -290 | Large radar delay (400ms) makes the SUT respond late to TTC thresholds. |
| — | minimize | DELAY can0 0x120 400 ms @ 14.50s for 500 ms | FAIL | -10 |  |
| — | minimize | DELAY can0 0x120 400 ms @ 14.24s for 760 ms | FAIL | -290 |  |
| — | minimize | DELAY can0 0x120 400 ms @ 14.36s for 640 ms | FAIL | -290 |  |
| — | minimize | DELAY can0 0x120 400 ms @ 14.42s for 580 ms | FAIL | -10 |  |
| — | minimize | DELAY can0 0x120 400 ms @ 14.38s for 620 ms | FAIL | -290 |  |
| — | minimize | DELAY can0 0x120 400 ms @ 14.40s for 600 ms | FAIL | -10 |  |
| — | minimize | DELAY can0 0x120 400 ms @ 14.38s for 320 ms | FAIL | -210 |  |
| — | minimize | DELAY can0 0x120 400 ms @ 14.38s for 160 ms | FAIL | -50 |  |
| — | minimize | DELAY can0 0x120 400 ms @ 14.38s for 80 ms | PASS | 30 |  |
| — | minimize | DELAY can0 0x120 400 ms @ 14.38s for 120 ms | FAIL | -10 |  |
| — | minimize | DELAY can0 0x120 400 ms @ 14.38s for 100 ms | PASS | 10 |  |
| — | minimize | DELAY can0 0x120 200 ms @ 14.38s for 120 ms | FAIL | -10 |  |
| — | minimize | DELAY can0 0x120 100 ms @ 14.38s for 120 ms | PASS | 10 |  |
| — | minimize | DELAY can0 0x120 150 ms @ 14.38s for 120 ms | FAIL | -10 |  |
| — | minimize | DELAY can0 0x120 125 ms @ 14.38s for 120 ms | FAIL | -10 |  |
| — | minimize | DELAY can0 0x120 112 ms @ 14.38s for 120 ms | PASS | 10 |  |
| — | minimize | DELAY can0 0x120 118 ms @ 14.38s for 120 ms | PASS | 10 |  |
| — | verify | DELAY can0 0x120 125 ms @ 14.38s for 120 ms | FAIL | -10 |  |
| — | verify | DELAY can0 0x120 125 ms @ 14.38s for 120 ms | FAIL | -10 |  |
| — | verify | DELAY can0 0x120 125 ms @ 14.38s for 120 ms | FAIL | -10 |  |
| — | verify | DELAY can0 0x120 125 ms @ 14.38s for 120 ms | FAIL | -10 |  |
| — | verify | DELAY can0 0x120 125 ms @ 14.38s for 120 ms | FAIL | -10 |  |
| — | verify | DELAY can0 0x120 125 ms @ 14.38s for 120 ms | FAIL | -10 |  |
| — | verify | DELAY can0 0x120 125 ms @ 14.38s for 120 ms | FAIL | -10 |  |
| — | verify | DELAY can0 0x120 125 ms @ 14.38s for 120 ms | FAIL | -10 |  |
| — | verify | DELAY can0 0x120 125 ms @ 14.38s for 120 ms | FAIL | -10 |  |
| — | verify | DELAY can0 0x120 125 ms @ 14.38s for 120 ms | FAIL | -10 |  |
| 12 | search | BIAS can0 0x120 +15 on radar_distance @ 13.50s for 1000 ms | FAIL | -10 | Bias on radar distance (+15 m) makes SUT think lead is farther, delaying braking. |
| — | minimize | BIAS can0 0x120 +15 on radar_distance @ 14.00s for 500 ms | FAIL | -10 |  |
| — | minimize | BIAS can0 0x120 +15 on radar_distance @ 14.24s for 260 ms | FAIL | -10 |  |
| — | minimize | BIAS can0 0x120 +15 on radar_distance @ 14.36s for 140 ms | FAIL | -10 |  |
| — | minimize | BIAS can0 0x120 +15 on radar_distance @ 14.42s for 80 ms | PASS | 80 |  |
| — | minimize | BIAS can0 0x120 +15 on radar_distance @ 14.38s for 120 ms | FAIL | -10 |  |
| — | minimize | BIAS can0 0x120 +15 on radar_distance @ 14.40s for 100 ms | PASS | 80 |  |
| — | minimize | BIAS can0 0x120 +15 on radar_distance @ 14.38s for 60 ms | PASS | 50 |  |
| — | minimize | BIAS can0 0x120 +15 on radar_distance @ 14.38s for 100 ms | PASS | 10 |  |
| — | verify | BIAS can0 0x120 +15 on radar_distance @ 14.38s for 120 ms | FAIL | -10 |  |
| — | verify | BIAS can0 0x120 +15 on radar_distance @ 14.38s for 120 ms | FAIL | -10 |  |
| — | verify | BIAS can0 0x120 +15 on radar_distance @ 14.38s for 120 ms | FAIL | -10 |  |
| — | verify | BIAS can0 0x120 +15 on radar_distance @ 14.38s for 120 ms | FAIL | -10 |  |
| — | verify | BIAS can0 0x120 +15 on radar_distance @ 14.38s for 120 ms | FAIL | -10 |  |
| — | verify | BIAS can0 0x120 +15 on radar_distance @ 14.38s for 120 ms | FAIL | -10 |  |
| — | verify | BIAS can0 0x120 +15 on radar_distance @ 14.38s for 120 ms | FAIL | -10 |  |
| — | verify | BIAS can0 0x120 +15 on radar_distance @ 14.38s for 120 ms | FAIL | -10 |  |
| — | verify | BIAS can0 0x120 +15 on radar_distance @ 14.38s for 120 ms | FAIL | -10 |  |
| — | verify | BIAS can0 0x120 +15 on radar_distance @ 14.38s for 120 ms | FAIL | -10 |  |

## Evidence

Every number above comes from stored take results (`sd campaign show` / the SQLite database). Narrative written by the Stunt Coordinator is checked by a number-grounding validator before it is included.

Timebase: virtual (simulator). No release-lateness numbers exist for simulated takes.
