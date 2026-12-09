"""Stunt Coordinator: an LLM agent (Anthropic Messages API, tool use) that proposes experiments.

Boundaries (plan §17.6): it proposes stunts and writes narrative. It never decides verdicts (the oracle does), never
sees the API key, and runs inside the take budget, a 40-turn cap and a token cap. Minimization and verification are
engine-owned (ddmin.py). Every hypothesis is stored on its take.
"""
from __future__ import annotations

import json
import logging
from pathlib import Path

import anthropic
from pydantic import ValidationError

from .scene import IMU_AXES, STUNT_TYPES, StuntSpec, search_targets, stunt_label

log = logging.getLogger("stuntdouble.agent")
PROMPT = (Path(__file__).parent / "agent_prompt.md").read_text(encoding="utf-8")
MAX_TURNS = 40
MAX_TOKENS_TOTAL = 600_000
NUDGES = 2

STUNT_SCHEMA = {
    "type": "object",
    "properties": {
        "type": {"type": "string", "enum": STUNT_TYPES},
        "channel": {"type": "string", "description": "channel name from the scene, e.g. can0 or imu0"},
        "can_id": {"type": "integer", "description": "CAN id to hit (CAN channels). Omit to hit every id on the channel."},
        "start_ms": {"type": "number", "minimum": 0},
        "duration_ms": {"type": "number", "exclusiveMinimum": 0},
        "p": {"type": "number", "description": "drop/bitflip probability per record (0,1], default 1"},
        "sigma": {"type": "number", "description": "noise standard deviation in signal units"},
        "offset": {"type": "number", "description": "bias offset in signal units"},
        "drift": {"type": "number", "description": "bias drift in signal units per second"},
        "delay_ms": {"type": "number"},
        "jitter_ms": {"type": "number"},
        "k": {"type": "integer", "description": "bits flipped per frame"},
        "rate_hz": {"type": "number", "description": "flood frame rate"},
        "pattern": {"type": "integer", "description": "flood payload byte 0-255"},
        "skew_ms": {"type": "number", "description": "IMU timestamp skew"},
        "axes": {"type": "array", "items": {"type": "string", "enum": IMU_AXES}},
        "signal": {"type": "string", "description": "can_rx signal name targeted by noise/bias on a CAN channel"},
    },
    "required": ["type", "channel", "start_ms", "duration_ms"],
    "additionalProperties": False,
}

TOOLS = [
    {"name": "run_take", "description": "Run one take on the target with up to 3 stunts. Costs one take from the budget. "
     "Returns the verdict and per-property margins. If it fails in a new way, the engine minimizes and verifies the "
     "failure and the result includes the finding.",
     "input_schema": {"type": "object", "properties": {
         "hypothesis": {"type": "string", "description": "the weakness this take tests and the expected outcome"},
         "stunts": {"type": "array", "items": STUNT_SCHEMA, "minItems": 1, "maxItems": 3}},
         "required": ["hypothesis", "stunts"], "additionalProperties": False}},
    {"name": "get_window", "description": "Signal values of an earlier take between t0_ms and t1_ms (<= 200 points per signal). "
     "Free: does not use the budget. Truth signals show what really happened; sensed signals show what the SUT saw.",
     "input_schema": {"type": "object", "properties": {
         "take_id": {"type": "string"}, "t0_ms": {"type": "number"}, "t1_ms": {"type": "number"},
         "signals": {"type": "array", "items": {"type": "string"}}},
         "required": ["take_id", "t0_ms", "t1_ms"], "additionalProperties": False}},
    {"name": "list_stunt_types", "description": "The stunt catalog with parameters and this scene's search space.",
     "input_schema": {"type": "object", "properties": {}, "additionalProperties": False}},
    {"name": "finish", "description": "End the campaign with a short summary of what was tested and found.",
     "input_schema": {"type": "object", "properties": {"summary": {"type": "string"}}, "required": ["summary"],
                      "additionalProperties": False}},
]

