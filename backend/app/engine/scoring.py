"""Point calculation (rulebook §5).

Every item carries an English name (shown first), the local Indonesian name and the Chinese name.
When a hand can be split in several ways, the split with the highest total is used.
"""

from __future__ import annotations

from dataclasses import dataclass, field

from .hand import Group, counts_from_kinds, decompositions, seven_pairs
from .rules import HouseRules
from .scoring_hk import HK_NAMES, hk_instant, hk_reference, score_win_hk
from .scoring_mcr import MCR_NAMES, mcr_reference, score_win_mcr
from .scoring_orama import INSTANT_POINTS, ORAMA_NAMES, orama_reference, score_win_orama
from .tiles import (
    GREEN_DRAGON,
    RED_DRAGON,
    WHITE_DRAGON,
    flower_number,
    is_black_flower,
    is_dragon,
    is_honor,
    is_red_flower,
    is_wind,
    suit_of,
)

# key -> (English, local Indonesian, Chinese)
NAMES: dict[str, tuple[str, str, str]] = {
    "red_flower": ("Red Flower", "Bunga Merah", "紅花"),
    "seat_flower": ("Seat Flower", "Bunga Sesuai Kursi", "正花"),
    "four_red_flowers": ("Four Red Flowers", "4 Bunga Merah Lengkap", "四紅花"),
    "four_black_flowers": ("Four Black Flowers", "4 Bunga Hitam Lengkap", "四黑花"),
    "no_flowers": ("No Flowers", "Tanpa Bunga", "無花"),
    "eight_flowers": ("Eight Flowers", "8 Bunga Lengkap", "八仙過海"),
    "joker": ("Joker", "Joker", "金"),
    "no_joker": ("No Joker", "Tanpa Joker", "無金"),
    "joker_pair": ("Pair of Jokers", "Sepasang Joker", "金對"),
    "joker_pong": ("Pong of Jokers", "Trio Joker", "金刻"),
    "four_jokers": ("Four Jokers", "4 Joker Tertutup", "四金"),
    "prevalent_wind": ("Prevalent Wind Pong", "Pong Angin Meja", "圈風刻"),
    "seat_wind": ("Seat Wind Pong", "Pong Angin Kursi", "門風刻"),
    "red_dragon": ("Red Dragon Pong", "Pong Naga Merah", "紅中"),
    "green_dragon": ("Green Dragon Pong", "Pong Naga Hijau", "發財"),
    "white_dragon": ("White Dragon Pong", "Pong Naga Putih", "白板"),
    "exposed_kong": ("Exposed Kong", "Kong Terbuka", "明槓"),
    "concealed_kong": ("Concealed Kong", "Kong Tertutup", "暗槓"),
    "zimo": ("Self-Drawn", "Zi-Mo", "自摸"),
    "concealed": ("Concealed Hand", "Men Qing", "門清"),
    "replacement_win": ("Win on Kong Replacement", "Kong Shang Kai Hua", "槓上開花"),
    "flower_replacement_win": ("Win on Flower Replacement", "Menang dari Ubin Pengganti Bunga", "花上自摸"),
    "last_tile": ("Last Tile Win", "Hai Di Lao Yue", "海底撈月"),
    "robbing_kong": ("Robbing the Kong", "Qiang Gang", "搶槓"),
    "heavenly": ("Heavenly Hand", "Tian Hu", "天胡"),
    "earthly": ("Earthly Hand", "Di Hu", "地胡"),
    "all_chows": ("All Chows", "Ping Fu", "平和"),
    "half_flush": ("Half Flush", "Chow It", "混一色"),
    "all_pongs": ("All Pongs", "Tuei Tuei", "碰碰和"),
    "seven_pairs": ("Seven Pairs", "Tujuh Pasangan", "七對"),
    "full_flush": ("Full Flush", "It Set", "清一色"),
    "full_flush_chows": ("Full Flush All Chows", "It Set Ping Fu", "清一色平和"),
    "full_flush_pongs": ("Full Flush All Pongs", "It Set Tuei Tuei", "清一色碰碰和"),
    "all_honors": ("All Honors", "It Set Surat", "字一色"),
    "big_three_dragons": ("Big Three Dragons", "3 Naga Besar", "大三元"),
    "big_four_winds": ("Big Four Winds", "4 Angin Besar", "大四喜"),
}

# Pattern points: (with Joker, without Joker)
PATTERNS: dict[str, tuple[int, int]] = {
    "all_chows": (2, 3),
    "half_flush": (5, 10),
    "all_pongs": (5, 10),
    "seven_pairs": (10, 20),
    "full_flush": (20, 30),
    "full_flush_chows": (30, 40),
    "full_flush_pongs": (40, 50),
    "all_honors": (30, 40),
    "big_three_dragons": (30, 40),
    "big_four_winds": (40, 60),
}


