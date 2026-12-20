"""Chinese Official mahjong (MCR, 国标麻将), ruleset ``mcr``: the 81 scoring elements ("fan").

Source: Mahjong Competition Rules (official English translation, 2006, §3.8-3.9): 81 fan in twelve grades
(88 ... 1), an 8-point minimum without flowers, flowers 1 point each, one winner, no dealer bonus.

How a hand is read:
- Every way of splitting it (standard 4 sets + pair, seven pairs, thirteen orphans, knitted straight +
  set + pair, honors & knitted tiles) and every place the winning tile can sit is scored; the best counts.
- Non-repeat: a fan implied by a higher one is not added (``EXCLUDES``).
- Sets combining with other sets (Pure Double Chow, Short Straight, Double Pung, Mixed Triple Chow, ...)
  follow the account-once principle: the chosen combinations, seen as links between sets, may not form a
  cycle, so every set joins an already-scored group at most once.
- Wait fans (Edge / Closed / Single Wait) need the hand to wait on exactly one tile kind.
- Last Tile (和绝张): the other three copies of the winning tile are visible on the table.
"""

from __future__ import annotations

from itertools import combinations, permutations
from typing import TYPE_CHECKING

from .hand import Group, counts_from_kinds, decompositions, needed, seven_pairs
from .tiles import GREEN_DRAGON, NUM_PLAY_KINDS, is_dragon, is_wind, suit_of

if TYPE_CHECKING:
    from .rules import HouseRules
    from .scoring import ScoreItem, ScoreResult, WinContext

