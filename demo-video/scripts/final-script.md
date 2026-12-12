# StuntDouble: final narration script

**Target:** 2:40–2:50 finished (hard limit < 3:00). ~300 spoken words, about 2:15 of speech at 135 wpm, plus pauses,
the signature beat and a 5 s end card. If you read 15–20% slower, use the **Cut order** at the bottom.

**Central message (the one sentence a judge should repeat):**
> StuntDouble lets an AI hunt for the fault that breaks your unmodified QNX app, then hands you the smallest test that
> reproduces it, every time.

Every number below is from the recorded campaign `c_ad7371cd5c46` (simulated target). Sources are in §Fact table.

---

## 1 · HOOK (0:00–0:12)

**REC-001**
**What I say:** "This radar froze for a hundred and twenty milliseconds. And the car braked ten milliseconds too late."
**Delivery:** calm, close to the mic, like reporting a crash. Land hard on "froze" and "too late". Not dramatic, factual.
**Pause before:** 0 s (the film opens on your voice). **Pause after:** 1 s (the CUT! banner lands here).
**Estimated duration:** 6 s. **Takes:** 3.
**Visual cue:** the take timeline full screen. The dashed *true* distance keeps falling while the solid *radar* line goes flat under a hazard-striped band. A red CUT! slams in on "too late".

**REC-002**
**What I say:** "Nobody wrote that test. An AI found it, shrank it, and proved it. Ten times out of ten."
**Delivery:** a slight lift and quicker. Three beats on "found it, shrank it, proved it". Pause, then "ten times out of ten" slower.
**Pause before:** 1 s. **Pause after:** 2 s.
**Estimated duration:** 6 s. **Takes:** 3.
**Visual cue:** The Cut card. The "10/10" counter ticks up on "ten out of ten".

## 2 · PROBLEM (0:12–0:24)

**REC-003**
**What I say:** "For software-defined vehicle developers, testing and debugging is the number one challenge."
**Delivery:** steady, informative. Stress "number one".
**Pause before:** 2 s. **Pause after:** 1 s. **Estimated duration:** 5 s. **Takes:** 1.
**Visual cue:** kinetic type on paper-white: **44%** · "debugging & testing: #1 challenge" · source tag "QNX 2026 SDV Developer Report".

**REC-004**
**What I say:** "Test benches are scarce. And the faults that matter happen once in the field… and never on the bench."
**Delivery:** a little weary, relatable. A real pause before "and never on the bench".
**Pause before:** 1 s. **Pause after:** 2 s. **Estimated duration:** 6 s. **Takes:** 1.
**Visual cue:** three fast text cards: `BENCH: BOOKED` → `FAULT: ONCE` → `REPRO: 0/10`.

## 3 · REVEAL (0:24–0:45)

**REC-005**
**What I say:** "So I built StuntDouble. Hardware-in-the-loop testing for QNX eight, without the hardware."
**Delivery:** a confident turn; this is the reveal. Small smile. Say "StuntDouble" clearly as one word, stressing "STUNT". Say "Q-N-X" as letters.
**Pause before:** 2 s. **Pause after:** 1 s. **Estimated duration:** 6 s. **Takes:** 3.
**Visual cue:** a clapper-stripe wipe, then the logo lock-up "STUNTDOUBLE", then the real Stunt Board (the Set screen) full screen.

**REC-006**
**What I say:** "Your unmodified app opens the same device paths it would in the car. It gets a replayed world. And then we do the stunts: frozen sensors, dropped frames, delays, bit flips."
**Delivery:** a little faster and playful on the stunt list, but even.
**Pause before:** 1 s. **Pause after:** 2 s. **Estimated duration:** 10 s. **Takes:** 1.
**Visual cue:** highlight `/dev/stuntdouble/can0` and `imu0` in the Targets card. Then stunt chips (DROP, STUCK, DELAY, BITFLIP) light up one per word.

## 4 · DEMONSTRATION (0:45–1:20)

**REC-007**
**What I say:** "Here's a demo braking controller, with a bug I planted. Its requirement: when time-to-collision drops below two seconds, brake within a hundred and fifty milliseconds."
**Delivery:** explanatory, unhurried. Stress "a hundred and fifty milliseconds".
**Pause before:** 2 s. **Pause after:** 1 s. **Estimated duration:** 10 s. **Takes:** 1.
**Visual cue:** the scene's requirement R1 highlighted: "when true_ttc < 2.0, brake >= 0.4 within 150 ms".

**REC-008**
**What I say:** "Now the Stunt Coordinator takes over. It's Claude. It reads the spec, not the source code, and states a hypothesis before every take."
**Delivery:** a bit of energy; this is the AI. "not the source code" slightly emphasised.
**Pause before:** 1 s. **Pause after:** 1 s. **Estimated duration:** 8 s. **Takes:** 1.
**Visual cue:** a live campaign streaming. The Coordinator log fills with hypotheses and the film strip rolls takes in.

