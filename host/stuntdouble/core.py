"""Application core: scenes, targets and the take runner shared by the CLI, the campaign engine and the API."""
from __future__ import annotations

import asyncio
import gzip
import json
import logging
import time
from pathlib import Path

from . import db as D
from .bridge import Bridge, TargetError
from .bus import Bus
from .scene import Compiled, SceneError, StuntSpec, compile_scene, stunt_label

log = logging.getLogger("stuntdouble")
REPO = Path(__file__).resolve().parents[2]


class Busy(Exception):
    pass


class App:
    def __init__(self, database: D.DB | None = None, scenes_dir: Path | None = None):
        self.db = database or D.DB()
        self.bus = Bus()
        self.scenes_dir = scenes_dir or REPO / "scenes"
        self._compiled: dict[str, tuple[str, Compiled]] = {}
        self.busy: dict[str, str] = {}  # target_id -> owner (campaign or take id)
        self.extra: dict[str, Path] = {}  # scenes registered by path (CLI)

    # ---------- scenes ----------
    def mark_interrupted(self):
        """At server start, work still marked running belongs to a process that is gone; say so.
        ponytail: assumes one server per SD_HOME; a CLI campaign running at that moment would be marked too."""
        self.db.x("UPDATE campaigns SET status='error', error='interrupted: host process exited', finished_at=? "
                  "WHERE status='running'", (D.now(),))
        self.db.x("UPDATE takes SET verdict='error', error='interrupted: host process exited' WHERE verdict IS NULL")

    def scene_paths(self) -> dict[str, Path]:
        out = {}
        for d in (self.scenes_dir, D.home() / "cuts"):
            for p in sorted(d.glob("*.scene.yaml")):
                out[p.name.removesuffix(".scene.yaml")] = p
        return out | self.extra

    def register_path(self, path: Path) -> str:
        """Make a scene file (e.g. a Cut) addressable by id; returns the id."""
        path = path.resolve()
        sid = path.name.removesuffix(".scene.yaml").removesuffix(".yaml")
        self.extra[sid] = path
        return sid

    def scene(self, scene_id: str) -> Compiled:
        p = self.scene_paths().get(scene_id)
        if p is None:
            raise KeyError(scene_id)
        text = p.read_text(encoding="utf-8")
        cached = self._compiled.get(scene_id)
        if cached and cached[0] == text:
            return cached[1]
        c = compile_scene(text, p.parent)
        self._compiled[scene_id] = (text, c)
        if not self.db.one("SELECT id FROM scenes WHERE id=?", (scene_id,)):
            self.db.insert("scenes", {"id": scene_id, "name": c.scene.name, "path": str(p), "yaml_sha": c.yaml_sha, "created_at": D.now()})
        else:
            self.db.update("scenes", scene_id, yaml_sha=c.yaml_sha, name=c.scene.name)
        return c

    def scene_summary(self, scene_id: str) -> dict:
        p = self.scene_paths()[scene_id]
        try:
            c = self.scene(scene_id)
            kind = "cut" if p.parent == D.home() / "cuts" else "scene"
            out = {"id": scene_id, "kind": kind, "path": (p.relative_to(REPO) if p.is_relative_to(REPO) else p).as_posix(), **c.summary()}
            if kind == "cut":
                out["name"] = scene_id  # Cuts share the parent scene name; the id tells them apart
            return out
        except SceneError as e:
            return {"id": scene_id, "path": str(p), "name": scene_id, "errors": e.errors}

    def save_scene(self, scene_id: str, text: str) -> Compiled:
        p = self.scene_paths().get(scene_id)
        if p is None:
            raise KeyError(scene_id)
        c = compile_scene(text, p.parent)  # raises SceneError before anything is written
        if c.scene.name != scene_id:
            raise SceneError([{"path": "name", "msg": f"name must stay {scene_id!r} (the file is {p.name})"}])
        p.write_text(text, encoding="utf-8")
        return self.scene(scene_id)

    # ---------- targets ----------
    def target(self, target_id: str) -> dict:
        t = self.db.one("SELECT * FROM targets WHERE id=? OR name=?", (target_id, target_id))
        if not t:
            raise KeyError(target_id)
        return t

    @staticmethod
    def target_api(t: dict) -> dict:
        return {k: t[k] for k in ("id", "name", "host", "port", "kind", "status", "qnx", "arch", "cpus", "rtt_ms", "last_seen")} | {
            "devices": D.uj(t["devices_json"], []), "suts": D.uj(t["suts_json"], [])}

    def add_target(self, name: str, host: str, port: int, token: str) -> dict:
        if self.db.one("SELECT id FROM targets WHERE name=?", (name,)):
            raise ValueError(f"a target named {name!r} already exists")
        tid = D.new_id("tg")
        self.db.insert("targets", {"id": tid, "name": name, "host": host, "port": port, "token": token, "status": "unknown"})
        return self.target(tid)

    def upsert_target(self, name: str, host: str, port: int, token: str) -> dict:
        t = self.db.one("SELECT id FROM targets WHERE name=?", (name,))
        if t:
            self.db.update("targets", t["id"], host=host, port=port, token=token)
            return self.target(t["id"])
        return self.add_target(name, host, port, token)

    async def ping(self, target_id: str) -> dict:
        from .bridge import ping
        t = self.target(target_id)
        try:
            hello, rtt = await ping(t["host"], t["port"], t["token"])
        except TargetError:
            self.db.update("targets", t["id"], status="offline")
            raise
        self.db.update("targets", t["id"], status="online", rtt_ms=rtt, last_seen=D.now(), kind="sim" if hello.get("sim") else "qnx",
                       qnx=hello.get("qnx"), arch=hello.get("arch"), cpus=hello.get("cpus"),
                       devices_json=D.j(hello.get("devices", [])), suts_json=D.j(hello.get("suts", [])))
        return {"ok": True, "rtt_ms": rtt, "hello": hello}

    def claim(self, target_id: str, owner: str):
        if target_id in self.busy:
            raise Busy(f"target is busy ({self.busy[target_id]})")
        self.busy[target_id] = owner

    def release(self, target_id: str, owner: str):
        if self.busy.get(target_id) == owner:
            del self.busy[target_id]

    # ---------- takes ----------
    def take_api(self, row: dict) -> dict:
        stats = D.uj(row["stats_json"], {})
        return {
            "id": row["id"], "campaign_id": row["campaign_id"], "scene_id": row["scene_id"], "scene_name": row["scene_id"],
            "target_id": row["target_id"], "purpose": row["purpose"], "index": row["idx"],
            "stunts": D.uj(row["stunts_json"], []), "seed": row["seed"], "sut": row["sut"], "hypothesis": row["hypothesis"],
            "verdict": row["verdict"], "props": D.uj(row["props_json"], []), "stats": stats,
            "started_at": row["started_at"], "duration_ms": row["duration_ms"], "error": row["error"],
        }

    def get_take(self, take_id: str) -> dict:
        row = self.db.one("SELECT * FROM takes WHERE id=?", (take_id,))
        if not row:
            raise KeyError(take_id)
        return self.take_api(row)

    def new_take(self, scene_id: str, target_id: str, stunts: list[StuntSpec], seed: int, purpose: str,
                 campaign_id: str | None = None, index: int | None = None, hypothesis: str | None = None,
                 sut: str | None = None) -> str:
        c = self.scene(scene_id)
        c.faults(stunts)  # validate before anything is recorded
        take_id = D.new_id("t")
        self.db.insert("takes", {"id": take_id, "campaign_id": campaign_id, "scene_id": scene_id, "target_id": target_id,
                                 "idx": index, "purpose": purpose, "stunts_json": D.j([s.compact() for s in stunts]), "seed": seed,
                                 "sut": sut or c.scene.sut.path, "hypothesis": hypothesis, "started_at": D.now(),
                                 "events_path": str(D.home() / "runs" / f"{take_id}.jsonl.gz")})
        return take_id

    async def run_take(self, take_id: str) -> dict:
        """Uploads the reel, runs the take on the target, records every event, and returns the Take (API shape)."""
        row = self.db.one("SELECT * FROM takes WHERE id=?", (take_id,))
        c = self.scene(row["scene_id"])
        stunts = [StuntSpec.model_validate(s) for s in D.uj(row["stunts_json"], [])]
        t = self.target(row["target_id"])
        topic = f"take:{take_id}"
        t0 = time.perf_counter()
        done = None
        try:
            reel = c.reel_bytes(stunts)
            with gzip.open(row["events_path"], "wt", encoding="utf-8") as log_f:
                async with Bridge(t["host"], t["port"], t["token"]) as b:
                    await b.load(reel)
                    sut = {"path": row["sut"], "args": [], "prio": c.scene.sut.prio}
                    async for ev in b.go(take_id, row["seed"], sut, purpose=row["purpose"]):
                        ev = self._name_event(c, ev)
                        log_f.write(json.dumps(ev, separators=(",", ":")) + "\n")
                        self.bus.publish(topic, ev["ev"], ev)
                        if ev["ev"] == "done":
                            done = ev
                    timebase = b.hello.get("timebase") or ("virtual" if b.hello.get("sim") else "monotonic")
        except (TargetError, SceneError, OSError) as e:
            msg = getattr(e, "msg", None) or str(e)
            self.db.update("takes", take_id, verdict="error", error=msg, duration_ms=int((time.perf_counter() - t0) * 1000))
            take = self.get_take(take_id)
            self.bus.publish(topic, "take_done", {"take": take})
            self.bus.close(topic)
            self.bus.forget(topic)
            raise
        props = []
        for p in done.get("props", []):
            props.append({"name": c.prop_names[p["idx"]], "type": p["type"], "verdict": p["verdict"], "margin": p["margin"],
                          "margin_unit": "ms" if p["type"] in ("response", "max_gap") else "",
                          "first_violation_ms": p["first_violation_ms"], "latency_ms": p["latency_ms"],
                          "vacuous": p["vacuous"], "triggers": p["triggers"], "violations": p["violations"]})
        stats = {"timebase": done.get("timebase", timebase), "lateness_us": done.get("lateness_us"),
                 "stream_sha256": done.get("stream_sha256"), "sut_exit": (done.get("sut") or {}).get("exit"),
                 "records": done.get("records"), "rx_overrun": done.get("rx_overrun", 0),
                 "dropped_sig_events": done.get("dropped_sig_events", 0)}
        self.db.update("takes", take_id, verdict=done["verdict"], props_json=D.j(props), stats_json=D.j(stats),
                       stream_sha=stats["stream_sha256"], duration_ms=int((time.perf_counter() - t0) * 1000))
        take = self.get_take(take_id)
        self.bus.publish(topic, "take_done", {"take": take})
        self.bus.close(topic)
        self.bus.forget(topic)
        return take

    @staticmethod
    def _name_event(c: Compiled, ev: dict) -> dict:
        """Reel names are truncated to 16 bytes; restore the scene's full property names."""
        if ev.get("ev") == "sig":
            full = {n[:16]: n for n in c.signal_names}
            ev["v"] = {full.get(k, k): v for k, v in ev["v"].items()}
        elif ev.get("ev") == "violation" and "idx" in ev:
            ev["prop"] = c.prop_names[ev["idx"]]
        elif ev.get("ev") == "done":
            for p in ev.get("props", []):
                p["name"] = c.prop_names[p["idx"]]
        return ev

    def take_events(self, take_id: str) -> list[dict]:
        row = self.db.one("SELECT events_path FROM takes WHERE id=?", (take_id,))
        if not row or not row["events_path"] or not Path(row["events_path"]).exists():
            return []
        with gzip.open(row["events_path"], "rt", encoding="utf-8") as f:
            return [json.loads(line) for line in f if line.strip()]

    def series(self, take_id: str, signals: list[str] | None = None) -> dict:
        take = self.get_take(take_id)
        c = self.scene(take["scene_id"])
        names = signals or c.signal_names
        t_ms: list[float] = []
        cols: dict[str, list] = {n: [] for n in names}
        stunts, violations = [], []
        on: dict[int, float] = {}
        for ev in self.take_events(take_id):
            k = ev.get("ev")
            if k == "sig":
                t_ms.append(ev["t_ms"])
                for n in names:
                    cols[n].append(ev["v"].get(n, ev["v"].get(n[:16])))
            elif k == "stunt":
                if ev["state"] == "on":
                    on[ev["idx"]] = ev["t_ms"]
                elif ev["idx"] in on:
                    s = take["stunts"][ev["idx"]] if ev["idx"] < len(take["stunts"]) else {"type": "?"}
                    stunts.append({"idx": ev["idx"], "type": s.get("type"), "label": stunt_label(s) if "channel" in s else "",
                                   "start_ms": on.pop(ev["idx"]), "end_ms": ev["t_ms"]})
            elif k == "violation":
                violations.append({"prop": ev["prop"], "t_ms": ev["t_ms"]})
        return {"t_ms": t_ms, "signals": cols, "stunts": stunts, "violations": violations,
                "duration_ms": int(c.scene.duration_s * 1000)}


async def run_manual_take(app: App, scene_id: str, target_id: str, stunts: list[StuntSpec], seed: int,
                          sut: str | None = None, purpose: str = "manual") -> dict:
    t = app.target(target_id)
    take_id = app.new_take(scene_id, t["id"], stunts, seed, purpose, sut=sut)
    app.claim(t["id"], take_id)
    try:
        return await app.run_take(take_id)
    finally:
        app.release(t["id"], take_id)


def spawn(coro) -> asyncio.Task:
    task = asyncio.get_running_loop().create_task(coro)
    task.add_done_callback(lambda t: t.cancelled() or not t.exception() or log.error("background task failed", exc_info=t.exception()))
    return task
