"""Physics-generated tilt motion for the `tiltalarm` SUT (robotics persona).

A platform rolls from level to `peak_deg` at `rate_dps`, holds, and returns. The IMU (200 Hz) sees gravity rotate:
ay = g sin(roll), az = g cos(roll), gx = roll rate. Truth (100 Hz): roll_deg (id 1), hidden from the SUT.
"""
from __future__ import annotations

import math
import random

from pydantic import BaseModel, Field

from ..reel import imu_payload, truth_payload

TRUTH_IDS = {"roll_deg": 1}
G = 9.81


class TiltParams(BaseModel, extra="forbid"):
    tilt_at_s: float = Field(6.0, ge=0)
    peak_deg: float = Field(42.0, ge=-89, le=89)
    rate_dps: float = Field(20.0, gt=0, le=720)
    hold_s: float = Field(3.0, ge=0)
    imu_noise: float = Field(0.03, ge=0, le=5)


def roll_at(p: TiltParams, t: float) -> float:
    ramp = abs(p.peak_deg) / p.rate_dps
    sign = 1 if p.peak_deg >= 0 else -1
    tau = t - p.tilt_at_s
    if tau <= 0:
        return 0.0
    if tau < ramp:
        return sign * p.rate_dps * tau
    if tau < ramp + p.hold_s:
        return p.peak_deg
    back = tau - ramp - p.hold_s
    return sign * max(0.0, abs(p.peak_deg) - p.rate_dps * back)


def generate(p: TiltParams, duration_s: float, seed: int, imu_ch: int, truth_ch: int):
    rng = random.Random(seed)
    out = []
    seq = 0
    dt = 0.005
    prev = 0.0
    for k in range(int(round(duration_s / dt)) + 1):
        t = k * dt
        r = roll_at(p, t)
        rate = math.radians(r - prev) / dt if k else 0.0
        prev = r
        rr = math.radians(r)
        n = p.imu_noise
        t_ns = int(round(t * 1e9))
        out.append((t_ns + 300_000, imu_ch, imu_payload(rng.gauss(0, n), G * math.sin(rr) + rng.gauss(0, n),
                                                        G * math.cos(rr) + rng.gauss(0, n), rate + rng.gauss(0, n / 10),
                                                        rng.gauss(0, n / 10), rng.gauss(0, n / 10), seq)))
        seq += 1
        if k % 2 == 0:
            out.append((t_ns, truth_ch, truth_payload(TRUTH_IDS["roll_deg"], r)))
    out.sort(key=lambda x: x[0])
    return out
