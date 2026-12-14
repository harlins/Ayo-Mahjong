"""House rules (rulebook §7) and configurable scoring values."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field, fields
from typing import Any, Literal

KimDiscardRule = Literal["locked", "allow_burn", "allow_deadhand"]
PayoutMode = Literal["single", "split"]
MatchMode = Literal["tournament", "casual"]
TournamentSettlement = Literal["orama", "zero_sum"]


@dataclass
class ScoreValues:
    """Values for rulebook items given as a range; defaults are the low end."""

    zimo: int = 1  # +1..+2
    concealed: int = 2
    replacement_win: int = 2  # +2..+5
    last_tile: int = 2  # +2..+5
    robbing_kong: int = 2  # +2..+5
    heavenly_earthly: int = 30  # +30..+40
    eight_flowers: int = 20  # 20..30
    four_jokers: int = 30  # 30..40


@dataclass
class HouseRules:
    min_points: int = 5  # 0 (beginner), 3 (intermediate), 5 (tournament / ORAMA)
    kim_discard_rule: KimDiscardRule = "locked"
    point_cap: int | None = None  # None = uncapped, e.g. 50 or 108
    discard_payout_mode: PayoutMode = "single"  # casual coins only
    allow_multiple_winners: bool = False
    missed_win_lock: bool = False  # after passing a Win, no Win on that tile kind until your next turn
    kong_paid_on_draw: bool = False  # rulebook §6A pays kongs on a draw; user default: nobody pays on a draw
    match_mode: MatchMode = "tournament"
    tournament_settlement: TournamentSettlement = "zero_sum"
    games_per_match: int = 8  # tournament: 8 games, dealer always rotates
    casual_rounds: int = 2  # casual: number of prevailing-wind rounds (1 = East only, 2 = East+South)
    base_stake: int = 100  # casual: coins per point
    casual_start_coins: int = 10000
    zimo_double: bool = False  # casual: Zi-Mo payers pay 2x
    dealer_streak_bonus: int = 1  # casual: +points per dealer streak (Lian Zhuang)
    claim_timeout_s: float = 10.0
    values: ScoreValues = field(default_factory=ScoreValues)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)

    @classmethod
    def from_dict(cls, data: dict[str, Any] | None) -> HouseRules:
        data = dict(data or {})
        vals = data.pop("values", None) or {}
        names = {f.name for f in fields(cls)}
        rules = cls(**{k: v for k, v in data.items() if k in names})
        vnames = {f.name for f in fields(ScoreValues)}
        rules.values = ScoreValues(**{k: v for k, v in vals.items() if k in vnames})
        if rules.min_points not in (0, 3, 5):
            rules.min_points = max(0, int(rules.min_points))
        return rules
