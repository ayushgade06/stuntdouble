"""The Cut: Zeller's ddmin over stunts, then per-stunt window/magnitude shrinking, then N-times repro verification.

All of it is deterministic engine code. `test(stunts)` runs a real take and returns True iff the *same property* fails.
"""
from __future__ import annotations

from typing import Awaitable, Callable

from .scene import StuntSpec

Test = Callable[[list[StuntSpec]], Awaitable[bool]]
SNAP_MS = 10.0
MIN_DUR_MS = 10.0
MAX_STEPS = 7  # binary-search steps per parameter -> <= 8 takes per parameter incl. the snap check


def _key(stunts: list[StuntSpec]) -> str:
    return "|".join(sorted(repr(s.compact()) for s in stunts))


class Memo:
    def __init__(self, test: Test):
        self.test, self.cache, self.calls = test, {}, 0

    async def __call__(self, stunts: list[StuntSpec]) -> bool:
        k = _key(stunts)
        if k not in self.cache:
            self.calls += 1
            self.cache[k] = await self.test(stunts)
        return self.cache[k]


async def ddmin(items: list[StuntSpec], test: Test) -> list[StuntSpec]:
    n = 2
    while len(items) >= 2:
        size = len(items)
        chunks = [items[i * size // n:(i + 1) * size // n] for i in range(n)]
        chunks = [c for c in chunks if c]
        for c in chunks:
            if await test(c):
                items, n = c, 2
                break
        else:
            for c in chunks:
                comp = [x for x in items if x not in c]
                if comp and await test(comp):
                    items, n = comp, max(n - 1, 2)
                    break
            else:
                if n >= len(items):
                    break
                n = min(len(items), n * 2)
    return items


MAGNITUDE = {  # field, floor, integer?
    "drop": ("p", 0.05, False),
    "noise": ("sigma", 0.001, False),
    "delay": ("delay_ms", 1.0, False),
    "bitflip": ("k", 1, True),
    "flood": ("rate_hz", 1.0, False),
}


async def shrink(stunts: list[StuntSpec], test: Test, on_step=None) -> list[StuntSpec]:
    """Shrink each stunt while the failure holds: snap start, latest start, earliest end, smallest magnitude."""
    out = list(stunts)

    async def attempt(i: int, cand: StuntSpec) -> bool:
        trial = out[:i] + [cand] + out[i + 1:]
        ok = await test(trial)
        if ok:
            out[i] = cand
            if on_step:
                await on_step(list(out))
        return ok

    for i in range(len(out)):
        s = out[i]
        snapped = round(s.start_ms / SNAP_MS) * SNAP_MS
        end = s.start_ms + s.duration_ms
        if snapped != s.start_ms and end - snapped >= MIN_DUR_MS:
            await attempt(i, s.model_copy(update={"start_ms": snapped, "duration_ms": round((end - snapped) / SNAP_MS) * SNAP_MS or MIN_DUR_MS}))
        # latest start (end fixed)
        s = out[i]
        end = s.start_ms + s.duration_ms
        lo, hi = s.start_ms, end - MIN_DUR_MS  # lo known-failing
        for _ in range(MAX_STEPS):
            if hi - lo < SNAP_MS:
                break
            mid = round((lo + hi) / 2 / SNAP_MS) * SNAP_MS
            if mid <= lo or mid > hi:
                break
            if await attempt(i, s.model_copy(update={"start_ms": mid, "duration_ms": end - mid})):
                lo = mid
            else:
                hi = mid - SNAP_MS
        # earliest end (start fixed)
        s = out[i]
        lo, hi = MIN_DUR_MS, s.duration_ms  # hi known-failing
        for _ in range(MAX_STEPS):
            if hi - lo < SNAP_MS:
                break
            mid = round((lo + hi) / 2 / SNAP_MS) * SNAP_MS
            if mid >= hi or mid < lo:
                break
            if await attempt(i, s.model_copy(update={"duration_ms": mid})):
                hi = mid
            else:
                lo = mid + SNAP_MS
        # smallest magnitude
        s = out[i]
        spec = MAGNITUDE.get(s.type)
        if spec:
            field, floor, integer = spec
            cur = getattr(s, field) or (1.0 if field == "p" else None)
            if cur is not None and cur > floor:
                lo, hi = floor, cur
                for _ in range(MAX_STEPS):
                    mid = (lo + hi) / 2
                    mid = round(mid) if integer else float(f"{mid:.3g}")
                    if mid >= hi or mid < lo:
                        break
                    if await attempt(i, out[i].model_copy(update={field: mid})):
                        hi = mid
                    else:
                        lo = mid + (1 if integer else 0)
                        if not integer and (hi - lo) / hi < 0.1:
                            break
    return out
