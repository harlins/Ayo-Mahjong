"""Hong Kong (faan) and Chinese Official MCR (81 fan) point tables."""

from app.engine.game import Game
from app.engine.rules import HouseRules
from app.engine.scoring import Meld, WinContext, score_win
from app.engine.scoring_hk import hk_base_points
from app.engine.settlement import settle
from app.engine.tiles import CODE_TO_KIND as K


def kinds(s: str) -> list[int]:
    out: list[int] = []
    for tok in s.split():
        if tok[-1] in "MPS" and tok[:-1].isdigit():
            out += [K[d + tok[-1]] for d in tok[:-1]]
        else:
            out.append(K[tok])
    return out


def meld(t: str, s: str, concealed: bool = False) -> Meld:
    return Meld(t, min(kinds(s)), [], concealed=concealed)


def win(ruleset: str, hand: str, tile: str, melds=(), zimo=False, rules: HouseRules | None = None, **kw):
    ks = kinds(hand) + kinds(tile)
    ctx = WinContext(ks, 0, list(melds), kw.pop("flowers", []), kw.pop("seat", 0), kw.pop("prev", 0),
                     zimo=zimo, win_kind=ks[-1], **kw)
    return score_win(ctx, rules or HouseRules(ruleset=ruleset))


def keys(res) -> dict[str, int]:
    return {i.key: i.points for i in res.items}


# ------------------------------------------------------------------ rules


def test_hk_and_mcr_fix_their_table_rules():
    hk = HouseRules.from_dict({"ruleset": "hk", "use_jokers": True, "min_points": 3, "point_cap": 50})
    assert not hk.use_jokers and hk.min_points == 3 and hk.point_cap == 10 and hk.games_per_match == 8
    assert hk.dealer_stays_on_win
    mcr = HouseRules.from_dict({"ruleset": "mcr", "use_jokers": True, "min_points": 3, "allow_multiple_winners": True})
    assert not mcr.use_jokers and mcr.min_points == 8 and mcr.point_cap is None
    assert mcr.games_per_match == 16 and not mcr.allow_multiple_winners and not mcr.dealer_stays_on_win
    g = Game(HouseRules(ruleset="mcr"), seed=3)
    assert g.jokers == frozenset() and g.view(0)["indicator"] is None


# ------------------------------------------------------------------ Hong Kong


def test_hk_faan_table():
    assert [hk_base_points(f) for f in (0, 3, 5, 8, 10, 13)] == [1, 8, 24, 64, 128, 384]
    assert [hk_base_points(f, "full") for f in (3, 5, 10)] == [8, 32, 1024]


def test_hk_common_hand_concealed_self_drawn():
    r = win("hk", "234M 567M 345P 678S 9S", "9S", zimo=True)
    assert keys(r) == {"h_common": 1, "h_zimo": 1, "h_concealed": 1, "h_no_flowers": 1}
    assert r.total == 4


def test_hk_mixed_suit_with_dragon_and_flowers():
    r = win("hk", "123M 456M RD RD RD 789M 1M", "1M", melds=(), flowers=[K["RF1"], K["BF2"]], seat=0)
    # 混一色 3, dragon 1, concealed 1, own flower (seat 1 = East) 1; no Self-Drawn on a discard
    assert keys(r) == {"h_mixed_suit": 3, "h_dragon": 1, "h_concealed": 1, "h_seat_flower": 1}