# key -> (points, English, local Indonesian, Chinese)
MCR_FANS: dict[str, tuple[int, str, str, str]] = {
    # 88
    "m_big_four_winds": (88, "Big Four Winds", "Empat Angin Besar", "大四喜"),
    "m_big_three_dragons": (88, "Big Three Dragons", "Tiga Naga Besar", "大三元"),
    "m_all_green": (88, "All Green", "Semua Hijau", "绿一色"),
    "m_nine_gates": (88, "Nine Gates", "Sembilan Pintu", "九莲宝灯"),
    "m_four_kongs": (88, "Four Kongs", "Empat Kong", "四杠"),
    "m_seven_shifted_pairs": (88, "Seven Shifted Pairs", "Tujuh Pasangan Berurut", "连七对"),
    "m_thirteen_orphans": (88, "Thirteen Orphans", "13 Pusaka", "十三幺"),
    # 64
    "m_all_terminals": (64, "All Terminals", "Semua Terminal", "清幺九"),
    "m_little_four_winds": (64, "Little Four Winds", "Empat Angin Kecil", "小四喜"),
    "m_little_three_dragons": (64, "Little Three Dragons", "Tiga Naga Kecil", "小三元"),
    "m_all_honors": (64, "All Honors", "Semua Huruf", "字一色"),
    "m_four_concealed_pungs": (64, "Four Concealed Pungs", "Empat Trio Tertutup", "四暗刻"),
    "m_pure_terminal_chows": (64, "Pure Terminal Chows", "123+789 Ganda Satu Warna, Pasangan 5", "一色双龙会"),
    # 48
    "m_quadruple_chow": (48, "Quadruple Chow", "Empat Deret Kembar", "一色四同顺"),
    "m_four_pure_shifted_pungs": (48, "Four Pure Shifted Pungs", "Empat Trio Bertingkat", "一色四节高"),
    # 32
    "m_four_pure_shifted_chows": (32, "Four Pure Shifted Chows", "Empat Deret Bertingkat", "一色四步高"),
    "m_three_kongs": (32, "Three Kongs", "Tiga Kong", "三杠"),
    "m_all_terminals_and_honors": (32, "All Terminals and Honors", "Terminal dan Huruf", "混幺九"),
    # 24
    "m_seven_pairs": (24, "Seven Pairs", "Tujuh Pasangan", "七对"),
    "m_greater_honors_knitted": (24, "Greater Honors and Knitted Tiles", "7 Huruf + Ubin Silang Lepas", "七星不靠"),
    "m_all_even_pungs": (24, "All Even Pungs", "Semua Trio Genap", "全双刻"),
    "m_full_flush": (24, "Full Flush", "Seragam Lengkap", "清一色"),
    "m_pure_triple_chow": (24, "Pure Triple Chow", "Tiga Deret Kembar", "一色三同顺"),
    "m_pure_shifted_pungs": (24, "Pure Shifted Pungs", "Tiga Trio Bertingkat", "一色三节高"),
    "m_upper_tiles": (24, "Upper Tiles", "Semua 7-8-9", "全大"),
    "m_middle_tiles": (24, "Middle Tiles", "Semua 4-5-6", "全中"),
    "m_lower_tiles": (24, "Lower Tiles", "Semua 1-2-3", "全小"),
    # 16
    "m_pure_straight": (16, "Pure Straight", "Deret 1-9 Satu Warna", "清龙"),
    "m_three_suited_terminal_chows": (16, "Three-Suited Terminal Chows", "123+789 Dua Warna, Pasangan 5", "三色双龙会"),
    "m_pure_shifted_chows": (16, "Pure Shifted Chows", "Tiga Deret Bertingkat", "一色三步高"),
    "m_all_fives": (16, "All Fives", "Semua Lima", "全带五"),
    "m_triple_pung": (16, "Triple Pung", "Tiga Trio Sama", "三同刻"),
    "m_three_concealed_pungs": (16, "Three Concealed Pungs", "Tiga Trio Tertutup", "三暗刻"),
    # 12
    "m_lesser_honors_knitted": (12, "Lesser Honors and Knitted Tiles", "Huruf dan Ubin Tak Terhubung", "全不靠"),
    "m_knitted_straight": (12, "Knitted Straight", "Deret 1-9 Silang (147·258·369)", "组合龙"),
    "m_upper_four": (12, "Upper Four", "Semua 6-9", "大于五"),
    "m_lower_four": (12, "Lower Four", "Semua 1-4", "小于五"),
    "m_big_three_winds": (12, "Big Three Winds", "Tiga Trio Angin", "三风刻"),
    # 8
    "m_mixed_straight": (8, "Mixed Straight", "Deret 1-9 Tiga Warna", "花龙"),
    "m_reversible_tiles": (8, "Reversible Tiles", "Ubin Simetris", "推不倒"),
    "m_mixed_triple_chow": (8, "Mixed Triple Chow", "Tiga Deret Tiga Warna", "三色三同顺"),
    "m_mixed_shifted_pungs": (8, "Mixed Shifted Pungs", "Trio Bertingkat Tiga Warna", "三色三节高"),
    "m_chicken_hand": (8, "Chicken Hand", "Tangan Ayam", "无番和"),
    "m_last_tile_draw": (8, "Last Tile Draw", "Tarikan Terakhir", "妙手回春"),
    "m_last_tile_claim": (8, "Last Tile Claim", "Buangan Terakhir", "海底捞月"),
    "m_out_with_replacement": (8, "Out with Replacement Tile", "Menang dari Ubin Pengganti Kong", "杠上开花"),
    "m_robbing_the_kong": (8, "Robbing the Kong", "Merebut Kong", "抢杠和"),
    "m_two_concealed_kongs": (8, "Two Concealed Kongs", "Dua Kong Tertutup", "双暗杠"),
    # 6
    "m_all_pungs": (6, "All Pungs", "Semua Trio", "碰碰和"),
    "m_half_flush": (6, "Half Flush", "Setengah Seragam", "混一色"),
    "m_mixed_shifted_chows": (6, "Mixed Shifted Chows", "Deret Bertingkat Tiga Warna", "三色三步高"),
    "m_all_types": (6, "All Types", "Lima Jenis", "五门齐"),
    "m_melded_hand": (6, "Melded Hand", "Semua dari Lawan", "全求人"),
    "m_two_dragon_pungs": (6, "Two Dragon Pungs", "Dua Trio Naga", "双箭刻"),
    "m_melded_concealed_kong": (6, "Melded and Concealed Kong", "Kong Terbuka + Tertutup", "明暗杠"),
    # 4
    "m_outside_hand": (4, "Outside Hand", "Tiap Set Ada Terminal/Huruf", "全带幺"),
    "m_fully_concealed": (4, "Fully Concealed Hand", "Tertutup dan Tarikan Sendiri", "不求人"),
    "m_two_melded_kongs": (4, "Two Melded Kongs", "Dua Kong Terbuka", "双明杠"),
    "m_last_tile": (4, "Last Tile", "Ubin Terakhir dari Jenisnya", "和绝张"),
    # 2
    "m_dragon_pung": (2, "Dragon Pung", "Trio Naga", "箭刻"),
    "m_prevalent_wind": (2, "Prevalent Wind", "Angin Meja", "圈风刻"),
    "m_seat_wind": (2, "Seat Wind", "Angin Kursi", "门风刻"),
    "m_concealed_hand": (2, "Concealed Hand", "Tangan Tertutup", "门前清"),
    "m_all_chows": (2, "All Chows", "Semua Deret", "平和"),
    "m_tile_hog": (2, "Tile Hog", "Empat Ubin Sama", "四归一"),
    "m_double_pung": (2, "Double Pung", "Dua Trio Sama", "双同刻"),
    "m_two_concealed_pungs": (2, "Two Concealed Pungs", "Dua Trio Tertutup", "双暗刻"),
    "m_concealed_kong": (2, "Concealed Kong", "Kong Tertutup", "暗杠"),
    "m_all_simples": (2, "All Simples", "Semua Angka Tengah", "断幺"),
    # 1
    "m_pure_double_chow": (1, "Pure Double Chow", "Deret Kembar", "一般高"),
    "m_mixed_double_chow": (1, "Mixed Double Chow", "Deret Kembar Dua Warna", "喜相逢"),
    "m_short_straight": (1, "Short Straight", "Deret Sambung 6 Ubin", "连六"),
    "m_two_terminal_chows": (1, "Two Terminal Chows", "Deret Ujung 123+789", "老少副"),
    "m_pung_terminals_honors": (1, "Pung of Terminals or Honors", "Trio Terminal/Angin", "幺九刻"),
    "m_melded_kong": (1, "Melded Kong", "Kong Terbuka", "明杠"),
    "m_one_voided_suit": (1, "One Voided Suit", "Kurang Satu Jenis", "缺一门"),
    "m_no_honors": (1, "No Honors", "Tanpa Huruf", "无字"),
    "m_edge_wait": (1, "Edge Wait", "Menunggu di Ujung", "边张"),
    "m_closed_wait": (1, "Closed Wait", "Menunggu di Tengah", "坎张"),
    "m_single_wait": (1, "Single Wait", "Menunggu Pasangan", "单钓将"),
    "m_self_drawn": (1, "Self-Drawn", "Tarikan Sendiri", "自摸"),
    "m_flower": (1, "Flower Tiles", "Bunga", "花牌"),
}
MCR_NAMES: dict[str, tuple[str, str, str]] = {k: (en, local, zh) for k, (_, en, local, zh) in MCR_FANS.items()}
MIN_POINTS = 8

