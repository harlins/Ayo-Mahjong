import json
import sqlite3
import time
from datetime import datetime

from fastapi.testclient import TestClient

from app.config import settings
from app.main import BASE, app
from app.server.session import get_stats


def test_stats_events_are_counted(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "data_dir", tmp_path)
    c = TestClient(app)
    dev_a, dev_b = "aaaaaaaa-1111", "bbbbbbbb-2222"
    for body in (
        {"device": dev_a, "event": "install", "installed": True, "platform": "android"},
        {"device": dev_a, "event": "open", "installed": True, "platform": "android"},
        {"device": dev_a, "event": "game", "installed": True, "platform": "android", "ruleset": "beginner", "mode": "gambling"},
        {"device": dev_b, "event": "game", "platform": "ios", "ruleset": "orama108", "mode": "tournament"},
        {"device": "bad id!", "event": "game"},  # dropped
        {"device": dev_b, "event": "nonsense"},  # dropped
    ):
        assert c.post(f"{BASE}/api/stats", json=body).status_code == 204
    s = get_stats().summary(source="dev")  # the game on this server is the development preview
    assert (s["visitors"], s["players"], s["games"], s["installs"], s["games_installed"]) == (2, 2, 2, 1, 1)
    assert {x["key"]: x["games"] for x in s["by_table"]} == {"beginner": 1, "orama108": 1}
    assert get_stats().summary()["visitors"] == 0  # and production does not include it


def test_stats_every_number_follows_the_window_and_the_source(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "data_dir", tmp_path)
    now = datetime(2026, 5, 20, 15, 30).timestamp()
    hour, day = 3600, 86400
    old, back, dev = "old-device", "back-device", "dev-device"
    rows = [  # (age, device, event, app, table)
        (40 * day, old, "game", "ext:x", "hk"),
        (6 * day + 15 * hour, back, "open", "ext:x", None),  # 00:30 six days ago: the first of the 7 days
        (7 * day, old, "game", "ext:x", "hk"),  # the same time 7 days ago is already outside
        (30 * hour, back, "game", "ext:x", "mcr"),
        (2 * hour, back, "game", "ext:x", "mcr"),
        (2 * hour, dev, "game", "dev", "beginner"),
        (2 * hour, dev, "game", "main", "beginner"),
    ]
    st = get_stats()
    st.db.executemany("INSERT INTO events (ts, device, event, app, installed, platform, ruleset, mode) "
                      "VALUES (?, ?, ?, ?, 0, 'ios', ?, 'gambling')",
                      [(now - age, d, e, a, r) for age, d, e, a, r in rows])
    tables = lambda s: {x["key"]: x["games"] for x in s["by_table"]}  # noqa: E731
    want = {1: (1, {"mcr": 1}, "hour", 24), 7: (1, {"mcr": 2}, "day", 7), 30: (2, {"mcr": 2, "hk": 1}, "day", 30),
            0: (2, {"mcr": 2, "hk": 2}, "day", 41)}
    for days, (visitors, by_table, unit, n) in want.items():
        s = st.summary(now, days)
        assert (s["visitors"], tables(s), s["unit"], len(s["series"])) == (visitors, by_table, unit, n), days
        for part in ("series", "by_table", "by_mode", "by_platform", "by_app"):
            assert sum(x["games"] for x in s[part]) == s["games"], (days, part)
        for k in ("new", "installs"):
            assert sum(x[k] for x in s["series"]) == s[k], (days, k)
    assert st.summary(now, 7)["new"] == 1 and st.summary(now, 7)["returning"] == 1
    assert st.summary(now, 1)["new"] == 0
    assert tables(st.summary(now, 7, "dev")) == {"beginner": 1}
    assert tables(st.summary(now, 7, "all")) == {"mcr": 2, "beginner": 2}
    assert st.summary(now + 200 * day, 0)["unit"] == "month"


