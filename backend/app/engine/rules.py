"""House rules (rulebook §7) and configurable scoring values."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field, fields
from typing import Any, Literal

KimDiscardRule = Literal["locked", "allow_burn", "allow_deadhand"]
MatchMode = Literal["tournament", "gambling"]
TournamentSettlement = Literal["orama", "zero_sum"]
# Point table: the community "Mahjong KIM (classic)" table, or the official PB ORAMA "Peraturan Poin 108"
# (Panduan Ringkas v1.0.0 Deklarasi). orama108 also fixes the table rules the rulebook sets (see apply_ruleset).
Ruleset = Literal["kim_classic", "orama108"]
RULESETS: tuple[str, ...] = ("kim_classic", "orama108")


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
    ruleset: Ruleset = "kim_classic"
    # False = no wild tiles: no indicator is revealed, nothing is a Joker, patterns score their
    # without-Joker value and the "No Joker" bonus is not given (every hand would have it).
    use_jokers: bool = True
    min_points: int = 5  # 0 (beginner), 3 (intermediate), 5 (tournament / ORAMA)
    kim_discard_rule: KimDiscardRule = "locked"
    point_cap: int | None = None  # None = uncapped, e.g. 50 or 108
    allow_multiple_winners: bool = False
    missed_win_lock: bool = False  # after passing a Win, no Win on that tile kind until your next turn
    # house rule: an exposed Pong may become a Kong with the 4th tile from someone's discard (Jia Gang)
    added_kong_from_discard: bool = False
    kong_paid_on_draw: bool = False  # rulebook §6A pays kongs on a draw; user default: nobody pays on a draw
    match_mode: MatchMode = "tournament"
    tournament_settlement: TournamentSettlement = "orama"
    games_per_match: int = 8  # tournament: 8 games (kim_classic: the dealer always rotates)
    # gambling: coins per point. Default 100 (faster, more swing) against a 10,000 bankroll: a typical
    # discard loss is ~2,000 (20%), a 1-in-100 hand ~7,000. 50 is the slower option (~1,000 / ~3,500).
    rate: int = 100
    gambling_kong_pay: bool = False  # gambling: opponents also pay a non-winner's kong points x rate
    start_coins: int = 10000  # gambling: every player and every new bot starts with this
    claim_timeout_s: float = 10.0
    values: ScoreValues = field(default_factory=ScoreValues)

    def __post_init__(self) -> None:
        self.apply_ruleset()

    def apply_ruleset(self) -> None:
        """orama108: the rules PB ORAMA sets, so they are not house options.

        - Missed Win (Etika 8): after passing a valid Win, no Win at all until your own next turn is done.
        - Discarding a Joker (Sanksi 7): allowed, but that player cannot win this game (may still claim).
        - Direct points (BAB X): kongs score even without winning, also on a draw.
        - One winner per game; a Pong becomes a Kong only with your own drawn tile; no point cap.
        """
        if self.ruleset != "orama108":
            return
        self.missed_win_lock = True
        self.kim_discard_rule = "allow_deadhand"
        self.kong_paid_on_draw = True
        self.allow_multiple_winners = False
        self.added_kong_from_discard = False
        self.point_cap = None

    @property
    def orama(self) -> bool:
        return self.ruleset == "orama108"

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)

    @classmethod
    def from_dict(cls, data: dict[str, Any] | None) -> HouseRules:
        data = dict(data or {})
        if data.get("match_mode") == "casual":  # renamed
            data["match_mode"] = "gambling"
        vals = data.pop("values", None) or {}
        names = {f.name for f in fields(cls)}
        rules = cls(**{k: v for k, v in data.items() if k in names})
        vnames = {f.name for f in fields(ScoreValues)}
        rules.values = ScoreValues(**{k: v for k, v in vals.items() if k in vnames})
        if rules.ruleset not in RULESETS:
            rules.ruleset = "kim_classic"
        if rules.match_mode not in ("tournament", "gambling"):
            rules.match_mode = "tournament"
        rules.rate = max(1, min(10_000, int(rules.rate)))
        rules.start_coins = 10_000  # fixed: the wallet is shared across games
        if rules.min_points not in (0, 3, 5):
            rules.min_points = max(0, int(rules.min_points))
        rules.apply_ruleset()
        return rules
