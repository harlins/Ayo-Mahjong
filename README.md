# Joker Mahjong Indonesia

A web mahjong game that follows the Indonesian **Joker (KIM)** rules from the *Mahjong Indonesia / PB ORAMA*
rulebook. You play against three AI opponents, at three difficulty levels. The Hard level can optionally use
an on-premise **Qwen** model through an OpenAI-compatible API.

- Python backend (FastAPI + WebSocket) holds the authoritative game engine, scoring, settlement and the bots.
- React + TypeScript frontend (Vite, Zustand, Framer Motion) with original SVG tiles. Every tile carries an
  Arabic index, including the characters and the flowers.
- Full rules as implemented, with every interpretation: [docs/RULES.md](docs/RULES.md).

## Features
- 144 tiles, a Joker indicator with the Joker sequence (including flower indicators), flower exchange, and
  tail (replacement) draws.
- Chi / Pong / Kong (exposed, concealed, added) / Win with standard claim priority. Robbing the Kong.
  Instant wins (8 flowers, 4 Jokers).
- Rulebook Action Bar: the Win button shows points against the minimum, e.g. `Win (6/5)`, or is disabled as
  `Win (2/5)` when the hand is short of points.
- Itemised scoring. The score screen shows each item in **English and Chinese** (plus the local name).
- Settlement: tournament where the losers pay (default: self-drawn points×8 split by the 3 opponents;
  discard win points×6 paid only by the discarder), the optional ORAMA 2026 conversion (×8 / ×6 / ×1, nobody
  loses points), or casual coins. A drawn hand pays nobody.
- House rules from rulebook §7: minimum points (0/3/5), Joker discard rule (locked / burn / dead hand), point
  cap, payout mode, multiple winners, missed-win lock, kong pay on a draw, claim timer.
- AI difficulty per opponent:
  - **Easy:** shape-only play with noise; misses calls.
  - **Normal:** tile efficiency with Jokers, value-aware toward the minimum points.
  - **Hard:** Normal plus defence. With an LLM configured, a Hard bot shortlists its moves and lets **Qwen**
    choose one, with a fallback on any error or timeout. Its reasons appear in the game log.
- UI: white banner, green table, no wall drawn (saves space). Each player's discards sit in front of them and
  flowers are stacked near their seat. Animated Chi/Pong/Kong/Win call-outs. A right panel shows the Joker
  card and the pattern-points reference. ID/EN language toggle.
- Player faces from DiceBear (`jonna-kids`), hashed from each player's name. The browser loads them from
  api.dicebear.com, so they need internet access; the name is sent as the seed.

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
| `LLM_TIMEOUT_S` | `8` | Per-move timeout; the heuristic move is used after it |
| `LLM_DISABLE_THINKING` | `true` | Sends `chat_template_kwargs.enable_thinking=false` for fast answers |
| `BOT_DELAY_S` | `1.0` | Multiplier for all bot pacing (thinking, claim reaction, pause after a discard); the lobby also has Slow / Normal / Fast |
| `CORS_ORIGINS` | `http://localhost:5173` | Allowed browser origins |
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

## Tests and tools
```bash
cd backend
.venv/bin/python -m pytest              # engine, scoring, claims, WebSocket flow
.venv/bin/ruff check app tests
.venv/bin/python -m app.sim --games 200 --levels easy,normal,hard,normal   # bot-vs-bot simulation
cd ../frontend && npm run build         # strict type-check + bundle
```

## Architecture
```
backend/app/
  engine/    tiles, wall, joker, hand (wildcard decomposition), scoring, rules, game (state machine), settlement (+ Match)
  ai/        heuristic.py (easy/normal/hard), llm.py (Qwen adapter with fallback)
  server/    session.py: one match = human seat 0 + 3 bots, driven over a WebSocket
  main.py    under BASE_PATH (/mahjong): REST GET /api/health, GET /api/config, POST /api/games · WS /ws/games/{id}
  sim.py     headless simulator
frontend/src/
  components/ Table (felt, compass, ponds, flowers, avatars, your hand), ActionBar, ScoreScreen, SidePanel, Lobby, Tile (SVG)
  store.ts    Zustand store + WebSocket client;  i18n.ts  ID/EN strings
```
The server is authoritative and sends each client only its own view; opponents' hands stay hidden until the
hand ends.

### WebSocket protocol
- Client → server: `{"type":"action","action":{...}}` (`discard` + `tile`, `kong` + `kind`, `win`, `pong`,
  `chi` + `tiles`, `pass`), `{"type":"next"}` to start the next hand, `{"type":"sync"}`.
- Server → client: `{"type":"state", view, events, match, hand_end, deadline_ms, notes}`. The first message
  also carries `rules` and the `reference` point table.