def test_stats_how_far_games_get(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "data_dir", tmp_path)
    # a database from before rounds were reported gets the new columns
    db = sqlite3.connect(tmp_path / "stats.sqlite3")
    db.execute("CREATE TABLE events (ts REAL NOT NULL, device TEXT NOT NULL, event TEXT NOT NULL, app TEXT NOT NULL, "
               "installed INTEGER NOT NULL, platform TEXT NOT NULL, ruleset TEXT, mode TEXT, version TEXT)")
    db.execute("INSERT INTO events VALUES (?, 'old-device', 'game', 'ext:x', 0, 'ios', 'hk', 'gambling', NULL)", (time.time(),))
    db.commit()
    db.close()
    c = TestClient(app)

    def send(**e: object) -> None:
        body = {"device": "aaaaaaaa-1111", "platform": "ios", "ruleset": "mcr", **e}
        assert c.post(f"{BASE}/ext/api/stats", content=json.dumps(body), headers={"Origin": "https://x.example"}).status_code == 204

    send(event="game", mode="tournament", game="a1")
    for n in range(1, 17):
        send(event="round", mode="tournament", game="a1", round=n, done=n == 16)
    send(event="game", mode="gambling", game="b2")
    send(event="round", mode="gambling", game="b2", round=1)
    send(event="game", mode="gambling", game="c3")  # left before the first round ended
    send(event="round", mode="gambling", game="not an id!", round=1)  # dropped
    s = get_stats().summary(days=7)
    assert s["games"] == 4 and s["players"] == 2  # rounds are not games
    assert s["progress"] == {
        "games": 3, "rounds": 17, "tournaments": 1, "tournaments_done": 1,
        "reached": [{"round": 1, "games": 2}, {"round": 2, "games": 1}, {"round": 3, "games": 1},
                    {"round": 5, "games": 1}, {"round": 10, "games": 1}],
    }


def test_stats_win_rates(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "data_dir", tmp_path)
    c = TestClient(app)

    def send(**e: object) -> None:
        body = {"device": "aaaaaaaa-1111", "event": "round", "platform": "ios", "game": "a1", "round": 1, **e}
        assert c.post(f"{BASE}/ext/api/stats", content=json.dumps(body), headers={"Origin": "https://x.example"}).status_code == 204

    easy = {"ruleset": "beginner", "mode": "gambling", "levels": "easy,easy,easy"}
    send(**easy, winners="0", zimo=True, points=2, jokers=False)
    send(**easy, winners="2", zimo=False, loser=0, points=1, jokers=False)
    send(**easy, winners="", jokers=False)  # a draw
    send(**easy, winners="1", zimo=False, loser=3, points=4, jokers=True)
    cup = {"ruleset": "hk", "mode": "tournament", "levels": "easy,hard,hard"}
    send(**cup, winners="2,3", zimo=False, loser=0, points=3, done=True, places="2,4,1,1")
    send(**easy, winners="7")  # no such seat: dropped
    send(**{**easy, "levels": "easy"}, winners="0")  # dropped
    send(ruleset="hk", mode="gambling")  # a version that did not report results: not part of the win rates
    r = get_stats().summary(days=7)["results"]
    rounds = {(x["table"], x["mode"], x["against"]): (x["rounds"], x["draws"]) for x in r["rounds"]}
    assert rounds == {("beginner", "gambling", "easy"): (3, 1), ("beginner+joker", "gambling", "easy"): (1, 0),
                      ("hk", "tournament", "mixed"): (1, 0)}
    seats = {(x["table"], x["who"]): (x["rounds"], x["wins"], x["dealt"], x["cups"], x["cups_won"]) for x in r["seats"]}
    assert seats == {
        ("beginner", "player"): (3, 1, 1, 0, 0), ("beginner", "easy"): (9, 1, 0, 0, 0),
        ("beginner+joker", "player"): (1, 0, 0, 0, 0), ("beginner+joker", "easy"): (3, 1, 1, 0, 0),
        ("hk", "player"): (1, 0, 1, 1, 0), ("hk", "easy"): (1, 0, 0, 1, 0), ("hk", "hard"): (2, 2, 0, 2, 2),
    }
    assert get_stats().summary(days=7, source="dev")["results"] == {"rounds": [], "seats": []}


