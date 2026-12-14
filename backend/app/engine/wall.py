"""The wall: 144 tiles in 72 stacks of 2 (4 walls x 18 stacks).

Normal draws take tiles from the front. Replacement (tail) draws for flowers and kongs take tiles
from the back, top tile of each stack first. The Joker indicator is the top tile of the 9th stack
counted from the tail; it stays face-up and is never drawn (tail draws skip it).

16 tiles (8 stacks) plus the indicator are reserved: a normal draw is only possible while more than
16 drawable tiles remain. When a normal draw is needed and only 16 remain, the hand is a draw.
"""

from __future__ import annotations

import random

from .tiles import NUM_TILES, tile_kind

RESERVED_TAIL = 16
NUM_STACKS = NUM_TILES // 2


class Wall:
    def __init__(self, rng: random.Random, tiles: list[int] | None = None):
        if tiles is None:
            tiles = list(range(NUM_TILES))
            rng.shuffle(tiles)
        assert len(tiles) == NUM_TILES
        self.tiles = tiles  # position -> tile id; position 2*s is the top of stack s
        indicator_stack = NUM_STACKS - 9
        self.indicator_pos = 2 * indicator_stack
        self._front = 0
        # tail order: stack 71 top, stack 71 bottom, stack 70 top, ...
        self._tail_order = [
            p
            for s in range(NUM_STACKS - 1, -1, -1)
            for p in (2 * s, 2 * s + 1)
            if p != self.indicator_pos
        ]
        self._tail_idx = 0
        self._taken: set[int] = set()

    @property
    def indicator_tile(self) -> int:
        return self.tiles[self.indicator_pos]

    @property
    def indicator_kind(self) -> int:
        return tile_kind(self.indicator_tile)

    @property
    def remaining(self) -> int:
        """Drawable tiles left (indicator excluded)."""
        return NUM_TILES - 1 - len(self._taken)

    @property
    def live_remaining(self) -> int:
        """Tiles left for normal draws (the number shown to players)."""
        return max(0, self.remaining - RESERVED_TAIL)

    def can_draw(self) -> bool:
        return self.remaining > RESERVED_TAIL

    def can_draw_tail(self) -> bool:
        return self.remaining > 0

    def draw(self) -> int:
        if not self.can_draw():
            raise RuntimeError("wall exhausted")
        while self._front in self._taken or self._front == self.indicator_pos:
            self._front += 1
        pos = self._front
        self._taken.add(pos)
        self._front += 1
        return self.tiles[pos]

    def draw_tail(self) -> int:
        if not self.can_draw_tail():
            raise RuntimeError("no tiles left")
        while self._tail_order[self._tail_idx] in self._taken:
            self._tail_idx += 1
        pos = self._tail_order[self._tail_idx]
        self._taken.add(pos)
        self._tail_idx += 1
        return self.tiles[pos]
