"""Campaign engine: budgeted search (random or AI agent) → first failure → ddmin + shrink → N× verify → The Cut."""
from __future__ import annotations

import hashlib
import json
import logging
import os
import random

from . import db as D
from . import ddmin as DM
from . import report as RP
from .bridge import TargetError
from .core import App
from .scene import Compiled, StuntSpec, cut_yaml, search_targets, stunt_cli, stunt_label

log = logging.getLogger("stuntdouble.campaign")
DEFAULT_MODEL = os.environ.get("SD_MODEL", "claude-sonnet-5-5")
VERIFY_N = 10


class CampaignError(Exception):
    def __init__(self, code: str, msg: str, hint: str = ""):
        super().__init__(msg)
        self.code, self.msg, self.hint = code, msg, hint


def take_seed(campaign_seed: int, index: int) -> int:
    return int.from_bytes(hashlib.sha256(f"{campaign_seed}:{index}".encode()).digest()[:8], "little") >> 1


def worst_margin(take: dict, prop: str | None = None) -> float | None:
    ms = [p["margin"] for p in take["props"] if p.get("margin_unit") == "ms" and p.get("margin") is not None
          and (prop is None or p["name"] == prop)]
    return min(ms) if ms else None


def failing_prop(take: dict) -> str | None:
    fails = [p for p in take["props"] if p["verdict"] == "fail"]
    if not fails:
        return None
    return min(fails, key=lambda p: p["first_violation_ms"] if p["first_violation_ms"] is not None else 1e18)["name"]


# ---------------------------------------------------------------- random strategy
MAG = {"drop": {"p": (0.3, 1.0)}, "noise": {"sigma": (0.5, 20.0)}, "bias": {"offset": (-30.0, 30.0)},
       "delay": {"delay_ms": (10.0, 500.0)}, "bitflip": {"k": (1, 4)}, "flood": {"rate_hz": (100.0, 2000.0)},
       "skew": {"skew_ms": (-100.0, 100.0)}}


def random_stunts(c: Compiled, rng: random.Random) -> list[StuntSpec]:
    ss = c.scene.search_space
    targets = search_targets(c)
    out = []
    for _ in range(rng.randint(1, ss.max_stunts)):
        for _attempt in range(20):
            typ = rng.choice(ss.types)
            t = dict(rng.choice(targets))
            kind = c.scene.channels[t["channel"]]
            if (typ == "skew" and kind != "imu") or (typ == "flood" and kind != "can"):
                continue
            d = {"type": typ, "channel": t["channel"], "start_ms": round(rng.uniform(*ss.window_ms)),
                 "duration_ms": round(rng.uniform(*ss.duration_ms))}
            if kind == "can":
                d["can_id"] = t.get("can_id")
            if typ in ("noise", "bias") and kind == "can":
                sigs = [n for n, s in c.scene.signals.items() if s.can_rx == t.get("can_id")]
                if not sigs:
                    continue
                d["signal"] = rng.choice(sigs)
            for k, (lo, hi) in MAG.get(typ, {}).items():
                d[k] = rng.randint(lo, hi) if isinstance(lo, int) else round(rng.uniform(lo, hi), 3)
            if typ == "flood":
                d["pattern"] = rng.randint(0, 255)
            out.append(StuntSpec.model_validate({k: v for k, v in d.items() if v is not None}))
            break
    return out