def test_stats_dashboard(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "data_dir", tmp_path)
    c = TestClient(app)
    c.post(f"{BASE}/api/stats", json={"device": "cccccccc-3333", "event": "install", "installed": True, "platform": "ios"})
    assert "Ayo Mahjong" in c.get(f"{BASE}/stats").text
    s = c.get(f"{BASE}/api/stats/summary?days=7&source=dev").json()
    assert s["installs"] == 1 and s["series"][-1]["new"] == 1 and s["series"][-1]["installs"] == 1
    assert c.get(f"{BASE}/api/stats/summary?days=0&source=nonsense").json()["source"] == "prod"
    monkeypatch.setattr(settings, "stats_key", "rahasia")
    assert c.get(f"{BASE}/stats").status_code == 404
    assert c.get(f"{BASE}/api/stats/summary").status_code == 404
    assert c.get(f"{BASE}/stats?key=rahasia").status_code == 200


def test_stats_from_a_copy_hosted_elsewhere(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "data_dir", tmp_path)
    c = TestClient(app)
    body = '{"device": "dddddddd-4444", "event": "game", "platform": "android", "ruleset": "hk", "mode": "gambling"}'
    r = c.post(f"{BASE}/ext/api/stats", content=body, headers={"Content-Type": "text/plain", "Origin": "https://game.example.com"})
    assert r.status_code == 204
    assert c.post(f"{BASE}/ext/api/stats", content="not json", headers={"Content-Type": "text/plain"}).status_code == 204
    s = get_stats().summary()
    assert s["games"] == 1 and [x["key"] for x in s["by_app"]] == ["ext:game.example.com"]


def test_stats_new_installs_and_plays_per_source(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "data_dir", tmp_path)
    c = TestClient(app)
    ios, droid, web, dev = "eeeeeeee-0001", "eeeeeeee-0002", "eeeeeeee-0003", "eeeeeeee-0004"
    # an iPhone has no appinstalled event: its first event from the installed app is its install
    def pages(**e: object) -> None:  # the copy on GitHub Pages posts here, as text/plain
        c.post(f"{BASE}/ext/api/stats", content=json.dumps(e),
               headers={"Content-Type": "text/plain", "Origin": "https://harlins.github.io"})

    pages(device=ios, event="open", platform="ios")
    pages(device=ios, event="game", installed=True, platform="ios")
    pages(device=droid, event="install", installed=True, platform="android")
    pages(device=droid, event="game", installed=True, platform="android")
    pages(device=web, event="game", platform="desktop")
    # production is the copy on GitHub Pages; the game on this server ("dev") and the old /ts-dev preview are
    # development, left out unless asked for
    c.post(f"{BASE}/api/stats", json={"device": dev, "event": "game", "installed": True, "platform": "desktop"})
    get_stats().add({"device": dev, "event": "game", "app": "ts-dev", "installed": False, "platform": "desktop"})
    get_stats().add({"device": web, "event": "game", "app": "main", "installed": False, "platform": "desktop"})
    s = get_stats().summary(days=7)
    assert s["installs"] == 2 and {x["key"]: x["games"] for x in s["by_platform"]} == {"ios": 1, "android": 1, "desktop": 1}
    s = get_stats().summary(days=7, source="all")
    assert {x["key"]: x["games"] for x in s["by_app"]} == {"ext:harlins.github.io": 3, "main": 1, "dev": 1, "ts-dev": 1}


def test_old_preview_paths_go_to_the_game():
    c = TestClient(app)
    for path in ("ts", "ts/", "ts-dev/", "ts-dev/assets/x.js"):
        r = c.get(f"{BASE}/{path}", follow_redirects=False)
        assert r.status_code == 301 and r.headers["location"] == f"{BASE}/", path
