"""FastAPI entry point: REST for setup, WebSocket for play, static files for the built frontend."""

from __future__ import annotations

import json
import logging
import mimetypes
import re
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, ValidationError

from .config import settings
from .engine.rules import HouseRules

# the PWA manifest: Python's table does not know the extension
mimetypes.add_type("application/manifest+json", ".webmanifest")
# files that must be revalidated on every load, or an installed app keeps an old build
NO_CACHE = {"sw.js", "manifest.webmanifest"}
from .engine.scoring import reference_table
from .server.session import get_stats, get_wallets, store
from .server.stats import EVENTS, PLATFORMS, SOURCES
from .server.wallets import START_COINS, valid_device

logging.basicConfig(level=logging.INFO)

app = FastAPI(title="Joker Mahjong Indonesia")
BASE = settings.base_path  # e.g. "/mahjong"; everything is served under it
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.cors_origins.split(",") if o.strip()],
    allow_methods=["*"],
    allow_headers=["*"],
)

Level = Literal["easy", "normal", "hard"]


class NewGame(BaseModel):
    rules: dict = Field(default_factory=dict)
    opponents: list[Level] = Field(default_factory=lambda: ["normal", "normal", "normal"])
    use_llm: bool = False
    seed: int | None = None
    player_name: str = "You"
    bot_speed: Literal["slow", "normal", "fast"] = "normal"
    device_id: str | None = None


@app.get(f"{BASE}/api/health")
def health() -> dict:
    return {"ok": True}


@app.get(f"{BASE}/api/config")
def config() -> dict:
    rules = HouseRules()
    return {
        "llm_available": settings.llm_enabled,
        "llm_model": settings.llm_model if settings.llm_enabled else None,
        "defaults": rules.to_dict(),
        "reference": reference_table(rules),
    }


class StatsEvent(BaseModel):
    device: str = Field(max_length=64)
    event: str = Field(max_length=16)
    installed: bool = False  # opened as an installed app (display-mode standalone)
    platform: str = Field("other", max_length=16)
    ruleset: str | None = Field(None, max_length=24)
    mode: str | None = Field(None, max_length=24)
    version: str | None = Field(None, max_length=40)
    game: str | None = Field(None, max_length=32, pattern=r"^[0-9a-f-]+$")  # a random id per game
    round: int | None = Field(None, ge=1, le=10_000)  # event "round": this many rounds are finished
    done: bool | None = None  # the last round of a tournament
    levels: str | None = Field(None, pattern=r"^(easy|normal|hard)(,(easy|normal|hard)){2}$")  # bots in seats 1-3
    winners: str | None = Field(None, pattern=r"^([0-3](,[0-3]){0,2})?$")  # winning seats (0 = the player); "" = draw
    zimo: bool | None = None
    loser: int | None = Field(None, ge=0, le=3)  # the seat that threw the winning tile
    points: int | None = Field(None, ge=0, le=10_000)
    jokers: bool | None = None
    places: str | None = Field(None, pattern=r"^[1-4](,[1-4]){3}$")  # end of a tournament, by seat


def _record(app_name: str, e: StatsEvent) -> None:
    """Usage statistics (server/stats.py); anything malformed is dropped. Always 204: the app also uses this
    call as its "can I reach the server" check, where any answer counts."""
    if e.event in EVENTS and valid_device(e.device):
        d = e.model_dump()
        d["app"] = app_name
        d["platform"] = e.platform if e.platform in PLATFORMS else "other"
        get_stats().add(d)


@app.post(f"{BASE}/api/stats", status_code=204)
def stats_event(e: StatsEvent) -> None:
    # the game at {BASE}/ is the development preview since production moved to GitHub Pages ("main" is its
    # history from before, when it was the live game)
    _record("dev", e)


@app.post(f"{BASE}/ext/api/stats", status_code=204, include_in_schema=False)
async def stats_event_external(request: Request) -> None:
    """Statistics from a copy of the game hosted elsewhere (its build has VITE_STATS_URL pointing here). The
    page sends a plain-text JSON body with fetch mode no-cors, so no CORS preflight or headers are needed; it is
    counted under app "ext:<host of the page>"."""
    try:
        e = StatsEvent.model_validate(json.loads(await request.body()))
    except (ValueError, ValidationError):
        return
    origin = request.headers.get("origin") or request.headers.get("referer") or ""
    m = re.match(r"https?://([a-z0-9.-]{1,60})", origin.lower())
    _record(f"ext:{m.group(1)}" if m else "ext", e)


def _stats_allowed(key: str | None) -> None:
    if settings.stats_key and key != settings.stats_key:
        raise HTTPException(404)


@app.get(f"{BASE}/api/stats/summary", include_in_schema=False)
def stats_summary(days: int = 30, key: str | None = None, source: str = "prod") -> dict:
    _stats_allowed(key)
    return get_stats().summary(days=max(0, min(days, 365)), source=source if source in SOURCES else "prod")


