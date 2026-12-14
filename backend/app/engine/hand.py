"""Hand analysis with wild Jokers.

* ``needed(...)``: minimum number of tiles still missing to complete a standard hand (sets + pair)
  or seven pairs, with Jokers filling gaps for free. 0 with a full hand means a winning hand;
  for a 13-tile hand, 1 means ready (tenpai).
* ``decompositions(...)``: every way a complete hand can be split into groups (for scoring).

Jokers are only wild here, i.e. when declaring a Win (rulebook §3). Claims never use them.
"""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass
from functools import lru_cache

from .tiles import NUM_PLAY_KINDS

INF = 99


# ---------------------------------------------------------------------------------------------
# needed(): per-suit dynamic programming of (sets, pairs) -> minimum missing tiles
# ---------------------------------------------------------------------------------------------


def _merge(acc: dict[tuple[int, int], int], key: tuple[int, int], val: int) -> None:
    if key[0] > 4 or key[1] > 1:
        return
    if val < acc.get(key, INF):
        acc[key] = val


@lru_cache(maxsize=200_000)
def _suit_table(counts: tuple[int, ...], chows: bool) -> tuple[tuple[tuple[int, int], int], ...]:
    """For one suit (9 counts) or one honour kind, map (sets, pairs) -> min missing tiles."""
    i = next((x for x, c in enumerate(counts) if c), -1)
    if i < 0:
        return (((0, 0), 0),)
    acc: dict[tuple[int, int], int] = {}

    def sub(new: list[int], ds: int, dp: int, miss: int) -> None:
        for (s, p), m in _suit_table(tuple(new), chows):
            _merge(acc, (s + ds, p + dp), m + miss)

    c = list(counts)
    # leave one copy unused
    n = c.copy()
    n[i] -= 1
    sub(n, 0, 0, 0)
    # pong (complete or partial)
    for use in (3, 2, 1):
        if c[i] >= use:
            n = c.copy()
            n[i] -= use
            sub(n, 1, 0, 3 - use)
    # pair
    for use in (2, 1):
        if c[i] >= use:
            n = c.copy()
            n[i] -= use
            sub(n, 0, 1, 2 - use)
    if chows:
        for start in (i - 2, i - 1, i):
            if start < 0 or start + 2 > 8:
                continue
            n = c.copy()
            miss = 0
            for k in range(start, start + 3):
                if k >= i and n[k] > 0:
                    n[k] -= 1
                else:
                    miss += 1
            if miss < 3:
                sub(n, 1, 0, miss)
    return tuple(sorted(acc.items()))


def _std_missing(counts: list[int], sets_needed: int) -> int:
    """Min missing tiles to form ``sets_needed`` sets + 1 pair from counts (34 play kinds)."""
    tables = [
        dict(_suit_table(tuple(counts[0:9]), True)),
        dict(_suit_table(tuple(counts[9:18]), True)),
        dict(_suit_table(tuple(counts[18:27]), True)),
    ]
    for k in range(27, 34):
        tables.append(dict(_suit_table((counts[k],), False)))
    # knapsack over groups
    best: dict[tuple[int, int], int] = {(0, 0): 0}
    for t in tables:
        nb: dict[tuple[int, int], int] = {}
        for (s1, p1), m1 in best.items():
            for (s2, p2), m2 in t.items():
                s, p = s1 + s2, p1 + p2
                if s > sets_needed or p > 1:
                    continue
                v = m1 + m2
                if v < nb.get((s, p), INF):
                    nb[(s, p)] = v
        best = nb
    res = INF
    for (s, p), m in best.items():
        # groups not formed from any tile are fully missing
        res = min(res, m + 3 * (sets_needed - s) + 2 * (1 - p))
    return res


