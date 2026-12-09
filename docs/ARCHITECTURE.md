# Architecture

StuntDouble replays recorded or physics-generated sensor and CAN data into an **unmodified** QNX application
(the *system under test*, SUT) through real device paths, injects faults ("stunts") below the application, and
checks requirement properties against hidden ground truth. An AI coordinator searches for failing scenarios;
deterministic code minimizes each failure into **The Cut**: the smallest scenario that still breaks the
requirement, reproduced N times.

```mermaid
flowchart LR
  subgraph Host["Host (Linux / Windows / macOS · Python 3.12+)"]
    CLI["sd CLI"] --> CORE
    UI["Stunt Board (React + Vite)"] -- "REST + SSE (localhost)" --> API["FastAPI"] --> CORE
    CORE["core · scene compiler · campaign engine · ddmin · reports"] --> DB[("SQLite + runs/*.jsonl.gz")]
    CORE --> AG["Stunt Coordinator (Claude, tool use)"]
    CORE --> BC["bridge client"]
  end
  subgraph Target["QNX 8.0 target (QEMU x86_64 or Raspberry Pi 5)"]
    BR["bridge thread · TCP 7357"]
    PL["player thread · SCHED_FIFO · timer pulses"]
    FE["fault engine"]
    OR["oracle"]
    RM["resource managers /dev/stuntdouble/{can0,imu0,ctl}"]
    SUT["SUT, e.g. aebd (unmodified binary)"]
    BR --> PL --> FE --> RM
    RM <-- "open / read / write / devctl / select" --> SUT
    RM -- "SUT TX frames" --> OR
    PL -- "truth records" --> OR
    OR -- "verdict events" --> BR
  end
  BC <-- "JSON lines + reel upload" --> BR
  BC <-. "same protocol" .-> SIM["Simulated target (host, virtual time)"]
```

## Data flow of one take

1. **Scene → reel.** `scene.py` validates the YAML (pydantic, errors carry a field path), runs a generator
   (`gen/drive.py`, `gen/tilt.py`) or importer (`importers.py`: candump, IMU CSV), and encodes a binary **reel**
   (`reel.py`, format in `REEL_FORMAT.md`): channels, signal codecs, stunts (faults), properties, and time-ordered
   records. Truth records ride along in the reel but never reach the SUT.
2. **Upload + go.** The bridge client uploads the reel (size + SHA-256) and sends `go` (`PROTOCOL.md`).
3. **Replay.** The player releases each record at its timestamp. The fault engine (`common/faults.c`) rewrites,
   drops, delays, freezes, corrupts or floods records inside each stunt window; its randomness is
   xoshiro256** seeded from the take seed and the fault index, so a take is reproducible bit for bit
   (`stream_sha256` hashes what the SUT actually received).
4. **SUT.** The SUT reads `/dev/can0`, `/dev/imu0` and writes its outputs (e.g. brake frames) back. It is
   spawned by `sdd` under SCHED_FIFO from an allowlist.
5. **Oracle.** `common/props.c` evaluates properties over truth signals (`true_ttc`) and SUT outputs (`brake`):
   `response` (trigger edge → expectation within a deadline, with margin and latency), `max_gap` (heartbeat),
   `bound` and `never`. Margins are in ms: positive = slack left, negative = how late.
6. **Events.** The target streams JSON lines: `armed`, `stunt` on/off, `sig` samples, `tx`, `violation`, `done`
   (per-property verdicts, release-lateness histogram on QNX, stream hash, SUT exit).
7. **Store.** The host writes the events to `runs/<take>.jsonl.gz`, the verdict and stats to SQLite, and publishes
   them on an in-process bus (`bus.py`) that feeds SSE streams to the UI.

## Campaign

```
baseline take ──► search loop (budget N) ──► new failure? ──► ddmin over stunts
                    ▲   random | agent                         └► shrink window + magnitude
                    │                                             └► verify ×10 ──► The Cut (scene YAML + CLI)
                    └──── continue searching for a *different* failure ◄──────────┘
```

- **Random** (`campaign.py random_stunts`): seeded sampling from the scene's `search_space`.
- **Agent** (`agent.py`): Claude via the Anthropic Messages API with four tools — `run_take` (costs budget,
  requires a hypothesis), `get_window` (free; read signals of a previous take), `list_stunt_types`, `finish`.
  Caps: budget, 40 turns, token ceiling. Inputs: the scene summary, the SUT's *specification*
  (`scenes/specs/*.md`, never its source), and take results. It never sees verdict logic or the API key.
- **Minimization** (`ddmin.py`): Zeller's ddmin over the stunt set, then per-stunt binary search on start,
  end and magnitude (≤ 8 takes per parameter), every step a real take; memoized.
- **Verification**: the minimal scenario runs 10× with the same seed; `repro_k/10` is reported.
- **Dedup**: a failure whose (property, stunt type, channel, CAN id) set covers an existing finding is not
  minimized again; the agent is told to look for something different.
- **Reports** (`report.py`): Markdown, JSON, JUnit. Every number comes from stored results; the agent's mechanism
  paragraph is checked by a number-grounding validator.

## Code map

| Path | What |
|---|---|
| `target/common/` | Portable C11 core shared by `sdd` and the simulator: reel parser, fault engine, oracle, stats, event writer, sim loop |
| `target/sdd/` | QNX 8.0 daemon: resource managers, player, bridge, SUT lifecycle, trace/slog2, secpol |
| `target/examples/` | Demo SUTs (`aebd`, `tiltalarm`): QNX `main`s plus shared `*_logic.c` |
| `target/tests/` | C unit tests (host gcc) and `dev_smoke` (on target) |
| `host/stuntdouble/` | Python host: scene compiler, generators, bridge, simulator, core, campaign, agent, ddmin, reports, server, CLI |
| `ui/` | Stunt Board (React 19 + TypeScript, Vite) built into `host/stuntdouble/static` |
| `scenes/` | Demo scenes, SUT specs, golden reel |
| `image/`, `scripts/` | QNX image snippets, QEMU launcher, build/deploy/HIL smoke scripts |

## Threads and priorities on QNX (see `QNX_EVIDENCE.md` for file:line)

| Thread | Policy | Role |
|---|---|---|
| `sd-player` | SCHED_FIFO 60, optional runmask | Absolute timer pulses; releases records, runs fault engine and oracle ticks |
| resmgr pool | inherits client priority (message passing) | `io_read`/`io_write`/`io_notify`/`devctl` for the devices |
| `sd-bridge` | RR 10 | TCP protocol, event drain |
| `sd-reaper` | RR 10 | waits for the SUT, records exit/signal |
| SUT | SCHED_FIFO 40 (scene `sut.prio`) | the application under test |

## Security

- Host API binds to 127.0.0.1. Target bridge requires a token; SUT paths must be on the `sdd -s` allowlist.
- `sdd` drops abilities with `procmgr_ability` after init and ships a `secpol` policy.
- The Anthropic API key is read from the environment (`.env` is gitignored) and is only used server-side.
- The UI renders Markdown through a parser that emits React elements, never raw HTML.
