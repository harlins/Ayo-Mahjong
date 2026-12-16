"""Point table of PB ORAMA "Peraturan Poin 108" (Panduan Ringkas, versi 1.0.0 Deklarasi), ruleset ``orama108``.

Numbers refer to the rulebook's 35 combinations. Interpretations where the rulebook is silent:
- Kongs (BAB X) are "direct points": never part of the hand total (so not multiplied and not counted toward the
  minimum); settlement credits them to every kong maker, the winner included, even on a draw.
- #27 Pair of Jokers / #28 Triplet of Jokers "not stacked with #25": the Jokers inside that pair/triplet do not
  also score +1 each; other Jokers in the hand still do.
- #15 Nine Gates is checked on all 14 tiles of one suit (Jokers fill gaps); the rulebook adds no restriction, so
  it stacks with All Flush (#8).
- #35 counts only when no flower was ever received and the winning hand has no wind or dragon.
- Instant wins (#29 Four Jokers, #34 Eight Flowers) score their fixed +10 only, on the player's own turn.
"""

from __future__ import annotations

from typing import TYPE_CHECKING

from .hand import Group, counts_from_kinds, decompositions, seven_pairs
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

if TYPE_CHECKING:
    from .rules import HouseRules
    from .scoring import ScoreItem, ScoreResult, WinContext

# key -> (English, local Indonesian as in the rulebook, Chinese)
ORAMA_NAMES: dict[str, tuple[str, str, str]] = {
    "o_all_sequences": ("All Sequences", "4 Deret Urut", "平和"),
    "o_all_triplets": ("All Triplets", "4 Trio", "碰碰和"),
    "o_mixed_flush": ("Mixed Flush", "Setengah Seragam", "混一色"),
    "o_pure_sequence": ("Pure Sequence", "Urutan Lengkap", "一條龍"),
    "o_mixed_terminals": ("Mixed Terminals", "Campuran Terminal", "混么九"),
    "o_small_dragons": ("Small 3 Dragons", "Tiga Surat Kecil", "小三元"),
    "o_seven_pairs": ("Seven Pairs", "Tujuh Pasangan", "七對"),
    "o_all_flush": ("All Flush", "Seragam Lengkap", "清一色"),
    "o_big_dragons": ("Big 3 Dragons", "Tiga Surat Besar", "大三元"),
    "o_all_honors": ("All Honors", "Semua Angin/Surat", "字一色"),
    "o_all_terminals": ("All Terminals", "Semua Terminal", "清么九"),
    "o_small_winds": ("Small 4 Winds", "Empat Angin Kecil", "小四喜"),
    "o_big_winds": ("Big 4 Winds", "Empat Angin Besar", "大四喜"),
    "o_thirteen_orphans": ("13 Orphans", "13 Pusaka", "十三么"),
    "o_nine_gates": ("9 Gates", "9 Pintu", "九蓮寶燈"),
    "o_all_quads": ("All Quads", "Semua Kuartet", "十八羅漢"),
    "o_zimo": ("Self-Drawn", "Menang Sendiri · Zi-Mo", "自摸"),
    "o_closed": ("Closed Hand", "Tangan Tertutup", "門清"),
    "o_pure_wall": ("Pure Win from Wall", "Menang dari Dinding Seluruhnya", "門清自摸"),
    "o_red_dragon": ("Red Dragon Triplet", "Trio/Kuartet Surat Merah", "紅中"),
    "o_other_dragon": ("Green/White Dragon Triplet", "Trio/Kuartet Surat Lainnya", "發 · 白"),
    "o_round_wind": ("Round Wind Triplet", "Trio/Kuartet Angin Meja", "圈風"),
    "o_seat_wind": ("Seat Wind Triplet", "Trio/Kuartet Angin Duduk", "門風"),
    "o_pair_28": ("Pair of 2s or 8s", "Pasangan Angka 2 atau 8", "二八將"),
    "o_joker": ("Joker", "Setiap Joker", "金"),
    "o_no_joker": ("No Joker", "Tanpa Joker", "無金"),
    "o_joker_pair": ("Pair of Jokers", "Pasangan Joker", "金對"),
    "o_joker_trio": ("Triplet of Jokers", "Trio Joker", "金刻"),
    "o_four_jokers": ("Four Jokers", "4 Joker", "四金"),
    "o_red_flower": ("Red Flower", "Bunga Merah", "紅花"),
    "o_seat_flower": ("Seat Flower", "Bunga Nomor Sesuai Tempat Duduk", "正花"),
    "o_four_black": ("Four Black Flowers", "4 Bunga Hitam", "四黑花"),
    "o_four_red": ("Four Red Flowers", "4 Bunga Merah", "四紅花"),
    "o_eight_flowers": ("Eight Flowers", "8 Bunga Lengkap", "八仙過海"),
    "o_clean": ("No Flowers, Dragons or Winds", "Tanpa Bunga, Tanpa Surat, Tanpa Angin", "無花無字"),
    "o_concealed_kong": ("Concealed Quad (direct)", "Kuartet Tertutup", "暗槓"),
    "o_open_kong": ("Open / Promoted Quad (direct)", "Kuartet Terbuka", "明槓"),
}

