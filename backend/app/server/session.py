"""A running match: one human (seat 0) against three bots, driven over a WebSocket."""

from __future__ import annotations

import asyncio
import logging
import time
import uuid
from typing import Any

from fastapi import WebSocket

from ..ai.heuristic import HeuristicBot
from ..ai.llm import LLMBot
from ..config import settings
from ..engine.game import IllegalAction
from ..engine.rules import HouseRules
from ..engine.scoring import reference_table
from ..engine.settlement import Match

log = logging.getLogger(__name__)

HUMAN = 0
BOT_NAMES = ["Sari", "Budi", "Wayan"]


class GameSession:
    def __init__(self, rules: HouseRules, opponents: list[str], use_llm: bool,
                 seed: int | None = None, player_name: str = "You"):
        self.id = uuid.uuid4().hex[:12]
        self.rules = rules
        self.match = Match(rules, seed=seed)
        self.opponents = opponents
        self.bots: dict[int, Any] = {}
        for i, lv in enumerate(opponents):
            seat = i + 1
            if lv == "hard" and use_llm and settings.llm_enabled:
                self.bots[seat] = LLMBot(seed=None if seed is None else seed + seat)
            else:
                self.bots[seat] = HeuristicBot(lv, seed=None if seed is None else seed + seat)
        self.names = [player_name] + BOT_NAMES
        self.sockets: set[WebSocket] = set()
        self.inbox: asyncio.Queue[dict] = asyncio.Queue()
        self.events_sent = 0
        self.deadline: float | None = None
        self.hand_record: dict | None = None
        self.bot_notes: list[dict] = []
        self.task: asyncio.Task | None = None
        self.match.start_game()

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
            "events": events,
            "full": full,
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
    async def _run(self) -> None:
        try:
            while True:
                g = self.match.game
                assert g is not None
                if g.phase == "ended":
                    if self.hand_record is None:
                        self.hand_record = self.match.finish_game()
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
                awaiting = g.awaiting()
                bot_seats = [s for s in awaiting if s != HUMAN and g.legal_actions(s)]
                human_turn = HUMAN in awaiting and bool(g.legal_actions(HUMAN))
                if g.phase == "play" and bot_seats:
                    await asyncio.sleep(settings.bot_delay_s)
                    await self._bot_act(bot_seats[0])
                    await self.broadcast()
                    continue
                if g.phase in ("claim", "rob"):
                    for s in bot_seats:
                        await self._bot_act(s)
                    if g.phase in ("claim", "rob") and HUMAN in g.awaiting():
                        await self._human_act(timeout=self.rules.claim_timeout_s)
                    await asyncio.sleep(0.25)
                    await self.broadcast()
                    continue
                if human_turn:
                    await self._human_act(timeout=None)
                    await self.broadcast()
                    continue
                await asyncio.sleep(0.05)
        except asyncio.CancelledError:
            raise
        except Exception:
            log.exception("session %s crashed", self.id)

    async def _send_full(self) -> None:
        msg = self.snapshot(full=True)
        for ws in list(self.sockets):
            await self._send(ws, msg)

    async def _bot_act(self, seat: int) -> None:
        g = self.match.game
        assert g is not None
        bot = self.bots[seat]
        actions = g.legal_actions(seat)
        action = await bot.decide(g, seat, actions)
        try:
            g.submit(seat, action)
        except IllegalAction:
            log.warning("bot %s illegal %s; using fallback", seat, action)
            fb = HeuristicBot("normal").decide_sync(g, seat, actions)
            g.submit(seat, fb)
        reason = getattr(bot, "last_reason", None)
        if reason:
            self.bot_notes.append({"seat": seat, "text": reason})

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
    def __init__(self) -> None:
        self.sessions: dict[str, GameSession] = {}

    def create(self, **kw: Any) -> GameSession:
        s = GameSession(**kw)
        self.sessions[s.id] = s
        if len(self.sessions) > 200:
            oldest = next(iter(self.sessions))
            old = self.sessions.pop(oldest)
            if old.task:
                old.task.cancel()
        return s

    def get(self, sid: str) -> GameSession | None:
        return self.sessions.get(sid)


store = SessionStore()