# Non-repeat principle: a fan here means the listed ones are implied and not scored.
EXCLUDES: dict[str, set[str]] = {
    "m_big_four_winds": {"m_big_three_winds", "m_all_pungs", "m_seat_wind", "m_prevalent_wind",
                         "m_little_four_winds"},
    "m_big_three_dragons": {"m_two_dragon_pungs", "m_dragon_pung", "m_little_three_dragons"},
    "m_all_green": {"m_half_flush", "m_one_voided_suit"},
    "m_nine_gates": {"m_full_flush", "m_concealed_hand", "m_no_honors", "m_one_voided_suit",
                     "m_pung_terminals_honors", "m_two_concealed_pungs"},
    "m_four_kongs": {"m_three_kongs", "m_two_melded_kongs", "m_two_concealed_kongs", "m_melded_kong",
                     "m_concealed_kong", "m_melded_concealed_kong", "m_all_pungs", "m_single_wait"},
    "m_seven_shifted_pairs": {"m_seven_pairs", "m_full_flush", "m_concealed_hand", "m_single_wait",
                              "m_no_honors", "m_one_voided_suit"},
    "m_thirteen_orphans": {"m_all_types", "m_concealed_hand", "m_single_wait"},
    "m_all_terminals": {"m_all_pungs", "m_outside_hand", "m_no_honors", "m_all_terminals_and_honors"},
    "m_little_four_winds": {"m_big_three_winds"},
    "m_little_three_dragons": {"m_two_dragon_pungs", "m_dragon_pung"},
    "m_all_honors": {"m_all_pungs", "m_outside_hand", "m_all_terminals_and_honors"},
    "m_four_concealed_pungs": {"m_all_pungs", "m_three_concealed_pungs", "m_two_concealed_pungs",
                               "m_concealed_hand"},
    "m_pure_terminal_chows": {"m_seven_pairs", "m_full_flush", "m_all_chows", "m_pure_double_chow",
                              "m_two_terminal_chows", "m_no_honors", "m_one_voided_suit"},
    "m_three_kongs": {"m_two_melded_kongs", "m_two_concealed_kongs", "m_melded_kong", "m_concealed_kong",
                      "m_melded_concealed_kong"},
    "m_all_terminals_and_honors": {"m_all_pungs", "m_outside_hand"},
    "m_seven_pairs": {"m_concealed_hand", "m_single_wait"},
    "m_greater_honors_knitted": {"m_lesser_honors_knitted", "m_all_types", "m_concealed_hand",
                                 "m_single_wait"},
    "m_all_even_pungs": {"m_all_pungs", "m_all_simples", "m_no_honors"},
    "m_full_flush": {"m_no_honors", "m_one_voided_suit"},
    "m_upper_tiles": {"m_upper_four", "m_no_honors"},
    "m_middle_tiles": {"m_all_simples", "m_no_honors"},
    "m_lower_tiles": {"m_lower_four", "m_no_honors"},
    "m_three_suited_terminal_chows": {"m_all_chows", "m_no_honors", "m_two_terminal_chows",
                                      "m_mixed_double_chow", "m_pure_double_chow"},
    "m_all_fives": {"m_all_simples"},
    "m_three_concealed_pungs": {"m_two_concealed_pungs"},
    "m_lesser_honors_knitted": {"m_concealed_hand", "m_all_types", "m_single_wait"},
    "m_upper_four": {"m_no_honors"},
    "m_lower_four": {"m_no_honors"},
    "m_reversible_tiles": {"m_one_voided_suit"},
    "m_last_tile_draw": {"m_self_drawn"},
    "m_out_with_replacement": {"m_self_drawn"},
    "m_robbing_the_kong": {"m_last_tile"},
    "m_two_concealed_kongs": {"m_concealed_kong", "m_two_concealed_pungs"},
    "m_half_flush": {"m_one_voided_suit"},
    "m_melded_hand": {"m_single_wait"},
    "m_two_dragon_pungs": {"m_dragon_pung"},
    "m_melded_concealed_kong": {"m_melded_kong", "m_concealed_kong"},
    "m_fully_concealed": {"m_self_drawn", "m_concealed_hand"},
    "m_two_melded_kongs": {"m_melded_kong"},
    "m_all_chows": {"m_no_honors"},
    "m_all_simples": {"m_no_honors"},
}

