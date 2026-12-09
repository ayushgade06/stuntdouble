"""`sd` — StuntDouble command line. Exit codes for `take run`: 0 pass, 1 fail, 2 crash/invalid/error."""
from __future__ import annotations

import argparse
import asyncio
import json
import logging
import os
import secrets
import socket
import sys
from pathlib import Path

from .core import REPO, App, run_manual_take

SPARK = "▁▂▃▄▅▆▇█"


def load_env():
    """Minimal .env loader (repo root, then cwd). Never overrides variables already set."""
    for p in (REPO / ".env", Path.cwd() / ".env"):
        if p.is_file():
            for line in p.read_text(encoding="utf-8").splitlines():
                line = line.strip()
                if line and not line.startswith("#") and "=" in line:
                    k, _, v = line.partition("=")
                    os.environ.setdefault(k.strip(), v.strip().strip("'\""))


def die(msg: str, hint: str = "", code: int = 2):
    print(f"error: {msg}", file=sys.stderr)
    if hint:
        print(f"hint:  {hint}", file=sys.stderr)
    raise SystemExit(code)


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


async def ensure_target(app: App, name: str):
    """`sim` is always available: if no simulator is reachable, start one in-process for this command."""
    from .bridge import TargetError
    try:
        app.target(name)
        await app.ping(name)
        return None
    except (KeyError, TargetError) as e:
        if name != "sim":
            if isinstance(e, KeyError):
                die(f"no target named {name!r}", "add one: sd target add NAME HOST:PORT --token-file FILE")
            die(e.msg, e.hint)
    from .simtarget import serve
    port, token = free_port(), secrets.token_hex(16)
    t = await serve("127.0.0.1", port, token)
    app.upsert_target("sim", "127.0.0.1", port, token)
    await app.ping("sim")
    print("note: using an in-process simulated target (virtual time, not QNX)", file=sys.stderr)
    return t.server


def resolve_scene(app: App, ref: str) -> str:
    p = Path(ref)
    if p.is_file():
        return app.register_path(p)
    if ref in app.scene_paths():
        return ref
    die(f"no scene {ref!r}", f"known scenes: {', '.join(app.scene_paths())}")


