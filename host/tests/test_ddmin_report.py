import asyncio

from stuntdouble import ddmin as DM
from stuntdouble import report as RP
from stuntdouble.scene import StuntSpec


def S(i, **kw):
    return StuntSpec(type=kw.pop("type", "drop"), channel="can0", can_id=0x100 + i, start_ms=kw.pop("start_ms", 1000),
                     duration_ms=kw.pop("duration_ms", 500), **kw)


def run(coro):
    return asyncio.run(coro)


def test_ddmin_finds_the_single_culprit():
    items = [S(i) for i in range(8)]

    async def test(ss):
        return any(s.can_id == 0x105 for s in ss)
    memo = DM.Memo(test)
    out = run(DM.ddmin(items, memo))
    assert [s.can_id for s in out] == [0x105]
    assert memo.calls <= 16


def test_ddmin_keeps_an_interacting_pair():
    items = [S(i) for i in range(6)]

    async def test(ss):
        ids = {s.can_id for s in ss}
        return {0x101, 0x104} <= ids
    out = run(DM.ddmin(items, DM.Memo(test)))
    assert sorted(s.can_id for s in out) == [0x101, 0x104]


def test_shrink_narrows_window_and_magnitude():
    # failure needs the window to cover t=1400 and delay >= 80 ms
    async def test(ss):
        s = ss[0]
        return s.start_ms <= 1400 <= s.start_ms + s.duration_ms and (s.delay_ms or 0) >= 80
    s0 = StuntSpec(type="delay", channel="can0", can_id=0x120, start_ms=1003, duration_ms=900, delay_ms=400)
    out = run(DM.shrink([s0], DM.Memo(test)))[0]
    assert run(test([out]))
    assert out.duration_ms < 200 and out.start_ms > 1200
    assert 80 <= out.delay_ms < 120


def test_shrink_never_returns_a_passing_scenario():
    async def test(ss):
        return ss[0].duration_ms >= 333  # odd threshold
    s0 = S(0, start_ms=0, duration_ms=1000)
    out = run(DM.shrink([s0], DM.Memo(test)))
    assert run(test(out))


def test_grounding_validator():
    ev = {"margin": -70.0, "latency_ms": 220, "first_violation_ms": 14510, "stunt": "STUCK can0 0x120 @ 14.38s for 120 ms"}
    assert RP.ungrounded("Brake came 220 ms after the trigger, 70 ms late, at 14.51 s.", ev) == []
    assert RP.ungrounded("The radar froze for 120 ms at 14.38s.", ev) == []
    assert RP.ungrounded("The brake was 340 ms late.", ev) == ["340"]
    text, ok = RP.grounded_or_template("It was 999 ms late.", ev, "TEMPLATE")
    assert (text, ok) == ("TEMPLATE", False)


def test_junit_marks_failed_props():
    camp = {"scene_id": "aeb", "status": "finished"}
    f = {"prop": "R1", "minimal_stunts": [{"type": "stuck", "channel": "can0", "can_id": 0x120, "start_ms": 1, "duration_ms": 2}],
         "cut_cli": "sd take run x", "repro_k": 10, "repro_n": 10}
    x = RP.junit(camp, [], [f], ["R1", "R2"])
    assert 'tests="2" failures="1"' in x and "<failure" in x and x.count("<testcase") == 2
