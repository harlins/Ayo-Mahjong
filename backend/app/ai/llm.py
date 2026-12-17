"""LLM opponent (Qwen via an OpenAI-compatible endpoint): the model is the strategist, the Hard
heuristic is the hands.

The model is asked only at decision points (start of the hand, every few own turns, after the
bot's hand opens up, when an opponent looks close to winning, late in the wall) for a *plan*:
a target pattern, a suit, attack or defend, and tiles to keep. The heuristic then makes every
move itself, re-weighted by that plan. So the model can never pick an illegal move, and a bad,
late or missing answer just leaves the previous plan (or plain Hard play) in place.

The prompt holds only what this bot could see at a real table: its own hand, melds and flowers,
everyone's discards and exposed melds, the Joker indicator and the tiles left in the wall.
"""

from __future__ import annotations

import asyncio
import json
import logging
import re
from typing import Any

from ..config import settings
from ..engine.game import Game
from ..engine.tiles import CODE_TO_KIND, NUM_PLAY_KINDS, is_honor, kind_code, tile_kind
from .heuristic import TARGETS, HeuristicBot, Plan

log = logging.getLogger(__name__)

WIND = ["East", "South", "West", "North"]
SUITS = {"characters": 0, "dots": 1, "bamboo": 2}
SUIT_NAMES = ["characters", "dots", "bamboo"]
REPLAN_EVERY = 3  # own turns between routine re-plans
LATE_WALL = 20  # live tiles left that count as "late"

HK_TEXT = ("Point table Hong Kong (faan; replaces the summary above, no Jokers): Common Hand all chows 1, "
           "All Triplets 3, Mixed One Suit 3, All One Suit 7, Mixed Orphans 1, Small Dragons 5, "
           "Great Dragons 8, Small Winds 6, seat / prevailing wind pong 1, each dragon pong 1, Self-drawn 1, "
           "Concealed 1, own flower or season 1, no flowers 1; limit hands (All Honors, All Terminals, Four "
           "Concealed Pungs, Nine Gates 10; Great Winds, Thirteen Orphans, All Kongs 13) are capped at the table "
           "limit. The minimum is in faan.")
MCR_TEXT = ("Point table Chinese Official MCR (replaces the summary above, no Jokers): 81 fan; at least 8 points "
            "without flowers to win. Useful routes: Mixed Triple Chow 8 (same chow in all three suits), Mixed "
            "Straight 8 (123/456/789 across the suits), Pure Straight 16, Half Flush 6, All Pungs 6, Full Flush "
            "24, Seven Pairs 24, All Types 6, Chicken Hand 8 (no other fan at all). Small extras: All Chows 2, "
            "Concealed Hand 2, dragon / seat / prevalent wind pong 2, Pure or Mixed Double Chow 1, Short Straight "
            "1, No Honors 1, One Voided Suit 1, Self-drawn 1, waits on a single tile 1. Flowers 1 each but not "
            "toward the 8.")


SYSTEM_PROMPT = """You are the strategist for a bot playing Joker Mahjong Indonesia (Indonesian mahjong with Jokers).
Rules summary:
- 144 tiles: Characters (M), Dots (P), Bamboo (S) 1-9, winds E S W N, dragons RD GD WD, red flowers RF1-4, black flowers BF1-4.
- The tile after the indicator is the Joker (wild, marked *). Jokers are wild only when declaring a Win and cannot be
  used for Chi/Pong/Kong.
- Win = 4 sets (chow/pong/kong) + 1 pair, or seven pairs (concealed). A Win needs at least the minimum points.
- Points (with Joker / without Joker): All Chows 2/3, Half Flush (one suit + honours) 5/10, All Pongs 5/10,
  Seven Pairs 10/20, Full Flush (one suit only) 20/30. Also No Joker +2, each Joker +1, Concealed Hand +2,
  Self-drawn +1, dragon / seat-wind / prevalent-wind pong +1.
- Chi only from the previous player's discard. Priority Win > Pong/Kong > Chi.
A separate engine makes every move; you only set the plan it follows until you are asked again.
Choose:
- target: one of "speed" (just get ready fast), "half_flush", "full_flush", "all_pongs", "seven_pairs", "all_chows"
- suit: "characters", "dots" or "bamboo" for a flush target, otherwise null
- mode: "attack" (play for the win) or "defend" (an opponent looks close: avoid discarding tiles they may need)
- keep: up to 4 tile codes from YOUR hand worth holding (e.g. ["RD", "5P"])
Pick a target the hand can realistically reach before the wall runs out, and that reaches the minimum points.
Answer ONLY with JSON: {"target": "...", "suit": ..., "mode": "...", "keep": [...], "reason": "<one short sentence in English>"}"""


