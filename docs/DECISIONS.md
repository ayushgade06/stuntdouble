# Decisions

Each entry: what we decided, why, and what it costs. Newest last.

## D-001 — A host simulator target, labelled as such everywhere
**Context.** The build machine had no QNX SDP 8.0 licence or QNX target, so `sdd` cannot be compiled or run here.
**Decision.** Add a *simulated target* that speaks the same bridge protocol (`docs/PROTOCOL.md`) and runs takes in
virtual time. It does not re-implement anything: it calls the same portable C core that `sdd` links
(`target/common/*`: reel parser, fault engine, oracle, stream hash) and the same SUT logic (`*_logic.c`, shared with
the QNX `aebd`/`tiltalarm` mains through the `sd_sut_vt` vtable) through `ctypes` (`host/stuntdouble/native.py`).
**Honesty rules.** The hello carries `sim: true`, `qnx: null`; every take reports `timebase: "virtual"` and
`lateness_us: null`. The UI shows "SIMULATED TARGET · VIRTUAL TIME" on target cards, takes, campaigns and reports;
the Markdown report opens with a simulator banner; the CLI prints a note. No real-time number is ever produced by
the simulator. **Cost.** All demo numbers in this repo come from the simulator until someone runs
`scripts/hil-smoke.sh all` on QEMU or a Pi 5 and fills `docs/QNX_EVIDENCE.md`.

## D-002 — Radar frame carries an alive counter
`0x120` = distance (cm, u16 LE) · relative speed (cm/s, i16 LE, lead minus ego) · alive counter (u8). Real radar
frames carry one; it lets a correct consumer detect STUCK and DROP. The planted bug in `aebd-bug` is that it trusts
the last frame regardless. The fixed `aebd` treats a counter that has not advanced for > 60 ms as stale, extrapolates
TTC from the last fresh value and pre-brakes at ≥ 0.4.

## D-003 — Reel header is 64 bytes
The plan's header table summed to 68 bytes because of a trailing reserved u32. We dropped it: 64 B keeps every
section 8-byte aligned and matches the C struct. Python (`reel.py`) and C (`reel.h`) both assert 64.

## D-004 — Dependencies
Host: `fastapi` + `uvicorn` (REST/SSE), `pydantic` (scene validation, comes with FastAPI), `pyyaml` (scenes),
`anthropic` (Stunt Coordinator). Dev: `pytest`, `httpx` (FastAPI TestClient). No numpy: the generators integrate
at 1 ms in plain Python and compile a 20 s scene in ~50 ms. UI: React, uPlot (the only charting library),
lucide-react (icons), self-hosted IBM Plex and Barlow Condensed fonts. C: none beyond libc (+ QNX libs on target).

## D-005 — Windows host toolchain
The dev machine's WinLibs gcc lives under a path containing a space, which breaks `ld`. Workaround: a junction
`.toolchain-mingw64` and `GCC_EXEC_PREFIX` (see `scripts/build-native.sh`). Linux/CI use the system gcc.

## D-006 — The LLM proposes, deterministic code decides
The Stunt Coordinator (Claude, Anthropic Messages API tool use) only proposes stunts and writes hypotheses and a
mechanism paragraph. Verdicts come from the oracle running beside the replay; minimization (ddmin + window and
magnitude shrinking) and the 10× reproduction check are engine code (`ddmin.py`, `campaign.py`). The mechanism
paragraph passes a number-grounding validator (`report.py`): any number not present in the stored results replaces
the paragraph with a template. Missing API key → `E_NO_API_KEY`, never a silent fallback to random.
Default model `claude-sonnet-5-5` (fast, cheap per turn; override with `SD_MODEL` or `--model claude-opus-5-5`).
`tool_choice` is left at `auto` (forced tool choice is rejected by current models); the system prompt steers.

## D-007 — SUT paths are `/data/stuntdouble/bin/*` everywhere
Scenes, the simulator allowlist, the image buildfile and `deploy.sh` use the same paths, so a Cut produced on the
simulator replays unchanged against `sdd` on QNX.

## D-008 — Stunt windows may run past the scene end
A window that starts inside the scene but ends after it is clipped, not rejected, so random and agent proposals near
the end stay valid. A window that *starts* after the end is a validation error.

## D-009 — `purpose` hint in `go`
The host sends an advisory `purpose` (`search`, `minimize`, …). `sdd` ignores it. The simulator uses it to pace only
takes a human may be watching (`sd serve --pace N`), never minimize/verify takes. Pacing never changes results.

## D-010 — Built UI assets are not committed
`host/stuntdouble/static/` is a build output (`npm --prefix ui ci && npm --prefix ui run build`). The README and CI
build it. Committing it would bloat diffs and drift from source.

## D-011 — No QNX timing claims
Per the Everywhere licence guidance in the plan (§15.6) we publish only tool metrics (release lateness of our own
player, repro rates, takes-to-first-failure), labelled with the platform, and never QNX-vs-other-OS comparisons.
Whether tool timing stats may be shown has not been confirmed with QNX yet — **open item** before publishing any
lateness numbers from a real target.

## D-012 — The web deployment is a labelled, read-only replay
StuntDouble is a localhost tool: a take holds a TCP session to a target for its whole length, campaigns run for
minutes, and the simulator calls the native C core. None of that fits Vercel functions. So Vercel serves the same UI
built with `--mode replay`, reading static JSON that `scripts/export-replay.py` captures from the real FastAPI app over
a recorded SD_HOME (nothing synthesised; local paths scrubbed). State-changing calls return `E_REPLAY`, the campaign
event log is replayed in order like a late SSE subscriber, and a banner on every screen says it is a recorded replay
from the simulated target. The local build strips the replay code out entirely.
