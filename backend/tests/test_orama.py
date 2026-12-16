"""PB ORAMA Poin 108 (ruleset orama108): the rulebook's own examples (BAB XI) and its special rules."""

from app.engine.game import Game
from app.engine.rules import HouseRules
from app.engine.scoring import Meld, WinContext, score_win
from app.engine.settlement import Match, settle
from app.engine.tiles import CODE_TO_KIND as K
from tests.test_engine import hand

ORAMA = HouseRules(ruleset="orama108")


def ctx(k, jokers=0, melds=None, flowers=None, seat=0, prev=0, **kw):
    return WinContext(k, jokers, melds or [], flowers if flowers is not None else [K["BF2"]], seat, prev, **kw)


def pts(res):
    return {i.key: i.points for i in res.items}


def test_example_1_zimo_all_triplets_is_10():
    # 4 Trio (+3), Menang Sendiri (+1), Trio Surat Merah (+2), Tanpa Joker (+2), Bunga Merah sesuai kursi (+1 +1)
    melds = [Meld("pong", K["5M"], [], from_seat=2)]
    res = score_win(ctx(hand("RDRDRD 333P 777S 55P"), melds=melds, flowers=[K["RF1"]], zimo=True), ORAMA)
    assert pts(res) == {"o_all_triplets": 3, "o_zimo": 1, "o_red_dragon": 2, "o_no_joker": 2,
                        "o_red_flower": 1, "o_seat_flower": 1}
    assert res.total == 10


def test_example_2_discard_mixed_flush_is_5():
    # Setengah Seragam (+3), Trio Surat Hijau (+1), 1 Joker (+1)
    melds = [Meld("chow", K["1M"], [], from_seat=3)]
    res = score_win(ctx(hand("345M GDGDGD 67M EE"), jokers=1, melds=melds), ORAMA)
    assert pts(res) == {"o_mixed_flush": 3, "o_other_dragon": 1, "o_joker": 1}
    assert res.total == 5


def test_example_3_direct_kong_points_for_the_discarder():
    # B wins 5 on C's discard; C holds a concealed kong: B 30, A and D 5 each, C +6 direct
    g = Game(ORAMA, seed=1)
    g.phase = "ended"
    g.players[2].melds.append(Meld("kong", K["9S"], [], concealed=True))
    g.result = {"type": "win", "from_seat": 2, "tile": 0,
                "winners": [{"seat": 1, "zimo": False, "points": 5, "hand": [], "score": {}}]}
    assert settle(g, ORAMA)["deltas"] == [5, 30, 6, 5]


def test_winner_kong_is_direct_not_multiplied_and_paid_on_draw():
    g = Game(ORAMA, seed=1)
    g.phase = "ended"
    g.players[1].melds.append(Meld("kong", K["9S"], [], concealed=False))
    g.result = {"type": "win", "from_seat": None, "tile": 0,
                "winners": [{"seat": 1, "zimo": True, "points": 6, "hand": [], "score": {}}]}
    assert settle(g, ORAMA)["deltas"] == [0, 6 * 8 + 3, 0, 0]
    g.result = {"type": "draw", "winners": [], "from_seat": None}
    assert settle(g, ORAMA)["deltas"] == [0, 3, 0, 0]


def test_kong_not_in_hand_score():
    melds = [Meld("kong", K["9S"], [], concealed=True)]
    res = score_win(ctx(hand("123M 456P 789P 55M"), melds=melds, zimo=True), ORAMA)
    assert "o_concealed_kong" not in pts(res) and "concealed_kong" not in pts(res)
    assert pts(res)["o_pure_wall"] == 3  # concealed kong keeps the hand closed; replaces #17/#18


def test_seven_pairs_without_joker_has_no_no_joker_bonus_and_no_pair_28():
    res = score_win(ctx(hand("22M 55M 88P 33S 99S EE NN")), ORAMA)
    p = pts(res)
    assert p["o_seven_pairs"] == 20 and "o_no_joker" not in p and "o_pair_28" not in p


def test_joker_pair_jokers_do_not_also_score_each():
    res = score_win(ctx(hand("123M 456P 789S 234S"), jokers=2, melds=[]), ORAMA)
    p = pts(res)
    assert p["o_joker_pair"] == 10 and "o_joker" not in p


def test_thirteen_orphans_with_a_joker():
    k = hand("19M 19P 19S") + [K[c] for c in ("E", "S", "W", "N", "RD", "GD")]  # White Dragon: the Joker
    res = score_win(ctx(k + [K["1M"]], jokers=1), ORAMA)
    assert pts(res)["o_thirteen_orphans"] == 30


def test_nine_gates():
    res = score_win(ctx(hand("1112345678999M") + [K["5M"]]), ORAMA)
    p = pts(res)
    assert p["o_nine_gates"] == 40 and p["o_all_flush"] == 25


def test_small_three_dragons_and_pair_28():
    res = score_win(ctx(hand("RDRDRD GDGDGD 123M 456P WDWD")), ORAMA)
    assert pts(res)["o_small_dragons"] == 3
    res = score_win(ctx(hand("123M 456P 789S 345S 88P")), ORAMA)
    assert pts(res)["o_pair_28"] == 1 and pts(res)["o_all_sequences"] == 2


def test_all_sequences_not_with_seat_wind_pair():
    res = score_win(ctx(hand("123M 456P 789S 345S EE"), seat=0), ORAMA)
    assert "o_all_sequences" not in pts(res)


def test_clean_needs_no_flowers_and_no_honors():
    assert "o_clean" in pts(score_win(ctx(hand("123M 456P 789S 345S 55P"), flowers=[]), ORAMA))
    assert "o_clean" not in pts(score_win(ctx(hand("123M 456P 789S 345S EE"), flowers=[]), ORAMA))


def test_orama_fixed_rules():
    r = HouseRules.from_dict({"ruleset": "orama108", "kim_discard_rule": "locked", "missed_win_lock": False,
                              "kong_paid_on_draw": False, "point_cap": 50})
    assert (r.kim_discard_rule, r.missed_win_lock, r.kong_paid_on_draw, r.point_cap) == \
        ("allow_deadhand", True, True, None)


def test_dealer_stays_after_winning_and_still_8_games():
    m = Match(HouseRules(ruleset="orama108"), seed=1)
    g = m.start_game()
    g.phase = "ended"
    g.result = {"type": "win", "from_seat": None, "tile": 0,
                "winners": [{"seat": 0, "zimo": True, "points": 5, "hand": [], "score": {}}]}
    m.finish_game()
    assert m.dealer == 0 and m.game_no == 1
    g = m.start_game()
    g.phase = "ended"
    g.result = {"type": "draw", "winners": [], "from_seat": None}
    m.finish_game()
    assert m.dealer == 1


def test_missed_win_locks_every_win_until_own_turn_done():
    g = Game(HouseRules(ruleset="orama108", use_jokers=False), seed=1)
    p = g.players[1]  # seat wind South: seat flower 2
    p.hand = [k * 4 for k in hand("123M 456P 789S 5P")]
    p.melds = [Meld("pong", K["RD"], [], from_seat=0)]
    p.flowers = [136 + K["RF1"] - 34, 136 + K["RF2"] - 34]  # red 2 + seat 1, Red Dragon 2 -> 5 points
    win = K["5P"] * 4 + 1
    opt = g._win_option(1, win)
    assert opt is not None and opt["enabled"] and opt["points"] == 5, opt
    p.win_locked = True  # passed a valid Win: locked until the end of the next own turn
    assert g._win_option(1, win)["reason"] == "missed_win"
