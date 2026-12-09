"""Reel format v1 encoder/decoder (docs/REEL_FORMAT.md). Byte-identical to target/common/reel.c."""
from __future__ import annotations

import hashlib
import struct
from dataclasses import dataclass, field

MAGIC = b"SDREEL01"
VERSION = 1
MAX_BYTES = 64 * 1024 * 1024

CH_CAN, CH_IMU, CH_TRUTH = 1, 2, 3
SRC_CAN_RX, SRC_CAN_TX, SRC_IMU, SRC_TRUTH = 1, 2, 3, 4
SIGF_LE, SIGF_SIGNED = 1, 2
FAULT_TYPES = {"drop": 1, "stuck": 2, "noise": 3, "bias": 4, "delay": 5, "bitflip": 6, "flood": 7, "skew": 8}
PROP_TYPES = {"response": 1, "max_gap": 2, "bound": 3, "never": 4}
OPS = {"<": 1, "<=": 2, ">": 3, ">=": 4, "==": 5, "!=": 6}
PROPF_GAP_SIGNAL = 1

_HDR = struct.Struct("<8sIIQQHHHHIIIIII")  # 64 B (plan §19.1 listed a reserved u32 that would make it 68 B; dropped, D-003)
_CHAN = struct.Struct("<BBH20s")
_SIG = struct.Struct("<HBBIBBHdd16s4x")
_FAULT = struct.Struct("<BBHIIIQQf4f12x")
_PROP = struct.Struct("<BBBBHHddIIII16s8x")
_REC = struct.Struct("<QBBH36s")
assert (_HDR.size, _CHAN.size, _SIG.size, _FAULT.size, _PROP.size, _REC.size) == (64, 24, 48, 64, 64, 48)


@dataclass
class Channel:
    id: int
    kind: int
    rate_hint_hz: int
    name: str


@dataclass
class Signal:
    id: int
    src: int
    name: str
    can_id: int = 0
    start_bit: int = 0
    length: int = 0
    aux: int = 0  # IMU axis 0..5 or truth id
    scale: float = 1.0
    offset: float = 0.0
    flags: int = SIGF_LE


@dataclass
class Fault:
    type: int
    channel: int
    start_ns: int
    end_ns: int
    can_id: int = 0
    can_id_mask: int = 0
    target: int = 0
    p: float = 0.0
    params: tuple[float, float, float, float] = (0.0, 0.0, 0.0, 0.0)


@dataclass
class Prop:
    type: int
    name: str
    op_trig: int = 0
    op_exp: int = 0
    flags: int = 0
    sig_trig: int = 0
    sig_exp: int = 0
    val_trig: float = 0.0
    val_exp: float = 0.0
    within_ms: int = 0
    gap_ms: int = 0
    after_ms: int = 0
    src_can_id: int = 0


@dataclass
class Reel:
    duration_ns: int
    seed: int
    channels: list[Channel] = field(default_factory=list)
    signals: list[Signal] = field(default_factory=list)
    faults: list[Fault] = field(default_factory=list)
    props: list[Prop] = field(default_factory=list)
    records: list[tuple[int, int, bytes]] = field(default_factory=list)  # (t_ns, channel, payload)
    flags: int = 0


def can_payload(can_id: int, data: bytes, flags: int = 0) -> bytes:
    return struct.pack("<IBB8s", can_id, len(data), flags, bytes(data[:8]).ljust(8, b"\0"))


def imu_payload(ax: float, ay: float, az: float, gx: float, gy: float, gz: float, seq: int) -> bytes:
    return struct.pack("<6fI", ax, ay, az, gx, gy, gz, seq & 0xFFFFFFFF)


def truth_payload(truth_id: int, value: float) -> bytes:
    return struct.pack("<HHd", truth_id, 0, value)


def _name(s: str, n: int) -> bytes:
    return s.encode("utf-8")[:n]