ORPHANS = (0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33)
GREEN = {19, 20, 21, 23, 25, GREEN_DRAGON}  # 2 3 4 6 8 bamboo + green dragon
# 1 2 3 4 5 8 9 dots, 2 4 5 6 8 9 bamboo, white dragon
REVERSIBLE = {9, 10, 11, 12, 13, 16, 17, 19, 21, 22, 23, 25, 26, 33}
KNITTED = (0, 1, 2)  # 147 / 258 / 369 offsets


def _item(key: str, count: int = 1) -> ScoreItem:
    from .scoring import ScoreItem

    return ScoreItem(key, MCR_FANS[key][0] * count, count)


# ------------------------------------------------------------------ shapes


def _thirteen_orphans(counts: list[int]) -> bool:
    return all(counts[k] >= 1 for k in ORPHANS) and sum(counts[k] for k in ORPHANS) == 14 == sum(counts)


def _knitted_sets() -> list[list[int]]:
    """The six knitted straights: suit s takes ranks o, o+3, o+6 with a different offset o per suit."""
    out = []
    for offs in permutations(KNITTED):
        out.append([s * 9 + o + 3 * i for s, o in enumerate(offs) for i in range(3)])
    return out


KNITTED_STRAIGHTS = _knitted_sets()


def _honors_knitted(counts: list[int]) -> list[int] | None:
    """Honors & knitted tiles: 14 different single tiles, all honors or from one knitted straight."""
    if sum(counts) != 14 or any(c > 1 for c in counts):
        return None
    tiles = [k for k, c in enumerate(counts) if c]
    for ks in KNITTED_STRAIGHTS:
        allowed = set(ks)
        if all(k >= 27 or k in allowed for k in tiles):
            return ks
    return None


def _complete(counts: list[int], n_melds: int) -> bool:
    """Is this (14 - 3 * melds tiles) hand complete in any MCR shape?"""
    sets = 4 - n_melds
    if needed(counts, 0, sets, sets == 4) == 0:
        return True
    if n_melds == 0 and (_thirteen_orphans(counts) or _honors_knitted(counts)):
        return True
    return bool(_knitted_readings(counts, n_melds))


def _knitted_readings(counts: list[int], n_melds: int) -> list[tuple[Group, ...]]:
    """Knitted straight (9 concealed tiles) + the rest as 1 set + pair (with the melds)."""
    if n_melds > 1:
        return []
    out = []
    for ks in KNITTED_STRAIGHTS:
        if all(counts[k] >= 1 for k in ks):
            rest = list(counts)
            for k in ks:
                rest[k] -= 1
            out += decompositions(rest, 0, 1 - n_melds)
    return out


def waits(hand13: list[int], n_melds: int) -> list[int]:
    """Tile kinds that complete this 13-tile (minus melds) hand."""
    out = []
    for k in range(NUM_PLAY_KINDS):
        if hand13[k] >= 4:
            continue
        hand13[k] += 1
        if _complete(hand13, n_melds):
            out.append(k)
        hand13[k] -= 1
    return out


# ------------------------------------------------------------------ set combinations (account once)


