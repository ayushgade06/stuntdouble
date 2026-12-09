"""Integration: the real C engine (sdcommon via ctypes) behind the real TCP bridge protocol."""
import asyncio
import secrets

import pytest

from stuntdouble import native
from stuntdouble.bridge import Bridge, TargetError, ping
from stuntdouble.campaign import Campaign, CampaignError
from stuntdouble.core import run_manual_take
from stuntdouble.scene import StuntSpec
from stuntdouble.simtarget import serve

pytestmark = pytest.mark.skipif(not native.available(), reason="sdcommon library not built (make -C target lib)")
STUCK = StuntSpec(type="stuck", channel="can0", can_id=0x120, start_ms=14060, duration_ms=500)


async def with_sim(app, fn):
    token = secrets.token_hex(8)
    t = await serve("127.0.0.1", 0, token)
    port = t.server.sockets[0].getsockname()[1]
    app.upsert_target("sim", "127.0.0.1", port, token)
    try:
        await app.ping("sim")
        return await fn(port, token)
    finally:
        t.server.close()


def test_bug_fails_fix_passes_deterministically(app):
    async def go(port, token):
        bug = await run_manual_take(app, "aeb-highway", "sim", [STUCK], 7, "/data/stuntdouble/bin/aebd-bug")
        bug2 = await run_manual_take(app, "aeb-highway", "sim", [STUCK], 7, "/data/stuntdouble/bin/aebd-bug")
        fix = await run_manual_take(app, "aeb-highway", "sim", [STUCK], 7, "/data/stuntdouble/bin/aebd")
        base = await run_manual_take(app, "aeb-highway", "sim", [], 7, "/data/stuntdouble/bin/aebd-bug")
        return bug, bug2, fix, base
    bug, bug2, fix, base = asyncio.run(with_sim(app, go))
    assert base["verdict"] == "pass"
    assert bug["verdict"] == "fail" and fix["verdict"] == "pass"
    r1 = next(p for p in bug["props"] if p["name"] == "R1_brake_response")
    assert r1["verdict"] == "fail" and r1["margin"] < 0 and r1["first_violation_ms"] is not None
    assert bug["stats"]["stream_sha256"] == bug2["stats"]["stream_sha256"]
    assert bug["stats"]["timebase"] == "virtual"
    s = app.series(bug["id"])
    assert s["stunts"] and s["violations"] and len(s["t_ms"]) > 100
    assert "radar_distance" in s["signals"]


def test_bad_token_and_unknown_sut(app):
    async def go(port, token):
        with pytest.raises(TargetError) as e:
            await ping("127.0.0.1", port, "wrong")
        assert e.value.code == "E_AUTH"
        async with Bridge("127.0.0.1", port, token) as b:
            await b.load(app.scene("aeb-highway").reel_bytes())
            with pytest.raises(TargetError) as e2:
                async for _ in b.go("t1", 1, {"path": "/bin/sh"}, 50):
                    pass
            assert e2.value.code == "E_SUT_NOT_ALLOWED"
        async with Bridge("127.0.0.1", port, token) as b:  # malformed request: error, not a crash
            await b.load(app.scene("aeb-highway").reel_bytes())
            with pytest.raises(TargetError) as e3:
                async for _ in b.go("t2", 1, "/bin/sh", 50):
                    pass
            assert e3.value.code == "E_FORMAT"
    asyncio.run(with_sim(app, go))


def test_unreachable_target_is_a_clear_error(app):
    app.add_target("ghost", "127.0.0.1", 1, "x")
    with pytest.raises(TargetError) as e:
        asyncio.run(app.ping("ghost"))
    assert e.value.code in ("E_UNREACHABLE", "E_TARGET_UNREACHABLE")


def test_random_campaign_finds_minimizes_and_verifies(app, monkeypatch):
    import stuntdouble.campaign as C
    monkeypatch.setattr(C, "VERIFY_N", 3)

    async def go(port, token):
        cp = Campaign(app, "aeb-highway", "sim", "random", 40, 2, sut="/data/stuntdouble/bin/aebd-bug")
        summary = await cp.run()
        return cp, summary
    cp, summary = asyncio.run(with_sim(app, go))
    assert summary["takes"] == 40
    assert summary["findings"] >= 1, summary
    f = cp.findings[0]
    assert f["repro_k"] == 3 and len(f["minimal_stunts"]) <= len(f["original_stunts"])
    assert "sd take run" in f["cut_cli"]
    from stuntdouble.campaign import render_report
    md = render_report(app, cp.id, "md")
    assert "Simulated target" in md and f["prop"] in md


def test_agent_strategy_without_key_is_refused(app):
    with pytest.raises(CampaignError) as e:
        Campaign(app, "aeb-highway", "sim" if app.db.one("SELECT 1 FROM targets WHERE name='sim'") else app.add_target("sim", "h", 1, "t")["id"],
                 "agent", 5, 1)
    assert e.value.code == "E_NO_API_KEY"
