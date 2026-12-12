# Devpost submission draft — StuntDouble

**Category:** Developer Tooling & Host Tools
**Tagline (≤ 200 chars):** HIL testing for QNX 8.0 without the hardware: replay sensors and CAN into your unmodified app, let an AI stunt coordinator hunt for failures, get the minimal reproducible Cut.
**Built with:** QNX SDP 8.0, C11, resource managers, Python, FastAPI, React, TypeScript, uPlot, Claude (Anthropic API), SQLite
**Try it (read-only web replay of a recorded session):** https://stuntdouble-one.vercel.app/#/campaigns/c_ad7371cd5c46
**Repo:** `<public GitHub URL>` · **Video:** `<YouTube URL>` · **Codelab:** `<repo URL>/blob/main/docs/codelab/fake-a-sensor.md`

---

## Inspiration
QNX's 2026 SDV Developer Report (1,100 developers) names debugging and testing the #1 challenge, at 44%
([QNX press release](https://www.newswire.com/news/press-release-qnx-research-finds-automotive-developers-spend-more-than-22876192)).
HIL benches are scarce, the faults that matter (a radar that freezes for 120 ms right as the gap closes) are rare
and hard to reproduce, and QNX has no off-the-shelf virtual CAN or sensor replay. We wanted the stunt double the
film industry uses: something that takes the dangerous hits so the real thing does not have to.

## What it does
1. **Scene.** A YAML scene describes the world (a physics-generated highway approach, or a recorded candump/IMU
   CSV), the requirements (e.g. *when true time-to-collision drops below 2 s, brake ≥ 0.4 within 150 ms*), and a
   search space of faults.
2. **Take.** StuntDouble replays the scene into your **unmodified** QNX binary through real device paths
   (`/dev/can0`, `/dev/imu0`), injecting **stunts** below the application: drop, stuck, noise, bias, delay,
   bit flips, bus floods, clock skew. An oracle beside the replay checks every requirement against hidden ground
   truth and reports a margin in milliseconds.
3. **Campaign.** The **Stunt Coordinator** (Claude) reads the SUT's written spec, states a hypothesis per take,
   aims stunts at the moments that matter, and keeps looking for *different* failures until the budget is spent.
4. **CUT! → The Cut.** Every new failure is minimized by deterministic delta debugging (fewest stunts, shortest
   window, smallest magnitude), re-run 10×, and delivered as a scene file plus a one-line replay command. It is a
   regression test you can commit. Reports come out as Markdown, JSON and JUnit.

## How we built it — and how it uses QNX
The target daemon `sdd` is a QNX 8.0 resource manager that owns `/dev/stuntdouble/{can0,imu0,ctl}` (with
`/dev/can0`-style aliases so the SUT needs no changes). Full file:line map: `docs/QNX_EVIDENCE.md`.

| QNX mechanism | Why it matters here |
|---|---|
| Resource managers (`resmgr_attach`, iofunc, OCB extension) | The SUT reads a real device; no test hooks in the app |
| Deferred replies (`_RESMGR_NOREPLY` → `MsgReply`), `io_unblock`, `io_notify` | Blocking `read()` and `select()` behave as with a real driver |
| Priority inheritance through message passing | Server threads run at the SUT's priority, so the rig does not perturb what it tests |
| Timer pulses on absolute `CLOCK_MONOTONIC` deadlines, high-resolution tolerance | Records and stunts are released on time, deterministically |
| `ClockCycles()` lateness histogram | Every take reports how faithful the replay was (a tool metric) |
| `posix_spawn` with SCHED_FIFO, runmask | The SUT runs at its production priority |
| `devctl` control surface, `sdctl` | Status, abort, per-device controls |
| `procmgr_ability` drop + `secpol` policy | Least privilege after init |
| `TraceEvent` user events + `slog2` | Stunts and violations appear in the System Profiler timeline |

The fault engine, oracle and reel parser are portable C shared by `sdd` and a host simulator. The host is Python
(scene compiler, campaign engine, ddmin, reports, FastAPI REST/SSE), and the **Stunt Board** UI is React + uPlot
with a film-set language: clapperboard slates, a film strip of takes, hazard-striped stunt lanes, and a red CUT!.

## AI, with guard rails
Claude proposes experiments and writes narrative. It never decides a verdict: the oracle does. It never
minimizes: ddmin is engine code. And it never puts an unchecked number in a report: a grounding validator replaces
any paragraph containing a number that is not in the stored results. Budget, turn and token caps bound every
campaign. We measured instead of claiming. On the simulated target, over 5 seeds with a budget of 30 search takes,
the agent found a requirement violation in 5/5 runs (median 1 take); seeded random search found one in 3/5
(median 9 among the runs that found one) — `docs/demo/bench.md`. Small sample, one planted bug; the bench
script is in the repo so anyone can rerun it.

In one 12-take agent campaign it found **four distinct ways to break the braking requirement**: radar frames
dropped, frozen, delayed, or biased. Each was minimized to a single 120 ms stunt at the moment time-to-collision
crosses 2 s, and each reproduced 10/10. The one-line fix in `aebd` (a stale-data check on the radar's alive
counter) repairs three of them. The fourth, a radar that stays alive but lies by 15 m, still fails. That is
exactly the kind of finding a test engineer wants surfaced (`docs/demo/fix-check.md`).

## Challenges
- **No QNX target to run on.** We wrote `sdd` against the QNX 8.0 documentation and kept every mechanism in a
  file:line evidence map. It now **compiles with QNX SDP 8.0's `qcc` for x86_64 and aarch64le with zero errors**,
  but it has **not yet run on QNX**. The demo
  runs on a host simulator that speaks the same protocol and links the same C fault engine, oracle and SUT
  logic in virtual time. It is labelled "SIMULATED TARGET · VIRTUAL TIME" everywhere and makes no real-time
  claims. `scripts/hil-smoke.sh all` is the first thing to run with an SDP.
- Making minimization trustworthy: every ddmin and shrink step is a real take, and the verify step re-runs the
  final scenario 10×.
- Keeping the AI honest: the oracle decides, the validator checks numbers, the agent sees the spec but never the code.

## Accomplishments we're proud of
- End-to-end: scene → agent campaign → CUT! → minimal Cut → fix → PASS, in the CLI and live in the browser.
- Bit-for-bit reproducible takes (seeded fault engine plus a stream hash of what the SUT received).
- 27 Python tests and 180 C checks, including a golden reel byte-compared between Python and C.
- A 45-minute codelab: *Fake a sensor: write a QNX 8.0 resource manager that replays IMU data with timer pulses.*

## What we learned
Most of the hard work in fault injection is not injecting the fault. It is proving that the failure you found is
real, minimal and reproducible. Delta debugging plus an oracle with millisecond margins turned "the car braked
late once" into a 120 ms, single-stunt regression test.

## What's next
Run the acceptance suite on QEMU and a Raspberry Pi 5; closed-loop plant models; MCAP/ROS 2 and DBC import;
CAN dev-can compatibility mode; CI runner images; QNX Hypervisor guests.

## Built with / context
Built in Pune, India, for the QNX Global Hackathon 2026. Apache-2.0. Not affiliated with BlackBerry/QNX.
