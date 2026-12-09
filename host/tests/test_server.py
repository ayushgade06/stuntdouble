import time

import pytest
from fastapi.testclient import TestClient

from stuntdouble import native
from stuntdouble.server import create_app

pytestmark = pytest.mark.skipif(not native.available(), reason="sdcommon library not built")


@pytest.fixture
def client(app):
    import socket
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    with TestClient(create_app(app, sim={"host": "127.0.0.1", "port": port, "token": "tok"})) as c:
        yield c


def wait_take(client, tid):
    for _ in range(200):
        t = client.get(f"/api/takes/{tid}").json()
        if t["verdict"]:
            return t
        time.sleep(0.05)
    raise AssertionError("take did not finish")


def test_health_and_targets(client):
    h = client.get("/api/health").json()
    assert h["sim_lib"] is True and h["anthropic_key"] is False
    ts = client.get("/api/targets").json()
    assert ts[0]["name"] == "sim" and ts[0]["kind"] == "sim" and ts[0]["status"] == "online"
    assert "token" not in ts[0]


def test_scenes_validate(client):
    names = [s["id"] for s in client.get("/api/scenes").json()]
    assert {"aeb-highway", "tilt-guard"} <= set(names)
    r = client.post("/api/scenes/validate", json={"yaml": "name: x\n"}).json()
    assert r["ok"] is False and r["errors"]


def test_take_lifecycle_and_events(client):
    sim = client.get("/api/targets").json()[0]["id"]
    r = client.post("/api/takes", json={"scene_id": "aeb-highway", "target_id": sim, "sut": "/data/stuntdouble/bin/aebd-bug",
                                        "stunts": [{"type": "stuck", "channel": "can0", "can_id": 288,
                                                    "start_ms": 14060, "duration_ms": 500}]})
    assert r.status_code == 202
    t = wait_take(client, r.json()["take_id"])
    assert t["verdict"] == "fail"
    s = client.get(f"/api/takes/{t['id']}/series", params={"signals": "brake,true_ttc"}).json()
    assert set(s["signals"]) == {"brake", "true_ttc"} and s["violations"]
    with client.stream("GET", f"/api/takes/{t['id']}/events") as ev:
        body = ev.read().decode()
    assert "event: take_done" in body and "event: end" in body


def test_errors(client):
    assert client.get("/api/takes/nope").json()["error"]["code"] == "E_NOT_FOUND"
    sim = client.get("/api/targets").json()[0]["id"]
    r = client.post("/api/campaigns", json={"scene_id": "aeb-highway", "target_id": sim, "strategy": "agent"})
    assert r.status_code == 400 and r.json()["error"]["code"] == "E_NO_API_KEY"
    r = client.post("/api/targets", json={"name": "bad name!", "host": "x", "port": 1, "token": "t"})
    assert r.status_code == 422
    r = client.get("/api/campaigns/nope/report")
    assert r.status_code == 404


def test_static_ui_served(client):
    r = client.get("/")
    assert r.status_code in (200, 404)
    if r.status_code == 200:
        assert "<html" in r.text.lower()
