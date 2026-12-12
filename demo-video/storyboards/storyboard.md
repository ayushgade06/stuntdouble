# StuntDouble demo film: creative direction & storyboard

## 1. Creative direction

| | |
|---|---|
| **Video concept** | *"The stunt that broke the brakes."* We open on a real failure the AI found: a radar that froze for 120 ms and a brake that came 10 ms late. Then we rewind and show how a tool found, shrank and proved it, without hardware. |
| **Central message** | StuntDouble lets an AI hunt for the fault that breaks your unmodified QNX app, then hands you the smallest test that reproduces it, every time. |
| **Creative theme** | The film set, which is the product's own language: Scene, Take, Stunt, CUT!, The Cut, Stunt Coordinator. The film *is* a shoot. Kickers read like slates ("TAKE 07"). |
| **Narrative style** | First-person builder, calm and precise. Show the evidence, then say the number. Dry wit only in "Cut!". |
| **Opening hook** | Hook #3, "The frozen line" (scored below): real take timeline, truth vs what the radar reports, CUT!, exact numbers. |
| **Visual identity** | The Stunt Board itself, full screen at 1920×1080 (no browser frame, no desktop). Between product shots: flat `#0f0f10` stages with Barlow Condensed type. Two paper-white contrast cards (Problem, Proof). |
| **Colour palette** | BG `#0f0f10` · panel `#18181b` · text `#ededed` · hazard `#ffc400` (stunts only) · CUT red `#ff3b30` (violations only) · take green `#2bd576` (passes only) · paper `#f3f1ec` for contrast cards. |
| **Typography** | Barlow Condensed 600/700 (statements, kickers) · IBM Plex Sans (explanation) · IBM Plex Mono (labels, code, evidence tags). These are the product's own fonts. |
| **Motion style** | One slow camera push per product shot (≤3 keys, same easing everywhere). One highlight at a time with the rest dimmed. Hard cut and clapper wipe only at CUT! and the reveal; crossfades elsewhere. No glitch effects, no spinning 3D. |
| **Music direction** | Original synth bed, built in code. Low pulse ~90 BPM under the hook (tension), drops out on the first CUT!, lifts at the reveal, thins under the technical scenes, resolves on a major chord at the end card. About −20 dB under the voice, ducked. |
| **Pacing** | The hook and problem change visuals every ≤4 s. The demo holds longer (5–8 s) so the UI can be read. A breath before every scene. |
| **Signature demonstration** | **Take 07 → CUT! → the shrink.** The hypothesis appears, the radar line freezes while the dashed truth keeps falling, CUT! slams in, then the hazard band narrows 1000 → 500 → 120 ms and the 10/10 counter fills. |
| **Closing concept** | Callback. The same frozen-radar timeline, now labelled REGRESSION TEST · PASS on the fixed build. The tagline over the end card. |

## 2. Hook candidates (10) and scoring

| # | Opening line | Opening visual | Audio | Why it works | Dur | Attn | Curio | Relev | Orig | Visual | Memo | **Total /60** |
|---|---|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|
| 1 | "Your car's radar just froze. Did it brake in time?" | Highway generator chart | Low pulse | Question with personal stakes | 5 s | 8 | 8 | 7 | 6 | 6 | 6 | 41 |
| 2 | "Nobody wrote this test. An AI found it." | The Cut card 10/10 | Click | Curiosity about an AI | 5 s | 7 | 8 | 9 | 7 | 6 | 7 | 44 |
| **3** | **"This radar froze for a hundred and twenty milliseconds. And the car braked ten milliseconds too late."** | **Real take timeline: truth line falls, radar line flat under hazard stripes, CUT!** | **Pulse → silence → clack** | **Unexpected outcome + exact numbers + the product in frame 1. The line visibly does what the voice says** | **6 s** | **9** | **9** | **10** | **8** | **9** | **9** | **54** |
| 4 | "Ten milliseconds. That's how late this brake was." | Big "10 ms" type | Tick | Punchy number | 4 s | 8 | 7 | 8 | 7 | 6 | 8 | 44 |
| 5 | "Crash-testing a car is expensive. Crash-testing its code shouldn't be." | Kinetic type | Pad | Contrarian | 5 s | 7 | 6 | 8 | 6 | 4 | 7 | 38 |
| 6 | "Hollywood never risks the star. Why do we risk the car?" | Clapper → board | Clack | Metaphor first | 5 s | 7 | 7 | 6 | 8 | 6 | 7 | 41 |
| 7 | "Debugging is the number one pain for vehicle developers." | 44% stat | Pad | Credible stat | 5 s | 5 | 4 | 8 | 3 | 4 | 4 | 28 |
| 8 | "What if an AI could break your brakes, before the road does?" | Coordinator log streaming | Pulse | Provocative | 5 s | 8 | 8 | 8 | 6 | 7 | 7 | 44 |
| 9 | "Hardware-in-the-loop testing… without the hardware." | Product name | Pad | Paradox | 4 s | 6 | 7 | 9 | 6 | 4 | 7 | 39 |
| 10 | "Watch this line." (silence) "That's a frozen radar." | Timeline, a highlight on the flat line | Silence → clack | Pure curiosity gap | 5 s | 9 | 9 | 8 | 7 | 8 | 7 | 48 |

