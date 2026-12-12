# Production references

## Look and feel
- **Product's own identity** (`ui/src/styles/tokens.css`): "a film set at night". Background `#0f0f10`, panels `#18181b`. Hazard yellow `#ffc400` marks stunts, CUT red `#ff3b30` marks violations, take green `#2bd576` marks a pass. Fonts: Barlow Condensed for headings, IBM Plex Sans for the UI, IBM Plex Mono for labels. The film reuses these exactly, so the film and the product read as one brand.
- **Accent discipline:** red only for CUT! and violations, yellow only for stunts, green only for PASS. Everything else is neutral.
- **Patterns already in the product:** clapper-stick stripes, hazard stripes, film-strip sprockets. They are used for transitions and kickers only, never as decoration on top of footage.

## Footage rules (from `~/.claude/skills/make-video/references/lessons.md`)
- **Full-screen app:** the Stunt Board fills the whole 1920×1080 frame. It is captured with Playwright at a 1920×1080 viewport with no browser chrome, so it is not a window inside a screen. The user explicitly required this.
- Settled stills plus a slow Remotion camera push. Motion clips only for genuine motion (live take streaming, the CUT! banner), recorded with a fixed camera.
- Highlights are placed from DOM bounding boxes (`capture/boxes.json`), never estimated from thumbnails.
- Sensitive data: the Cut card shows a local path containing the Windows username (`C:\Users\AYUSHG~1\…`). Crop or blur it in every shot where it appears.

## Audio
- Narration is the entrant's own recorded voice, and nothing else. No TTS at any stage, including previews.
- Original synthesized music bed (no licensing exposure; the rules forbid copyrighted music). Narration sits at roughly −20 dB relative to the music, with ducking.
- SFX kept sparse: a clapper "clack" on CUT! (synthesized), soft whooshes on scene cuts, ticks on the 10/10 counter.

## Tooling
- `make-video` skill pipeline (Remotion 4 + FFmpeg + Playwright), **with its TTS step removed**. The `voiceover.py` edge-tts generator is not used. Timings come from faster-whisper word timestamps of the user's recording.
- Export: H.264 High, 1920×1080, 30 fps, CRF 18, yuv420p BT.709, AAC 192 kbps 48 kHz, `+faststart`. Captions burned in (user wants the captioned version only), with an SRT alongside.

## Reference URLs (all checked 2026-12-09)
- Rules: https://qnx.devpost.com/rules
- Rober: https://www.youtube.com/watch?v=IQJL3htsDyQ
- What is Claude Code?: https://www.youtube.com/watch?v=fl1DSmwQKKY
- Introducing Claude Code: https://www.youtube.com/watch?v=AJpK3YTTKZ4
- Introducing Devin: https://www.youtube.com/watch?v=fjHtjT7GO1c
- Introducing Devin Desktop: https://www.youtube.com/watch?v=EmC1YbL981w
- Fireship (Devin): https://www.youtube.com/watch?v=AgyJv2Qelwk and https://www.youtube.com/watch?v=GhIm-Dk1pzk
- Cursor 3-minute demo: https://www.youtube.com/watch?v=LR04bU_yV5k
- Replit Agent 4: https://www.youtube.com/watch?v=-2xHmkpmCBM
- JAYU (Gemini winner): https://www.youtube.com/watch?v=shnW3VerkiM
- VITE VERE (Gemini winner): https://www.youtube.com/watch?v=yul0L5YWBp0
- OpticNerve (QNX competitor): https://www.youtube.com/watch?v=0gq-p9oGIgE
- QNX Sentinel (QNX competitor): https://www.youtube.com/watch?v=De6XTwrJ1Yc
- QNX hackathon kickoff: https://www.youtube.com/watch?v=qNGkxvgQXyQ

## The 12 techniques that shape our film
See `storytelling-techniques.md` (15 listed). The 12 we commit to, in film order:
1. Mid-danger open on real footage
2. Exact numbers in the first sentence
3. Withhold the "how"
4. Product in frame 1
5. Truth vs sensed view
6. Fast problem rhythm
7. Visible AI hypotheses
8. The guard rail as a feature
9. Shrink → prove (10/10)
10. Before/after payoff with an honest failure
11. Named QNX files and calls
12. Callback close and captions throughout
