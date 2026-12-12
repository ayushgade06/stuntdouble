# Progress

Status as of 2026-12-12. Milestones follow the plan's compressed track; "verified" means a test or recorded run
in this repo shows it working.

| Milestone | State | Evidence |
|---|---|---|
| M0 Environment (QNX SDP, QEMU image) | SDP 8.0 installed (`D:\qnx800`, Windows 11): **`qcc` build verified** for x86_64 and aarch64le. QEMU image not built (no emulator installed) | `scripts/build-target.sh`, `docs/QNX_EVIDENCE.md` (Build evidence); `image/mkqnximage.md` not run |
| M1 Reel format (C + Python), golden reel | Verified | `target/tests/test_reel.c` (21 checks incl. golden), `host/tests/test_reel_scene.py` (byte-identical golden) |
| M2/M3 Player, IMU + CAN resource managers, fault engine | Fault engine verified on host (98 checks); resmgr/player code **compiles with `qcc` 12.2.0** for QNX 8.0, not run | `target/tests/test_faults.c`, `target/sdd/*`, `docs/QNX_EVIDENCE.md` |
| M4 Oracle, SUT lifecycle, bridge, `sd take run` | Oracle verified (26 checks); bridge + CLI verified against the simulated target over TCP; `sdd` side written, not run | `test_props.c`, `test_json.c` (23), `host/tests/test_sim_e2e.py` |
| M5 Drive generator, scenes, `aebd` (bug + fix) | Verified in simulation: bug fails, fix passes, deterministic stream hash | `target/tests/test_sim.c` (14), `test_sim_e2e.py`, `docs/demo/fix-check.md` |
| M6 Campaign (agent + random), ddmin, verify, reports | Verified, incl. live runs with the Anthropic API | `docs/demo/agent-campaign.txt`, `agent-report.md`, `bench.md`, `host/tests/test_agent.py`, `test_ddmin_report.py` |
| M7 Server + Stunt Board UI | Verified in Chrome against the live API: set screen, random and agent campaigns streaming live, The Cut card, minimizer steps | `host/tests/test_server.py`; UI self-check `npm --prefix ui test` |
| M8 QNX hardening (secpol, `procmgr_ability`, TraceEvent, runmask) | Compiles; `sdd.secpol` compiles with `secpolcompile`; not run | `target/sdd/main.c`, `trace.c`, `secpol/` |
| M9 Raspberry Pi 5 | aarch64le binaries build with `qcc`; no board | — |
| M10 Soak / timing evidence | Blocked on M0 | `scripts/hil-smoke.sh timing` ready |
| M11 Docs, evidence map, codelab | Done | README, `docs/*`, `docs/codelab/fake-a-sensor.md` |
| M12 Video + submission | Materials drafted; recording and publishing need a human | `docs/submission/` |

## Test totals (last run)

- C (host gcc): test_reel 19 + golden, test_faults 98, test_props 26, test_sim 14, test_json 23 — all pass.
- Python: 27 tests pass (`cd host && uv run pytest`), including real TCP + C engine integration and a scripted-LLM
  agent loop.
- UI: TypeScript strict build + `selfcheck.ts` pass.

## Bugs found and fixed during verification

- Simulator crashed on a malformed `go.sut` (string instead of object) → now `E_FORMAT` (test added).
- Socket resets surfaced as raw `ConnectionResetError` → `TargetError E_DISCONNECTED`.
- Campaigns left "running" forever after a server restart → marked interrupted at server start.
- Signal names in live `sig` events were the 16-byte reel names → full names restored.
- UI compared margins in different units (a `bound` margin of 0 shown as "worst") → failing props first, then ms.
- UI counted minimize/verify takes against the search budget ("28/8") → search takes only.
- Cut scenes were indistinguishable in pickers (all named after the parent scene) → listed by Cut id.
- Cut replay commands embedded absolute local paths → Cut ids (portable).
- Stunt Coordinator finished with budget left after one finding → prompt requires using the budget.
- Pacing slowed engine-owned minimize/verify takes → pacing applies only to watched takes (D-009).

## Deployment

Read-only web replay live at https://stuntdouble-one.vercel.app (Vercel, static). Verified 2026-12-09: campaign, 4 Cuts, take charts, report
and takes list render from the deployed snapshot; the CLI's `.env.local` token is not served (404). Redeploy:
`SD_HOME=<recorded home> scripts/deploy-web.sh`.

## Open items (need a human or a licence)

1. Boot a QNX 8.0 target (QEMU image or Pi 5; the `qcc` build is done), run `dev_smoke` and `hil-smoke.sh all`,
   paste outputs into `docs/QNX_EVIDENCE.md`. Expect some compile fixes (see that doc's risk list).
2. Ask QNX (Discord/Devpost) whether tool timing stats may be shown under the Everywhere licence (D-011).
3. Create the public GitHub repo, push, check the Apache-2.0 licence is detected.
4. Record and upload the demo video; fill in the Devpost form (`docs/submission/`).
