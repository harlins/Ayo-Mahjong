from fastapi.testclient import TestClient

from app.config import settings
from app.main import app


def test_full_hand_over_websocket():
    settings.bot_delay_s = 0.0
    client = TestClient(app)
    assert client.get(f"{settings.base_path}/api/health").json() == {"ok": True}
    cfg = client.get(f"{settings.base_path}/api/config").json()
    assert cfg["reference"]
    gid = client.post(f"{settings.base_path}/api/games", json={
        "rules": {"min_points": 0, "claim_timeout_s": 5},
        "opponents": ["easy", "normal", "hard"], "use_llm": False, "seed": 7,
    }).json()["id"]
    with client.websocket_connect(f"{settings.base_path}/ws/games/{gid}") as ws:
        first = ws.receive_json()
        assert first["type"] == "state" and first["full"] and first["reference"]
        hand_end = None
        for _ in range(3000):
            msg = ws.receive_json()
            if msg["type"] != "state":
                continue
            if msg["hand_end"]:
                hand_end = msg["hand_end"]
                break
            view = msg["view"]
            acts = view["actions"]
            if 0 not in view["awaiting"] or not acts:
                continue
            win = next((a for a in acts if a["type"] == "win" and a["enabled"]), None)
            if win:
                ws.send_json({"type": "action", "action": {"type": "win"}})
            elif view["phase"] == "play":
                d = next(a for a in acts if a["type"] == "discard" and a["enabled"])
                ws.send_json({"type": "action", "action": {"type": "discard", "tile": d["tile"]}})
            else:
                ws.send_json({"type": "action", "action": {"type": "pass"}})
        assert hand_end is not None
        assert len(hand_end["deltas"]) == 4
        # opponents' hands are hidden during play
        assert first["view"]["players"][1]["hand"] is None


def test_gambling_wallet_flow(tmp_path):
    settings.bot_delay_s = 0.0
    settings.data_dir = tmp_path
    client = TestClient(app)
    b = settings.base_path
    dev = "test-device-0001"
    assert client.post(f"{b}/api/games", json={"rules": {"match_mode": "gambling"}}).status_code == 400
    w = client.get(f"{b}/api/wallet/{dev}").json()
    assert w["player"] == 10000 and not w["bankrupt"]
    gid = client.post(f"{b}/api/games", json={"rules": {"match_mode": "gambling", "min_points": 0},
                                              "use_llm": False, "seed": 3, "device_id": dev}).json()["id"]
    with client.websocket_connect(f"{b}/ws/games/{gid}") as ws:
        first = ws.receive_json()
        assert first["match"]["mode"] == "gambling" and first["match"]["scores"] == [10000] * 4
        rec = None
        for _ in range(3000):
            msg = ws.receive_json()
            if msg["type"] == "state" and msg["hand_end"]:
                rec = msg["hand_end"]
                break
            v = msg.get("view") if msg["type"] == "state" else None
            if v and v["actions"]:
                acts = v["actions"]
                a = next((x for x in acts if x["type"] == "win" and x.get("enabled", True)), None) \
                    or next((x for x in acts if x["type"] == "pass"), None) \
                    or next(x for x in acts if x["type"] == "discard" and x.get("enabled", True))
                ws.send_json({"type": "action", "action": {k: a[k] for k in ("type", "tile", "tiles") if k in a}})
        assert rec is not None
        assert sum(rec["deltas"]) == 0
    w = client.get(f"{b}/api/wallet/{dev}").json()
    assert w["player"] == rec["scores"][0]
    assert client.post(f"{b}/api/wallet/{dev}/reset").status_code == 409  # still has coins


def test_bankrupt_bots_are_replaced(tmp_path):
    from app.server.session import store
    settings.bot_delay_s = 0.0
    settings.data_dir = tmp_path
    client = TestClient(app)
    b = settings.base_path
    dev = "test-device-0002"
    rec = None
    for seed in range(1, 15):
        gid = client.post(f"{b}/api/games", json={"rules": {"match_mode": "gambling", "min_points": 0},
                                                  "seed": seed, "device_id": dev}).json()["id"]
        s = store.get(gid)
        for seat in (1, 2, 3):  # bots nearly broke
            s.match.scores[seat] = 1
            s.wallet["bots"][seat - 1]["coins"] = 1
        with client.websocket_connect(f"{b}/ws/games/{gid}") as ws:
            for _ in range(3000):
                msg = ws.receive_json()
                if msg["type"] == "state" and msg["hand_end"]:
                    rec = msg["hand_end"]
                    break
                v = msg.get("view") if msg["type"] == "state" else None
                if v and v["actions"]:
                    acts = v["actions"]
                    a = next((x for x in acts if x["type"] == "pass"), None) \
                        or next(x for x in acts if x["type"] == "discard" and x.get("enabled", True))
                    ws.send_json({"type": "action", "action": {k: a[k] for k in ("type", "tile") if k in a}})
        if rec and rec["replaced"]:
            break
    assert rec and rec["replaced"], "no bot went bankrupt in 14 hands"
    after = client.get(f"{b}/api/wallet/{dev}").json()
    for r in rec["replaced"]:
        assert after["bots"][r["seat"] - 1] == {"name": r["new"], "coins": 10000}


