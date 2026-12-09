"""Campaign reports (Markdown, JSON, JUnit). The LLM may only write narrative; every number it writes must exist in
the stored results, otherwise its paragraph is replaced by a template paragraph (plan §17.5)."""
from __future__ import annotations

import json
import re
from xml.sax.saxutils import escape, quoteattr

from .scene import stunt_label

_NUM = re.compile(r"(?<![\w.])-?\d+(?:\.\d+)?(?!\d)")


def numbers_in(obj, out: set[float] | None = None) -> set[float]:
    """Every number in a JSON-like structure (and in its strings), plus ms values expressed in seconds."""
    out = set() if out is None else out
    if isinstance(obj, bool) or obj is None:
        return out
    if isinstance(obj, (int, float)):
        out.add(float(obj))
        out.add(round(float(obj) / 1000, 6))
        out.add(abs(float(obj)))
    elif isinstance(obj, str):
        for m in _NUM.findall(obj):
            numbers_in(float(m), out)
    elif isinstance(obj, dict):
        for v in obj.values():
            numbers_in(v, out)
    elif isinstance(obj, (list, tuple)):
        for v in obj:
            numbers_in(v, out)
    return out


def _matches(text_num: str, allowed: set[float]) -> bool:
    x = float(text_num)
    decimals = len(text_num.split(".")[1]) if "." in text_num else 0
    for y in allowed:
        if abs(x - y) <= 0.5 * 10 ** (-decimals) + 1e-9 or (y and abs(x - y) / abs(y) < 0.005):
            return True
    return False


def ungrounded(text: str, evidence) -> list[str]:
    """Numbers in `text` that do not appear in `evidence` (small ordinals 0-3 are allowed as plain counting)."""
    allowed = numbers_in(evidence) | {0.0, 1.0, 2.0, 3.0}
    return [n for n in _NUM.findall(text) if not _matches(n, allowed)]


def grounded_or_template(text: str | None, evidence, template: str) -> tuple[str, bool]:
    if text and not ungrounded(text, evidence):
        return text.strip(), True
    return template, False


def template_mechanism(f: dict) -> str:
    cut = "; ".join(stunt_label(s) for s in f["minimal_stunts"]) or "no stunt (the baseline itself fails)"
    return (f"Property {f['prop']} is violated by the minimal scenario: {cut}. "
            f"It reproduced {f['repro_k']}/{f['repro_n']} times on the same target and seed.")


def _fmt(v, nd=1):
    if v is None:
        return "—"
    if isinstance(v, float):
        return f"{v:.{nd}f}".rstrip("0").rstrip(".") if nd else f"{v:.0f}"
    return str(v)


