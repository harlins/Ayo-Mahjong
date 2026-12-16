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


def test_gambling_zimo_each_pays_points_times_rate():
    rules = HouseRules(match_mode="gambling", rate=50)
    st = settle(_game(_win(1, 7, True)), rules, balances=[10000] * 4)
    assert st["deltas"] == [-350, 1050, -350, -350]


def test_gambling_discard_discarder_pays_three_times():
    rules = HouseRules(match_mode="gambling", rate=50)
    st = settle(_game(_win(0, 7, False, from_seat=2)), rules, balances=[10000] * 4)
    assert st["deltas"] == [1050, 0, -1050, 0]


def test_gambling_payer_cannot_go_below_zero():
    rules = HouseRules(match_mode="gambling", rate=50)
    st = settle(_game(_win(0, 10, False, from_seat=3)), rules, balances=[10000, 10000, 10000, 600])
    assert st["deltas"] == [600, 0, 0, -600]


def test_casual_is_renamed_gambling():
    assert HouseRules.from_dict({"match_mode": "casual"}).match_mode == "gambling"
    assert HouseRules().rate == 100


def test_gambling_only_winner_gains_unless_kong_pay_on():
    from app.engine.scoring import Meld
    g = _game(_win(1, 6, True))
    g.players[2].melds.append(Meld("kong", 5, [20, 21, 22, 23], from_seat=0))
    off = settle(g, HouseRules(match_mode="gambling", rate=50), balances=[10000] * 4)
    assert off["deltas"] == [-300, 900, -300, -300]
    on = settle(g, HouseRules(match_mode="gambling", rate=50, gambling_kong_pay=True), balances=[10000] * 4)
    assert on["deltas"] == [-450, 750, 150, -450]


def test_ruleset_defaults_to_kim_classic():
    assert HouseRules().ruleset == "kim_classic"
    assert HouseRules.from_dict({"ruleset": "nope"}).ruleset == "kim_classic"
    assert HouseRules.from_dict({"ruleset": "orama108"}).ruleset == "orama108"
    assert HouseRules.from_dict({}).to_dict()["ruleset"] == "kim_classic"
