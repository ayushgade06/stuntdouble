"""Physics-generated AEB drive (open loop). Output is labelled "physics-generated" everywhere it is shown.

Ego follows a lead vehicle on a straight road. Kinematics are integrated at 1 ms; sensors are sampled from the
integrated state with seeded measurement noise:

    radar CAN 0x120 @ 50 Hz   [distance cm u16 LE | rel_speed cm/s i16 LE (lead - ego) | alive counter u8]
    wheel CAN 0x130 @ 100 Hz  [ego speed 0.01 km/h u16 LE]
    IMU            @ 200 Hz   ax = ego accel + noise, az = g + noise
    truth          @ 100 Hz   distance (id 1), ttc (id 2), rel_speed (id 3) — hidden from the SUT, seen by the oracle

The world trajectory is fixed (open loop): the SUT's brake command does not change it. The oracle therefore checks the
*timing of the commanded response* against truth triggers. Closed loop is on the roadmap.
"""
from __future__ import annotations

import random
import struct

from pydantic import BaseModel, Field

from ..reel import CH_CAN, CH_IMU, CH_TRUTH, can_payload, imu_payload, truth_payload

TRUTH_IDS = {"distance": 1, "ttc": 2, "rel_speed": 3}
RADAR_ID, WHEEL_ID = 0x120, 0x130
NO_TARGET_CM = 0xFFFF
TTC_CAP = 99.0
G = 9.81


class DriveParams(BaseModel, extra="forbid"):
    ego_kmh: float = Field(80.0, gt=0, le=250)
    lead_kmh: float | None = Field(None, ge=0, le=250, description="defaults to ego speed")
    gap_m: float = Field(45.0, gt=0, le=600)
    lead_decel_mps2: float = Field(6.0, ge=0, le=12)
    brake_at_s: float = Field(12.0, ge=0)
    cut_in_at_s: float | None = Field(None, ge=0, description="lead invisible to radar before this time")
    radar_noise_m: float = Field(0.05, ge=0, le=5)
    imu_noise: float = Field(0.02, ge=0, le=5)


def _ttc(d: float, rel: float) -> float:
    closing = -rel
    return min(d / closing, TTC_CAP) if closing > 1e-6 else TTC_CAP


def generate(p: DriveParams, duration_s: float, seed: int, can_ch: int, imu_ch: int | None, truth_ch: int):
    """Returns records [(t_ns, channel, payload)] sorted by time."""
    rng = random.Random(seed)
    v_ego = p.ego_kmh / 3.6
    v_lead = (p.lead_kmh if p.lead_kmh is not None else p.ego_kmh) / 3.6
    x_ego, x_lead = 0.0, p.gap_m
    a_ego = 0.0
    collided = False
    counter = 0
    seq = 0
    out = []
    n = int(round(duration_s * 1000))
    for ms in range(n + 1):
        t = ms / 1000.0
        # integrate (1 ms)
        if ms:
            a_lead = -p.lead_decel_mps2 if t >= p.brake_at_s and v_lead > 0 else 0.0
            v_lead = max(0.0, v_lead + a_lead * 0.001)
            x_lead += v_lead * 0.001
            x_ego += v_ego * 0.001
        d = x_lead - x_ego
        if d <= 0:
            collided = True
        if collided:
            d = 0.0
        rel = 0.0 if collided else v_lead - v_ego
        visible = p.cut_in_at_s is None or t >= p.cut_in_at_s
        t_ns = ms * 1_000_000
        if ms % 10 == 0:  # truth 100 Hz
            out.append((t_ns, truth_ch, truth_payload(TRUTH_IDS["distance"], d if visible else float(NO_TARGET_CM) / 100)))
            out.append((t_ns, truth_ch, truth_payload(TRUTH_IDS["ttc"], _ttc(d, rel) if visible and not collided else (0.0 if collided else TTC_CAP))))
            out.append((t_ns, truth_ch, truth_payload(TRUTH_IDS["rel_speed"], rel)))
        if ms % 20 == 0:  # radar 50 Hz
            if visible:
                dm = max(0.0, d + rng.gauss(0, p.radar_noise_m))
                cm = min(int(round(dm * 100)), NO_TARGET_CM - 1)
                rv = int(round((rel + rng.gauss(0, p.radar_noise_m)) * 100))
            else:
                cm, rv = NO_TARGET_CM, 0
            rv = max(-32768, min(32767, rv))
            data = struct.pack("<Hh", cm, rv) + bytes([counter & 0xFF])
            counter += 1
            out.append((t_ns + 100_000, can_ch, can_payload(RADAR_ID, data)))
        if ms % 10 == 0:  # wheel 100 Hz
            sp = max(0, min(0xFFFF, int(round(v_ego * 3.6 * 100))))
            out.append((t_ns + 200_000, can_ch, can_payload(WHEEL_ID, struct.pack("<H", sp))))
        if imu_ch is not None and ms % 5 == 0:  # IMU 200 Hz
            nz = p.imu_noise
            out.append((t_ns + 300_000, imu_ch, imu_payload(a_ego + rng.gauss(0, nz), rng.gauss(0, nz), G + rng.gauss(0, nz),
                                                             rng.gauss(0, nz / 10), rng.gauss(0, nz / 10), rng.gauss(0, nz / 10), seq)))
            seq += 1
    out.sort(key=lambda r: r[0])
    return out


def truth_ids() -> dict[str, int]:
    return dict(TRUTH_IDS)


def rate_hints() -> dict[int, int]:
    return {CH_CAN: 150, CH_IMU: 200, CH_TRUTH: 300}

