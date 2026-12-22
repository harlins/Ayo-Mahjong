from classic import ClassicRules as HouseRules

from app.engine.forecast import forecast
from app.engine.game import Game
from app.engine.rules import HouseRules as MainRules
from app.engine.scoring import Meld
from app.engine.tiles import CODE_TO_KIND as K


def _game_with(hand_codes: list[str], melds=(), flowers=()):
    """Seat 0 holds exactly these tiles; the Joker is a kind that none of them use."""
    for seed in range(300):
        g = Game(HouseRules(), seed=seed)
        kinds = {K[c] for c in hand_codes} | {m.kind for m in melds}
        if g.jokers & kinds or len(g.jokers) != 1:
            continue
        used: dict[int, int] = {}
        tiles = []
        for c in hand_codes:
            k = K[c]
            tiles.append(k * 4 + used.get(k, 0))
            used[k] = used.get(k, 0) + 1
        p = g.players[0]
        p.hand, p.melds, p.flowers = tiles, list(melds), [K[f] * 4 for f in flowers]
        return g
    raise AssertionError("no seed")


def test_now_counts_flowers_jokers_and_honour_pongs():
    melds = [Meld("pong", K["RD"], [], from_seat=1)]
    g = _game_with(["1M", "2M", "3M", "5P", "6P", "7P", "9S", "9S", "2S", "3S"], melds, ["RF1"])
    f = forecast(g, 0)
    keys = {i["key"]: i["points"] for i in f["items"]}
    assert keys["no_joker"] == 2 and keys["red_dragon"] == 2 and keys["red_flower"] == 1
    assert f["now"] == sum(keys.values())



def test_complete_hand_shows_the_win_buttons_points():
    # MCR, 6 of 8 points: the panel used to say 0 while the greyed Win button said 6
    g = Game(MainRules.from_dict({"ruleset": "mcr"}), wall_tiles=list(range(144)), dealer=0, prevalent_wind=0)
    t = lambda *codes: [K[c] * 4 for c in codes]
    p = g.players[0]
    p.hand = t("4M", "5M", "6M", "WD") + [K["WD"] * 4 + 1]
    p.melds = [Meld("chow", K[c], t(*run), from_seat=3) for c, run in
               (("7S", ("7S", "8S", "9S")), ("1M", ("1M", "2M", "3M")), ("4S", ("4S", "5S", "6S")))]
    p.flowers = t("BF1")
    g.phase, g.current, g.can_self_win, g.drawn_tile = "play", 0, True, K["WD"] * 4 + 1
    g.from_tail = g.last_tile = False
    win = next(a for a in g.legal_actions(0) if a["type"] == "win")
    f = forecast(g, 0)
    pts = {i["key"]: i["points"] for i in f["items"]}
    assert win["points"] == f["now"] == 6 and win["reason"] == "not_enough_points", (win, f)
    assert f["now"] == sum(pts.values()) - pts["m_flower"]
    g.can_self_win = False  # no Win on offer: back to what is sure already
    assert forecast(g, 0)["now"] == 0


def test_achieved_patterns_use_the_joker_column():
    # every tile one suit, no Joker: Full Flush at the without-Joker value (30), counted in "now"
    g = _game_with(["1P", "2P", "3P", "4P", "5P", "6P", "7P", "8P", "9P", "2P", "2P", "5P", "5P"])
    f = forecast(g, 0)
    pts = {i["key"]: i["points"] for i in f["items"]}
    assert pts["full_flush"] == 30 and "half_flush" not in pts and f["with_joker"] is False
    assert f["now"] == sum(pts.values())
    # one suit plus honours: Half Flush (10 without Joker); mixed suits: no flush at all
    assert {i["key"] for i in forecast(_game_with(["1P", "2P", "3P", "E", "E", "RD"]), 0)["items"]} >= {"half_flush"}
    mixed = {i["key"] for i in forecast(_game_with(["1M", "5M", "2P", "6P", "3S", "E", "RD"]), 0)["items"]}
    assert not mixed & {"full_flush", "half_flush", "all_honors", "all_pongs", "all_chows"}
