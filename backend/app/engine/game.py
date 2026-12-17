"""One hand (game) of Joker Mahjong Indonesia: the authoritative state machine.

Seats 0..3 in turn order (counter-clockwise): seat + 1 is the next player.
Seat wind = (seat - dealer) % 4, so the dealer is always East.

Phases
  play   the current seat holds 14 tiles (counting melds as 3) and must Discard, Kong or Win
  claim  a discard is on the table; seats with options answer (Win / Pong / Kong / Chi / Pass)
  rob    an added kong is pending; other seats may Win on that tile (Robbing the Kong) or Pass
  ended  the hand is over (see ``result``)
"""

from __future__ import annotations

import random
from dataclasses import dataclass, field
from typing import Any

from .joker import joker_kinds
from .rules import HouseRules
from .scoring import (
    Meld,
    ScoreResult,
    WinContext,
    instant_score,
    score_win,
)
from .tiles import NUM_PLAY_KINDS, is_flower, tile_kind
from .wall import Wall


class IllegalAction(Exception):
    pass


@dataclass
class Discard:
    tile: int
    burned: bool = False  # a discarded Joker: unclaimable
    claimed: bool = False

    def to_dict(self) -> dict:
        return {"tile": self.tile, "burned": self.burned, "claimed": self.claimed}


@dataclass
class Player:
    seat: int
    hand: list[int] = field(default_factory=list)
    melds: list[Meld] = field(default_factory=list)
    flowers: list[int] = field(default_factory=list)  # tile ids
    discards: list[Discard] = field(default_factory=list)
    dead_hand: bool = False
    locked_win_kinds: set[int] = field(default_factory=set)  # missed-win lock (kim_classic: per tile kind)
    win_locked: bool = False  # orama108 missed-win lock: no Win at all until this player's own turn is done
    has_claimed: bool = False


