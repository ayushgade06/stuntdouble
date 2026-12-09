# Demo video script (target ≤ 2:50)

Rules: public on YouTube, under 3:00, original or royalty-free music, your own voice (or TTS you have rights to),
English. **Show the project running on its device.** If the QEMU target is not available by recording time, say
plainly on screen that the demo runs on the simulated target, and show the QNX code instead of a QNX terminal.

| Time | Picture | Voice-over |
|---|---|---|
| 0:00–0:10 | Stunt Board: the CUT! banner snaps over a campaign | "This radar froze for 120 milliseconds. The car braked 10 milliseconds too late. StuntDouble found it, shrank it, and proved it, ten out of ten." |
| 0:10–0:30 | Title card; the 44% figure from the QNX SDV report | "Debugging and testing is the number-one pain for software-defined-vehicle developers. Benches are scarce, and the faults that matter are rare and hard to reproduce." |
| 0:30–0:50 | **QNX target terminal** (`uname -a`, `pidin` showing sdd and aebd, `ls /dev/stuntdouble`). *Fallback if no SDP:* `target/sdd/dev_ring.c` and `docs/QNX_EVIDENCE.md` scrolling, with the caption "QNX target code — demo below runs on the simulated target" | "StuntDouble is a QNX resource manager. Your unmodified app opens /dev/can0 and /dev/imu0, and gets a replayed world." |
| 0:50–1:10 | The Set screen → start a campaign; the baseline take's timeline (truth dashed, sensed solid) | "A scene describes the world and the requirement: when time-to-collision drops below two seconds, brake within 150 milliseconds. The baseline passes." |
| 1:10–1:55 | Agent campaign live: hypotheses in the Coordinator drawer, film strip, margins closing in, **CUT!**, minimizer 1000 ms → 120 ms, repro 10/10, The Cut card | "The Stunt Coordinator reads the spec, not the code, and forms a hypothesis per take. The oracle on the target alone decides pass or fail. When it breaks, delta debugging shrinks the failure to one 120-millisecond stunt, then re-runs it ten times." |
| 1:55–2:15 | `aebd_logic.c` stale-check (the `aebd` vs `aebd-bug` difference); re-run The Cut on the fixed build → PASS; `agent-report.junit.xml` | "One fix: treat a radar whose alive counter stops as stale. Three of the four Cuts now pass. The fourth, a radar that lies plausibly, still fails, and that's exactly what you want to know. Every Cut is a regression test, with JUnit for CI." |
| 2:15–2:35 | Evidence map table; System Profiler / traceprinter output if available | "Why QNX: resource-manager device paths, priority inheritance through message passing, absolute timer pulses, a privilege drop, and trace events for every stunt." |
| 2:35–2:50 | Logo + "Let the AI do the dangerous stunts." + repo URL | "StuntDouble. Let the AI do the dangerous stunts." |

## Recording checklist
- [ ] `uv run sd serve --pace 4` so takes stream at a watchable speed (pacing is cosmetic; results are identical).
- [ ] Use a fresh `SD_HOME` so the screens are clean; 1440p browser window, 100% zoom.
- [ ] Every number spoken must be on screen or in `docs/demo/` (the 120 ms, 10 ms, 10/10 and 3-of-4 figures are
      from `docs/demo/agent-report.md` and `fix-check.md`; re-check them after recording, because an agent run
      may find different Cuts).
- [ ] No QNX-vs-Linux comparisons. No lateness numbers unless QNX approved showing tool timing stats (D-011).