**REC-009**
**What I say:** "Take seven: 'a stuck radar should hold a stale distance and delay braking.'… Cut!"
**Delivery:** read the quote as a quote, a touch lower. Beat. Then "Cut!" crisp and short, like a director, not shouted.
**Pause before:** 1 s. **Pause after:** 1.5 s. **Estimated duration:** 7 s. **Takes:** 3. ★ signature moment
**Visual cue:** zoom on the take 07 hypothesis. On "Cut!" the red CUT! banner and a clapper clack.

**REC-010**
**What I say:** "The AI only proposes. An oracle checks every requirement against the hidden truth, and it alone decides pass or fail."
**Delivery:** firm and reassuring. This is the trust line.
**Pause before:** 1 s. **Pause after:** 2 s. **Estimated duration:** 8 s. **Takes:** 1.
**Visual cue:** the timeline legend highlighted: "truth (hidden from SUT)" vs "what the SUT sees"; the violation flag.

## 5 · CORE INNOVATION: THE CUT (1:20–1:42)

**REC-011**
**What I say:** "Then delta debugging shrinks the failure. A thousand milliseconds… five hundred… a hundred and twenty. One stunt."
**Delivery:** slow down. Each number a step down, like counting a countdown. Space them.
**Pause before:** 2 s. **Pause after:** 1 s. **Estimated duration:** 9 s. **Takes:** 3.
**Visual cue:** the minimizer steps; the hazard band visibly narrows 1000 → 500 → 120 ms.

**REC-012**
**What I say:** "It replays it ten times. Ten out of ten. That's The Cut: a scene file and a one-line command you commit as a regression test."
**Delivery:** satisfied, matter-of-fact. "The Cut" as a name.
**Pause before:** 1 s. **Pause after:** 2 s. **Estimated duration:** 9 s. **Takes:** 2.
**Visual cue:** The Cut card: 10/10, then the Copy CLI command typed out in mono.

## 6 · PROOF (1:42–2:08)

**REC-013**
**What I say:** "In one twelve-take campaign, it found four different ways to break that requirement."
**Delivery:** a proud but understated fact. Stress "four".
**Pause before:** 2 s. **Pause after:** 1 s. **Estimated duration:** 5 s. **Takes:** 1.
**Visual cue:** four Cut cards stack: DROP · STUCK · DELAY · BIAS, each "10/10".

**REC-014**
**What I say:** "One fix, treat a radar whose alive counter stops as stale, and three of the four now pass."
**Delivery:** quick through the fix, land on "three of the four".
**Pause before:** 1 s. **Pause after:** 1 s. **Estimated duration:** 6 s. **Takes:** 1.
**Visual cue:** split: `aebd-bug` CUT! ×4 | `aebd` PASS ×3, CUT! ×1 (from `docs/demo/fix-check.md`).

**REC-015**
**What I say:** "The fourth is a radar that stays alive but lies by fifteen metres. It still fails. And that's exactly what you want to know, before the car does."
**Delivery:** slower, serious. Pause after "It still fails." Close warm on "before the car does".
**Pause before:** 1 s. **Pause after:** 2 s. **Estimated duration:** 9 s. **Takes:** 2.
**Visual cue:** the BIAS Cut row stays red; the others turn green.

## 7 · TECHNICAL DEPTH: WHY QNX (2:08–2:32)

**REC-016**
**What I say:** "Underneath, it's real QNX code: resource managers with deferred replies, timer pulses on absolute deadlines, and the rig serves your app at your app's own priority, so the test doesn't disturb what it's testing."
**Delivery:** confident, technical, not rushed. Breathe at the commas.
**Pause before:** 2 s. **Pause after:** 1 s. **Estimated duration:** 13 s. **Takes:** 2.
**Visual cue:** a code montage with each call highlighted as you say it: `resmgr_attach` / `_RESMGR_NOREPLY` → `MsgReply` (dev_ring.c), `timer_create` + `SIGEV_PULSE` + `TIMER_ABSTIME` (player.c), `SCHED_FIFO` (sut.c).

**REC-017**
**What I say:** "This demo runs on the simulated target, with the same C fault engine and oracle. The QNX daemon now compiles with QNX eight point oh's own compiler, for x86 and Raspberry Pi five. Running it on the target is next."
**Delivery:** plain and honest. No apology tone.
**Pause before:** 1 s. **Pause after:** 2 s. **Estimated duration:** 12 s. **Takes:** 2.
**Visual cue:** the "SIMULATED TARGET · VIRTUAL TIME" badge from the product, then on "compiles" a 3–4 s terminal clip: `[34/34] Linking C executable sdd` and `file build-qnx-aarch64le/sdd` → `ARM aarch64 … ldqnx-64.so.2`.

## 8 · CLOSE (2:32–2:48)

