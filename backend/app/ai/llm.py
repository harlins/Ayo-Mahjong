"""LLM opponent (Qwen via an OpenAI-compatible endpoint).

The Hard heuristic bot shortlists the moves (top discards with metrics, or the claim options).
The model picks one by number and gives a short reason. Every answer is checked against the
legal actions; on a timeout, an error or an invalid answer the Hard bot's own choice is used.
"""

from __future__ import annotations

import asyncio
import json
import logging
import re
from typing import Any

from ..config import settings
from ..engine.game import Game
from ..engine.tiles import kind_code, kind_name, tile_kind
from .heuristic import HeuristicBot

log = logging.getLogger(__name__)

WIND = ["East", "South", "West", "North"]

SYSTEM_PROMPT = """You are an expert player of Joker Mahjong Indonesia (Indonesian mahjong with Jokers).
Rules summary:
- 144 tiles: Characters (M), Dots (P), Bamboo (S) 1-9, winds E S W N, dragons RD GD WD, red flowers RF1-4, black flowers BF1-4.
- A Joker indicator is shown; the next tile in sequence is the Joker (wild). Jokers are wild only when declaring a Win,
  cannot be used for Chi/Pong/Kong, and should not be discarded.
- Win = 4 sets (chow/pong/kong) + 1 pair, or seven pairs; instant wins with 8 flowers or 4 Jokers.
- A Win needs at least the minimum points. Valuable: No Joker +2, each Joker +1, Concealed Hand +2, Self-drawn +1,
  dragon/seat/prevalent wind pongs, Half Flush 5/10, All Pongs 5/10, Seven Pairs 10/20, Full Flush 20/30 (with/without Joker).
- Chi only from the previous player's discard. Priority Win > Pong/Kong > Chi.
Choose the best option from the numbered list. Consider tiles needed to be ready (lower is better), acceptance
(how many unseen tiles improve the hand, higher is better), hand value toward the minimum points, and danger
(risk of feeding an opponent's win, lower is better).
Answer ONLY with JSON: {"choice": <number>, "reason": "<one short sentence in English>"}"""


def _tile(game: Game, t: int) -> str:
    k = tile_kind(t)
    return kind_code(k) + ("*" if k in game.jokers else "")


class LLMBot:
    def __init__(self, seed: int | None = None):
        self.fallback = HeuristicBot("hard", seed=seed)
        self.last_reason: str | None = None
        self._client = None

    def _get_client(self):
        if self._client is None:
            from openai import AsyncOpenAI

            self._client = AsyncOpenAI(base_url=settings.llm_base_url, api_key=settings.llm_api_key,
                                       timeout=settings.llm_timeout_s, max_retries=0)
        return self._client

    # ------------------------------------------------------------------ prompt
    def options(self, game: Game, seat: int, actions: list[dict]) -> list[tuple[dict, str]]:
        """Shortlist of (action, description)."""
        opts: list[tuple[dict, str]] = []
        win = next((a for a in actions if a["type"] == "win"), None)
        if win and win.get("enabled"):
            return []  # always win; no need to ask
        if game.phase == "play":
            for a in actions:
                if a["type"] == "kong":
                    opts.append(({"type": "kong", "kind": a["kind"]},
                                 f"Declare {a['kong']} Kong of {kind_name(a['kind'])}"))
            for c in self.fallback.ranked_discards(game, seat, actions)[:5]:
                m = c.describe()
                opts.append((c.action, (f"Discard {_tile(game, c.action['tile'])} "
                                       f"(needed={m['needed']}, acceptance={m['acceptance']}, "
                                       f"value={m['value']}, danger={m['danger']})")))
            return opts
        for a in actions:
            t = a["type"]
            if t == "pass":
                opts.append(({"type": "pass"}, "Skip"))
            elif t in ("pong", "kong"):
                gain = (1 if not a["tiles"]
                        else self.fallback.claim_gain(game, seat, {"tiles": a["tiles"][:2]}))
                opts.append(({"type": t}, f"{t.capitalize()} the discard (improves needed by {gain})"))
            elif t == "chi":
                gain = self.fallback.claim_gain(game, seat, a)
                tiles = " ".join(_tile(game, x) for x in a["tiles"])
                opts.append(({"type": "chi", "tiles": a["tiles"]},
                             f"Chi with {tiles} (improves needed by {gain})"))
        return opts

    def state_text(self, game: Game, seat: int) -> str:
        p = game.players[seat]
        lines = [
            (f"You are seat {seat}, seat wind {WIND[game.seat_wind(seat)]}, prevalent wind "
            f"{WIND[game.prevalent_wind]}. Minimum points to win: {game.rules.min_points}."),
            f"Joker indicator {kind_code(game.wall.indicator_kind)}; Jokers: "
            + ", ".join(kind_code(k) for k in sorted(game.jokers)) + " (marked * in hands).",
            f"Tiles left in wall: {game.wall.live_remaining}.",
            "Your hand: " + " ".join(_tile(game, t) for t in sorted(p.hand, key=tile_kind)),
            "Your melds: " + (", ".join(f"{m.type} {kind_code(m.kind)}" for m in p.melds) or "none"),
            "Your flowers: " + (" ".join(_tile(game, t) for t in p.flowers) or "none"),
        ]
        for o in game.players:
            if o.seat == seat:
                continue
            lines.append(
                f"Opponent {WIND[game.seat_wind(o.seat)]}: melds "
                + (", ".join(f"{m.type} {kind_code(m.kind)}" for m in o.melds) or "none")
                + "; discards " + (" ".join(_tile(game, d.tile) for d in o.discards) or "none")
            )
        if game.pending:
            lines.append(f"Tile on offer: {_tile(game, game.pending['tile'])} discarded by "
                         f"{WIND[game.seat_wind(game.pending['seat'])]}.")
        return "\n".join(lines)

    # ------------------------------------------------------------------ decide
    async def decide(self, game: Game, seat: int, actions: list[dict]) -> dict:
        fallback = self.fallback.decide_sync(game, seat, actions)
        self.last_reason = None
        opts = self.options(game, seat, actions)
        if len(opts) <= 1:
            return fallback
        prompt = self.state_text(game, seat) + "\n\nOptions:\n" + "\n".join(
            f"{i + 1}. {d}" for i, (_, d) in enumerate(opts))
        try:
            choice, reason = await asyncio.wait_for(self._ask(prompt), settings.llm_timeout_s + 1)
        except Exception as exc:  # noqa: BLE001 - any failure falls back to the heuristic
            log.warning("LLM fallback (%s): %s", type(exc).__name__, exc)
            return fallback
        if choice is None or not 1 <= choice <= len(opts):
            return fallback
        self.last_reason = reason
        return opts[choice - 1][0]

    async def _ask(self, prompt: str) -> tuple[int | None, str | None]:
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
        return parse_choice(resp.choices[0].message.content or "")


def parse_choice(text: str) -> tuple[int | None, str | None]:
    try:
        data = json.loads(text)
        return int(data.get("choice")), str(data.get("reason") or "")[:200]
    except (ValueError, TypeError, AttributeError):
        m = re.search(r'"?choice"?\s*:\s*(\d+)', text)
        return (int(m.group(1)), None) if m else (None, None)
