"""Headless bot-vs-bot simulator.

    python -m app.sim --games 200 --levels easy,normal,hard,normal --min-points 5

Checks invariants (tile conservation, termination, settlement) and reports wins per seat.
"""

from __future__ import annotations

import argparse
import time
from collections import Counter

from .ai.heuristic import HeuristicBot
from .engine.rules import HouseRules
from .engine.settlement import Match, settle
from .engine.tiles import NUM_TILES


def check_tiles(g) -> None:
    """Every one of the 144 tiles is in exactly one place."""
    seen: list[int] = [g.wall.indicator_tile]
    for p in g.players:
        seen += p.hand + p.flowers
        seen += [t for m in p.melds for t in m.tiles if t >= 0]
        seen += [d.tile for d in p.discards if not d.claimed]
    res = g.result
    if res and res["type"] == "win" and res["from_seat"] is not None:
        src = g.players[res["from_seat"]]
        if not (src.discards and src.discards[-1].tile == res["tile"]):
            seen.append(res["tile"])  # robbed kong tile left the konger's hand
        else:
            seen.append(res["tile"])  # claimed winning discard
    assert len(seen) == len(set(seen)), "duplicate tile"
    assert len(seen) + g.wall.remaining == NUM_TILES, (len(seen), g.wall.remaining)


def play_game(g, bots) -> int:
    steps = 0
    while g.phase != "ended":
        for s in g.awaiting():
            acts = g.legal_actions(s)
            if acts:
                g.submit(s, bots[s].decide_sync(g, s, acts))
                break
        steps += 1
        if steps > 3000:
            raise RuntimeError("game did not terminate")
    return steps


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--games", type=int, default=100)
    ap.add_argument("--levels", default="easy,normal,hard,normal")
    ap.add_argument("--min-points", type=int, default=5)
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--kong-from-discard", action="store_true", help="house rule: Jia Gang from a discard")
    ap.add_argument("--no-jokers", action="store_true", help="play without Jokers")
    ap.add_argument("--ruleset", default="orama108", choices=["kim_classic", "orama108", "hk", "mcr"])
    args = ap.parse_args()
    levels = args.levels.split(",")
    rules = HouseRules(min_points=args.min_points, added_kong_from_discard=args.kong_from_discard,
                       use_jokers=not args.no_jokers, ruleset=args.ruleset)
    rules.games_per_match = 10**9  # the ruleset sets 8 / 16; the simulator keeps going
    match = Match(rules, seed=args.seed)
    wins = Counter()
    zimo = 0
    draws = 0
    pts = Counter()
    t0 = time.time()
    for i in range(args.games):
        # rotate levels so each level plays every seat
        lv = levels[i % 4:] + levels[: i % 4]
        bots = [HeuristicBot(lv[s], seed=i * 4 + s) for s in range(4)]
        g = match.start_game()
        play_game(g, bots)
        check_tiles(g)
        st = settle(g, rules)
        if g.result["type"] == "draw":
            draws += 1
            # a draw moves no score, except kong points when they are paid on a draw (orama108 direct points)
            assert sum(st["deltas"]) == 0 or rules.kong_paid_on_draw
        for w in g.result["winners"]:
            wins[lv[w["seat"]]] += 1
            pts[lv[w["seat"]]] += w["points"]
            zimo += w["zimo"]
        match.finish_game()
    dt = time.time() - t0
    per_level = Counter(levels)
    print(f"{args.games} games in {dt:.1f}s ({dt / args.games * 1000:.0f} ms/game); draws={draws} zimo={zimo}")
    for lv in sorted(per_level):
        seats = per_level[lv] * args.games
        print(f"  {lv:7s} win rate per seat-game {wins[lv] / seats:.3f}  avg pts {pts[lv] / max(1, wins[lv]):.1f}")
    print("final scores", match.scores)


if __name__ == "__main__":
    main()
