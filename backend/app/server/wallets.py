"""Gambling wallets, kept per device (a random UUID the browser stores) in SQLite.

A wallet holds the player's coins and the three bots at that player's table. Bots that go
bankrupt are replaced by a new bot with fresh coins; the player can reset only when bankrupt.
"""

from __future__ import annotations

import json
import random
import re
import sqlite3
import threading
import time
from pathlib import Path
from typing import Any

START_COINS = 10_000
BOT_POOL = [
    "Sari", "Budi", "Wayan", "Dewi", "Agus", "Rina", "Joko", "Putu", "Siti", "Andi",
    "Lestari", "Bayu", "Made", "Intan", "Rudi", "Nyoman", "Fitri", "Hendra", "Yanti", "Eko",
    "Ketut", "Melati", "Dimas", "Ayu", "Bambang", "Wulan", "Gilang", "Kartika", "Yusuf", "Mega",
]
DEVICE_RE = re.compile(r"^[A-Za-z0-9-]{8,64}$")


def valid_device(device_id: str | None) -> bool:
    return bool(device_id) and bool(DEVICE_RE.match(device_id or ""))


def new_bot_name(taken: list[str], rng: random.Random) -> str:
    free = [n for n in BOT_POOL if n not in taken]
    if free:
        return rng.choice(free)
    return f"{rng.choice(BOT_POOL)} {rng.randint(2, 99)}"


def fresh_wallet() -> dict[str, Any]:
    return {"player": START_COINS, "bots": [{"name": n, "coins": START_COINS} for n in ("Sari", "Budi", "Wayan")],
            "replaced": 0, "resets": 0}


def replace_bankrupt_bots(wallet: dict[str, Any], rng: random.Random) -> list[dict[str, Any]]:
    """Swap every bot with no coins left for a new one; returns [{seat, old, new}]."""
    out = []
    for i, b in enumerate(wallet["bots"]):
        if b["coins"] <= 0:
            taken = [x["name"] for x in wallet["bots"]]
            name = new_bot_name(taken, rng)
            out.append({"seat": i + 1, "old": b["name"], "new": name})
            wallet["bots"][i] = {"name": name, "coins": START_COINS}
            wallet["replaced"] = wallet.get("replaced", 0) + 1
    return out


class WalletStore:
    def __init__(self, path: Path) -> None:
        self.path = path
        path.parent.mkdir(parents=True, exist_ok=True)
        self.lock = threading.Lock()
        self.db = sqlite3.connect(str(path), check_same_thread=False)
        self.db.execute("PRAGMA journal_mode=WAL")
        self.db.execute("CREATE TABLE IF NOT EXISTS wallets (device_id TEXT PRIMARY KEY, data TEXT NOT NULL,"
                        " updated REAL NOT NULL)")
        self.db.commit()

    def get(self, device_id: str) -> dict[str, Any]:
        with self.lock:
            row = self.db.execute("SELECT data FROM wallets WHERE device_id=?", (device_id,)).fetchone()
            if row:
                return json.loads(row[0])
            w = fresh_wallet()
            self._put(device_id, w)
            return w

    def save(self, device_id: str, wallet: dict[str, Any]) -> None:
        with self.lock:
            self._put(device_id, wallet)

    def reset_player(self, device_id: str) -> dict[str, Any]:
        """Give a bankrupt player fresh coins. Raises ValueError if they still have coins."""
        with self.lock:
            row = self.db.execute("SELECT data FROM wallets WHERE device_id=?", (device_id,)).fetchone()
            w = json.loads(row[0]) if row else fresh_wallet()
            if w["player"] > 0:
                raise ValueError("not bankrupt")
            w["player"] = START_COINS
            w["resets"] = w.get("resets", 0) + 1
            self._put(device_id, w)
            return w

    def _put(self, device_id: str, wallet: dict[str, Any]) -> None:
        self.db.execute("INSERT INTO wallets (device_id, data, updated) VALUES (?, ?, ?) "
                        "ON CONFLICT(device_id) DO UPDATE SET data=excluded.data, updated=excluded.updated",
                        (device_id, json.dumps(wallet), time.time()))
        self.db.commit()
