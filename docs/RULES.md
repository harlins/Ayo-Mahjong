# Joker Mahjong Indonesia — rules as implemented

Source of truth: *Rulebook & Spesifikasi Game: Mahjong Indonesia (Mahjong KIM / Standar PB ORAMA)*.
Its point table is shown in the game as **Mahjong KIM (classic)** (`ruleset: kim_classic`). Despite the title,
it does not match the official PB ORAMA "Peraturan Poin 108" (2026), whose table differs a lot (e.g. Half Flush
+3, Full Flush 15/25, extra patterns such as 13 Orphans and 9 Gates). The same classic values appear in
community write-ups of "Mahjong KIM"; PB ORAMA itself was only founded in Nov 2026. A separate
`orama108` point table will be added once the official rulebook is received.
Where the rulebook is silent, normal Chinese / Hong Kong mahjong practice is used. Where research of the
official PB ORAMA "Peraturan Poin 108" (2026 Championship) helped settle an ambiguity, that is noted.
In the game UI the rulebook's "KIM" is called **Joker**, and actions are labelled Chi / Pong / Kong / Win / Skip.

## Tiles (144)
Characters (Wan), Dots (Tong), Bamboo (Tiao) 1–9 ×4; winds E S W N ×4; dragons Red, Green, White ×4;
4 red flowers (1–4, seasons) and 4 black flowers (1–4, plants). Every tile face carries an Arabic index.

## Wall, Joker indicator, tail
- 72 stacks of 2. Normal draws come from the front; replacement draws (flowers, kongs) come from the tail,
  top tile of each stack first.
- The **Joker indicator** is the top tile of the 9th stack from the tail. It stays face-up, is never drawn, and
  tail draws skip it.
- The Joker is the next tile in sequence: 9 → 1 in the same suit; E → S → W → N → E; Red → Green → White → Red.
  A red-flower indicator makes all 4 black flowers Jokers, and vice versa.
- 16 tiles + the indicator are kept back. When a normal draw is needed and only those remain, the hand is a
  **draw (Huang Zhuang) and nobody pays** (user rule). House rule `kong_paid_on_draw` (off) restores the
  rulebook §6A behaviour of still paying kong points on a draw.

## Turn flow
1. Deal: dealer 14 tiles, others 13. Seat winds rotate with the dealer (the dealer is always East).
2. Flower exchange: starting with the dealer, counter-clockwise, every non-Joker flower is revealed and replaced
   from the tail, repeated until nobody holds one. A Joker flower stays in the hand.
3. Turn: draw → a flower is revealed automatically and replaced → Win, Kong or Discard.
4. A discard opens claims. Priority **Win > Pong/Kong > Chi**. Chi only for the next player. If two players
   Win on one tile, the nearest counter-clockwise from the discarder wins (unless *multiple winners* is on).
5. After Pong/Chi the claimer discards; after any Kong the player draws a replacement from the tail.
6. **Added Kong** (Pong + 4th tile) can be robbed: other players may Win on that tile first (Robbing the Kong).
   Concealed Kongs cannot be robbed and are shown with the two middle tiles face-down.
   By default the 4th tile for an Added Kong must be self-drawn. House rule `added_kong_from_discard`
   (off by default) also lets a player with an exposed Pong claim the 4th tile from anyone's discard
   (same priority as Pong/Kong, below Win). It scores as an exposed Kong (+3), the player draws a
   replacement tile, and it cannot be robbed (the tile was a discard, so others could already Win on it).

## Jokers
- House rule `use_jokers` (default on). Off = a game without wild tiles: the indicator stays face down in the
  wall as a dead tile, nothing is a Joker, the Joker card shows "No Jokers", patterns score their without-Joker
  value, and the "No Joker" +2 item is not given (every hand would have it). The Joker items and the
  "Discarding a Joker" rule are hidden.
- Wild **only when declaring a Win** (sets, pair, seven pairs). Never used to Chi/Pong/Kong, and never part of
  a declared Kong.
- Discarding a Joker (`kim_discard_rule`):
  - `locked` (default): not allowed. The tile shows a lock and the server rejects it. Exception: a hand made
    only of Jokers may discard one.
  - `allow_burn`: allowed after confirmation. The tile is burned (unclaimable) and the claim phase is skipped.
  - `allow_deadhand`: as above, and the player becomes **Dead Hand** (plays on but cannot Win).

