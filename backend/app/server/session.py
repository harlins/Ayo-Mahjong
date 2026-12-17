"""A running match: one human (seat 0) against three bots, driven over a WebSocket."""

from __future__ import annotations

import asyncio
import logging
import random
import re
import time
import uuid
from dataclasses import fields
from typing import Any

from fastapi import WebSocket

from ..ai.heuristic import HeuristicBot
from ..ai.llm import LLMBot
from ..config import settings
from ..engine.forecast import forecast
from ..engine.game import IllegalAction
from ..engine.rules import HouseRules
from ..engine.scoring import reference_table
from ..engine.settlement import Match
from .persist import SessionDB
from .stats import StatsStore
from .wallets import WalletStore, fresh_wallet, replace_bankrupt_bots

log = logging.getLogger(__name__)

HUMAN = 0
BOT_NAMES = ["Sari", "Budi", "Wayan"]

# Pacing (seconds, before the speed factor). Harder bots think and react faster.
SPEED_FACTOR = {"slow": 1.6, "normal": 1.0, "fast": 0.5}
THINK_S = {"easy": (1.3, 2.0), "normal": (0.9, 1.5), "hard": (0.6, 1.1)}  # before a bot discards
REACT_S = {"easy": (1.2, 1.8), "normal": (0.7, 1.2), "hard": (0.35, 0.7)}  # before a bot calls a claim
DISCARD_PAUSE_S = 0.8  # after any discard, before the next player draws

_wallets: WalletStore | None = None


def get_wallets() -> WalletStore:
    global _wallets
    path = settings.data_dir / "wallets.sqlite3"
    if _wallets is None or _wallets.path != path:
        _wallets = WalletStore(path)
    return _wallets


_stats: StatsStore | None = None


def get_stats() -> StatsStore:
    global _stats
    path = settings.data_dir / "stats.sqlite3"
    if _stats is None or _stats.path != path:
        _stats = StatsStore(path)
    return _stats


_sessions_db: SessionDB | None = None


def get_sessions_db() -> SessionDB:
    global _sessions_db
    path = settings.data_dir / "sessions.sqlite3"
    if _sessions_db is None or _sessions_db.path != path:
        _sessions_db = SessionDB(path)
    return _sessions_db



def frontend_build() -> str | None:
    """Name of the JS bundle the current frontend build loads (index-<hash>.js). A page sees it on (re)connect
    and reloads itself if it runs another build, e.g. a tab left open across a deploy and a server restart."""
    try:
        html = (settings.frontend_dist / "index.html").read_text()
    except OSError:
        return None
    m = re.search(r"assets/(index-[\w-]+\.js)", html)
    return m.group(1) if m else None

