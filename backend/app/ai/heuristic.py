"""Rule-based opponents with three difficulty levels.

easy    greedy shape-only play with noise; misses many calls; no defence
normal  tile efficiency (tiles needed + acceptance) with jokers; value-aware so the hand can
        reach the minimum points; claims only when it improves the hand
hard    normal + defence (danger estimate, folding late) and smarter value play

Bots only use information a real player could see: their own hand, all discards, melds,
revealed flowers and the indicator.
"""

from __future__ import annotations

import random
from dataclasses import dataclass, field
from typing import Any

from ..engine.game import Game
from ..engine.hand import counts_from_kinds, needed
from ..engine.scoring import WinContext, score_win
from ..engine.tiles import NUM_PLAY_KINDS, is_dragon, is_honor, is_wind, tile_kind

LEVELS = ("easy", "normal", "hard")


@dataclass
class Candidate:
    action: dict
    needed: int
    accept: int
    value: float
    danger: float
    score: float

    def describe(self) -> dict[str, Any]:
        return {"needed": self.needed, "acceptance": self.accept,
                "value": round(self.value, 2), "danger": round(self.danger, 2)}


TARGETS = ("speed", "half_flush", "full_flush", "all_pongs", "seven_pairs", "all_chows")


@dataclass
class Plan:
    """A strategy for the hand (from the LLM strategist). It only re-weights the heuristic's
    choices; the heuristic still picks every move from the legal actions."""

    target: str = "speed"  # one of TARGETS; "speed" = just get ready fast
    suit: int | None = None  # 0 Characters, 1 Dots, 2 Bamboo (for the flush targets)
    mode: str = "attack"  # "attack" or "defend" (play safe, avoid feeding opponents)
    keep: set[int] = field(default_factory=set)  # tile kinds to hold on to
    reason: str = ""


