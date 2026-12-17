"""Export parity fixtures for the TypeScript engine (frontend/src/engine/__tests__/parity.test.ts).

Usage: .venv/bin/python scripts/export_parity.py <hands> <games> <out.json>
Random scored hands, and whole bot games (normal/hard bots use no randomness) with every action.
"""
import json
import random
import sys

sys.path.insert(0, str(__import__('pathlib').Path(__file__).resolve().parents[1]))
from app.ai.heuristic import HeuristicBot
from app.engine.forecast import forecast
from app.engine.game import Game
from app.engine.rules import HouseRules
from app.engine.scoring import Meld, WinContext, score_win
from app.engine.settlement import settle

R = random.Random(7)
ORPH = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33]

def rules_for(rs):
    d = {"ruleset": rs}
    if rs == "hk":
        d.update(hk_seven_pairs=R.random() < .5, point_cap=R.choice([8, 10, 13]), min_points=R.choice([0, 3]))
    if rs == "kim_classic":
        d.update(use_jokers=R.random() < .8, point_cap=R.choice([None, 50, 108]))
    if rs == "orama108":
        d.update(use_jokers=R.random() < .8)
    return d

def rand_hand(rs, use_jokers):
    cnt = [0] * 34
    def take(k, n=1):
        if cnt[k] + n > 4: return False
        cnt[k] += n; return True
    shape = R.random()
    flush = R.random() < .3
    suit = R.randrange(3)
    def rk():
        if flush and R.random() < .85: return suit * 9 + R.randrange(9)
        return R.randrange(34)
    melds, conc = [], []
    if shape < .08:  # seven pairs
        ks = set()
        while len(ks) < 7: ks.add(rk())
        for k in ks: conc += [k, k]
    elif shape < .12:  # thirteen orphans
        conc = ORPH + [R.choice(ORPH)]
    else:
        nm = R.choice([0, 0, 1, 2, 3, 4])
        sets = []
        while len(sets) < 4:
            k = rk()
            t = R.random()
            if t < .45 and k < 27 and k % 9 <= 6:
                if all(cnt[k + i] < 4 for i in range(3)):
                    for i in range(3): cnt[k + i] += 1
                    sets.append(("chow", k))
            elif t < .9:
                if take(k, 3): sets.append(("pong", k))
            else:
                if take(k, 4): sets.append(("kong", k))
        while True:
            k = rk()
            if take(k, 2): break
        pair = k
        for i, (t, k) in enumerate(sets):
            if t == "kong" or i < nm:
                if t == "kong":
                    melds.append(Meld("kong", k, [k * 4 + j for j in range(4)], concealed=R.random() < .4))
                elif t == "chow":
                    melds.append(Meld("chow", k, [k * 4, (k + 1) * 4, (k + 2) * 4], from_seat=1))
                else:
                    melds.append(Meld("pong", k, [k * 4 + j for j in range(3)], from_seat=1))
            else:
                conc += [k, k + 1, k + 2] if t == "chow" else [k] * 3
        conc += [pair, pair]
    jokers = 0
    if use_jokers and R.random() < .5:
        jokers = R.choice([1, 1, 2, 3])
        for _ in range(jokers):
            if len(conc) > 0: conc.pop(R.randrange(len(conc)))
        jokers = 14 - len(conc) - 3 * len(melds)
    fl = R.sample(range(34, 42), R.choice([0, 0, 1, 2, 3, 4, 5]))
    if rs == "hk" and R.random() < .05: fl = list(range(34, 42))
    return conc, jokers, melds, fl

def scoring_cases(n):
    out = []
    for i in range(n):
        rs = R.choice(["kim_classic", "orama108", "hk", "mcr"])
        rd = rules_for(rs)
        rules = HouseRules.from_dict(rd)
        conc, jokers, melds, fl = rand_hand(rs, rules.use_jokers)
        zimo = R.random() < .4
        kw = {'zimo': zimo, 'replacement': zimo and R.random() < .15, 'last_tile': zimo and R.random() < .1,
                  'robbing_kong': (not zimo) and R.random() < .05, 'heavenly': R.random() < .02, 'earthly': R.random() < .02,
                  'win_kind': R.choice(conc) if conc and R.random() < .9 else None, 'win_visible': R.choice([0, 0, 1, 2, 3]),
                  'last_discard': (not zimo) and R.random() < .05}
        kw["replacement_kong"] = kw["replacement"] and R.random() < .7
        kw["kong_chain"] = (R.choice([1, 2]) if kw["replacement_kong"] else 0)
        ctx = WinContext(list(conc), jokers, melds, fl, R.randrange(4), R.randrange(4), **kw)
        res = score_win(ctx, rules)
        out.append({"rules": rd, "ctx": {**{k: v for k, v in ctx.__dict__.items() if k != "melds"},
                    "melds": [m.to_dict() for m in melds]},
                    "result": None if res is None else {"total": res.total, "min_total": res.qualifying,
                    "items": sorted([i.key, i.points, i.count] for i in res.items), "capped": res.capped}})
    return out

def game_cases(n):
    out = []
    for i in range(n):
        rs = ["kim_classic", "orama108", "hk", "mcr"][i % 4]
        rd = rules_for(rs)
        rd["match_mode"] = "gambling" if i % 3 == 0 else "tournament"
        rules = HouseRules.from_dict(rd)
        wall = list(range(144)); R.shuffle(wall)
        dealer = R.randrange(4); pw = R.randrange(4)
        g = Game(rules, wall_tiles=list(wall), dealer=dealer, prevalent_wind=pw)
        levels = [R.choice(["normal", "hard"]) for _ in range(4)]
        bots = [HeuristicBot(l) for l in levels]
        actions = []
        fcs = []
        steps = 0
        while g.phase != "ended" and steps < 2000:
            steps += 1
            for s in list(g.awaiting()):
                if g.phase == "ended" or s not in g.awaiting(): continue
                a = bots[s].decide_sync(g, s, g.legal_actions(s))
                actions.append([s, a])
                g.submit(s, a)
            if len(actions) % 7 == 0 and g.phase != "ended":
                fcs.append([len(actions), forecast(g, 0)])
        st = settle(g, rules, balances=[10000] * 4 if rules.match_mode == "gambling" else None)
        out.append({"rules": rd, "wall": wall, "dealer": dealer, "prevalent_wind": pw, "levels": levels,
                    "actions": actions, "forecasts": fcs, "result": g.result, "settle": st,
                    "events": len(g.events)})
    return out

with open(sys.argv[3], "w") as f:
    json.dump({"scoring": scoring_cases(int(sys.argv[1])), "games": game_cases(int(sys.argv[2]))}, f,
              separators=(",", ":"))
