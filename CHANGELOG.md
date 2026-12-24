# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added
- Mahjong KIM (classic): 13 Orphans, Small Four Winds, All Terminals, Small Three Dragons, Four Concealed Pongs and the pair
  of 2s or 8s.
- The statistics server runs as a container (`compose.yaml`, `scripts/deploy-server.sh`). On upgrade: stop the old
  `uvicorn` process first; the database stays in `backend/data`.
- Statistics: win rates of the player and of each bot level, drawn rounds, winning tiles thrown and tournaments won, per
  table, mode and opponents (seven new columns, added to the database by itself).
- Beginner table of its own (`ruleset: beginner`): a few simple patterns, no flowers, and an option with four real Joker
  tiles. It replaces the Hong Kong table without a minimum; whoever last played that one lands on the new table.
- A guide for every table, beside the basics.
- Tests run on every pull request (GitHub Actions).
- Beginner table: tiles still missing instead of "0 / 0", a Hint button that explains a strong player's move, a short
  pattern list and a one-line description.
- Hong Kong score screen: how the faan became points, with the faan table.
- How to play guide (*Cara main*), and one-line explanations of the claim buttons during a new player's first rounds.
- One tile away: the points panel lists the tiles you wait for, how many are left and what each scores.
- Usage statistics record finished rounds (`round` event; three new columns, added to the database by itself), and the
  dashboard shows how far games get.
