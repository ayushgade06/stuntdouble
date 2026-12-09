"""Snapshot a real StuntDouble home (SD_HOME) into static JSON for the read-only web replay.

    SD_HOME=/path/to/home uv run --project host python scripts/export-replay.py [out_dir]

Every file is the host API's own response, captured through the real FastAPI app. Nothing is
synthesised. Output defaults to ui/replay-public/replay (gitignored).
"""
import json
import re
import os
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO / "host"))
from fastapi.testclient import TestClient  # noqa: E402

from stuntdouble.core import App  # noqa: E402
from stuntdouble.server import create_app  # noqa: E402

out = Path(sys.argv[1] if len(sys.argv) > 1 else REPO / "ui/replay-public/replay")
c = TestClient(create_app(App()))  # no `with`: lifespan (simulator start) is not run
scrub = [str(Path.home()), str(Path.home()).replace("\\", "/"), os.environ.get("SD_HOME", "\0")]


def get(path: str):
    r = c.get(path)
    r.raise_for_status()
    return r


def put(rel: str, body: str):
    for s in scrub:
        body = body.replace(s, "~").replace(json.dumps(s)[1:-1], "~")
    # 8.3 short names etc.: any drive path that leads into SD_HOME becomes $SD_HOME
    body = re.sub(r"[A-Za-z]:[/\\\\]+[^\"']*?" + re.escape(Path(os.environ["SD_HOME"]).name), "$SD_HOME", body)
    p = out / rel
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(body, encoding="utf-8")


def js(rel: str, path: str):
    data = get(path).json()
    put(rel, json.dumps(data))
    return data


js("health.json", "/api/health")
js("targets.json", "/api/targets")
for s in js("scenes.json", "/api/scenes"):
    scene = js(f"scenes/{s['id']}.json", f"/api/scenes/{s['id']}")
takes = js("takes.json", "/api/takes?limit=1000")
for camp in js("campaigns.json", "/api/campaigns"):
    cid = camp["id"]
    js(f"campaigns/{cid}.json", f"/api/campaigns/{cid}")
    for fmt, ext in (("md", "md"), ("json", "json"), ("junit", "xml")):
        put(f"campaigns/{cid}/report.{ext}", get(f"/api/campaigns/{cid}/report?format={fmt}").text)
    ev = Path(os.environ["SD_HOME"]) / "runs" / f"{cid}.events.jsonl"
    put(f"campaigns/{cid}/events.json", json.dumps([json.loads(line) for line in ev.read_text().splitlines() if line]))
scenes = {}
for t in takes:
    js(f"takes/{t['id']}.json", f"/api/takes/{t['id']}")
    sid = t["scene_id"]
    if sid not in scenes:
        scenes[sid] = get(f"/api/scenes/{sid}").json().get("signals") or []
    q = f"?signals={','.join(scenes[sid])}" if scenes[sid] else ""
    js(f"takes/{t['id']}/series.json", f"/api/takes/{t['id']}/series{q}")
print(f"replay: {len(takes)} takes -> {out}")
