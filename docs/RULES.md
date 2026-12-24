# Joker Mahjong Indonesia — rules as implemented

Source of truth: *Rulebook & Spesifikasi Game: Mahjong Indonesia (Mahjong KIM / Standar PB ORAMA)*.
Its point table is shown in the game as **Mahjong KIM (classic)** (`ruleset: kim_classic`). Despite the title,
it does not match the official PB ORAMA "Peraturan Poin 108" (2026), whose table differs a lot (e.g. Half Flush
+3, Full Flush 15/25, extra patterns such as 13 Orphans and 9 Gates). The same classic values appear in
community write-ups of "Mahjong KIM"; PB ORAMA itself was only founded in Nov 2026. The official table is the
ruleset `orama108`, the default since Dec 2026: see [ORAMA 108](#orama-108-ruleset-orama108) at the end.
In December 2026 the classic table was compared with how the game is played: a lesson on video from before
ORAMA ([Youdeee, "Mahjong Joker"](https://www.youtube.com/watch?v=U6SVAu755gM), automatic captions) and the point table
of the Bandung Mahjong Cup (ver06, ITM / YDSP rules, read in
[another project's notes](https://github.com/Jjaputra/indonesian-mahjong/blob/main/RULES.md)). The Joker items, the No
Flowers condition, the pair of 2s or 8s and five big patterns below come from there and differ from the rulebook. No
written source for the Glodok / Kota tables was found.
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
- 4 sets + 1 pair, Seven Pairs (concealed only; 4 identical tiles may count as two pairs), or 13 Orphans.
- Instant wins on your own turn: **8 flowers**, or **4 Jokers** in hand. They are checked first, in that
  order (8 flowers = 20, else 4 Jokers = 10), and the fixed value is the whole score. No minimum points apply. With 4
  Jokers the player may also go on: once the hand is complete it scores 25 for the Jokers plus everything else in it.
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
| No flowers opened, and no winds or dragons in the hand | +2 |
| Eight flowers (instant) | 20 (configurable 20–30) |
| Each Joker in hand (not those of a pair or trio of Jokers) | +1 |
| No Joker | +2 |
| Pair of Jokers (2 Jokers as the pair, or as one of seven pairs), instead of their +1 each | +10 |
| Pong of Jokers (3 Jokers as one set), instead of their +1 each | +20 |
| Four Jokers (instant) | 10 |
| Four Jokers in a complete hand, instead of the other Joker items | +25 |
| Prevalent / seat wind pong | +1 each |
| Red dragon pong / green or white dragon pong | +2 / +1 |
| Pair of 2s or 8s | +1 |
| Exposed (or added) Kong / concealed Kong | +3 / +6 |
| Self-drawn | +1 (configurable 1–2) |
| Concealed hand (concealed kongs allowed) | +2 |
| Win on a replacement tile (after a Kong, or after a flower: shown as *Win on Flower Replacement*) / last tile / robbing the kong | +2 each (configurable 2–5) |
| Heavenly / Earthly hand | +30 (configurable 30–40) |

Main patterns (with Joker / without Joker): All Chows 2/3, Half Flush 5/10, All Pongs 5/10, Seven Pairs 10/20,
Full Flush 20/30, Full Flush All Chows 30/40, Full Flush All Pongs 40/50, All Honors 30/40,
Big Three Dragons 30/40, Big Four Winds 40/60, Small Three Dragons 10/20, Four Concealed Pongs 20/30,
Small Four Winds 30/40, All Terminals 30/40, 13 Orphans 40/60. No Shifted Sequence and no Chicken Hand bonus.

Implied patterns are not double-counted (interpretation):
- the full-flush compounds replace Full Flush + All Chows / All Pongs, and Full Flush replaces Half Flush;
- All Honors excludes All Pongs and Half Flush;
- Big Three Dragons excludes the individual dragon pongs;
- Big Four Winds excludes All Pongs and the wind pongs;
- Small Three Dragons excludes the dragon pongs, Small Four Winds the wind pongs, All Terminals excludes All Pongs;
- Four Concealed Pongs excludes All Pongs and Concealed Hand. On a discard it only counts when that tile completes
  the pair;
- Seven Pairs and 13 Orphans exclude Concealed Hand.

Half Flush stacks with All Chows / All Pongs. A Pong of Jokers is neutral for suit patterns and counts as a set
of either type. Instant wins score their fixed value only. An optional point cap (50 / 108) applies.

## Settlement
**Tournament** (default): 8 games, the dealer always rotates, round wind East for games 1–4 and South for 5–8.
The PB ORAMA Poin 108 conversion (BAB IX; nobody loses points):
  Self-drawn → winner +points×8, others unchanged. Discard → winner +points×6, the two non-discarders
  +points×1 each, discarder +0. Kongs of non-winners: +3 / +6 to the kong maker.

Tournament scores are match points for ranking only; nobody pays anyone.

**Gambling** (coins; rate default 100 coins per point; everyone starts with 10,000; endless):
self-drawn → each of the 3 opponents pays points × rate. Discard → the discarder alone pays 3 × points × rate.
Only the winner gains: Kongs are not paid, on every table (ORAMA 108's direct kong points too). (The engine still has a `gambling_kong_pay`
flag for API use; the lobby does not offer it.) Nobody pays more than they hold; at 0 coins a
bot is replaced by a new bot with 10,000, and the player may start again. Every new game starts everyone at 10,000. The dealer keeps the deal after a
win or a draw (Lian Zhuang). Wallets are stored per device (browser UUID).

A winner's own kongs are already part of their hand total.

## ORAMA 108 (ruleset `orama108`)

Source: *Panduan Ringkas Peraturan Poin 108 Permainan Majiang Sport Indonesia, PB ORAMA (dengan ilustrasi)*,
versi 1.0.0 Deklarasi (14 pages). Code: `frontend/src/engine/scoring_orama.ts`. "A / B" = with Joker / without.

**Main structures (#1-16):** All Sequences +2 (the pair may not be the round wind, your seat wind or a dragon),
All Triplets +3, Mixed Flush +3, Pure Sequence (1-9 of one suit) +3, Mixed Terminals +3, Small 3 Dragons +3,
Seven Pairs 10 / 20, All Flush 15 / 25, Big 3 Dragons 20 / 30, All Honors 20 / 30, All Terminals 20 / 30,
Small 4 Winds 25 / 35, Big 4 Winds 30 / 40, 13 Orphans 30 / 40, 9 Gates 30 / 40, All Quads 40 / 50.
**Win (#17-19):** Self-Drawn +1, Closed Hand +1, Pure Win from Wall +3 (self-drawn and closed; replaces both).
**Special groups (#20-24):** red dragon triplet/quad +2, green or white +1 each, round wind +1, seat wind +1,
pair of 2s or 8s +1. **Jokers (#25-29):** +1 each, No Joker +2, Pair of Jokers +10, Triplet of Jokers +20,
Four Jokers +10 (instant). **Flowers (#30-35):** red +1 each, seat flower +1, 4 black +3, 4 red +7,
8 flowers +10 (instant), no flowers and no winds/dragons in the hand +2.
The non-stacking rules of the rulebook are applied (e.g. All Honors drops All Triplets and the honour triplets;
Big 4 Winds drops All Triplets and the wind triplets; Seven Pairs without Joker drops No Joker and 2/8 pair).
Kong Shang Kai Hua, Hai Di Lao Yue, Robbing the Kong, Heavenly and Earthly Hand score nothing here (not in the
rulebook); robbing a kong is still a legal Win.

**Direct points (BAB X):** concealed quad +6, open/promoted quad +3, to the kong maker whether or not they win,
also on a draw (tournament only: in gambling mode kongs are not paid, see Gambling). Interpretation: they are outside the hand total, so the winner's kongs are not ×8 / ×6 and do not
count toward the minimum.

**Score conversion (BAB IX):** self-drawn: winner points × 8, others 0. Discard: winner × 6, discarder 0, the two
others × 1. Nobody loses points. (Gambling settlement still works with this table.)

**Fixed table rules** (not house options under `orama108`):
- 8 games per match; a winning dealer stays dealer (BAB II.3), after a draw or another seat's win the dealer
  moves on. Round wind: games 1-4 East, 5-8 South (the rulebook does not say; kept from before).
- Missed Win (Etika 8): after passing a valid Win you cannot Win at all until your own next turn is completed.
- Discarding a Joker (Sanksi 7): allowed, then you cannot win this game, but may still Chi/Pong/Kong; the
  discarded Joker cannot be claimed.
- One winner per discard (nearest seat after the discarder); a Pong becomes a Kong only with your own drawn tile;
  no point cap.

Interpretations where the rulebook is silent: Pair/Triplet of Jokers "not stacked with #25" means those 2/3 Jokers
do not also score +1 each (other Jokers do); 9 Gates is read on all 14 tiles and stacks with All Flush; time limits
(3 s claims, 5/8 s turns) and penalties are not enforced against the human player: there is no clock.

## Hong Kong (ruleset `hk`)

Sources: Wikipedia *Hong Kong mahjong scoring rules* (faan values, limits, half/full spicy tables), Hong Kong
Mahjong Association practice (limit 10, 3 faan minimum), sloperama FAQ 22. Code: `frontend/src/engine/scoring_hk.ts`.

**Faan:** Common Hand (all chows) 1, All Triplets 3, Mixed One Suit 3, All One Suit 7, Mixed Orphans 1,
Small Dragons 5, Great Dragons 8, Small Winds 6, seat / prevailing wind pong 1 each, dragon pong 1
each, Self-drawn 1, Concealed Hand 1 (standard shape only), Robbing the Kong 1, Last Catch 1, Win on a Kong
replacement 2 (replaces Self-drawn; on a flower's replacement the same 2 faan are called *Win on Flower Replacement*, 花上自摸), Win by Double Kong (槓上槓, two kong replacements in a row) 8. **Flowers
count:** own flower or season +1 each, all four of one set +2 (instead of the own tile), no flowers at all +1.
**House rules, off by default** (Wikipedia: "played by some variants" / "certain custom rules"): Seven Pairs
(七對子) is a winning hand worth 4 faan (`hk_seven_pairs`); all eight flowers win at once as a limit
(八仙過海, `hk_flower_win`). Small/Great Dragons replace the dragon pongs, Small
Winds replaces the wind pongs.
**Limit hands** (例牌; the limit plus the winning-condition faan such as Self-drawn, never wind, dragon or flower
faan; Concealed Hand is not added to hands concealed by definition; then capped at the table limit): All Honors, All Terminals, Four Concealed Pungs,
Nine Gates 10; Great Winds, All Kongs, Thirteen Orphans, Heavenly / Earthly Hand (and Eight Flowers with its
house rule) 13.
**Options:** minimum 0 / 1 / 3 faan (default 3; flower faan do not count toward it, 花不計起糊, but are paid; house rule `hk_flowers_count` counts them), limit 8 / 10 / 13 (default 10).
**Points:** half spicy (半辣) 0-13 faan = 1, 2, 4, 8, 16, 24, 32, 48, 64, 96, 128, 192, 256, 384; full spicy
(全辣) = 2^faan. **Payment (zero-sum):** self-drawn, each opponent pays half the points (rounded up); discard,
the discarder pays it all (全銃), or half with the other two paying a quarter each (半銃). No Jokers, no kong
payments, a winning dealer stays dealer, 8 games.

## Beginner (ruleset `beginner`)

Our own table for learning, not a published rule set. Code: `frontend/src/engine/scoring_beginner.ts`.
136 tiles without flowers, or 140 with the Joker option (four Joker tiles of their own, no indicator); 4 tiles are kept
back. Any complete hand wins (4 sets and a pair, or Seven Pairs). Points add up: complete hand 1, self-drawn 1, all Chi 1,
each dragon Pong 1, all Pongs 3, one suit with winds or dragons 3, Seven Pairs 4, one suit only 7. With Jokers: none 2, each 1;
four in hand win at once with 10. Jokers are wild only when winning, cannot be thrown, and cannot be used for Chi, Pong or
Kong. Always gambling: 3 × points × rate (200), paid by the discarder, or shared by the three opponents on a self-draw.

## Chinese Official (ruleset `mcr`)

Source: *Mahjong Competition Rules* (China, 2006; English rulebook at mahjong.dk). Code:
`frontend/src/engine/scoring_mcr.ts`. All 81 fan from 88 down to 1 point, with the non-repeat principle
(implied fans are not counted again), the account-once principle (each set combines into a chow/pung fan at
most once), wait fans only when the hand waits on a single tile kind, and Last Tile when the other 3 copies are
visible. **Minimum 8 points, flowers not included**; each flower then adds 1 point. Chicken Hand 8 when no other
fan applies. **Payment (zero-sum):** discard, the discarder pays 8 + points and the other two 8 each; self-drawn,
everyone pays 8 + points. One winner per discard, 16 hands, the dealer always moves on, no Jokers, no kong
payments.

Checked against the rulebook's fan explanations: **Nine Gates** only when the hand waited with exactly
1112345678999 (the same tiles from another wait are a Full Flush); **Quadruple Chow** does not add Tile Hog or Pure
Double Chow; **All Fives** does not add All Simples or No Honors; Seven Pairs, Nine Gates and the other concealed
hands add Fully Concealed when self-drawn; and no Kong in the same turn as a Chi or Pong.

## Gambling rate per table

The New game screen suggests the largest round stake at which one limit hand costs the discarder at most about
6,400 coins (the biggest loss seen for ORAMA 108 at 100 in bot simulations): ORAMA 108 / KIM 100, Hong Kong half
spicy limit 8 / 10 / 13 → 100 / 50 / 10, full spicy → 25 / 5 / 1, MCR (8 + about 100) → 50. References: Hong
Kong home stakes 一二蚊 (0 faan $1, 1 faan $2 and doubling), 五一 and 二五雞; MCR has no money standard
(competitions keep the raw points).