def sparkline(vals: list, width: int = 72) -> str:
    v = [x for x in vals if x is not None]
    if not v:
        return ""
    lo, hi = min(v), max(v)
    step = max(1, len(vals) // width)
    out = []
    for i in range(0, len(vals), step):
        x = vals[i]
        out.append(" " if x is None else SPARK[int((x - lo) / (hi - lo) * 7) if hi > lo else 0])
    return "".join(out)


def print_take(app: App, take: dict, plot: bool):
    v = (take["verdict"] or "?").upper()
    mark = {"PASS": "PASS", "FAIL": "CUT!", "CRASH": "CRASH"}.get(v, v)
    st = take["stats"] or {}
    print(f"\nTAKE {take['id']}  scene {take['scene_id']}  sut {take['sut']}  seed {take['seed']}  [{st.get('timebase', '?')} time]")
    for s in take["stunts"]:
        from .scene import stunt_label
        print(f"  stunt  {stunt_label(s)}")
    for p in take["props"]:
        unit = p["margin_unit"] or ""
        extra = f"  first violation {p['first_violation_ms']} ms" if p["first_violation_ms"] is not None else ""
        lat = f"  latency {p['latency_ms']} ms" if p["latency_ms"] is not None else ""
        print(f"  {'✓' if p['verdict'] == 'pass' else '✗'} {p['name']:<22} margin {p['margin']:>9.2f} {unit:<2}{lat}{extra}"
              f"{'  (vacuous)' if p['vacuous'] else ''}")
    lat = st.get("lateness_us")
    if lat:
        print(f"  release lateness p50 {lat['p50']} µs  p99 {lat['p99']} µs  max {lat['max']} µs")
    print(f"  stream sha256 {st.get('stream_sha256')}  sut {st.get('sut_exit')}  records {st.get('records')}")
    if plot:
        s = app.series(take["id"])
        print()
        for n, vals in s["signals"].items():
            if any(x is not None for x in vals):
                print(f"  {n:<16} {sparkline(vals)}")
        dur = s["duration_ms"] or 1
        lane = [" "] * 72
        for b in s["stunts"]:
            for i in range(int(b["start_ms"] / dur * 72), min(72, int(b["end_ms"] / dur * 72) + 1)):
                lane[i] = "▒"
        for viol in s["violations"]:
            lane[min(71, int(viol["t_ms"] / dur * 72))] = "✗"
        print(f"  {'stunts/CUT!':<16} {''.join(lane)}")
    print(f"\n  {mark}")


async def cmd_take(args, app: App) -> int:
    from .bridge import TargetError
    from .scene import SceneError, parse_stunt_cli
    sid = resolve_scene(app, args.scene)
    srv = await ensure_target(app, args.target)
    try:
        c = app.scene(sid)
        stunts = [parse_stunt_cli(s) for s in args.stunt] if args.stunt else c.scene.stunts
        take = await run_manual_take(app, sid, args.target, stunts, args.seed, args.sut, "baseline" if not stunts else "manual")
    except SceneError as e:
        die(str(e))
    except TargetError as e:
        die(e.msg, e.hint)
    finally:
        if srv:
            srv.close()
    if args.json:
        print(json.dumps(take, indent=2))
    else:
        print_take(app, take, args.plot)
    return {"pass": 0, "fail": 1}.get(take["verdict"], 2)


async def cmd_campaign(args, app: App) -> int:
    from .campaign import Campaign, CampaignError, render_report
    sid = resolve_scene(app, args.scene)
    srv = await ensure_target(app, args.target)
    try:
        cp = Campaign(app, sid, args.target, args.strategy, args.budget, args.seed, args.model, args.sut)
    except CampaignError as e:
        die(e.msg, e.hint)

    async def watch():
        async for ev, d in app.bus.subscribe(cp.topic):
            if ev == "take_done":
                t = d["take"]
                if t["purpose"] in ("search", "baseline"):
                    from .scene import stunt_label
                    ms = [p["margin"] for p in t["props"] if p["margin_unit"] == "ms"]
                    print(f"  take {t['index']:>3} {t['purpose']:<8} {(t['verdict'] or '?').upper():<5} margin {min(ms) if ms else 0:>8.1f} ms  "
                          f"{'; '.join(stunt_label(s) for s in t['stunts']) or '(baseline)'}")
            elif ev == "hypothesis":
                print(f"  ↳ hypothesis: {d['text']}")
            elif ev == "minimize_step" and d["phase"] == "verify" and d["n"] == 10:
                print(f"  ✂ minimized to {d['n_stunts']} stunt(s); repro {d['k']}/{d['n']}")
            elif ev == "cut_ready":
                f = d["finding"]
                print(f"  CUT! {f['prop']}  →  cuts/{Path(f['cut_path']).name}\n       {f['cut_cli']}")
            elif ev == "error":
                print(f"  error: {d['message']}")
    print(f"campaign {cp.id}: {args.strategy} on {sid}, budget {args.budget}, seed {args.seed}, sut {cp.sut}")
    w = asyncio.create_task(watch())
    summary = await cp.run()
    await w
    if srv:
        srv.close()
    print(f"\n{json.dumps(summary)}\nreport: sd report {cp.id} --format md")
    if args.report:
        Path(args.report).write_text(render_report(app, cp.id, "md"), encoding="utf-8")
    return 0 if not summary["findings"] else 1


async def cmd_bench(args, app: App) -> int:
    """Takes-to-first-failure per strategy over N seeds. Publishes whatever it finds."""
    import statistics
    from .campaign import Campaign
    sid = resolve_scene(app, args.scene)
    srv = await ensure_target(app, args.target)
    t = app.target(args.target)
    rows = {}
    for strat in args.strategies.split(","):
        res = []
        for seed in range(1, args.seeds + 1):
            cp = Campaign(app, sid, args.target, strat, args.budget, seed, args.model, args.sut)
            s = await cp.run()
            res.append(s["takes_to_first_failure"])
            print(f"{strat} seed {seed}: first failure at search take {s['takes_to_first_failure']} ({cp.id})")
        rows[strat] = res
    if srv:
        srv.close()
    lines = [f"# Search bench: `{sid}`", "",
             f"Target: {t['name']} ({'simulated, virtual time' if t.get('kind') == 'sim' else 'QNX ' + (t.get('qnx') or '')}) · "
             f"SUT `{args.sut or app.scene(sid).scene.sut.path}` · budget {args.budget} search takes · seeds 1..{args.seeds}", "",
             "| Strategy | Found in | Takes to first failure (median / min / max) | Per seed |", "|---|---|---|---|"]
    for strat, res in rows.items():
        found = [x for x in res if x is not None]
        stats = f"{statistics.median(found):g} / {min(found)} / {max(found)}" if found else "—"
        lines.append(f"| {strat} | {len(found)}/{len(res)} | {stats} | {', '.join('—' if x is None else str(x) for x in res)} |")
    lines += ["", "Generated by `sd bench search`. Not-found seeds are shown as —; the median/min/max cover found seeds only.\nCaveats: small sample (one scene, one planted bug). The seed fixes take seeds and the random sampler; the LLM itself is not deterministic, so agent rows will vary between runs. The agent receives the SUT's written specification (not its code); random search does not use it. Published as measured."]
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"wrote {out}")
    return 0


