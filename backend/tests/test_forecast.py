from app.engine.forecast import forecast
from app.engine.game import Game
from app.engine.rules import HouseRules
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


def test_flush_patterns_and_waits():
    # one suit only, one tile from a win: Full Flush is on track and each winning tile has its points
    g = _game_with(["1P", "2P", "3P", "4P", "5P", "6P", "7P", "8P", "9P", "2P", "2P", "5P", "5P"])
    f = forecast(g, 0)
    pats = {p["key"] for p in f["patterns"]}
    assert "full_flush" in pats and "half_flush" not in pats and "all_honors" not in pats
    waits = {w["kind"]: w["points"] for w in f["waits"]}
    assert K["2P"] in waits and K["5P"] in waits and all(v >= 30 for v in waits.values())


def test_mixed_suits_have_no_flush_and_no_waits():
    g = _game_with(["1M", "5M", "9M", "2P", "6P", "9P", "3S", "7S", "E", "S", "W", "N", "RD"])
    f = forecast(g, 0)
    pats = {p["key"] for p in f["patterns"]}
    assert not pats & {"full_flush", "half_flush", "all_honors", "all_pongs", "all_chows"}
    assert f["waits"] == []
