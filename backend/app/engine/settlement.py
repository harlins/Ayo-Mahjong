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
Gambling (coins, zero-sum, x rate):
  Zi-Mo:   each of the 3 opponents pays points x rate
  Discard: the discarder alone pays 3 x points x rate
  Kongs:   only the winner gains; with gambling_kong_pay each opponent also pays a non-winner's
           kong points x rate to the kong maker.
  Nobody pays more than they hold: a short payer pays everything left and is bankrupt.
Draw (wall exhausted): nobody pays, unless kong_paid_on_draw is on.
Hong Kong (tournament and gambling, zero-sum; points = faan table, half or full spicy; x rate in gambling):
  Zi-Mo:   each of the 3 opponents pays half the table points (rounded up)
  Discard: the discarder pays the table points (全銃), or half of them with the other two paying a quarter
           each (半銃)
MCR (zero-sum, x rate in gambling): Zi-Mo: each opponent pays 8 + points; discard: the discarder pays
  8 + points, the other two pay 8 each. No Kong payments in either.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from .game import Game
from .rules import HouseRules
from .scoring import kong_points
from .scoring_hk import hk_base_points


def settle(game: Game, rules: HouseRules, dealer_streak: int = 0,
           balances: list[int] | None = None) -> dict[str, Any]:
    """Score transfers for a finished hand. `balances` (gambling) caps what each seat can pay."""
    del dealer_streak  # kept for call compatibility
    res = game.result
    assert res is not None
    deltas = [0, 0, 0, 0]
    lines: list[dict] = []
    gambling = rules.match_mode == "gambling"
    rate = rules.rate if gambling else 1
    winners = {w["seat"] for w in res["winners"]}
    left = list(balances) if (gambling and balances is not None) else None

    def pay(frm: int | None, to: int, amount: int, why: str, calc: str | None = None) -> None:
        if frm is not None and left is not None:
            amount = max(0, min(amount, left[frm]))
            left[frm] -= amount
            left[to] += amount
        if amount == 0:
            return
        deltas[to] += amount
        if frm is not None:
            deltas[frm] -= amount
        line: dict[str, Any] = {"from": frm, "to": to, "amount": amount, "why": why}
        if calc:
            line["calc"] = calc
        lines.append(line)

    if rules.ruleset in ("hk", "mcr"):
        return _settle_hk_mcr(res, rules, rate, pay, deltas, lines)

    if res["type"] == "win":
        src = res["from_seat"]
        for w in res["winners"]:
            s, pts = w["seat"], w["points"]
            if w["zimo"]:
                if gambling:
                    for o in range(4):
                        if o != s:
                            pay(o, s, pts * rate, "zimo")
                else:
                    pay(None, s, pts * 8, "zimo")
            else:
                if gambling:
                    pay(src, s, 3 * pts * rate, "discard")
                else:
                    pay(None, s, pts * 6, "discard")
                    for o in range(4):
                        if o != s and o != src and o not in winners:
                            pay(None, o, pts, "defended")
    # kong points for seats that did not win (a winner's kongs are already in their hand score).
    # orama108: kongs are direct points outside the hand score, so every kong maker gets them, the winner
    # included, on a win or a draw (gambling too: each opponent pays them x rate).
    kongs_paid = not gambling or rules.gambling_kong_pay or rules.orama
    if kongs_paid and (res["type"] == "win" or rules.kong_paid_on_draw):
        for s in range(4):
            if s in winners and not rules.orama:
                continue
            for m in game.kong_melds(s):
                kp = kong_points(m)
                if gambling:
                    for o in range(4):
                        if o != s:
                            pay(o, s, kp * rate, "kong")
                else:
                    pay(None, s, kp, "kong")
    return {"deltas": deltas, "lines": lines}


def _settle_hk_mcr(res: dict, rules: HouseRules, rate: int, pay: Any, deltas: list[int],
                   lines: list[dict]) -> dict[str, Any]:
    """Zero-sum payments of the Hong Kong and MCR tables; every line carries the formula (``calc``)."""
    conv: list[dict] = []
    if res["type"] != "win":
        return {"deltas": deltas, "lines": lines, "conv": conv}
    src = res["from_seat"]
    x = f" × {rate}" if rate > 1 else ""

    def half(v: int) -> int:
        return -(-v // 2)

    for w in res["winners"]:
        s, pts = w["seat"], w["points"]
        if rules.ruleset == "hk":
            base = hk_base_points(pts, rules.hk_spicy)
            conv.append({"seat": s, "kind": "hk", "faan": pts, "base": base, "spicy": rules.hk_spicy})
            if w["zimo"]:
                for o in range(4):
                    if o != s:
                        pay(o, s, half(base) * rate, "zimo", f"{base} ÷ 2{x}")
            elif rules.hk_discard_pays == "all":
                pay(src, s, base * rate, "discard", f"{base}{x}")
            else:
                pay(src, s, half(base) * rate, "discard", f"{base} ÷ 2{x}")
                for o in range(4):
                    if o not in (s, src):
                        pay(o, s, half(half(base)) * rate, "shared", f"{base} ÷ 4{x}")
        else:
            conv.append({"seat": s, "kind": "mcr", "points": pts})
            for o in range(4):
                if o == s:
                    continue
                full = w["zimo"] or o == src
                why = "zimo" if w["zimo"] else "discard" if full else "base"
                pay(o, s, (8 + pts if full else 8) * rate, why, (f"8 + {pts}" if full else "8") + x)
    return {"deltas": deltas, "lines": lines, "conv": conv}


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
        if self.rules.match_mode == "gambling" and self.scores == [0, 0, 0, 0]:
            self.scores = [self.rules.start_coins] * 4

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
        st = settle(g, self.rules, balances=self.scores)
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
            self.prevalent_wind = (self.game_no // 4) % 4  # games 1-4 East, 5-8 South
            self.over = self.game_no >= self.rules.games_per_match
            if self.rules.dealer_stays_on_win:
                # PB ORAMA BAB II / Hong Kong: still 8 games, but a winning dealer stays dealer; after a draw
                # it moves on
                if any(w["seat"] == g.dealer for w in res["winners"]):
                    self.dealer_streak += 1
                else:
                    self.dealer_streak = 0
                    self.dealer = (self.dealer + 1) % 4
                return
            self.dealer = (self.first_dealer + self.game_no) % 4
            return
        # gambling: endless; the dealer keeps the seat after winning or a draw (Lian Zhuang)
        dealer_won = any(w["seat"] == g.dealer for w in res["winners"])
        if dealer_won or res["type"] == "draw":
            self.dealer_streak += 1
            return
        self.dealer_streak = 0
        self.dealer = (self.dealer + 1) % 4
        if self.dealer == self.first_dealer:
            self.prevalent_wind = (self.prevalent_wind + 1) % 4
