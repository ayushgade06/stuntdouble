# Viral & reference video analysis

Checked **2026-12-09**. View counts are lifetime counts read from each YouTube watch page's public metadata on that
date (`project/film/scripts/ref-meta.mjs`). "Views/day" = lifetime views ÷ days since publication (rough, for
relative comparison only). Raw agent notes: `raw-viral-research.md`, `raw-hackathon-research.md`.

**Evidence labels**
- **[WATCHED]**: I loaded the video in a headless browser and inspected sampled frames at 1, 3, 6, 10, 15, 22, 30, 45 and 60 s, with captions on where available. Frames are in `project/film/capture/refs3/`. This is frame sampling, not watching end to end with sound, and every [WATCHED] note below should be read that way.
- **[TRANSCRIPT]**: from third-party transcript mirrors, gathered by the research agent.
- **[METADATA]**: title, views, date and length from the watch page.
- **[INFERRED]**: my interpretation.

## 1. Highest-viewed relevant videos

| # | Video | Creator | URL | Views (2026-12-09) | Published | Length | ≈Views/day |
|---|---|---|---|---:|---|---|---:|
| 1 | Can You Fool A Self Driving Car? | Mark Rober | https://www.youtube.com/watch?v=IQJL3htsDyQ | 36,899,045 | 2025-03-15 | 18:54 | ~58,800 |
| 2 | What is Claude Code? | Claude | https://www.youtube.com/watch?v=fl1DSmwQKKY | 19,300,234 | 2026-05-05 | 2:55 | ~88,500 |
| 3 | Introducing Devin Desktop | Cognition | https://www.youtube.com/watch?v=EmC1YbL981w | 8,512,208 | 2026-06-02 | 0:45 | ~45,800 |
| 4 | AI just officially took our jobs… I hate you Devin | Fireship | https://www.youtube.com/watch?v=AgyJv2Qelwk | 2,249,839 | 2024-03-13 | 4:13 | ~2,240 |
| 5 | Devin just came to take your software job… | Fireship | https://www.youtube.com/watch?v=GhIm-Dk1pzk | 1,302,768 | 2024-12-13 | 5:12 | ~1,800 |
| 6 | Introducing Devin, the first AI software engineer | Cognition | https://www.youtube.com/watch?v=fjHtjT7GO1c | 1,237,201 | 2024-03-12 | 1:50 | ~1,230 |
| 7 | Introducing Claude Code | Anthropic | https://www.youtube.com/watch?v=AJpK3YTTKZ4 | 985,461 | 2025-02-24 | 3:54 | ~1,000 |
| 8 | Replit Agent 4 Launch Announcement | Replit | https://www.youtube.com/watch?v=-2xHmkpmCBM | 974,403 | 2026-03-11 | 8:26 | ~3,580 |
| 9 | Cursor 3 minute demo | Greg Baugues | https://www.youtube.com/watch?v=LR04bU_yV5k | 204,826 | 2024-12-20 | 3:39 | ~290 |

Caveat: the very high counts on #2 and #3 are typical of paid promotion (pre-roll ads count as views). I use them as
evidence that the *format* can hold attention, not as proof of organic virality. [INFERRED]

## 2. Hackathon presentations (winners and direct competitors)