**REC-018**
**What I say:** "Remember that frozen radar? Now it's a regression test."
**Delivery:** callback, warm, a slight smile.
**Pause before:** 2 s. **Pause after:** 1 s. **Estimated duration:** 4 s. **Takes:** 3.
**Visual cue:** back to the hook timeline, now with a green PASS on the fixed build.

**REC-019**
**What I say:** "StuntDouble. Let the AI do the dangerous stunts."
**Delivery:** slowest line of the film. A beat after "StuntDouble". Finish downward, not upward.
**Pause before:** 1 s. **Pause after:** 3 s (music resolves). **Estimated duration:** 4 s. **Takes:** 3.
**Visual cue:** end card: STUNTDOUBLE · "Let the AI do the dangerous stunts." · repo URL · "Apache-2.0 · QNX 8.0 · Developer Tooling".

---

## Word count and timing
19 units, ~300 words. Estimated speech ~2:15, plus planned pauses ~25 s, ≈ **2:40**, plus a 5 s end-card tail ≈ **2:45**.

## Cut order (remove in this order if the cut runs long)
1. REC-006, second sentence → keep only "It gets a replayed world." (−5 s)
2. REC-017, first sentence only → keep "The QNX daemon now compiles with QNX eight point oh's own compiler. Running it on the target is next." **Do not remove the on-screen simulated badge.** (−4 s)
3. REC-012 → drop "a scene file and" (−2 s)
4. REC-004 → keep only "Test benches are scarce." (−3 s)
5. REC-010 → shorten to "The AI only proposes. An oracle decides pass or fail." (−3 s)
6. REC-018 (callback) → cut and go straight to REC-019 (−5 s)

**Never cut:** REC-001/002 (hook), REC-005 (reveal), REC-009 (signature), REC-011/012 (core innovation), REC-016 (QNX, Stage One gate), REC-019 (close).

## Fact table (every claim → evidence → treatment)

| Claim in script | Source | Evidence | Video treatment |
|---|---|---|---|
| Radar froze 120 ms; braked 10 ms late | `docs/demo/agent-report.md` Finding 2 | "STUCK can0 0x120 @ 14.38s for 120 ms … latency 160 ms … margin of -10 ms" | Take timeline + CUT! |
| Found, shrunk, proved 10/10 | agent-report Finding 2 "Reproduced: 10/10" | DB `c_ad7371cd5c46` | Cut card 10/10 |
| Testing/debugging #1 challenge (44%) | QNX 2026 SDV Developer Report, via the [QNX press release](https://www.newswire.com/news/press-release-qnx-research-finds-automotive-developers-spend-more-than-22876192) (cited in HACKATHON_PROJECT_PLAN §3.1 [F]) | press release | Text card with source tag |
| Unmodified app, same device paths | README "Why"; `target/sdd/dev_ring.c:163` `resmgr_attach` | code | Targets card devices list |
| Stunts: frozen, dropped, delays, bit flips | README Concepts; `target/common` fault engine, `test_faults.c` (98 checks) | code + tests | Stunt chips |
| Demo controller with a planted bug | `target/examples/aebd/aebd_logic.c:51` "BUG variant: trusts the last value whatever its age" | code | Spoken; the label "demo SUT · planted bug" on screen |
| R1: TTC < 2 s → brake ≥ 0.4 within 150 ms | `scenes/specs/aebd.md` R1; API scene props | spec | Highlight in the scene |
| Coordinator is Claude, reads the spec not the source | `host/stuntdouble/agent_prompt.md:26` "You are not told how the SUT is implemented"; UI "claude-sonnet-5-5" | code + UI | Coordinator drawer |
| Take 7 hypothesis quote | agent-report Takes row 7 | exact text | Zoom on the hypothesis |
| Oracle alone decides | README "The AI, and what it is not allowed to do"; UI "The on-target oracle alone decides PASS or CUT!" | UI text | Legend + drawer |
| 1000 → 500 → 120 ms, 1 stunt | agent-report Finding 2 minimize rows (1000 @13.5s → 500 → 260 → 140 → 120) | DB | Minimizer steps |
| Scene file + one-line command | Cut card "Copy YAML / Copy CLI"; `docs/demo/cuts/` | UI + files | Cut card |
| 12-take campaign, 4 different ways | agent-report: budget 12; Findings 4 (DROP, STUCK, DELAY, BIAS) | DB | 4 Cut cards |
| Fix → 3 of 4 pass; 4th lies by 15 m | `docs/demo/fix-check.md` | replay table | Split table |
| resmgr + deferred replies; timer pulses on absolute deadlines; app's own priority | `dev_ring.c:65,70,163`; `player.c:53-65`; README "Priority inheritance through message passing" | code | Code montage |
| Simulated target; daemon written, not yet run on QNX | README Status table; `docs/QNX_EVIDENCE.md` | docs | Product's own SIM badge |

**Not claimed on purpose:** no real-time numbers, no QNX-vs-Linux comparison (licence 4.6(i), plan §15.6), no claim that
`sdd` runs on QNX today, no customer or user numbers, no "first ever".
