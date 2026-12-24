# Joker Mahjong Indonesia

**Ayo Mahjong!** (the app's name) is a web mahjong game that follows the Indonesian **Joker (KIM)** rules: the community *Mahjong KIM (classic)*
point table, from the rulebook *Mahjong Indonesia (Mahjong KIM / Standar PB ORAMA)*. It also offers the
official PB ORAMA **"Peraturan Poin 108"** (Panduan Ringkas v1.0.0 Deklarasi) as a second point table. You play against three AI opponents, at three difficulty levels. The Hard level can optionally use
an on-premise **Qwen** model through an OpenAI-compatible API.

- The whole game runs in the browser (TypeScript): engine, scoring, settlement and the bots. A small Python server
  (FastAPI) keeps the usage statistics; its older game engine is archived.
- React + TypeScript frontend (Vite, Zustand, Framer Motion) with original SVG tiles. Every tile carries an
  Arabic index, including the characters and the flowers.
- Point table (`ruleset` in the New game screen): `orama108` (default) — the official PB ORAMA Poin 108:
  its 35 combinations (incl. 13 Orphans, 9 Gates, Small 4 Winds),
  Kongs as direct points in a tournament (also on a draw, never multiplied; not paid in gambling mode), a winning dealer stays dealer within the 8 games,
  a passed Win locks every Win until your own turn is done, and a discarded Joker means you cannot win that
  game. See [docs/RULES.md](docs/RULES.md#orama-108-ruleset-orama108). The other table is `kim_classic`, the
  Mahjong KIM (classic) table from the original rulebook, with its own house-rule options.
- Two international tables without Jokers: `hk`, **Hong Kong** faan scoring (minimum 0/1/3 faan, limit
  8/10/13, half or full spicy, discarder pays all or half; flower faan are paid but do not count toward the minimum
  (花不計起糊); Seven Pairs, the eight-flowers win and flowers counting toward the minimum
  are house rules, off by default), and `mcr`, **Chinese Official
  (MCR)** with all 81 fan (8 points minimum without flowers, payment 8 + points, 16 hands). The Joker card is
  hidden for both. See [docs/RULES.md](docs/RULES.md#hong-kong-ruleset-hk).
- Gambling rate: the New game screen suggests a stake per table so one limit hand costs at most about 6,400 of
  the 10,000 coins: 100 for ORAMA 108 / KIM, 50 for Hong Kong (half spicy, limit 10) and MCR; Hong Kong's
  suggestion follows the limit and spicy choice.
- Jokers on or off (`use_jokers`, New game screen). Without Jokers no indicator is revealed, nothing is wild,
  patterns score their without-Joker value and the "No Joker" +2 bonus is dropped. The in-game title is
  "Mahjong".
- Full rules as implemented, with every interpretation: [docs/RULES.md](docs/RULES.md).

## Features
- 144 tiles, a Joker indicator with the Joker sequence (including flower indicators), flower exchange, and
  tail (replacement) draws.
- Chi / Pong / Kong (exposed, concealed, added) / Win with standard claim priority. Robbing the Kong.
  Instant wins (8 flowers, 4 Jokers).
- Rulebook Action Bar: the Win button shows points against the minimum, e.g. `Win (6/5)`, or is disabled as
  `Win (2/5)` when the hand is short of points.
- **Resume**: the server keeps each device's running game (tournament or gambling) on disk, so a refresh, a
  closed tab or a server restart picks up the same game. *＋ New game* in the top banner starts another one
  (the unfinished hand is not scored).
- **Tablets and phones**: the layout uses the visible screen height (`100dvh`, so the hand is not hidden under
  the browser's address bar). In portrait the table fills the screen with a small Joker card, and the
  side panel moves below it (scroll down). The lobby becomes one column on narrow screens.
  A phone held upright (≤ 600 px wide) gets its own layout: the three opponents as small cards along the top
  (left · opposite · right), a rectangular table the full width of the screen with every pond and larger
  opponent hands (the left and right hands run between the opposite player's row and the coin-rate badge, shortened on a phone to `🪙 100 / poin`, so
  the corners never overlap; centred under the table, *Syarat menang* `2 / 5`: your points toward the minimum
  to win, on a table that has one), then your avatar, flowers and melds, and your hand in two rows of up to 7 tiles, kept clear
  of the rounded screen corners and the home indicator.
- **Install as an app (PWA)**, named *Ayo Mahjong!* (*Ayo Mahjong! (offline)* for the standalone build): both builds have a web app manifest, icons and a service worker
  (`frontend/public/sw.js`), so they can be installed to the home screen and open full screen. The game never
  offers it on its own (a pop-up on the first visit made people wary); the *New game* screen has an install
  button while the game is not installed yet. Chrome / Edge / Samsung Internet show their install dialog;
  on iPhone / iPad the Share → Add to Home Screen steps are shown.
  **Updates in the background**: the page opens at once from the service worker's cache, while the worker
  fetches `index.html` from the server (on every open, and whenever the app comes back to the foreground).
  When it changed, it downloads every JS/CSS file of the new build first, then swaps the cached page, drops
  the old build's files and switches to the new version by itself at a safe moment: on a score screen, with
  no game running, or while the app is in the background; never in the middle of a hand, and never while the
  New game screen is open (it would close under you). The running game resumes after the reload.
  **Offline limit**: every New game first tries to reach the statistics server. Each failure counts
  (`jmi.offlineGames`) and the New game screen shows how many are used: 10 games in a row can start without the
  server, the next one is refused behind a "connect to the internet" screen until the server answers again
  (retried on the device's `online` event, every 30 s and with *Try again*), which resets the count. A game that is
  already running is never interrupted. This is deliberate: taking the server down for good retires the game. Not applied inside another page's frame. It is a client-side
  rule: clearing the site's data resets it. The standalone build therefore also starts offline after one visit; the
  server build still needs the server to play. The API and WebSocket are never cached.
  `index.html`, `sw.js` and `manifest.webmanifest` are served with `Cache-Control: no-cache`.
- **Claim offer in the Joker card**: while you are offered a Chi/Pong/Kong/Win, the Joker card shows the
  offered tile big ("Sari's discard") and the set each claim would make, so you can see exactly what you would
  take; it returns to the Joker once you choose or skip.
- **Claim spotlight**: when anyone (a bot or you) makes a Chi, Pong or Kong, the Joker card shows that set in big tiles for
  3.5 s (who, what, from whom), with a gold glow on the card and on the new set on the table.
- **Auto-update of open pages**: on (re)connect the server names its frontend bundle; a tab still running an
  older build (left open across a deploy and server restart) reloads itself. `index.html` is served with
  `Cache-Control: no-cache`.
- **Points toward the minimum** ("Poin syarat menang", side panel, shown as points / minimum): what your hand already scores (flowers, Jokers, honour pongs, kongs) plus
  the patterns its tiles already meet right now (e.g. every tile one suit = Full Flush; no guesses about later
  tiles). As soon as a Win is on offer, also a greyed one short of points, it shows that hand's real score instead:
  the same points as the Win button, with every item behind them. The number turns green at the minimum, and every row behind it is listed, highlighted, in a
  "Scored by your hand now" group at the top of the list. Flower items on a table where flowers do not count
  toward the minimum (Hong Kong without its house rule, MCR) are listed last there, dimmed rather than
  highlighted, marked "not for the minimum". Pattern points read "with Joker / without Joker": the
  column that applies to your hand now (Joker in hand or not) is bold. Uses only your own tiles and what is
  open on the table (`engine/forecast.ts`).
- **One tile away**: once your hand waits for its last tile, the same panel lists every tile that completes it, how
  many are still unseen, and what the hand would score on a discard and self-drawn, with what is short of the
  minimum. On your turn it lists the discards that leave you waiting, best first. On a phone the tiles you wait for
  are also shown above your hand while the others play.
- **The Beginner table** (*Pemula*, `ruleset: beginner`) is a table of its own (`engine/scoring_beginner.ts`), not a real-world
  rule set: any complete hand wins; no flowers, winds, faan or limits; eight simple scores (complete 1, self-drawn 1, all
  Chi 1, each dragon Pong 1, all Pongs 3, Half Flush 3, Seven Pairs 4, Full Flush 7). *Play with Jokers* (off by default)
  adds four Joker tiles of their own (No Joker 2, each Joker 1, four win at once with 10), so there is no indicator to
  explain. Rate 200, so somebody is broke after about 40 rounds (20 with Jokers); without flowers only 4 tiles are kept back, which
  leaves fewer drawn rounds. Instead of points toward a minimum the panel (and the chip on a phone) shows how many tiles the hand
  still misses. **Hint** (*Saran*) shows on request what the Hard bot would do in your seat and why (`engine/advice.ts`;
  only what you can see, every stated reason is checked by a test).
- **Faan, points, coins**: on Hong Kong tables a hand and the minimum are counted in *faan*; *points* are what the faan
  convert to, and coins are points × rate. The score screen shows the faan table around the result and how the number
  comes about (half spicy: 5 faan = 24, halfway between 16 and 32). Every other table counts in points.
- **How to play** (*Cara main*, in the New game screen and as **?** in the banner): the basics in six short pages with the game's own
  tiles, and a tab for each table with what is different there; its points come from the engine. During a game **?** opens that table's tab. It never opens by itself. During a new player's first two rounds a line above the Chi / Pong / Kong / Skip
  buttons says what each one does.
- Tiles-left bubbles: the **Tiles left** button docked on the table edge under the right player's hand (on a phone, at the end of your own row
  with your coins) toggles a small number on the top-left corner of every tile in your hand (all tables, off by default,
  remembered in the browser): how many
  more of that tile you cannot see yet (4 minus your own copies, every discard and meld and the Joker indicator):
  red 0 = none left to draw or claim, orange 1, grey 2 or more. Jokers have none.
- Tile counting aid: on your turn, hovering a tile in your hand highlights the same tile in every discard pile
  and exposed meld, and shows how many are in your hand, visible on the table, and still unseen. On touch
  screens, press and hold the tile instead (a short tap still discards; lifting after a hold does not).
- Joker discard (on a table that allows it): the confirmation says what it costs, e.g. on ORAMA 108 you cannot
  win this game afterwards (Chi / Pong / Kong still allowed) and nobody can claim the Joker.
- Discard guard: the 4th tile of one of your open Pongs (it could still make an added Kong) asks "discard
  anyway?" first, with the Pong shown beside it; so does a tile that would break a complete set in your
  concealed hand: a Pong (3 alike), all four alike (a concealed Kong to be), or a run of three in a row (e.g.
  5-6-7; not when you hold another copy of the tile). A pair, or two neighbours, gets no question.
  An exposed Chi can never take another tile, so it has no guard.
- Itemised scoring. The score screen shows each item in **English and Chinese** (plus the local name). The Indonesian names say what the
  hand is: a 1-9 straight is a *Deret 1-9* ("Naga" is kept for the dragon tiles), and the terms are the same on every
  table (*Trio*, *Angin Meja*, *13 Pusaka*, *Seragam Lengkap*). The winning hand is
  split into the sets it was scored with (pair, Chows, Pongs). Under the total, a box says how the win was paid
  in gambling mode: the rule in words (e.g. self-drawn on Hong Kong: each opponent pays half the points) and each
  payer with the formula (`Sari, Budi, Harlin: 16 ÷ 2 × 100 = 800 each`), noting a payer who ran out of coins. Click a
  player in the ranking to see where their points came from (e.g. `12 × 6`, not the discarder, Kong). After the
  last tournament game, *Final result* opens an award screen: the champion and everyone's final points.
- Tournament settlement: the official PB ORAMA conversion (self-drawn ×8 to the winner; discard win ×6 to the
  winner and ×1 to the two non-discarders; nobody loses points).
  Tournament scores are points (🏆), not money. A drawn hand pays nobody.
- **Beginner table** (*Pemula*, first in the list and the default): Hong Kong rules with a minimum of
  0 faan, so any complete hand wins (Chicken Hand) and still pays 1 base point; limit 8 faan, half-spicy
  table, Seven Pairs allowed, the discarder pays it all (全銃), gambling mode, opponents at Easy. Rate 100
  (the usual rule: the 8-faan limit is 64 base points, 64 × 100 = 6,400 at most for one hand; a Chicken
  Hand pays 100). For the engine it is a Hong Kong game; the lobby and side panel recognise it by Hong Kong
  + minimum 0. Its lobby is kept simple: no minimum, faan-table or payer options (always 0, half spicy and
  the discarder pays all); the limit, Seven Pairs and the eight-flowers win can still be set. Hong Kong's own
  minimum list is 1 or 3 faan. Existing devices are moved to it once (`jmi.beginner-default`).
- **Match mode per table**: picking a table in the New game screen also picks its mode: ORAMA 108 starts as a
  tournament (it is a tournament table), Mahjong KIM, Hong Kong and MCR start in gambling mode. Both can still
  be changed.
- **Gambling mode** (coins, endless): everyone starts with 10,000 coins. Self-drawn → each opponent pays
  points × rate; discard win → the discarder pays 3 × points × rate. Only the winner gains (Kongs are
  not paid, on ORAMA 108 too). The rate is configurable; the default is **100**
  for a faster game (mean win 7.5 points: a typical discard loss is ~2,000 coins, a 1-in-100 hand ~7,000). Rate
  50 halves those swings for a slower game. Nobody pays more than they hold. A bankrupt bot is
  replaced by a new bot with 10,000 coins; a bankrupt player gets a *Play again with 10,000* button.
  **Every new gambling game starts all four players at 10,000 coins.** Balances are kept **per device**: the browser stores a random UUID and the server keeps the wallet in SQLite
  (`backend/data/wallets.sqlite3`, gitignored), so several people can play at once, each with their own coins.
- House rules from rulebook §7: minimum points (0/3/5), Joker discard rule (locked / burn / dead hand), point
  cap, multiple winners, missed-win lock, kong pay on a draw, Jia Gang from a discard (off by default). There is no
  clock: the game waits for your move and for your answer to a claim as long as you like.
- AI difficulty per opponent:
  - **Easy:** builds fast and carelessly, and misses calls.
  - **Normal:** counts useful tiles (Jokers included), but misjudges discards that are close.
  - **Hard:** two tiles from a win or closer, it weighs each discard and claim by the chance to finish before the
    others times what the finished hand pays, less the risk of the discard (`outlook.ts`). On a table with a
    minimum it plans its points from the first discard: Half / Full Flush, All Pongs and honour pongs on Hong Kong
    (Normal does this too); on MCR also Mixed or Pure Straight, Triple and Shifted Chows, Knitted Straight and
    Seven Pairs. A hand that cannot reach the minimum is rebuilt.
  - In simulations (two bots of each level, 1,200 hands a table) Hard beats Normal by 1.3 to 1.8 wins to 1 on every
    table; Normal beats Easy by 1.8 to 1 or more. No bot sees another player's tiles (tested).
  - **Hard + Qwen (strategist, only in the archived server build):** with an LLM configured, **Qwen is the strategist and the Hard heuristic is
    the hands**. Qwen is asked only at decision points: the start of the hand, every 3 own turns, after the
    bot's hand opens, when an opponent has 3 melds, and late in the wall. It answers with a plan in strict
    JSON: target (`speed`, `half_flush`, `full_flush`, `all_pongs`, `seven_pairs`, `all_chows`), suit,
    `attack`/`defend`, and tiles to keep. The heuristic still makes every move from the legal actions,
    re-weighted by that plan, so the model can never play an illegal tile. Invalid JSON, unknown values,
    tiles the bot does not hold, timeouts and errors are dropped, and the previous plan or plain Hard play
    continues. That is about 2–6 calls a hand instead of one per move. The plan appears in the game log.
  - **No peeking:** the prompt holds only what that bot could see at a real table: its own hand, melds and
    flowers, everyone's discards and exposed melds, the Joker indicator and the tiles left. A test checks that
    changing opponents' concealed tiles never changes the prompt.
- UI: white banner that names the table being played (a chip beside the title with the minimum, limit and
  rate on a tablet or desktop; a subtitle under the title on a phone), green table, no wall drawn (saves space). Each player's discards sit in front of them and
  revealed flowers sit beside their avatar, off the table (under it on narrow screens), so a long discard
  pond never covers them. Animated Chi/Pong/Kong/Win call-outs. A right panel shows the Joker
  card and the pattern-points reference. The UI is in Indonesian (pattern names English first).
- One look, day and night: a phone's forced dark mode (Chrome, Samsung Internet) recoloured the tiles until they could
  not be read, so the page opts out with `color-scheme: only light` and a `color-scheme` tag. Checked with Chromium's
  forced dark mode; Samsung Internet may still need its own dark mode for web pages switched off.
- Player faces are flat SVG portraits drawn in the page (`src/avatar.ts`, no outside service): you, Sari, Budi
  and Wayan have their own faces; a replacement bot gets a face built from a hash of its name.
- **Standalone build**: the whole game also runs in the browser without the server (see below).
- Points reference: click any pattern for a popup with an example hand (the tiles that make the pattern
  highlighted, the winning tile in blue) and what that hand scores, computed by the engine for the current
  table. A pattern worth two values (e.g. Seven Pairs `+10 / +20`) says which is which (with a Joker / without
  any Joker) and which one the example gets. The examples live in `frontend/src/examples.ts`; a test checks that every row of every table has one
  that really scores it.

## Requirements
Python 3.12+, Node 20+.

## Setup
```bash
# backend
cd backend
python3 -m venv .venv
.venv/bin/pip install -e '.[dev]'    # or: pip install fastapi 'uvicorn[standard]' pydantic-settings openai pytest pytest-asyncio httpx ruff
cp .env.example .env                 # then fill in the LLM settings (optional)

# frontend
cd ../frontend
npm install
```

### Configuration (`backend/.env`)
| Variable | Default | Meaning |
|---|---|---|
| `LLM_ENABLED` | `false` | Allow Hard opponents to use the LLM |
| `LLM_BASE_URL` | `http://localhost:8000/v1` | OpenAI-compatible endpoint (vLLM, llama.cpp, Ollama…) |
| `LLM_API_KEY` | `EMPTY` | API key for the endpoint |
| `LLM_MODEL` | `vllm/Qwen4-35B-A3B` | Model id as listed by `GET /v1/models` |
| `LLM_TIMEOUT_S` | `8` | Timeout per strategy request; the previous plan (or plain Hard play) is kept after it |
| `LLM_DISABLE_THINKING` | `true` | Sends `chat_template_kwargs.enable_thinking=false` for fast answers |
| `BOT_DELAY_S` | `1.0` | Multiplier for all bot pacing (thinking, claim reaction, pause after a discard); the lobby also has Slow / Normal / Fast |
| `CORS_ORIGINS` | `http://localhost:5173` | Allowed browser origins |
| `STANDALONE_DIR` | `frontend/dist-standalone` | The standalone build served as the game at `/mahjong/`: the development worktree's `frontend/dist-standalone` (this server is the development preview; production is GitHub Pages) |
| `STATS_KEY` | (none) | Set: the statistics dashboard needs `?key=...` |
| `DATA_DIR` | `backend/data` | Gambling wallets and running games (SQLite: `wallets.sqlite3`, `sessions.sqlite3`; games are kept 14 days) |
| `BASE_PATH` | `/mahjong` | URL prefix for the page, `/api` and `/ws` (`""` = site root). The frontend build reads the same `BASE_PATH` env var (default `/mahjong`), so set both if you change it. |

`backend/.env` is gitignored. Never commit API keys.

## Run
Development (two terminals):
```bash
cd backend && .venv/bin/uvicorn app.main:app --reload --port 8765
cd frontend && npm run dev            # http://localhost:5173/mahjong/ (proxies /mahjong/api and /mahjong/ws to :8765; BACKEND_PORT overrides)
```
Production-style (one process): `cd frontend && npm run build`, then
`cd backend && .venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8765`. FastAPI serves the game at
http://localhost:8765/mahjong/, and at `http://<server-ip>:8765/mahjong/` from other machines on the network
(`/` redirects there).

`--host 0.0.0.0` is what makes the game reachable by IP address; the default (`127.0.0.1`) only accepts
connections from the server itself. If it is still unreachable, open the port in the firewall
(e.g. `sudo ufw allow 8765/tcp`). For the Vite dev server on the network use `npm run dev -- --host`.

### The live server (container)
The statistics server and the development preview run in Docker, from the main checkout:
```bash
scripts/deploy-server.sh          # build, back up the statistics, (re)start, wait until healthy
docker compose logs -f            # what it is doing
docker compose stop               # switch it off; it stays off, also after a reboot
docker compose start              # and on again
```
It starts with the machine and restarts after a crash. The databases stay in `backend/data` on the host. `compose.yaml`
also mounts the development worktree's `frontend/` read-only for the preview; `PREVIEW_DIR`, `SERVER_DATA`,
`SERVER_PORT`, `SERVER_UID` / `SERVER_GID` and `STATS_KEY` can be set in a `.env` next to it. The container does not get
`backend/.env`, so it holds no LLM key (only the archived server build used it). A change in `backend/`, the
dashboard page included, is live after `scripts/deploy-server.sh`.

### Behind a reverse proxy (nginx)
Forward the same path to this server, and pass the WebSocket upgrade headers, e.g. to publish
`https://demo.example.com/mahjong`:
```nginx
location /mahjong/ {
    proxy_pass http://10.10.2.53:8765;          # no trailing slash: keeps the /mahjong prefix
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;     # WebSocket (/mahjong/ws/...)
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_read_timeout 3600s;                   # keep idle game sockets open
}
location = /mahjong { return 301 /mahjong/; }
```
The browser connects with `wss://` automatically when the page is served over HTTPS.

### Standalone build (no server)
`frontend/src/engine/` holds the whole game: rules, scoring, settlement, the match, the bots and their pacing. It
runs fully in the browser:
```bash
cd frontend && npm run build:standalone   # -> frontend/dist-standalone/ (index.html + assets/*.js, *.css)
```
Copy `dist-standalone/` to any static web host (any folder: paths are relative). There is no LLM opponent, and
the running game and the gambling wallet are kept in the browser's localStorage, so a refresh resumes the game.
The FastAPI server serves it at `/mahjong/` (from `STANDALONE_DIR`). `npm run dev:standalone` runs it on the
Vite dev server.

**GitHub Pages (production):** `scripts/deploy-pages.sh` (run in the main checkout after a merge) builds this
standalone game and force-pushes it as the `gh-pages` branch, served at **https://harlins.github.io/Ayo-Mahjong/**
(installable as an app too; a separate app from the development preview on demo.devoutsys.com, with its own
wallet and saved game).

A copy on a host without this backend (cPanel, GitHub Pages…) can still report its usage statistics to the
server, so one dashboard counts every player:
```bash
cd frontend && VITE_STATS_URL=https://demo.devoutsys.com/mahjong/ext/api/stats npm run build:standalone
```
It then posts its events there as a plain-text body in `no-cors` mode (no CORS set-up needed on the server),
and the dashboard counts them under the app `ext:<host of the page>`. A claude.ai artifact cannot reach other
hosts, so a copy there sends nothing.

### Usage statistics
The app reports how many devices installed it and how often it is played. It posts a small event to
`./api/stats` next to the page (the development preview at `/mahjong/`, counted as app `dev`); production on
GitHub Pages and any other copy hosted elsewhere post to `/mahjong/ext/api/stats` (see the standalone build): `install` (the
browser's `appinstalled`), `open` (each page load) and `game` (each New game, the same call as the offline-limit
check) and `round` (each finished round, with the number of rounds so far). Each event carries the browser's random device id (`crypto.randomUUID()`, kept in localStorage as
`jmi.device`), whether it runs as an installed app, the platform (android / ios / desktop), the table and mode of
a new game, a random id per game that links its rounds, how each round went (winning seat, bot levels, points), and the build time. No IP address or other personal data is stored. Events go to
`backend/data/stats.sqlite3`; read a summary (the dashboard's data, as JSON) with:
```bash
docker compose exec server python scripts/stats.py [days, 0 = all] [prod|dev|all]
```
The same numbers are on a dashboard at **`/mahjong/stats`**. One time range (24 hours, 7 / 30 / 90 days, or
everything) and one source apply to every number on it, so the tiles, charts and tables add up: visitors (new,
and back on another day), players, games, new installs; games and visitors per hour, day or month; then per
table, mode and device, and how many rounds the started games were played (tournaments: played to the end).
A win-rate table shows, per table, the drawn rounds and how often the player and each bot level won a round, threw the
winning tile, or won the tournament; it can be narrowed to a mode and to the opponents' level. The source is *Production* (GitHub Pages, any other host) by default; *Dev* is the preview on this
server (`dev`, and the old `/ts-dev`); *All* adds the time this server was the live game (`main`, `ts`), which
includes runs that look automated. Days are calendar days of the server's clock, today included. A new install is a device's
first sign of an installed app: the `install` event (Android, desktop Chrome) or its first event from the
installed app (the only one on an iPhone). Refreshed every minute while the tab is visible. Its data is
`GET /mahjong/api/stats/summary?days=30&source=prod` (`days=0` = everything; `prod`, `dev`, `all`). Both are open to anyone with the link (they only show totals); set
`STATS_KEY=...` in the `.env` next to `compose.yaml` to require `?key=...` on both.

A "device" is one browser's storage: Chrome and its installed app on Android share it, but an iPhone
home-screen app has its own storage apart from Safari, and clearing the site's data makes a new id. iPhone
installs only show once the app is opened from the home screen (Safari has no install event).

### Production and development
The TypeScript standalone build is the game: rules, scoring and bots change only in `frontend/src/engine`. The
Python engine, its bots and the server build of the page (`frontend/dist`, the optional Qwen opponent) are
**archived for good** (December 2026): kept for reference, no longer updated, and only served at `/mahjong/` when
there is no standalone build. A multiplayer server would get a new engine. What still runs from `backend/` is the
usage statistics and the development preview.

- **Production: GitHub Pages** (https://harlins.github.io/Ayo-Mahjong/). After a merge, run
  `scripts/deploy-pages.sh` in the main checkout.
- **Development: demo.devoutsys.com/mahjong/.** A second worktree (`git worktree add
  ../Mahjong-Joker-Indonesia-dev <branch>`) holds the work in progress, and the server serves its
  `frontend/dist-standalone/` (`STANDALONE_DIR`). Run `scripts/deploy-demo.sh` there: it builds into
  `dist-standalone.next/` and swaps it in with a rename, so a page opened during the build never gets a
  half-built folder. No server restart is needed for frontend changes. The server (`backend/`) itself
  runs as a container from the main checkout: it also takes production's statistics.
- The old `/mahjong/ts/` and `/mahjong/ts-dev/` paths redirect to `/mahjong/`.

## Tests and tools
```bash
cd backend
.venv/bin/python -m pytest              # usage statistics, and the archived engine
.venv/bin/ruff check app tests
.venv/bin/python -m app.sim --games 200 --levels easy,normal,hard,normal   # bot-vs-bot simulation
cd ../frontend && npm run build         # strict type-check + bundle
npm test                                # the game: scoring (rulebook examples), recorded hands and games, bots, sessions
```
After a deliberate rule change, `UPDATE_FIXTURE=1 npx vitest run regression` rewrites the recorded results and
prints every scored hand that changed. GitHub Actions (`.github/workflows/test.yml`) runs both test suites and the
build on every pull request; it is free for a public repository.

## Architecture
```
backend/app/
  engine/    tiles, wall, joker, hand (wildcard decomposition), scoring, rules, game (state machine), settlement (+ Match)
  ai/        heuristic.py (easy/normal/hard), llm.py (Qwen strategist: plans, strict validation, fallback)
  server/    session.py: one match = human seat 0 + 3 bots, driven over a WebSocket
  main.py    under BASE_PATH (/mahjong): REST GET /api/health, GET /api/config, POST /api/games,
             GET /api/devices/{device}/game (resume), GET /api/wallet/{device},
             POST /api/wallet/{device}/reset · WS /ws/games/{id}
  server/persist.py  running games saved to SQLite after every move
  server/wallets.py  gambling wallets per device (SQLite), bankrupt-bot replacement
  sim.py     headless simulator
frontend/src/
  components/ Table (felt, compass, ponds, flowers, avatars, your hand), ActionBar, ScoreScreen, SidePanel, Lobby, Tile (SVG)
  store.ts    Zustand store + WebSocket client (or the local session in the standalone build);  i18n.ts  ID/EN strings
  engine/     the game itself: game.ts (state machine), scoring*.ts, settlement.ts, session.ts (you + 3 bots), bot.ts and
              outlook.ts (Hard's look-ahead), ready.ts (what you wait for); __tests__/regression.test.ts replays recorded hands
```
The screen and the bots only get what that player could see; opponents' hands stay hidden until the hand ends.

### WebSocket protocol
- Client → server: `{"type":"action","action":{...}}` (`discard` + `tile`, `kong` + `kind`, `win`, `pong`,
  `chi` + `tiles`, `pass`), `{"type":"next"}` to start the next hand, `{"type":"sync"}`.
- Server → client: `{"type":"state", view, events, match, hand_end, deadline_ms, notes}`. The first message
  also carries `rules` and the `reference` point table.