class Campaign:
    def __init__(self, app: App, scene_id: str, target_id: str, strategy: str, budget: int, seed: int,
                 model: str | None = None, sut: str | None = None):
        self.app = app
        self.c = app.scene(scene_id)
        self.target = app.target(target_id)
        self.scene_id, self.strategy, self.budget, self.seed = scene_id, strategy, budget, seed
        self.model = (model or DEFAULT_MODEL) if strategy == "agent" else None
        self.sut = sut or self.c.scene.sut.path
        self.id = D.new_id("c")
        self.topic = f"campaign:{self.id}"
        self.used = 0
        self.index = 0
        self.stopped = False
        self.findings: list[dict] = []
        self.first_failure: int | None = None
        self.failures = 0
        self.log_path = D.home() / "runs" / f"{self.id}.events.jsonl"
        if strategy == "agent" and not os.environ.get("ANTHROPIC_API_KEY") and not os.environ.get("ANTHROPIC_AUTH_TOKEN"):
            raise CampaignError("E_NO_API_KEY", "the agent strategy needs ANTHROPIC_API_KEY",
                                "Set ANTHROPIC_API_KEY (or `ant auth login`), or run with strategy=random.")
        if self.sut not in (D.uj(self.target["suts_json"], []) or [self.sut]):
            raise CampaignError("E_SUT_NOT_ALLOWED", f"{self.sut} is not on the target's allowlist")
        app.db.insert("campaigns", {"id": self.id, "scene_id": scene_id, "target_id": self.target["id"], "strategy": strategy,
                                    "budget": budget, "seed": seed, "model": self.model, "sut": self.sut,
                                    "status": "running", "started_at": D.now()})

    # ------------------------------------------------------------ events
    def emit(self, event: str, data: dict):
        self.app.bus.publish(self.topic, event, data)
        with open(self.log_path, "a", encoding="utf-8") as f:
            f.write(json.dumps({"event": event, "data": data}, separators=(",", ":")) + "\n")

    # ------------------------------------------------------------ takes
    async def take(self, stunts: list[StuntSpec], purpose: str, seed: int, hypothesis: str | None = None) -> dict:
        idx = None
        if purpose in ("search", "baseline"):
            self.index += 1
            idx = self.index
        tid = self.app.new_take(self.scene_id, self.target["id"], stunts, seed, purpose, self.id, idx, hypothesis, self.sut)
        self.emit("take_started", {"take_id": tid, "index": idx, "purpose": purpose,
                                   "stunts": [s.compact() for s in stunts], "hypothesis": hypothesis})
        take = await self.app.run_take(tid)
        self.emit("take_done", {"take": take})
        return take

    async def search_take(self, stunts: list[StuntSpec], hypothesis: str | None) -> dict:
        """One budgeted search take. If it fails in a new way, minimize + verify before returning."""
        if self.used >= self.budget:
            raise CampaignError("E_BUDGET", "search budget exhausted")
        self.used += 1
        if hypothesis:
            self.emit("hypothesis", {"index": self.index + 1, "text": hypothesis})
        take = await self.take(stunts, "search", take_seed(self.seed, self.index + 1), hypothesis)
        result = {"take": take, "finding": None, "duplicate_of": None}
        prop = failing_prop(take)
        if take["verdict"] in ("fail", "crash"):
            self.failures += 1
            if self.first_failure is None:
                self.first_failure = self.used
        if prop and stunts:
            dup = self._duplicate(prop, stunts)
            if dup:
                result["duplicate_of"] = dup["id"]
            else:
                f = await self.minimize(take, prop, stunts)
                if f:
                    result["finding"] = f
        return result

    def _sig(self, prop: str, stunts: list[StuntSpec]) -> set:
        return {(prop, s.type, s.channel, s.can_id) for s in stunts}

    def _duplicate(self, prop: str, stunts: list[StuntSpec]) -> dict | None:
        mine = self._sig(prop, stunts)
        for f in self.findings:
            if self._sig(f["prop"], [StuntSpec.model_validate(x) for x in f["minimal_stunts"]]) <= mine:
                return f
        return None

    async def minimize(self, take: dict, prop: str, stunts: list[StuntSpec]) -> dict | None:
        seed = take["seed"]
        steps: list[dict] = [{"phase": "found", "n_stunts": len(stunts), "stunts": [s.compact() for s in stunts],
                              "take_id": take["id"], "verdict": take["verdict"]}]

        async def test(ss: list[StuntSpec]) -> bool:
            if self.stopped:
                return False
            t = await self.take(ss, "minimize", seed)
            ok = prop in [p["name"] for p in t["props"] if p["verdict"] == "fail"]
            st = {"phase": phase, "n_stunts": len(ss), "stunts": [s.compact() for s in ss], "take_id": t["id"], "verdict": t["verdict"]}
            if ok:
                steps.append(st)
            self.emit("minimize_step", st)
            return ok

        phase = "ddmin"
        memo = DM.Memo(test)
        minimal = await DM.ddmin(list(stunts), memo)
        phase = "shrink"
        minimal = await DM.shrink(minimal, memo)
        if self._duplicate(prop, minimal) or self.stopped:
            return None
        k = 0
        last_t = None
        for i in range(VERIFY_N):
            last_t = await self.take(minimal, "verify", seed)
            hit = prop in [p["name"] for p in last_t["props"] if p["verdict"] == "fail"]
            k += hit
            self.emit("minimize_step", {"phase": "verify", "n_stunts": len(minimal), "stunts": [s.compact() for s in minimal],
                                        "take_id": last_t["id"], "verdict": last_t["verdict"], "k": k, "n": i + 1})
        fid = D.new_id("f")
        name = f"{self.scene_id}-{prop.lower().replace('_', '-')}-{fid[-6:]}"
        cuts_dir = D.home() / "cuts"
        cut_path = cuts_dir / f"{name}.scene.yaml"
        header = (f"# The Cut — found by StuntDouble campaign {self.id} ({self.strategy}) on target {self.target['name']}"
                  f"{' (simulated, virtual time)' if self.target.get('kind') == 'sim' else ''}.\n"
                  f"# Violates {prop}; reproduced {k}/{VERIFY_N} with SUT {self.sut}, take seed {seed}.\n"
                  f"# Minimal stunts: " + "; ".join(stunt_label(s) for s in minimal))
        text = cut_yaml(self.c, minimal, header)
        cut_path.write_text(text, encoding="utf-8")
        cli = f"sd take run {name} --target {self.target['name']} --sut {self.sut} --seed {seed}"
        f = {"id": fid, "campaign_id": self.id, "prop": prop, "original_take": take["id"],
             "original_stunts": [s.compact() for s in stunts], "minimal_stunts": [s.compact() for s in minimal],
             "repro_k": k, "repro_n": VERIFY_N, "cut_path": str(cut_path), "cut_yaml": text, "cut_cli": cli,
             "mechanism": None, "minimize_steps": steps, "evidence_take": last_t["id"] if last_t else None}
        f["mechanism"] = await self.explain(f, take, last_t)
        self.app.db.insert("findings", {"id": fid, "campaign_id": self.id, "prop": prop, "original_take": take["id"],
                                        "original_stunts_json": D.j(f["original_stunts"]), "minimal_stunts_json": D.j(f["minimal_stunts"]),
                                        "repro_k": k, "repro_n": VERIFY_N, "cut_path": str(cut_path), "cut_yaml": text,
                                        "cut_cli": cli, "mechanism": f["mechanism"], "steps_json": D.j(steps)})
        self.findings.append(f)
        self.emit("cut_ready", {"finding": f})
        return f

    async def explain(self, f: dict, original: dict, verify: dict | None) -> str:
        template = RP.template_mechanism(f)
        if self.strategy != "agent" or not getattr(self, "agent", None):
            return template
        evidence = {"finding": {k: f[k] for k in ("prop", "minimal_stunts", "original_stunts", "repro_k", "repro_n")},
                    "minimal_take": verify, "original_take": original, "scene": self.c.summary()}
        text = await self.agent.mechanism(evidence)
        out, ok = RP.grounded_or_template(text, evidence, template)
        if not ok:
            self.emit("agent_note", {"text": "Mechanism paragraph rejected by the number-grounding validator; using the template."})
        return out

    # ------------------------------------------------------------ main loop
    async def run(self):
        status, error = "finished", None
        self.app.claim(self.target["id"], self.id)
        try:
            await self.app.ping(self.target["id"])
            base = await self.take([], "baseline", take_seed(self.seed, 0), "Baseline: no stunts.")
            if base["verdict"] != "pass":
                prop = failing_prop(base)
                self.emit("agent_note", {"text": f"Baseline did not pass ({base['verdict']}"
                                                 f"{', ' + prop if prop else ''}). Fix the SUT or the scene before searching."})
                if base["verdict"] == "error":
                    raise CampaignError("E_TAKE", base.get("error") or "baseline take failed")
            if self.strategy == "random":
                rng = random.Random(self.seed)
                while self.used < self.budget and not self.stopped:
                    await self.search_take(random_stunts(self.c, rng), None)
            else:
                from .agent import Coordinator
                self.agent = Coordinator(self, self.model)
                await self.agent.run()
            if self.stopped:
                status = "stopped"
        except (CampaignError, TargetError) as e:
            status, error = "error", e.msg
            self.emit("error", {"message": e.msg})
        except Exception as e:  # never leave a campaign "running"
            log.exception("campaign crashed")
            status, error = "error", f"{type(e).__name__}: {e}"
            self.emit("error", {"message": error})
        finally:
            self.app.release(self.target["id"], self.id)
        summary = {"takes": self.used, "failures": self.failures, "findings": len(self.findings),
                   "takes_to_first_failure": self.first_failure}
        self.app.db.update("campaigns", self.id, status=status, error=error, finished_at=D.now(), summary_json=D.j(summary))
        self.emit("finished", {"status": status, "summary": summary})
        self.app.bus.close(self.topic)
        return summary