class Game:
    def __init__(
        self,
        rules: HouseRules | None = None,
        seed: int | None = None,
        dealer: int = 0,
        prevalent_wind: int = 0,
        wall_tiles: list[int] | None = None,
        auto_draw: bool = True,
    ):
        # auto_draw=False stops after each discard in phase "draw" so a UI can pause before the next
        # player draws; call continue_draw() to go on.
        self.auto_draw = auto_draw
        self.rules = rules or HouseRules()
        self.rng = random.Random(seed)
        self.dealer = dealer
        self.prevalent_wind = prevalent_wind
        self.wall = Wall(self.rng, wall_tiles)
        # no-Joker game: the indicator stays face down in the wall as a dead tile
        self.jokers = joker_kinds(self.wall.indicator_kind) if self.rules.use_jokers else frozenset()
        self.players = [Player(s) for s in range(4)]
        self.events: list[dict[str, Any]] = []
        self.phase = "deal"
        self.current = dealer
        self.can_self_win = False  # a Win from the hand is allowed (after a draw / at the start)
        self.drawn_tile: int | None = None
        self.from_tail = False
        self.replacement_kong = False  # the drawn tile is a Kong replacement (not a flower replacement)
        self.kong_chain = 0  # Kong replacements in a row since the last normal draw
        self.last_tile = False
        self.discard_count = 0
        self.claims_made = False
        self.first_go_around = True
        self.pending: dict[str, Any] | None = None  # claim / rob context
        self.responses: dict[int, dict] = {}
        self.result: dict[str, Any] | None = None
        self._deal()

    # ------------------------------------------------------------------ helpers
    def seat_wind(self, seat: int) -> int:
        return (seat - self.dealer) % 4

    def is_joker(self, tile_id: int) -> bool:
        return tile_kind(tile_id) in self.jokers

    def next_seat(self, seat: int) -> int:
        return (seat + 1) % 4

    def _emit(self, e: str, **kw: Any) -> None:
        self.events.append({"e": e, **kw})

    def _hand_split(self, tiles: list[int]) -> tuple[list[int], int]:
        kinds, jokers = [], 0
        for t in tiles:
            k = tile_kind(t)
            if k in self.jokers:
                jokers += 1
            else:
                kinds.append(k)
        return kinds, jokers

    def live_remaining(self) -> int:
        return self.wall.live_remaining

    # ------------------------------------------------------------------ deal & flowers
    def _deal(self) -> None:
        for _ in range(13):
            for s in range(4):
                self.players[(self.dealer + s) % 4].hand.append(self.wall.draw())
        self.players[self.dealer].hand.append(self.wall.draw())
        self._emit("deal", dealer=self.dealer,
                   indicator=self.wall.indicator_tile if self.rules.use_jokers else None)
        # initial flower exchange, dealer first, counter-clockwise, repeat until none left
        changed = True
        while changed:
            changed = False
            for i in range(4):
                p = self.players[(self.dealer + i) % 4]
                while True:
                    fl = [t for t in p.hand if is_flower(tile_kind(t)) and not self.is_joker(t)]
                    if not fl:
                        break
                    for t in fl:
                        p.hand.remove(t)
                        p.flowers.append(t)
                        self._emit("flower", seat=p.seat, tile=t)
                        if not self.wall.can_draw_tail():
                            self._end_draw()
                            return
                        p.hand.append(self.wall.draw_tail())
                        changed = True
        self.phase = "play"
        self.current = self.dealer
        self.can_self_win = True  # Heavenly Hand / instant wins for the dealer
        self.drawn_tile = None

    def _reveal_flowers_after_draw(self, seat: int, tile: int) -> int | None:
        """Handle a drawn flower: reveal and replace from the tail. Returns final tile or None."""
        p = self.players[seat]
        while is_flower(tile_kind(tile)) and not self.is_joker(tile):
            p.hand.remove(tile)
            p.flowers.append(tile)
            self._emit("flower", seat=seat, tile=tile)
            if not self.wall.can_draw_tail():
                return None
            tile = self.wall.draw_tail()
            p.hand.append(tile)
            self.from_tail = True
            self.replacement_kong = False
        return tile

    # ------------------------------------------------------------------ drawing
    def _draw_for(self, seat: int) -> None:
        if not self.wall.can_draw():
            self._end_draw()
            return
        self.current = seat
        p = self.players[seat]
        p.locked_win_kinds.clear()
        tile = self.wall.draw()
        p.hand.append(tile)
        self.from_tail = False
        self.replacement_kong = False
        self.kong_chain = 0
        self.last_tile = not self.wall.can_draw()
        self._emit("draw", seat=seat)
        final = self._reveal_flowers_after_draw(seat, tile)
        if final is None:
            self._end_draw()
            return
        self.drawn_tile = final
        self.can_self_win = True
        self.phase = "play"

    def _draw_replacement(self, seat: int) -> None:
        if not self.wall.can_draw_tail():
            self._end_draw()
            return
        p = self.players[seat]
        tile = self.wall.draw_tail()
        p.hand.append(tile)
        self.from_tail = True
        self.replacement_kong = True
        self.kong_chain += 1
        self.last_tile = False
        self._emit("draw", seat=seat, replacement=True)
        final = self._reveal_flowers_after_draw(seat, tile)
        if final is None:
            self._end_draw()
            return
        self.drawn_tile = final
        self.can_self_win = True
        self.current = seat
        self.phase = "play"

    # ------------------------------------------------------------------ win evaluation
    def evaluate_win(
        self, seat: int, extra_tile: int | None = None, *, robbing: bool = False
    ) -> ScoreResult | None:
        """Score the hand if it is complete. extra_tile: a claimed discard / robbed tile."""
        p = self.players[seat]
        tiles = p.hand + ([extra_tile] if extra_tile is not None else [])
        kinds, jokers = self._hand_split(tiles)
        if any(k >= NUM_PLAY_KINDS for k in kinds):
            return None  # a non-joker flower can never be in a winning hand
        zimo = extra_tile is None
        if zimo:
            fl_kinds = [tile_kind(t) for t in p.flowers]
            instant = None
            # MCR: flowers are just 1 point each; Hong Kong: only with the eight-flowers house rule
            if len(fl_kinds) == 8 and self.rules.ruleset != "mcr" and (
                    self.rules.ruleset != "hk" or self.rules.hk_flower_win):
                instant = "eight_flowers"
            elif jokers >= 4:
                instant = "four_jokers"
        else:
            instant = None
        win_tile = extra_tile if extra_tile is not None else self.drawn_tile
        ctx = WinContext(
            concealed_kinds=kinds,
            jokers=jokers,
            melds=p.melds,
            flowers=[tile_kind(t) for t in p.flowers],
            seat_wind=self.seat_wind(seat),
            prevalent_wind=self.prevalent_wind,
            zimo=zimo,
            replacement=zimo and self.from_tail,
            last_tile=zimo and self.last_tile and not self.from_tail,
            robbing_kong=robbing,
            heavenly=zimo and seat == self.dealer and self.discard_count == 0 and not self.claims_made
            and self.drawn_tile is None,
            earthly=(not zimo and not robbing and seat != self.dealer and self.discard_count == 1
                     and not self.claims_made),
            win_kind=tile_kind(win_tile) if win_tile is not None else None,
            win_visible=self._visible_copies(win_tile) if win_tile is not None else 0,
            last_discard=not zimo and not robbing and not self.wall.can_draw(),
            replacement_kong=zimo and self.from_tail and self.replacement_kong,
            kong_chain=self.kong_chain if zimo and self.from_tail else 0,
        )
        # instant wins come first and stop there: 8 Flowers = 20, else 4 concealed Jokers = 30.
        # Their fixed value replaces everything; the hand is never also scored as a normal hand.
        if instant:
            return instant_score(instant, self.rules)
        if 3 * len(p.melds) + len(kinds) + jokers != 14:
            return None
        return score_win(ctx, self.rules)

    def _visible_copies(self, tile: int) -> int:
        """Other copies of this tile's kind face up on the table: discards and exposed melds."""
        k = tile_kind(tile)
        n = 0
        for q in self.players:
            n += sum(1 for d in q.discards if not d.claimed and d.tile != tile and tile_kind(d.tile) == k)
            for m in q.melds:
                if m.type == "kong" and m.concealed:
                    continue
                n += sum(1 for t in m.tiles if t >= 0 and t != tile and tile_kind(t) == k)
        return n

    def _win_option(self, seat: int, extra_tile: int | None, robbing: bool = False) -> dict | None:
        res = self.evaluate_win(seat, extra_tile, robbing=robbing)
        if res is None:
            return None
        p = self.players[seat]
        reason = None
        if p.dead_hand:
            reason = "dead_hand"
        elif p.win_locked or (extra_tile is not None and tile_kind(extra_tile) in p.locked_win_kinds):
            reason = "missed_win"
        elif res.instant is None and res.qualifying < self.rules.min_points:
            reason = "not_enough_points"
        return {
            "type": "win",
            "points": res.qualifying,
            "min_points": self.rules.min_points,
            "enabled": reason is None,
            "reason": reason,
            "instant": res.instant,
        }

    # ------------------------------------------------------------------ legal actions
    def legal_actions(self, seat: int) -> list[dict]:
        if self.phase == "play":
            return self._play_actions(seat) if seat == self.current else []
        if self.phase in ("claim", "rob"):
            if seat in self.responses:
                return []
            return list(self.pending["options"].get(seat, []))  # type: ignore[index]
        return []

    def awaiting(self) -> list[int]:
        """Seats that must act now."""
        if self.phase == "play":
            return [self.current]
        if self.phase in ("claim", "rob"):
            return [s for s in self.pending["options"] if s not in self.responses]  # type: ignore[index]
        return []

    def _play_actions(self, seat: int) -> list[dict]:
        p = self.players[seat]
        acts: list[dict] = []
        if self.can_self_win:
            w = self._win_option(seat, None)
            if w:
                acts.append(w)
        # kongs (never with jokers)
        if self.wall.can_draw_tail():
            kinds = [tile_kind(t) for t in p.hand if not self.is_joker(t)]
            for k in sorted(set(kinds)):
                if k < NUM_PLAY_KINDS and kinds.count(k) == 4:
                    acts.append({"type": "kong", "kind": k, "kong": "concealed"})
            for m in p.melds:
                if m.type == "pong" and m.kind in kinds:
                    acts.append({"type": "kong", "kind": m.kind, "kong": "added"})
        # discards
        all_jokers = all(self.is_joker(t) for t in p.hand)
        rule = self.rules.kim_discard_rule
        for t in p.hand:
            if self.is_joker(t):
                if rule == "locked" and not all_jokers:
                    acts.append({"type": "discard", "tile": t, "joker": True, "enabled": False,
                                 "reason": "joker_locked"})
                    continue
                acts.append({"type": "discard", "tile": t, "joker": True, "enabled": True,
                             "confirm": rule != "locked"})
            else:
                acts.append({"type": "discard", "tile": t, "enabled": True})
        return acts

    def _claim_options(self, discarder: int, tile: int) -> dict[int, list[dict]]:
        k = tile_kind(tile)
        options: dict[int, list[dict]] = {}
        for off in (1, 2, 3):
            s = (discarder + off) % 4
            p = self.players[s]
            acts: list[dict] = []
            w = self._win_option(s, tile)
            if w:
                acts.append(w)
            same = [t for t in p.hand if tile_kind(t) == k and not self.is_joker(t)]
            if len(same) >= 2:
                acts.append({"type": "pong", "tiles": same[:2]})
            if len(same) >= 3 and self.wall.can_draw_tail():
                acts.append({"type": "kong", "tiles": same[:3]})
            if (self.rules.added_kong_from_discard and self.wall.can_draw_tail()
                    and any(m.type == "pong" and m.kind == k for m in p.melds)):
                acts.append({"type": "kong", "tiles": [], "kong": "added"})
            if off == 1 and k < 27:
                acts += self._chi_options(p, k)
            if acts:
                acts.append({"type": "pass"})
                options[s] = acts
        return options

    def _chi_options(self, p: Player, k: int) -> list[dict]:
        base = (k // 9) * 9
        r = k - base
        by_kind: dict[int, int] = {}
        for t in p.hand:
            if not self.is_joker(t):
                by_kind.setdefault(tile_kind(t), t)
        out = []
        for a, b in ((r - 2, r - 1), (r - 1, r + 1), (r + 1, r + 2)):
            if 0 <= a <= 8 and 0 <= b <= 8 and (base + a) in by_kind and (base + b) in by_kind:
                out.append({"type": "chi", "tiles": [by_kind[base + a], by_kind[base + b]],
                            "start": base + min(a, r)})
        return out

    # ------------------------------------------------------------------ applying actions
    def submit(self, seat: int, action: dict) -> None:
        if self.phase == "ended":
            raise IllegalAction("hand is over")
        if self.phase == "play":
            if seat != self.current:
                raise IllegalAction("not your turn")
            self._apply_play(seat, action)
        elif self.phase in ("claim", "rob"):
            self._apply_response(seat, action)
        else:
            raise IllegalAction(f"bad phase {self.phase}")

    def _match(self, seat: int, action: dict) -> dict:
        t = action.get("type")
        for a in self.legal_actions(seat):
            if a["type"] != t:
                continue
            if t == "discard" and a["tile"] != action.get("tile"):
                continue
            if t == "kong" and "kind" in a and a["kind"] != action.get("kind"):
                continue
            if t == "chi" and sorted(a["tiles"]) != sorted(action.get("tiles") or []):
                continue
            if not a.get("enabled", True):
                raise IllegalAction(a.get("reason") or "disabled")
            return a
        raise IllegalAction(f"illegal action {action}")

    def _apply_play(self, seat: int, action: dict) -> None:
        a = self._match(seat, action)
        p = self.players[seat]
        if a["type"] == "win":
            res = self.evaluate_win(seat, None)
            assert res is not None
            self._end_win([(seat, res)], from_seat=None, tile=self.drawn_tile)
            return
        if a["type"] == "kong":
            self._self_kong(seat, a)
            return
        # discard
        tile = a["tile"]
        p.hand.remove(tile)
        p.win_locked = False  # orama108: the lock lasts until the player's own turn is completed
        burned = self.is_joker(tile)
        if burned and self.rules.kim_discard_rule == "allow_deadhand":
            p.dead_hand = True
        d = Discard(tile, burned=burned)
        p.discards.append(d)
        self.discard_count += 1
        self.can_self_win = False
        self.drawn_tile = None
        self._emit("discard", seat=seat, tile=tile, burned=burned)
        if seat != self.dealer or self.discard_count > 1:
            pass
        if burned:
            self._advance_after(seat)
            return
        options = self._claim_options(seat, tile)
        if not options:
            self._advance_after(seat)
            return
        self.phase = "claim"
        self.pending = {"kind": "discard", "seat": seat, "tile": tile, "options": options}
        self.responses = {}

    def _self_kong(self, seat: int, a: dict) -> None:
        p = self.players[seat]
        k = a["kind"]
        if a["kong"] == "concealed":
            tiles = [t for t in p.hand if tile_kind(t) == k and not self.is_joker(t)][:4]
            for t in tiles:
                p.hand.remove(t)
            p.melds.append(Meld("kong", k, tiles, concealed=True))
            self._emit("kong", seat=seat, kind=k, kong="concealed", tiles=tiles)
            self.claims_made = True
            self._draw_replacement(seat)
            return
        # added kong: others may rob it first
        tile = next(t for t in p.hand if tile_kind(t) == k and not self.is_joker(t))
        options: dict[int, list[dict]] = {}
        for off in (1, 2, 3):
            s = (seat + off) % 4
            w = self._win_option(s, tile, robbing=True)
            if w:
                options[s] = [w, {"type": "pass"}]
        self._emit("kong_attempt", seat=seat, kind=k, tile=tile)
        if options:
            self.phase = "rob"
            self.pending = {"kind": "rob", "seat": seat, "tile": tile, "options": options}
            self.responses = {}
            return
        self._complete_added_kong(seat, tile)

    def _complete_added_kong(self, seat: int, tile: int) -> None:
        p = self.players[seat]
        k = tile_kind(tile)
        p.hand.remove(tile)
        meld = next(m for m in p.melds if m.type == "pong" and m.kind == k)
        meld.type = "kong"
        meld.added = True
        meld.tiles.append(tile)
        self._emit("kong", seat=seat, kind=k, kong="added", tiles=meld.tiles)
        self._draw_replacement(seat)

    def _apply_response(self, seat: int, action: dict) -> None:
        if seat not in self.pending["options"] or seat in self.responses:  # type: ignore[index]
            raise IllegalAction("no decision pending for this seat")
        a = self._match(seat, action)
        self.responses[seat] = {**a, **{k: v for k, v in action.items() if k == "tiles"}}
        if a["type"] == "pass":
            for o in self.pending["options"][seat]:  # type: ignore[index]
                if o["type"] == "win" and o.get("enabled") and self.rules.missed_win_lock:
                    if self.rules.orama:
                        self.players[seat].win_locked = True
                    else:
                        self.players[seat].locked_win_kinds.add(tile_kind(self.pending["tile"]))  # type: ignore[index]
        if len(self.responses) == len(self.pending["options"]):  # type: ignore[index]
            self._resolve()

    def _order_from(self, seat: int) -> list[int]:
        return [(seat + off) % 4 for off in (1, 2, 3)]

    def _resolve(self) -> None:
        pend = self.pending
        assert pend is not None
        src, tile = pend["seat"], pend["tile"]
        order = self._order_from(src)
        winners = [s for s in order if self.responses.get(s, {}).get("type") == "win"]
        if winners:
            if not self.rules.allow_multiple_winners:
                winners = winners[:1]
            robbing = pend["kind"] == "rob"
            results = []
            for s in winners:
                res = self.evaluate_win(s, tile, robbing=robbing)
                assert res is not None
                results.append((s, res))
            if robbing:
                self.players[src].hand.remove(tile)
            else:
                self.players[src].discards[-1].claimed = True
            self._end_win(results, from_seat=src, tile=tile)
            return
        if pend["kind"] == "rob":
            self.phase = "play"
            self.pending = None
            self.responses = {}
            self._complete_added_kong(src, tile)
            return
        for s in order:
            r = self.responses.get(s, {})
            if r.get("type") in ("pong", "kong"):
                self._claim_set(s, src, tile, r["type"], r["tiles"])
                return
        for s in order:
            r = self.responses.get(s, {})
            if r.get("type") == "chi":
                self._claim_set(s, src, tile, "chi", r["tiles"])
                return
        self.pending = None
        self.responses = {}
        self._advance_after(src)

    def _claim_set(self, seat: int, src: int, tile: int, typ: str, tiles: list[int]) -> None:
        p = self.players[seat]
        self.players[src].discards[-1].claimed = True
        self.kong_chain = 0  # a claim starts a new turn: earlier kong replacements were someone else's
        if typ == "kong" and not tiles:  # house rule: discard added to an exposed Pong
            meld = next(m for m in p.melds if m.type == "pong" and m.kind == tile_kind(tile))
            meld.type = "kong"
            meld.added = True
            meld.tiles.append(tile)
            p.has_claimed = True
            self.claims_made = True
            self.pending = None
            self.responses = {}
            self._emit("claim", seat=seat, from_seat=src, type="kong", tile=tile, tiles=meld.tiles, added=True)
            self.current = seat
            self.drawn_tile = None
            self.can_self_win = False
            self._draw_replacement(seat)
            return
        for t in tiles:
            p.hand.remove(t)
        all_tiles = sorted(tiles + [tile], key=tile_kind)
        if typ == "chi":
            meld = Meld("chow", tile_kind(all_tiles[0]), all_tiles, from_seat=src)
        elif typ == "pong":
            meld = Meld("pong", tile_kind(tile), all_tiles, from_seat=src)
        else:
            meld = Meld("kong", tile_kind(tile), all_tiles, from_seat=src)
        p.melds.append(meld)
        p.has_claimed = True
        self.claims_made = True
        self.pending = None
        self.responses = {}
        self._emit("claim", seat=seat, from_seat=src, type=typ, tile=tile, tiles=all_tiles)
        self.current = seat
        self.drawn_tile = None
        self.can_self_win = False
        if typ == "kong":
            self._draw_replacement(seat)
        else:
            self.phase = "play"

    def _advance_after(self, seat: int) -> None:
        self.pending = None
        self.responses = {}
        if self.auto_draw:
            self.phase = "play"
            self._draw_for(self.next_seat(seat))
        else:
            self.phase = "draw"
            self.current = self.next_seat(seat)

    def continue_draw(self) -> None:
        """Perform the pending normal draw (only when auto_draw is off)."""
        if self.phase != "draw":
            raise IllegalAction("no draw pending")
        self.phase = "play"
        self._draw_for(self.current)

    # ------------------------------------------------------------------ endings
    def _end_draw(self) -> None:
        self.phase = "ended"
        self.pending = None
        self.result = {"type": "draw", "winners": [], "from_seat": None, "tile": None}
        self._emit("draw_game")

    def _end_win(self, results: list[tuple[int, ScoreResult]], from_seat: int | None,
                 tile: int | None) -> None:
        self.phase = "ended"
        self.pending = None
        winners = []
        for s, res in results:
            winners.append({
                "seat": s,
                "zimo": from_seat is None,
                "score": res.to_dict(),
                "points": res.total,
                "hand": list(self.players[s].hand) + ([tile] if from_seat is not None and tile is not None else []),
            })
        self.result = {"type": "win", "winners": winners, "from_seat": from_seat, "tile": tile}
        self._emit("win", seats=[w["seat"] for w in winners], from_seat=from_seat, tile=tile)

    # ------------------------------------------------------------------ views
    def kong_melds(self, seat: int) -> list[Meld]:
        return [m for m in self.players[seat].melds if m.type == "kong"]

    def view(self, seat: int | None, reveal_all: bool = False) -> dict[str, Any]:
        """State as seen from ``seat`` (None = spectator)."""
        ended = self.phase == "ended"
        players = []
        for p in self.players:
            show = reveal_all or ended or p.seat == seat
            melds = []
            for m in p.melds:
                d = m.to_dict()
                if m.concealed and not (show or ended):
                    d["tiles"] = [m.tiles[0], -1, -1, m.tiles[3]]
                melds.append(d)
            players.append({
                "seat": p.seat,
                "wind": self.seat_wind(p.seat),
                "hand": sorted(p.hand, key=lambda t: (tile_kind(t), t)) if show else None,
                "hand_count": len(p.hand),
                "melds": melds,
                "flowers": list(p.flowers),
                "discards": [d.to_dict() for d in p.discards],
                "dead_hand": p.dead_hand,
            })
        pend = None
        if self.pending:
            pend = {"kind": self.pending["kind"], "seat": self.pending["seat"],
                    "tile": self.pending["tile"]}
        return {
            "phase": self.phase,
            "dealer": self.dealer,
            "prevalent_wind": self.prevalent_wind,
            "current": self.current,
            "live_remaining": self.wall.live_remaining,
            "indicator": self.wall.indicator_tile if self.rules.use_jokers else None,
            "joker_kinds": sorted(self.jokers),
            "players": players,
            "pending": pend,
            "drawn_tile": self.drawn_tile if seat == self.current else None,
            "actions": self.legal_actions(seat) if seat is not None else [],
            "awaiting": self.awaiting(),
            "result": self.result,
        }