def test_game_resumes_after_refresh_and_restart(tmp_path):
    from app.server.session import store
    settings.bot_delay_s = 0.0
    settings.data_dir = tmp_path
    client = TestClient(app)
    b = settings.base_path
    dev = "test-device-0003"
    assert client.get(f"{b}/api/devices/{dev}/game").status_code == 404
    gid = client.post(f"{b}/api/games", json={"rules": {"match_mode": "gambling"}, "seed": 5,
                                              "device_id": dev}).json()["id"]
    with client.websocket_connect(f"{b}/ws/games/{gid}") as ws:
        for _ in range(500):  # play until it is our turn to discard, then discard once
            msg = ws.receive_json()
            v = msg.get("view") if msg["type"] == "state" else None
            if v and v["phase"] == "play" and any(a["type"] == "discard" for a in v["actions"]):
                a = next(x for x in v["actions"] if x["type"] == "discard" and x.get("enabled", True))
                ws.send_json({"type": "action", "action": {"type": "discard", "tile": a["tile"]}})
                break
        before = None
        for _ in range(50):
            msg = ws.receive_json()
            if msg["type"] == "state":
                before = msg
                if a["tile"] not in (msg["view"]["players"][0]["hand"] or []):
                    break
    # "restart": forget every in-memory session
    for s in list(store.sessions.values()):
        if s.task:
            s.task.cancel()
    store.sessions.clear()
    active = client.get(f"{b}/api/devices/{dev}/game").json()
    assert active["id"] == gid and active["mode"] == "gambling"
    with client.websocket_connect(f"{b}/ws/games/{gid}") as ws:
        first = ws.receive_json()
        assert first["full"]
        assert a["tile"] in [d["tile"] for d in first["view"]["players"][0]["discards"]]
        assert first["view"]["players"][0]["discards"][0]["tile"] == before["view"]["players"][0]["discards"][0]["tile"]
    # a new game replaces the old one for this device
    gid2 = client.post(f"{b}/api/games", json={"rules": {}, "device_id": dev}).json()["id"]
    assert client.get(f"{b}/api/devices/{dev}/game").json()["id"] == gid2


def test_restore_fills_new_rule_fields(tmp_path):
    from app.engine.rules import HouseRules
    from app.server.session import GameSession
    settings.data_dir = tmp_path
    s = GameSession(HouseRules(), ["normal"] * 3, use_llm=False, seed=1)
    state = {k: getattr(s, k) for k in GameSession.SAVED}
    del state["rules"].__dict__["added_kong_from_discard"]  # as if saved before the field existed
    r = GameSession.restore(state)
    assert r.rules.added_kong_from_discard is False


def test_new_gambling_game_resets_coins(tmp_path):
    from app.server.session import get_wallets
    settings.data_dir = tmp_path
    client = TestClient(app)
    b = settings.base_path
    dev = "test-device-0004"
    w = get_wallets().get(dev)
    w["player"], w["bots"][0]["coins"] = 0, 25000
    get_wallets().save(dev, w)
    r = client.post(f"{b}/api/games", json={"rules": {"match_mode": "gambling"}, "device_id": dev})
    assert r.status_code == 200
    w = client.get(f"{b}/api/wallet/{dev}").json()
    assert w["player"] == 10000 and all(x["coins"] == 10000 for x in w["bots"])


def test_disabled_win_does_not_hold_the_claim_window(tmp_path):
    """A greyed-out Win (not enough points) is not a decision: pass at once, no countdown on the bots' turn."""
    import asyncio

    from app.engine.rules import HouseRules
    from app.server.session import HUMAN, GameSession
    settings.data_dir = tmp_path

    class FakeGame:
        def __init__(self, options):
            self.options, self.submitted = options, []

        def awaiting(self):
            return [HUMAN]

        def legal_actions(self, seat):
            return self.options

        def submit(self, seat, action):
            self.submitted.append(action)

    s = GameSession(HouseRules(), ["normal"] * 3, use_llm=False, seed=1)
    waited = []

    async def human_act(timeout):
        waited.append(timeout)

    s._human_act = human_act
    disabled = FakeGame([{"type": "win", "points": 2, "min_points": 5, "enabled": False}, {"type": "pass"}])
    s.match.game = disabled
    asyncio.run(s._claim_window())
    assert disabled.submitted == [{"type": "pass"}] and waited == []

    enabled = FakeGame([{"type": "pong", "tiles": [1, 2]}, {"type": "pass"}])
    s.match.game = enabled
    asyncio.run(s._claim_window())
    assert enabled.submitted == [] and len(waited) == 1


def test_full_snapshot_names_the_frontend_build(tmp_path):
    """Open pages compare this with their own bundle and reload after a deploy."""
    from app.server.session import frontend_build
    (tmp_path / "index.html").write_text('<script type="module" src="/mahjong/assets/index-AbC_12-x.js"></script>')
    old = settings.frontend_dist
    settings.frontend_dist = tmp_path
    try:
        assert frontend_build() == "index-AbC_12-x.js"
        (tmp_path / "index.html").unlink()
        assert frontend_build() is None
    finally:
        settings.frontend_dist = old