# ---------------------------------------------------------------- read side
def finding_api(row: dict) -> dict:
    return {"id": row["id"], "campaign_id": row["campaign_id"], "prop": row["prop"], "original_take": row["original_take"],
            "original_stunts": D.uj(row["original_stunts_json"], []), "minimal_stunts": D.uj(row["minimal_stunts_json"], []),
            "repro_k": row["repro_k"], "repro_n": row["repro_n"], "cut_path": row["cut_path"], "cut_yaml": row["cut_yaml"],
            "cut_cli": row["cut_cli"], "mechanism": row["mechanism"], "minimize_steps": D.uj(row["steps_json"], [])}


def campaign_api(app: App, row: dict, full: bool = False) -> dict:
    t = app.db.one("SELECT name, kind FROM targets WHERE id=?", (row["target_id"],)) or {}
    counts = app.db.one("SELECT COUNT(*) n, SUM(verdict IN ('fail','crash')) f FROM takes WHERE campaign_id=?", (row["id"],))
    nf = app.db.one("SELECT COUNT(*) n FROM findings WHERE campaign_id=?", (row["id"],))["n"]
    out = {"id": row["id"], "scene_id": row["scene_id"], "scene_name": row["scene_id"], "target_id": row["target_id"],
           "target_name": t.get("name"), "target_kind": t.get("kind"), "strategy": row["strategy"], "budget": row["budget"],
           "seed": row["seed"], "model": row["model"], "sut": row["sut"], "status": row["status"], "error": row["error"],
           "started_at": row["started_at"], "finished_at": row["finished_at"], "n_takes": counts["n"],
           "n_failures": counts["f"] or 0, "n_findings": nf, "summary": D.uj(row["summary_json"])}
    if full:
        out["takes"] = [app.take_api(r) for r in app.db.all("SELECT * FROM takes WHERE campaign_id=? ORDER BY started_at", (row["id"],))]
        out["findings"] = [finding_api(r) for r in app.db.all("SELECT * FROM findings WHERE campaign_id=? ORDER BY rowid", (row["id"],))]
    return out


def campaign_events(campaign_id: str) -> list[tuple[str, dict]]:
    p = D.home() / "runs" / f"{campaign_id}.events.jsonl"
    if not p.exists():
        return []
    return [(e["event"], e["data"]) for e in map(json.loads, p.read_text(encoding="utf-8").splitlines()) if e]


def render_report(app: App, campaign_id: str, fmt: str) -> str:
    row = app.db.one("SELECT * FROM campaigns WHERE id=?", (campaign_id,))
    if not row:
        raise KeyError(campaign_id)
    camp = campaign_api(app, row, full=True)
    target = app.db.one("SELECT * FROM targets WHERE id=?", (row["target_id"],)) or {}
    if fmt == "json":
        return RP.as_json(camp, camp["takes"], camp["findings"], target)
    if fmt == "junit":
        return RP.junit(camp, camp["takes"], camp["findings"], app.scene(row["scene_id"]).prop_names)
    return RP.markdown(camp, camp["takes"], camp["findings"], target)
