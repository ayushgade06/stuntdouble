"""Scene authoring format (YAML) → validated binary reel. See plan §19.5 and docs/REEL_FORMAT.md."""
from __future__ import annotations

import hashlib
import struct
import json
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal

import yaml
from pydantic import BaseModel, Field, ValidationError, model_validator

from . import reel as R
from .gen import drive, tilt
from . import importers

IMU_AXES = ["ax", "ay", "az", "gx", "gy", "gz"]
STUNT_TYPES = list(R.FAULT_TYPES)
_EXPR = re.compile(r"^\s*([A-Za-z_]\w*)\s*(<=|>=|==|!=|<|>)\s*(-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)\s*$")


class SceneError(Exception):
    def __init__(self, errors: list[dict]):
        super().__init__("; ".join(f"{e['path']}: {e['msg']}" for e in errors))
        self.errors = errors


class SignalSpec(BaseModel, extra="forbid"):
    can_rx: int | None = None
    can_tx: int | None = None
    imu: Literal["ax", "ay", "az", "gx", "gy", "gz"] | None = None
    truth: str | None = None
    start_bit: int = Field(0, ge=0, le=63)
    len: int = Field(16, ge=1, le=64)
    scale: float = 1.0
    offset: float = 0.0
    signed: bool = False
    big_endian: bool = False

    @model_validator(mode="after")
    def _one_source(self):
        n = sum(x is not None for x in (self.can_rx, self.can_tx, self.imu, self.truth))
        if n != 1:
            raise ValueError("exactly one of can_rx, can_tx, imu, truth is required")
        if (self.can_rx is not None or self.can_tx is not None) and self.start_bit + self.len > 64:
            raise ValueError("start_bit + len must be <= 64")
        return self


class StuntSpec(BaseModel, extra="forbid"):
    type: Literal["drop", "stuck", "noise", "bias", "delay", "bitflip", "flood", "skew"]
    channel: str
    can_id: int | None = Field(None, ge=0, le=0x1FFFFFFF)
    start_ms: float = Field(ge=0)
    duration_ms: float = Field(gt=0, le=3_600_000)
    p: float | None = Field(None, gt=0, le=1)
    sigma: float | None = Field(None, ge=0)
    offset: float | None = None
    drift: float | None = None
    delay_ms: float | None = Field(None, ge=0, le=10_000)
    jitter_ms: float | None = Field(None, ge=0, le=10_000)
    k: int | None = Field(None, ge=1, le=64)
    rate_hz: float | None = Field(None, gt=0, le=20_000)
    pattern: int | None = Field(None, ge=0, le=255)
    skew_ms: float | None = Field(None, ge=-10_000, le=10_000)
    axes: list[Literal["ax", "ay", "az", "gx", "gy", "gz"]] | None = None
    signal: str | None = None

    def compact(self) -> dict:
        return self.model_dump(exclude_none=True)


class GapSource(BaseModel, extra="forbid"):
    can_tx: int | None = None
    signal: str | None = None


class PropSpec(BaseModel, extra="forbid"):
    name: str = Field(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_.-]+$")
    type: Literal["response", "max_gap", "bound", "never"]
    text: str | None = None
    trigger: str | None = None
    expect: str | None = None
    within_ms: int | None = Field(None, ge=1, le=600_000)
    source: GapSource | None = None
    gap_ms: int | None = Field(None, ge=1, le=600_000)
    after_ms: int = Field(0, ge=0)
    signal: str | None = None
    min: float | None = None
    max: float | None = None
    condition: str | None = None


class SutSpec(BaseModel, extra="forbid"):
    path: str = Field(pattern=r"^/[\w./+-]+$")
    prio: int = Field(40, ge=1, le=255)
    spec: str | None = None


class SourceSpec(BaseModel, extra="forbid"):
    generator: Literal["drive", "tilt"] | None = None
    params: dict = Field(default_factory=dict)
    candump: str | None = None
    imu_csv: str | None = None


class SearchSpace(BaseModel, extra="forbid"):
    types: list[Literal["drop", "stuck", "noise", "bias", "delay", "bitflip", "flood", "skew"]] = Field(default_factory=lambda: ["drop", "stuck", "delay"])
    window_ms: tuple[float, float] = (0.0, 10_000.0)
    duration_ms: tuple[float, float] = (10.0, 1000.0)
    targets: list[dict] | None = None  # [{channel, can_id?}] the search may hit; default: every SUT-visible stream
    max_stunts: int = Field(3, ge=1, le=3)


