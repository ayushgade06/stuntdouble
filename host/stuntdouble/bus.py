"""In-process pub/sub with history, so late SSE subscribers replay what they missed."""
from __future__ import annotations

import asyncio
from collections import defaultdict


class Bus:
    def __init__(self):
        self.history: dict[str, list[tuple[str, dict]]] = defaultdict(list)
        self.subs: dict[str, list[asyncio.Queue]] = defaultdict(list)
        self.closed: set[str] = set()

    def publish(self, topic: str, event: str, data: dict):
        self.history[topic].append((event, data))
        for q in self.subs[topic]:
            q.put_nowait((event, data))

    def close(self, topic: str):
        self.closed.add(topic)
        for q in self.subs[topic]:
            q.put_nowait(None)

    async def subscribe(self, topic: str):
        """Yields (event, data): history first, then live, until the topic closes."""
        q: asyncio.Queue = asyncio.Queue()
        for item in list(self.history.get(topic, [])):
            q.put_nowait(item)
        if topic in self.closed:
            q.put_nowait(None)
        else:
            self.subs[topic].append(q)
        try:
            while (item := await q.get()) is not None:
                yield item
        finally:
            if q in self.subs.get(topic, []):
                self.subs[topic].remove(q)

    def forget(self, topic: str):
        """Drop a closed topic's history (finished takes are replayed from their event log instead)."""
        self.history.pop(topic, None)
        self.closed.discard(topic)
        self.subs.pop(topic, None)

    def known(self, topic: str) -> bool:
        return topic in self.history or topic in self.closed
