import json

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
    s = get_stats().summary(include_dev=True)  # the game on this server is the development preview
    assert s["devices"] == 2
    assert s["installed_devices"] == 1
    assert s["installed_by_platform"] == {"android": 1}
    assert s["games"] == 2 and s["games_installed"] == 1 and s["opens"] == 1
    assert s["games_by_table"] == {"beginner": 1, "orama108": 1}
    assert s["active"]["1d"] == 2


def test_stats_dashboard(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "data_dir", tmp_path)
    c = TestClient(app)
    c.post(f"{BASE}/api/stats", json={"device": "cccccccc-3333", "event": "install", "installed": True, "platform": "ios"})
    assert "Ayo Mahjong" in c.get(f"{BASE}/stats").text
    s = c.get(f"{BASE}/api/stats/summary?days=7&dev=1").json()
    assert s["installs"] == 1 and s["per_day"][0]["new"] == 1 and s["per_day"][0]["installs"] == 1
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
    assert s["games"] == 1 and s["by_app"] == {"ext:game.example.com": 1}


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
    r = get_stats().summary(days=7)["range"]
    assert r["new_installs"] == {"ext:harlins.github.io": {"ios": 1, "android": 1}}
    assert r["games"] == {"ext:harlins.github.io": {"ios": 1, "android": 1, "desktop": 1}, "main": {"desktop": 1}}
    assert get_stats().summary(days=7)["per_day"][-1]["new_installs"] == 2
    # the 1-day view: the last 24 hours per hour, same fields
    one = get_stats().summary(days=1)
    assert sum(h["games"] for h in one["per_hour"]) == 4 and one["per_hour"][-1]["new_installs"] == 2
    assert len(one["per_hour"][-1]["day"]) == 13  # "YYYY-MM-DD HH"
    r = get_stats().summary(days=7, include_dev=True)["range"]
    assert r["games"]["dev"] == {"desktop": 1} and r["games"]["ts-dev"] == {"desktop": 1}


def test_old_preview_paths_go_to_the_game():
    c = TestClient(app)
    for path in ("ts", "ts/", "ts-dev/", "ts-dev/assets/x.js"):
        r = c.get(f"{BASE}/{path}", follow_redirects=False)
        assert r.status_code == 301 and r.headers["location"] == f"{BASE}/", path
