"""Write the SRT from src/words.json with the same phrase timing the burned-in captions use (src/Captions.tsx).
usage (from project/film): uv run --no-project python scripts/srt.py <out.srt>"""
import json, sys

FPS = 30
caps = json.load(open('src/words.json', encoding='utf-8'))['captions']
fr = lambda s: round(s * FPS)
ts = lambda f: '%02d:%02d:%02d,%03d' % (f // (3600 * FPS), f // (60 * FPS) % 60, f // FPS % 60, round((f % FPS) * 1000 / FPS))
out = []
for i, c in enumerate(caps):
    a = fr(c['start'])
    nxt = fr(caps[i + 1]['start']) if i + 1 < len(caps) else a + 60
    b = min(max(fr(c['end']) + 4, a + 24), nxt)
    out.append(f"{i + 1}\n{ts(a)} --> {ts(b)}\n{c['text']}\n")
open(sys.argv[1], 'w', encoding='utf-8').write('\n'.join(out))
print(len(out), 'cues')
