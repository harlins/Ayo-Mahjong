"""Your points now (side panel): what your own hand already scores (flowers, Jokers, honour pongs, kongs), and
the patterns its tiles already meet right now (e.g. every tile one suit = Full Flush), not guesses about later.

Uses only the player's own tiles and the public melds/flowers, the same information the player sees.
"""

from __future__ import annotations

from collections import Counter
from typing import TYPE_CHECKING, Any

from .scoring import PATTERNS, ScoreItem, flower_items
from .scoring_hk import hk_flower_items
from .scoring_orama import ORAMA_PATTERNS, orama_flower_items
from .tiles import GREEN_DRAGON, RED_DRAGON, WHITE_DRAGON, is_honor, suit_of, tile_kind

if TYPE_CHECKING:
    from .game import Game
    from .scoring import ScoreResult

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


def _complete_win(game: Game, seat: int) -> tuple[ScoreResult, int | None] | None:
    """The real score, and the claimed tile if any, while a Win (enabled or short of points) is on offer to `seat`."""
    if not any(a["type"] == "win" for a in game.legal_actions(seat)):
        return None
    claim = game.phase in ("claim", "rob")
    tile = game.pending["tile"] if claim else None
    res = game.evaluate_win(seat, tile, robbing=game.phase == "rob")
    return None if res is None else (res, tile)


def forecast(game: Game, seat: int) -> dict[str, Any]:
    p = game.players[seat]
    win = _complete_win(game, seat)
    if win:  # a complete hand: exactly the items and points of the Win button
        res, tile = win
        hand = p.hand + ([tile] if tile is not None else [])
        return {
            "now": res.qualifying,
            "items": [{"key": i.key, "points": i.points} for i in res.items],
            "with_joker": bool(game._hand_split(hand)[1]),
            "min_points": game.rules.min_points,
        }
    kinds, jokers = game._hand_split(p.hand)
    kinds = [k for k in kinds if k < NUM_PLAY_KINDS]
    counts = Counter(kinds)
    seat_wind = game.seat_wind(seat)
    flowers = [tile_kind(t) for t in p.flowers]
    pong_kinds = {m.kind for m in p.melds if m.type in ("pong", "kong")}

    if game.rules.orama:
        return _forecast_orama(game, seat, counts, jokers, pong_kinds)
    if game.rules.ruleset in ("hk", "mcr"):
        return _forecast_hk_mcr(game, seat, counts, pong_kinds)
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


def _forecast_orama(game: Game, seat: int, counts: Counter[int], jokers: int, pong_kinds: set[int]) -> dict[str, Any]:
    """orama108: the same idea with the PB ORAMA items (kongs are direct points, already earned)."""
    p = game.players[seat]
    seat_wind = game.seat_wind(seat)
    flowers = [tile_kind(t) for t in p.flowers]
    have = pong_kinds | {k for k, c in counts.items() if c >= 3}
    all_kinds = list(counts) + [m.kind for m in p.melds]
    honors = any(is_honor(k) for k in all_kinds)

    items = orama_flower_items(flowers, seat_wind)
    if not flowers and all_kinds and not honors:
        items.append(ScoreItem("o_clean", 2))
    if jokers:
        items.append(ScoreItem("o_joker", jokers, jokers))
    elif game.rules.use_jokers:
        items.append(ScoreItem("o_no_joker", 2))
    if RED_DRAGON in have:
        items.append(ScoreItem("o_red_dragon", 2))
    others = sum(1 for k in (GREEN_DRAGON, WHITE_DRAGON) if k in have)
    if others:
        items.append(ScoreItem("o_other_dragon", others, others))
    if 27 + game.prevalent_wind in have:
        items.append(ScoreItem("o_round_wind", 1))
    if 27 + seat_wind in have:
        items.append(ScoreItem("o_seat_wind", 1))
    ek = sum(1 for m in p.melds if m.type == "kong" and not m.concealed)
    ck = sum(1 for m in p.melds if m.type == "kong" and m.concealed)
    if ek:
        items.append(ScoreItem("o_open_kong", 3 * ek, ek))
    if ck:
        items.append(ScoreItem("o_concealed_kong", 6 * ck, ck))

    col = 0 if jokers else 1
    for k in _achieved_orama(counts, jokers, p.melds, have):
        items.append(ScoreItem(k, ORAMA_PATTERNS[k][col]))
    # kongs are direct points: shown, but not part of what counts toward the minimum
    return {
        "now": sum(i.points for i in items),
        "items": [{"key": i.key, "points": i.points} for i in items],
        "with_joker": bool(jokers),
        "min_points": game.rules.min_points,
    }


