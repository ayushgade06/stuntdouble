"""Original sound effects, synthesised here (no samples, no music). Also writes public/noise.png (film grain).
usage (from project/film): uv run --no-project --with numpy python scripts/sfx.py"""
import os, struct, wave, zlib
import numpy as np

SR = 48000
rng = np.random.default_rng(7)
os.makedirs('public/sfx', exist_ok=True)

def env(n, a, d):  # attack/decay envelope in seconds
    t = np.arange(n) / SR
    return np.minimum(t / a, 1) * np.exp(-np.maximum(t - a, 0) / d)

def lp(x, k):  # cheap one-pole low-pass, k in 0..1
    y = np.empty_like(x); acc = 0.0
    for i, v in enumerate(x):
        acc += k * (v - acc); y[i] = acc
    return y

def save(name, x, peak_db):
    x = x / (np.abs(x).max() + 1e-9) * 10 ** (peak_db / 20)
    fade = int(0.004 * SR); x[-fade:] *= np.linspace(1, 0, fade)
    with wave.open(f'public/sfx/{name}.wav', 'wb') as f:
        f.setnchannels(1); f.setsampwidth(2); f.setframerate(SR)
        f.writeframes((x * 32767).astype('<i2').tobytes())

def tone(f0, f1, dur):
    t = np.arange(int(dur * SR)) / SR
    return np.sin(2 * np.pi * (f0 * t + (f1 - f0) * t * t / (2 * dur)))

# box: soft "glass tap" when a highlight box lands
n = int(0.09 * SR)
save('box', (tone(1900, 1700, 0.09) * 0.6 + tone(3800, 3500, 0.09) * 0.2) * env(n, 0.002, 0.025), -8)
# pop: chip / stamp appears
n = int(0.08 * SR)
save('pop', tone(520, 880, 0.08) * env(n, 0.003, 0.03), -8)
# tick: counters (10/10), minimizer steps
n = int(0.035 * SR)
save('tick', (tone(2600, 2600, 0.035) + rng.normal(0, 0.3, n)) * env(n, 0.0005, 0.007), -10)
# clack: clapperboard on CUT! (wood crack + low thump)
n = int(0.22 * SR)
crack = lp(rng.normal(0, 1, n), 0.55) * env(n, 0.0005, 0.012)
thump = tone(150, 70, 0.22) * env(n, 0.002, 0.05)
save('clack', crack * 1.0 + thump * 0.8, -4)
# whoosh: card transitions (band-limited noise swell)
n = int(0.45 * SR)
w = lp(rng.normal(0, 1, n), 0.08) - lp(rng.normal(0, 1, n), 0.01)
t = np.arange(n) / n
save('whoosh', w * np.sin(np.pi * t) ** 2, -12)
# pass: soft two-note chime for PASS
n = int(0.5 * SR)
c = tone(659.25, 659.25, 0.5) * env(n, 0.004, 0.18)
c[int(0.09 * SR):] += (tone(987.77, 987.77, 0.5) * env(n, 0.004, 0.2))[: n - int(0.09 * SR)]
save('pass', c, -10)

# film grain texture used by <Backdrop>
g = (rng.random((512, 512)) * 255).astype(np.uint8)
raw = b''.join(b'\x00' + g[i].tobytes() for i in range(512))
chunk = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
open('public/noise.png', 'wb').write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 512, 512, 8, 0, 0, 0, 0))
                                     + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b''))
print(sorted(os.listdir('public/sfx')))
