"""Import real recordings into scene records: Linux candump logs and CSV IMU captures."""
from __future__ import annotations

import csv
import re
from pathlib import Path

from .reel import can_payload, imu_payload

_CANDUMP = re.compile(r"^\((\d+\.\d+)\)\s+\S+\s+([0-9A-Fa-f]{1,8})#([0-9A-Fa-f]{0,16})\s*$")


def candump(path: Path, channel: int, t0: float | None = None):
    """`candump -l` format: `(1436509052.249713) can0 120#0A0B0C0D`. Returns (records, first_ts)."""
    out = []
    for n, line in enumerate(path.read_text().splitlines(), 1):
        line = line.strip()
        if not line:
            continue
        m = _CANDUMP.match(line)
        if not m:
            raise ValueError(f"{path.name}:{n}: not a candump line: {line[:60]!r}")
        ts, cid, data = float(m[1]), int(m[2], 16), bytes.fromhex(m[3])
        if len(data) > 8:
            raise ValueError(f"{path.name}:{n}: CAN FD frames are not supported")
        if t0 is None:
            t0 = ts
        if ts < t0:
            continue
        out.append((int(round((ts - t0) * 1e9)), channel, can_payload(cid, data)))
    return out, t0


def imu_csv(path: Path, channel: int, t0: float | None = None):
    """CSV with header `t_s,ax,ay,az,gx,gy,gz` (SI units). Returns (records, first_ts)."""
    out = []
    with path.open(newline="") as f:
        rows = csv.DictReader(f)
        need = {"t_s", "ax", "ay", "az", "gx", "gy", "gz"}
        if not rows.fieldnames or not need <= set(rows.fieldnames):
            raise ValueError(f"{path.name}: header must contain {sorted(need)}")
        for seq, row in enumerate(rows):
            ts = float(row["t_s"])
            if t0 is None:
                t0 = ts
            if ts < t0:
                continue
            v = [float(row[k]) for k in ("ax", "ay", "az", "gx", "gy", "gz")]
            out.append((int(round((ts - t0) * 1e9)), channel, imu_payload(*v, seq)))
    return out, t0
