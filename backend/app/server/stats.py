"""Usage statistics of the game: how many devices installed or play it, and how often.

The app sends a small event (a random device id kept in the browser, no personal data, no IP address) when it
is installed, when it is opened, when a new game starts (also the offline-limit check) and when a round of that
game ends (a random id per game links them, so it shows how far games get, and who wins).
Read it with ``python scripts/stats.py``.
"""

from __future__ import annotations

import sqlite3
import threading
import time
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

EVENTS = {"install", "open", "game", "round"}
PLATFORMS = {"android", "ios", "desktop", "other"}
# columns added after the first version (2026-12), all from the event of the same name
ADDED = {"game": "TEXT", "round": "INTEGER", "done": "INTEGER", "levels": "TEXT", "winners": "TEXT", "zimo": "INTEGER",
         "loser": "INTEGER", "points": "INTEGER", "jokers": "INTEGER", "places": "TEXT"}
PROGRESS = (1, 2, 3, 5, 10)  # rounds shown in "how far games get"
# production is any copy hosted elsewhere (GitHub Pages: "ext:harlins.github.io"); "dev" is the preview on this
# server ("ts-dev" before it). "main" and "ts" are this server's days as the live game: only under "all".
SOURCES = {
    "prod": "app = 'ext' OR app LIKE 'ext:%'",
    "dev": "app IN ('dev', 'ts-dev')",
    "all": "1",
}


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
            have = {r[1] for r in self.db.execute("PRAGMA table_info(events)")}
            for col, kind in ADDED.items():
                if col not in have:
                    self.db.execute(f"ALTER TABLE events ADD COLUMN {col} {kind}")
            self.db.execute("CREATE INDEX IF NOT EXISTS events_ts ON events (ts)")
            self.db.execute("CREATE INDEX IF NOT EXISTS events_device ON events (device)")
            self.db.commit()

    def add(self, e: dict[str, Any]) -> None:
        with self.lock:
            self.db.execute(
                "INSERT INTO events (ts, device, event, app, installed, platform, ruleset, mode, version, "
                f"{', '.join(ADDED)}) VALUES ({', '.join('?' * (9 + len(ADDED)))})",
                (time.time(), e["device"], e["event"], e["app"], int(e["installed"]), e["platform"],
                 e.get("ruleset"), e.get("mode"), e.get("version"), *(e.get(c) for c in ADDED)),
            )
            self.db.commit()

    def summary(self, now: float | None = None, days: int = 30, source: str = "prod") -> dict[str, Any]:
        """Everything the dashboard shows, all for one window and one source, so the numbers always add up.

        days: 1 = the last 24 clock hours, n = today and the n - 1 days before it, 0 = since the first event.
        source: a key of SOURCES. Devices are counted once per number: visitors (any event), players (started a
        game), new (first event ever), returning (seen on two or more days of the window)."""
        t = datetime.fromtimestamp(now or time.time())
        src = f"(SELECT * FROM events WHERE {SOURCES[source]})"
        with self.lock:
            q = lambda sql, *a: self.db.execute(sql.replace("{E}", src), a).fetchall()  # noqa: E731
            midnight = t.replace(hour=0, minute=0, second=0, microsecond=0)
            if days == 1:
                start = t.replace(minute=0, second=0, microsecond=0) - timedelta(hours=23)
            elif days:
                start = midnight - timedelta(days=days - 1)
            else:
                first = q("SELECT MIN(ts) FROM {E}")[0][0]
                start = midnight if first is None else datetime.fromtimestamp(first).replace(
                    hour=0, minute=0, second=0, microsecond=0)
            unit = "hour" if days == 1 else "day" if (midnight - start).days < 120 else "month"
            fmt = {"hour": "%Y-%m-%d %H", "day": "%Y-%m-%d", "month": "%Y-%m"}[unit]
            slot = f"strftime('{fmt}', ts, 'unixepoch', 'localtime')"
            since = start.timestamp()
            counts = ("COUNT(DISTINCT device), COUNT(DISTINCT CASE WHEN event = 'game' THEN device END), "
                      "COALESCE(SUM(event = 'game'), 0)")
            first_seen = "(SELECT device, MIN(ts) AS ts FROM {E} GROUP BY device)"
            # a device's first sign of being installed: the appinstalled event (Android, desktop Chrome) or its
            # first event from the installed app (the only sign on an iPhone, which has no appinstalled event)
            first_install = ("(SELECT device, MIN(ts) AS ts FROM {E} WHERE event = 'install' OR installed = 1 "
                             "GROUP BY device)")

            def group(col: str, only_games: bool = False) -> list[dict[str, Any]]:
                where = "ts >= ?" + (" AND event = 'game'" if only_games else "")
                return [{"key": k, "visitors": v, "players": p, "games": g} for k, v, p, g in q(
                    f"SELECT COALESCE({col}, '?'), {counts} FROM {{E}} WHERE {where} GROUP BY 1 ORDER BY 4 DESC, 2 DESC",
                    since)]

            visitors, players, games = q(f"SELECT {counts} FROM {{E}} WHERE ts >= ?", since)[0]
            out: dict[str, Any] = {
                "days": days, "source": source, "unit": unit, "start": start.strftime("%Y-%m-%d"),
                "visitors": visitors, "players": players, "games": games,
                "new": q(f"SELECT COUNT(*) FROM {first_seen} WHERE ts >= ?", since)[0][0],
                "returning": q(
                    "SELECT COUNT(*) FROM (SELECT device FROM {E} WHERE ts >= ? GROUP BY device "
                    "HAVING COUNT(DISTINCT date(ts, 'unixepoch', 'localtime')) > 1)", since)[0][0],
                "installs": q(f"SELECT COUNT(*) FROM {first_install} WHERE ts >= ?", since)[0][0],
                "games_installed": q(
                    "SELECT COUNT(*) FROM {E} WHERE event = 'game' AND installed = 1 AND ts >= ?", since)[0][0],
                "by_platform": group("platform"), "by_app": group("app"),
                "by_table": group("ruleset", True), "by_mode": group("mode", True),
            }
            # how far the games started in this window got: only games whose app also reports its rounds
            depth = q(
                "SELECT s.mode, COALESCE(r.n, 0), COALESCE(r.done, 0) FROM "
                "(SELECT game, MIN(mode) AS mode FROM {E} WHERE event = 'game' AND game IS NOT NULL AND ts >= ? "
                "GROUP BY game) s LEFT JOIN (SELECT game, MAX(round) AS n, MAX(done) AS done FROM {E} "
                "WHERE event = 'round' GROUP BY game) r ON r.game = s.game", since)
            cups = [d for mode, _, d in depth if mode == "tournament"]
            out["progress"] = {
                "games": len(depth),
                "rounds": sum(n for _, n, _ in depth),
                "reached": [{"round": k, "games": sum(n >= k for _, n, _ in depth)} for k in PROGRESS],
                "tournaments": len(cups), "tournaments_done": sum(map(bool, cups)),
            }
            # win rates: one row per table, mode, opponents and player (you or a bot level); the page adds them up
            cube: dict[tuple[str, ...], list[int]] = {}
            rounds: dict[tuple[str, ...], list[int]] = {}
            cups_by: dict[tuple[str, ...], list[int]] = {}
            for table, jokers, mode, levels, won, loser, places, n in q(
                    "SELECT COALESCE(ruleset, '?'), COALESCE(jokers, 0), COALESCE(mode, '?'), levels, winners, loser, places, "
                    "COUNT(*) FROM {E} WHERE event = 'round' AND winners IS NOT NULL AND levels IS NOT NULL AND ts >= ? "
                    "GROUP BY 1, 2, 3, 4, 5, 6, 7", since):
                bots = levels.split(",")
                winners = {int(x) for x in won.split(",")} if won else set()
                # only the Beginner table is played both ways often enough to tell apart
                key = (f"{table}+joker" if table == "beginner" and jokers else table, mode,
                       bots[0] if len(set(bots)) == 1 else "mixed")
                r = rounds.setdefault(key, [0, 0])
                r[0] += n
                r[1] += 0 if winners else n
                for seat, who in enumerate(["player", *bots]):
                    c = cube.setdefault((*key, who), [0, 0, 0])
                    c[0] += n
                    c[1] += n if seat in winners else 0
                    c[2] += n if seat == loser else 0
                    if places:
                        t3 = cups_by.setdefault((*key, who), [0, 0])
                        t3[0] += n
                        t3[1] += n if places.split(",")[seat] == "1" else 0
            names = ("table", "mode", "against")
            out["results"] = {
                "rounds": [{**dict(zip(names, k)), "rounds": n, "draws": d} for k, (n, d) in rounds.items()],
                "seats": [{**dict(zip((*names, "who"), k)), "rounds": n, "wins": w, "dealt": d,
                           "cups": cups_by.get(k, [0, 0])[0], "cups_won": cups_by.get(k, [0, 0])[1]}
                          for k, (n, w, d) in cube.items()],
            }
            # every slot of the window, also the quiet ones: a gap reads as zero
            slots: dict[str, dict[str, Any]] = {}
            at = start.replace(day=1) if unit == "month" else start
            while at <= t:
                slots[at.strftime(fmt)] = {"slot": at.strftime(fmt), "visitors": 0, "players": 0, "games": 0,
                                           "new": 0, "installs": 0}
                at = (at + timedelta(hours=1) if unit == "hour" else at + timedelta(days=1) if unit == "day"
                      else (at + timedelta(days=32)).replace(day=1))
            for k, v, p, g in q(f"SELECT {slot}, {counts} FROM {{E}} WHERE ts >= ? GROUP BY 1", since):
                slots[k].update(visitors=v, players=p, games=g)
            for name, rows in (("new", first_seen), ("installs", first_install)):
                for k, n in q(f"SELECT {slot}, COUNT(*) FROM {rows} WHERE ts >= ? GROUP BY 1", since):
                    slots[k][name] = n
            out["series"] = list(slots.values())
            return out