def encode(reel: Reel) -> bytes:
    recs = sorted(reel.records, key=lambda r: r[0])  # stable: preserves generation order on ties
    oc = 64
    os_ = oc + 24 * len(reel.channels)
    of = os_ + 48 * len(reel.signals)
    op = of + 64 * len(reel.faults)
    orr = op + 64 * len(reel.props)
    size = orr + 48 * len(recs)
    if size > MAX_BYTES:
        raise ValueError(f"reel is {size} bytes; the cap is {MAX_BYTES}")
    buf = bytearray(size)
    _HDR.pack_into(buf, 0, MAGIC, VERSION, reel.flags, reel.duration_ns, reel.seed & 0xFFFFFFFFFFFFFFFF,
                   len(reel.channels), len(reel.signals), len(reel.faults), len(reel.props), len(recs),
                   oc, os_, of, op, orr)
    for i, c in enumerate(reel.channels):
        _CHAN.pack_into(buf, oc + 24 * i, c.id, c.kind, c.rate_hint_hz, _name(c.name, 20))
    for i, s in enumerate(reel.signals):
        _SIG.pack_into(buf, os_ + 48 * i, s.id, s.src, s.flags, s.can_id, s.start_bit, s.length, s.aux,
                       s.scale, s.offset, _name(s.name, 16))
    for i, f in enumerate(reel.faults):
        _FAULT.pack_into(buf, of + 64 * i, f.type, f.channel, 0, f.can_id, f.can_id_mask, f.target,
                         f.start_ns, f.end_ns, f.p, *f.params)
    for i, p in enumerate(reel.props):
        _PROP.pack_into(buf, op + 64 * i, p.type, p.op_trig, p.op_exp, p.flags, p.sig_trig, p.sig_exp,
                        p.val_trig, p.val_exp, p.within_ms, p.gap_ms, p.after_ms, p.src_can_id, _name(p.name, 16))
    for i, (t, ch, payload) in enumerate(recs):
        _REC.pack_into(buf, orr + 48 * i, t, ch, len(payload), 0, payload)
    return bytes(buf)


def _str(b: bytes) -> str:
    return b.split(b"\0", 1)[0].decode("utf-8", "replace")


def decode(buf: bytes) -> Reel:
    """Strict decoder mirroring sd_reel_parse (used by tests and `sd scene inspect`)."""
    if len(buf) < 64:
        raise ValueError("truncated reel")
    (magic, version, flags, dur, seed, nc, ns, nf, np_, nr, oc, os_, of, op, orr) = _HDR.unpack_from(buf, 0)
    if magic != MAGIC:
        raise ValueError("bad magic")
    if version != VERSION:
        raise ValueError("unsupported version")
    for off, n, el in ((oc, nc, 24), (os_, ns, 48), (of, nf, 64), (op, np_, 64), (orr, nr, 48)):
        if n and (off < 64 or off + n * el > len(buf)):
            raise ValueError("section offset out of range")
    r = Reel(duration_ns=dur, seed=seed, flags=flags)
    for i in range(nc):
        cid, kind, rate, name = _CHAN.unpack_from(buf, oc + 24 * i)
        r.channels.append(Channel(cid, kind, rate, _str(name)))
    for i in range(ns):
        sid, src, fl, can_id, sb, ln, aux, scale, offset, name = _SIG.unpack_from(buf, os_ + 48 * i)
        r.signals.append(Signal(sid, src, _str(name), can_id, sb, ln, aux, scale, offset, fl))
    for i in range(nf):
        t, ch, _, can_id, mask, target, s, e, p, *params = _FAULT.unpack_from(buf, of + 64 * i)
        r.faults.append(Fault(t, ch, s, e, can_id, mask, target, p, tuple(params)))
    for i in range(np_):
        (t, ot, oe, fl, st, se, vt, ve, within, gap, after, src, name) = _PROP.unpack_from(buf, op + 64 * i)
        r.props.append(Prop(t, _str(name), ot, oe, fl, st, se, vt, ve, within, gap, after, src))
    prev = 0
    for i in range(nr):
        t, ch, ln, _, payload = _REC.unpack_from(buf, orr + 48 * i)
        if t < prev:
            raise ValueError("records not sorted by time")
        prev = t
        r.records.append((t, ch, payload[:ln]))
    return r


def sha256(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()