| # | Video | URL | Views | Published | Length | Notes |
|---|---|---|---:|---|---|---|
| 10 | JAYU, Google Gemini API Developer Competition **winner** (Best Overall App) | https://www.youtube.com/watch?v=shnW3VerkiM | 22,358 | 2024-08-10 | 3:00 | [WATCHED] |
| 11 | VITE VERE, Gemini competition **winner** (Most Impactful + People's Choice) | https://www.youtube.com/watch?v=yul0L5YWBp0 | 20,811 | 2024-08-11 | 3:00 | [METADATA]; the frame capture failed |
| 12 | QNX 8 Hackathon 2026, OpticNerve Demo (**same hackathon**, competitor) | https://www.youtube.com/watch?v=0gq-p9oGIgE | 11 | 2026-11-16 | 1:55 | [WATCHED] |
| 13 | QNX Sentinel (qnx-guard), Hackathon Demo (**same hackathon**, competitor) | https://www.youtube.com/watch?v=De6XTwrJ1Yc | 2 | 2026-11-21 | 2:10 | [WATCHED] |
| 14 | QNX Everywhere: Build, Innovate & Compete in a $50K Hackathon (organiser kickoff) | https://www.youtube.com/watch?v=qNGkxvgQXyQ | 899 | 2026-11-02 | 26:13 | [METADATA] |

Videos from past QNX winners (Beats by Air, Grabbit, Praxis, QNXtainer, CMU teams): **not found**. The Devpost pages
returned 403 to fetchers, and the QNX blog recaps link no YouTube videos (`raw-hackathon-research.md`).

## 3. Per-video analysis

### 1. Mark Rober: Can You Fool A Self Driving Car? (36.9M)
- **Category:** engineering experiment / automotive safety. **[WATCHED]** frames, plus the opening line as **[TRANSCRIPT]**.
- **First visual (1 s):** a painted fake road wall across a real road. Then the car approaches and the presenter reacts in the cabin (6 s).
- **First spoken line [TRANSCRIPT]:** "I'm in my Tesla on autopilot going 40 mph towards a fake Wile E Coyote Roadrunner painted wall."
- **Approach:** it opens mid-experiment, at the moment of maximum stakes. The *test rig* comes first, the explanation later. Sensor-failure visuals (lidar point cloud, camera through rain) explain *why* the car fails.
- **Why it works:** a concrete, physical, dangerous question is answered on camera. The viewer wants to know whether the car stops.
- **For us:** open on the moment the car *should* brake and doesn't, before any explanation. Show what the sensor "sees" against the truth, as Rober does with the lidar view. That is our truth-vs-sensed timeline.

### 2. Claude: What is Claude Code? (19.3M, 2:55)
- **[WATCHED]** frames: 1 s is already a terminal with a real prompt ("My app need a dark mode…"). 3 s shows a real web app being changed. 6 s shows the desktop app. 10–22 s cut to a presenter to camera.
- **Approach:** product first, explanation second, then back to the product. The demo is one real, ordinary task carried through to its result.
- **Why it works:** the first frame is the product doing work, not a logo. Its length (2:55) is exactly our constraint.
- **For us:** frame 1 is the real Stunt Board, not a title card. We keep one task (find why the brake is late) and carry it all the way to its resolution.

### 3. Cognition: Introducing Devin Desktop (8.5M, 0:45)
- **[METADATA]** only (the frame capture failed). Very short. A 45-second launch spot shows how much a single idea can carry.

### 4. Fireship: AI just officially took our jobs… I hate you Devin (2.2M)
- **[WATCHED]** frames: archival footage (1 s), fast-food automation (3 s), a robot server (6 s), a meme caption (10 s), the product logo (15 s), a reaction meme (22 s), a sleepless developer (30 s), the real Devin UI (45 s). A new visual every 2–5 s.
- **First line [TRANSCRIPT, paraphrase per agent]:** opens on a history of jobs taken by machines.
- **Why it works:** stakes framed personally, very fast cuts, a strong voice.
- **For us:** borrow the **pace** (a visual change every ≤5 s during the problem section), not the memes. Memes would undercut credibility with QNX veterans. [INFERRED]

### 5. Fireship: Devin just came to take your software job (1.3M)
- **[METADATA]** only. Same creator formula; the title promises a confrontation.

### 6. Cognition: Introducing Devin (1.2M, 1:50)
- **[WATCHED]** frames: the founder on a couch (1 s, lower-third "Scott Wu, CEO", caption "Hey, I'm Scott from Cognition AI"), a full-screen title card "First AI software engineer" (6–10 s), then a real prompt typed into the product (15 s), the agent's step-by-step **plan** shown (22 s), and the agent browsing docs (30–60 s). Captions sit on every frame.
- **Why it works:** the agent's **plan is shown as text on screen**, which makes the reasoning visible. Burned-in captions throughout.
- **Caution:** the claims were later criticised as overstated (`raw-viral-research.md`). We must not overclaim.
- **For us:** show the Stunt Coordinator's **hypothesis text** on screen, as Devin shows its plan, and stay strictly factual.

### 7. Anthropic: Introducing Claude Code (985k, 3:54)
- **[WATCHED]** frames: the presenters to camera (1–6 s), a terminal splash (10 s), a file browser (15 s), the agent working through a task list (30 s).
- **For us:** an agentic tool earns trust by showing its *steps*. The opening with people talking is slow by comparison. We will not open on a face.

### 8. Replit: Agent 4 Launch Announcement (974k, 8:26)
- **[METADATA]** only (the frames were not inspected). It is long-form, so it is not a structural model for 3 minutes.

### 9. Greg Baugues: Cursor 3 minute demo (205k)
- **[METADATA]**, plus an agent summary: "a tight three minute screen demo … no hype." It shows that a calm, under-3-minute, product-only screen demo can earn six-figure views.

### 10. JAYU, Gemini API Developer Competition winner (22k, 3:00)
- **[WATCHED]** frames: the founder on a couch with a laptop, talking to camera (1–22 s), then the product full screen with the spoken prompt burned in as a caption ("Prompt: Can you open up that article about AI and the International Math Olympiad?") (30–45 s).
- **Why it works:** a winner with a simple, personal framing. The product runs full screen with what's happening captioned.
- **For us:** full-screen product plus captions saying what's happening. We skip the 20-second personal intro.

### 12. OpticNerve, same QNX hackathon (11 views, 1:55)
- **[WATCHED]** frames: from the first second, a split screen of the QNX desktop (left, small) and a terminal script (right). No title card. Text-only narration in the terminal. The demo panel is small. Long static holds.
- **Lesson:** it does show real QNX 8.0 running, which is good for Stage 1. But it is visually small, silent and slow. **Our differentiators: full-screen footage, a human voice, a story.**

### 13. QNX Sentinel, same QNX hackathon (2 views, 2:10)
- **[WATCHED]** frames: the same static title slide from 1 s to 15 s ("QNX Sentinel (qnx-guard) / Static Real-Time Safety…"), then bullet-point slides. No product footage in the first minute.
- **Lesson:** this is exactly what judges will see dozens of times. A slide-deck opening is forgettable.

## 4. Grouping requested by the brief

| Group | Videos |
|---|---|
| Highest-viewed relevant | 1 Rober, 2 What is Claude Code, 3 Devin Desktop, 4 Fireship/Devin |
| Best storytelling | 1 Rober (stakes → experiment → reveal of *why* the sensor failed), 4 Fireship (personal stakes, pace) |
| Best technical demonstrations | 6 Devin (visible plan), 7 Claude Code (task list), 9 Cursor (calm, real, 3 min) |
| Best opening hooks | 1 Rober (mid-experiment danger), 2 What is Claude Code (product in frame 1) |
| Best hackathon presentations | 10 JAYU (winner, full-screen product with captioned intent); 12/13 are the **anti-pattern** baseline from our own competition |
