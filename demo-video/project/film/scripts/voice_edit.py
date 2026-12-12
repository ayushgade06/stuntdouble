"""Phase 6: cut the user's own recording into the final voice track. No TTS, no tempo change (1.00x).
Keeps one take of each line, tightens long pauses, cleans lightly, loudness -16 LUFS / -1.5 dBTP.
Writes public/voice.wav, src/words.json (word times on the film clock), captions phrases, edit log.
usage (from project/film): uv run --no-project --with numpy python scripts/voice_edit.py"""
import json, re, subprocess
import numpy as np

REC = '../../assets/recordings/'
SR, FPS, LEAD = 48000, 30, 0.40

# (src_start, src_end, gap_after_s[, source]). Boundaries sit in detected silence (-45 dB) with ~80 ms padding.
# Source defaults to audio5; audio9 is the 2026-12-12 re-record of REC-017 (QNX now compiles with qcc).
SEGS = [
    (0.00, 6.21, 0.40, 'hook A'),
    (14.46, 21.90, 0.60, 'hook B (take 2 of "Nobody wrote that test"; take 1 at 6.8-13.1 s dropped)'),
    (24.30, 37.13, 0.50, 'problem'),
    (38.96, 45.50, 0.45, 'reveal'),
    (46.53, 59.77, 0.60, 'how'),
    (61.71, 89.68, 0.50, 'scene + coordinator + take 7'),
    (89.97, 100.74, 0.70, 'Cut! + oracle'),
    (102.98, 121.78, 0.70, 'shrink + the cut'),
    (124.87, 150.13, 0.80, 'proof + fix + honest'),
    (154.82, 170.80, 0.85, 'QNX (REC-016); old REC-017 at 171.4-185.2 s replaced by audio9'),
    (0.12, 16.40, 0.80, 'REC-017 re-record: simulated + compiles with qcc + on-target next', 'audio9'),
    (190.88, 199.18, 0.00, 'callback (take 2; take 1 at 188.2-189.7 s dropped) + close'),
]

# ASR mis-hearings -> what was said (checked against scripts/final-script.md). Keyed by (word, source time).
FIX = {('brake', 3.94): 'braked', ('StunDouble,', 39.56): 'StuntDouble.', ('clogged.', 76.96): 'Claude.',
       ('and', 92.70): 'An', ('proposes', 92.14): 'proposes.', ('the', 116.22): 'The',
       ('stunt', 74.68): 'Stunt', ('coordinator', 74.86): 'Coordinator', ('test', 15.66): 'test.', ('and', 16.10): 'An', ('Oracle', 93.46): 'oracle', ('film', 117.54): 'file', ('cut.', 116.36): 'Cut.',
       ('at', 135.38): 'as', ('Underneath', 154.98): 'Underneath,', ('its', 155.80): "it's",
       ('name', 175.36): 'same', ('Seafault', 175.68): 'C fault', ('Engine', 176.56): 'engine',
       ('Oracle.', 177.42): 'oracle.', ('Stunt', 194.90): 'StuntDouble.', ('double.', 195.72): None,
       ('8', 180.56): '8.0.', ('.0.', 180.90): None, ('500', 107.86): '500…', ('7,', 85.06): '7:', ('8', 43.34): '8,', ('hardware', 40.88): 'Hardware', ('stale', 135.58): 'stale,', ('truth', 96.64): 'truth,'}
FIX9 = {('Oracle.', 4.66): 'oracle.', ('target', 1.92): 'target,', ('C', 3.40): None, ('fault', 3.76): 'C fault', ('8', 8.44): "8.0's", (".0's", 8.78): None,
        ('compiler', 9.92): 'compiler,', ('raspberry', 12.60): 'Raspberry', ('pi', 13.06): 'Pi'}
# Words of the kept callback take (whisper merged both takes; re-transcribed alone from 190.7 s).
CALLBACK = [('Remember', 190.94, 191.54), ('that', 191.54, 191.84), ('frozen', 191.84, 192.16), ('radar?', 192.16, 192.46)]

