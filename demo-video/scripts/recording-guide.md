# Recording guide

## Setup (10 minutes)
- **Room:** the quietest room you have. Close windows, turn off fans and AC for the take. Soft furnishings (a bed, a
  sofa, curtains) reduce echo. A wardrobe of clothes behind you is a great vocal booth.
- **Mic:** any decent mic, or your phone. Keep it **15–20 cm** from your mouth, slightly off to the side (aim at your
  chin, not straight at your lips) so "p" and "b" sounds don't pop. Keep the distance the same for every line.
- **Phone:** use the built-in Voice Recorder / Voice Memos app in **lossless or high quality** mode if it has one. Hold it
  steady or prop it up, and put it in airplane mode.
- **Computer:** Audacity (free). Project rate **48000 Hz**, **mono**, export **WAV 24-bit**.
- **Levels:** your loudest word ("Cut!") should peak around **−12 dBFS**: well clear of the top, never red.
- **Turn OFF:** Windows "voice clarity"/noise suppression, Teams/Discord/NVIDIA Broadcast effects, and any phone
  "enhance" option. I'll do light cleanup myself. Aggressive suppression makes voices sound robotic.
- **Water**, and no dairy just before. Stand or sit up straight. Smile a little on the reveal and closing lines; it's audible.

## How to record: ONE continuous file (recommended)
1. Press record and stay **silent for 10 seconds** (room tone, which I use for cleanup).
2. Read the reading sheet top to bottom. Leave **~2 seconds** of silence between lines and **~3 seconds** between sections.
3. Lines marked **×3** or **×2**: read the line, pause 2 s, read it again *differently* (slower, warmer, more punch).
   I'll pick the best.
4. **If you stumble:** stop, stay silent for 2 seconds, and **restart the whole line** from its first word. Don't patch
   mid-sentence and don't stop the recording. I find the clean take automatically.
5. Read naturally, as if telling a fellow engineer about something cool you found. Don't "announce". Your normal voice
   is the point.

Separate files per line are fine too. Name them `REC-001.wav`, `REC-002.wav`, … (extra takes `REC-001_b.wav`).

## Where to save
`D:\openbuild\demo-video\assets\recordings\` (any name; M4A, MP3, AAC or WAV are all fine). Then tell me it's there.

## What I'll do with it
Keep your original untouched. Make a 48 kHz mono 24-bit working copy; transcribe it with word timings
(faster-whisper); split it into REC units; pick the best take; apply light cleanup (80 Hz high-pass, light noise reduction,
trimmed silences, −16 LUFS). No pitch or formant changes, and no AI voice processing. Your voice stays your voice.
If a meaning-changing slip appears in every take of a line, I'll ask you to re-record only that line.
