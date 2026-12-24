"""Settings from environment variables, with development defaults.

Every variable is documented in `.env.example` at the repo root.
"""

import os
from datetime import UTC, date, datetime
from functools import lru_cache
from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# ``uuidgen`` prints 36 characters, so its output is long enough.
ADMIN_TOKEN_MIN = 32
# The characters a URL fragment carries without escaping, so ``/admin#token=...`` arrives as typed.
_TOKEN_CHARS = frozenset("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")

REPO_ROOT = Path(__file__).resolve().parents[2]
# The app's one version (ideas/architecture.md, Versioning), sent in every ``welcome``.
APP_VERSION = (REPO_ROOT / "VERSION").read_text(encoding="utf-8").strip()
# The commit the image was built from and when it was made, since most updates on ``stable``
# keep the version. Unset outside an image built by the Makefile.
BUILD_COMMIT = os.environ.get("BUILD_COMMIT") or None
BUILD_TIMESTAMP = int(os.environ.get("BUILD_TIMESTAMP") or 0)
BUILD_DATE = (
    datetime.fromtimestamp(BUILD_TIMESTAMP, UTC).date().isoformat() if BUILD_TIMESTAMP else None
)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=REPO_ROOT / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    database_url: str = "postgresql://jbi:jbi@localhost:5432/jbi"
    public_base_url: str = "http://localhost:5173"
    room_ttl_days: int = 3
    # How often the cleanup task deletes rooms past their ``expires_at`` (section 4's
    # ``any -> deleted``). Hourly is far finer than a 3-day TTL needs; it is the
    # interval a self-hoster can lower when they want the rows gone sooner. It has to
    # stay positive: the task sleeps on it between passes, and ``0`` would turn that
    # loop into a spin issuing a delete as fast as the pool can serve one, so a typo
    # here refuses to start the app rather than hammering Postgres for its lifetime.
    room_cleanup_interval_seconds: int = Field(default=3600, gt=0)
    # How long a finished room outlives its game before cleanup deletes it. Players keep
    # the result in their own browser, saved when the final standings arrive; the grace
    # is for the phone that locked on the last question and reconnects later to receive
    # them. Zero is not free: such a player finds the room gone and no result kept.
    finished_room_grace_minutes: int = Field(default=60, ge=0)
    rooms_per_ip_per_hour: int = 30
    max_players_per_room: int = 50
    # Websockets held open at once, each counted from its upgrade. It has to sit under uvicorn's
    # ``--limit-concurrency``, which counts every connection and answers 503 past it: the gap
    # is what keeps ``/api/health``, joins and the page itself answering when the sockets are
    # full. A socket past it is closed with 1013, and the client retries on its backoff.
    max_sockets: int = Field(default=2250, gt=0)
    # Whether hosts can list a room on Home. Off by default, the list is always empty.
    public_rooms: bool = False
    # Whether hosts can pick Random Events Only, a round of nothing but the NPCs' questions.
    random_event_game_mode: bool = False
    # Whether hosts can pick KGP Recon, kept off until its pack holds enough photos.
    kgp_recon_game_mode: bool = False
    # The day the daily counts as #1; its number shows in what players share.
    daily_first_day: date = date(2026, 10, 31)
    packs_dir: Path = Path("../data/packs")
    # Set by ``make dev-server``: Vite serves ``client/public``, so a missing or stale build
    # must not decide which question pictures exist.
    client_pictures: str = ""
    # The same for the map's tiles, which ``make gen-map`` writes to ``client/public``.
    client_map: str = ""
    log_level: Literal["debug", "info", "warning", "error"] = "info"
    # The operator's key to ``/admin``. Empty, the admin routes do not exist.
    admin_token: str = ""
    # The scraper's key to ``/metrics``. Empty, ``/metrics`` does not exist.
    metrics_token: str = ""
    # Where profiles go (Pyroscope or Grafana Cloud Profiles). Empty, the profiler never starts.
    pyroscope_server_address: str = ""
    pyroscope_basic_auth_user: str = ""
    pyroscope_basic_auth_password: str = ""
    pyroscope_tenant_id: str = ""
    # Where browsers send errors and Web Vitals (a Faro receiver). Empty, the SDK is never loaded.
    faro_url: str = ""

    @field_validator("faro_url")
    @classmethod
    def _faro_url_is_a_path_or_web_address(cls, url: str) -> str:
        if not url or (url.startswith("/") and not url.startswith("//")):
            return url
        parts = urlsplit(url)
        if parts.scheme in ("http", "https") and parts.netloc:
            return url
        raise ValueError(
            "FARO_URL must be a path on this site (/faro/collect) or an http(s) address"
        )

    @field_validator("admin_token")
    @classmethod
    def _admin_token_strong_enough(cls, token: str) -> str:
        return _check_token(token, "ADMIN_TOKEN", "/admin")

    @field_validator("metrics_token")
    @classmethod
    def _metrics_token_strong_enough(cls, token: str) -> str:
        return _check_token(token, "METRICS_TOKEN", "/metrics")


def _check_token(token: str, env_var: str, route: str) -> str:
    if not token:
        return token
    if len(token) < ADMIN_TOKEN_MIN:
        raise ValueError(
            f"{env_var} is {len(token)} characters; it needs at least {ADMIN_TOKEN_MIN}."
            f" Make one with `openssl rand -hex 32`, or unset it to turn {route} off"
        )
    if not set(token) <= _TOKEN_CHARS:
        raise ValueError(
            f"{env_var} may only hold letters, digits and - . _ ~,"
            " so it survives a URL fragment as typed"
        )
    return token


@lru_cache
def get_settings() -> Settings:
    return Settings()