class HeuristicBot:
    def __init__(self, level: str = "normal", seed: int | None = None):
        if level not in LEVELS:
            raise ValueError(level)
        self.level = level
        self.rng = random.Random(seed)
        self.plan: Plan | None = None

    # ------------------------------------------------------------------ public API
    async def decide(self, game: Game, seat: int, actions: list[dict]) -> dict:
        return self.decide_sync(game, seat, actions)

    def decide_sync(self, game: Game, seat: int, actions: list[dict]) -> dict:
        types = {a["type"] for a in actions}
        win = next((a for a in actions if a["type"] == "win"), None)
        if win and win.get("enabled"):
            return {"type": "win"}
        if game.phase == "play":
            kong = self._choose_self_kong(game, seat, actions)
            if kong:
                return kong
            return self.ranked_discards(game, seat, actions)[0].action
        if "pass" in types:
            return self._choose_claim(game, seat, actions)
        return actions[0]

    # ------------------------------------------------------------------ analysis helpers
    @staticmethod
    def _split(game: Game, tiles: list[int]) -> tuple[list[int], int]:
        kinds, j = [], 0
        for t in tiles:
            k = tile_kind(t)
            if k in game.jokers:
                j += 1
            elif k < NUM_PLAY_KINDS:
                kinds.append(k)
        return kinds, j

    @staticmethod
    def unseen(game: Game, seat: int) -> list[int]:
        vis = [0] * NUM_PLAY_KINDS
        for p in game.players:
            for d in p.discards:
                k = tile_kind(d.tile)
                if k < NUM_PLAY_KINDS:
                    vis[k] += 1
            for m in p.melds:
                for t in m.tiles:
                    if t >= 0 and tile_kind(t) < NUM_PLAY_KINDS:
                        vis[tile_kind(t)] += 1
        for t in game.players[seat].hand:
            k = tile_kind(t)
            if k < NUM_PLAY_KINDS:
                vis[k] += 1
        ik = game.wall.indicator_kind
        if game.jokers and ik < NUM_PLAY_KINDS:  # without Jokers the indicator stays face down
            vis[ik] += 1
        return [max(0, 4 - v) for v in vis]

    def _needed(self, game: Game, kinds: list[int], jokers: int, sets_needed: int) -> int:
        return needed(counts_from_kinds(kinds), jokers, sets_needed, sets_needed == 4 and game.rules.seven_pairs_ok)

    def _acceptance(self, game: Game, kinds: list[int], jokers: int, sets_needed: int,
                    base: int, unseen: list[int]) -> int:
        """Number of unseen tiles that reduce the tiles-needed count."""
        near: set[int] = set()
        for k in kinds:
            if k < 27:
                b = (k // 9) * 9
                for d in (-2, -1, 0, 1, 2):
                    if b <= k + d < b + 9:
                        near.add(k + d)
            else:
                near.add(k)
        total = 0
        counts = counts_from_kinds(kinds)
        for k in near:
            if k in game.jokers or unseen[k] == 0:
                continue
            counts[k] += 1
            if needed(counts, jokers, sets_needed, sets_needed == 4 and game.rules.seven_pairs_ok) < base:
                total += unseen[k]
            counts[k] -= 1
        # drawing a joker always helps
        jk = next(iter(game.jokers), None)
        if jk is None:
            pass
        elif jk < NUM_PLAY_KINDS:
            total += unseen[jk]
        else:
            total += 2
        return total

    def _value_bias(self, game: Game, seat: int, kinds: list[int], discard_kind: int) -> float:
        """Positive = good to discard this kind for hand value."""
        if self.level == "easy":
            return 0.0
        bias = 0.0
        cnt = kinds.count(discard_kind)
        seat_wind = 27 + game.seat_wind(seat)
        prev_wind = 27 + game.prevalent_wind
        valuable = is_dragon(discard_kind) or discard_kind in (seat_wind, prev_wind)
        if is_honor(discard_kind):
            if valuable and cnt >= 2:
                bias -= 6.0
            elif not valuable and cnt == 1:
                bias += 2.0
        # flush tendency: count tiles per suit incl. melds
        suit_cnt = [0, 0, 0]
        for k in kinds:
            if k < 27:
                suit_cnt[k // 9] += 1
        for m in game.players[seat].melds:
            if m.kind < 27:
                suit_cnt[m.kind // 9] += 3
        dom = max(range(3), key=lambda i: suit_cnt[i])
        honors = sum(1 for k in kinds if is_honor(k))
        if suit_cnt[dom] + honors >= 9 and discard_kind < 27:
            if discard_kind // 9 != dom:
                bias += 3.0 if self.level == "hard" else 2.0
            else:
                bias -= 1.5
        # terminals are slightly worse shape
        if discard_kind < 27 and (discard_kind % 9 in (0, 8)):
            bias += 0.5
        return bias + self._plan_bias(kinds, discard_kind)

    def _plan_bias(self, kinds: list[int], k: int) -> float:
        """Positive = discarding kind k fits the current plan."""
        plan = self.plan
        if plan is None:
            return 0.0
        bias = 0.0
        cnt = kinds.count(k)
        if plan.target in ("half_flush", "full_flush") and plan.suit is not None:
            if k < 27:
                bias += -3.0 if k // 9 == plan.suit else 4.0
            elif k < NUM_PLAY_KINDS:
                bias += 3.0 if plan.target == "full_flush" else (-1.5 if cnt >= 2 else 0.5)
        elif plan.target == "all_pongs":
            bias += -3.0 if cnt >= 2 else 1.5
        elif plan.target == "seven_pairs":
            bias += -4.0 if cnt == 2 else (1.0 if cnt == 1 else 0.0)
        elif plan.target == "all_chows" and is_honor(k):
            bias += 3.0
        if k in plan.keep:
            bias -= 4.0
        return bias

    def _danger(self, game: Game, seat: int, kind: int, unseen: list[int]) -> float:
        if self.level != "hard":
            return 0.0
        threat = 0.0
        for p in game.players:
            if p.seat == seat:
                continue
            threat += 0.6 * len(p.melds)
        live = game.wall.live_remaining
        if live < 40:
            threat += (40 - live) / 15
        if threat < 1.0:
            return 0.0
        if kind >= NUM_PLAY_KINDS:
            return 0.0
        left = unseen[kind]
        if is_honor(kind):
            base = 0.4 * left
        else:
            r = kind % 9
            base = (1.4 if 2 <= r <= 6 else 0.9) * (0.5 + 0.25 * left)
        # tiles just discarded by others are safer
        for p in game.players:
            if p.seat != seat and any(tile_kind(d.tile) == kind for d in p.discards[-6:]):
                base *= 0.5
        return base * threat

    def _wait_points_ok(self, game: Game, seat: int, kinds: list[int], jokers: int,
                        unseen: list[int]) -> bool:
        """With a ready hand, can at least one winning tile reach min_points?"""
        p = game.players[seat]
        sets_needed = 4 - len(p.melds)
        counts = counts_from_kinds(kinds)
        for k in range(NUM_PLAY_KINDS):
            if unseen[k] == 0 and k not in game.jokers:
                continue
            counts[k] += 1
            if needed(counts, jokers, sets_needed, sets_needed == 4 and game.rules.seven_pairs_ok) == 0:
                ctx = WinContext(kinds + [k], jokers, p.melds, [tile_kind(t) for t in p.flowers],
                                 game.seat_wind(seat), game.prevalent_wind, zimo=False)
                res = score_win(ctx, game.rules)
                counts[k] -= 1
                if res and res.qualifying >= game.rules.min_points:
                    return True
                continue
            counts[k] -= 1
        return False

    # ------------------------------------------------------------------ discards
    def ranked_discards(self, game: Game, seat: int, actions: list[dict]) -> list[Candidate]:
        p = game.players[seat]
        sets_needed = 4 - len(p.melds)
        unseen = self.unseen(game, seat)
        disc = [a for a in actions if a["type"] == "discard" and a.get("enabled", True)]
        non_joker = [a for a in disc if not a.get("joker")]
        if non_joker:
            disc = non_joker
        seen_kind: dict[int, dict] = {}
        for a in disc:
            seen_kind.setdefault(tile_kind(a["tile"]), a)
        cands: list[Candidate] = []
        for k, a in seen_kind.items():
            rest = list(p.hand)
            rest.remove(a["tile"])
            kinds, j = self._split(game, rest)
            if any(x >= NUM_PLAY_KINDS for x in kinds):
                n = 9
            else:
                n = self._needed(game, kinds, j, sets_needed)
            acc = 0 if self.level == "easy" else self._acceptance(game, kinds, j, sets_needed, n, unseen)
            hand_kinds, _ = self._split(game, p.hand)
            val = self._value_bias(game, seat, hand_kinds, k)
            if (self.level != "easy" and n == 1 and game.rules.min_points > 0
                    and not self._wait_points_ok(game, seat, kinds, j, unseen)):
                val -= 8.0
            dng = self._danger(game, seat, k, unseen)
            defend = self.plan is not None and self.plan.mode == "defend"
            score = -100.0 * n + acc + 2.0 * val - dng * (12.0 if defend else 6.0 if n >= 3 else 2.5)
            if self.level == "easy":
                score += self.rng.uniform(0, 170)
            cands.append(Candidate(a, n, acc, val, dng, score))
        cands.sort(key=lambda c: c.score, reverse=True)
        return cands

    # ------------------------------------------------------------------ kongs
    def _choose_self_kong(self, game: Game, seat: int, actions: list[dict]) -> dict | None:
        kongs = [a for a in actions if a["type"] == "kong"]
        if not kongs:
            return None
        if self.level == "easy":
            return {"type": "kong", "kind": kongs[0]["kind"]} if self.rng.random() < 0.7 else None
        p = game.players[seat]
        kinds, j = self._split(game, p.hand)
        sets_needed = 4 - len(p.melds)
        base = self._needed(game, kinds, j, sets_needed) if all(k < NUM_PLAY_KINDS for k in kinds) else 9
        for a in kongs:
            k = a["kind"]
            if a["kong"] == "added":
                return {"type": "kong", "kind": k}
            rest = [x for x in kinds if x != k]
            if self._needed(game, rest, j, sets_needed - 1) <= base:
                return {"type": "kong", "kind": k}
        return None

    # ------------------------------------------------------------------ claims
    def _best_after_claim(self, game: Game, seat: int, remove: list[int]) -> int:
        p = game.players[seat]
        rest = list(p.hand)
        for t in remove:
            rest.remove(t)
        kinds, j = self._split(game, rest)
        sets_needed = 4 - len(p.melds) - 1
        best = 99
        for i, k in enumerate(kinds):
            kk = kinds[:i] + kinds[i + 1:]
            best = min(best, self._needed(game, kk, j, sets_needed))
        return best

    def claim_gain(self, game: Game, seat: int, a: dict) -> int:
        p = game.players[seat]
        kinds, j = self._split(game, p.hand)
        if any(k >= NUM_PLAY_KINDS for k in kinds):
            return 0
        n0 = self._needed(game, kinds, j, 4 - len(p.melds))
        n1 = self._best_after_claim(game, seat, a["tiles"])
        return n0 - n1

    def _choose_claim(self, game: Game, seat: int, actions: list[dict]) -> dict:
        best: tuple[float, dict] | None = None
        tile = game.pending["tile"] if game.pending else None
        for a in actions:
            if a["type"] not in ("pong", "kong", "chi"):
                continue
            if a["type"] == "kong":
                if not a["tiles"]:  # Pong upgraded with the discard: hand unchanged, extra draw, +3
                    gain = 1
                else:
                    gain = self.claim_gain(game, seat, {"tiles": a["tiles"][:2]}) if self.level != "easy" else 1
                score = 2.0 + gain
            else:
                gain = self.claim_gain(game, seat, a)
                if gain <= 0:
                    # valuable honour pong is still worth it for normal/hard
                    if (a["type"] == "pong" and tile is not None and self.level != "easy"
                            and self._is_valuable(game, seat, tile_kind(tile))):
                        gain = 0.5
                    else:
                        continue
                score = gain + (0.3 if a["type"] == "pong" else 0.0)
            if self.level == "easy" and self.rng.random() < 0.4:
                continue
            if self.level == "hard" and a["type"] == "chi" and self._prefers_concealed(game, seat):
                continue
            if tile is not None and not self._claim_fits_plan(a["type"], tile_kind(tile), score):
                continue
            if (tile is not None and self.level != "easy" and a["type"] != "kong"
                    and not self._claim_keeps_value(game, seat, a["type"], tile_kind(tile))):
                continue
            if best is None or score > best[0]:
                best = (score, a)
        if best is None:
            return {"type": "pass"}
        a = best[1]
        out = {"type": a["type"]}
        if a["type"] == "chi":
            out["tiles"] = a["tiles"]
        return out

    def _claim_fits_plan(self, typ: str, k: int, score: float) -> bool:
        plan = self.plan
        if plan is None:
            return True
        if plan.target == "seven_pairs":
            return False  # seven pairs must stay concealed
        if plan.target == "all_pongs" and typ == "chi":
            return False
        if plan.target == "all_chows" and typ in ("pong", "kong") and is_honor(k):
            return False
        if plan.target in ("half_flush", "full_flush") and plan.suit is not None and k < 27 and k // 9 != plan.suit:
            return False
        if plan.target == "full_flush" and k >= 27:
            return False
        # opening the hand while defending only helps if it clearly improves it
        return not (plan.mode == "defend" and score < 2.0)

    def _claim_keeps_value(self, game: Game, seat: int, typ: str, k: int) -> bool:
        """Hong Kong: an open hand needs value from somewhere (3 faan), so only open it for a valuable
        honour pong, toward a flush in the main suit, or toward all pongs. (MCR bots did better without
        this: its 8 points also come from chow patterns that need open sets.)"""
        if game.rules.ruleset != "hk":
            return True
        if typ == "pong" and self._is_valuable(game, seat, k):
            return True
        p = game.players[seat]
        kinds, _ = self._split(game, p.hand)
        if any(m.type == "pong" and self._is_valuable(game, seat, m.kind) for m in p.melds):
            return True
        suit_cnt = [0, 0, 0]
        for x in kinds + [m.kind for m in p.melds for _ in range(3)]:
            if x < 27:
                suit_cnt[x // 9] += 1
        dom = max(range(3), key=lambda i: suit_cnt[i])
        honors = sum(1 for x in kinds if is_honor(x))
        if suit_cnt[dom] + honors >= 10 and (k >= 27 or k // 9 == dom):
            return True
        pairs = sum(1 for x in set(kinds) if kinds.count(x) >= 2)
        return typ == "pong" and pairs >= 3 and not any(m.type == "chow" for m in p.melds)

    @staticmethod
    def _is_valuable(game: Game, seat: int, kind: int) -> bool:
        return is_dragon(kind) or (is_wind(kind) and kind in (27 + game.seat_wind(seat),
                                                              27 + game.prevalent_wind))

    def _prefers_concealed(self, game: Game, seat: int) -> bool:
        p = game.players[seat]
        if p.melds:
            return False
        kinds, j = self._split(game, p.hand)
        if any(k >= NUM_PLAY_KINDS for k in kinds):
            return False
        # a nearly-ready concealed hand keeps the Concealed Hand bonus
        return self._needed(game, kinds, j, 4) <= 2