@app.get(f"{BASE}/stats", include_in_schema=False)
def stats_page(key: str | None = None) -> HTMLResponse:
    """The statistics dashboard: one page that reads /api/stats/summary."""
    _stats_allowed(key)
    html = (Path(__file__).parent / "server" / "stats_page.html").read_text(encoding="utf-8")
    return HTMLResponse(html, headers={"Cache-Control": "no-cache"})


@app.post(f"{BASE}/api/games")
def new_game(req: NewGame) -> dict:
    if len(req.opponents) != 3:
        raise HTTPException(400, "need exactly 3 opponents")
    rules = HouseRules.from_dict(req.rules)
    if rules.match_mode == "gambling" and not valid_device(req.device_id):
        raise HTTPException(400, "gambling needs a device_id")
    if req.device_id is not None and not valid_device(req.device_id):
        req.device_id = None
    s = store.create(rules=rules, opponents=list(req.opponents), use_llm=req.use_llm,
                     seed=req.seed, player_name=req.player_name[:20] or "You",
                     bot_speed=req.bot_speed, device_id=req.device_id)
    return {"id": s.id}


def _device(device_id: str) -> str:
    if not valid_device(device_id):
        raise HTTPException(400, "bad device id")
    return device_id


@app.get(BASE + "/api/devices/{device_id}/game")
def active_game(device_id: str) -> dict:
    """The game this device was playing, to resume after a refresh."""
    s = store.active_for(_device(device_id))
    if s is None:
        raise HTTPException(404, "no game")
    return {"id": s.id, "mode": s.rules.match_mode, "over": s.match.over}


@app.get(BASE + "/api/wallet/{device_id}")
def wallet(device_id: str) -> dict:
    w = get_wallets().get(_device(device_id))
    return {**w, "start_coins": START_COINS, "bankrupt": w["player"] <= 0}


@app.post(BASE + "/api/wallet/{device_id}/reset")
def wallet_reset(device_id: str) -> dict:
    try:
        w = get_wallets().reset_player(_device(device_id))
    except ValueError:
        raise HTTPException(409, "you still have coins") from None
    return {**w, "start_coins": START_COINS, "bankrupt": False}


@app.websocket(BASE + "/ws/games/{sid}")
async def play(ws: WebSocket, sid: str) -> None:
    session = store.get(sid)
    await ws.accept()
    if session is None:
        await ws.send_json({"type": "error", "message": "game not found"})
        await ws.close()
        return
    await session.attach(ws)
    try:
        while True:
            msg = await ws.receive_json()
            if isinstance(msg, dict):
                await session.receive(msg)
    except WebSocketDisconnect:
        session.detach(ws)


if BASE:
    @app.get("/", include_in_schema=False)
    def root_redirect() -> RedirectResponse:
        return RedirectResponse(f"{BASE}/")

    @app.get(BASE, include_in_schema=False)
    def base_redirect() -> RedirectResponse:
        return RedirectResponse(f"{BASE}/")


class _NoCacheHtml(StaticFiles):
    """index.html must be revalidated, or a phone keeps the old page (and its old asset names) after a
    deploy; the hashed assets can be cached for good."""

    async def get_response(self, path, scope):  # type: ignore[no-untyped-def]
        resp = await super().get_response(path, scope)
        if resp.headers.get("content-type", "").startswith("text/html") or path in NO_CACHE:
            resp.headers["Cache-Control"] = "no-cache"
        elif path.startswith("assets/"):
            resp.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        return resp


# /ts/ (the standalone build next to the Python one) and /ts-dev/ (the development preview) are gone: the game
# at {BASE}/ is the development preview now. Old links and installed copies are sent there.
def _old_preview(rest: str = "") -> RedirectResponse:
    return RedirectResponse(f"{BASE}/", status_code=301)


for _old in ("ts", "ts-dev"):
    app.get(f"{BASE}/{_old}", include_in_schema=False)(_old_preview)
    app.get(f"{BASE}/{_old}/{{rest:path}}", include_in_schema=False)(_old_preview)


# The game itself at {BASE}/: the standalone build (TypeScript engine) from STANDALONE_DIR, the development
# preview (production is GitHub Pages). The Python server build (frontend/dist, engine + bots in this process,
# the Qwen opponent) is archived: it is only served when there is no standalone build. The API and WebSocket
# above stay for it.
dist = settings.frontend_dist
standalone = settings.standalone_dir
if standalone.exists():
    app.mount(BASE or "/", _NoCacheHtml(directory=standalone, html=True), name="game")
elif dist.exists():
    app.mount(f"{BASE}/assets", StaticFiles(directory=dist / "assets"), name="assets")

    @app.get(BASE + "/{path:path}")
    def spa(path: str) -> FileResponse:
        f = (dist / path).resolve()
        if path and f.is_file() and dist.resolve() in f.parents:
            return FileResponse(f, headers={"Cache-Control": "no-cache"} if path in NO_CACHE else None)
        # no-cache: the browser revalidates the page on every load, so a new build (new hashed bundle) is picked
        # up by a plain refresh; the hashed /assets files themselves can stay cached
        return FileResponse(dist / "index.html", headers={"Cache-Control": "no-cache"})