- The game on GitHub Pages (https://harlins.github.io/Ayo-Mahjong/), published with `scripts/deploy-pages.sh`.
- `VITE_STATS_URL` build option and `/mahjong/ext/api/stats`: a copy of the game hosted elsewhere reports to
  the same statistics, counted per host.
- Tiles-left bubbles on your hand tiles (the Tiles left button): how many of each tile are still unseen.
- Hong Kong house rule `hk_flowers_count`: flower faan count toward the minimum faan.
- Usage statistics: install / open / new-game events with a random device id in `backend/data/stats.sqlite3`;
  `scripts/stats.py` prints installed devices, active devices and games per day, table and mode.
- Statistics dashboard at `/mahjong/stats` (optional `STATS_KEY`).
- Pattern names unified on every table: All Chows/Chi, All Pongs, Half Flush, Full Flush (ORAMA's own names shown
  beside them); Hong Kong shows a 0-faan Chicken Hand (雞糊) line.
- Beginner table (default, top of the list): Hong Kong with no minimum faan, limit 8, Seven Pairs, discarder
  pays all, gambling at rate 100, Easy opponents.
- Offline limit: 10 games in a row can start without reaching the server; the next is locked until it is online
  again. Updates now switch over by themselves at a safe moment (no more reload prompt).
- The app is named **Ayo Mahjong!** (banner, page title, installed app).
- Installable as an app (PWA): manifest, icons and a service worker for both builds; an install offer on the
  first visit and an install button in the New game screen; the standalone build starts offline.
- Phone layout (portrait, ≤ 600 px wide): opponents as cards along the top, a rectangular full-width table,
  and your hand in two rows clear of the screen edges.
- Points reference: click a pattern to see an example hand and what it scores (every table, every row).
- Standalone build (`npm run build:standalone`): the engine, bots and session are ported to TypeScript, so the
  game runs fully in the browser from plain static files (no server, no LLM); the game and wallet are kept in
  localStorage. The server also serves it at `/mahjong/ts/` when built.
- Player faces are SVG portraits drawn in the page instead of DiceBear images (works offline).

### Changed
- Mahjong KIM (classic): a pair or trio of Jokers no longer adds +1 per Joker; four Jokers win at once for 10 (was 30) or
  count 25 in a complete hand; No Flowers needs a hand without winds and dragons.
- No more clock on claims: the game waits for your answer. The *seconds to answer* option is gone.
- Hard bots look ahead and plan their points; Normal bots misjudge close discards, so the three levels are clearly apart.
- MCR follows the 2006 rulebook more closely: Nine Gates needs the nine-sided wait, Quadruple Chow no longer adds Tile
  Hog, All Fives no longer adds No Honors, and no Kong in the same turn as a Chi or Pong.
- The Python engine is archived for good; `scripts/export_parity.py` is gone.
- Production moved to GitHub Pages; demo.devoutsys.com/mahjong/ is the development preview, served from
  `STANDALONE_DIR` (replaces `STANDALONE_DEV_DIR`) and updated with `scripts/deploy-demo.sh` (was
  `deploy-live.sh`). `/mahjong/ts/` and `/mahjong/ts-dev/` redirect to `/mahjong/`; its statistics are counted
  as development (app `dev`).
- Hong Kong bots (Normal, Hard) plan their faan toward the table minimum and fold less: the draw rate at
  minimum 3 faan fell from about 62% to about 30% in 4-bot simulations.
- `/mahjong/` now serves the TypeScript standalone game; the Python server build (and its Qwen opponent) is
  archived. Development builds go to `/mahjong/ts-dev/`; `scripts/deploy-live.sh` updates the live game
  without a moment of missing files.
- Picking a point table also picks its match mode: ORAMA 108 → tournament, every other table → gambling.
- Hong Kong: flower faan (No Flowers, Own Flower, a full set) no longer count toward the minimum faan to win;
  they are still paid.

### Changed
- The title is now "Mahjong". Gambling suggests a rate per point table (Hong Kong and MCR 50).
- ORAMA 108 is now the default point table; Mahjong KIM (classic) stays available in the New game screen. A remembered classic choice is moved to ORAMA 108 once.

### Removed
- The ID/EN language button: the UI is Indonesian; a remembered English choice is ignored.
- Tournament setting *zero-sum* ("losers pay"): tournaments always use the official ORAMA conversion where nobody loses points. The `tournament_settlement` rule is gone; old values are ignored.

### Added
- Point tables **Hong Kong** (`hk`, faan, options for minimum, limit, half/full spicy and discarder pays all/half; Seven Pairs and the eight-flowers win as house rules, off by default) and **Chinese Official MCR** (`mcr`, 81 fan, 8 points minimum, 8 + points payment), both without Jokers.
- Tournament award screen: after the last game, *Final result* shows the champion (joint champions on a tie) with their total, and every player's final points beside it.
- Score screen: click a player in the ranking to see where their points came from (win ×8/×6, not the discarder ×1, Kong, or why they got nothing).
- Official PB ORAMA "Poin 108" point table as ruleset `orama108` (35 combinations incl. 13 Orphans and 9 Gates, Kongs as direct points also on a draw, winning dealer stays dealer, ORAMA missed-Win lock and Joker-discard rule).
- Jokers on/off option (`use_jokers`): play without wild tiles; patterns then score their without-Joker value. The title is now "Mahjong Indonesia".
- Point table setting (`ruleset`): the current table is named *Mahjong KIM (classic)* and shown in the points panel; the alternative is *ORAMA 108*.
- "Your points now" in the side panel: what your hand already scores, including patterns it already meets (moved to the top, highlighted); the applicable with/without-Joker points are bold.
- Claim offer: while you are offered a Chi/Pong/Kong/Win, the Joker card shows the offered tile big and the set each claim would make.
- Claim spotlight: every Chi/Pong/Kong (bots' and yours) is shown big in the Joker card for a few seconds, with a glow on the new set on the table.
- House rule `added_kong_from_discard`: turn an exposed Pong into a Kong with the 4th tile from a discard.
- Games resume after a refresh or a server restart: sessions are saved per device in SQLite
  (`GET /api/devices/{device}/game`). A *New game* button sits in the top banner.
- Gambling mode: 10,000 starting coins, Zi-Mo points × rate from each opponent, discard win 3 × points × rate
  from the discarder; rate configurable (default 100; 50 for a slower game). Bankrupt bots are replaced, a
  bankrupt player can reset. Wallets are stored per device UUID in SQLite (`DATA_DIR`), with
  `GET /api/wallet/{device}` and `POST /api/wallet/{device}/reset`.
- Joker Mahjong Indonesia game following the Mahjong Indonesia / PB ORAMA rulebook: 144 tiles, Joker
  indicator and sequence, flower exchange, tail draws, Chi/Pong/Kong/Win with claim priority, robbing the
  kong, instant wins, Joker discard rules and Dead Hand.
- Itemised scoring with English + Chinese + local names, minimum points, point cap, and settlements:
  the official PB ORAMA 2026 non-negative conversion (default), an optional
  losers-pay tournament mode.
- Python FastAPI backend with WebSocket play, a headless simulator, and three AI levels (Easy, Normal, Hard).
  Hard can use a Qwen model through an OpenAI-compatible endpoint (`LLM_*` settings).
- React + TypeScript frontend: original SVG tiles with Arabic indices, Mahjongo-style table without wall,
  discards in front of each player, animated call-outs, Joker card and pattern-points side panel, score screen,
  lobby with house rules, ID/EN toggle.

### Changed
- The Qwen opponent is now a strategist: it sets a plan (target pattern, suit, attack/defend, tiles to keep)
  at decision points, and the Hard heuristic makes every move under that plan. About 2–6 LLM calls a hand
  instead of one per move.
- The game, API and WebSocket are served under `/mahjong` (`BASE_PATH`), e.g. `http://<host>:8765/mahjong/`,
  so the app can sit behind a reverse proxy on the same path. `/` redirects there.
- Bot pacing: difficulty-based thinking and claim-reaction times, a pause after each discard, and a
  Slow / Normal / Fast setting; `BOT_DELAY_S` is now a multiplier (default 1.0).

### Removed
- The casual-coins mode and its options (`base_stake`, `discard_payout_mode`, `zimo_double`,
  `dealer_streak_bonus`, `casual_rounds`); `match_mode: "casual"` is read as `"gambling"`.