def main(argv=None):
    load_env()
    logging.basicConfig(level=os.environ.get("SD_LOG", "WARNING"), format="%(asctime)s %(levelname)s %(name)s %(message)s")
    ap = argparse.ArgumentParser(prog="sd", description="StuntDouble: hardware-in-the-loop testing for QNX without the hardware.")
    sub = ap.add_subparsers(dest="cmd", required=True)

    s = sub.add_parser("serve", help="run the Stunt Board API + UI (and a simulated target)")
    s.add_argument("--host", default="127.0.0.1")
    s.add_argument("--port", type=int, default=8357)
    s.add_argument("--no-sim", action="store_true", help="do not start the simulated target")
    s.add_argument("--sim-port", type=int, default=7358)
    s.add_argument("--pace", type=float, default=0.0, help="sim event playback speed (0 = instant, 1 = real time)")

    sim = sub.add_parser("sim", help="run a standalone simulated target (virtual time, not QNX)")
    sim.add_argument("--host", default="127.0.0.1")
    sim.add_argument("--port", type=int, default=7358)
    sim.add_argument("--token-file", required=True)
    sim.add_argument("--pace", type=float, default=0.0)

    t = sub.add_parser("target", help="manage targets").add_subparsers(dest="sub", required=True)
    ta = t.add_parser("add")
    ta.add_argument("name")
    ta.add_argument("addr", help="HOST:PORT, e.g. 127.0.0.1:7357")
    g = ta.add_mutually_exclusive_group(required=True)
    g.add_argument("--token-file")
    g.add_argument("--token")
    t.add_parser("ping").add_argument("name")
    t.add_parser("ls")

    sc = sub.add_parser("scene", help="validate / compile / list scenes").add_subparsers(dest="sub", required=True)
    sv = sc.add_parser("validate")
    sv.add_argument("path")
    scc = sc.add_parser("compile")
    scc.add_argument("path")
    scc.add_argument("-o", "--out", required=True)
    sc.add_parser("ls")

    tk = sub.add_parser("take", help="run a single take").add_subparsers(dest="sub", required=True)
    tr = tk.add_parser("run")
    tr.add_argument("scene", help="scene id or path to a .scene.yaml (e.g. a Cut)")
    tr.add_argument("--target", default="sim")
    tr.add_argument("--sut", help="override the scene's SUT path (must be on the target allowlist)")
    tr.add_argument("--stunt", action="append", help="type=stuck,channel=can0,can_id=0x120,start_ms=..,duration_ms=..")
    tr.add_argument("--seed", type=int, default=0)
    tr.add_argument("--json", action="store_true")
    tr.add_argument("--plot", action="store_true", help="ASCII timeline of the signals")

    cg = sub.add_parser("campaign", help="search for failures").add_subparsers(dest="sub", required=True)
    cr = cg.add_parser("run")
    cr.add_argument("scene")
    cr.add_argument("--target", default="sim")
    cr.add_argument("--strategy", choices=["agent", "random"], default="agent")
    cr.add_argument("--budget", type=int, default=30)
    cr.add_argument("--seed", type=int, default=1)
    cr.add_argument("--model")
    cr.add_argument("--sut")
    cr.add_argument("--report", help="write the Markdown report here")
    cg.add_parser("show").add_argument("id")
    cg.add_parser("ls")

    rp = sub.add_parser("report", help="render a campaign report")
    rp.add_argument("id")
    rp.add_argument("--format", choices=["md", "json", "junit"], default="md")
    rp.add_argument("-o", "--out")

    bn = sub.add_parser("bench", help="search-quality bench").add_subparsers(dest="sub", required=True)
    bs = bn.add_parser("search")
    bs.add_argument("--scene", required=True)
    bs.add_argument("--target", default="sim")
    bs.add_argument("--seeds", type=int, default=5)
    bs.add_argument("--budget", type=int, default=30)
    bs.add_argument("--strategies", default="agent,random")
    bs.add_argument("--model")
    bs.add_argument("--sut")
    bs.add_argument("--out", default=str(REPO / "docs" / "demo" / "bench.md"))

    args = ap.parse_args(argv)
    if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
        try:
            sys.stdout.reconfigure(encoding="utf-8")
        except (AttributeError, ValueError):
            pass

    if args.cmd == "serve":
        import uvicorn
        from .server import create_app
        simcfg = None if args.no_sim else {"host": "127.0.0.1", "port": args.sim_port, "token": secrets.token_hex(16), "pace": args.pace}
        print(f"Stunt Board on http://{args.host}:{args.port}" + ("" if args.no_sim else f"  (simulated target on 127.0.0.1:{args.sim_port})"))
        uvicorn.run(create_app(sim=simcfg), host=args.host, port=args.port, log_level="warning")
        return
    if args.cmd == "sim":
        from .simtarget import serve

        async def run_sim():
            token = Path(args.token_file).read_text().strip()
            t = await serve(args.host, args.port, token, args.pace)
            print(f"simulated target on {args.host}:{args.port} (virtual time, not QNX)")
            await t.server.serve_forever()
        asyncio.run(run_sim())
        return

    if args.cmd == "scene":
        from .scene import SceneError, compile_scene
        if args.sub == "ls":
            app = App()
            for sid in app.scene_paths():
                print(sid)
            return
        p = Path(args.path)
        try:
            c = compile_scene(p.read_text(encoding="utf-8"), p.parent)
        except SceneError as e:
            for x in e.errors:
                print(f"{p}: {x['path']}: {x['msg']}", file=sys.stderr)
            raise SystemExit(1)
        if args.sub == "compile":
            Path(args.out).write_bytes(c.reel_bytes())
            print(f"wrote {args.out}")
        else:
            print(json.dumps(c.summary(), indent=2))
        return

    app = App()
    if args.cmd == "target":
        if args.sub == "add":
            host, _, port = args.addr.rpartition(":")
            token = Path(args.token_file).read_text().strip() if args.token_file else args.token
            try:
                tg = app.add_target(args.name, host, int(port), token)
            except ValueError as e:
                die(str(e))
            print(f"added {tg['name']} ({tg['id']})")
        elif args.sub == "ping":
            from .bridge import TargetError
            try:
                r = asyncio.run(app.ping(args.name))
            except KeyError:
                die(f"no target named {args.name!r}")
            except TargetError as e:
                die(e.msg, e.hint)
            h = r["hello"]
            print(f"{h.get('server')}  qnx {h.get('qnx')}  arch {h.get('arch')}  cpus {h.get('cpus')}  rtt {r['rtt_ms']} ms"
                  + ("  [SIMULATED]" if h.get("sim") else ""))
            for d in h.get("devices", []):
                print(f"  {d}")
        else:
            for tg in app.db.all("SELECT * FROM targets ORDER BY name"):
                print(f"{tg['name']:<12} {tg['host']}:{tg['port']:<6} {tg['status']:<8} {tg['kind'] or ''} {tg['qnx'] or ''} {tg['arch'] or ''}")
        return
    if args.cmd == "take":
        raise SystemExit(asyncio.run(cmd_take(args, app)))
    if args.cmd == "campaign":
        from .campaign import campaign_api
        if args.sub == "run":
            raise SystemExit(asyncio.run(cmd_campaign(args, app)))
        if args.sub == "ls":
            for r in app.db.all("SELECT * FROM campaigns ORDER BY started_at DESC LIMIT 30"):
                c = campaign_api(app, r)
                print(f"{c['id']}  {c['scene_id']:<14} {c['strategy']:<6} {c['status']:<8} takes {c['n_takes']:<4} findings {c['n_findings']}")
            return
        row = app.db.one("SELECT * FROM campaigns WHERE id=?", (args.id,))
        if not row:
            die(f"no campaign {args.id}")
        print(json.dumps(campaign_api(app, row, full=True), indent=2))
        return
    if args.cmd == "report":
        from .campaign import render_report
        try:
            body = render_report(app, args.id, args.format)
        except KeyError:
            die(f"no campaign {args.id}")
        if args.out:
            Path(args.out).write_text(body, encoding="utf-8")
        else:
            print(body)
        return
    if args.cmd == "bench":
        raise SystemExit(asyncio.run(cmd_bench(args, app)))


if __name__ == "__main__":
    main()
