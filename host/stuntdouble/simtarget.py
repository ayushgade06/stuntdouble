"""Host simulator target: speaks the sdd bridge protocol, runs takes in VIRTUAL time.

It uses the same C fault engine, oracle and SUT control logic as the QNX build (via ctypes), so campaigns,
minimization and reports can be exercised without QEMU or hardware. It cannot say anything about real-time
behaviour: hello reports `"sim": true, "qnx": null`, every done event carries `"timebase": "virtual"`, and the
UI/reports label results "simulated". Real timing evidence must come from a QNX target running sdd.
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import os
import secrets

from . import native

log = logging.getLogger("stuntdouble.sim")

SUTS = {"/data/stuntdouble/bin/aebd": "aebd", "/data/stuntdouble/bin/aebd-bug": "aebd-bug",
        "/data/stuntdouble/bin/tiltalarm": "tiltalarm", "/data/stuntdouble/bin/tiltalarm-bug": "tiltalarm-bug"}
MAX_REEL = 64 * 1024 * 1024


def err(code: str, msg: str) -> dict:
    return {"ok": False, "error": {"code": code, "msg": msg}}


class SimTarget:
    def __init__(self, token: str, pace: float = 0.0):
        self.token = token
        self.pace = pace  # 0 = as fast as possible; 1.0 = real time playback of events
        self.busy = False
        self.state = "idle"
        self.take_id: str | None = None
        self.server: asyncio.base_events.Server | None = None

    def hello(self) -> dict:
        return {"ok": True, "server": f"sd-sim/{native.version()}", "qnx": None, "arch": "host-sim", "sim": True,
                "timebase": "virtual", "cpus": os.cpu_count() or 1,
                "devices": ["/dev/stuntdouble/can0", "/dev/stuntdouble/imu0", "/dev/stuntdouble/ctl"],
                "suts": sorted(SUTS)}

    async def handle(self, r: asyncio.StreamReader, w: asyncio.StreamWriter):
        def send(obj):
            w.write(json.dumps(obj, separators=(",", ":")).encode() + b"\n")

        authed = False
        reel: bytes | None = None
        try:
            while line := await r.readline():
                try:
                    req = json.loads(line)
                    op = req["op"]
                except (json.JSONDecodeError, KeyError, TypeError):
                    send(err("E_FORMAT", "expected a JSON object with `op`"))
                    break
                if op == "hello":
                    if not secrets.compare_digest(str(req.get("token", "")), self.token):
                        send(err("E_AUTH", "bad token"))
                        break
                    authed = True
                    send(self.hello())
                elif not authed:
                    send(err("E_AUTH", "hello first"))
                    break
                elif op == "status":
                    send({"ok": True, "state": self.state, "take_id": self.take_id, "reel_loaded": reel is not None})
                elif op == "load":
                    size = int(req.get("size", -1))
                    if not 0 < size <= MAX_REEL:
                        send(err("E_SIZE", f"reel size must be 1..{MAX_REEL} bytes"))
                        break
                    data = await r.readexactly(size)
                    if hashlib.sha256(data).hexdigest() != req.get("sha256"):
                        send(err("E_HASH", "sha256 mismatch"))
                        continue
                    reel = data
                    send({"ok": True, "reel": {"bytes": size}})
                elif op == "go":
                    sut = req.get("sut") or {}
                    if not isinstance(sut, dict) or not isinstance(sut.get("path", ""), str):
                        send(err("E_FORMAT", "go.sut must be an object {path, args, prio}"))
                        continue
                    sut = sut.get("path", "")
                    if reel is None:
                        send(err("E_STATE", "load a reel first"))
                    elif sut not in SUTS:
                        send(err("E_SUT_NOT_ALLOWED", f"{sut!r} is not on the allowlist"))
                    elif self.busy:
                        send(err("E_BUSY", "a take is already running"))
                    else:
                        await self._go(req, reel, SUTS[sut], send, w)
                elif op == "abort":
                    send({"ok": True})
                else:
                    send(err("E_FORMAT", f"unknown op {op!r}"))
                await w.drain()
        except (ConnectionError, asyncio.IncompleteReadError):
            pass
        finally:
            w.close()

    async def _go(self, req, reel, sut_name, send, w):
        self.busy, self.state, self.take_id = True, "running", req.get("take_id")
        try:
            try:
                lines = await asyncio.to_thread(native.sim_run, reel, int(req.get("seed", 0)), sut_name,
                                                int(req.get("signal_rate_hz", 50)), int(req.get("tail_ms", 1000)))
            except ValueError as e:
                send(err("E_FORMAT", str(e)))
                return
            # Pacing is cosmetic (so a watched take streams); engine-owned minimize/verify takes are never paced.
            pace = self.pace if req.get("purpose") not in ("minimize", "verify") else 0
            last_t = 0.0
            for ln in lines:
                if pace > 0:
                    t = json.loads(ln).get("t_ms")
                    if t is not None and t - last_t >= 50 * pace:  # coarse sleeps: Windows timers are ~15 ms
                        await asyncio.sleep((t - last_t) / 1000 / pace)
                        last_t = t
                w.write(ln.encode() + b"\n")
                await w.drain()
        finally:
            self.busy, self.state = False, "idle"


async def serve(host: str = "127.0.0.1", port: int = 7358, token: str | None = None, pace: float = 0.0):
    t = SimTarget(token or secrets.token_hex(16), pace)
    t.server = await asyncio.start_server(t.handle, host, port, limit=1 << 22)
    log.info("simulated target listening on %s:%d (virtual time, not QNX)", host, port)
    return t