def _pairs_missing(counts: list[int]) -> int:
    pairs = sum(c // 2 for c in counts)
    singles = sum(c % 2 for c in counts)
    pairs = min(pairs, 7)
    # each single needs one more tile, an empty pair slot needs two
    need_pairs = 7 - pairs
    use_singles = min(singles, need_pairs)
    return use_singles + 2 * (need_pairs - use_singles)


def needed(counts: list[int], jokers: int, sets_needed: int, allow_seven_pairs: bool) -> int:
    """Tiles still missing (after using jokers). counts: 34 play-kind counts of non-joker tiles."""
    m = _std_missing(counts, sets_needed) - jokers
    if allow_seven_pairs and sets_needed == 4:
        m = min(m, _pairs_missing(counts) - jokers)
    return max(0, m)


def counts_from_kinds(kinds: Iterable[int]) -> list[int]:
    c = [0] * NUM_PLAY_KINDS
    for k in kinds:
        c[k] += 1
    return c


# ---------------------------------------------------------------------------------------------
# decompositions(): enumerate complete groupings
# ---------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class Group:
    """A group inside a winning hand.

    type: "pong", "chow", "pair" (concealed groups from the hand), "jpong"/"jpair" (made only of
    Jokers), or for declared melds "mpong", "mchow", "kong".
    kind: the tile kind represented (lowest kind for chows; -1 for pure-joker groups).
    jokers: number of Jokers used in this group.
    """

    type: str
    kind: int
    jokers: int = 0
    concealed: bool = True


def decompositions(counts: list[int], jokers: int, sets_needed: int) -> list[tuple[Group, ...]]:
    """All complete standard decompositions (sets_needed sets + 1 pair)."""
    out: set[tuple[Group, ...]] = set()
    c = list(counts)

    def rec(j: int, sets_left: int, pair_left: int, acc: list[Group]) -> None:
        i = next((x for x, v in enumerate(c) if v), -1)
        if i < 0:
            if j == 3 * sets_left + 2 * pair_left:
                groups = list(acc)
                groups += [Group("jpong", -1, 3)] * sets_left
                groups += [Group("jpair", -1, 2)] * pair_left
                out.add(tuple(sorted(groups, key=_gkey)))
            return
        # pong
        if sets_left:
            for use in (3, 2, 1):
                need = 3 - use
                if c[i] >= use and j >= need:
                    c[i] -= use
                    acc.append(Group("pong", i, need))
                    rec(j - need, sets_left - 1, pair_left, acc)
                    acc.pop()
                    c[i] += use
        # pair
        if pair_left:
            for use in (2, 1):
                need = 2 - use
                if c[i] >= use and j >= need:
                    c[i] -= use
                    acc.append(Group("pair", i, need))
                    rec(j - need, sets_left, pair_left - 1, acc)
                    acc.pop()
                    c[i] += use
        # chow
        if sets_left and i < 27:
            base = (i // 9) * 9
            r = i - base
            for start in (r - 2, r - 1, r):
                if start < 0 or start + 2 > 8:
                    continue
                taken = []
                need = 0
                for k in range(base + start, base + start + 3):
                    if k >= i and c[k] > 0:
                        c[k] -= 1
                        taken.append(k)
                    else:
                        need += 1
                if need < 3 and j >= need and i in taken:
                    acc.append(Group("chow", base + start, need))
                    rec(j - need, sets_left - 1, pair_left, acc)
                    acc.pop()
                for k in taken:
                    c[k] += 1

    rec(jokers, sets_needed, 1, [])
    return [list_ for list_ in out]


def seven_pairs(counts: list[int], jokers: int) -> tuple[Group, ...] | None:
    """Return a seven-pairs decomposition if possible (4 identical tiles may count as 2 pairs)."""
    groups: list[Group] = []
    j = jokers
    for k, v in enumerate(counts):
        while v >= 2:
            groups.append(Group("pair", k, 0))
            v -= 2
        if v == 1:
            if j == 0:
                return None
            j -= 1
            groups.append(Group("pair", k, 1))
    while j >= 2:
        groups.append(Group("jpair", -1, 2))
        j -= 2
    if j or len(groups) != 7:
        return None
    return tuple(groups)


def _gkey(g: Group) -> tuple:
    return (g.type, g.kind, g.jokers)
