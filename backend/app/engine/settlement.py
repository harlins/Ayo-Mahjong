"""Settlement after a hand, and match progression (rulebook §6 + PB ORAMA Poin 108).

Tournament / zero-sum (optional, rulebook §6A as first read):
  Zi-Mo:   the 3 opponents pay points x 8 in total, split evenly; the remainder (points x 8 is not
           always divisible by 3) is paid by the dealer, or by the seat after the winner when the
           winner is the dealer
  Discard: only the discarder pays points x 6; the other two pay nothing
  Kongs:   each opponent pays the kong points to the kong maker.
Tournament / ORAMA 2026 conversion (default, non-negative; per majiang.id summary of PB ORAMA Poin 108):
  Zi-Mo:   winner +points x 8, others +0
  Discard: winner +points x 6, the two non-discarders +points x 1 each, discarder +0
  Kongs of non-winners: +3 (exposed) / +6 (concealed) to the kong maker.
Casual coins (zero-sum, x base_stake):
  Zi-Mo:   each opponent pays points (x2 with zimo_double)
  Discard: single payer (discarder pays points) or split (discarder 2x, the other two 1x)
  Dealer streak (Lian Zhuang): a winning dealer adds dealer_streak_bonus x streak points.
  Kongs:   each opponent pays the kong points.
Draw (wall exhausted): nobody pays, unless kong_paid_on_draw is on.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from .game import Game
from .rules import HouseRules
from .scoring import kong_points


def settle(game: Game, rules: HouseRules, dealer_streak: int = 0) -> dict[str, Any]:
    res = game.result
    assert res is not None
    deltas = [0, 0, 0, 0]
    lines: list[dict] = []
    casual = rules.match_mode == "casual"
    stake = rules.base_stake if casual else 1
    zero_sum = casual or rules.tournament_settlement == "zero_sum"
    winners = {w["seat"] for w in res["winners"]}

    def pay(frm: int | None, to: int, amount: int, why: str) -> None:
        if amount == 0:
            return
        deltas[to] += amount
        if frm is not None:
            deltas[frm] -= amount
        lines.append({"from": frm, "to": to, "amount": amount, "why": why})

    if res["type"] == "win":
        src = res["from_seat"]
        for w in res["winners"]:
            s, pts = w["seat"], w["points"]
            if casual and s == game.dealer and dealer_streak > 0:
                pts += rules.dealer_streak_bonus * dealer_streak
                w["streak_bonus"] = rules.dealer_streak_bonus * dealer_streak
            if w["zimo"]:
                if casual:
                    mult = 2 if rules.zimo_double else 1
                    for o in range(4):
                        if o != s:
                            pay(o, s, pts * mult * stake, "zimo")
                elif zero_sum:
                    total = pts * 8
                    share, rem = divmod(total, 3)
                    extra = game.dealer if game.dealer != s else (s + 1) % 4
                    for o in range(4):
                        if o != s:
                            pay(o, s, (share + (rem if o == extra else 0)), "zimo")
                else:
                    pay(None, s, pts * 8, "zimo")
            else:
                if casual:
                    if rules.discard_payout_mode == "split":
                        for o in range(4):
                            if o == s or o in winners:
                                continue
                            pay(o, s, pts * (2 if o == src else 1) * stake, "discard")
                    else:
                        pay(src, s, pts * stake, "discard")
                elif zero_sum:
                    pay(src, s, pts * 6, "discard")
                else:
                    pay(None, s, pts * 6, "discard")
                    for o in range(4):
                        if o != s and o != src and o not in winners:
                            pay(None, o, pts, "defended")
    # kong points for seats that did not win (a winner's kongs are already in their hand score)
    if res["type"] == "win" or rules.kong_paid_on_draw:
        for s in range(4):
            if s in winners:
                continue
            for m in game.kong_melds(s):
                kp = kong_points(m)
                if zero_sum:
                    for o in range(4):
                        if o != s:
                            pay(o, s, kp * stake, "kong")
                else:
                    pay(None, s, kp, "kong")
    return {"deltas": deltas, "lines": lines}


@dataclass
class Match:
    """A sequence of hands with dealer rotation and cumulative scores."""

    rules: HouseRules
    seed: int | None = None
    scores: list[int] = field(default_factory=lambda: [0, 0, 0, 0])
    dealer: int = 0
    prevalent_wind: int = 0
    game_no: int = 0  # 0-based number of the hand being played
    dealer_streak: int = 0
    first_dealer: int = 0
    over: bool = False
    history: list[dict] = field(default_factory=list)
    game: Game | None = None
    auto_draw: bool = True

    def __post_init__(self) -> None:
        if self.rules.match_mode == "casual":
            self.scores = [self.rules.casual_start_coins] * 4

    def total_games_label(self) -> str:
        if self.rules.match_mode == "tournament":
            return str(self.rules.games_per_match)
        return "∞"

    def start_game(self) -> Game:
        seed = None if self.seed is None else self.seed * 1000 + self.game_no
        self.game = Game(self.rules, seed=seed, dealer=self.dealer,
                         prevalent_wind=self.prevalent_wind, auto_draw=self.auto_draw)
        return self.game

    def finish_game(self) -> dict[str, Any]:
        g = self.game
        assert g is not None and g.phase == "ended" and g.result is not None
        st = settle(g, self.rules, self.dealer_streak)
        for i in range(4):
            self.scores[i] += st["deltas"][i]
        record = {"game_no": self.game_no, "dealer": self.dealer,
                  "prevalent_wind": self.prevalent_wind, "result": g.result, **st,
                  "scores": list(self.scores)}
        self.history.append(record)
        self._advance(g)
        record["match_over"] = self.over
        return record

    def _advance(self, g: Game) -> None:
        res = g.result
        assert res is not None
        self.game_no += 1
        if self.rules.match_mode == "tournament":
            self.dealer = (self.first_dealer + self.game_no) % 4
            self.prevalent_wind = (self.game_no // 4) % 4
            self.over = self.game_no >= self.rules.games_per_match
            return
        dealer_won = any(w["seat"] == g.dealer for w in res["winners"])
        if dealer_won or res["type"] == "draw":
            self.dealer_streak += 1
            return
        self.dealer_streak = 0
        self.dealer = (self.dealer + 1) % 4
        if self.dealer == self.first_dealer:
            self.prevalent_wind += 1
            if self.prevalent_wind >= self.rules.casual_rounds:
                self.over = True