def markdown(camp: dict, takes: list[dict], findings: list[dict], target: dict) -> str:
    sim = target.get("kind") == "sim"
    s = camp.get("summary") or {}
    L = [f"# StuntDouble campaign report: `{camp['scene_id']}`", ""]
    if sim:
        L += ["> **Simulated target.** These takes ran in the host simulator (virtual time) with the same fault engine,",
              "> oracle and SUT logic as the QNX build. They demonstrate the search, not real-time behaviour on QNX.", ""]
    L += ["| Field | Value |", "|---|---|",
          f"| Campaign | `{camp['id']}` |",
          f"| Target | {target.get('name')} ({'simulated, virtual time' if sim else (target.get('qnx') or 'QNX') + ' ' + (target.get('arch') or '')}) |",
          f"| SUT | `{camp.get('sut')}` |",
          f"| Strategy | {camp['strategy']}" + (f" ({camp['model']})" if camp.get("model") else "") + " |",
          f"| Budget (search takes) | {camp['budget']} |",
          f"| Seed | {camp['seed']} |",
          f"| Status | {camp['status']}" + (f": {camp['error']}" if camp.get("error") else "") + " |",
          f"| Takes run | {len(takes)} (search {sum(t['purpose'] == 'search' for t in takes)}, minimize {sum(t['purpose'] == 'minimize' for t in takes)}, verify {sum(t['purpose'] == 'verify' for t in takes)}) |",
          f"| Failing takes | {sum(t['verdict'] in ('fail', 'crash') for t in takes)} |",
          f"| Findings | {len(findings)} |",
          f"| Search takes to first failure | {_fmt(s.get('takes_to_first_failure'))} |", ""]
    L += ["## Findings", ""]
    if not findings:
        L += ["No requirement violation was found within the budget.", ""]
    for i, f in enumerate(findings, 1):
        L += [f"### {i}. {f['prop']}: The Cut", "",
              f"- **Minimal scenario:** " + ("; ".join(stunt_label(x) for x in f["minimal_stunts"]) or "baseline (no stunts)"),
              f"- **Reproduced:** {f['repro_k']}/{f['repro_n']}",
              f"- **Found by take:** `{f['original_take']}` with " + ("; ".join(stunt_label(x) for x in f["original_stunts"]) or "no stunts"),
              f"- **Minimization:** " + " → ".join(f"{st['n_stunts']} stunt(s) [{st['phase']}, {st['verdict']}]" for st in f.get("minimize_steps", [])[:12]),
              "", f["mechanism"] or template_mechanism(f), "",
              "Replay it:", "", "```sh", f["cut_cli"], "```", ""]
    L += ["## Takes", "", "| # | Purpose | Stunts | Verdict | Worst margin (ms) | Hypothesis |", "|---|---|---|---|---|---|"]
    for t in takes:
        ms = [p["margin"] for p in t["props"] if p.get("margin_unit") == "ms" and p.get("margin") is not None]
        hyp = (t.get("hypothesis") or "").replace("|", "/").replace("\n", " ")
        L.append(f"| {t['index'] if t['index'] is not None else '—'} | {t['purpose']} | "
                 f"{'<br>'.join(stunt_label(x) for x in t['stunts']) or '—'} | {(t['verdict'] or 'running').upper()} | "
                 f"{_fmt(min(ms) if ms else None)} | {hyp[:160]} |")
    L += ["", "## Evidence", "",
          "Every number above comes from stored take results (`sd campaign show` / the SQLite database). "
          "Narrative written by the Stunt Coordinator is checked by a number-grounding validator before it is included.", ""]
    lat = [t["stats"].get("lateness_us") for t in takes if t.get("stats") and t["stats"].get("lateness_us")]
    if lat:
        L.append(f"Release lateness across {len(lat)} takes (tool metric of the StuntDouble player, not a QNX benchmark): "
                 f"worst p99 {max(x['p99'] for x in lat):.1f} µs, worst max {max(x['max'] for x in lat):.1f} µs.")
    elif sim:
        L.append("Timebase: virtual (simulator). No release-lateness numbers exist for simulated takes.")
    L.append("")
    return "\n".join(L)


def as_json(camp: dict, takes: list[dict], findings: list[dict], target: dict) -> str:
    return json.dumps({"campaign": camp, "target": {k: target.get(k) for k in ("name", "kind", "qnx", "arch")},
                       "takes": takes, "findings": findings}, indent=2)


def junit(camp: dict, takes: list[dict], findings: list[dict], props: list[str]) -> str:
    by_prop = {f["prop"]: f for f in findings}
    cases = []
    for p in props:
        f = by_prop.get(p)
        body = ""
        if f:
            msg = "; ".join(stunt_label(x) for x in f["minimal_stunts"]) or "baseline"
            body = f"<failure message={quoteattr(msg)}>{escape(f['cut_cli'])}\nrepro {f['repro_k']}/{f['repro_n']}</failure>"
        cases.append(f'  <testcase classname={quoteattr("stuntdouble." + camp["scene_id"])} name={quoteattr(p)}>{body}</testcase>')
    return (f'<?xml version="1.0" encoding="UTF-8"?>\n<testsuite name={quoteattr("stuntdouble:" + camp["scene_id"])} '
            f'tests="{len(props)}" failures="{len(by_prop)}" errors="{1 if camp["status"] == "error" else 0}">\n'
            + "\n".join(cases) + "\n</testsuite>\n")
