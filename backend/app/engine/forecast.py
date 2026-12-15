"""Your points now (side panel): what your own hand already scores (flowers, Jokers, honour pongs, kongs), and
the patterns its tiles already meet right now (e.g. every tile one suit = Full Flush), not guesses about later.

Uses only the player's own tiles and the public melds/flowers, the same information the player sees.
"""

from __future__ import annotations

from collections import Counter
from typing import TYPE_CHECKING, Any

from .scoring import PATTERNS, ScoreItem, flower_items
from .tiles import GREEN_DRAGON, RED_DRAGON, WHITE_DRAGON, is_honor, suit_of, tile_kind

if TYPE_CHECKING:
    from .game import Game

NUM_PLAY_KINDS = 34
DRAGONS = (RED_DRAGON, GREEN_DRAGON, WHITE_DRAGON)
WINDS = (27, 28, 29, 30)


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


def _achieved_patterns(counts: Counter[int], jokers: int, melds: list) -> list[str]:
    """Patterns the tiles held now already meet (all of them, exposed and in hand), with the same exclusions
    as the final scoring (a Full Flush replaces a Half Flush, the flush compounds replace their parts...)."""
    all_kinds = list(counts) + [m.kind for m in melds]
    if not all_kinds:
        return []
    suits = {suit_of(k) for k in all_kinds if k < 27}
    honors = any(is_honor(k) for k in all_kinds)
    singles = sum(1 for c in counts.values() if c == 1)
    have_pong = {m.kind for m in melds if m.type in ("pong", "kong")} | {k for k, c in counts.items() if c >= 3}
    # every exposed set a pong/kong and every tile in hand at least paired (Jokers fill singles)
    all_pongs = not any(m.type == "chow" for m in melds) and singles <= jokers
    # at least two exposed chows, no pongs anywhere, honours at most as the pair
    all_chows = (sum(1 for m in melds if m.type == "chow") >= 2 and not any(m.type != "chow" for m in melds)
                 and not any(c >= 3 for c in counts.values()) and sum(1 for k in counts if is_honor(k)) <= 1)
    out: list[str] = []
    if len(suits) == 1 and not honors:
        out.append("full_flush_chows" if all_chows else "full_flush_pongs" if all_pongs else "full_flush")
    elif not suits:
        out.append("all_honors")
    else:
        if len(suits) == 1:
            out.append("half_flush")
        if all_chows:
            out.append("all_chows")
    big_winds = set(WINDS) <= have_pong
    if all_pongs and "all_honors" not in out and "full_flush_pongs" not in out and not big_winds:
        out.append("all_pongs")
    if not melds and counts and singles <= jokers and sum(counts.values()) + jokers >= 12:
        out.append("seven_pairs")
    if set(DRAGONS) <= have_pong:
        out.append("big_three_dragons")
    if big_winds:
        out.append("big_four_winds")
    return out


def forecast(game: Game, seat: int) -> dict[str, Any]:
    p = game.players[seat]
    kinds, jokers = game._hand_split(p.hand)
    kinds = [k for k in kinds if k < NUM_PLAY_KINDS]
    counts = Counter(kinds)
    seat_wind = game.seat_wind(seat)
    flowers = [tile_kind(t) for t in p.flowers]
    pong_kinds = {m.kind for m in p.melds if m.type in ("pong", "kong")}

    items = flower_items(flowers, seat_wind)
    if jokers:
        items.append(ScoreItem("joker", jokers, jokers))
    elif game.rules.use_jokers:
        items.append(ScoreItem("no_joker", 2))
    items += _set_items(counts, pong_kinds, p.melds, seat_wind, game.prevalent_wind)

    col = 0 if jokers else 1  # pattern points: (with Joker, without Joker)
    items += [ScoreItem(k, PATTERNS[k][col]) for k in _achieved_patterns(counts, jokers, p.melds)]
    return {
        "now": sum(i.points for i in items),
        "items": [{"key": i.key, "points": i.points} for i in items],
        "with_joker": bool(jokers),
        "min_points": game.rules.min_points,
    }
