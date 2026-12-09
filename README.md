# StuntDouble

**Hardware-in-the-loop testing for QNX 8.0, without the hardware. Let the AI do the dangerous stunts.**

**Web replay:** [stuntdouble-one.vercel.app](https://stuntdouble-one.vercel.app/#/campaigns/c_ad7371cd5c46): the real Stunt Board UI showing one recorded session (read-only, simulated target). To shoot your own takes, run it locally (Quickstart).

StuntDouble replays sensor and CAN data into your **unmodified** QNX application through real resource-manager
device paths (`/dev/can0`, `/dev/imu0`), injects faults *below* the application ("stunts": a frozen radar,
dropped frames, a delayed bus, bit flips, noise, bias, floods, clock skew), and checks your requirements against
hidden ground truth. An AI **Stunt Coordinator** forms hypotheses and searches for failures; deterministic code
minimizes every failure into **The Cut**: the smallest scenario that still breaks the requirement, reproduced
10/10, as a one-line command and a scene file you can commit as a regression test.

```
$ sd campaign run aeb-highway --strategy agent --budget 12 --seed 7 --sut /data/stuntdouble/bin/aebd-bug
  take   1 baseline PASS  margin     80.0 ms  (baseline)
  …
  ↳ hypothesis: Stuck radar (frozen payload, including counter) during approach should hold stale distance and delay braking.
  take   7 search   FAIL  margin    -10.0 ms  STUCK can0 0x120 @ 13.50s for 1000 ms
  ✂ minimized to 1 stunt(s); repro 10/10
  CUT! R1_brake_response  →  cuts/aeb-highway-r1-brake-response-341eba.scene.yaml
       sd take run aeb-highway-r1-brake-response-341eba --target sim --sut /data/stuntdouble/bin/aebd-bug --seed 4544842636634219524
```
<sub>Excerpt of real output from a campaign on the **simulated target** (see [Status](#status-read-this)); full log, report, JUnit and Cuts in [`docs/demo/`](docs/demo/). That run found 4 distinct ways to break R1 in 11 search takes; the fixed `aebd` passes 3 of the 4 Cuts ([why not the 4th](docs/demo/fix-check.md)).</sub>

## Why

Testing is the bottleneck of software-defined vehicles and robots: hardware benches are scarce, real faults are
hard to reproduce, and the timing that matters only exists on the real OS. StuntDouble keeps the application and
the OS real and fakes only the world: the SUT opens the same device paths, blocks in the same `read()`/`select()`,
and runs at the same priorities it would in the car. Because the fault engine sits in the resource manager, the
SUT needs no test hooks, and because every random choice is seeded, every take replays bit for bit.

### Why an RTOS matters here
- **Replay fidelity.** Records are released by a SCHED_FIFO player thread on absolute timer pulses; release
  lateness is measured with `ClockCycles()` and reported per take.
- **Priority inheritance through message passing.** The resource-manager threads serving the SUT's `read()` run
  at the SUT's priority, so the test rig does not perturb the system it is testing.
- **Deterministic stunts.** A DELAY of 120 ms starting at 14.38 s happens at 14.38 s, every time.

## Status (read this)

| Part | State |
|---|---|
| Portable C core (reel, fault engine, oracle, stats, sim loop) | **Done, tested**: `make -C target test` (C unit tests, golden reel shared with Python) |
| Host (scene compiler, generators, bridge, campaign, AI coordinator, ddmin, reports, REST/SSE API, CLI) | **Done, tested**: `uv run pytest` (27 tests, incl. real TCP + C engine integration) |
| Stunt Board UI | **Done**, exercised in Chrome against the live API |
| Web replay on Vercel | **Live** at [stuntdouble-one.vercel.app](https://stuntdouble-one.vercel.app): a static snapshot of real host API responses from one recorded session (`scripts/deploy-web.sh`). Read-only: the live tool needs long-lived target sockets and the native C core, so it cannot run on serverless (D-012) |
| QNX daemon `sdd`, `sdctl`, QNX mains for `aebd`/`tiltalarm`, CMake toolchains, buildfile, secpol, HIL scripts | **Written against the QNX 8.0 docs, not yet compiled or run on QNX.** No QNX SDP licence was available on the build machine. See [`docs/QNX_EVIDENCE.md`](docs/QNX_EVIDENCE.md): every "captured output" cell says *pending* |
| Simulated target | Same protocol, same C fault engine / oracle / SUT logic, **virtual time**. Clearly labelled in the CLI, UI and reports. It demonstrates the search; it makes no real-time claims |

Every number in this README and in `docs/demo/` comes from the simulated target unless it says otherwise.

## Quickstart (5 minutes, no QNX needed: simulated target)

Requirements: Python 3.12+ with [uv](https://docs.astral.sh/uv/), gcc (Linux/macOS, or MinGW-w64 on Windows),
Node 20+ for the UI.

```sh
git clone <this repo> stuntdouble && cd stuntdouble
make -C target lib test                       # builds the C core as a shared library + runs C tests
cd host && uv sync && cd ..
npm --prefix ui ci && npm --prefix ui run build   # optional: the Stunt Board UI

cd host
uv run sd take run aeb-highway --sut /data/stuntdouble/bin/aebd-bug --plot          # baseline: PASS
uv run sd take run aeb-highway --sut /data/stuntdouble/bin/aebd-bug \
   --stunt "type=stuck,channel=can0,can_id=0x120,start_ms=14060,duration_ms=500"     # CUT!  (exit code 1)
uv run sd campaign run aeb-highway --strategy random --budget 200 --sut /data/stuntdouble/bin/aebd-bug
uv run sd serve                                # Stunt Board on http://127.0.0.1:8357 (+ simulated target)
```

For the AI strategy, set `ANTHROPIC_API_KEY` (copy `.env.example` to `.env`), then
`uv run sd campaign run aeb-highway --strategy agent --sut /data/stuntdouble/bin/aebd-bug`.
Without a key the agent strategy refuses to start (`E_NO_API_KEY`); it never silently falls back.

## Running on QNX 8.0 (QEMU x86_64 or Raspberry Pi 5)

**Platform:** QNX SDP 8.0 (QNX Everywhere licence) · **Target:** QEMU x86_64 (primary) or Raspberry Pi 5
(aarch64le) · **Toolchain:** `qcc` (GCC 12 based) via CMake toolchain files in `target/cmake/`.

```sh
source ~/qnx800/qnxsdp-env.sh
scripts/build-target.sh x86_64                 # sdd, sdctl, aebd, aebd-bug, tiltalarm(-bug), dev_smoke
# build and boot an image: image/mkqnximage.md (buildfile snippet, token, qemu-run.sh)
cd host && uv run sd target add qemu 127.0.0.1:7357 --token-file ../image/local-token.txt
uv run sd target ping qemu
uv run sd take run aeb-highway --target qemu --sut /data/stuntdouble/bin/aebd-bug
../scripts/hil-smoke.sh all                    # acceptance suite: imu, can, e2e, aeb, sut, timing
```

These steps are written but **pending verification on a licensed SDP** (see Status).

## How it uses QNX

Full map with file:line pointers and verification commands: [`docs/QNX_EVIDENCE.md`](docs/QNX_EVIDENCE.md).

| QNX mechanism | Where |
|---|---|
| Resource managers (`resmgr_attach`, iofunc, OCB extension), device aliases `/dev/can0`, `/dev/imu0` | `target/sdd/dev_ring.c`, `dev_can.c`, `dev_imu.c`, `main.c` |
| Deferred replies (`_RESMGR_NOREPLY` → `MsgReply`), `io_unblock`, `io_notify` for `select()` | `target/sdd/dev_ring.c` |
| Priority inheritance through message passing | resmgr pool serving a SCHED_FIFO 40 SUT |
| Timer pulses (`timer_create` + `SIGEV_PULSE`, `TIMER_ABSTIME`, high-resolution tolerance) | `target/sdd/player.c` |
| `ClockCycles()` release-lateness histogram | `target/sdd/player.c`, `target/common/stats.c` |
| `devctl` (`__DIOF`/`__DION`) control surface | `target/sdd/sd_dcmd.h`, `dev_ctl.c`, `target/sdctl/` |
| SCHED_FIFO, runmask pinning, `posix_spawn` with sched attributes | `target/sdd/player.c`, `sut.c` |
| `procmgr_ability` privilege drop, `secpol` policy | `target/sdd/main.c`, `target/sdd/secpol/sdd.secpol` |
| `TraceEvent` user events (System Profiler), `slog2` | `target/sdd/trace.c` |
| Buildfile / mkqnximage integration | `image/` |

Not used (removed in QNX 8.0): APS, HAM, PPS, Qnet, io-pkt.

## The AI, and what it is not allowed to do

The Stunt Coordinator is Claude (default `claude-sonnet-5-5`, `--model claude-opus-5-5` for harder searches),
called through the Anthropic Messages API with tool use. It reads the scene summary, the SUT's *specification*
(`scenes/specs/aebd.md`, not its source code) and earlier results, states a hypothesis per take, aims stunts at
the moments that matter (it can inspect any signal window for free), and moves on to a *different* failure once
one is found.

It does **not** decide verdicts (the oracle on the target does), minimize (ddmin is engine code), or write
numbers into the report unchecked (a grounding validator replaces any paragraph containing a number that is not
in the stored results). Budget, 40-turn and token caps bound every campaign. Search quality, measured rather than
claimed: [`docs/demo/bench.md`](docs/demo/bench.md).

## Concepts

| Term | Meaning |
|---|---|
| Scene | YAML: data source (generator or recording), channels, signals, SUT, properties, search space |
| Reel | Compiled binary scene ([`docs/REEL_FORMAT.md`](docs/REEL_FORMAT.md)) uploaded to the target |
| Take | One replay with a set of stunts and a seed. Verdict: PASS, FAIL (CUT!), CRASH, INVALID |
| Stunt | A fault in a time window: `drop`, `stuck`, `noise`, `bias`, `delay`, `bitflip`, `flood`, `skew` |
| Property | `response` (trigger → expectation within a deadline), `max_gap`, `bound`, `never` — over truth signals and SUT outputs |
| Campaign | Budgeted search (agent or random) → minimize → verify → The Cut |
| The Cut | Minimal failing scene + exact replay command, reproduced N/N |

## Repository

```
target/   C: portable core (common/), QNX daemon (sdd/), sdctl, demo SUTs, tests, CMake toolchains
host/     Python: sd CLI, FastAPI server, campaign engine, Stunt Coordinator, simulator target
ui/       Stunt Board (React + TypeScript + Vite + uPlot)
scenes/   demo scenes, SUT specs, golden reel
image/    QNX buildfile snippet, mkqnximage guide, QEMU launcher
scripts/  build, deploy (QNX target + web replay), HIL smoke suite
docs/     ARCHITECTURE, PROTOCOL, REEL_FORMAT, API, QNX_EVIDENCE, DECISIONS, PROGRESS, codelab/, demo/
```

Docs: [Architecture](docs/ARCHITECTURE.md) · [Bridge protocol](docs/PROTOCOL.md) · [Reel format](docs/REEL_FORMAT.md)
· [Host API](docs/API.md) · [Decisions](docs/DECISIONS.md) · [Progress](docs/PROGRESS.md)
· Codelab: [Fake a sensor: a QNX 8.0 resource manager that replays IMU data](docs/codelab/fake-a-sensor.md)

## Limitations and roadmap

- QNX target code is unverified on real hardware/QEMU (see Status). First job with an SDP: `hil-smoke.sh all`.
- Open loop: the replayed world does not react to the SUT's brake. Closed-loop plant models are next.
- CAN "Mode A" (dev-can compatible devctls) is not implemented; the native Mode B framing is.
- Importers: candump and IMU CSV only. Roadmap: MCAP/ROS 2 bags, DBC signal import, CI runner images,
  QNX Hypervisor guests.

## Licence

Apache-2.0 ([LICENSE](LICENSE)). QNX is a trademark of BlackBerry Limited; this project is not affiliated with
or endorsed by BlackBerry or QNX. No QNX SDP binaries, images or licence files are included.