class GameSession:
    def __init__(self, rules: HouseRules, opponents: list[str], use_llm: bool,
                 seed: int | None = None, player_name: str = "You", bot_speed: str = "normal",
                 device_id: str | None = None):
        self.id = uuid.uuid4().hex[:12]
        self.rules = rules
        self.match = Match(rules, seed=seed, auto_draw=False)
        self.opponents = opponents
        self.use_llm = use_llm
        self.bot_speed = bot_speed
        self.seed = seed
        self.names = [player_name] + BOT_NAMES
        self.device_id = device_id
        self.wallet: dict | None = None
        self.hand_record: dict | None = None
        self._setup_runtime()
        if rules.match_mode == "gambling":
            if not device_id:
                raise ValueError("gambling needs a device id")
            # every new gambling game starts everyone at 10,000; the wallet then follows this game
            self.wallet = fresh_wallet()
            get_wallets().save(device_id, self.wallet)
            self.names = [player_name] + [b["name"] for b in self.wallet["bots"]]
            self.match.scores = [self.wallet["player"]] + [b["coins"] for b in self.wallet["bots"]]
        self.match.start_game()
        self.save()

    def _setup_runtime(self) -> None:
        """Everything that is not saved: bots, sockets, queues, pacing."""
        seed = self.seed
        self.speed = SPEED_FACTOR.get(self.bot_speed, 1.0) * settings.bot_delay_s
        self.rng = random.Random(seed)
        self.bots: dict[int, Any] = {}
        for i, lv in enumerate(self.opponents):
            seat = i + 1
            if lv == "hard" and self.use_llm and settings.llm_enabled:
                self.bots[seat] = LLMBot(seed=None if seed is None else seed + seat)
            else:
                self.bots[seat] = HeuristicBot(lv, seed=None if seed is None else seed + seat)
        self.sockets: set[WebSocket] = set()
        self.inbox: asyncio.Queue[dict] = asyncio.Queue()
        self.events_sent = 0
        self.deadline: float | None = None
        self.bot_notes: list[dict] = []
        self.task: asyncio.Task | None = None

    SAVED = ("id", "rules", "match", "opponents", "use_llm", "bot_speed", "seed", "names",
             "device_id", "wallet", "hand_record")

    def save(self) -> None:
        try:
            get_sessions_db().save(self.id, self.device_id, {k: getattr(self, k) for k in self.SAVED})
        except Exception:
            log.exception("could not save session %s", self.id)

    @classmethod
    def restore(cls, state: dict) -> GameSession:
        s = cls.__new__(cls)
        for k in cls.SAVED:
            setattr(s, k, state[k])
        # a game saved by an older version may lack newer rule fields: give them their defaults
        defaults = HouseRules()
        for f in fields(HouseRules):
            if f.name not in s.rules.__dict__:
                setattr(s.rules, f.name, getattr(defaults, f.name))
        s._setup_runtime()
        return s

    # ------------------------------------------------------------------ connection
    async def attach(self, ws: WebSocket) -> None:
        self.sockets.add(ws)
        await self._send(ws, self.snapshot(full=True))
        if self.task is None:
            self.task = asyncio.create_task(self._run())

    def detach(self, ws: WebSocket) -> None:
        self.sockets.discard(ws)

    async def _send(self, ws: WebSocket, msg: dict) -> None:
        try:
            await ws.send_json(msg)
        except Exception:  # noqa: BLE001
            self.sockets.discard(ws)

    async def broadcast(self) -> None:
        self.save()
        msg = self.snapshot()
        for ws in list(self.sockets):
            await self._send(ws, msg)

    def snapshot(self, full: bool = False) -> dict:
        g = self.match.game
        assert g is not None
        events = g.events if full else g.events[self.events_sent:]
        self.events_sent = len(g.events)
        notes, self.bot_notes = self.bot_notes, []
        msg: dict[str, Any] = {
            "type": "state",
            "view": g.view(HUMAN),
            "forecast": forecast(g, HUMAN) if g.phase != "ended" else None,
            "events": events,
            "full": full,
            "build": frontend_build() if full else None,
            "notes": notes,
            "deadline_ms": int(self.deadline * 1000) if self.deadline else None,
            "match": {
                "scores": self.match.scores,
                "game_no": self.match.game_no,
                "games_total": self.rules.games_per_match if self.rules.match_mode == "tournament" else None,
                "mode": self.rules.match_mode,
                "dealer_streak": self.match.dealer_streak,
                "over": self.match.over,
                "names": self.names,
                "rate": self.rules.rate if self.rules.match_mode == "gambling" else None,
                "bankrupt": bool(self.wallet is not None and self.match.scores[HUMAN] <= 0),
                "levels": ["human"] + [
                    ("hard+llm" if isinstance(self.bots[s], LLMBot) else self.opponents[s - 1])
                    for s in (1, 2, 3)
                ],
            },
            "hand_end": self.hand_record,
        }
        if full:
            msg["rules"] = self.rules.to_dict()
            msg["reference"] = reference_table(self.rules)
        return msg

    async def receive(self, msg: dict) -> None:
        await self.inbox.put(msg)

    # ------------------------------------------------------------------ main loop
    def _delay(self, table: dict[str, tuple[float, float]], seat: int) -> float:
        lo, hi = table.get(self.opponents[seat - 1], (0.8, 1.2))
        return self.rng.uniform(lo, hi) * self.speed

    async def _run(self) -> None:
        try:
            while True:
                g = self.match.game
                assert g is not None
                if g.phase == "ended":
                    if self.hand_record is None:
                        self.hand_record = self.match.finish_game()
                        if self.wallet is not None:
                            self._settle_wallet(self.hand_record)
                        await self.broadcast()
                    msg = await self.inbox.get()
                    if msg.get("type") == "next" and not self.match.over:
                        self.hand_record = None
                        self.events_sent = 0
                        self.match.start_game()
                        await self._send_full()
                    elif msg.get("type") == "sync":
                        await self._send_full()
                    continue
                if g.phase == "draw":
                    # let everyone see the discard before the next player draws
                    await self.broadcast()
                    await asyncio.sleep(DISCARD_PAUSE_S * self.speed)
                    g.continue_draw()
                    await self.broadcast()
                    continue
                if g.phase == "play":
                    if g.current == HUMAN:
                        await self._human_act(timeout=None)
                    else:
                        await self._bot_turn(g.current)
                    await self.broadcast()
                    continue
                if g.phase in ("claim", "rob"):
                    await self._claim_window()
                    await self.broadcast()
                    continue
                await asyncio.sleep(0.05)
        except asyncio.CancelledError:
            raise
        except Exception:
            log.exception("session %s crashed", self.id)

    def _settle_wallet(self, record: dict) -> None:
        """Gambling: store the new balances; swap bankrupt bots; a bankrupt player ends the match."""
        w = self.wallet
        assert w is not None and self.device_id
        sc = self.match.scores
        w["player"] = sc[HUMAN]
        for i in range(3):
            w["bots"][i]["coins"] = sc[i + 1]
        record["replaced"] = replace_bankrupt_bots(w, self.rng)
        for r in record["replaced"]:
            sc[r["seat"]] = w["bots"][r["seat"] - 1]["coins"]
            self.names[r["seat"]] = r["new"]
        if sc[HUMAN] <= 0:
            self.match.over = True
            record["match_over"] = True
            record["player_bankrupt"] = True
        get_wallets().save(self.device_id, w)

    async def _send_full(self) -> None:
        self.save()
        msg = self.snapshot(full=True)
        for ws in list(self.sockets):
            await self._send(ws, msg)

    async def _decide(self, seat: int) -> dict:
        g = self.match.game
        assert g is not None
        return await self.bots[seat].decide(g, seat, g.legal_actions(seat))

    def _submit_bot(self, seat: int, action: dict) -> None:
        g = self.match.game
        assert g is not None
        try:
            g.submit(seat, action)
        except IllegalAction:
            log.warning("bot %s illegal %s; using fallback", seat, action)
            g.submit(seat, HeuristicBot("normal").decide_sync(g, seat, g.legal_actions(seat)))
        reason = getattr(self.bots[seat], "last_reason", None)
        if reason:
            self.bot_notes.append({"seat": seat, "text": reason})

    async def _bot_turn(self, seat: int) -> None:
        start = time.monotonic()
        action = await self._decide(seat)
        wait = self._delay(THINK_S, seat) - (time.monotonic() - start)
        if wait > 0:
            await asyncio.sleep(wait)
        self._submit_bot(seat, action)

    async def _bot_claim(self, seat: int) -> None:
        g = self.match.game
        assert g is not None
        start = time.monotonic()
        action = await self._decide(seat)
        if action.get("type") != "pass":
            wait = self._delay(REACT_S, seat) - (time.monotonic() - start)
            if wait > 0:
                await asyncio.sleep(wait)
        if g.phase in ("claim", "rob") and seat in g.awaiting():
            self._submit_bot(seat, action)

    async def _claim_window(self) -> None:
        """Bots react (with a difficulty-based delay) while the human decides; priority decides."""
        g = self.match.game
        assert g is not None
        tasks = [asyncio.create_task(self._bot_claim(s)) for s in g.awaiting() if s != HUMAN]
        if HUMAN in g.awaiting():
            if any(o["type"] != "pass" and o.get("enabled", True) for o in g.legal_actions(HUMAN)):
                tasks.append(asyncio.create_task(self._human_act(timeout=self.rules.claim_timeout_s)))
            else:
                # only a greyed-out Win (not enough points / dead hand): nothing to decide, so don't hold the
                # bots' turn open with a disabled button and a countdown
                g.submit(HUMAN, {"type": "pass"})
        await asyncio.gather(*tasks)

    async def _human_act(self, timeout: float | None) -> None:
        g = self.match.game
        assert g is not None
        self.deadline = time.time() + timeout if timeout else None
        await self.broadcast()
        try:
            while True:
                remaining = None if self.deadline is None else max(0.0, self.deadline - time.time())
                try:
                    msg = await asyncio.wait_for(self.inbox.get(), remaining)
                except TimeoutError:
                    g.submit(HUMAN, {"type": "pass"})
                    return
                if msg.get("type") == "sync":
                    await self._send_full()
                    continue
                if msg.get("type") != "action":
                    continue
                try:
                    g.submit(HUMAN, msg.get("action") or {})
                    return
                except IllegalAction as exc:
                    for ws in list(self.sockets):
                        await self._send(ws, {"type": "error", "message": str(exc)})
        finally:
            self.deadline = None


