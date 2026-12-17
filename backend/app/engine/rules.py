"""House rules (rulebook §7) and configurable scoring values."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field, fields
from typing import Any, Literal

KimDiscardRule = Literal["locked", "allow_burn", "allow_deadhand"]
MatchMode = Literal["tournament", "gambling"]
# Point table: the community "Mahjong KIM (classic)" table, the official PB ORAMA "Peraturan Poin 108"
# (Panduan Ringkas v1.0.0 Deklarasi), Hong Kong faan scoring, or Chinese Official (MCR, 81 fan). The last
# three also fix the table rules their rulebooks set (see apply_ruleset).
Ruleset = Literal["kim_classic", "orama108", "hk", "mcr"]
RULESETS: tuple[str, ...] = ("kim_classic", "orama108", "hk", "mcr")
HkSpicy = Literal["half", "full"]
HkDiscardPays = Literal["all", "half"]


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
    ruleset: Ruleset = "orama108"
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
    games_per_match: int = 8  # tournament: 8 games (kim_classic: the dealer always rotates)
    # gambling: coins per point. Default 100 (faster, more swing) against a 10,000 bankroll: a typical
    # discard loss is ~2,000 (20%), a 1-in-100 hand ~7,000. 50 is the slower option (~1,000 / ~3,500).
    rate: int = 100
    gambling_kong_pay: bool = False  # gambling: opponents also pay a non-winner's kong points x rate
    start_coins: int = 10000  # gambling: every player and every new bot starts with this
    claim_timeout_s: float = 10.0
    # Hong Kong: faan -> points table (half spicy 半辣 / full spicy 全辣) and who pays a discard win
    # (all: the discarder pays it all, 全銃; half: the discarder half, the other two a quarter each, 半銃)
    hk_spicy: HkSpicy = "half"
    hk_discard_pays: HkDiscardPays = "all"
    # Hong Kong variants (Wikipedia: "played by some variants" / "certain custom rules"), off by default:
    # Seven Pairs 七對子 4 faan, and eight flowers/seasons as an instant limit win (八仙過海)
    hk_seven_pairs: bool = False
    hk_flower_win: bool = False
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
        if self.ruleset in ("hk", "mcr"):
            self._apply_hk_mcr()
            return
        self.games_per_match = 8
        if self.ruleset != "orama108":
            return
        self.missed_win_lock = True
        self.kim_discard_rule = "allow_deadhand"
        self.kong_paid_on_draw = True
        self.allow_multiple_winners = False
        self.added_kong_from_discard = False
        self.point_cap = None

    def _apply_hk_mcr(self) -> None:
        """Hong Kong and MCR have no Jokers and no direct Kong payments.

        - hk: minimum faan as chosen (default 3), table limit 8 / 10 / 13 faan (default 10, HK Mahjong
          Association), a winning dealer stays dealer; 8 games.
        - mcr: 8-point minimum without flowers, no point cap, one winner, no missed-win lock, the dealer
          always moves on; 16 hands (East, South, West, North rounds) as in competition.
        """
        self.use_jokers = False
        self.kim_discard_rule = "locked"
        self.kong_paid_on_draw = False
        self.gambling_kong_pay = False
        self.added_kong_from_discard = False
        if self.ruleset == "mcr":
            self.min_points = 8
            self.point_cap = None
            self.allow_multiple_winners = False
            self.missed_win_lock = False
            self.games_per_match = 16
        else:
            self.min_points = max(0, min(13, int(self.min_points)))
            if self.point_cap not in (8, 10, 13):
                self.point_cap = 10
            self.games_per_match = 8
            if self.hk_spicy not in ("half", "full"):
                self.hk_spicy = "half"
            if self.hk_discard_pays not in ("all", "half"):
                self.hk_discard_pays = "all"

    @property
    def seven_pairs_ok(self) -> bool:
        """Seven Pairs is a winning shape everywhere except Hong Kong without its house rule."""
        return self.ruleset != "hk" or self.hk_seven_pairs

    @property
    def dealer_stays_on_win(self) -> bool:
        """Tournament: a winning dealer keeps the deal (PB ORAMA BAB II, Hong Kong); else it always moves."""
        return self.ruleset in ("orama108", "hk")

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
            rules.ruleset = "orama108"
        if rules.match_mode not in ("tournament", "gambling"):
            rules.match_mode = "tournament"
        rules.rate = max(1, min(10_000, int(rules.rate)))
        rules.start_coins = 10_000  # fixed: the wallet is shared across games
        if rules.min_points not in (0, 3, 5) and rules.ruleset not in ("hk", "mcr"):
            rules.min_points = max(0, int(rules.min_points))
        rules.apply_ruleset()
        return rules