def load(path):
    pcm = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(pcm, np.float32)

srcs = {k: load(REC + k + '_work.wav') for k in ('audio5', 'audio9')}
fade = int(0.012 * SR)
ramp = np.linspace(0, 1, fade, dtype=np.float32)
parts, t, mapping, log = [np.zeros(int(LEAD * SR), np.float32)], LEAD, [], []
for a, b, gap, note, *k in SEGS:
    k = k[0] if k else 'audio5'
    x = srcs[k][int(a * SR):int(b * SR)].copy()
    x[:fade] *= ramp; x[-fade:] *= ramp[::-1]
    mapping.append((k, a, b, t))
    log.append(f'{k} {a:7.2f}-{b:7.2f} -> {t:7.2f}-{t + b - a:7.2f}  gap {gap:.2f}  {note}')
    parts += [x, np.zeros(int(gap * SR), np.float32)]
    t += (b - a) + gap
out = np.concatenate(parts)

raw = json.load(open(REC + 'audio5_words.json'))
words = [('audio5', w['w'], w['s'], w['e']) for s in raw for w in s['words'] if not (188 < w['s'] < 193)] + [('audio5', *c) for c in CALLBACK]
words += [('audio9', w['w'], w['s'], w['e']) for s in json.load(open(REC + 'audio9_words.json')) for w in s['words']]
film = []
for src, w, s, e in words:
    seg = next(((a, b, o) for k, a, b, o in mapping if k == src and a - 1.0 <= s < b and e > a + 0.05), None)
    if not seg:
        continue
    fix = FIX if src == 'audio5' else FIX9
    key = next((k for k in fix if k[0] == w and abs(k[1] - s) < 0.05), None)
    w = fix[key] if key else w
    if w is None:
        continue
    a, b, o = seg
    film.append({'w': w, 's': round(max(s, a) - a + o, 3), 'e': round(min(e, b) - a + o, 3)})
film.sort(key=lambda x: x['s'])

# Caption phrases: clauses at punctuation, short clauses merged, long ones split evenly (<= 7 words).
for i in range(len(film) - 1, 0, -1):  # glue "-defined", "-line" tokens to the previous word
    if film[i]['w'].startswith('-'):
        film[i - 1]['w'] += film[i]['w']; film[i - 1]['e'] = film[i]['e']; del film[i]
clauses, cur = [], []
for w in film:
    cur.append(w)
    if re.search(r'[.?!,:\u2026]$', w['w']):
        clauses.append(cur); cur = []
if cur:
    clauses.append(cur)
merged = []
for c in clauses:
    end_prev = merged[-1][-1]['w'] if merged else '.'
    if merged and not re.search(r'[.?!]$', end_prev) and (len(c) < 3 or len(merged[-1]) < 3) and len(merged[-1]) + len(c) <= 7:
        merged[-1] = merged[-1] + c
    else:
        merged.append(c)
phrases = []
for c in merged:
    k = -(-len(c) // 7)
    n = -(-len(c) // k)
    phrases += [c[i:i + n] for i in range(0, len(c), n)]
caps = [{'text': ' '.join(x['w'] for x in p), 'start': p[0]['s'], 'end': p[-1]['e']} for p in phrases]

voice_end = t
json.dump({'fps': FPS, 'voiceEnd': round(voice_end, 3), 'words': film, 'captions': caps},
          open('src/words.json', 'w'), indent=1)
subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-',
                '-c:a', 'pcm_f32le', REC + 'audio5_edit_raw.wav'], input=out.tobytes(), check=True)
open(REC + 'edit-log.txt', 'w').write('source (audio5.aac, audio9.aac) -> film seconds, tempo 1.00x\n' + '\n'.join(log) + '\n')
print('\n'.join(log)); print(f'voice ends at {voice_end:.2f}s; {len(caps)} caption phrases')
