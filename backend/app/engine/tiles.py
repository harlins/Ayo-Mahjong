"""Tile kinds and the 144-tile set.

Kind indices (0..41):
  0-8   Characters (Wan)  1M..9M
  9-17  Dots (Tong)       1P..9P
  18-26 Bamboo (Tiao)     1S..9S
  27-30 Winds             E S W N
  31-33 Dragons           RD GD WD   (Red, Green, White)
  34-37 Red flowers       RF1..RF4   (seasons)
  38-41 Black flowers     BF1..BF4   (plants)

Tile ids (0..143): kinds 0..33 have 4 copies (ids kind*4 .. kind*4+3), flowers have 1 copy each
(ids 136..143 map to kinds 34..41).
"""

from __future__ import annotations

NUM_KINDS = 42
NUM_PLAY_KINDS = 34  # non-flower kinds
NUM_TILES = 144

SUITS = ("M", "P", "S")
WINDS = ("E", "S", "W", "N")
DRAGONS = ("RD", "GD", "WD")

EAST, SOUTH, WEST, NORTH = 27, 28, 29, 30
RED_DRAGON, GREEN_DRAGON, WHITE_DRAGON = 31, 32, 33
RED_FLOWER_BASE = 34
BLACK_FLOWER_BASE = 38


def _code(kind: int) -> str:
    if kind < 27:
        return f"{kind % 9 + 1}{SUITS[kind // 9]}"
    if kind < 31:
        return WINDS[kind - 27]
    if kind < 34:
        return DRAGONS[kind - 31]
    if kind < 38:
        return f"RF{kind - 33}"
    return f"BF{kind - 37}"


KIND_CODES: list[str] = [_code(k) for k in range(NUM_KINDS)]
CODE_TO_KIND: dict[str, int] = {c: k for k, c in enumerate(KIND_CODES)}


def tile_kind(tile_id: int) -> int:
    if tile_id < 136:
        return tile_id // 4
    return 34 + (tile_id - 136)


def kind_code(kind: int) -> str:
    return KIND_CODES[kind]


def tile_code(tile_id: int) -> str:
    return KIND_CODES[tile_kind(tile_id)]


def is_suit(kind: int) -> bool:
    return kind < 27


def suit_of(kind: int) -> int:
    """0,1,2 for M,P,S; -1 for honours/flowers."""
    return kind // 9 if kind < 27 else -1


def rank_of(kind: int) -> int:
    """1..9 for suited tiles, 0 otherwise."""
    return kind % 9 + 1 if kind < 27 else 0


def is_wind(kind: int) -> bool:
    return 27 <= kind <= 30


def is_dragon(kind: int) -> bool:
    return 31 <= kind <= 33


def is_honor(kind: int) -> bool:
    return 27 <= kind <= 33


def is_flower(kind: int) -> bool:
    return kind >= 34


def is_red_flower(kind: int) -> bool:
    return 34 <= kind <= 37


def is_black_flower(kind: int) -> bool:
    return 38 <= kind <= 41


def flower_number(kind: int) -> int:
    """1..4 for flowers."""
    return (kind - 34) % 4 + 1


def all_tile_ids() -> list[int]:
    return list(range(NUM_TILES))


# Display names (English first, local Indonesian second).
SUIT_NAMES = {0: ("Characters", "Wan"), 1: ("Dots", "Tong"), 2: ("Bamboo", "Tiao")}
HONOR_NAMES = {
    EAST: ("East Wind", "Angin Timur"),
    SOUTH: ("South Wind", "Angin Selatan"),
    WEST: ("West Wind", "Angin Barat"),
    NORTH: ("North Wind", "Angin Utara"),
    RED_DRAGON: ("Red Dragon", "Naga Merah"),
    GREEN_DRAGON: ("Green Dragon", "Naga Hijau"),
    WHITE_DRAGON: ("White Dragon", "Naga Putih"),
}


def kind_name(kind: int) -> str:
    if kind < 27:
        return f"{rank_of(kind)} {SUIT_NAMES[suit_of(kind)][0]}"
    if kind < 34:
        return HONOR_NAMES[kind][0]
    color = "Red" if is_red_flower(kind) else "Black"
    return f"{color} Flower {flower_number(kind)}"