## Winning
- 4 sets + 1 pair, or Seven Pairs (concealed only; 4 identical tiles may count as two pairs).
- Instant wins on your own turn: **8 flowers**, or **4 Jokers** in hand. They are checked first, in that
  order (8 flowers = 20, else 4 Jokers = 30); the fixed value is the whole score and the hand is never also
  scored as a normal hand, even if that would be worth more. No minimum points apply.
- The Win button is shown whenever the hand is complete. It is enabled only if points ≥ `min_points`
  (0 / 3 / 5, default 5 = ORAMA). Otherwise it is disabled with the ratio, e.g. "Win (2/5) — Not enough points".
- Heavenly Hand: the dealer wins on the initial 14 tiles. Earthly Hand: a non-dealer wins on the dealer's first
  discard (the rulebook's definition).
- No furiten (standard Chinese). Optional house rule `missed_win_lock` (from ORAMA): after passing a Win you
  cannot Win on that tile until your next turn.

## Points (rulebook §5)
When a hand can be split several ways, the split with the highest total is used.

| Item | Points |
|---|---|
| Red flower | +1 each |
| Seat flower (number = seat: E1 S2 W3 N4, red or black) | +1 |
| Four red flowers (replaces the red counts) | +7 |
| Four black flowers (replaces the black counts) | +3 |
| No flowers | +2 |
| Eight flowers (instant) | 20 (configurable 20–30) |
| Each Joker in hand | +1 |
| No Joker | +2 |
| Pair of Jokers (2 Jokers as the pair) | +10 |
| Pong of Jokers (3 Jokers as one set) | +20 |
| Four Jokers (instant) | 30 (configurable 30–40) |
| Prevalent / seat wind pong | +1 each |
| Red dragon pong / green or white dragon pong | +2 / +1 |
| Exposed (or added) Kong / concealed Kong | +3 / +6 |
| Self-drawn | +1 (configurable 1–2) |
| Concealed hand (concealed kongs allowed) | +2 |
| Win on replacement tile / last tile / robbing the kong | +2 each (configurable 2–5) |
| Heavenly / Earthly hand | +30 (configurable 30–40) |

Main patterns (with Joker / without Joker): All Chows 2/3, Half Flush 5/10, All Pongs 5/10, Seven Pairs 10/20,
Full Flush 20/30, Full Flush All Chows 30/40, Full Flush All Pongs 40/50, All Honors 30/40,
Big Three Dragons 30/40, Big Four Winds 40/60. No Shifted Sequence and no Chicken Hand bonus.

Implied patterns are not double-counted (interpretation):
- the full-flush compounds replace Full Flush + All Chows / All Pongs, and Full Flush replaces Half Flush;
- All Honors excludes All Pongs and Half Flush;
- Big Three Dragons excludes the individual dragon pongs;
- Big Four Winds excludes All Pongs and the wind pongs;
- Seven Pairs excludes Concealed Hand.

Half Flush stacks with All Chows / All Pongs. A Pong of Jokers is neutral for suit patterns and counts as a set
of either type. Instant wins score their fixed value only. An optional point cap (50 / 108) applies.

## Settlement
**Tournament** (default): 8 games, the dealer always rotates, round wind East for games 1–4 and South for 5–8.
- `orama` (default, the PB ORAMA Poin 108 2026 conversion as summarised by majiang.id; nobody loses points):
  Self-drawn → winner +points×8, others unchanged. Discard → winner +points×6, the two non-discarders
  +points×1 each, discarder +0. Kongs of non-winners: +3 / +6 to the kong maker.
- `zero_sum` (optional): Self-drawn → the three opponents pay points×8 in total, split evenly (remainder paid
  by the dealer, or by the seat after the winner when the winner is the dealer). Discard → only the discarder
  pays points×6. Kongs: each opponent pays the kong points.

Tournament scores are match points for ranking only; nobody pays anyone.

**Gambling** (coins; rate default 100 coins per point; everyone starts with 10,000; endless):
self-drawn → each of the 3 opponents pays points × rate. Discard → the discarder alone pays 3 × points × rate.
Only the winner gains: Kongs of non-winners are not paid. (The engine still has a `gambling_kong_pay`
flag for API use; the lobby does not offer it.) Nobody pays more than they hold; at 0 coins a
bot is replaced by a new bot with 10,000, and the player may start again. Every new game starts everyone at 10,000. The dealer keeps the deal after a
win or a draw (Lian Zhuang). Wallets are stored per device (browser UUID).

A winner's own kongs are already part of their hand total.
