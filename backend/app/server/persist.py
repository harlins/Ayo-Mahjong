"""Running games kept on disk, so a refresh or a server restart resumes the same game.

Each session is pickled (the Match with its Game, plus the session's own settings) into SQLite,
keyed by session id and indexed by the device that started it. Only the server writes these rows.
"""

from __future__ import annotations

import pickle
import sqlite3
import threading
import time
from pathlib import Path
from typing import Any

KEEP_DAYS = 14


class SessionDB:
    def __init__(self, path: Path) -> None:
        self.path = path
        path.parent.mkdir(parents=True, exist_ok=True)
        self.lock = threading.Lock()
        self.db = sqlite3.connect(str(path), check_same_thread=False)
        self.db.execute("PRAGMA journal_mode=WAL")
        self.db.execute("CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, device_id TEXT,"
                        " data BLOB NOT NULL, updated REAL NOT NULL)")
        self.db.execute("CREATE INDEX IF NOT EXISTS sessions_device ON sessions (device_id, updated)")
        self.db.execute("DELETE FROM sessions WHERE updated < ?", (time.time() - KEEP_DAYS * 86400,))
        self.db.commit()

    def save(self, sid: str, device_id: str | None, state: dict[str, Any]) -> None:
        blob = pickle.dumps(state, protocol=pickle.HIGHEST_PROTOCOL)
        with self.lock:
            self.db.execute("INSERT INTO sessions (id, device_id, data, updated) VALUES (?, ?, ?, ?) "
                            "ON CONFLICT(id) DO UPDATE SET data=excluded.data, updated=excluded.updated",
                            (sid, device_id, blob, time.time()))
            self.db.commit()

    def load(self, sid: str) -> dict[str, Any] | None:
        with self.lock:
            row = self.db.execute("SELECT data FROM sessions WHERE id=?", (sid,)).fetchone()
        return pickle.loads(row[0]) if row else None

    def latest_for(self, device_id: str) -> str | None:
        with self.lock:
            row = self.db.execute("SELECT id FROM sessions WHERE device_id=? ORDER BY updated DESC LIMIT 1",
                                  (device_id,)).fetchone()
        return row[0] if row else None

    def delete(self, sid: str) -> None:
        with self.lock:
            self.db.execute("DELETE FROM sessions WHERE id=?", (sid,))
            self.db.commit()
