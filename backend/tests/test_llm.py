import json

from classic import ClassicRules as HouseRules

from app.ai import llm as llm_mod
from app.ai.heuristic import HeuristicBot, Plan
from app.ai.llm import LLMBot, parse_plan
from app.engine.game import Game
from app.engine.tiles import CODE_TO_KIND as K


def test_parse_plan_validates_strictly():
    hand = [K["RD"], K["RD"], K["5P"], K["6P"], K["9S"]]
    p = parse_plan('{"target": "half_flush", "suit": "Dots", "mode": "attack", '
                   '"keep": ["RD", "5P", "1M", "XX"], "reason": "many dots"}', hand)
    assert p == Plan("half_flush", 1, "attack", {K["RD"], K["5P"]}, "many dots")  # 1M not held, XX unknown
    assert parse_plan('{"target": "full_flush", "suit": "stars"}', hand) is None  # flush needs a real suit
    assert parse_plan('{"target": "win_everything"}', hand) is None
    assert parse_plan("not json at all", hand) is None
    assert parse_plan('sure! {"target": "all_pongs", "mode": "sideways"}', hand).mode == "attack"


def _opponent_hands_swapped(g: Game, seat: int) -> None:
    """Give every opponent different concealed tiles (from the wall), keeping hand sizes."""
    for o in g.players:
        if o.seat == seat:
            continue
        n = len(o.hand)
        fresh = [t for t in g.wall.tiles if t not in o.hand][:n]
        for old, new in zip(list(o.hand), fresh):
            g.wall.tiles[g.wall.tiles.index(new)] = old
        o.hand = fresh


def test_prompt_never_shows_opponents_concealed_tiles():
    g = Game(HouseRules(), seed=11)
    bot = LLMBot(seed=1)
    for seat in range(4):
        before = bot.state_text(g, seat) + bot.hand_summary(g, seat)
        _opponent_hands_swapped(g, seat)
        after = bot.state_text(g, seat) + bot.hand_summary(g, seat)
        assert before == after, f"seat {seat}'s prompt changed when only opponents' hidden tiles changed"


async def test_llm_unreachable_falls_back(monkeypatch):
    monkeypatch.setattr(llm_mod.settings, "llm_base_url", "http://127.0.0.1:9/v1")
    monkeypatch.setattr(llm_mod.settings, "llm_timeout_s", 1.0)
    g = Game(HouseRules(), seed=5)
    bot = LLMBot(seed=1)
    acts = g.legal_actions(g.current)
    a = await bot.decide(g, g.current, acts)
    g.submit(g.current, a)  # the fallback action is legal
    assert bot.plan is None and bot.last_reason is None


async def test_bad_plan_keeps_hard_play(monkeypatch):
    async def fake_ask(self, prompt):
        return '{"target": "nonsense"}'

    monkeypatch.setattr(LLMBot, "_ask", fake_ask)
    g = Game(HouseRules(), seed=6)
    bot = LLMBot(seed=1)
    seat = g.current
    a = await bot.decide(g, seat, g.legal_actions(seat))
    assert a == HeuristicBot("hard", seed=1).decide_sync(g, seat, g.legal_actions(seat))
    g.submit(seat, a)


async def test_strategist_asks_only_at_decision_points(monkeypatch):
    asked: list[str] = []

    async def fake_ask(self, prompt):
        asked.append(prompt)
        return json.dumps({"target": "speed", "suit": None, "mode": "attack", "keep": [], "reason": "fast"})

    monkeypatch.setattr(LLMBot, "_ask", fake_ask)
    g = Game(HouseRules(), seed=8)
    llm_seat = 1
    bots = {s: HeuristicBot("hard", seed=s) for s in range(4)}
    bot = LLMBot(seed=1)
    decisions = 0
    while g.phase != "ended":
        s = next(x for x in g.awaiting() if g.legal_actions(x))
        acts = g.legal_actions(s)
        if s == llm_seat:
            decisions += 1
            a = await bot.decide(g, s, acts)
        else:
            a = bots[s].decide_sync(g, s, acts)
        g.submit(s, a)
    assert asked, "the strategist was never asked"
    assert bot.calls == len(asked) <= max(2, decisions // 2), (bot.calls, decisions)
    assert bot.plan is not None and bot.plan.target == "speed"
