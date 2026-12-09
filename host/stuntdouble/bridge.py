"""Bridge client: TCP JSON-lines protocol to sdd on QNX (or the host simulator). See docs/PROTOCOL.md."""
from __future__ import annotations

import asyncio
import hashlib
import json
import time
from typing import AsyncIterator

CLIENT = "sd/0.1"


class TargetError(Exception):
    def __init__(self, code: str, msg: str, hint: str = ""):
        super().__init__(f"{code}: {msg}")
        self.code, self.msg, self.hint = code, msg, hint


def unreachable(host: str, port: int, why: str) -> TargetError:
    return TargetError("E_UNREACHABLE", f"cannot reach target at {host}:{port} ({why})",
                       "Is sdd running? For QEMU forward the port: -netdev user,id=n0,hostfwd=tcp::7357-:7357")


class Bridge:
    def __init__(self, host: str, port: int, token: str, timeout: float = 5.0):
        self.host, self.port, self.token, self.timeout = host, port, token, timeout
        self.r: asyncio.StreamReader | None = None
        self.w: asyncio.StreamWriter | None = None
        self.hello: dict = {}

    async def __aenter__(self):
        await self.connect()
        return self

    async def __aexit__(self, *exc):
        await self.close()

    async def connect(self) -> dict:
        try:
            self.r, self.w = await asyncio.wait_for(asyncio.open_connection(self.host, self.port, limit=1 << 22), self.timeout)
        except (OSError, asyncio.TimeoutError) as e:
            raise unreachable(self.host, self.port, type(e).__name__) from None
        self.hello = await self.request({"op": "hello", "token": self.token, "client": CLIENT})
        return self.hello

    async def close(self):
        if self.w:
            self.w.close()
            try:
                await self.w.wait_closed()
            except OSError:
                pass
        self.r = self.w = None

    async def _send(self, obj: dict, raw: bytes = b""):
        assert self.w
        try:
            self.w.write(json.dumps(obj, separators=(",", ":")).encode() + b"\n" + raw)
            await self.w.drain()
        except OSError as e:
            raise TargetError("E_DISCONNECTED", f"connection to the target was lost ({type(e).__name__})") from None

    async def _line(self, timeout: float | None) -> dict:
        assert self.r
        try:
            line = await asyncio.wait_for(self.r.readline(), timeout)
        except asyncio.TimeoutError:
            raise TargetError("E_TIMEOUT", "target did not answer in time") from None
        except OSError as e:
            raise TargetError("E_DISCONNECTED", f"connection to the target was lost ({type(e).__name__})") from None
        if not line:
            raise TargetError("E_DISCONNECTED", "target closed the connection")
        try:
            return json.loads(line)
        except json.JSONDecodeError:
            raise TargetError("E_PROTOCOL", f"malformed line from target: {line[:80]!r}") from None

    @staticmethod
    def _check(msg: dict) -> dict:
        if msg.get("ok") is False:
            e = msg.get("error") or {}
            raise TargetError(e.get("code", "E_TARGET"), e.get("msg", "target error"))
        return msg

    async def request(self, obj: dict, raw: bytes = b"") -> dict:
        await self._send(obj, raw)
        return self._check(await self._line(self.timeout))

    async def load(self, reel: bytes) -> dict:
        return await self.request({"op": "load", "size": len(reel), "sha256": hashlib.sha256(reel).hexdigest()}, reel)

    async def go(self, take_id: str, seed: int, sut: dict, signal_rate_hz: int = 50,
                 event_timeout: float = 30.0, purpose: str | None = None) -> AsyncIterator[dict]:
        """Yields protocol events until (and including) `done`. `purpose` is an advisory hint (sdd ignores it)."""
        req = {"op": "go", "take_id": take_id, "seed": seed, "sut": sut, "signal_rate_hz": signal_rate_hz}
        if purpose:
            req["purpose"] = purpose
        await self._send(req)
        while True:
            msg = self._check(await self._line(event_timeout))
            if "ev" not in msg:
                continue
            yield msg
            if msg["ev"] == "done":
                return

    async def abort(self):
        await self._send({"op": "abort"})


async def ping(host: str, port: int, token: str) -> tuple[dict, float]:
    t = time.perf_counter()
    async with Bridge(host, port, token) as b:
        st = await b.request({"op": "status"})
        rtt = (time.perf_counter() - t) * 1000
        return {**b.hello, "status": st}, round(rtt, 2)
