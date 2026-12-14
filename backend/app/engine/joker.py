"""Joker determination from the indicator tile (rulebook §2)."""

from __future__ import annotations

from .tiles import (
    BLACK_FLOWER_BASE,
    RED_FLOWER_BASE,
    is_black_flower,
    is_dragon,
    is_red_flower,
    is_wind,
)


def joker_kinds(indicator_kind: int) -> frozenset[int]:
    """Return the set of tile kinds that are Jokers for this round.

    Numbers: next rank in the same suit, 9 wraps to 1.
    Winds:   E -> S -> W -> N -> E.
    Dragons: Red -> Green -> White -> Red.
    Flowers: a red-flower indicator makes all 4 black flowers Jokers, and vice versa.
    """
    k = indicator_kind
    if k < 27:
        base = (k // 9) * 9
        return frozenset({base + (k - base + 1) % 9})
    if is_wind(k):
        return frozenset({27 + (k - 27 + 1) % 4})
    if is_dragon(k):
        return frozenset({31 + (k - 31 + 1) % 3})
    if is_red_flower(k):
        return frozenset(range(BLACK_FLOWER_BASE, BLACK_FLOWER_BASE + 4))
    if is_black_flower(k):
        return frozenset(range(RED_FLOWER_BASE, RED_FLOWER_BASE + 4))
    raise ValueError(f"bad indicator kind {k}")
