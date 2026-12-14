# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Changed
- The game, API and WebSocket are served under `/mahjong` (`BASE_PATH`), e.g. `http://<host>:8765/mahjong/`,
  so the app can sit behind a reverse proxy on the same path. `/` redirects there.
- Bot pacing: difficulty-based thinking and claim-reaction times, a pause after each discard, and a
  Slow / Normal / Fast setting; `BOT_DELAY_S` is now a multiplier (default 1.0).

### Added
- Joker Mahjong Indonesia game following the Mahjong Indonesia / PB ORAMA rulebook: 144 tiles, Joker
  indicator and sequence, flower exchange, tail draws, Chi/Pong/Kong/Win with claim priority, robbing the
  kong, instant wins, Joker discard rules and Dead Hand.
- Itemised scoring with English + Chinese + local names, minimum points, point cap, and settlements:
  tournament where losers pay (default: self-drawn ×8 split by 3, discarder alone pays ×6), the optional
  ORAMA 2026 non-negative conversion, and casual coins.
- Python FastAPI backend with WebSocket play, a headless simulator, and three AI levels (Easy, Normal, Hard).
  Hard can use a Qwen model through an OpenAI-compatible endpoint (`LLM_*` settings).
- React + TypeScript frontend: original SVG tiles with Arabic indices, Mahjongo-style table without wall,
  discards in front of each player, animated call-outs, Joker card and pattern-points side panel, score screen,
  lobby with house rules, ID/EN toggle.