def test_hk_limit_hands_add_only_win_conditions():
    # a limit hand keeps how it was won (self-drawn, concealed) but no wind / dragon / flower faan
    r = win("hk", "RD RD RD GD GD GD WD WD WD E E E N", "N", zimo=True, flowers=[K["RF1"]])
    assert keys(r) == {"h_all_honors": 10, "h_zimo": 1, "h_concealed": 1} and r.total == 10 and r.capped
    cap13 = HouseRules(ruleset="hk", point_cap=13)
    r = win("hk", "RD RD RD GD GD GD WD WD WD E E E N", "N", zimo=True, rules=cap13)
    assert r.total == 12
    # thirteen orphans is concealed by definition: no Concealed Hand on top
    r = win("hk", "19M 19P 19S E S W N RD GD WD", "1M", zimo=True)
    assert keys(r) == {"h_thirteen_orphans": 13, "h_zimo": 1} and r.total == 10 and r.capped
    r = win("hk", "19M 19P 19S E S W N RD GD WD", "1M", rules=cap13)
    assert r.total == 13


def test_hk_seven_pairs_is_a_house_rule():
    assert win("hk", "11M 33M 55P 77P 99S 22S E", "E") is None
    on = HouseRules(ruleset="hk", hk_seven_pairs=True)
    assert keys(win("hk", "11M 33M 55P 77P 99S 22S E", "E", rules=on))["h_seven_pairs"] == 4
    from app.engine.scoring_hk import hk_reference
    assert "h_seven_pairs" not in {r["key"] for r in hk_reference(HouseRules(ruleset="hk"))}
    assert "h_eight_flowers" not in {r["key"] for r in hk_reference(HouseRules(ruleset="hk"))}
    assert {"h_seven_pairs", "h_eight_flowers"} <= {r["key"] for r in hk_reference(
        HouseRules(ruleset="hk", hk_seven_pairs=True, hk_flower_win=True))}


def test_hk_win_by_double_kong():
    r = win("hk", "234M 567M 345P 678S 9S", "9S", zimo=True, replacement=True, replacement_kong=True, kong_chain=2)
    assert keys(r)["h_double_kong"] == 8 and "h_kong_win" not in keys(r) and "h_zimo" not in keys(r)
    r = win("hk", "234M 567M 345P 678S 9S", "9S", zimo=True, replacement=True, replacement_kong=True, kong_chain=1)
    assert keys(r)["h_kong_win"] == 2


def test_hk_win_on_flower_replacement_has_its_own_name():
    r = win("hk", "234M 567M 345P 678S 9S", "9S", zimo=True, replacement=True)
    assert keys(r)["h_flower_win"] == 2 and "h_kong_win" not in keys(r) and "h_zimo" not in keys(r)
    # two kongs earlier, then a flower's replacement: not a Double Kong
    r = win("hk", "234M 567M 345P 678S 9S", "9S", zimo=True, replacement=True, kong_chain=2)
    assert "h_flower_win" in keys(r) and "h_double_kong" not in keys(r)


def test_hk_small_dragons_include_their_pongs():
    r = win("hk", "RD RD RD GD GD GD WD 123M 456M", "WD")
    assert "h_small_dragons" in keys(r) and "h_dragon" not in keys(r)


def test_hk_settlement_full_and_half_shooter():
    def game(rules: HouseRules, zimo: bool) -> Game:
        g = Game(rules, seed=1)
        g.result = {"type": "win", "from_seat": None if zimo else 2, "tile": 0,
                    "winners": [{"seat": 0, "zimo": zimo, "points": 3, "hand": [], "score": {}}]}
        return g

    full = HouseRules(ruleset="hk")
    assert settle(game(full, False), full)["deltas"] == [8, 0, -8, 0]
    assert settle(game(full, True), full)["deltas"] == [12, -4, -4, -4]
    half = HouseRules(ruleset="hk", hk_discard_pays="half")
    assert settle(game(half, False), half)["deltas"] == [8, -2, -4, -2]
    gamb = HouseRules(ruleset="hk", match_mode="gambling", rate=100)
    st = settle(game(gamb, False), gamb, balances=[10000] * 4)
    assert st["deltas"] == [800, 0, -800, 0] and st["lines"][0]["calc"] == "8 × 100"


# ------------------------------------------------------------------ MCR


