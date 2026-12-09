"""Host REST + SSE API (docs/API.md) and static Stunt Board UI. Binds to localhost only."""
from __future__ import annotations

import asyncio
import json
import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse, Response, StreamingResponse
from pydantic import BaseModel, Field

from . import __version__, native
from .bridge import TargetError
from .campaign import DEFAULT_MODEL, Campaign, CampaignError, campaign_api, campaign_events, finding_api, render_report
from .core import App, Busy, spawn
from .scene import SceneError, StuntSpec, compile_scene

STATIC = Path(__file__).parent / "static"


def err(status: int, code: str, msg: str, hint: str = "", **extra) -> JSONResponse:
    return JSONResponse({"error": {"code": code, "msg": msg, "hint": hint}, **extra}, status_code=status)


class TargetIn(BaseModel):
    name: str = Field(min_length=1, max_length=40, pattern=r"^[\w.-]+$")
    host: str = Field(min_length=1, max_length=255)
    port: int = Field(ge=1, le=65535)
    token: str = Field(min_length=1, max_length=256)


class YamlIn(BaseModel):
    yaml: str = Field(max_length=1_000_000)


class TakeIn(BaseModel):
    scene_id: str
    target_id: str
    stunts: list[StuntSpec] | None = None
    seed: int = Field(0, ge=0, le=2**63 - 1)
    sut: str | None = None


class CampaignIn(BaseModel):
    scene_id: str
    target_id: str
    strategy: str = Field(pattern="^(agent|random)$")
    budget: int = Field(30, ge=1, le=500)
    seed: int = Field(1, ge=0, le=2**63 - 1)
    model: str | None = Field(None, pattern=r"^claude-[\w.-]+$")
    sut: str | None = None


