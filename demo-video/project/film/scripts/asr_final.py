"""QA: transcribe the final film's audio and compare it with the captions (word diff + timing offset).
usage (from project/film): uv run --no-project --with faster-whisper python scripts/asr_final.py <film.mp4>"""
import difflib, json, re, subprocess, sys
import numpy as np
from faster_whisper import WhisperModel

pcm = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', sys.argv[1], '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'], capture_output=True, check=True).stdout
segs, _ = WhisperModel('medium.en', device='cpu', compute_type='int8').transcribe(np.frombuffer(pcm, np.float32), word_timestamps=True, beam_size=5)
heard = [(w.word.strip(), w.start) for s in segs for w in s.words]
caps = json.load(open('src/words.json', encoding='utf-8'))
cap_words = [(w['w'], w['s']) for w in caps['words']]
norm = lambda s: re.sub(r'[^a-z0-9]', '', s.lower())
a = [norm(w) for w, _ in cap_words]; b = [norm(w) for w, _ in heard]
sm = difflib.SequenceMatcher(None, a, b, autojunk=False)
diffs, offs = [], []
for op, i1, i2, j1, j2 in sm.get_opcodes():
    if op == 'equal':
        offs += [heard[j1 + k][1] - cap_words[i1 + k][1] for k in range(i2 - i1)]
    else:
        diffs.append(f"{op:8s} @{cap_words[min(i1, len(cap_words) - 1)][1]:7.2f}s  captions: {' '.join(w for w, _ in cap_words[i1:i2])!r:40s} heard: {' '.join(w for w, _ in heard[j1:j2])!r}")
offs = np.array(offs)
print(f'caption words {len(a)}, heard words {len(b)}, match ratio {sm.ratio():.3f}')
print(f'timing offset heard-caption: median {np.median(offs) * 1000:+.0f} ms, p95 |offset| {np.percentile(np.abs(offs), 95) * 1000:.0f} ms')
print('\n'.join(diffs) or 'no differences')