def _combo_candidates(sets: list[tuple[str, int]]) -> list[tuple[str, tuple[int, ...]]]:
    """Fans made by combining sets. sets: (type chow|pung, kind) of the four non-pair sets."""
    chows = [i for i, (t, _) in enumerate(sets) if t == "chow"]
    pungs = [i for i, (t, k) in enumerate(sets) if t == "pung" and k < 27]
    out: list[tuple[str, tuple[int, ...]]] = []
    kind = {i: k for i, (_, k) in enumerate(sets)}

    def suit(i: int) -> int:
        return kind[i] // 9

    def rank(i: int) -> int:
        return kind[i] % 9

    for c in combinations(chows, 4):
        if len({suit(i) for i in c}) == 1:
            rs = sorted(rank(i) for i in c)
            if len(set(rs)) == 1:
                out.append(("m_quadruple_chow", c))
            elif rs[1] - rs[0] == rs[2] - rs[1] == rs[3] - rs[2] in (1, 2):
                out.append(("m_four_pure_shifted_chows", c))
    for c in combinations(chows, 3):
        su = {suit(i) for i in c}
        rs = sorted(rank(i) for i in c)
        if len(su) == 1:
            if len(set(rs)) == 1:
                out.append(("m_pure_triple_chow", c))
            elif rs == [0, 3, 6]:
                out.append(("m_pure_straight", c))
            elif rs[1] - rs[0] == rs[2] - rs[1] in (1, 2):
                out.append(("m_pure_shifted_chows", c))
        elif len(su) == 3:
            by = sorted(c, key=rank)
            r = [rank(i) for i in by]
            if r == [0, 3, 6]:
                out.append(("m_mixed_straight", c))
            elif len(set(r)) == 1:
                out.append(("m_mixed_triple_chow", c))
            elif r[1] - r[0] == r[2] - r[1] == 1:
                out.append(("m_mixed_shifted_chows", c))
    for a, b in combinations(chows, 2):
        if suit(a) == suit(b):
            d = abs(rank(a) - rank(b))
            if d == 0:
                out.append(("m_pure_double_chow", (a, b)))
            elif d == 3:
                out.append(("m_short_straight", (a, b)))
            elif d == 6:
                out.append(("m_two_terminal_chows", (a, b)))
        elif rank(a) == rank(b):
            out.append(("m_mixed_double_chow", (a, b)))
    for c in combinations(pungs, 4):
        rs = sorted(rank(i) for i in c)
        if len({suit(i) for i in c}) == 1 and rs == list(range(rs[0], rs[0] + 4)):
            out.append(("m_four_pure_shifted_pungs", c))
    for c in combinations(pungs, 3):
        su = {suit(i) for i in c}
        rs = sorted(rank(i) for i in c)
        if len(su) == 1 and rs == list(range(rs[0], rs[0] + 3)):
            out.append(("m_pure_shifted_pungs", c))
        elif len(su) == 3 and len(set(rs)) == 1:
            out.append(("m_triple_pung", c))
        elif len(su) == 3 and rs == list(range(rs[0], rs[0] + 3)):
            out.append(("m_mixed_shifted_pungs", c))
    for a, b in combinations(pungs, 2):
        if suit(a) != suit(b) and rank(a) == rank(b):
            out.append(("m_double_pung", (a, b)))
    return out


def _find(parent: list[int], x: int) -> int:
    while parent[x] != x:
        parent[x] = parent[parent[x]]
        x = parent[x]
    return x


def _best_combos(cands: list[tuple[str, tuple[int, ...]]]) -> list[str]:
    """Highest-scoring choice of combination fans whose links between sets form no cycle."""
    best: tuple[int, list[str]] = (0, [])
    n = len(cands)
    for r in range(1, min(3, n) + 1):
        for pick in combinations(range(n), r):
            parent = list(range(4))
            ok = True
            for p in pick:
                roots = [_find(parent, i) for i in cands[p][1]]
                if len(set(roots)) != len(roots):
                    ok = False
                    break
                for x in roots[1:]:
                    parent[x] = roots[0]
            if not ok:
                continue
            pts = sum(MCR_FANS[cands[p][0]][0] for p in pick)
            if pts > best[0]:
                best = (pts, [cands[p][0] for p in pick])
    return best[1]


# ------------------------------------------------------------------ scoring one reading


def _tile_fans(kinds: list[int], fans: dict[str, int]) -> None:
    """Fans that depend only on which tiles the hand holds."""
    suits = {suit_of(k) for k in kinds if k < 27}
    honors = [k for k in kinds if k >= 27]
    nums = [k % 9 for k in kinds if k < 27]
    if suits and not honors and len(suits) == 1:
        fans["m_full_flush"] = 1
    elif len(suits) == 1 and honors:
        fans["m_half_flush"] = 1
    if len(suits) == 2:
        fans["m_one_voided_suit"] = 1
    if not honors:
        fans["m_no_honors"] = 1
    if not honors and all(1 <= r <= 7 for r in nums):
        fans["m_all_simples"] = 1
    if honors and not suits:
        fans["m_all_honors"] = 1
    if suits and not honors and all(r in (0, 8) for r in nums):
        fans["m_all_terminals"] = 1
    if suits and honors and all(r in (0, 8) for r in nums):
        fans["m_all_terminals_and_honors"] = 1
    if all(k in GREEN for k in kinds):
        fans["m_all_green"] = 1
    if all(k in REVERSIBLE for k in kinds):
        fans["m_reversible_tiles"] = 1
    if not honors:
        if all(r >= 6 for r in nums):
            fans["m_upper_tiles"] = 1
        elif all(3 <= r <= 5 for r in nums):
            fans["m_middle_tiles"] = 1
        elif all(r <= 2 for r in nums):
            fans["m_lower_tiles"] = 1
        elif all(r >= 5 for r in nums):
            fans["m_upper_four"] = 1
        elif all(r <= 3 for r in nums):
            fans["m_lower_four"] = 1
    types = {suit_of(k) for k in kinds if k < 27} | {"w" for k in honors if is_wind(k)} | \
        {"d" for k in honors if is_dragon(k)}
    if len(types) == 5:
        fans["m_all_types"] = 1


