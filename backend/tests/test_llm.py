from app.ai import llm as llm_mod
from app.ai.llm import LLMBot, parse_choice
from app.engine.game import Game
from app.engine.rules import HouseRules


def test_parse_choice():
    assert parse_choice('{"choice": 2, "reason": "keeps the pair"}') == (2, "keeps the pair")
    assert parse_choice('blah "choice": 3 blah')[0] == 3
    assert parse_choice("nonsense") == (None, None)


async def test_llm_unreachable_falls_back(monkeypatch):
    monkeypatch.setattr(llm_mod.settings, "llm_base_url", "http://127.0.0.1:9/v1")
    monkeypatch.setattr(llm_mod.settings, "llm_timeout_s", 1.0)
    g = Game(HouseRules(), seed=5)
    bot = LLMBot(seed=1)
    acts = g.legal_actions(g.current)
    a = await bot.decide(g, g.current, acts)
    g.submit(g.current, a)  # the fallback action is legal
    assert bot.last_reason is None


async def test_llm_invalid_choice_falls_back(monkeypatch):
    async def fake_ask(self, prompt):
        return 99, "out of range"

    monkeypatch.setattr(LLMBot, "_ask", fake_ask)
    g = Game(HouseRules(), seed=6)
    bot = LLMBot(seed=1)
    seat = g.current
    a = await bot.decide(g, seat, g.legal_actions(seat))
    g.submit(seat, a)