@dataclass
class ScoreItem:
    key: str
    points: int
    count: int = 1

    def to_dict(self) -> dict:
        en, local, zh = NAMES.get(self.key) or ORAMA_NAMES.get(self.key) or HK_NAMES.get(self.key) \
            or MCR_NAMES[self.key]
        return {"key": self.key, "en": en, "local": local, "zh": zh, "points": self.points,
                "count": self.count}


@dataclass
class Meld:
    """A declared meld. type: chow | pong | kong. For a kong, ``concealed`` marks An Gang."""

    type: str
    kind: int
    tiles: list[int] = field(default_factory=list)
    concealed: bool = False
    from_seat: int | None = None
    added: bool = False  # kong upgraded from a pong (Jia Gang)

    def to_dict(self) -> dict:
        return {"type": self.type, "kind": self.kind, "tiles": self.tiles,
                "concealed": self.concealed, "from_seat": self.from_seat, "added": self.added}


@dataclass
class WinContext:
    concealed_kinds: list[int]  # non-joker kinds in hand, including the winning tile
    jokers: int  # joker tiles in hand (including the winning tile if it is a joker)
    melds: list[Meld]
    flowers: list[int]  # revealed flower kinds
    seat_wind: int  # 0..3 (E..N)
    prevalent_wind: int  # 0..3
    zimo: bool = False
    replacement: bool = False
    last_tile: bool = False
    robbing_kong: bool = False
    heavenly: bool = False
    earthly: bool = False
    # used by the Hong Kong and MCR tables
    win_kind: int | None = None  # kind of the winning tile (None: a dealt hand, nothing drawn yet)
    win_visible: int = 0  # other copies of the winning tile visible on the table (discards, exposed melds)
    last_discard: bool = False  # won on the very last discard of the hand
    replacement_kong: bool = False  # self-drawn on a Kong replacement (``replacement`` includes flowers)
    kong_chain: int = 0  # Kong replacements drawn in a row this turn (2 = 槓上槓, Win by Double Kong)
    knitted: list[int] | None = None  # MCR: the knitted straight in this reading


@dataclass
class ScoreResult:
    items: list[ScoreItem]
    total: int
    groups: list[Group]
    capped: bool = False
    instant: str | None = None
    min_total: int | None = None  # what counts toward the minimum when it differs (MCR: without flowers)

    @property
    def qualifying(self) -> int:
        return self.total if self.min_total is None else self.min_total

    def to_dict(self) -> dict:
        return {
            "items": [i.to_dict() for i in self.items],
            "total": self.total,
            "min_total": self.qualifying,
            "capped": self.capped,
            "instant": self.instant,
            "groups": [
                {"type": g.type, "kind": g.kind, "jokers": g.jokers, "concealed": g.concealed}
                for g in self.groups
            ],
        }


def flower_items(flowers: list[int], seat_wind: int) -> list[ScoreItem]:
    items: list[ScoreItem] = []
    seat_no = seat_wind + 1
    reds = [f for f in flowers if is_red_flower(f)]
    blacks = [f for f in flowers if is_black_flower(f)]
    if not flowers:
        return [ScoreItem("no_flowers", 2)]
    if len(reds) == 4:
        items.append(ScoreItem("four_red_flowers", 7))
    else:
        if reds:
            items.append(ScoreItem("red_flower", len(reds), len(reds)))
        if any(flower_number(f) == seat_no for f in reds):
            items.append(ScoreItem("seat_flower", 1))
    if len(blacks) == 4:
        items.append(ScoreItem("four_black_flowers", 3))
    elif any(flower_number(f) == seat_no for f in blacks):
        items.append(ScoreItem("seat_flower", 1))
    # merge the two possible seat-flower entries
    seat = [i for i in items if i.key == "seat_flower"]
    if len(seat) > 1:
        items = [i for i in items if i.key != "seat_flower"] + [ScoreItem("seat_flower", 2, 2)]
    return items


def is_instant_win(jokers_in_hand: int, flowers: list[int], joker_set_size: int) -> str | None:
    if len(flowers) == 8:
        return "eight_flowers"
    if jokers_in_hand >= 4 and joker_set_size >= 1:
        return "four_jokers"
    return None