def _hogs(kinds_no_kong: list[int]) -> int:
    return sum(1 for k in set(kinds_no_kong) if kinds_no_kong.count(k) == 4)


def _win_fans(ctx: WinContext, fans: dict[str, int], open_melds: bool) -> None:
    if ctx.zimo:
        fans["m_self_drawn"] = 1
        if not open_melds:
            fans["m_fully_concealed"] = 1
    elif not open_melds:
        fans["m_concealed_hand"] = 1
    if ctx.zimo and ctx.last_tile:
        fans["m_last_tile_draw"] = 1
    if not ctx.zimo and ctx.last_discard:
        fans["m_last_tile_claim"] = 1
    if ctx.zimo and ctx.replacement_kong:
        fans["m_out_with_replacement"] = 1
    if ctx.robbing_kong:
        fans["m_robbing_the_kong"] = 1
    if ctx.win_visible >= 3:
        fans["m_last_tile"] = 1


def _finish(fans: dict[str, int], flowers: int) -> tuple[list[ScoreItem], int]:
    """Apply the non-repeat exclusions, add Chicken Hand and flowers; returns (items, points without flowers)."""
    removed: set[str] = set()
    for key in sorted(fans, key=lambda k: -MCR_FANS[k][0]):
        if key in removed:
            continue
        removed |= EXCLUDES.get(key, set()) - {key}
    kept = {k: c for k, c in fans.items() if k not in removed and c > 0}
    if not kept:
        kept["m_chicken_hand"] = 1
    items = [_item(k, c) for k, c in sorted(kept.items(), key=lambda kv: -MCR_FANS[kv[0]][0])]
    base = sum(i.points for i in items)
    if flowers:
        items.append(_item("m_flower", flowers))
    return items, base