def _achieved_orama(counts: Counter[int], jokers: int, melds: list, have: set[int]) -> list[str]:
    """ORAMA patterns the tiles held now already meet (whole-hand ones only, no guesses)."""
    all_kinds = list(counts) + [m.kind for m in melds]
    if not all_kinds:
        return []
    suits = {suit_of(k) for k in all_kinds if k < 27}
    honors = any(is_honor(k) for k in all_kinds)
    chow = any(m.type == "chow" for m in melds)
    terminal = not chow and all(k >= 27 or k % 9 in (0, 8) for k in all_kinds)
    singles = sum(1 for c in counts.values() if c == 1)
    all_pongs = not chow and singles <= jokers
    out: list[str] = []
    if len(suits) == 1 and not honors:
        out.append("o_all_flush")
    elif len(suits) == 1:
        out.append("o_mixed_flush")
    elif not suits:
        out.append("o_all_honors")
    if suits and terminal:
        out.append("o_mixed_terminals" if honors else "o_all_terminals")
    big_winds = set(WINDS) <= have
    if all_pongs and "o_all_honors" not in out and not big_winds:
        out.append("o_all_triplets")
    if not melds and counts and singles <= jokers and sum(counts.values()) + jokers >= 12:
        out.append("o_seven_pairs")
    if set(DRAGONS) <= have:
        out.append("o_big_dragons")
    if big_winds:
        out.append("o_big_winds")
    return out


def _forecast_hk_mcr(game: Game, seat: int, counts: Counter[int], pong_kinds: set[int]) -> dict[str, Any]:
    """Hong Kong / MCR: flowers, honour pongs, kongs (MCR) and the one-suit patterns the tiles already meet.
    Flowers are shown but do not count toward the minimum (HK minimum faan, MCR 8 points)."""
    p = game.players[seat]
    seat_wind = game.seat_wind(seat)
    flowers = [tile_kind(t) for t in p.flowers]
    have = pong_kinds | {k for k, c in counts.items() if c >= 3}
    all_kinds = list(counts) + [m.kind for m in p.melds]
    suits = {suit_of(k) for k in all_kinds if k < 27}
    honors = any(is_honor(k) for k in all_kinds)
    items: list[ScoreItem] = []
    extra = 0  # points shown but not counted toward the minimum
    if game.rules.ruleset == "hk":
        items += hk_flower_items(flowers, seat_wind)
        extra = sum(i.points for i in items)  # flower faan do not count toward the minimum (花不計起糊)
        if 27 + seat_wind in have:
            items.append(ScoreItem("h_seat_wind", 1))
        if 27 + game.prevalent_wind in have:
            items.append(ScoreItem("h_prevalent_wind", 1))
        dragons = sum(1 for k in DRAGONS if k in have)
        if dragons:
            items.append(ScoreItem("h_dragon", dragons, dragons))
        if all_kinds and len(suits) == 1:
            items.append(ScoreItem("h_mixed_suit", 3) if honors else ScoreItem("h_full_suit", 7))
    else:
        if flowers:
            items.append(ScoreItem("m_flower", len(flowers), len(flowers)))
            extra = len(flowers)
        if 27 + seat_wind in have:
            items.append(ScoreItem("m_seat_wind", 2))
        if 27 + game.prevalent_wind in have:
            items.append(ScoreItem("m_prevalent_wind", 2))
        dragons = sum(1 for k in DRAGONS if k in have)
        if dragons == 1:
            items.append(ScoreItem("m_dragon_pung", 2))
        elif dragons == 2:
            items.append(ScoreItem("m_two_dragon_pungs", 6))
        ek = sum(1 for m in p.melds if m.type == "kong" and not m.concealed)
        ck = sum(1 for m in p.melds if m.type == "kong" and m.concealed)
        kong = {(1, 0): ("m_melded_kong", 1), (0, 1): ("m_concealed_kong", 2), (2, 0): ("m_two_melded_kongs", 4),
                (1, 1): ("m_melded_concealed_kong", 6), (0, 2): ("m_two_concealed_kongs", 8)}.get((ek, ck))
        if kong:
            items.append(ScoreItem(*kong))
        if all_kinds and len(suits) == 1:
            items.append(ScoreItem("m_half_flush", 6) if honors else ScoreItem("m_full_flush", 24))
    return {
        "now": sum(i.points for i in items) - extra,
        "items": [{"key": i.key, "points": i.points} for i in items],
        "with_joker": False,
        "min_points": game.rules.min_points,
    }
