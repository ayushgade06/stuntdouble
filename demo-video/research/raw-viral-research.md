# Raw viral-video research for StuntDouble demo (checked 2026-12-09)

## Honesty notes (read first)
- NO video was actually watched ([WATCHED] is used nowhere). Sources were search snippets and third-party pages (rosetta.to YouTube mirror, echai.ventures, videohighlight.com, a Substack, Stack Overflow blog, FOSDEM VTT caption file).
- Labels: [TRANSCRIPT] = verbatim caption text or a quoted first line I saw; [METADATA] = title/views/date/duration seen on a third-party page; [INFERRED] = my analysis, not observed.
- View counts come from rosetta.to mirrors (snapshot date unknown, so "as seen 2026-12-09 on mirror, may be stale"). Anything not seen = "unavailable".
- NOT retrieved (no usable data): Linear, Warp, Vercel/v0, Supabase launch week, GitHub Copilot Workspace, Netflix Chaos Monkey talks, Waymo/Tesla simulation explainers, Veritasium. Searches returned only articles. Do not cite these as researched.
- A claim in secondary sources that the Devin demo was later criticized as overstated is relevant: for us, show real recorded runs only.

---
## Video cards

### 1. "Introducing Devin" (Cognition) - dev-tool/AI-agent launch
- URL: unavailable (posted on X by @cognition_labs; a Substack and echai.ventures describe it). Category: AI-agent launch.
- Views: unavailable for the video itself. [METADATA] A Substack says ">1.1M views as of Feb 2025" (platform unspecified); a low-trust site claims ~31.4M views on the X post (not verified). Pub date: ~2024-03-12 (demo day) per Substack. Duration: unavailable.
- Opening hook [TRANSCRIPT-fragment from Substack]: "Introducing Devin, the world's first AI engineer..." First visual: unavailable.
- Storytelling: one real, checkable task (echai: Devin completes a real Upwork job end to end, unassisted), plus credibility signals (IOI golds, SWE-bench), founder on camera, highlights not setup.
- Why it works [INFERRED]: bold category claim in line 1, then "watch it do a real job" as proof.
- Apply: claim, then a real, concrete task. Caution: it was later challenged as overstated; our proof must be reproducible (10/10).

### 2. "AI just officially took our jobs... I hate you Devin" - Fireship
- Category: dev explainer/reaction to launch. Views 2.2M, 2024-03-13, 4:13 [METADATA, rosetta mirror].
- Opening hook [TRANSCRIPT-summary, paraphrased, not verbatim]: a family history of jobs lost to robots (farm, car factory, McDonald's), so "I became a programmer", then Copilot/GPT-4 start writing code, then Devin. First visual/line: unavailable.
- Arc: personal/relatable joke setup, product reveal (~after the story), benchmark comparison (13.86% vs 1.74% SWE-bench), implications, satirical close, signs off "The Code Report".
- Why it works [INFERRED]: stakes are personal (my job) before any product facts; comedy buys attention; fast ~4 min.
- Apply: open on the human stake (a car that brakes late), not the tool.

### 3. "Claude 3.7 goes hard for programmers..." - Fireship
- Views 1.9M, 2025-02-25, 5:48 [METADATA].
- First line [TRANSCRIPT]: "yesterday anthropic finally released Claude 3.7 Sona the highly anticipated large language model" (caption misspelling). Hook type: news-urgency ("yesterday").
- Arc: news, Claude Code CLI intro, benchmarks, three live mini-tests (name generator, mic waveform UI, E2E-encryption app), sponsor, sign-off "This has been the code report".
- Apply: three fast live proofs beat one long one; we have one signature proof, so give it a clear build-up.

### 4. "The 'vibe coding' mind virus explained..." - Fireship
- Views 1.9M, 2025-03-26, 4:46 [METADATA].
- First line [TRANSCRIPT]: "In March 2025, the programming world went mad with a disease called the vibe coding mind virus."
- Hook type: dated, dramatic framing of a phenomenon (named condition + date). Structure: define, argue, cautionary example, three rules, close.
- Apply: name the failure with a vivid label ("the 120 ms freeze") and date/number-stamp it.

### 5. "Cursor 2.0 is here... 5 things you didn't know it can do" - Fireship
- Views 1.1M, 2025-10-30, 4:36 [METADATA only]. Opening: unavailable. Hook type [INFERRED from title]: listicle with a "didn't know" gap.

### 6. "Introducing Claude Code" - Anthropic
- URL: https://www.youtube.com/watch?v=AJpK3YTTKZ4. Views: unavailable. Pub: 2025 (exact date unavailable). Duration: ~3+ minutes (summary timestamps reach 03:08).
- [METADATA via videohighlight summary] Boris (engineer) and Cat (PM) introduce at 00:00; 00:27 opens a Next.js project; 01:26 replaces sidebar with chat history, asks approval; 02:27 adds tests, fixes build errors till it compiles; 03:08 commits and pushes to GitHub with a summary. echai blurb: "Claude edits files, runs tests, and opens a PR across a real repo from one prompt."
- First line/visual: unavailable (transcript tab not retrievable). Probably terminal [INFERRED].
- Why it works [INFERRED]: no hype, real repo, product visible within ~30 s, narrative = one task finished start to finish with human-in-loop approvals.
- Apply: show the agent's permission/approval moments and the final artifact (a failing test case).

### 7. "Cursor 3 minute demo" - Cursor
- URL: https://www.youtube.com/watch?v=LR04bU_yV5k. 2024 [METADATA from echai]. Views/duration/lines: unavailable. echai blurb: "A tight three minute screen demo ... predicting edits and answering the codebase, no hype."
- Apply: a 3-min screen-first demo is a recognized winning format for dev tools.

### 8. "Can You Fool A Self Driving Car?" - Mark Rober
- Category: safety-testing/crash-test spectacle. Views 32.6M (rosetta), another snapshot 31.4M; pub 2025-03-15; ~19 min [METADATA]. Controversy: critics said test used Autopilot not FSD (press snippets) - proves failure-demo videos get scrutiny; be precise.
- First line [TRANSCRIPT, quoted by the mirror]: "I'm in my Tesla on autopilot going 40 mph towards a fake Wile E Coyote Roadrunner painted wall."
- First visual [TRANSCRIPT-summary]: Mark in the Tesla driving toward the painted wall. Chapters: intro test, LiDAR explained, head-to-head, "The Ultimate Test: painted wall", closing sponsor.
- Hook type: in-medias-res impending collision with a concrete speed and an absurd object. Curiosity: will it stop?
- Apply: start 3 s before the failure with a speed and a number; hold the question before answering.

### 9. Antithesis / deterministic simulation testing
a) FOSDEM 2025 "Squashing the Heisenbug with Deterministic Simulation Testing" (Dominik Tornow, Resonate; not Antithesis itself). ~26 min [TRANSCRIPT, VTT]. First line: "Hello everybody, thank you very much for being here today, I am Dominic Torno..." (slow, conference style; weak hook). Useful structure: complexity sources, rare-trace search, reproducibility, simulator. Views: unavailable.
b) Stack Overflow podcast write-up with Will Wilson (Antithesis), 2025-06-03 [METADATA/article, not video]. Quotable metaphors: replay is "a time machine"; "a magic box that tells you if you've introduced a bug"; old tagline "Replacing the worst 50% of your job"; a once-in-a-million flaky bug becomes rerunnable every time.
- Apply: "time machine" and "same failure every time" map exactly to 10/10 reproducibility. Avoid FOSDEM-style slow credential openers.

