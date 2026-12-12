# QA report: `final-demo.mp4`

Checked on 2026-12-12. The film is 2:59 (179.0 s), which is under the 3:00 limit by about one second.

**2026-12-12 revision:** REC-017 was re-recorded (`audio9.aac`) to say the QNX daemon now compiles with QNX 8.0's own `qcc`, for x86 and Raspberry Pi 5. The scene now cuts to a terminal still of the real build output (`capture/qcc_terminal.html` → `public/shots/n_qcc.png`). The architecture and overview stills were reshot after the product's "not yet compiled" text was corrected. Everything after the line moved +2.80 s. The previous cut is kept as `final-demo.pre-qcc.mp4`.

## Export spec

The file was checked with ffprobe and ebur128.

| Check | Target | Result |
|---|---|---|
| Video | H.264 High, 1920×1080, 16:9, 30 fps | ✅ h264 High, 1920×1080, 30/1 |
| Pixel format / colour | yuv420p, BT.709, TV range | ✅ yuv420p; primaries, transfer and matrix all bt709; range tv |
| Quality | CRF 18 | ✅ libx264 preset slow, CRF 18 |
| Audio | AAC 192 kbps, 48 kHz | ✅ AAC LC, 48 kHz stereo, ~183 kbps measured |
| Loudness | −16 LUFS, ≤ −1.5 dBTP | ✅ −15.9 LUFS, −3.1 dB peak, LRA 3.2 LU |
| Faststart | moov at the front | ✅ |
| Black frames | none | ✅ blackdetect (0.3 s, pix_th 0.05) found nothing |
| Length | < 3:00 | ✅ 2:59 |

## Voice (your recording only)

- **Source:** `Downloads/audio5.aac` (3:20), plus `Downloads/audio9.aac` (17.8 s, the REC-017 re-record). Untouched copies are at `assets/recordings/audio5_original.aac` and `audio9_original.aac`. Both were recorded at the same level (−27.6 LUFS raw).
- **Synthetic voice:** none. No TTS, cloning or placeholder voice was used at any stage. The template's TTS script was deleted from the project before building.
- **Tempo:** 1.00×. Pitch is unchanged.
- **Edit:** 12 segments (11 from audio5, 1 from audio9). Every cut sits in a pause, with 12 ms fades. The full log, with source and film times, is in `assets/recordings/edit-log.txt`.
  - Two lines were read twice. "Nobody wrote that test…" and "Remember that frozen radar?" use the second take. The first callback take trailed off.
  - Long pauses were tightened to 0.4–0.8 s.
  - Nothing from the script was cut.
- **Processing:** 80 Hz high-pass, then a gentle 2.5:1 compressor, then make-up gain, then a peak limiter. There was no noise reduction, because the raw noise floor was already −88 dB.
- **Mix:** synthesised sound effects only, with no music. They play on highlight boxes, stamps and chips, a clapper on each CUT!, ticks on counters, and a chime on PASS. All are 6–20 dB under the voice.

## Transcript check

`scripts/asr_final.py` re-transcribes the final MP4 with faster-whisper medium.en and diffs it against the captions.

- 375 caption words against 384 heard words gives a match ratio of 0.954.
- Caption timing has a median offset of +10 ms; 95% of words are within 219 ms.
- All 12 differences are either ASR mishearings that were checked against the script, or tokenisation. No line is missing or duplicated.
  - Mishearings: "clogged" → *Claude*, "film" → *file*, "and" → *An* ×2, "break" → *brake*.
  - Tokenisation: hyphens, "1000" vs "A thousand", "8 .0's", "C -Fault", and "Stunt double".

## Footage and honesty

- **Full screen:** every product shot is the real Stunt Board at 1920×1080, captured with Playwright, filling the whole frame. There is no browser chrome and no window-in-a-window.
- **Source campaign:** spoken numbers come from recorded campaign `c_ad7371cd5c46`, which used the simulated target.
  - Its takes were re-served from a copy of its data. The copied database's event paths were repointed to the copied run files; no data was changed.
- **Live clip:** the Coordinator section is a screen recording of a real agent campaign (`c_93b266bcdca4`). It is labelled "LIVE CAMPAIGN · SCREEN RECORDING". No numbers are spoken over it.
- **Callback PASS:** this is a real replay made for this video, on 2026-12-10.
  - Command: `sd take run <341eba cut> --sut aebd --seed 4544842636634219524`.
  - Fixed build `aebd`: PASS, latency 80 ms, margin +70 ms.
  - Same command with `aebd-bug`: CUT!, latency 160 ms, margin −10 ms.
- **Simulated target:** labelled on screen in the hook, the Take 07 shot, the fix table and the honesty section. The QNX code cards say "NOT YET COMPILED OR RUN ON QNX".
- **Redrawn graphics:** the shrink graphic uses the recorded minimize steps of finding `f_cdc73d341eba` and is labelled as redrawn. The 44% card cites the QNX 2026 SDV Developer Report press release.
- **Privacy:** local file paths (`C:\Users\…`) are blurred in the page before capture, both in stills and in the live recording. No API key, `.env` content or personal data appears anywhere.

## Known gaps

- **No on-QNX footage.** The rules ask for footage of the project running on the device it was built for, and the daemon has not been run on QNX yet (there's no SDP licence). The video says so plainly. This is the biggest judging risk.
- **No repo URL on the end card.** No public GitHub URL was provided, so the end card shows none rather than a placeholder.
- **Live clip numbers differ.** It is a different run (R2 findings at 14.86 s). It is used for motion only.

## Re-cut for the new UI (11 Dec)

- All product footage was re-shot from the new Stunt Board UI, served by `sd serve` from a copy of the recorded session. The stills are `project/film/public/shots/n_*.png`.
- The voice track, captions, timing and SFX are unchanged: it is the same `voice.wav` and `words.json`.
- The redrawn delta-debugging animation was replaced with the real stored ddmin ladder from the Cut page.
- The live screen recording was replaced with the recorded campaign's Stunt Coordinator panel.
- Export checks:
  - H.264 High, 1920×1080, yuv420p, BT.709, TV range
  - AAC 48 kHz, 192 kbps
  - 176.2 s
  - −16.0 LUFS, −2.8 dBFS sample peak
- The previous cut is kept as `final-demo.old-ui.mp4`.
