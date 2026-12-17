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
    s = get_stats().summary()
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
    s = c.get(f"{BASE}/api/stats/summary?days=7").json()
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
