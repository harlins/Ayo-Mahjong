import random

import pytest
from classic import ClassicRules as HouseRules

from app.engine.game import Game, IllegalAction
from app.engine.hand import counts_from_kinds, decompositions, needed, seven_pairs
from app.engine.joker import joker_kinds
from app.engine.scoring import Meld, WinContext, flower_items, score_win
from app.engine.tiles import CODE_TO_KIND as K
from app.engine.tiles import NUM_TILES, tile_kind
from app.engine.wall import RESERVED_TAIL, Wall


def kinds(*codes: str) -> list[int]:
    out = []
    for c in codes:
        out.append(K[c])
    return out


def hand(s: str) -> list[int]:
    """'123M 456P 77S EEE' -> kinds"""
    out = []
    for grp in s.split():
        if grp[-1] in "MPS" and grp[:-1].isdigit():
            out += [K[d + grp[-1]] for d in grp[:-1]]
        else:
            # repeated honours: "EEE", "RDRDRD"
            unit = grp[:2] if grp[:2] in K and grp[:2] not in ("E", "S", "W", "N") and len(grp) % 2 == 0 \
                and grp[:2] in ("RD", "GD", "WD") else grp[0]
            out += [K[unit]] * (len(grp) // len(unit))
    return out


# ------------------------------------------------------------------ jokers & wall
def test_joker_sequence():
    assert joker_kinds(K["3P"]) == {K["4P"]}
    assert joker_kinds(K["9M"]) == {K["1M"]}
    assert joker_kinds(K["N"]) == {K["E"]}
    assert joker_kinds(K["WD"]) == {K["RD"]}
    assert joker_kinds(K["RF2"]) == {K["BF1"], K["BF2"], K["BF3"], K["BF4"]}
    assert joker_kinds(K["BF4"]) == {K["RF1"], K["RF2"], K["RF3"], K["RF4"]}


def test_wall_reserve_and_indicator():
    w = Wall(random.Random(1))
    ind = w.indicator_tile
    drawn = []
    while w.can_draw():
        drawn.append(w.draw())
    assert w.remaining == RESERVED_TAIL
    while w.can_draw_tail():
        drawn.append(w.draw_tail())
    assert ind not in drawn
    assert sorted(drawn + [ind]) == list(range(NUM_TILES))


# ------------------------------------------------------------------ hand analysis
def test_needed_complete_and_ready():
    win = hand("123M 456M 789P 111S EE")
    assert needed(counts_from_kinds(win), 0, 4, True) == 0
    ready = hand("123M 456M 789P 111S E")
    assert needed(counts_from_kinds(ready), 0, 4, True) == 1


def test_needed_with_jokers():
    h = hand("123M 46M 789P 111S E")  # 13 tiles... gap 5M and pair
    assert needed(counts_from_kinds(h), 1, 4, True) == 1
    assert needed(counts_from_kinds(h), 2, 4, True) == 0 or len(h) + 2 != 14


def test_decompositions_jokers():
    h = hand("123M 456M 789P 11S E")  # 12 tiles + 2 jokers
    ds = decompositions(counts_from_kinds(h), 2, 4)
    assert ds
    pure = decompositions(counts_from_kinds(hand("123M 456M 789P")), 5, 4)
    assert any(any(g.type == "jpong" for g in d) for d in pure)


def test_seven_pairs_four_of_a_kind():
    h = hand("1111M 22P 33P 44S 55S EE")
    assert seven_pairs(counts_from_kinds(h), 0) is not None


# ------------------------------------------------------------------ scoring
def ctx(k: list[int], jokers=0, melds=None, flowers=None, seat=0, prev=0, **kw):
    return WinContext(k, jokers, melds or [], flowers if flowers is not None else [K["BF2"]],
                      seat, prev, **kw)


def keys(res):
    return {i.key: i.points for i in res.items}


def test_full_flush_all_chows_no_joker():
    r = score_win(ctx(hand("123M 456M 789M 234M 55M")), HouseRules())
    ks = keys(r)
    assert ks["full_flush_chows"] == 40
    assert "all_chows" not in ks and "full_flush" not in ks and "half_flush" not in ks
    assert ks["no_joker"] == 2 and ks["concealed"] == 2


def test_half_flush_with_joker_values():
    r = score_win(ctx(hand("123M 456M 789M RDRDRD E"), jokers=1), HouseRules())
    ks = keys(r)
    assert ks["half_flush"] == 5  # with joker
    assert ks["red_dragon"] == 2
    assert ks["joker"] == 1


def test_big_three_dragons_excludes_dragon_pongs():
    h = hand("RD RD RD GD GD GD WD WD WD 123P 55S")
    r = score_win(ctx(h), HouseRules())
    ks = keys(r)
    assert ks["big_three_dragons"] == 40
    assert "red_dragon" not in ks


def test_seven_pairs_excludes_concealed():
    r = score_win(ctx(hand("11M 22M 33P 44P 55S 66S EE")), HouseRules())
    ks = keys(r)
    assert ks["seven_pairs"] == 20 and "concealed" not in ks


def test_kong_points_and_open_hand():
    melds = [Meld("kong", K["5P"], [], concealed=False), Meld("pong", K["E"], [])]
    r = score_win(ctx(hand("123M 456M 99S"), melds=melds, seat=0, prev=0), HouseRules())
    ks = keys(r)
    assert ks["exposed_kong"] == 3
    assert ks["prevalent_wind"] == 1 and ks["seat_wind"] == 1
    assert "concealed" not in ks


def test_joker_pair_bonus_chosen():
    r = score_win(ctx(hand("123M 456M 789P 123S"), jokers=2), HouseRules())
    ks = keys(r)
    assert ks.get("joker_pair") == 10


def test_flowers():
    E = 0
    it = {i.key: i.points for i in flower_items([K["RF1"], K["RF2"], K["RF3"], K["RF4"]], E)}
    assert it == {"four_red_flowers": 7}
    it = {i.key: i.points for i in flower_items([K["RF1"], K["BF1"]], E)}
    assert it == {"red_flower": 1, "seat_flower": 2}
    it = {i.key: i.points for i in flower_items([], E)}
    assert it == {"no_flowers": 2}


# ------------------------------------------------------------------ game flow
def build_wall(hands: dict[int, list[str]], rest_seed=0, indicator: str = "WD") -> list[int]:
    """Build a wall so that seats get the given hands (13 tiles; dealer 0 gets a 14th = first of
    'draws' list)."""
    pool = list(range(NUM_TILES))
    def take(code):
        k = K[code]
        for t in pool:
            if tile_kind(t) == k:
                pool.remove(t)
                return t
        raise ValueError(code)
    seats = {s: [take(c) for c in hands.get(s, [])] for s in range(4)}
    ind = take(indicator)
    rng = random.Random(rest_seed)
    # never put flowers in fillers to keep tests deterministic
    flowers = [t for t in pool if tile_kind(t) >= 34]
    pool = [t for t in pool if tile_kind(t) < 34]
    rng.shuffle(pool)
    for s in range(4):
        need = 14 if s == 0 else 13
        while len(seats[s]) < need:
            seats[s].append(pool.pop())
    order = []
    idx = {s: 0 for s in range(4)}
    for _ in range(13):
        for s in range(4):
            order.append(seats[s][idx[s]])
            idx[s] += 1
    order.append(seats[0][13])
    rest = pool + flowers
    tiles = order + rest
    # put indicator at its fixed position
    pos = 2 * (72 - 9)
    tiles.insert(pos, ind)
    assert len(tiles) == NUM_TILES
    return tiles


def test_chi_options_and_priority():
    # seat 0 discards 4M; seat 1 has 2M 3M 5M -> two chi options; seat 2 has 44M -> pong wins
    wall = build_wall({0: ["4M"], 1: ["2M", "3M", "5M"], 2: ["4M", "4M"]})
    g = Game(HouseRules(), wall_tiles=wall)
    t4 = next(t for t in g.players[0].hand if tile_kind(t) == K["4M"])
    g.submit(0, {"type": "discard", "tile": t4})
    assert g.phase == "claim"
    chis = [a for a in g.legal_actions(1) if a["type"] == "chi"]
    assert len(chis) >= 2
    assert any(a["type"] == "pong" for a in g.legal_actions(2))
    g.submit(1, chis[0])
    for s in g.awaiting():
        a = next(x for x in g.legal_actions(s) if x["type"] == ("pong" if s == 2 else "pass"))
        g.submit(s, a)
    assert g.current == 2 and g.players[2].melds[0].type == "pong"


def test_joker_discard_locked_and_burn():
    wall = build_wall({0: ["RD"]}, indicator="WD")  # joker = RD
    g = Game(HouseRules(), wall_tiles=wall)
    jt = next(t for t in g.players[0].hand if tile_kind(t) == K["RD"])
    with pytest.raises(IllegalAction):
        g.submit(0, {"type": "discard", "tile": jt})
    g2 = Game(HouseRules(kim_discard_rule="allow_deadhand"), wall_tiles=wall)
    g2.submit(0, {"type": "discard", "tile": jt})
    assert g2.players[0].discards[-1].burned
    assert g2.players[0].dead_hand
    assert g2.phase == "play" and g2.current == 1  # claims skipped


def test_full_random_games_terminate():
    from app.ai.heuristic import HeuristicBot

    bots = [HeuristicBot(lv, seed=i) for i, lv in enumerate(["easy", "normal", "hard", "normal"])]
    for seed in range(6):
        g = Game(HouseRules(min_points=0), seed=seed)
        steps = 0
        while g.phase != "ended":
            for s in g.awaiting():
                acts = g.legal_actions(s)
                if acts:
                    g.submit(s, bots[s].decide_sync(g, s, acts))
                    break
            steps += 1
            assert steps < 2000
        total = sum(len(p.hand) + sum(len(m.tiles) for m in p.melds) + len(p.flowers)
                    + len(p.discards) for p in g.players)
        assert total + g.wall.remaining + 1 == NUM_TILES or g.result["type"] == "win"


def _pong_then_fourth_discarded(rule_on: bool):
    """Seat 1 holds an exposed Pong; dealer (seat 0) discards the 4th tile of that kind."""
    for seed in range(1, 300):
        g = Game(HouseRules(added_kong_from_discard=rule_on, min_points=99), seed=seed)
        if g.phase != "play" or g.current != 0:
            continue
        p0, p1 = g.players[0], g.players[1]
        t0 = next((t for t in p0.hand if tile_kind(t) < 27 and not g.is_joker(t)), None)
        if t0 is None:
            continue
        k = tile_kind(t0)
        others = [t for t in range(k * 4, k * 4 + 4) if t != t0]
        if any(t in p0.hand for t in others):
            continue
        spare = [t for t in p1.hand if tile_kind(t) != k][:3]
        for t, s in zip(others, spare):  # swap the three into seat 1, the spares where they were
            p1.hand.remove(s)
            if t in p1.hand:
                p1.hand.remove(t)
                continue
            holder = next((pl.hand for pl in g.players if t in pl.hand), None)
            if holder is not None:
                holder[holder.index(t)] = s
            else:
                g.wall.tiles[g.wall.tiles.index(t)] = s
        for t in others:
            if t in p1.hand:
                p1.hand.remove(t)
        p1.melds.append(Meld("pong", k, sorted(others), from_seat=2))
        g.submit(0, {"type": "discard", "tile": t0})
        return g, k, t0
    raise AssertionError("no seed")


def test_added_kong_from_discard_house_rule():
    g, k, t0 = _pong_then_fourth_discarded(rule_on=True)
    assert g.phase == "claim"
    assert {"type": "kong", "tiles": [], "kong": "added"} in g.legal_actions(1)
    hand_before = len(g.players[1].hand)
    for s in g.awaiting():
        g.submit(s, {"type": "kong"} if s == 1 else {"type": "pass"})
    meld = next(m for m in g.players[1].melds if m.kind == k)
    assert meld.type == "kong" and len(meld.tiles) == 4 and t0 in meld.tiles and not meld.concealed
    assert g.current == 1 and len(g.players[1].hand) == hand_before + 1  # replacement tile drawn
    assert g.players[0].discards[-1].claimed


def test_added_kong_from_discard_off_by_default():
    assert HouseRules().added_kong_from_discard is False
    g, _, _ = _pong_then_fourth_discarded(rule_on=False)
    assert not any(a["type"] == "kong" for a in g.legal_actions(1)) if g.phase == "claim" else True


def test_weakest_win_still_scores_one_point():
    """A 'chicken hand' (open, mixed suits, 1 Joker, one off-seat black flower) is worth 1, never 0,
    so with min_points=0 a win always pays something (Joker +1 each, or No Joker +2)."""
    melds = [Meld("chow", K["1M"], [0, 4, 8], from_seat=3), Meld("pong", K["9P"], [68, 69, 70], from_seat=1)]
    ctx = WinContext(hand("456S 78S 22M"), 1, melds, [K["BF3"]], 0, 0, zimo=False)
    r = score_win(ctx, HouseRules(min_points=0))
    assert r.total == 1 and [(i.key, i.points) for i in r.items] == [("joker", 1)]
    ctx = WinContext(hand("456S 789S 22M"), 0, melds, [K["BF3"]], 0, 0, zimo=False)  # same, no Joker
    assert score_win(ctx, HouseRules(min_points=0)).total == 2


def test_instant_win_comes_first_and_stops():
    """4 concealed Jokers win 30 flat, even when the same tiles as a normal hand would score more."""
    for seed in range(200):
        g = Game(HouseRules(), seed=seed)
        jk = next(iter(g.jokers))
        if len(g.jokers) != 1 or jk >= 27 or g.phase != "play":
            continue
        suit = (jk // 9 + 1) % 3  # a suit that is not the Joker's
        seat = g.current
        p = g.players[seat]
        jokers = [t for t in range(jk * 4, jk * 4 + 4)]
        plain = [(suit * 9 + r) * 4 + 1 for r in range(9)] + [(suit * 9 + 4) * 4 + 2]  # 1-9 + a 5
        p.hand, p.flowers = jokers + plain, []
        normal = score_win(WinContext([tile_kind(t) for t in plain], 4, [], [], 0, 0, zimo=True), HouseRules())
        assert normal.total > 30  # Full Flush + Joker items: the normal scoring would beat 30
        res = g.evaluate_win(seat, None)
        assert res.instant == "four_jokers" and res.total == 30
        assert [(i.key, i.points) for i in res.items] == [("four_jokers", 30)]
        return
    raise AssertionError("no seed with a number-tile Joker")


def test_no_jokers_game():
    rules = HouseRules(use_jokers=False)
    g = Game(rules, seed=3)
    assert g.jokers == frozenset()
    assert g.view(0)["indicator"] is None
    assert all(e.get("indicator") is None for e in g.events if e["e"] == "deal")


def test_no_jokers_scoring_drops_no_joker_bonus():
    hand_kinds = hand("123M 456P 789S 234M 55S")
    with_j = score_win(ctx(hand_kinds), HouseRules())
    without = score_win(ctx(hand_kinds), HouseRules(use_jokers=False))
    keys = {i.key for i in without.items}
    assert "no_joker" in {i.key for i in with_j.items} and "no_joker" not in keys
    assert with_j.total - without.total == 2
    assert {i.key: i.points for i in without.items}["all_chows"] == 3  # without-Joker value


def test_no_jokers_reference_table():
    from app.engine.scoring import reference_table
    rows = reference_table(HouseRules(use_jokers=False))
    assert not any(r["section"] == "jokers" for r in rows)
    assert next(r for r in rows if r["key"] == "seven_pairs")["points"] == "+20"
