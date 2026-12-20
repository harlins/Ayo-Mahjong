"""Hong Kong mahjong (香港麻雀) faan table, ruleset ``hk``.

Source: the Hong Kong scoring rules as documented on Wikipedia ("Hong Kong mahjong scoring rules"), the usual
"3 faan minimum" (三番起糊) home game, and the HK Mahjong Association's 10-faan limit.

- No Jokers. The 8 flowers/seasons are used: own flower +1, own season +1, all four of one set (一台花) +2
  (it replaces the own-tile faan of that set), no flowers at all +1. Flower faan count toward the minimum.
- Limit hands (例牌) score the limit plus how the hand was won (self-drawn, win by kong, robbing the kong,
  last catch; concealed only where the hand is not concealed by definition), never wind, dragon or flower faan;
  when several apply, the highest one counts. The table limit (``rules.point_cap``) caps everything.
- Variants, house rules off by default: Seven Pairs 4 faan (``hk_seven_pairs``) and eight flowers as an instant
  limit (``hk_flower_win``). Win by Double Kong (槓上槓, a kong replacement after a kong replacement) 8 faan.
- Interpretations where sources differ: Small Dragons 5 / Great Dragons 8 already include their dragon pongs,
  Small Winds 6 already includes its wind pongs; Win by Kong +2 (also on a flower replacement) replaces
  Self-Drawn; "Concealed" (門前清) is awarded for any win without exposed melds (a concealed kong is fine).
- Settlement (see ``hk_base_points``): faan -> points by the half-spicy (半辣) or full-spicy (全辣) table.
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

# key -> (English, local Indonesian, Chinese)
HK_NAMES: dict[str, tuple[str, str, str]] = {
    "h_common": ("Common Hand", "Semua Deret", "平糊"),
    "h_all_pungs": ("All in Triplets", "Semua Trio", "對對糊"),
    "h_mixed_suit": ("Mixed One Suit", "Setengah Seragam", "混一色"),
    "h_full_suit": ("All One Suit", "Seragam Lengkap", "清一色"),
    "h_mixed_orphans": ("Mixed Orphans", "Campuran Terminal", "花么九"),
    "h_small_dragons": ("Small Dragons", "Tiga Naga Kecil", "小三元"),
    "h_great_dragons": ("Great Dragons", "Tiga Naga Besar", "大三元"),
    "h_small_winds": ("Small Winds", "Empat Angin Kecil", "小四喜"),
    "h_seven_pairs": ("Seven Pairs", "Tujuh Pasangan", "七對子"),
    "h_seat_wind": ("Seat Wind", "Angin Kursi", "門風"),
    "h_prevalent_wind": ("Prevailing Wind", "Angin Meja", "圈風"),
    "h_dragon": ("Dragon Pong", "Trio Naga", "三元牌"),
    "h_no_flowers": ("No Flowers", "Tanpa Bunga", "無花"),
    "h_seat_flower": ("Own Flower / Season", "Bunga Sesuai Kursi", "正花"),
    "h_flower_set": ("All Four Flowers / Seasons", "Satu Set Bunga", "一台花"),
    "h_zimo": ("Self-Drawn", "Tarikan Sendiri", "自摸"),
    "h_concealed": ("Concealed Hand", "Tangan Tertutup", "門前清"),
    "h_robbing_kong": ("Robbing the Kong", "Merebut Kong", "搶槓"),
    "h_last_catch": ("Win by Last Catch", "Ubin Terakhir", "海底撈月"),
    "h_kong_win": ("Win by Kong", "Menang dari Ubin Pengganti Kong", "槓上開花"),
    "h_flower_win": ("Win on Flower Replacement", "Menang dari Ubin Pengganti Bunga", "花上自摸"),
    "h_double_kong": ("Win by Double Kong", "Menang dari Kong Beruntun", "槓上槓"),
    # limit hands
    "h_all_honors": ("All Honor Tiles", "Semua Huruf", "字一色"),
    "h_four_concealed": ("All Concealed Triplets", "Empat Trio Tertutup", "坎坎糊"),
    "h_all_terminals": ("All Terminals", "Semua Terminal", "清么九"),
    "h_nine_gates": ("Nine Gates", "Sembilan Pintu", "九子連環"),
    "h_great_winds": ("Great Winds", "Empat Angin Besar", "大四喜"),
    "h_all_kongs": ("All Kongs", "Empat Kong", "十八羅漢"),
    "h_thirteen_orphans": ("Thirteen Orphans", "13 Pusaka", "十三么"),
    "h_heavenly": ("Heavenly Hand", "Tangan Surga", "天糊"),
    "h_earthly": ("Earthly Hand", "Tangan Bumi", "地糊"),
    "h_eight_flowers": ("Eight Flowers", "8 Bunga Lengkap", "八仙過海"),
}

FULL_LIMIT = 13
# limit hands: key -> faan (before the table limit)
HK_LIMITS: dict[str, int] = {
    "h_thirteen_orphans": 13,
    "h_great_winds": 13,
    "h_all_kongs": 13,
    "h_heavenly": 13,
    "h_earthly": 13,
    "h_eight_flowers": 13,
    "h_all_honors": 10,
    "h_four_concealed": 10,
    "h_all_terminals": 10,
    "h_nine_gates": 10,
}
ORPHANS = (0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33)
DRAGONS = (RED_DRAGON, GREEN_DRAGON, WHITE_DRAGON)

# faan -> base points (Wikipedia: full spicy = 2^faan; half spicy doubles every two faan from 4 on)
_HALF = [1, 2, 4, 8, 16, 24, 32, 48, 64, 96, 128, 192, 256, 384]


def hk_base_points(faan: int, spicy: str = "half") -> int:
    f = max(0, min(FULL_LIMIT, faan))
    return 2**f if spicy == "full" else _HALF[f]


def _item(key: str, points: int, count: int = 1) -> ScoreItem:
    from .scoring import ScoreItem

    return ScoreItem(key, points, count)


def hk_flower_items(flowers: list[int], seat_wind: int) -> list[ScoreItem]:
    if not flowers:
        return [_item("h_no_flowers", 1)]
    seat_no = seat_wind + 1
    items: list[ScoreItem] = []
    own = 0
    for group in ([f for f in flowers if is_red_flower(f)], [f for f in flowers if is_black_flower(f)]):
        if len(group) == 4:
            items.append(_item("h_flower_set", 2))
        elif any(flower_number(f) == seat_no for f in group):
            own += 1
    if own:
        items.append(_item("h_seat_flower", own, own))
    sets = sum(1 for i in items if i.key == "h_flower_set")
    if sets > 1:
        items = [i for i in items if i.key != "h_flower_set"] + [_item("h_flower_set", 2 * sets, sets)]
    return items


def _thirteen_orphans(counts: list[int]) -> bool:
    return all(counts[k] >= 1 for k in ORPHANS) and sum(counts[k] for k in ORPHANS) == 14 == sum(counts)


def _nine_gates(counts: list[int]) -> bool:
    suits = {suit_of(k) for k, c in enumerate(counts) if c}
    if len(suits) != 1 or any(c and k >= 27 for k, c in enumerate(counts)) or sum(counts) != 14:
        return False
    base = suits.pop() * 9
    need = [3, 1, 1, 1, 1, 1, 1, 1, 3]
    return all(counts[base + r] >= n for r, n in enumerate(need))


def _expand(groups: list[Group]) -> list[int]:
    out: list[int] = []
    for g in groups:
        if g.type in ("chow", "mchow"):
            out += [g.kind, g.kind + 1, g.kind + 2]
        elif g.type in ("pong", "mpong"):
            out += [g.kind] * 3
        elif g.type == "kong":
            out += [g.kind] * 4
        else:
            out += [g.kind] * 2
    return out


def _limits(groups: list[Group], shape: str, kinds: list[int], ctx: WinContext, counts: list[int]) -> list[str]:
    out: list[str] = []
    if shape == "orphans":
        out.append("h_thirteen_orphans")
    if ctx.heavenly:
        out.append("h_heavenly")
    if ctx.earthly:
        out.append("h_earthly")
    if kinds and all(is_honor(k) for k in kinds):
        out.append("h_all_honors")
    if kinds and all(k < 27 and k % 9 in (0, 8) for k in kinds):
        out.append("h_all_terminals")
    if not ctx.melds and _nine_gates(counts):
        out.append("h_nine_gates")
    if shape == "std":
        sets = [g for g in groups if g.type != "pair"]
        winds = {g.kind for g in sets if g.type in ("pong", "mpong", "kong") and is_wind(g.kind)}
        if len(winds) == 4:
            out.append("h_great_winds")
        if sum(1 for g in sets if g.type == "kong") == 4:
            out.append("h_all_kongs")
        concealed = [g for g in sets if (g.type == "pong") or (g.type == "kong" and g.concealed)]
        if len(concealed) == 4:
            # a pong completed by the winning discard is not concealed; winning on the pair is fine
            w = ctx.win_kind
            pong_on_discard = not ctx.zimo and w is not None and not any(
                g.type == "pair" and g.kind == w for g in groups)
            if not pong_on_discard:
                out.append("h_four_concealed")
    return out


def score_groups_hk(groups: list[Group], ctx: WinContext, rules: HouseRules, shape: str,
                    counts: list[int]) -> list[ScoreItem]:
    kinds = _expand(groups) if shape == "std" else [k for k, c in enumerate(counts) for _ in range(c)]
    if shape == "orphans":
        kinds = [k for k, c in enumerate(counts) for _ in range(c)]
    limits = _limits(groups, shape, kinds, ctx, counts)
    if limits:
        best = max(limits, key=lambda k: HK_LIMITS[k])
        # concealed by definition: no Concealed Hand faan on top
        by_definition = best in ("h_thirteen_orphans", "h_nine_gates", "h_four_concealed")
        return [_item(best, HK_LIMITS[best])] + _win_items(ctx, shape == "std" and not by_definition)

    items: list[ScoreItem] = []
    suits = {suit_of(k) for k in kinds if k < 27}
    honors = any(is_honor(k) for k in kinds)
    if len(suits) == 1 and not honors:
        items.append(_item("h_full_suit", 7))
    elif len(suits) == 1:
        items.append(_item("h_mixed_suit", 3))
    if honors and suits and all(k >= 27 or k % 9 in (0, 8) for k in kinds):
        items.append(_item("h_mixed_orphans", 1))
    if shape == "seven":
        items.append(_item("h_seven_pairs", 4))
    excluded: set[str] = set()
    if shape == "std":
        sets = [g for g in groups if g.type != "pair"]
        pair = next(g for g in groups if g.type == "pair")
        pong_kinds = [g.kind for g in sets if g.type in ("pong", "mpong", "kong")]
        if all(g.type in ("chow", "mchow") for g in sets):
            items.append(_item("h_common", 1))
        if len(pong_kinds) == 4:
            items.append(_item("h_all_pungs", 3))
        dragons = [k for k in pong_kinds if is_dragon(k)]
        winds = [k for k in pong_kinds if is_wind(k)]
        if len(dragons) == 3:
            items.append(_item("h_great_dragons", 8))
            excluded.add("h_dragon")
        elif len(dragons) == 2 and is_dragon(pair.kind):
            items.append(_item("h_small_dragons", 5))
            excluded.add("h_dragon")
        if len(winds) == 3 and is_wind(pair.kind):
            items.append(_item("h_small_winds", 6))
            excluded |= {"h_seat_wind", "h_prevalent_wind"}
        if 27 + ctx.seat_wind in pong_kinds:
            items.append(_item("h_seat_wind", 1))
        if 27 + ctx.prevalent_wind in pong_kinds:
            items.append(_item("h_prevalent_wind", 1))
        if dragons:
            items.append(_item("h_dragon", len(dragons), len(dragons)))

    items += _win_items(ctx, shape == "std")
    items += hk_flower_items(ctx.flowers, ctx.seat_wind)
    return [i for i in items if i.key not in excluded]


def _win_items(ctx: WinContext, concealed_counts: bool) -> list[ScoreItem]:
    """How the hand was won (Wikipedia's winning-condition faan)."""
    items: list[ScoreItem] = []
    if ctx.replacement and ctx.replacement_kong and ctx.kong_chain >= 2:
        items.append(_item("h_double_kong", 8))  # includes Self-Drawn
    elif ctx.replacement and ctx.replacement_kong:
        items.append(_item("h_kong_win", 2))  # includes Self-Drawn
    elif ctx.replacement:
        items.append(_item("h_flower_win", 2))  # a flower's replacement: same faan, its own name
    elif ctx.zimo:
        items.append(_item("h_zimo", 1))
    if concealed_counts and all(m.type == "kong" and m.concealed for m in ctx.melds):
        items.append(_item("h_concealed", 1))
    if ctx.robbing_kong:
        items.append(_item("h_robbing_kong", 1))
    if ctx.last_tile or ctx.last_discard:
        items.append(_item("h_last_catch", 1))
    return items


def score_win_hk(ctx: WinContext, rules: HouseRules) -> ScoreResult | None:
    from .scoring import ScoreResult, _meld_groups

    counts = counts_from_kinds(ctx.concealed_kinds)
    candidates: list[tuple[list[Group], str]] = []
    for d in decompositions(counts, 0, 4 - len(ctx.melds)):
        candidates.append((list(d) + _meld_groups(ctx.melds), "std"))
    if not ctx.melds:
        sp = seven_pairs(counts, 0) if rules.hk_seven_pairs else None
        if sp is not None:
            candidates.append((list(sp), "seven"))
        if _thirteen_orphans(counts):
            candidates.append(([], "orphans"))
    best: ScoreResult | None = None
    for groups, shape in candidates:
        items = score_groups_hk(groups, ctx, rules, shape, counts)
        total = sum(i.points for i in items)
        if best is None or total > best.total:
            best = ScoreResult(items, total, groups)
    if best:
        _cap(best, rules)
        # 花不計起糊: flower faan (No Flowers, Own Flower, a full set) are paid but do not count toward the
        # minimum faan needed to win
        base = sum(i.points for i in best.items if i.key not in FLOWER_KEYS)
        best.min_total = min(base, rules.point_cap or FULL_LIMIT)
    return best


FLOWER_KEYS = ("h_no_flowers", "h_seat_flower", "h_flower_set")


def _cap(res: ScoreResult, rules: HouseRules) -> None:
    cap = rules.point_cap or FULL_LIMIT
    if res.total > cap:
        res.total = cap
        res.capped = True


def hk_instant(rules: HouseRules) -> ScoreResult:
    """8 flowers/seasons: an instant limit win."""
    from .scoring import ScoreResult

    res = ScoreResult([_item("h_eight_flowers", HK_LIMITS["h_eight_flowers"])], HK_LIMITS["h_eight_flowers"], [],
                      instant="eight_flowers")
    _cap(res, rules)
    return res


def hk_reference(rules: HouseRules) -> list[dict]:
    def row(key: str, pts: str, section: str) -> dict:
        en, local, zh = HK_NAMES[key]
        return {"key": key, "en": en, "local": local, "zh": zh, "points": pts, "section": section}

    cap = rules.point_cap or FULL_LIMIT
    rows = [
        row("h_common", "+1", "patterns"),
        row("h_all_pungs", "+3", "patterns"),
        row("h_mixed_suit", "+3", "patterns"),
        row("h_full_suit", "+7", "patterns"),
        row("h_mixed_orphans", "+1", "patterns"),
        *([row("h_seven_pairs", "+4", "patterns")] if rules.hk_seven_pairs else []),
        row("h_small_dragons", "+5", "patterns"),
        row("h_great_dragons", "+8", "patterns"),
        row("h_small_winds", "+6", "patterns"),
        row("h_seat_wind", "+1", "sets"),
        row("h_prevalent_wind", "+1", "sets"),
        row("h_dragon", "+1 each", "sets"),
        row("h_zimo", "+1", "win"),
        row("h_concealed", "+1", "win"),
        row("h_kong_win", "+2", "win"),
        row("h_flower_win", "+2", "win"),
        row("h_double_kong", "+8", "win"),
        row("h_robbing_kong", "+1", "win"),
        row("h_last_catch", "+1", "win"),
        row("h_no_flowers", "+1", "flowers"),
        row("h_seat_flower", "+1 each", "flowers"),
        row("h_flower_set", "+2", "flowers"),
    ]
    for key, f in sorted(HK_LIMITS.items(), key=lambda kv: -kv[1]):
        if key == "h_eight_flowers" and not rules.hk_flower_win:
            continue
        rows.append(row(key, str(min(f, cap)), "limit"))
    return rows
