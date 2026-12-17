"""Usage statistics of the game: how many devices installed or play it, and how often.

The app sends a small event (a random device id kept in the browser, no personal data, no IP address) when it
is installed, when it is opened and when a new game starts (that last one is also the offline-limit check).
Read it with ``python scripts/stats.py``.
"""

from __future__ import annotations

import sqlite3
import threading
import time
from pathlib import Path
from typing import Any

EVENTS = {"install", "open", "game"}
PLATFORMS = {"android", "ios", "desktop", "other"}


class StatsStore:
    def __init__(self, path: Path) -> None:
        self.path = path
        path.parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(str(path), check_same_thread=False)
        self.lock = threading.Lock()
        with self.lock:
            self.db.execute(
                "CREATE TABLE IF NOT EXISTS events (ts REAL NOT NULL, device TEXT NOT NULL, event TEXT NOT NULL, "
                "app TEXT NOT NULL, installed INTEGER NOT NULL, platform TEXT NOT NULL, ruleset TEXT, mode TEXT, "
                "version TEXT)"
            )
            self.db.execute("CREATE INDEX IF NOT EXISTS events_ts ON events (ts)")
            self.db.execute("CREATE INDEX IF NOT EXISTS events_device ON events (device)")
            self.db.commit()

    def add(self, e: dict[str, Any]) -> None:
        with self.lock:
            self.db.execute(
                "INSERT INTO events VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (time.time(), e["device"], e["event"], e["app"], int(e["installed"]), e["platform"],
                 e.get("ruleset"), e.get("mode"), e.get("version")),
            )
            self.db.commit()

    def summary(self, now: float | None = None, days: int = 14) -> dict[str, Any]:
        """Devices (all, installed, active), games and opens, per platform, table, mode and day."""
        now = now or time.time()
        q = lambda sql, *a: self.db.execute(sql, a).fetchall()
        day = 86400
        installed = "device IN (SELECT device FROM events WHERE event = 'install' OR installed = 1)"
        out: dict[str, Any] = {
            "devices": q("SELECT COUNT(DISTINCT device) FROM events")[0][0],
            "installed_devices": q(f"SELECT COUNT(DISTINCT device) FROM events WHERE {installed}")[0][0],
            "installed_by_platform": dict(q(
                f"SELECT platform, COUNT(DISTINCT device) FROM events WHERE {installed} GROUP BY platform")),
            "active": {
                f"{n}d": q("SELECT COUNT(DISTINCT device) FROM events WHERE ts >= ?", now - n * day)[0][0]
                for n in (1, 7, 30)
            },
            "games": q("SELECT COUNT(*) FROM events WHERE event = 'game'")[0][0],
            "games_installed": q("SELECT COUNT(*) FROM events WHERE event = 'game' AND installed = 1")[0][0],
            "opens": q("SELECT COUNT(*) FROM events WHERE event = 'open'")[0][0],
            "installs": q("SELECT COUNT(DISTINCT device) FROM events WHERE event = 'install'")[0][0],
            "games_by_platform": dict(q(
                "SELECT platform, COUNT(*) FROM events WHERE event = 'game' GROUP BY 1 ORDER BY 2 DESC")),
            "games_by_table": dict(q(
                "SELECT COALESCE(ruleset, '?'), COUNT(*) FROM events WHERE event = 'game' GROUP BY 1 ORDER BY 2 DESC")),
            "games_by_mode": dict(q(
                "SELECT COALESCE(mode, '?'), COUNT(*) FROM events WHERE event = 'game' GROUP BY 1 ORDER BY 2 DESC")),
            "by_app": dict(q("SELECT app, COUNT(DISTINCT device) FROM events GROUP BY app")),
            "per_day": [
                {"day": d, "devices": dv, "games": g, "opens": o, "installs": i, "new": n}
                for d, dv, g, o, i, n in q(
                    "SELECT date(ts, 'unixepoch', 'localtime') AS d, COUNT(DISTINCT device), "
                    "SUM(event = 'game'), SUM(event = 'open'), COUNT(DISTINCT CASE WHEN event = 'install' "
                    "THEN device END), COUNT(DISTINCT CASE WHEN ts = (SELECT MIN(ts) FROM events f WHERE "
                    "f.device = e.device) THEN device END) FROM events e WHERE ts >= ? GROUP BY d ORDER BY d",
                    now - days * day,
                )
            ],
        }
        return out