class Scene(BaseModel, extra="forbid"):
    name: str = Field(pattern=r"^[a-z0-9][a-z0-9_-]{0,47}$")
    description: str = ""
    duration_s: float = Field(gt=0, le=3600)
    seed: int = Field(0, ge=0, le=2**63 - 1)
    source: SourceSpec
    channels: dict[str, Literal["can", "imu"]]
    signals: dict[str, SignalSpec]
    sut: SutSpec
    properties: list[PropSpec] = Field(min_length=1)
    stunts: list[StuntSpec] = Field(default_factory=list)
    search_space: SearchSpace = Field(default_factory=SearchSpace)


def _pyd_errors(e: ValidationError) -> list[dict]:
    return [{"path": ".".join(str(x) for x in err["loc"]) or "(root)", "msg": err["msg"]} for err in e.errors()]


def parse_yaml(text: str) -> Scene:
    try:
        data = yaml.safe_load(text)
    except yaml.YAMLError as e:
        mark = getattr(e, "problem_mark", None)
        where = f"line {mark.line + 1}" if mark else "(yaml)"
        raise SceneError([{"path": where, "msg": str(getattr(e, "problem", e))}])
    if not isinstance(data, dict):
        raise SceneError([{"path": "(root)", "msg": "scene must be a YAML mapping"}])
    try:
        return Scene.model_validate(data)
    except ValidationError as e:
        raise SceneError(_pyd_errors(e))


def parse_expr(expr: str) -> tuple[str, str, float]:
    m = _EXPR.match(expr or "")
    if not m:
        raise ValueError(f"expression must be `signal op number` (op one of < <= > >= == !=), got {expr!r}")
    return m[1], m[2], float(m[3])


def stunt_label(s: StuntSpec | dict) -> str:
    s = s if isinstance(s, StuntSpec) else StuntSpec.model_validate(s)
    tgt = f"{s.channel} 0x{s.can_id:03X}" if s.can_id is not None else s.channel
    extra = {
        "drop": f" p={s.p}" if s.p not in (None, 1, 1.0) else "",
        "noise": f" σ={s.sigma}" + (f" on {s.signal}" if s.signal else "") + (f" on {','.join(s.axes)}" if s.axes else ""),
        "bias": f" {s.offset or 0:+g}" + (f" {s.drift:+g}/s" if s.drift else "") + (f" on {s.signal}" if s.signal else ""),
        "delay": f" {s.delay_ms or 0:g} ms" + (f" ±{s.jitter_ms:g}" if s.jitter_ms else ""),
        "bitflip": f" k={s.k or 1}",
        "flood": f" {s.rate_hz or 0:g} Hz",
        "skew": f" {s.skew_ms or 0:+g} ms",
    }.get(s.type, "")
    return f"{s.type.upper()} {tgt}{extra} @ {s.start_ms / 1000:.2f}s for {s.duration_ms:g} ms"


def stunt_cli(s: StuntSpec | dict) -> str:
    d = (s if isinstance(s, StuntSpec) else StuntSpec.model_validate(s)).compact()
    parts = []
    for k, v in d.items():
        if k == "can_id":
            v = f"0x{v:X}"
        elif isinstance(v, list):
            v = "+".join(v)
        elif isinstance(v, float) and v.is_integer():
            v = int(v)
        parts.append(f"{k}={v}")
    return ",".join(parts)


def parse_stunt_cli(text: str) -> StuntSpec:
    d: dict = {}
    for part in text.split(","):
        k, _, v = part.partition("=")
        k, v = k.strip(), v.strip()
        if not k:
            continue
        if k == "axes":
            d[k] = v.split("+")
        elif k in ("type", "channel", "signal"):
            d[k] = v
        else:
            d[k] = int(v, 0) if re.fullmatch(r"-?(0x[0-9a-fA-F]+|\d+)", v) else float(v)
    try:
        return StuntSpec.model_validate(d)
    except ValidationError as e:
        raise SceneError(_pyd_errors(e))


