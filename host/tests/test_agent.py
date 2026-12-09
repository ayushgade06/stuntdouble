"""The coordinator loop against a scripted fake Anthropic client (FakeTarget-style; unit tests only).
Takes run on the real simulator; only the LLM is scripted."""
import asyncio
import secrets
from types import SimpleNamespace as NS

import pytest

from stuntdouble import native
from stuntdouble.simtarget import serve

pytestmark = pytest.mark.skipif(not native.available(), reason="sdcommon library not built")


def tool_use(i, name, inp):
    return NS(type="tool_use", id=f"tu_{i}", name=name, input=inp)


class FakeMessages:
    def __init__(self, script):
        self.script, self.calls = list(script), []

    async def create(self, **kw):
        if "tools" not in kw:  # mechanism paragraph: contains an ungrounded number -> must be replaced by template
            return NS(content=[NS(type="text", text="The radar froze for 9999 ms.")], stop_reason="end_turn",
                      usage=NS(input_tokens=10, output_tokens=10))
        self.calls.append(kw)
        content = self.script.pop(0) if self.script else [NS(type="text", text="done")]
        stop = "tool_use" if any(b.type == "tool_use" for b in content) else "end_turn"
        return NS(content=content, stop_reason=stop, usage=NS(input_tokens=100, output_tokens=20))


def test_agent_loop_runs_takes_records_hypotheses_and_finishes(app, monkeypatch):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test-not-used")
    import stuntdouble.campaign as C
    monkeypatch.setattr(C, "VERIFY_N", 2)
    from stuntdouble import agent as A
    script = [
        [NS(type="text", text="Look at the baseline first."), tool_use(1, "list_stunt_types", {})],
        [tool_use(2, "run_take", {"hypothesis": "A frozen radar near the TTC crossing hides the closing gap.",
                                  "stunts": [{"type": "stuck", "channel": "can0", "can_id": 0x120,
                                              "start_ms": 14060, "duration_ms": 500}]})],
        [tool_use(3, "run_take", {"hypothesis": "bad", "stunts": [{"type": "teleport", "channel": "can0",
                                                                    "start_ms": 1, "duration_ms": 1}]})],
        [tool_use(4, "finish", {"summary": "Found a stale-radar failure."})],
    ]
    fake = FakeMessages(script)
    monkeypatch.setattr(A.anthropic, "AsyncAnthropic", lambda **kw: NS(messages=fake))

    async def go():
        token = secrets.token_hex(8)
        t = await serve("127.0.0.1", 0, token)
        app.upsert_target("sim", "127.0.0.1", t.server.sockets[0].getsockname()[1], token)
        await app.ping("sim")
        cp = C.Campaign(app, "aeb-highway", "sim", "agent", 5, 1, sut="/data/stuntdouble/bin/aebd-bug")
        s = await cp.run()
        t.server.close()
        return cp, s
    cp, s = asyncio.run(go())
    assert s["takes"] == 1 and s["findings"] == 1
    takes = app.db.all("SELECT * FROM takes WHERE campaign_id=? AND purpose='search'", (cp.id,))
    assert takes[0]["hypothesis"].startswith("A frozen radar")
    # the invalid stunt came back to the model as an error tool_result, not a crash
    tr = [b for m in fake.calls[3]["messages"] if m["role"] == "user" and isinstance(m["content"], list)
          for b in m["content"] if isinstance(b, dict) and b.get("type") == "tool_result"]
    assert any(b["is_error"] and "invalid stunts" in b["content"] for b in tr)
    assert all(c["model"] == C.DEFAULT_MODEL for c in fake.calls)
    assert all("tool_choice" not in c for c in fake.calls)
    # verdicts come from the oracle: the finding exists because the take failed, regardless of model text
    assert cp.findings[0]["prop"] == "R1_brake_response"
    assert "9999" not in cp.findings[0]["mechanism"]  # grounding validator rejected the invented number
