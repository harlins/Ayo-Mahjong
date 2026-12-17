"""Settings from environment / backend/.env."""

from __future__ import annotations

from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BACKEND_DIR / ".env", extra="ignore")

    llm_enabled: bool = False
    llm_base_url: str = "http://localhost:8000/v1"
    llm_api_key: str = "EMPTY"
    llm_model: str = "vllm/Qwen4-35B-A3B"
    llm_timeout_s: float = 8.0
    llm_disable_thinking: bool = True

    bot_delay_s: float = 1.0  # multiplier for all bot pacing (0 = instant, used by tests)
    frontend_dist: Path = BACKEND_DIR.parent / "frontend" / "dist"
    # a development copy of the standalone build (another worktree's frontend/dist-standalone), served at
    # {base_path}/ts-dev/ so work in progress never touches the live /ts/ files; unset = not served
    standalone_dev_dir: Path | None = None
    cors_origins: str = "http://localhost:5173"
    data_dir: Path = BACKEND_DIR / "data"  # gambling wallets (SQLite), one row per device
    # the statistics dashboard ({base_path}/stats): unset = open to anyone with the link; set = add ?key=...
    stats_key: str | None = None
    base_path: str = "/mahjong"  # URL prefix for the app, API and WebSocket ("" = site root)

    def model_post_init(self, _ctx: object) -> None:
        self.base_path = ("/" + self.base_path.strip("/")) if self.base_path.strip("/") else ""


settings = Settings()