class SessionStore:
    """Sessions in memory, backed by SessionDB so they survive a refresh or a server restart."""

    def __init__(self) -> None:
        self.sessions: dict[str, GameSession] = {}

    def create(self, **kw: Any) -> GameSession:
        device = kw.get("device_id")
        if device:  # one running game per device: a new game replaces the old one
            old_id = get_sessions_db().latest_for(device)
            if old_id:
                self._drop(old_id)
        s = GameSession(**kw)
        self._keep(s)
        return s

    def get(self, sid: str) -> GameSession | None:
        s = self.sessions.get(sid)
        if s is None:
            state = get_sessions_db().load(sid)
            if state is not None:
                try:
                    s = GameSession.restore(state)
                except Exception:
                    log.exception("could not restore session %s", sid)
                    return None
                self._keep(s)
        return s

    def active_for(self, device_id: str) -> GameSession | None:
        sid = get_sessions_db().latest_for(device_id)
        return self.get(sid) if sid else None

    def _keep(self, s: GameSession) -> None:
        self.sessions[s.id] = s
        if len(self.sessions) > 200:  # only unloads from memory; the game stays on disk
            oldest = next(iter(self.sessions))
            old = self.sessions.pop(oldest)
            if old.task:
                old.task.cancel()

    def _drop(self, sid: str) -> None:
        old = self.sessions.pop(sid, None)
        if old and old.task:
            old.task.cancel()
        get_sessions_db().delete(sid)


store = SessionStore()