**Selected: #3.** It is genuine (every number is in `agent-report.md`), understandable without context ("radar froze, brake late"), and connected to the product's signature output. The demo pays it off in full. #2 becomes our second line (REC-002), and #9 becomes the reveal line.

### 10-second hook test (#3 + REC-002)
- Would someone stop scrolling? Yes: a car, a frozen sensor and an exact failure, in plain words.
- Understandable to a stranger? Yes: no jargon until 0:12.
- Creates curiosity? Yes: *who* found it, and how does an AI "shrink" a failure?
- Visual reinforces the statement? Yes: the radar line visibly flattens while the truth line keeps dropping, then CUT!.
- Want to see the result? Yes: "proved it, ten out of ten" promises proof.

### 30-second retention test (0:00–0:30)
By 0:30 a viewer knows the problem (rare faults that never reproduce on a bench), why it matters (it's the brakes, and testing is the #1 pain), and what's interesting (an AI found a 120 ms fault and a tool proved it 10/10, without hardware). The product appears at 0:00 and is named at ~0:26. No team intro, no tech list, no logo-first.

## 3. Story arc
Hook (result) → Problem → Reveal → How it works (device paths + stunts) → Demo (requirement → AI hypothesis → CUT!) → Trust (the oracle decides) → **Core innovation (shrink → 10/10 → The Cut)** → Proof (4 ways, fix, honest 4th) → Technical depth (QNX mechanisms, honest sim badge) → Callback close.

## 4. Judging-criteria map

| Criterion (official, equal weight) | Script | Visual evidence |
|---|---|---|
| **Stage One: fits theme, uses QNX** | REC-005, REC-016, REC-017 | Code montage of `resmgr_attach`, `MsgReply`, `timer_create`/`SIGEV_PULSE`, `SCHED_FIFO` with file names; `/dev/stuntdouble/can0` in the UI |
| **Technological Implementation** (tie-break) | REC-010, REC-011, REC-012, REC-016 | Oracle legend, minimizer steps, 10/10 verify, real QNX code |
| **Design** (complete product experience) | REC-006 → REC-012 | Full-screen Stunt Board: Set → Campaign → Take timeline → The Cut → Report |
| **Potential Impact** (real problem; why real-time) | REC-003, REC-004, REC-015, REC-016 | 44% stat with source; "before the car does"; the priority line |
| **Innovation & AI Creativity** | REC-002, REC-008, REC-009, REC-013 | Hypotheses on screen; 4 distinct Cuts; AI proposes / oracle decides |
| Bonus: Best use of QNX-specific tech | REC-016 | Resource managers, message passing (deferred `MsgReply`), timer pulses, priorities |

## 5. Scene-by-scene storyboard

Times are planned and will be re-timed to the real recording. "Footage" means real captured product unless it is marked
GRAPHIC. Every product shot is the **full 1920×1080 Stunt Board**, captured with Playwright (no browser chrome).
Recorded campaign = `c_ad7371cd5c46` served from `project/sdhome_recorded` (exact numbers). Live campaign = a
fresh run during capture (motion only; no numbers are spoken over it).

| Time | Scene | REC | Narration | Visual direction | On-screen text | Editing / sound |
|---|---|---|---|---|---|---|
| 0:00–0:07 | **01 HOOK** | 001 | "This radar froze for a hundred and twenty milliseconds. And the car braked ten milliseconds too late." | Full-screen **take timeline of the STUCK 120 ms Cut** (a verify take). Slow push into the DISTANCE lane: the dashed truth falls while the solid radar line goes flat inside the hazard band. Then the BRAKE lane rises late. On "too late": the red **CUT!** banner (real product banner frame) | Kicker `TAKE 07 · aeb-highway`. Callouts appear on the words: "radar: frozen" (yellow), "brake: +160 ms vs 150 ms limit" (red) | Low pulse from frame 0, stops dead on "too late", then a clapper **clack** |
| 0:07–0:13 | **01b** | 002 | "Nobody wrote that test. An AI found it, shrank it, and proved it. Ten times out of ten." | Cut to the **The Cut card** (crop away the local path). Three words pop as stamps on "found / shrank / proved". The 10/10 counter ticks 1→10 | `FOUND · SHRUNK · PROVED` | Ticks ×10, soft |
| 0:13–0:19 | **02 PROBLEM** | 003 | "For software-defined vehicle developers, testing and debugging is the number one challenge." | GRAPHIC, paper-white card (wipe in): a giant **44%** | "Debugging & testing: the #1 challenge" · source tag `QNX 2026 SDV DEVELOPER REPORT · 1,100 DEVELOPERS` | Pad, no beat |
| 0:19–0:25 | **02b** | 004 | "Test benches are scarce. And the faults that matter happen once in the field… and never on the bench." | GRAPHIC: three cards cut every ~2 s | `BENCH: BOOKED` → `FAULT: ONCE` → `REPRO: 0/10` (red) | Whoosh per card |
| 0:25–0:31 | **03 REVEAL** | 005 | "So I built StuntDouble. Hardware-in-the-loop testing for QNX eight, without the hardware." | Clapper-stripe wipe → logo lock-up **STUNTDOUBLE / STUNT BOARD** → it slides aside as the real **Set screen** fills the frame | `HARDWARE-IN-THE-LOOP TESTING FOR QNX 8.0 — WITHOUT THE HARDWARE` | Music lifts (reveal) |
| 0:31–0:41 | **03b HOW** | 006 | "Your unmodified app opens the same device paths… frozen sensors, dropped frames, delays, bit flips." | Set screen, push to the Targets card. Highlight the device list `/dev/stuntdouble/can0`, `imu0` (DOM box). Then GRAPHIC stunt chips in product style (DROP · STUCK · DELAY · BITFLIP) light up per word | `same device paths · no test hooks` | Click per chip |
| 0:41–0:51 | **04 SCENE** | 007 | "Here's a demo braking controller, with a bug I planted… within a hundred and fifty milliseconds." | **Scenes screen** (aeb-highway) full frame. Highlight property R1 | `R1 · when true TTC < 2.0 s → brake ≥ 0.4 within 150 ms` · small label `demo SUT · planted bug` | — |
| 0:51–0:59 | **04b AI** | 008 | "Now the Stunt Coordinator takes over. It's Claude…" | **Live campaign clip** (fixed camera, real streaming): the Coordinator log adds hypotheses and the film strip rolls. Speed badge if sped up | `STUNT COORDINATOR · claude-sonnet-5-5 · reads the spec, not the code` | Pulse returns, quiet |
| 0:59–1:06 | **04c ★ SIGNATURE** | 009 | "Take seven: 'a stuck radar should hold a stale distance and delay braking.'… Cut!" | Recorded campaign, **take 07 screen**: zoom on the Coordinator hypothesis (exact quote). On "Cut!" a hard cut to the CUT! badge, push out to the timeline: STUCK band 13.50 s for 1000 ms | Hypothesis in italics, as in the product | Silence before "Cut!", then **clack** + a red flash frame (2 frames, subtle) |
| 1:06–1:14 | **04d TRUST** | 010 | "The AI only proposes. An oracle checks every requirement against the hidden truth, and it alone decides pass or fail." | Same timeline. Highlight the legend: "truth (hidden from SUT)" vs "what the SUT sees", then the violation flag | `AI PROPOSES → ORACLE DECIDES` | — |
| 1:14–1:24 | **05 SHRINK** | 011 | "Then delta debugging shrinks the failure. A thousand milliseconds… five hundred… a hundred and twenty. One stunt." | GRAPHIC built from real minimizer rows: the hazard band on a mini timeline narrows **1000 → 500 → 260 → 140 → 120 ms**, each step labelled CUT!/PASS as recorded. Then cut to the **Minimizer panel** in the product | Step labels with real start times (13.50 s → 14.00 → 14.24 → 14.36 → 14.38 s) | A tick per step, a deeper tick on 120 |
| 1:24–1:33 | **05b THE CUT** | 012 | "It replays it ten times. Ten out of ten. That's The Cut…" | **Cut card** full frame (STUCK finding): 10/10 highlight, then the "Copy CLI" command typed in a mono overlay: `sd take run aeb-highway-r1-brake-response-341eba --target sim …` | `THE CUT · 1 stunt · 10/10 · commit it` | Ticks ×10 |
| 1:33–1:39 | **06 PROOF** | 013 | "In one twelve-take campaign, it found four different ways to break that requirement." | Campaign screen scrolled through **four Cut cards** (full-page capture, slow vertical camera): DROP · STUCK · DELAY · BIAS | `4 CUTS · 12 SEARCH TAKES · EACH 10/10` | — |
| 1:39–1:45 | **06b FIX** | 014 | "One fix, treat a radar whose alive counter stops as stale, and three of the four now pass." | Paper-white card: the 2-column table from `fix-check.md` (aebd-bug vs aebd). Then a small inset of the real 3-line diff in `aebd_logic.c` (the stale check) | `source: docs/demo/fix-check.md` | Green ticks ×3 |
| 1:45–1:54 | **06c HONEST** | 015 | "The fourth is a radar that stays alive but lies by fifteen metres. It still fails…" | Same table. The BIAS row stays red, highlighted, the others dim | `BIAS +15 m · still CUT! · needs plausibility checks` | Music thins |
| 1:54–2:08 | **07 QNX** | 016 | "Underneath, it's real QNX code: resource managers with deferred replies…" | Editor-style code montage (real files, real lines): `dev_ring.c:163 resmgr_attach` → `:65/70 _RESMGR_NOREPLY / MsgReply` → `player.c:53–65 timer_create / SIGEV_PULSE / TIMER_ABSTIME` → `sut.c:49 SCHED_FIFO`. Each call highlighted on its word | File path + line on each card | Typing-free, crossfades |
| 2:08–2:20 | **07b HONESTY** | 017 | "This demo runs on the simulated target… now compiles with QNX 8.0's own compiler… Running it on the target is next." | The product's own `SIMULATED TARGET · VIRTUAL TIME` banner, then a 3–4 s terminal clip: `[34/34] Linking C executable sdd` + `file build-qnx-aarch64le/sdd` → `ARM aarch64 … ldqnx-64.so.2` | `QNX daemon: builds with qcc 8.0 (x86_64 · aarch64) · on-target run: pending` | — |
| 2:17–2:23 | **08 CALLBACK** | 018 | "Remember that frozen radar? Now it's a regression test." | Back to the hook timeline. Crossfade to the **same Cut replayed on `aebd`**: PASS badge (captured by replaying the Cut against the fixed SUT) | `REGRESSION TEST · PASS (fixed build)` | Pulse motif from the hook, resolved |
| 2:23–2:33 | **08b END** | 019 | "StuntDouble. Let the AI do the dangerous stunts." | End card on the dark stage, clapper stripe top | **STUNTDOUBLE** · *Let the AI do the dangerous stunts.* · `github.com/<repo>` · `Apache-2.0 · QNX 8.0 · Developer Tooling` | Major-chord resolve, fade to black over the last 1 s |

Captions: burned in at the bottom, one line, dark pill, "StuntDouble" in hazard yellow. Footage boxes end above y≈911.

## 6. Footage capture list (Phase 7)
1. `hook_timeline`: the take screen of a STUCK 120 ms verify take (recorded campaign). Plus the CUT! banner.
2. `cut_card_stuck`: the Cut card for finding 341eba. Crop the local path.
3. `set_screen`, with device-list DOM boxes.
4. `scene_aeb`: the scene screen with R1.
5. `live_campaign.mp4`: a fixed-camera screencast of a fresh agent campaign (`--pace 4`), with the Coordinator drawer open.
6. `take07_hypothesis` + `take07_timeline` (recorded).
7. `minimizer_panel` (recorded).
8. `campaign_full` (full-page, four Cuts).
9. `report_screen` (recorded, optional B-roll).
10. `fix_pass`: run `sd take run aeb-highway-r1-brake-response-341eba --sut …/aebd --seed 4544842636634219524` on the local server, then capture that take (PASS).
11. Code stills rendered from the real files at the listed lines (Remotion code card, real text).

## 7. Planned-video scorecard (honest, pre-recording)

| Criterion | Weight | Planned score | Why |
|---|---:|---:|---|
| Opening hook | 10 | 9 | Real result, exact numbers, product in frame 1 |
| Problem clarity | 10 | 8 | Sourced stat plus a relatable bench problem; slightly generic |
| Product explanation | 15 | 13 | Device paths → stunts → oracle → The Cut is clear; the reel/scene concept is simplified away |
| Demonstration quality | 20 | 16 | Real UI and real results, but the AI run shown is a recording, and the target is simulated |
| Technical innovation | 10 | 9 | Hypothesis-driven search + ddmin + oracle guard rails |
| Storytelling | 10 | 9 | Result → rewind → payoff → callback |
| Narration | 10 | ? | Depends on your recording |
| Visual direction and editing | 10 | 9 | Product-native identity, one highlight at a time |
| Memorable closing | 5 | 4 | Callback plus tagline |
| **Total** | **100** | **≈86 + narration** | |

**Against the official criteria (pre-recording, 1–10):** Technological Implementation 7 (strong code, but the honest sim-only demo caps it) · Design 9 · Potential Impact 8 · Innovation & AI Creativity 9.
**Biggest risk:** Stage One / Tech Implementation. "Functioning on the device for which it was built" is satisfied by the host tool running for real, but there is no on-QNX footage. If you get an SDP licence before Dec 15, one 8-second shot of `sdd` running on QEMU (`pidin`, `ls /dev/stuntdouble`) would be the single biggest upgrade. Tell me and I'll slot it into scene 07b.