# Main structures (#1-16): (with Joker, without Joker); flat values repeat.
ORAMA_PATTERNS: dict[str, tuple[int, int]] = {
    "o_all_sequences": (2, 2),
    "o_all_triplets": (3, 3),
    "o_mixed_flush": (3, 3),
    "o_pure_sequence": (3, 3),
    "o_mixed_terminals": (3, 3),
    "o_small_dragons": (3, 3),
    "o_seven_pairs": (10, 20),
    "o_all_flush": (15, 25),
    "o_big_dragons": (20, 30),
    "o_all_honors": (20, 30),
    "o_all_terminals": (20, 30),
    "o_small_winds": (25, 35),
    "o_big_winds": (30, 40),
    "o_thirteen_orphans": (30, 40),
    "o_nine_gates": (30, 40),
    "o_all_quads": (40, 50),
}
INSTANT_POINTS = 10  # #29 Four Jokers, #34 Eight Flowers
ORPHANS = (0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33)
DRAGONS = (RED_DRAGON, GREEN_DRAGON, WHITE_DRAGON)
WINDS = (27, 28, 29, 30)


def _item(key: str, points: int, count: int = 1) -> ScoreItem:
    from .scoring import ScoreItem

    return ScoreItem(key, points, count)


def orama_flower_items(flowers: list[int], seat_wind: int) -> list[ScoreItem]:
    """#30-33 (the +2 of #35 also needs a hand without honours, so it is added by the caller)."""
    seat_no = seat_wind + 1
    reds = [f for f in flowers if is_red_flower(f)]
    blacks = [f for f in flowers if is_black_flower(f)]
    items: list[ScoreItem] = []
    seat = 0
    if len(reds) == 4:
        items.append(_item("o_four_red", 7))  # replaces #30 and #31 for the red ones
    else:
        if reds:
            items.append(_item("o_red_flower", len(reds), len(reds)))
        seat += any(flower_number(f) == seat_no for f in reds)
    if len(blacks) == 4:
        items.append(_item("o_four_black", 3))  # replaces #31 for the black one
    else:
        seat += any(flower_number(f) == seat_no for f in blacks)
    if seat:
        items.append(_item("o_seat_flower", seat, seat))
    return items


def thirteen_orphans(counts: list[int], jokers: int) -> bool:
    """#14: one of every terminal and honour plus one duplicate; Jokers fill any gap."""
    if any(c and k not in ORPHANS for k, c in enumerate(counts)):
        return False
    if any(counts[k] > 2 for k in ORPHANS) or sum(1 for k in ORPHANS if counts[k] == 2) > 1:
        return False
    missing = sum(1 for k in ORPHANS if counts[k] == 0)
    return sum(counts) + jokers == 14 and missing <= jokers


def nine_gates(kinds: list[int], jokers: int) -> bool:
    """#15: 1-1-1, 2-3-4-5-6-7-8, 9-9-9 of one suit plus one more of that suit (14 tiles); Jokers fill gaps."""
    if len(kinds) + jokers != 14 or not kinds or any(k >= 27 for k in kinds):
        return False
    suits = {suit_of(k) for k in kinds}
    if len(suits) != 1:
        return False
    base = suits.pop() * 9
    c = [kinds.count(base + r) for r in range(9)]
    need = [3, 1, 1, 1, 1, 1, 1, 1, 3]
    return sum(max(0, n - x) for n, x in zip(need, c, strict=True)) <= jokers


def _is_terminal_group(g: Group) -> bool:
    """Every tile of the group is a 1 or a 9 (pure-Joker groups can be anything)."""
    if g.kind < 0:
        return True
    if g.kind >= 27:
        return False
    if g.type in ("chow", "mchow"):
        return False
    return g.kind % 9 in (0, 8)


