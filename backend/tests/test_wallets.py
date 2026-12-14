import random

import pytest

from app.server.wallets import START_COINS, WalletStore, replace_bankrupt_bots, valid_device


def test_wallet_roundtrip_and_reset(tmp_path):
    ws = WalletStore(tmp_path / "w.sqlite3")
    w = ws.get("dev-12345678")
    assert w["player"] == START_COINS and len(w["bots"]) == 3
    w["player"] = 2500
    ws.save("dev-12345678", w)
    assert WalletStore(tmp_path / "w.sqlite3").get("dev-12345678")["player"] == 2500
    with pytest.raises(ValueError):
        ws.reset_player("dev-12345678")
    w["player"] = 0
    ws.save("dev-12345678", w)
    assert ws.reset_player("dev-12345678")["player"] == START_COINS
    assert ws.get("other-device-1")["player"] == START_COINS  # devices are separate


def test_bankrupt_bot_is_replaced():
    w = {"player": 5000, "bots": [{"name": "Sari", "coins": 0}, {"name": "Budi", "coins": 300},
                                  {"name": "Wayan", "coins": 12000}]}
    out = replace_bankrupt_bots(w, random.Random(1))
    assert len(out) == 1 and out[0]["seat"] == 1 and out[0]["new"] not in ("Sari", "Budi", "Wayan")
    assert w["bots"][0]["coins"] == START_COINS and w["bots"][1]["coins"] == 300


def test_device_id_validation():
    assert valid_device("3f2b8c1e-1234-4abc-9def-0123456789ab")
    assert not valid_device("../etc") and not valid_device("") and not valid_device(None)
