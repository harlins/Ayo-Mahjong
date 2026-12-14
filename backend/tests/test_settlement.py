from app.engine.game import Game
from app.engine.rules import HouseRules
from app.engine.settlement import settle


def _game(result, dealer=0):
    g = Game(HouseRules(), seed=1, dealer=dealer)
    g.phase = "ended"
    g.result = result
    return g


def _win(seat, pts, zimo, from_seat=None):
    return {"type": "win", "from_seat": from_seat, "tile": 0,
            "winners": [{"seat": seat, "zimo": zimo, "points": pts, "hand": [], "score": {}}]}


def test_default_is_orama():
    assert HouseRules().tournament_settlement == "orama"


def test_zero_sum_discard_only_discarder_pays():
    rules = HouseRules(tournament_settlement="zero_sum")
    st = settle(_game(_win(0, 26, False, from_seat=2)), rules)
    assert st["deltas"] == [156, 0, -156, 0]


def test_zero_sum_zimo_split_by_three_remainder_to_dealer():
    rules = HouseRules(tournament_settlement="zero_sum")
    st = settle(_game(_win(1, 5, True), dealer=0), rules)  # 40 = 14 + 13 + 13
    assert st["deltas"][1] == 40
    assert st["deltas"][0] == -14 and st["deltas"][2] == -13 and st["deltas"][3] == -13
    assert sum(st["deltas"]) == 0
    st = settle(_game(_win(0, 3, True), dealer=0), rules)  # 24 = 8 each
    assert st["deltas"] == [24, -8, -8, -8]


def test_orama_non_negative():
    rules = HouseRules(tournament_settlement="orama")
    st = settle(_game(_win(0, 26, False, from_seat=2)), rules)
    assert st["deltas"] == [156, 26, 0, 26]
    st = settle(_game(_win(1, 5, True)), rules)
    assert st["deltas"] == [0, 40, 0, 0]


def test_draw_nobody_pays():
    st = settle(_game({"type": "draw", "winners": [], "from_seat": None, "tile": None}), HouseRules())
    assert st["deltas"] == [0, 0, 0, 0]
