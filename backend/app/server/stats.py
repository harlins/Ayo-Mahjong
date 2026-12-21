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

    def summary(self, now: float | None = None, days: int = 14, include_dev: bool = False) -> dict[str, Any]:
        """Devices (all, installed, active), games and opens, per platform, table, mode and day; and for the last
        `days` days the new installs and the games per source (app) and platform. The development preview
        (app dev, and ts-dev before it) is left out unless include_dev."""
        now = now or time.time()
        since = now - days * 86400
        src = "events" if include_dev else "(SELECT * FROM events WHERE app NOT IN ('dev', 'ts-dev'))"
        q = lambda sql, *a: self.db.execute(sql.replace("{E}", src), a).fetchall()
        day = 86400
        installed = "device IN (SELECT device FROM {E} WHERE event = 'install' OR installed = 1)"
        # a device's first sign of being installed: the appinstalled event (Android, desktop Chrome) or its first
        # event from the installed app (the only sign on an iPhone, which has no appinstalled event)
        first_install = (
            "SELECT device, app, platform, MIN(ts) AS ts FROM {E} WHERE event = 'install' OR installed = 1 "
            "GROUP BY device"
        )

        def matrix(rows: list[tuple[str, str, int]]) -> dict[str, dict[str, int]]:
            out: dict[str, dict[str, int]] = {}
            for app, plat, n in rows:
                out.setdefault(app, {})[plat] = n
            return out

        out: dict[str, Any] = {
            "devices": q("SELECT COUNT(DISTINCT device) FROM {E}")[0][0],
            "installed_devices": q(f"SELECT COUNT(DISTINCT device) FROM {{E}} WHERE {installed}")[0][0],
            "installed_by_platform": dict(q(
                f"SELECT platform, COUNT(DISTINCT device) FROM {{E}} WHERE {installed} GROUP BY platform")),
            "active": {
                f"{n}d": q("SELECT COUNT(DISTINCT device) FROM {E} WHERE ts >= ?", now - n * day)[0][0]
                for n in (1, 7, 30)
            },
            "games": q("SELECT COUNT(*) FROM {E} WHERE event = 'game'")[0][0],
            "games_installed": q("SELECT COUNT(*) FROM {E} WHERE event = 'game' AND installed = 1")[0][0],
            "opens": q("SELECT COUNT(*) FROM {E} WHERE event = 'open'")[0][0],
            "installs": q("SELECT COUNT(DISTINCT device) FROM {E} WHERE event = 'install'")[0][0],
            "games_by_platform": dict(q(
                "SELECT platform, COUNT(*) FROM {E} WHERE event = 'game' GROUP BY 1 ORDER BY 2 DESC")),
            "games_by_table": dict(q(
                "SELECT COALESCE(ruleset, '?'), COUNT(*) FROM {E} WHERE event = 'game' GROUP BY 1 ORDER BY 2 DESC")),
            "games_by_mode": dict(q(
                "SELECT COALESCE(mode, '?'), COUNT(*) FROM {E} WHERE event = 'game' GROUP BY 1 ORDER BY 2 DESC")),
            "by_app": dict(q("SELECT app, COUNT(DISTINCT device) FROM {E} GROUP BY app")),
            # the last `days` days, per source (app) and platform
            "range": {
                "days": days,
                "include_dev": include_dev,
                "games": matrix(q(
                    "SELECT app, platform, COUNT(*) FROM {E} WHERE event = 'game' AND ts >= ? GROUP BY 1, 2", since)),
                "games_installed": q(
                    "SELECT COUNT(*) FROM {E} WHERE event = 'game' AND installed = 1 AND ts >= ?", since)[0][0],
                "new_installs": matrix(q(
                    f"SELECT app, platform, COUNT(*) FROM ({first_install}) WHERE ts >= ? GROUP BY 1, 2", since)),
                "players": matrix(q(
                    "SELECT app, platform, COUNT(DISTINCT device) FROM {E} WHERE event = 'game' AND ts >= ? "
                    "GROUP BY 1, 2", since)),
            },
        }
        # per local day over the range, and per local hour over the last 24 hours (the 1-day view)
        for name, bucket, start in (("per_day", "date(ts, 'unixepoch', 'localtime')", since),
                                    ("per_hour", "strftime('%Y-%m-%d %H', ts, 'unixepoch', 'localtime')", now - day)):
            out[name] = [
                {"day": d, "devices": dv, "games": g, "opens": o, "installs": i, "new": n}
                for d, dv, g, o, i, n in q(
                    f"SELECT {bucket} AS d, COUNT(DISTINCT device), "
                    "SUM(event = 'game'), SUM(event = 'open'), COUNT(DISTINCT CASE WHEN event = 'install' "
                    "THEN device END), COUNT(DISTINCT CASE WHEN ts = (SELECT MIN(ts) FROM {E} f WHERE "
                    "f.device = e.device) THEN device END) FROM {E} e WHERE ts >= ? GROUP BY d ORDER BY d",
                    start,
                )
            ]
            new_per = dict(q(f"SELECT {bucket}, COUNT(*) FROM ({first_install}) WHERE ts >= ? GROUP BY 1", start))
            for r in out[name]:
                r["new_installs"] = new_per.get(r["day"], 0)
        return out
