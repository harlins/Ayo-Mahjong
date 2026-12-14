"""Points forecast for the player's own hand (side panel): what is already scored, which patterns the hand
can still make, and, one tile from a win, what each winning tile would score.

Uses only the player's own tiles and the public melds/flowers, the same information the player sees.
"""

from __future__ import annotations

from collections import Counter
from typing import TYPE_CHECKING, Any

from .scoring import PATTERNS, ScoreItem, WinContext, flower_items, score_win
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


def _possible_patterns(counts: Counter[int], jokers: int, melds: list) -> list[str]:
    """Patterns the hand is still on track for, judged by its tiles (not a full search)."""
    all_kinds = list(counts) + [m.kind for m in melds]
    suits = {suit_of(k) for k in all_kinds if k < 27}
    honors = any(is_honor(k) for k in all_kinds)
    chow_melds = any(m.type == "chow" for m in melds)
    pong_melds = any(m.type in ("pong", "kong") for m in melds)
    total = Counter(counts)
    for m in melds:
        total[m.kind] += 3 if m.type != "chow" else 0
    out: list[str] = []

    singles = sum(1 for c in counts.values() if c == 1)
    pongs_ok = not chow_melds and singles <= jokers + 1
    honor_kinds = [k for k in counts if is_honor(k)]
    chows_ok = not pong_melds and all(counts[k] <= 2 for k in honor_kinds) and len(honor_kinds) <= 1

    if len(suits) == 1 and not honors:
        out.append("full_flush")
        if chows_ok:
            out.append("full_flush_chows")
        if pongs_ok:
            out.append("full_flush_pongs")
    elif not suits and honors:
        out.append("all_honors")
    else:
        if len(suits) == 1 and honors:
            out.append("half_flush")
    if chows_ok and "full_flush_chows" not in out:
        out.append("all_chows")
    if pongs_ok and "full_flush_pongs" not in out and "all_honors" not in out:
        out.append("all_pongs")
    if not melds and sum(c // 2 for c in counts.values()) + jokers >= 5:
        out.append("seven_pairs")
    if all(total[k] for k in DRAGONS) and sum(min(total[k], 3) for k in DRAGONS) + jokers >= 7:
        out.append("big_three_dragons")
    if all(total[k] for k in WINDS) and sum(min(total[k], 3) for k in WINDS) + jokers >= 10:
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
    items.append(ScoreItem("joker", jokers, jokers) if jokers else ScoreItem("no_joker", 2))
    items += _set_items(counts, pong_kinds, p.melds, seat_wind, game.prevalent_wind)
    col = 0 if jokers else 1
    patterns = _possible_patterns(counts, jokers, p.melds)

    # one tile from a win (13 tiles, not your draw yet): what each winning tile scores, on a discard
    waits: list[dict[str, int]] = []
    if 3 * len(p.melds) + len(kinds) + jokers == 13:
        for k in range(NUM_PLAY_KINDS):
            ctx = WinContext(concealed_kinds=[*kinds, k], jokers=jokers, melds=p.melds, flowers=flowers,
                             seat_wind=seat_wind, prevalent_wind=game.prevalent_wind)
            res = score_win(ctx, game.rules)
            if res is not None:
                waits.append({"kind": k, "points": res.total})

    return {
        "now": sum(i.points for i in items),
        "items": [{"key": i.key, "points": i.points} for i in items],
        "patterns": [{"key": k, "points": PATTERNS[k][col]} for k in patterns],
        "waits": waits,
        "min_points": game.rules.min_points,
    }