### 10. Replit Agent 4 launch (replit.com, Mar 2026)
- ~8 min announcement; transcript on tubescript.cc (fetch failed). Views/hook: unavailable. [METADATA]. Low value for hooks; included for completeness.

### 11. Anthropic computer-use demos (Oct 2024; 2026 Cowork/Claude Code computer use)
- Views/transcripts: unavailable [METADATA from articles]. Commentators note demos were staged/edited; Anthropic's own write-up admitted Claude drifted to browse Yellowstone photos mid-demo (candor as trust).
- Apply: showing the agent's wrong turns/hypotheses can build trust.

---
## (a) Table
| Video | Opening line | Opening visual | Hook type | Curiosity mechanism | Why it works |
|---|---|---|---|---|---|
| Mark Rober, Fool a Self-Driving Car | "I'm in my Tesla on autopilot going 40 mph towards a fake Wile E Coyote Roadrunner painted wall." [TRANSCRIPT] | Car approaching painted wall (summary) | In-medias-res stakes | Will it stop? | Specific speed + absurd object |
| Fireship, Devin | Family-job-loss story (paraphrase) | unavailable | Relatable stake/comedy | Why Devin? | Personal stakes first |
| Fireship, Claude 3.7 | "yesterday anthropic finally released Claude 3.7..." | unavailable | News urgency | What can it do? | Recency |
| Fireship, vibe coding | "In March 2025, the programming world went mad with a disease called the vibe coding mind virus." | unavailable | Named phenomenon | What is it? | Dramatic label + date |
| Cognition, Introducing Devin | "Introducing Devin, the world's first AI engineer..." | unavailable | Bold category claim | Can it really? | Claim then real job |
| Anthropic, Introducing Claude Code | unavailable | likely terminal [INFERRED] | Straight demo | Does it finish? | Real repo, end to end |
| Cursor 3 minute demo | unavailable | screen demo | No-hype demo | Predicted edits | Short, real |
| Will Wilson podcast | "a time machine" (quote in article) | n/a | Metaphor | Rewind a bug | Memorable metaphor |
| FOSDEM DST | "Hello everybody, thank you..." | speaker/slides | None (counterexample) | Weak | Shows what to avoid |

## (b) 8 reusable hook frameworks
1. In-medias-res with numbers (Rober): start 3 s before the failure, with a speed/duration.
2. Stakes-first personal story (Fireship Devin): make the viewer the one at risk.
3. Bold category claim then proof task (Cognition Devin): claim line one, real task next.
4. Named phenomenon + date (Fireship vibe coding): label the failure ("120 ms freeze").
5. News-urgency (Fireship Claude 3.7): "this just happened".
6. No-hype real-work demo (Cursor 3-min, Claude Code): product on screen in seconds.
7. Metaphor hook (Antithesis "time machine"): one image for the mechanism.
8. Candid-failure/trust (Anthropic computer-use write-up): show the agent erring and self-correcting.

## (c) Full-arc notes
- Time to product reveal: Fireship ~30-60 s after a story; Claude Code launch within ~30 s (00:27 opens the project); Rober delays the product (the test) only a few seconds into an extended experiment.
- Proof: real task end-to-end (Devin Upwork, Claude Code push to GitHub), benchmarks (Fireship), or physical test (Rober). All use a concrete, checkable outcome.
- Close: Fireship ends with a satirical callback to its opening stake plus a fixed sign-off; Claude Code ends on the final artifact (commit/push); Rober ends on a sponsor (weak echo).
- Recommended for us [INFERRED]: open on the late brake (10 ms, 120 ms freeze), reveal StuntDouble by ~20-30 s, prove with the shrunk 10/10 reproduction, close by returning to the same car/brake moment, now passing.
