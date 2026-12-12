# Winning hackathon demo analysis

## Official rules for this video (verified 2026-12-09 in a real browser at https://qnx.devpost.com/rules)
The Devpost page blocked automated fetchers (HTTP 403), so it was read in Chrome. Quoted from §4, Submission Requirements:
- The video "should be less than three (3) minutes. Judges are not required to watch beyond three minutes."
- It "should include footage that shows the Project functioning on the device for which it was built."
- It "must be uploaded to and made publicly visible on YouTube."
- It "must not include third party trademarks, or copyrighted music or other material unless the Entrant has permission."
- Language: "All Submission materials must be in English…"
- Project type allowed: "a host-based tool running on Windows, macOS, or Linux that builds, tests, analyzes, or otherwise supports software targeting QNX 8.0."
- **Evidence of QNX use:** "Entrants should identify the relevant files, functions, output, or demonstration…"
- Judges "may choose to judge based solely on the text description, images, and video."
- **Judging (§6):** Stage One is pass/fail on theme fit and use of QNX. Stage Two weighs four criteria equally: **Technological Implementation** (also the tie-break), **Design**, **Potential Impact** ("…and does it show why a real-time foundation like QNX is the right choice"), and **Innovation & AI Creativity**.
- Bonus prizes we qualify for: **Best use of QNX-specific Technologies** ("…native message passing, resource managers, … real-time services, and security policies") and **Best Codelab**.
- Narration by TTS or prerecorded voice is not addressed. We use the entrant's own recorded voice anyway.

### What the rules mean for this film
1. **"Functioning on the device for which it was built."** StuntDouble's host tool (CLI, Stunt Board, AI campaign) runs on the laptop, and that is the device it was built for. Show it **full screen and running**. The QNX target daemon `sdd` has **not** been compiled or run on QNX (README Status). The film must say so on screen: *"Demo: simulated target, virtual time. QNX target code written for 8.0; on-target run pending."* We show the QNX code as code, never as a running QNX shell.
2. **Stage One gate.** Show the QNX-specific code (`resmgr_attach`, `_RESMGR_NOREPLY`/`MsgReply`, `timer_create` with `SIGEV_PULSE`, `procmgr_ability`, `TraceEvent`) and name the files. The rules explicitly ask for "files, functions, output".
3. **No third-party trademarks.** No Tesla, no car brand logos, no Claude or Anthropic logo. The name "Claude" appears only as text (`claude-sonnet-5-5` is visible in the product UI). Music must be original.
4. **Potential Impact wording** asks *why a real-time foundation*, so one line must answer it (replay timing, priority inheritance, deterministic stunts) and it must come from the README "Why an RTOS matters here".

## Past winners: what we could and couldn't verify
- QNX winners (Beats by Air, Grabbit, Praxis, QNXtainer, CMU teams): found by name in QNX blog recaps. **No videos found.** Devpost pages returned 403 (`raw-hackathon-research.md`). The traits the QNX blog praised ([METADATA]): "written in C, multithreading, thread priorities"; "technical depth", "complete end-to-end", architecture docs; hard numbers (Grabbit's lateness A/B, per `HACKATHON_PROJECT_PLAN.md` §4).
- Gemini API competition winners (JAYU, VITE VERE): exactly 3:00, a personal opening, then a full-screen product with captioned intent ([WATCHED] JAYU).
- **Direct competitors in this hackathon** ([WATCHED] OpticNerve, QNX Sentinel): a split-screen terminal or static slides, no voice, slow. This is the field our video will be judged against.

## Patterns that win (synthesis)
| Pattern | Evidence | Our treatment |
|---|---|---|
| Real thing working, early | Claude Code frame 1; OpticNerve real QNX at 1 s | Stunt Board in frame 1 |
| One end-to-end task | Devin, Cursor, Claude Code | aeb-highway: baseline → AI search → CUT! → The Cut → fix → PASS |
| Visible reasoning for an AI | Devin's plan, Claude Code's task list | Coordinator hypotheses on screen |
| Honest limits | Devin backlash for overclaiming | "Simulated target" badge kept on screen; the 4th Cut that the fix doesn't fix |
| Hard numbers | Grabbit, Rober ("40 mph") | 120 ms, 10 ms late, 10/10, 4 ways, 3 of 4 |
| Captions everywhere | Devin, JAYU | Burned-in captions, one line, product name in accent colour |
| ≤ 3:00 | Rules; JAYU and VITE VERE at exactly 3:00 | Target 2:30–2:50 |