def _tile(game: Game, t: int) -> str:
    k = tile_kind(t)
    return kind_code(k) + ("*" if k in game.jokers else "")


class LLMBot:
    def __init__(self, seed: int | None = None):
        self.fallback = HeuristicBot("hard", seed=seed)
        self.last_reason: str | None = None
        self.calls = 0  # LLM requests made (for measurements)
        self._client = None
        self._game_id: int | None = None
        self._events_seen = 0
        self._turns_since_plan = 0
        self._melds_at_plan = 0
        self._threat_at_plan = False
        self._late_at_plan = False

    @property
    def plan(self) -> Plan | None:
        return self.fallback.plan

    def _get_client(self):
        if self._client is None:
            from openai import AsyncOpenAI

            self._client = AsyncOpenAI(base_url=settings.llm_base_url, api_key=settings.llm_api_key,
                                       timeout=settings.llm_timeout_s, max_retries=0)
        return self._client

    # ------------------------------------------------------------------ what the bot may see
    def state_text(self, game: Game, seat: int) -> str:
        p = game.players[seat]
        lines = [
            (f"You are seat {seat}, seat wind {WIND[game.seat_wind(seat)]}, prevalent wind "
             f"{WIND[game.prevalent_wind]}. Minimum points to win: {game.rules.min_points}."),
            ("Point table PB ORAMA 108 (replaces the summary above; with Joker / without Joker): All Sequences 2, "
             "All Triplets 3, Mixed Flush 3, Pure Sequence 1-9 3, Small 3 Dragons 3, Seven Pairs 10/20, "
             "All Flush 15/25, Big 3 Dragons 20/30, All Honors 20/30, each Joker +1, No Joker +2, Self-drawn +1, "
             "Closed +1 (both: +3), red dragon pong +2, other dragon / seat / round wind pong +1, pair of 2s or 8s "
             "+1. Kongs are paid apart and do not count toward the minimum.")
            if game.rules.orama else HK_TEXT + (" Seven Pairs 4 (house rule)." if game.rules.hk_seven_pairs
                                                else " Seven Pairs is NOT a winning hand here.")
            if game.rules.ruleset == "hk"
            else MCR_TEXT if game.rules.ruleset == "mcr" else "Point table: as in the rules summary.",
            (f"Joker indicator {kind_code(game.wall.indicator_kind)}; Jokers: "
             + ", ".join(kind_code(k) for k in sorted(game.jokers)) + " (marked * in hands).")
            if game.jokers else "No Jokers in this game: every tile is itself.",
            f"Tiles left in wall: {game.wall.live_remaining}.",
            "Your hand: " + " ".join(_tile(game, t) for t in sorted(p.hand, key=tile_kind)),
            "Your melds: " + (", ".join(f"{m.type} {kind_code(m.kind)}" for m in p.melds) or "none"),
            "Your flowers: " + (" ".join(_tile(game, t) for t in p.flowers) or "none"),
        ]
        for o in game.players:
            if o.seat == seat:
                continue
            lines.append(
                f"Opponent {WIND[game.seat_wind(o.seat)]}: {len(o.hand)} concealed tiles; melds "
                + (", ".join(f"{m.type} {kind_code(m.kind)}" for m in o.melds) or "none")
                + "; discards " + (" ".join(_tile(game, d.tile) for d in o.discards) or "none")
            )
        return "\n".join(lines)

    def hand_summary(self, game: Game, seat: int) -> str:
        """Pre-computed facts so the model does not have to count."""
        p = game.players[seat]
        kinds, jokers = self.fallback._split(game, p.hand)
        suits = [0, 0, 0]
        for k in kinds:
            if k < 27:
                suits[k // 9] += 1
        for m in p.melds:
            if m.kind < 27:
                suits[m.kind // 9] += 3
        honours = sum(1 for k in kinds if is_honor(k)) + sum(3 for m in p.melds if is_honor(m.kind))
        pairs = sum(1 for k in set(kinds) if kinds.count(k) >= 2)
        need = self.fallback._needed(game, kinds, jokers, 4 - len(p.melds)) \
            if not any(k >= NUM_PLAY_KINDS for k in kinds) else 9
        return (f"Hand facts: tiles per suit (incl. melds) characters={suits[0]} dots={suits[1]} "
                f"bamboo={suits[2]}, honours={honours}, pairs={pairs}, jokers={jokers}, "
                f"tiles still needed to be ready={need}, open melds={len(p.melds)}.")

    # ------------------------------------------------------------------ when to ask
    def _threat(self, game: Game, seat: int) -> bool:
        return any(len(o.melds) >= 3 for o in game.players if o.seat != seat)

    def _late(self, game: Game) -> bool:
        return game.wall.live_remaining <= LATE_WALL

    def needs_plan(self, game: Game, seat: int) -> bool:
        try:
            return self._needs_plan(game, seat)
        finally:
            self._events_seen = len(game.events)

    def _needs_plan(self, game: Game, seat: int) -> bool:
        if self._game_id != id(game) or len(game.events) < self._events_seen:  # a new hand
            self._game_id = id(game)
            self._events_seen = len(game.events)
            self.fallback.plan = None
            return True
        if self.fallback.plan is None:
            return self._turns_since_plan >= REPLAN_EVERY  # last ask failed: retry later
        return (self._turns_since_plan >= REPLAN_EVERY
                or len(game.players[seat].melds) != self._melds_at_plan
                or (self._threat(game, seat) and not self._threat_at_plan)
                or (self._late(game) and not self._late_at_plan))

    # ------------------------------------------------------------------ decide
    async def decide(self, game: Game, seat: int, actions: list[dict]) -> dict:
        self.last_reason = None
        win = next((a for a in actions if a["type"] == "win"), None)
        if win and win.get("enabled"):
            return {"type": "win"}
        if game.phase == "play":  # re-plan only on our own turn
            if self.needs_plan(game, seat):
                await self._replan(game, seat)
            else:
                self._turns_since_plan += 1
        return self.fallback.decide_sync(game, seat, actions)

    async def _replan(self, game: Game, seat: int) -> None:
        self._turns_since_plan = 0
        self._melds_at_plan = len(game.players[seat].melds)
        self._threat_at_plan = self._threat(game, seat)
        self._late_at_plan = self._late(game)
        prompt = self.state_text(game, seat) + "\n" + self.hand_summary(game, seat)
        try:
            self.calls += 1
            text = await asyncio.wait_for(self._ask(prompt), settings.llm_timeout_s + 1)
        except Exception as exc:  # noqa: BLE001 - any failure keeps the previous plan
            log.warning("LLM plan fallback (%s): %s", type(exc).__name__, exc)
            return
        plan = parse_plan(text, [tile_kind(t) for t in game.players[seat].hand])
        if plan is None:
            log.warning("LLM plan rejected: %r", text[:200])
            return
        self.fallback.plan = plan
        self.last_reason = describe_plan(plan)

    async def _ask(self, prompt: str) -> str:
        client = self._get_client()
        extra: dict[str, Any] = {}
        if settings.llm_disable_thinking:
            extra["chat_template_kwargs"] = {"enable_thinking": False}
        resp = await client.chat.completions.create(
            model=settings.llm_model,
            messages=[{"role": "system", "content": SYSTEM_PROMPT},
                      {"role": "user", "content": prompt}],
            max_tokens=200,
            temperature=0.2,
            response_format={"type": "json_object"},
            extra_body=extra or None,
        )
        return resp.choices[0].message.content or ""


def parse_plan(text: str, hand_kinds: list[int]) -> Plan | None:
    """Validate the model's JSON strictly; anything unknown is dropped or rejects the plan."""
    try:
        data = json.loads(text)
    except ValueError:
        m = re.search(r"\{.*\}", text, re.DOTALL)
        if not m:
            return None
        try:
            data = json.loads(m.group(0))
        except ValueError:
            return None
    if not isinstance(data, dict):
        return None
    target = str(data.get("target") or "").strip().lower()
    if target not in TARGETS:
        return None
    suit = None
    if target in ("half_flush", "full_flush"):
        suit = SUITS.get(str(data.get("suit") or "").strip().lower())
        if suit is None:
            return None
    mode = str(data.get("mode") or "attack").strip().lower()
    if mode not in ("attack", "defend"):
        mode = "attack"
    keep: set[int] = set()
    raw = data.get("keep") or []
    if isinstance(raw, list):
        for code in raw[:4]:
            k = CODE_TO_KIND.get(str(code).strip().upper().rstrip("*"))
            if k is not None and k in hand_kinds:  # only tiles the bot really holds
                keep.add(k)
    reason = str(data.get("reason") or "")[:200]
    return Plan(target=target, suit=suit, mode=mode, keep=keep, reason=reason)


def describe_plan(plan: Plan) -> str:
    name = plan.target.replace("_", " ").title()
    if plan.suit is not None:
        name += f" ({SUIT_NAMES[plan.suit].title()})"
    keep = " keep " + " ".join(kind_code(k) for k in sorted(plan.keep)) if plan.keep else ""
    return f"Plan: {name}, {plan.mode}{keep}. {plan.reason}".strip()