def instant_score(kind: str, rules: HouseRules) -> ScoreResult:
    if rules.ruleset == "hk":
        return hk_instant(rules)
    if rules.orama:
        key = "o_eight_flowers" if kind == "eight_flowers" else "o_four_jokers"
        return ScoreResult([ScoreItem(key, INSTANT_POINTS)], INSTANT_POINTS, [], instant=kind)
    pts = rules.values.eight_flowers if kind == "eight_flowers" else rules.values.four_jokers
    return ScoreResult([ScoreItem(kind, pts)], pts, [], instant=kind)


def _pongish(g: Group) -> bool:
    return g.type in ("pong", "mpong", "kong")


def _score_groups(groups: list[Group], ctx: WinContext, rules: HouseRules, is_seven: bool) -> list[ScoreItem]:
    items: list[ScoreItem] = []
    v = rules.values
    with_joker = ctx.jokers > 0
    col = 0 if with_joker else 1

    def pat(key: str) -> None:
        items.append(ScoreItem(key, PATTERNS[key][col]))

    # --- flowers
    items += flower_items(ctx.flowers, ctx.seat_wind)

    # --- jokers
    if ctx.jokers:
        items.append(ScoreItem("joker", ctx.jokers, ctx.jokers))
    elif rules.use_jokers:
        items.append(ScoreItem("no_joker", 2))
    jp = sum(1 for g in groups if g.type == "jpair")
    jt = sum(1 for g in groups if g.type == "jpong")
    if jp:
        items.append(ScoreItem("joker_pair", 10 * jp, jp))
    if jt:
        items.append(ScoreItem("joker_pong", 20 * jt, jt))

    sets = [g for g in groups if g.type not in ("pair", "jpair")]
    pongs = [g for g in sets if _pongish(g)]
    pong_kinds = {g.kind for g in pongs}

    # --- patterns
    kinds = [g.kind for g in groups if g.kind >= 0]
    suits = {suit_of(k) for k in kinds if k < 27}
    honors = any(is_honor(k) for k in kinds)
    all_chows = not is_seven and all(g.type in ("chow", "mchow", "jpong") for g in sets)
    all_pongs = not is_seven and all(g.type in ("pong", "mpong", "kong", "jpong") for g in sets)
    big_dragons = {RED_DRAGON, GREEN_DRAGON, WHITE_DRAGON} <= pong_kinds
    big_winds = {27, 28, 29, 30} <= pong_kinds
    excluded: set[str] = set()

    if is_seven:
        pat("seven_pairs")
    if len(suits) == 1 and not honors:
        if all_chows:
            pat("full_flush_chows")
        elif all_pongs:
            pat("full_flush_pongs")
        else:
            pat("full_flush")
    elif not suits and honors:
        pat("all_honors")
        excluded.add("all_pongs")
    else:
        if len(suits) == 1 and honors:
            pat("half_flush")
        if all_chows:
            pat("all_chows")
        if all_pongs and not big_winds:
            pat("all_pongs")
    if big_dragons:
        pat("big_three_dragons")
        excluded |= {"red_dragon", "green_dragon", "white_dragon"}
    if big_winds:
        pat("big_four_winds")
        excluded |= {"prevalent_wind", "seat_wind", "all_pongs"}
    items = [i for i in items if i.key not in excluded]

    # --- special sets
    if not big_winds:
        if 27 + ctx.prevalent_wind in pong_kinds:
            items.append(ScoreItem("prevalent_wind", 1))
        if 27 + ctx.seat_wind in pong_kinds:
            items.append(ScoreItem("seat_wind", 1))
    if not big_dragons:
        if RED_DRAGON in pong_kinds:
            items.append(ScoreItem("red_dragon", 2))
        if GREEN_DRAGON in pong_kinds:
            items.append(ScoreItem("green_dragon", 1))
        if WHITE_DRAGON in pong_kinds:
            items.append(ScoreItem("white_dragon", 1))
    ek = sum(1 for m in ctx.melds if m.type == "kong" and not m.concealed)
    ck = sum(1 for m in ctx.melds if m.type == "kong" and m.concealed)
    if ek:
        items.append(ScoreItem("exposed_kong", 3 * ek, ek))
    if ck:
        items.append(ScoreItem("concealed_kong", 6 * ck, ck))

    # --- winning conditions
    if ctx.zimo:
        items.append(ScoreItem("zimo", v.zimo))
    if not is_seven and all(m.type == "kong" and m.concealed for m in ctx.melds):
        items.append(ScoreItem("concealed", v.concealed))
    if ctx.replacement:
        items.append(ScoreItem("replacement_win" if ctx.replacement_kong else "flower_replacement_win", v.replacement_win))
    if ctx.last_tile:
        items.append(ScoreItem("last_tile", v.last_tile))
    if ctx.robbing_kong:
        items.append(ScoreItem("robbing_kong", v.robbing_kong))
    if ctx.heavenly:
        items.append(ScoreItem("heavenly", v.heavenly_earthly))
    if ctx.earthly:
        items.append(ScoreItem("earthly", v.heavenly_earthly))
    return items