def _score_std(groups: list[Group], ctx: WinContext, role: int | None, single_wait_kind: bool,
               knitted: bool = False) -> tuple[list[ScoreItem], int]:
    """groups: concealed groups + meld groups (mchow/mpong/kong). role: index of the group the winning
    tile completes (None = unknown). single_wait_kind: the hand waited on one tile kind only."""
    fans: dict[str, int] = {}
    sets: list[tuple[str, int]] = []
    pair = next(g for g in groups if g.type == "pair")
    concealed_pungs = 0
    melded_kongs = concealed_kongs = 0
    kinds: list[int] = []
    kinds_no_kong: list[int] = []
    open_melds = any(m.type != "kong" or not m.concealed for m in ctx.melds)
    for i, g in enumerate(groups):
        if g.type == "pair":
            kinds += [g.kind] * 2
            kinds_no_kong += [g.kind] * 2
            continue
        if g.type in ("chow", "mchow"):
            sets.append(("chow", g.kind))
            kinds += [g.kind, g.kind + 1, g.kind + 2]
            kinds_no_kong += [g.kind, g.kind + 1, g.kind + 2]
            continue
        sets.append(("pung", g.kind))
        if g.type == "kong":
            kinds += [g.kind] * 4
            if g.concealed:
                concealed_kongs += 1
                concealed_pungs += 1
            else:
                melded_kongs += 1
        else:
            kinds += [g.kind] * 3
            kinds_no_kong += [g.kind] * 3
            # a pung in hand is concealed unless the winning discard completed it
            if g.type == "pong" and not (not ctx.zimo and role == i):
                concealed_pungs += 1
    if knitted:
        fans["m_knitted_straight"] = 1
        kinds += list(ctx.knitted or [])
        kinds_no_kong += list(ctx.knitted or [])
    _tile_fans(kinds, fans)

    pung_kinds = [k for t, k in sets if t == "pung"]
    chow_count = sum(1 for t, _ in sets if t == "chow") + (3 if knitted else 0)
    if len(pung_kinds) == 4:
        fans["m_all_pungs"] = 1
    if chow_count == 4 and pair.kind < 27:
        fans["m_all_chows"] = 1
    winds = [k for k in pung_kinds if is_wind(k)]
    dragons = [k for k in pung_kinds if is_dragon(k)]
    if len(winds) == 4:
        fans["m_big_four_winds"] = 1
    elif len(winds) == 3 and is_wind(pair.kind):
        fans["m_little_four_winds"] = 1
    elif len(winds) == 3:
        fans["m_big_three_winds"] = 1
    if len(dragons) == 3:
        fans["m_big_three_dragons"] = 1
    elif len(dragons) == 2 and is_dragon(pair.kind):
        fans["m_little_three_dragons"] = 1
    elif len(dragons) == 2:
        fans["m_two_dragon_pungs"] = 1
    elif len(dragons) == 1:
        fans["m_dragon_pung"] = 1
    prev, seat = 27 + ctx.prevalent_wind, 27 + ctx.seat_wind
    if prev in pung_kinds:
        fans["m_prevalent_wind"] = 1
    if seat in pung_kinds:
        fans["m_seat_wind"] = 1
    # 1-point Pung of Terminals or Honors: terminal pungs, and wind pungs that score nothing else
    wind_pattern = len(winds) >= 3
    pth = sum(1 for k in pung_kinds if k < 27 and k % 9 in (0, 8))
    pth += sum(1 for k in winds if k not in (prev, seat) and not wind_pattern)
    if pth and not any(f in fans for f in ("m_all_terminals", "m_all_honors", "m_all_terminals_and_honors")):
        fans["m_pung_terminals_honors"] = pth
    # whole-hand shapes on sets
    if pung_kinds and len(pung_kinds) == 4 and pair.kind < 27 and all(
            k < 27 and k % 9 in (1, 3, 5, 7) for k in pung_kinds + [pair.kind]):
        fans["m_all_even_pungs"] = 1
    if all(_has_five(t, k) for t, k in sets) and pair.kind < 27 and pair.kind % 9 == 4 and not knitted:
        fans["m_all_fives"] = 1
    if not knitted and all(_outside(t, k) for t, k in sets) and (pair.kind >= 27 or pair.kind % 9 in (0, 8)):
        fans["m_outside_hand"] = 1
    chows = sorted(k for t, k in sets if t == "chow")
    if (len(chows) == 4 and len({k // 9 for k in chows}) == 1 and [k % 9 for k in chows] == [0, 0, 6, 6]
            and pair.kind == chows[0] // 9 * 9 + 4):
        fans["m_pure_terminal_chows"] = 1
    if len(chows) == 4 and pair.kind < 27 and pair.kind % 9 == 4:
        suits_of = {k // 9 for k in chows}
        by_suit = {s: sorted(k % 9 for k in chows if k // 9 == s) for s in suits_of}
        if (len(suits_of) == 2 and all(v == [0, 6] for v in by_suit.values())
                and pair.kind // 9 not in suits_of):
            fans["m_three_suited_terminal_chows"] = 1
    if not ctx.melds and _nine_gates(kinds):
        fans["m_nine_gates"] = 1
    # kongs and concealed pungs
    n_k = melded_kongs + concealed_kongs
    if n_k == 4:
        fans["m_four_kongs"] = 1
    elif n_k == 3:
        fans["m_three_kongs"] = 1
    elif n_k == 2:
        if concealed_kongs == 2:
            fans["m_two_concealed_kongs"] = 1
        elif concealed_kongs == 1:
            fans["m_melded_concealed_kong"] = 1
        else:
            fans["m_two_melded_kongs"] = 1
    elif concealed_kongs:
        fans["m_concealed_kong"] = 1
    elif melded_kongs:
        fans["m_melded_kong"] = 1
    if concealed_pungs == 4:
        fans["m_four_concealed_pungs"] = 1
    elif concealed_pungs == 3:
        fans["m_three_concealed_pungs"] = 1
    elif concealed_pungs == 2:
        fans["m_two_concealed_pungs"] = 1
    hogs = _hogs(kinds_no_kong)
    if hogs:
        fans["m_tile_hog"] = hogs
    # melded hand: four melds (no concealed kong), won on the pair from a discard
    if (not ctx.zimo and len(ctx.melds) == 4 and all(not (m.type == "kong" and m.concealed) for m in ctx.melds)):
        fans["m_melded_hand"] = 1
    _win_fans(ctx, fans, open_melds)
    # wait
    if single_wait_kind and role is not None and ctx.win_kind is not None:
        g = groups[role]
        w = ctx.win_kind
        if g.type == "pair":
            fans["m_single_wait"] = 1
        elif g.type == "chow":
            pos = w - g.kind
            if pos == 1:
                fans["m_closed_wait"] = 1
            elif (pos == 2 and g.kind % 9 == 0) or (pos == 0 and g.kind % 9 == 6):
                fans["m_edge_wait"] = 1
    # combinations of sets (account once); remove those a whole-hand fan already implies
    banned: set[str] = set()
    for f in fans:
        banned |= EXCLUDES.get(f, set())
    cands = [c for c in _combo_candidates(sets) if c[0] not in banned]
    for key in _best_combos(cands):
        fans[key] = fans.get(key, 0) + 1
    return _finish(fans, len(ctx.flowers))


def _has_five(t: str, k: int) -> bool:
    if k >= 27:
        return False
    r = k % 9
    return r == 4 if t == "pung" else r <= 4 <= r + 2


def _outside(t: str, k: int) -> bool:
    if k >= 27:
        return True
    r = k % 9
    return r in (0, 8) if t == "pung" else r in (0, 6)


def _nine_gates(kinds: list[int]) -> bool:
    if len(kinds) != 14 or any(k >= 27 for k in kinds) or len({k // 9 for k in kinds}) != 1:
        return False
    base = kinds[0] // 9 * 9
    need = [3, 1, 1, 1, 1, 1, 1, 1, 3]
    return all(kinds.count(base + r) >= n for r, n in enumerate(need))


def _score_special(kinds: list[int], ctx: WinContext, main: str) -> tuple[list[ScoreItem], int]:
    """Seven pairs, thirteen orphans and honors & knitted tiles."""
    fans: dict[str, int] = {main: 1}
    if main in ("m_seven_pairs", "m_seven_shifted_pairs"):
        _tile_fans(kinds, fans)
        hogs = sum(1 for k in set(kinds) if kinds.count(k) == 4)
        if hogs:
            fans["m_tile_hog"] = hogs
    elif main in ("m_lesser_honors_knitted", "m_greater_honors_knitted"):
        suits = [k for k in kinds if k < 27]
        if len(suits) == 9:
            fans["m_knitted_straight"] = 1
    _win_fans(ctx, fans, False)
    return _finish(fans, len(ctx.flowers))


def score_win_mcr(ctx: WinContext, rules: HouseRules) -> ScoreResult | None:
    from .scoring import ScoreResult, _meld_groups

    counts = counts_from_kinds(ctx.concealed_kinds)
    if sum(counts) + 3 * len(ctx.melds) != 14:
        return None
    w = ctx.win_kind
    single = False
    if w is not None:
        h13 = list(counts)
        h13[w] -= 1
        single = len(waits(h13, len(ctx.melds))) == 1
    best: ScoreResult | None = None

    def consider(items: list[ScoreItem], base: int, groups: list[Group]) -> None:
        nonlocal best
        total = sum(i.points for i in items)
        if best is None or (base, total) > (best.min_total or 0, best.total):
            best = ScoreResult(items, total, groups, min_total=base)

    melds = _meld_groups(ctx.melds)
    for d in decompositions(counts, 0, 4 - len(ctx.melds)):
        groups = list(d) + melds
        roles = [i for i, g in enumerate(d) if w is not None and _contains(g, w)] or [None]
        for role in roles:
            items, base = _score_std(groups, ctx, role, single)
            consider(items, base, groups)
    for d in _knitted_readings(counts, len(ctx.melds)):
        ks = next(ks for ks in KNITTED_STRAIGHTS if all(counts[k] >= 1 for k in ks))
        kctx = _with_knitted(ctx, ks)
        groups = list(d) + melds
        roles = [i for i, g in enumerate(d) if w is not None and _contains(g, w) and w not in ks] or [None]
        for role in roles:
            items, base = _score_std(groups, kctx, role, single, knitted=True)
            consider(items, base, groups)
    if not ctx.melds:
        kinds = list(ctx.concealed_kinds)
        sp = seven_pairs(counts, 0)
        if sp is not None:
            pk = sorted(g.kind for g in sp)
            shifted = (len(set(pk)) == 7 and all(k < 27 for k in pk) and len({k // 9 for k in pk}) == 1
                       and pk[-1] - pk[0] == 6)
            items, base = _score_special(kinds, ctx, "m_seven_shifted_pairs" if shifted else "m_seven_pairs")
            consider(items, base, list(sp))
        if _thirteen_orphans(counts):
            items, base = _score_special(kinds, ctx, "m_thirteen_orphans")
            consider(items, base, [])
        if _honors_knitted(counts):
            greater = all(counts[k] for k in range(27, 34))
            items, base = _score_special(kinds, ctx, "m_greater_honors_knitted" if greater
                                         else "m_lesser_honors_knitted")
            consider(items, base, [])
    return best


def _contains(g: Group, k: int) -> bool:
    if g.type == "chow":
        return g.kind <= k <= g.kind + 2 and k // 9 == g.kind // 9 and k < 27
    return g.kind == k


def _with_knitted(ctx: WinContext, ks: list[int]) -> WinContext:
    from dataclasses import replace

    return replace(ctx, knitted=list(ks))


def mcr_reference(rules: HouseRules) -> list[dict]:
    rows = []
    for key, (pts, en, local, zh) in MCR_FANS.items():
        rows.append({"key": key, "en": en, "local": local, "zh": zh,
                     "points": f"+{pts}" if key != "m_flower" else "+1 each", "section": f"pts{pts}"})
    return rows
