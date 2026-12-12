# Opening hook analysis

Sources: `viral-video-analysis.md` (same labels). Frames: `project/film/capture/refs3/sheet_<id>.jpg`.

| Video | Opening line | Opening visual | Hook type | Curiosity mechanism | Why it works |
|---|---|---|---|---|---|
| Rober, *Can You Fool A Self Driving Car?* | "I'm in my Tesla on autopilot going 40 mph towards a fake … painted wall." [TRANSCRIPT] | A fake wall across a real road [WATCHED] | Challenge + danger | *Will it stop?* The answer is withheld | Physical stakes, a concrete number, one question |
| *What is Claude Code?* | Not captured (captions blocked) | A terminal with a real request already typed [WATCHED] | Live demonstration | *What will it do with that request?* | Product in frame 1, no logo |
| Cognition, *Introducing Devin* | "Hey, I'm Scott from Cognition AI" [WATCHED caption] | Founder on couch → title card "First AI software engineer" | Bold claim | *Can an AI really be an engineer?* | A big claim, then immediate proof (prompt → plan) |
| Fireship, *I hate you Devin* | Opens on jobs lost to machines [TRANSCRIPT paraphrase] | Archival footage → rapid montage [WATCHED] | Provocative / personal stakes | *Is my job next?* | Personal fear plus pace |
| Anthropic, *Introducing Claude Code* | Not captured | Presenters to camera [WATCHED] | Founder intro | Weak: curiosity only from the brand | Works for a famous brand, not for an unknown hackathon entry [INFERRED] |
| JAYU (Gemini winner) | Not captured | Founder on couch with laptop [WATCHED] | Personal story | *What's on the laptop?* | Warm, but takes ~25 s to reach the product |
| OpticNerve (QNX competitor) | Text: "OpticNerve: eyes and hands for test tools on a QNX 8.0 screen" [WATCHED] | Split screen: QNX desktop + terminal | Live demonstration (silent) | Low: no tension | Shows real QNX early, but nothing at stake |
| QNX Sentinel (QNX competitor) | Text-only title slide [WATCHED] | Static title slide for ~15 s | None | None | The anti-pattern |

## Delivery and editing notes
- **Speed:** the high-performers cut visuals every 2–5 s in the opening (Fireship, Rober). The hackathon entries hold one frame for 15 s or more. [WATCHED]
- **Captions:** Devin and JAYU burn captions into every frame. Judges often start muted (`make-video/references/story.md`).
- **Direct address:** Rober and Fireship talk to *you*. Devin and Anthropic introduce *themselves*. Ours should address the engineer: *your* code, *your* brake controller.
- **Numbers in the hook:** Rober says "40 mph" in his first sentence. A specific number makes it real.

## Reusable hook frameworks (and which one fits StuntDouble)

| # | Framework | Reference | Fit for us |
|---|---|---|---|
| 1 | **Unexpected outcome**: show the result first | Rober (the crash), Devin (finished task) | ★★★ The CUT! and a brake that is 10 ms late |
| 2 | **Problem-first**: a frustration the audience knows | Fireship | ★★ "It failed once in the field and never on the bench" |
| 3 | **Curiosity gap**: something odd that demands an explanation | Rober's painted wall | ★★★ Two lines that should match, and don't |
| 4 | **Before/after** | Cursor demo | ★★ Bug build CUT! vs fixed build PASS, saved for the payoff |
| 5 | **Challenge**: "can it…?" | Rober | ★★ "Can an AI find the one moment that breaks your brakes?" |
| 6 | **Provocative question** | Devin's "first AI engineer" claim | ★ Risk of sounding like hype to QNX veterans |
| 7 | **Live demonstration** | What is Claude Code? | ★★★ The Stunt Board in frame 1 |
| 8 | **Contrarian statement** | — | ★★ "Don't wait for the bug. Hire a stunt double." |

**Chosen blend:** 1 + 3 + 7. Open on the *real product* showing *the result* (the frozen radar line beside the truth,
then CUT!). State the outcome in plain words with exact numbers. Withhold *how it was found* until after the reveal.
See `storyboards/storyboard.md` §Hook selection for the 10 candidates and their scores.