def _meld_groups(melds: list[Meld]) -> list[Group]:
    out = []
    for m in melds:
        t = {"chow": "mchow", "pong": "mpong", "kong": "kong"}[m.type]
        out.append(Group(t, m.kind, 0, concealed=m.concealed))
    return out


def score_win(ctx: WinContext, rules: HouseRules) -> ScoreResult | None:
    """Best score for a structurally complete hand, or None if the hand is not complete."""
    if rules.orama:
        return score_win_orama(ctx, rules)
    if rules.ruleset == "hk":
        return score_win_hk(ctx, rules)
    if rules.ruleset == "mcr":
        return score_win_mcr(ctx, rules)
    counts = counts_from_kinds(ctx.concealed_kinds)
    sets_needed = 4 - len(ctx.melds)
    candidates: list[tuple[list[Group], bool]] = []
    for d in decompositions(counts, ctx.jokers, sets_needed):
        candidates.append((list(d) + _meld_groups(ctx.melds), False))
    if not ctx.melds:
        sp = seven_pairs(counts, ctx.jokers)
        if sp is not None:
            candidates.append((list(sp), True))
    best: ScoreResult | None = None
    for groups, is_seven in candidates:
        items = _score_groups(groups, ctx, rules, is_seven)
        total = sum(i.points for i in items)
        if best is None or total > best.total:
            best = ScoreResult(items, total, groups)
    if best and rules.point_cap and best.total > rules.point_cap:
        best.total = rules.point_cap
        best.capped = True
    return best


def kong_points(meld: Meld) -> int:
    """+6 concealed, +3 exposed/added (both rulesets)."""
    return 6 if meld.concealed else 3


# Reference table for the UI side panel (English first).
def reference_table(rules: HouseRules) -> list[dict]:
    if rules.orama:
        return orama_reference(rules)
    if rules.ruleset == "hk":
        return hk_reference(rules)
    if rules.ruleset == "mcr":
        return mcr_reference(rules)
    v = rules.values

    def row(key: str, pts: str, section: str) -> dict:
        en, local, zh = NAMES[key]
        return {"key": key, "en": en, "local": local, "zh": zh, "points": pts, "section": section}

    joker_rows = [
        row("joker", "+1 each", "jokers"),
        row("no_joker", "+2", "jokers"),
        row("joker_pair", "+10", "jokers"),
        row("joker_pong", "+20", "jokers"),
        row("four_jokers", f"{v.four_jokers} (instant)", "jokers"),
    ]
    rows = [
        row("red_flower", "+1 each", "flowers"),
        row("seat_flower", "+1", "flowers"),
        row("four_red_flowers", "+7", "flowers"),
        row("four_black_flowers", "+3", "flowers"),
        row("no_flowers", "+2", "flowers"),
        row("eight_flowers", f"{v.eight_flowers} (instant)", "flowers"),
        *(joker_rows if rules.use_jokers else []),
        row("prevalent_wind", "+1", "sets"),
        row("seat_wind", "+1", "sets"),
        row("red_dragon", "+2", "sets"),
        row("green_dragon", "+1", "sets"),
        row("white_dragon", "+1", "sets"),
        row("exposed_kong", "+3", "sets"),
        row("concealed_kong", "+6", "sets"),
        row("zimo", f"+{v.zimo}", "win"),
        row("concealed", f"+{v.concealed}", "win"),
        row("replacement_win", f"+{v.replacement_win}", "win"),
        row("flower_replacement_win", f"+{v.replacement_win}", "win"),
        row("last_tile", f"+{v.last_tile}", "win"),
        row("robbing_kong", f"+{v.robbing_kong}", "win"),
        row("heavenly", f"+{v.heavenly_earthly}", "win"),
        row("earthly", f"+{v.heavenly_earthly}", "win"),
    ]
    for key, (a, b) in PATTERNS.items():
        rows.append(row(key, f"+{a} / +{b}" if rules.use_jokers else f"+{b}", "patterns"))
    return rows


__all__ = [
    "NAMES",
    "PATTERNS",
    "Meld",
    "ScoreItem",
    "ScoreResult",
    "WinContext",
    "flower_items",
    "instant_score",
    "is_dragon",
    "is_instant_win",
    "is_wind",
    "kong_points",
    "reference_table",
    "score_win",
]
