# StuntDouble demo video (production folder)

**Status: STOP 2, delivered.** The deliverable is `exports/final-demo.mp4`: captioned, 2:59, 1080p30, −16 LUFS. The captions are also in `exports/final-demo.srt`, and the checks are in `exports/QA_REPORT.md`.

| Folder | Contents |
|---|---|
| `exports/` | `final-demo.mp4`, `final-demo.srt`, `QA_REPORT.md`, `contact-sheet.jpg` (one frame every 4 s) |
| `assets/recordings/` | `audio5_original.aac` (your untouched recording), `audio5_work.wav`, `audio5_words.json` (word timings), `edit-log.txt` (every cut and the processing chain) |
| `research/`, `scripts/`, `storyboards/` | Pre-production (STOP 1) |
| `project/film/` | Remotion project, built from the `make-video` skill with its TTS step removed |
| `project/film/public/` | `voice.wav` (the edited voice), `shots/` (full-screen stills), `clips/live.mp4`, `sfx/` (synthesised), `fonts/` (the product's OFL fonts) |
| `project/film/capture/` | `boxes.json` (DOM boxes measured during capture), shot lists, page-text dumps |
| `project/sdhome_recorded/` | Copy of the recorded session holding campaign `c_ad7371cd5c46` |

## Rebuild

All commands run from `project/film`.

```bash
uv run --no-project --with numpy python scripts/voice_edit.py   # cut your recording -> captions in src/words.json
#   then clean it with the ffmpeg chain in assets/recordings/edit-log.txt -> public/voice.wav
uv run --no-project --with numpy python scripts/sfx.py          # synthesised SFX + grain
#   build the UI first (cd ui && npm run build), then serve a COPY of project/sdhome_recorded: SD_HOME=<copy> sd serve --port 8359
MSYS_NO_PATHCONV=1 node scripts/shoot.mjs http://127.0.0.1:8359/ capture/shots5.json   # new-UI stills n_*.png + boxes (also shots5b, shots5c)
npx tsc -p . && npx remotion render Film out/render_raw.mp4 --concurrency=2
#   then master to the export spec (see QA_REPORT.md): -2.7 dB linear gain, x264 CRF 18, BT.709 tags, faststart
uv run --no-project python scripts/srt.py ../../exports/final-demo.srt
uv run --no-project --with faster-whisper python scripts/asr_final.py ../../exports/final-demo.mp4
```

To add the GitHub URL to the end card, edit the `End` scene in `src/scenes/Scenes.tsx`, then re-render and re-master.

Voice: your own recording only. No TTS, cloning or synthetic narration was used at any stage.