def score_groups(groups: list[Group], ctx: WinContext, rules: HouseRules, shape: str,
                 all_kinds: list[int]) -> list[ScoreItem]:
    """Items for one way of reading the hand. shape: std | seven | orphans."""
    items: list[ScoreItem] = []
    col = 0 if ctx.jokers else 1

    def pat(key: str) -> None:
        items.append(_item(key, ORAMA_PATTERNS[key][col]))

    kinds = [g.kind for g in groups if g.kind >= 0]
    if shape == "orphans":
        kinds = list(ctx.concealed_kinds)
    suits = {suit_of(k) for k in kinds if k < 27}
    honors = any(is_honor(k) for k in kinds)
    std = shape == "std"
    sets = [g for g in groups if g.type not in ("pair", "jpair")] if std else []
    pair = next((g for g in groups if g.type in ("pair", "jpair")), None) if std else None
    pong_kinds = [g.kind for g in sets if g.type in ("pong", "mpong", "kong") and g.kind >= 0]
    dragon_pongs = [k for k in pong_kinds if is_dragon(k)]
    wind_pongs = [k for k in pong_kinds if is_wind(k)]
    excluded: set[str] = set()

    # --- main structures (#1-16)
    if shape == "orphans":
        pat("o_thirteen_orphans")
    if shape == "seven":
        pat("o_seven_pairs")
    all_terminals_ish = all(_is_terminal_group(g) for g in groups if g.kind < 27) if shape != "orphans" else True
    if suits and not honors and all_terminals_ish and shape != "orphans":
        pat("o_all_terminals")
    elif suits and honors and all_terminals_ish and shape != "orphans":
        pat("o_mixed_terminals")
    if len(suits) == 1 and not honors:
        pat("o_all_flush")
    elif len(suits) == 1 and honors:
        pat("o_mixed_flush")
    if not suits and honors and shape != "orphans":
        pat("o_all_honors")
        excluded |= {"o_all_triplets", "o_red_dragon", "o_other_dragon", "o_round_wind", "o_seat_wind"}
    if std:
        if all(g.type in ("chow", "mchow", "jpong") for g in sets):
            bad = {27 + ctx.prevalent_wind, 27 + ctx.seat_wind, *DRAGONS}
            if pair is None or pair.kind not in bad:
                pat("o_all_sequences")
        if all(g.type in ("pong", "mpong", "kong", "jpong") for g in sets):
            pat("o_all_triplets")
        starts = {g.kind for g in sets if g.type in ("chow", "mchow")}
        wild = sum(1 for g in sets if g.type == "jpong")
        for base in (0, 9, 18):
            if sum(1 for s in (base, base + 3, base + 6) if s not in starts) <= wild:
                pat("o_pure_sequence")
                break
        pair_dragon = pair is not None and is_dragon(pair.kind)
        pair_wind = pair is not None and is_wind(pair.kind)
        if len(set(dragon_pongs)) == 3:
            pat("o_big_dragons")
            excluded |= {"o_red_dragon", "o_other_dragon"}
        elif len(set(dragon_pongs)) == 2 and pair_dragon:
            pat("o_small_dragons")
        if len(set(wind_pongs)) == 4:
            pat("o_big_winds")
            excluded |= {"o_all_triplets", "o_round_wind", "o_seat_wind"}
        elif len(set(wind_pongs)) == 3 and pair_wind:
            pat("o_small_winds")
            excluded |= {"o_round_wind", "o_seat_wind"}
        if sum(1 for g in sets if g.type == "kong") == 4:
            pat("o_all_quads")
            excluded.add("o_all_triplets")
    if nine_gates(all_kinds, ctx.jokers):
        pat("o_nine_gates")

    # --- how the hand was won (#17-19)
    closed = all(m.type == "kong" and m.concealed for m in ctx.melds)
    if ctx.zimo and closed:
        items.append(_item("o_pure_wall", 3))
    elif ctx.zimo:
        items.append(_item("o_zimo", 1))
    elif closed:
        items.append(_item("o_closed", 1))

    # --- special groups (#20-24)
    if RED_DRAGON in pong_kinds:
        items.append(_item("o_red_dragon", 2))
    others = sum(1 for k in (GREEN_DRAGON, WHITE_DRAGON) if k in pong_kinds)
    if others:
        items.append(_item("o_other_dragon", others, others))
    if 27 + ctx.prevalent_wind in pong_kinds:
        items.append(_item("o_round_wind", 1))
    if 27 + ctx.seat_wind in pong_kinds:
        items.append(_item("o_seat_wind", 1))
    if std and pair is not None and pair.type == "pair" and pair.kind < 27 and pair.kind % 9 in (1, 7):
        items.append(_item("o_pair_28", 1))

    # --- Jokers (#25-28)
    jp = sum(1 for g in groups if g.type == "jpair")
    jt = sum(1 for g in groups if g.type == "jpong")
    if std and jp:
        items.append(_item("o_joker_pair", 10 * jp, jp))
    if std and jt:
        items.append(_item("o_joker_trio", 20 * jt, jt))
    loose = ctx.jokers - (2 * jp + 3 * jt if std else 0)
    if loose > 0:
        items.append(_item("o_joker", loose, loose))
    if not ctx.jokers and rules.use_jokers and shape != "seven":
        items.append(_item("o_no_joker", 2))  # #7 without Jokers is not stacked with #26

    # --- flowers (#30-33, #35)
    items += orama_flower_items(ctx.flowers, ctx.seat_wind)
    if not ctx.flowers and not honors:
        items.append(_item("o_clean", 2))
    return [i for i in items if i.key not in excluded]