def test_mcr_chicken_hand():
    r = win("mcr", "234P 67S W W", "8S", melds=[meld("chow", "123M"), meld("pong", "555P")])
    assert keys(r) == {"m_chicken_hand": 8}


def test_mcr_mixed_triple_chow_and_waits():
    r = win("mcr", "123M 123P 123S 789M 5S", "5S")
    assert keys(r) == {"m_mixed_triple_chow": 8, "m_all_chows": 2, "m_concealed_hand": 2, "m_single_wait": 1,
                       "m_two_terminal_chows": 1}
    r = win("mcr", "123M 456P 789S 13M 55S", "2M")
    assert keys(r)["m_closed_wait"] == 1 and keys(r)["m_mixed_straight"] == 8


def test_mcr_account_once_pure_straight_no_short_straight():
    r = win("mcr", "123M 456M 789M 234P 5P", "5P")
    k = keys(r)
    assert k["m_pure_straight"] == 16 and "m_short_straight" not in k and "m_two_terminal_chows" not in k


def test_mcr_special_shapes():
    assert keys(win("mcr", "19M 19P 19S E S W N RD GD WD", "1M", zimo=True)) == {
        "m_thirteen_orphans": 88, "m_fully_concealed": 4}
    assert keys(win("mcr", "1112345678999M", "5M", zimo=True)) == {"m_nine_gates": 88, "m_fully_concealed": 4}
    assert keys(win("mcr", "147M 258P 369S 234M E", "E"))["m_knitted_straight"] == 12
    assert keys(win("mcr", "147M 25P 369S E S W N RD", "GD")) == {"m_lesser_honors_knitted": 12}
    assert keys(win("mcr", "11M 33M 55P 77P 99S 22S E", "E")) == {"m_seven_pairs": 24}
    assert keys(win("mcr", "1122334455667M", "7M")) == {"m_seven_shifted_pairs": 88}


def test_mcr_four_concealed_pungs_and_winds():
    r = win("mcr", "111M 555M E E E 99M N N", "N", zimo=True)
    assert keys(r) == {"m_four_concealed_pungs": 64, "m_half_flush": 6, "m_fully_concealed": 4,
                       "m_prevalent_wind": 2, "m_seat_wind": 2, "m_pung_terminals_honors": 2}


def test_mcr_flowers_do_not_count_toward_the_minimum():
    r = win("mcr", "234P 67S W W", "8S", melds=[meld("chow", "123M"), meld("pong", "555P")],
            flowers=[K["RF1"], K["RF2"]])
    assert r.total == 10 and r.qualifying == 8
    r = win("mcr", "123M 456P 789S 13M 55S", "2M", melds=(), flowers=[K["RF1"]] * 3)
    assert r.qualifying == r.total - 3


def test_mcr_settlement_eight_plus_points():
    rules = HouseRules(ruleset="mcr")
    g = Game(rules, seed=1)
    g.result = {"type": "win", "from_seat": 3, "tile": 0,
                "winners": [{"seat": 1, "zimo": False, "points": 12, "hand": [], "score": {}}]}
    assert settle(g, rules)["deltas"] == [-8, 36, -8, -20]
    g.result["winners"][0]["zimo"] = True
    g.result["from_seat"] = None
    assert settle(g, rules)["deltas"] == [-20, 60, -20, -20]


def test_hk_flowers_do_not_count_toward_the_minimum():
    # 花不計起糊: common hand 1 + own flower 1 + concealed 1 = 3 faan paid, but only 2 count toward the minimum
    r = win("hk", "123M 456M 789P 234S 5S", "5S", flowers=[K["RF1"]], seat=0)
    assert r.total == 3 and keys(r)["h_seat_flower"] == 1
    assert r.qualifying == 2
    r = win("hk", "123M 456M 789P 234S 5S", "5S")  # No Flowers is a flower faan too
    assert keys(r)["h_no_flowers"] == 1 and r.qualifying == r.total - 1