def sse(gen):
    async def stream():
        async for event, data in gen:
            yield f"event: {event}\ndata: {json.dumps(data, separators=(',', ':'))}\n\n"
        yield "event: end\ndata: {}\n\n"
    return StreamingResponse(stream(), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


def create_app(app_core: App | None = None, sim: dict | None = None) -> FastAPI:
    core = app_core or App()
    campaigns: dict[str, Campaign] = {}

    @asynccontextmanager
    async def lifespan(_):
        server = None
        core.mark_interrupted()
        if sim is not None:
            from .simtarget import serve
            t = await serve(sim["host"], sim["port"], sim["token"], sim.get("pace", 0.0))
            server = t.server
            core.upsert_target("sim", sim["host"], sim["port"], sim["token"])
            try:
                await core.ping("sim")
            except TargetError:
                pass
        yield
        if server:
            server.close()

    api = FastAPI(title="StuntDouble", version=__version__, lifespan=lifespan)

    @api.exception_handler(KeyError)
    async def not_found(_: Request, e: KeyError):
        return err(404, "E_NOT_FOUND", f"not found: {e.args[0] if e.args else ''}")

    @api.exception_handler(SceneError)
    async def scene_error(_: Request, e: SceneError):
        return err(422, "E_VALIDATION", "scene validation failed", errors=e.errors)

    @api.get("/api/health")
    async def health():
        return {"version": __version__, "anthropic_key": bool(os.environ.get("ANTHROPIC_API_KEY") or os.environ.get("ANTHROPIC_AUTH_TOKEN")),
                "default_model": DEFAULT_MODEL, "sim_lib": native.available()}

    # ---------------- targets
    @api.get("/api/targets")
    async def targets():
        return [core.target_api(t) for t in core.db.all("SELECT * FROM targets ORDER BY name")]

    @api.post("/api/targets", status_code=201)
    async def add_target(body: TargetIn):
        try:
            return core.target_api(core.add_target(body.name, body.host, body.port, body.token))
        except ValueError as e:
            return err(409, "E_EXISTS", str(e))

    @api.post("/api/targets/{tid}/ping")
    async def ping(tid: str):
        try:
            return await core.ping(tid)
        except TargetError as e:
            t = core.target(tid)
            return err(502, e.code, e.msg, e.hint or f"Run `sd target ping {t['name']}`. For QEMU add hostfwd=tcp::{t['port']}-:7357.")

    @api.delete("/api/targets/{tid}", status_code=204)
    async def delete_target(tid: str):
        t = core.target(tid)
        if core.db.one("SELECT 1 FROM takes WHERE target_id=? LIMIT 1", (t["id"],)):
            return err(409, "E_IN_USE", "this target has recorded takes; it is kept for the history")
        core.db.x("DELETE FROM targets WHERE id=?", (t["id"],))
        return Response(status_code=204)

    # ---------------- scenes
    @api.get("/api/scenes")
    async def scenes():
        return [core.scene_summary(sid) for sid in core.scene_paths()]

    @api.get("/api/scenes/{sid}")
    async def scene(sid: str):
        p = core.scene_paths()[sid]
        return core.scene_summary(sid) | {"yaml": p.read_text(encoding="utf-8")}

    @api.put("/api/scenes/{sid}")
    async def save_scene(sid: str, body: YamlIn):
        core.save_scene(sid, body.yaml)
        return core.scene_summary(sid)

    @api.post("/api/scenes/validate")
    async def validate(body: YamlIn):
        try:
            c = await asyncio.to_thread(compile_scene, body.yaml, core.scenes_dir)
            return {"ok": True, "errors": [], "summary": c.summary()}
        except SceneError as e:
            return {"ok": False, "errors": e.errors, "summary": None}

    # ---------------- takes
    @api.get("/api/takes")
    async def takes(campaign_id: str | None = None, scene_id: str | None = None, limit: int = 50):
        q, a = "SELECT * FROM takes WHERE 1=1", []
        if campaign_id:
            q, a = q + " AND campaign_id=?", a + [campaign_id]
        if scene_id:
            q, a = q + " AND scene_id=?", a + [scene_id]
        rows = core.db.all(q + " ORDER BY started_at DESC LIMIT ?", (*a, max(1, min(limit, 500))))
        return [core.take_api(r) for r in rows]

    @api.post("/api/takes", status_code=202)
    async def start_take(body: TakeIn):
        c = core.scene(body.scene_id)
        t = core.target(body.target_id)
        stunts = c.scene.stunts if body.stunts is None else body.stunts
        tid = core.new_take(body.scene_id, t["id"], stunts, body.seed, "baseline" if not stunts else "manual", sut=body.sut)
        try:
            core.claim(t["id"], tid)
        except Busy as e:
            core.db.update("takes", tid, verdict="error", error=str(e))
            return err(409, "E_BUSY", str(e), "Wait for the running campaign to finish or stop it.")

        async def go():
            try:
                await core.run_take(tid)
            except (TargetError, SceneError, OSError):
                pass  # recorded on the take
            finally:
                core.release(t["id"], tid)
        spawn(go())
        return {"take_id": tid}

    @api.get("/api/takes/{tid}")
    async def take(tid: str):
        return core.get_take(tid)

    @api.get("/api/takes/{tid}/series")
    async def series(tid: str, signals: str | None = None):
        return core.series(tid, [s for s in signals.split(",") if s] if signals else None)

    @api.get("/api/takes/{tid}/events")
    async def take_events(tid: str):
        tk = core.get_take(tid)
        topic = f"take:{tid}"
        if tk["verdict"] is not None and not core.bus.known(topic):
            async def replay():
                for ev in core.take_events(tid):
                    yield ev["ev"], ev
                yield "take_done", {"take": core.get_take(tid)}
            return sse(replay())
        return sse(core.bus.subscribe(topic))

    # ---------------- campaigns
    @api.get("/api/campaigns")
    async def list_campaigns():
        return [campaign_api(core, r) for r in core.db.all("SELECT * FROM campaigns ORDER BY started_at DESC LIMIT 100")]

    @api.post("/api/campaigns", status_code=202)
    async def start_campaign(body: CampaignIn):
        core.scene(body.scene_id)
        core.target(body.target_id)
        if body.target_id in core.busy or core.target(body.target_id)["id"] in core.busy:
            return err(409, "E_BUSY", "target is busy", "Wait for the running take or campaign, or stop it.")
        try:
            await core.ping(body.target_id)
        except TargetError as e:
            return err(502, e.code, e.msg, e.hint)
        try:
            cp = Campaign(core, body.scene_id, body.target_id, body.strategy, body.budget, body.seed, body.model, body.sut)
        except CampaignError as e:
            return err(400, e.code, e.msg, e.hint)
        campaigns[cp.id] = cp
        spawn(cp.run())
        return {"campaign_id": cp.id}

    @api.get("/api/campaigns/{cid}")
    async def campaign(cid: str):
        row = core.db.one("SELECT * FROM campaigns WHERE id=?", (cid,))
        if not row:
            raise KeyError(cid)
        return campaign_api(core, row, full=True)

    @api.get("/api/campaigns/{cid}/events")
    async def campaign_stream(cid: str):
        if not core.db.one("SELECT id FROM campaigns WHERE id=?", (cid,)):
            raise KeyError(cid)
        topic = f"campaign:{cid}"
        if core.bus.known(topic):
            return sse(core.bus.subscribe(topic))

        async def replay():
            for ev in campaign_events(cid):
                yield ev
        return sse(replay())

    @api.post("/api/campaigns/{cid}/stop", status_code=202)
    async def stop(cid: str):
        cp = campaigns.get(cid)
        if not cp:
            row = core.db.one("SELECT status FROM campaigns WHERE id=?", (cid,))
            if not row:
                raise KeyError(cid)
            return {"status": row["status"]}
        cp.stopped = True
        return {"status": "stopping"}

    @api.get("/api/campaigns/{cid}/report")
    async def report(cid: str, format: str = "md"):
        if format not in ("md", "json", "junit"):
            return err(400, "E_FORMAT", "format must be md, json or junit")
        body = render_report(core, cid, format)
        media = {"md": "text/markdown", "json": "application/json", "junit": "application/xml"}[format]
        ext = {"md": "md", "json": "json", "junit": "xml"}[format]
        return Response(body, media_type=media + "; charset=utf-8",
                        headers={"Content-Disposition": f'inline; filename="stuntdouble-{cid}.{ext}"'})

    @api.get("/api/findings/{fid}/scene.yaml")
    async def finding_yaml(fid: str):
        row = core.db.one("SELECT * FROM findings WHERE id=?", (fid,))
        if not row:
            raise KeyError(fid)
        return PlainTextResponse(finding_api(row)["cut_yaml"], media_type="application/yaml")

    # ---------------- UI
    @api.get("/{path:path}", include_in_schema=False)
    async def ui(path: str):
        if path.startswith("api/"):
            return err(404, "E_NOT_FOUND", "no such endpoint")
        f = (STATIC / path).resolve()
        if path and f.is_file() and f.is_relative_to(STATIC.resolve()):
            return FileResponse(f)
        index = STATIC / "index.html"
        if index.exists():
            return FileResponse(index)
        return PlainTextResponse("UI not built. Run `npm --prefix ui run build`.", status_code=404)

    api.state.core = core
    return api