def score_win_orama(ctx: WinContext, rules: HouseRules) -> ScoreResult | None:
    from .scoring import ScoreResult, _meld_groups

    counts = counts_from_kinds(ctx.concealed_kinds)
    meld_kinds = [m.kind + d for m in ctx.melds for d in ((0, 1, 2) if m.type == "chow" else
                                                         (0, 0, 0, 0) if m.type == "kong" else (0, 0, 0))]
    all_kinds = list(ctx.concealed_kinds) + meld_kinds
    candidates: list[tuple[list[Group], str]] = []
    for d in decompositions(counts, ctx.jokers, 4 - len(ctx.melds)):
        candidates.append((list(d) + _meld_groups(ctx.melds), "std"))
    if not ctx.melds:
        sp = seven_pairs(counts, ctx.jokers)
        if sp is not None:
            candidates.append((list(sp), "seven"))
        if thirteen_orphans(counts, ctx.jokers):
            candidates.append(([], "orphans"))
    best: ScoreResult | None = None
    for groups, shape in candidates:
        items = score_groups(groups, ctx, rules, shape, all_kinds)
        total = sum(i.points for i in items)
        if best is None or total > best.total:
            best = ScoreResult(items, total, groups)
    if best and rules.point_cap and best.total > rules.point_cap:
        best.total = rules.point_cap
        best.capped = True
    return best


def orama_reference(rules: HouseRules) -> list[dict]:
    def row(key: str, pts: str, section: str) -> dict:
        en, local, zh = ORAMA_NAMES[key]
        return {"key": key, "en": en, "local": local, "zh": zh, "points": pts, "section": section}

    rows = []
    for key, (a, b) in ORAMA_PATTERNS.items():
        pts = f"+{a}" if a == b else (f"+{a} / +{b}" if rules.use_jokers else f"+{b}")
        rows.append(row(key, pts, "patterns"))
    rows += [
        row("o_zimo", "+1", "win"),
        row("o_closed", "+1", "win"),
        row("o_pure_wall", "+3", "win"),
        row("o_red_dragon", "+2", "sets"),
        row("o_other_dragon", "+1", "sets"),
        row("o_round_wind", "+1", "sets"),
        row("o_seat_wind", "+1", "sets"),
        row("o_pair_28", "+1", "sets"),
        row("o_concealed_kong", "+6", "sets"),
        row("o_open_kong", "+3", "sets"),
    ]
    if rules.use_jokers:
        rows += [
            row("o_joker", "+1 each", "jokers"),
            row("o_no_joker", "+2", "jokers"),
            row("o_joker_pair", "+10", "jokers"),
            row("o_joker_trio", "+20", "jokers"),
            row("o_four_jokers", f"{INSTANT_POINTS} (instant)", "jokers"),
        ]
    rows += [
        row("o_red_flower", "+1 each", "flowers"),
        row("o_seat_flower", "+1", "flowers"),
        row("o_four_black", "+3", "flowers"),
        row("o_four_red", "+7", "flowers"),
        row("o_eight_flowers", f"{INSTANT_POINTS} (instant)", "flowers"),
        row("o_clean", "+2", "flowers"),
    ]
    return rows