@dataclass
class Compiled:
    scene: Scene
    yaml_text: str
    yaml_sha: str
    channel_ids: dict[str, int]
    truth_ch: int
    signal_names: list[str]
    prop_names: list[str]
    base: R.Reel
    records_blob: bytes
    n_records: int
    meta: dict = field(default_factory=dict)

    def faults(self, stunts: list[StuntSpec]) -> list[R.Fault]:
        errs: list[dict] = []
        out = [_fault(self, i, s, errs) for i, s in enumerate(stunts)]
        if errs:
            raise SceneError(errs)
        return out

    def reel_bytes(self, stunts: list[StuntSpec] | None = None) -> bytes:
        stunts = self.scene.stunts if stunts is None else stunts
        r = R.Reel(self.base.duration_ns, self.base.seed, self.base.channels, self.base.signals,
                   self.faults(stunts), self.base.props, [])
        head = R.encode(r)
        # encode() wrote n_records=0 and the record offset; patch the count and append the cached records section
        b = bytearray(head)
        struct.pack_into("<I", b, 40, self.n_records)
        return bytes(b) + self.records_blob

    def summary(self) -> dict:
        sc = self.scene
        src = "recorded" if (sc.source.candump or sc.source.imu_csv) else "physics-generated"
        return {
            "name": sc.name, "description": sc.description, "duration_ms": int(sc.duration_s * 1000), "source": src,
            "channels": [{"name": k, "kind": v} for k, v in sc.channels.items()],
            "signals": list(sc.signals), "records": self.n_records,
            "props": [{"name": p.name, "type": p.type, "text": prop_text(p)} for p in sc.properties],
            "sut": sc.sut.model_dump(exclude_none=True),
            "stunts": [s.compact() for s in sc.stunts],
            "search_space": sc.search_space.model_dump(),
        }


def prop_text(p: PropSpec) -> str:
    if p.text:
        return p.text
    if p.type == "response":
        return f"when {p.trigger}, {p.expect} within {p.within_ms} ms"
    if p.type == "max_gap":
        src = f"0x{p.source.can_tx:03X}" if p.source and p.source.can_tx is not None else (p.source.signal if p.source else "?")
        return f"{src} never silent for more than {p.gap_ms} ms (after {p.after_ms} ms)"
    if p.type == "bound":
        return f"{p.min} <= {p.signal} <= {p.max}"
    return f"never {p.condition}"


def _fault(c: Compiled, i: int, s: StuntSpec, errs: list[dict]) -> R.Fault:
    path = f"stunts.{i}"
    sc = c.scene
    dur_ms = sc.duration_s * 1000
    if s.channel not in c.channel_ids:
        errs.append({"path": f"{path}.channel", "msg": f"unknown channel {s.channel!r} (have {', '.join(c.channel_ids)})"})
        return R.Fault(1, 0, 0, 0)
    kind = sc.channels[s.channel]
    if s.start_ms >= dur_ms:
        errs.append({"path": f"{path}.start_ms", "msg": f"starts after the scene ends ({dur_ms:g} ms)"})
    if kind == "imu" and s.can_id is not None:
        errs.append({"path": f"{path}.can_id", "msg": "can_id only applies to CAN channels"})
    if s.type == "flood" and (kind != "can" or s.can_id is None or not s.rate_hz):
        errs.append({"path": path, "msg": "flood needs a CAN channel, can_id and rate_hz"})
    if s.type == "skew" and kind != "imu":
        errs.append({"path": path, "msg": "skew applies to IMU sample timestamps"})
    target = 0
    if s.type in ("noise", "bias"):
        if kind == "imu":
            target = sum(1 << IMU_AXES.index(a) for a in (s.axes or IMU_AXES))
        else:
            sig = sc.signals.get(s.signal or "")
            if sig is None or sig.can_rx is None:
                errs.append({"path": f"{path}.signal", "msg": "noise/bias on CAN needs `signal:` naming a can_rx signal"})
            else:
                target = c.signal_names.index(s.signal)
                if s.can_id is None:
                    s = s.model_copy(update={"can_id": sig.can_rx})
                elif s.can_id != sig.can_rx:
                    errs.append({"path": f"{path}.can_id", "msg": f"signal {s.signal} is carried by 0x{sig.can_rx:X}"})
    mask = 0
    if kind == "can" and s.can_id is not None and s.type != "flood":
        mask = 0x7FF if s.can_id <= 0x7FF else 0x1FFFFFFF
    start = int(round(s.start_ms * 1e6))
    end = int(round((s.start_ms + s.duration_ms) * 1e6))
    p = s.p or 0.0
    params = {
        "noise": (s.sigma or 0.0, 0, 0, 0),
        "bias": (s.offset or 0.0, s.drift or 0.0, 0, 0),
        "delay": (s.delay_ms or 0.0, s.jitter_ms or 0.0, 0, 0),
        "bitflip": (float(s.k or 1), 0, 0, 0),
        "flood": (s.rate_hz or 0.0, float(s.pattern if s.pattern is not None else 0xFF), 0, 0),
        "skew": ((s.skew_ms or 0.0) * 1e6, 0, 0, 0),
    }.get(s.type, (0.0, 0.0, 0.0, 0.0))
    return R.Fault(R.FAULT_TYPES[s.type], c.channel_ids[s.channel], start, end, s.can_id or 0, mask, target, p, params)


_RECORD_CACHE: dict[str, tuple[bytes, int, dict]] = {}


