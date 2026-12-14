"""Your points now (side panel): what your own hand already scores (flowers, Jokers, honour pongs, kongs).

Uses only the player's own tiles and the public melds/flowers, the same information the player sees.
"""

from __future__ import annotations

from collections import Counter
from typing import TYPE_CHECKING, Any

from .scoring import ScoreItem, flower_items
from .tiles import GREEN_DRAGON, RED_DRAGON, WHITE_DRAGON, tile_kind

if TYPE_CHECKING:
    from .game import Game

NUM_PLAY_KINDS = 34


def _set_items(counts: Counter[int], pong_kinds: set[int], melds: list, seat_wind: int, prevalent: int) -> list[ScoreItem]:
    """Points from sets the hand already holds: honour pongs (exposed, or three in hand) and kongs."""
    have = pong_kinds | {k for k, c in counts.items() if c >= 3}
    items: list[ScoreItem] = []
    if 27 + prevalent in have:
        items.append(ScoreItem("prevalent_wind", 1))
    if 27 + seat_wind in have:
        items.append(ScoreItem("seat_wind", 1))
    for key, kind, pts in (("red_dragon", RED_DRAGON, 2), ("green_dragon", GREEN_DRAGON, 1),
                           ("white_dragon", WHITE_DRAGON, 1)):
        if kind in have:
            items.append(ScoreItem(key, pts))
    ek = sum(1 for m in melds if m.type == "kong" and not m.concealed)
    ck = sum(1 for m in melds if m.type == "kong" and m.concealed)
    if ek:
        items.append(ScoreItem("exposed_kong", 3 * ek, ek))
    if ck:
        items.append(ScoreItem("concealed_kong", 6 * ck, ck))
    return items


def forecast(game: Game, seat: int) -> dict[str, Any]:
    p = game.players[seat]
    kinds, jokers = game._hand_split(p.hand)
    kinds = [k for k in kinds if k < NUM_PLAY_KINDS]
    counts = Counter(kinds)
    seat_wind = game.seat_wind(seat)
    flowers = [tile_kind(t) for t in p.flowers]
    pong_kinds = {m.kind for m in p.melds if m.type in ("pong", "kong")}

    items = flower_items(flowers, seat_wind)
    items.append(ScoreItem("joker", jokers, jokers) if jokers else ScoreItem("no_joker", 2))
    items += _set_items(counts, pong_kinds, p.melds, seat_wind, game.prevalent_wind)

    return {
        "now": sum(i.points for i in items),
        "items": [{"key": i.key, "points": i.points} for i in items],
        "min_points": game.rules.min_points,
    }
