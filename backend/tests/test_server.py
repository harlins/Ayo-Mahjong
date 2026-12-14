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
