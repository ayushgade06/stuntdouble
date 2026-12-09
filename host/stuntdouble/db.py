"""SQLite persistence (plan §19.4) under $SD_HOME (default ~/.stuntdouble). Per-take event logs: runs/<take_id>.jsonl.gz."""
from __future__ import annotations

import json
import os
import sqlite3
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path

SCHEMA = """
CREATE TABLE IF NOT EXISTS targets(id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL, host TEXT NOT NULL, port INTEGER NOT NULL,
  token TEXT NOT NULL, kind TEXT, qnx TEXT, arch TEXT, cpus INTEGER, rtt_ms REAL, devices_json TEXT, suts_json TEXT,
  status TEXT NOT NULL DEFAULT 'unknown', last_seen TEXT);
CREATE TABLE IF NOT EXISTS scenes(id TEXT PRIMARY KEY, name TEXT NOT NULL, path TEXT NOT NULL, yaml_sha TEXT NOT NULL, reel_sha TEXT,
  created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS campaigns(id TEXT PRIMARY KEY, scene_id TEXT NOT NULL REFERENCES scenes(id), target_id TEXT NOT NULL REFERENCES targets(id),
  strategy TEXT NOT NULL CHECK (strategy IN ('agent','random')), budget INTEGER NOT NULL, seed INTEGER NOT NULL, model TEXT, sut TEXT,
  status TEXT NOT NULL CHECK (status IN ('running','finished','stopped','error')), error TEXT,
  started_at TEXT NOT NULL, finished_at TEXT, summary_json TEXT);
CREATE TABLE IF NOT EXISTS takes(id TEXT PRIMARY KEY, campaign_id TEXT REFERENCES campaigns(id), scene_id TEXT NOT NULL REFERENCES scenes(id),
  target_id TEXT NOT NULL REFERENCES targets(id), idx INTEGER,
  purpose TEXT NOT NULL CHECK (purpose IN ('baseline','search','minimize','verify','manual')),
  stunts_json TEXT NOT NULL, seed INTEGER NOT NULL, sut TEXT, hypothesis TEXT,
  verdict TEXT CHECK (verdict IN ('pass','fail','crash','invalid','error')), props_json TEXT, stats_json TEXT,
  stream_sha TEXT, events_path TEXT, started_at TEXT NOT NULL, duration_ms INTEGER, error TEXT);
CREATE INDEX IF NOT EXISTS takes_by_campaign ON takes(campaign_id, started_at);
CREATE INDEX IF NOT EXISTS takes_by_started ON takes(started_at);
CREATE TABLE IF NOT EXISTS findings(id TEXT PRIMARY KEY, campaign_id TEXT NOT NULL REFERENCES campaigns(id), prop TEXT NOT NULL,
  original_take TEXT NOT NULL REFERENCES takes(id), original_stunts_json TEXT NOT NULL, minimal_stunts_json TEXT NOT NULL,
  repro_k INTEGER NOT NULL, repro_n INTEGER NOT NULL, cut_path TEXT NOT NULL, cut_yaml TEXT NOT NULL, cut_cli TEXT NOT NULL,
  mechanism TEXT, steps_json TEXT NOT NULL, report_md TEXT);
"""


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds")


def new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:12]}"


def home() -> Path:
    p = Path(os.environ.get("SD_HOME") or Path.home() / ".stuntdouble")
    (p / "runs").mkdir(parents=True, exist_ok=True)
    (p / "cuts").mkdir(parents=True, exist_ok=True)
    return p


class DB:
    def __init__(self, path: Path | None = None):
        self.path = path or home() / "sd.db"
        self.lock = threading.RLock()
        self.c = sqlite3.connect(self.path, check_same_thread=False)
        self.c.row_factory = sqlite3.Row
        self.c.execute("PRAGMA foreign_keys=ON")
        self.c.execute("PRAGMA journal_mode=WAL")
        self.c.executescript(SCHEMA)

    def x(self, sql: str, args=()) -> sqlite3.Cursor:
        with self.lock:
            cur = self.c.execute(sql, args)
            self.c.commit()
            return cur

    def one(self, sql: str, args=()) -> dict | None:
        with self.lock:
            r = self.c.execute(sql, args).fetchone()
            return dict(r) if r else None

    def all(self, sql: str, args=()) -> list[dict]:
        with self.lock:
            return [dict(r) for r in self.c.execute(sql, args).fetchall()]

    def insert(self, table: str, row: dict):
        cols = ",".join(row)
        self.x(f"INSERT INTO {table}({cols}) VALUES({','.join('?' * len(row))})", tuple(row.values()))

    def update(self, table: str, id_: str, **cols):
        if cols:
            self.x(f"UPDATE {table} SET {','.join(f'{k}=?' for k in cols)} WHERE id=?", (*cols.values(), id_))


def j(v) -> str:
    return json.dumps(v, separators=(",", ":"))


def uj(s: str | None, default=None):
    return json.loads(s) if s else default
