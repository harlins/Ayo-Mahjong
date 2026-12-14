"""FastAPI entry point: REST for setup, WebSocket for play, static files for the built frontend."""

from __future__ import annotations

import logging
from typing import Literal

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .config import settings
from .engine.rules import HouseRules
from .engine.scoring import reference_table
from .server.session import store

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


@app.post(f"{BASE}/api/games")
def new_game(req: NewGame) -> dict:
    if len(req.opponents) != 3:
        raise HTTPException(400, "need exactly 3 opponents")
    rules = HouseRules.from_dict(req.rules)
    s = store.create(rules=rules, opponents=list(req.opponents), use_llm=req.use_llm,
                     seed=req.seed, player_name=req.player_name[:20] or "You",
                     bot_speed=req.bot_speed)
    return {"id": s.id}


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


# Serve the built frontend (npm run build) when present.
dist = settings.frontend_dist
if dist.exists():
    app.mount(f"{BASE}/assets", StaticFiles(directory=dist / "assets"), name="assets")

    @app.get(BASE + "/{path:path}")
    def spa(path: str) -> FileResponse:
        f = (dist / path).resolve()
        if path and f.is_file() and dist.resolve() in f.parents:
            return FileResponse(f)
        return FileResponse(dist / "index.html")