CATALOG = {
    "drop": "records in the window are dropped with probability p (default 1)",
    "stuck": "records in the window repeat the last payload seen before the window (a frozen sensor)",
    "noise": "Gaussian noise sigma on IMU axes, or on one CAN signal (re-encoded, saturating)",
    "bias": "constant offset plus drift per second on IMU axes or one CAN signal",
    "delay": "records are delivered delay_ms (+ uniform jitter_ms) late",
    "bitflip": "k random bits flipped in each record's payload (probability p)",
    "flood": "extra CAN frames with id can_id at rate_hz, every byte = pattern",
    "skew": "IMU sample timestamps shifted by skew_ms",
}


def _compact(take: dict) -> dict:
    return {"take_id": take["id"], "index": take["index"], "verdict": take["verdict"],
            "props": [{"name": p["name"], "verdict": p["verdict"], "margin": p["margin"], "unit": p["margin_unit"],
                       "first_violation_ms": p["first_violation_ms"], "latency_ms": p["latency_ms"],
                       "vacuous": p["vacuous"]} for p in take["props"]],
            "sut_exit": take["stats"].get("sut_exit"),
            "lateness_p99_us": (take["stats"].get("lateness_us") or {}).get("p99"),
            "timebase": take["stats"].get("timebase")}


class Coordinator:
    def __init__(self, campaign, model: str):
        self.cp = campaign
        self.model = model
        self.client = anthropic.AsyncAnthropic(max_retries=3)
        self.tokens = 0
        self.done = False

    async def _call(self, messages: list, system: str, tools=None, max_tokens: int = 16000):
        kw = dict(model=self.model, max_tokens=max_tokens, system=system, messages=messages,
                  output_config={"effort": "medium"})
        if tools:
            kw["tools"] = tools
        try:
            resp = await self.client.messages.create(**kw)
        except anthropic.APIStatusError as e:
            from .campaign import CampaignError
            raise CampaignError("E_LLM", f"Anthropic API error {e.status_code}: {getattr(e, 'message', e)}") from None
        except anthropic.APIConnectionError:
            from .campaign import CampaignError
            raise CampaignError("E_LLM", "cannot reach the Anthropic API (network)") from None
        self.tokens += (resp.usage.input_tokens or 0) + (resp.usage.output_tokens or 0)
        return resp

    def _brief(self) -> str:
        c = self.cp.c
        spec = ""
        if c.scene.sut.spec:
            p = self.cp.app.scenes_dir / c.scene.sut.spec
            if p.exists():
                spec = p.read_text(encoding="utf-8")
        brief = {"scene": c.summary(), "sut": self.cp.sut, "search_take_budget": self.cp.budget,
                 "searchable_streams": search_targets(c)}
        return (f"Scene, requirements and search space:\n```json\n{json.dumps(brief, indent=1)}\n```\n\n"
                f"SUT specification:\n\n{spec or '(none provided)'}\n\n"
                f"A baseline take (no stunts) already ran: take_id {self.baseline_id}. Begin.")

    async def run(self):
        takes = [t for t in self.cp.app.db.all("SELECT id FROM takes WHERE campaign_id=? AND purpose='baseline'", (self.cp.id,))]
        self.baseline_id = takes[-1]["id"] if takes else None
        messages: list = [{"role": "user", "content": self._brief()}]
        nudges = 0
        for _turn in range(MAX_TURNS):
            if self.cp.stopped or self.done:
                return
            if self.tokens > MAX_TOKENS_TOTAL:
                self.cp.emit("agent_note", {"text": "Token cap reached; ending the search."})
                return
            resp = await self._call(messages, PROMPT, TOOLS)
            messages.append({"role": "assistant", "content": resp.content})
            for b in resp.content:
                if b.type == "text" and b.text.strip():
                    self.cp.emit("agent_note", {"text": b.text.strip()})
            if resp.stop_reason == "refusal":
                self.cp.emit("agent_note", {"text": "The model declined to continue; ending the search."})
                return
            uses = [b for b in resp.content if b.type == "tool_use"]
            if not uses:
                if self.cp.used >= self.cp.budget or nudges >= NUDGES:
                    return
                nudges += 1
                messages.append({"role": "user", "content": f"{self.cp.budget - self.cp.used} search takes remain. "
                                 "Continue testing new hypotheses, or call finish."})
                continue
            results = []
            for b in uses:
                content, is_error = await self._tool(b.name, b.input)
                results.append({"type": "tool_result", "tool_use_id": b.id, "content": content, "is_error": is_error})
            messages.append({"role": "user", "content": results})
        self.cp.emit("agent_note", {"text": "Turn cap reached; ending the search."})

    async def _tool(self, name: str, args: dict) -> tuple[str, bool]:
        from .campaign import CampaignError
        try:
            if name == "list_stunt_types":
                return json.dumps({"types": CATALOG, "search_space": self.cp.c.scene.search_space.model_dump(),
                                   "channels": self.cp.c.scene.channels, "streams": search_targets(self.cp.c)}), False
            if name == "get_window":
                take = self.cp.app.get_take(args["take_id"])
                if take["campaign_id"] != self.cp.id:
                    return "take not in this campaign", True
                s = self.cp.app.series(args["take_id"], args.get("signals") or None)
                t0, t1 = float(args["t0_ms"]), float(args["t1_ms"])
                idx = [i for i, t in enumerate(s["t_ms"]) if t0 <= t <= t1]
                step = max(1, len(idx) // 200)
                idx = idx[::step]
                return json.dumps({"t_ms": [s["t_ms"][i] for i in idx],
                                   "signals": {k: [v[i] for i in idx] for k, v in s["signals"].items()},
                                   "stunts": s["stunts"], "violations": s["violations"]}), False
            if name == "finish":
                self.done = True
                self.cp.emit("agent_note", {"text": args.get("summary", "")})
                return "ok", False
            if name == "run_take":
                if self.cp.used >= self.cp.budget:
                    self.done = True
                    return "The search budget is spent. Call finish.", True
                try:
                    stunts = [StuntSpec.model_validate(s) for s in args.get("stunts", [])][:3]
                    self.cp.c.faults(stunts)
                except (ValidationError, Exception) as e:  # SceneError included
                    return f"invalid stunts: {e}", True
                if not stunts:
                    return "give at least one stunt", True
                r = await self.cp.search_take(stunts, args.get("hypothesis"))
                out = _compact(r["take"]) | {"stunts": [stunt_label(s) for s in stunts],
                                              "budget_left": self.cp.budget - self.cp.used}
                if r["finding"]:
                    f = r["finding"]
                    out["finding"] = {"prop": f["prop"], "minimal": [stunt_label(s) for s in f["minimal_stunts"]],
                                      "repro": f"{f['repro_k']}/{f['repro_n']}"}
                if r["duplicate_of"]:
                    out["note"] = "This failure matches an existing finding; look for a different kind of failure."
                return json.dumps(out), False
            return f"unknown tool {name}", True
        except CampaignError:
            raise
        except KeyError as e:
            return f"not found: {e}", True

    async def mechanism(self, evidence: dict) -> str | None:
        """One grounded paragraph explaining *why* the minimal scenario breaks the requirement."""
        prompt = ("Explain in at most 110 words, as a test engineer, the most likely mechanism by which this minimal "
                  "fault scenario violates the property, based only on the evidence. Use only numbers that appear in "
                  "the evidence. Do not speculate about code you have not seen beyond what the evidence implies. "
                  "Plain prose, no headings.\n\n```json\n" + json.dumps(evidence)[:60000] + "\n```")
        try:
            resp = await self._call([{"role": "user", "content": prompt}], "You write precise, grounded test reports.",
                                    max_tokens=4000)
        except Exception:
            log.warning("mechanism call failed", exc_info=True)
            return None
        return "".join(b.text for b in resp.content if b.type == "text").strip() or None