def compile_scene(text: str, base_dir: Path | None = None) -> Compiled:
    sc = parse_yaml(text)
    errs: list[dict] = []
    base_dir = base_dir or Path.cwd()

    channel_ids = {name: i + 1 for i, name in enumerate(sc.channels)}
    truth_ch = len(channel_ids) + 1
    channels = [R.Channel(cid, R.CH_CAN if sc.channels[n] == "can" else R.CH_IMU, 0, n) for n, cid in channel_ids.items()]
    channels.append(R.Channel(truth_ch, R.CH_TRUTH, 0, "truth"))
    can_chs = [n for n, k in sc.channels.items() if k == "can"]
    imu_chs = [n for n, k in sc.channels.items() if k == "imu"]

    src = sc.source
    if sum(x is not None for x in (src.generator, src.candump or src.imu_csv or None)) != 1:
        errs.append({"path": "source", "msg": "use either `generator:` or recorded files (`candump:` / `imu_csv:`)"})
    truth_ids: dict[str, int] = {}
    gen_params = None
    if src.generator == "drive":
        truth_ids = drive.truth_ids()
        if not can_chs:
            errs.append({"path": "channels", "msg": "the drive generator needs a can channel"})
        try:
            gen_params = drive.DriveParams.model_validate(src.params)
        except ValidationError as e:
            errs += [{"path": "source.params." + x["path"], "msg": x["msg"]} for x in _pyd_errors(e)]
    elif src.generator == "tilt":
        truth_ids = dict(tilt.TRUTH_IDS)
        if not imu_chs:
            errs.append({"path": "channels", "msg": "the tilt generator needs an imu channel"})
        try:
            gen_params = tilt.TiltParams.model_validate(src.params)
        except ValidationError as e:
            errs += [{"path": "source.params." + x["path"], "msg": x["msg"]} for x in _pyd_errors(e)]

    signal_names = list(sc.signals)
    signals = []
    for i, (name, s) in enumerate(sc.signals.items()):
        if len(name.encode()) > 16:
            errs.append({"path": f"signals.{name}", "msg": "signal names are limited to 16 bytes"})
        flags = (0 if s.big_endian else R.SIGF_LE) | (R.SIGF_SIGNED if s.signed else 0)
        if s.can_rx is not None:
            signals.append(R.Signal(i, R.SRC_CAN_RX, name, s.can_rx, s.start_bit, s.len, 0, s.scale, s.offset, flags))
        elif s.can_tx is not None:
            signals.append(R.Signal(i, R.SRC_CAN_TX, name, s.can_tx, s.start_bit, s.len, 0, s.scale, s.offset, flags))
        elif s.imu is not None:
            signals.append(R.Signal(i, R.SRC_IMU, name, 0, 0, 0, IMU_AXES.index(s.imu), s.scale, s.offset, flags))
        else:
            if s.truth not in truth_ids:
                errs.append({"path": f"signals.{name}.truth", "msg": f"unknown truth signal {s.truth!r}; this source provides {sorted(truth_ids) or 'none'}"})
            signals.append(R.Signal(i, R.SRC_TRUTH, name, 0, 0, 0, truth_ids.get(s.truth, 0), s.scale, s.offset, flags))

    def sig_ref(path: str, name: str) -> int:
        if name not in sc.signals:
            errs.append({"path": path, "msg": f"unknown signal {name!r}"})
            return 0
        return signal_names.index(name)

    props = []
    names = set()
    for i, p in enumerate(sc.properties):
        path = f"properties.{i}"
        if p.name in names:
            errs.append({"path": f"{path}.name", "msg": "duplicate property name"})
        names.add(p.name)
        try:
            if p.type == "response":
                if not (p.trigger and p.expect and p.within_ms):
                    raise ValueError("response needs trigger, expect and within_ms")
                ts, top, tv = parse_expr(p.trigger)
                es, eop, ev = parse_expr(p.expect)
                props.append(R.Prop(R.PROP_TYPES["response"], p.name, R.OPS[top], R.OPS[eop], 0,
                                    sig_ref(f"{path}.trigger", ts), sig_ref(f"{path}.expect", es), tv, ev, p.within_ms))
            elif p.type == "max_gap":
                if not p.gap_ms or not p.source or (p.source.can_tx is None) == (p.source.signal is None):
                    raise ValueError("max_gap needs gap_ms and source: {can_tx: id} or {signal: name}")
                if p.source.signal is not None:
                    props.append(R.Prop(R.PROP_TYPES["max_gap"], p.name, flags=R.PROPF_GAP_SIGNAL,
                                        sig_trig=sig_ref(f"{path}.source.signal", p.source.signal), gap_ms=p.gap_ms, after_ms=p.after_ms))
                else:
                    props.append(R.Prop(R.PROP_TYPES["max_gap"], p.name, gap_ms=p.gap_ms, after_ms=p.after_ms, src_can_id=p.source.can_tx))
            elif p.type == "bound":
                if p.signal is None or p.min is None or p.max is None or p.min > p.max:
                    raise ValueError("bound needs signal, min <= max")
                props.append(R.Prop(R.PROP_TYPES["bound"], p.name, sig_trig=sig_ref(f"{path}.signal", p.signal), val_trig=p.min, val_exp=p.max))
            else:
                if not p.condition:
                    raise ValueError("never needs condition")
                cs, cop, cv = parse_expr(p.condition)
                props.append(R.Prop(R.PROP_TYPES["never"], p.name, op_trig=R.OPS[cop], sig_trig=sig_ref(f"{path}.condition", cs), val_trig=cv))
        except ValueError as e:
            errs.append({"path": path, "msg": str(e)})

    ss = sc.search_space
    if ss.window_ms[0] > ss.window_ms[1] or ss.duration_ms[0] > ss.duration_ms[1]:
        errs.append({"path": "search_space", "msg": "ranges must be [low, high]"})
    if errs:
        raise SceneError(errs)

    key = hashlib.sha256(json.dumps([src.model_dump(), sc.duration_s, sc.seed, sorted(channel_ids.items()), str(base_dir)], sort_keys=True).encode()).hexdigest()
    if key not in _RECORD_CACHE:
        try:
            if src.generator == "drive":
                recs = drive.generate(gen_params, sc.duration_s, sc.seed, channel_ids[can_chs[0]],
                                      channel_ids[imu_chs[0]] if imu_chs else None, truth_ch)
            elif src.generator == "tilt":
                recs = tilt.generate(gen_params, sc.duration_s, sc.seed, channel_ids[imu_chs[0]], truth_ch)
            else:
                recs, t0 = [], None
                if src.candump:
                    r, t0 = importers.candump(base_dir / src.candump, channel_ids[can_chs[0]], t0)
                    recs += r
                if src.imu_csv:
                    r, t0 = importers.imu_csv(base_dir / src.imu_csv, channel_ids[imu_chs[0]], t0)
                    recs += r
                recs = [x for x in recs if x[0] <= sc.duration_s * 1e9]
                recs.sort(key=lambda x: x[0])
        except (OSError, ValueError) as e:
            raise SceneError([{"path": "source", "msg": str(e)}])
        full = R.encode(R.Reel(0, 0, records=recs))
        _RECORD_CACHE[key] = (full[64:], len(recs), {})
    blob, n, meta = _RECORD_CACHE[key]

    base = R.Reel(int(round(sc.duration_s * 1e9)), sc.seed, channels, signals, [], props)
    c = Compiled(sc, text, hashlib.sha256(text.encode()).hexdigest(), channel_ids, truth_ch, signal_names,
                 [p.name for p in sc.properties], base, blob, n, meta)
    c.faults(sc.stunts)  # validate baseline stunts
    for i, t in enumerate(ss.targets or []):
        if t.get("channel") not in channel_ids:
            raise SceneError([{"path": f"search_space.targets.{i}", "msg": "unknown channel"}])
    return c


def search_targets(c: Compiled) -> list[dict]:
    """Streams the search may hit: explicit search_space.targets, else every can_rx id and every imu channel."""
    if c.scene.search_space.targets:
        return [dict(t) for t in c.scene.search_space.targets]
    out = []
    can_ch = next((n for n, k in c.scene.channels.items() if k == "can"), None)
    for s in c.scene.signals.values():
        if s.can_rx is not None and can_ch and {"channel": can_ch, "can_id": s.can_rx} not in out:
            out.append({"channel": can_ch, "can_id": s.can_rx})
    out += [{"channel": n} for n, k in c.scene.channels.items() if k == "imu"]
    return out


def cut_yaml(c: Compiled, stunts: list[StuntSpec], header: str = "") -> str:
    data = yaml.safe_load(c.yaml_text)
    data["stunts"] = [s.compact() for s in stunts]
    body = yaml.safe_dump(data, sort_keys=False, allow_unicode=True, width=120)
    body = re.sub(r"(can_id|can_rx|can_tx): (\d+)", lambda m: f"{m[1]}: 0x{int(m[2]):X}", body)
    return (header + "\n" if header else "") + body


def load_file(path: Path) -> Compiled:
    return compile_scene(path.read_text(encoding="utf-8"), path.parent)
