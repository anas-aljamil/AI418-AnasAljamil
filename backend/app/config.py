"""Application settings, read from the repository's .env file and the environment."""

from datetime import datetime
from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import URL

REPO_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=REPO_ROOT / ".env", extra="ignore", env_ignore_empty=True)

    db_host: str = "127.0.0.1"
    db_port: int = 3306
    db_user: str = "root"
    db_password: str = ""
    db_name: str = "mawjood"
    # Connection collation. MySQL 8.0 everywhere except the alwaysdata server, which runs
    # MariaDB and sets utf8mb4_uca1400_ai_ci (scripts/alwaysdata.py, docs/deploy-alwaysdata.md).
    db_collation: str = "utf8mb4_0900_ai_ci"

    # Signing key for access and refresh tokens; must be long and random.
    jwt_secret: str = Field(min_length=32)
    access_token_minutes: int = 15
    refresh_token_days: int = 7
    # Set to true behind HTTPS so the refresh cookie is only sent over TLS.
    cookie_secure: bool = False

    # Browser origins allowed to call the API (the Expo web dev server by default).
    cors_origins: list[str] = ["http://localhost:8081", "http://127.0.0.1:8081"]
    # Also allowed: the browser version opened from a phone on the same Wi-Fi, i.e. the web
    # build served on port 8081 at a private network address (10.x, 172.16-31.x, 192.168.x),
    # so it keeps working when the computer's Wi-Fi address changes (docs/run-on-phone.md).
    cors_origin_regex: str | None = (
        r"^http://(10(\.\d{1,3}){3}|192\.168(\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2}):8081$"
    )

    # The exported browser version (cd app && npm run export:web), served by the API at /
    # when present, so the page and the API share one address (the public link needs this).
    web_dir: Path = REPO_ROOT / "app" / "dist"

    login_attempts_per_minute: int = 5
    signups_per_minute: int = 5
    # Self sign-up accepts only addresses at this domain (there is no email verification).
    signup_email_domain: str = "upm.edu.sa"
    messages_per_minute: int = 20
    # The Help and contact form, per client address (it is open without an account).
    contact_messages_per_minute: int = 3
    # "Forgot password" requests and resets, per client address and per email (2026-11-18).
    password_resets_per_minute: int = 3

    # Outgoing mail (only the reset link). Without smtp_host, mail is written to outbox_dir.
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_starttls: bool = True
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = ""
    outbox_dir: Path = REPO_ROOT / "backend" / "outbox"
    # Where reset links point when a request did not come through the public link's tunnel.
    public_url: str = "http://localhost:8000"

    # alwaysdata only: a file the deploy rewrites; when it changes, the API stops and is started
    # again with the new code (app/core/restart.py). Empty = off.
    restart_file: Path | None = None

    # Freeze the API clock for screenshots and demos, e.g. 2026-10-05T07:00:00Z. Empty = real time.
    demo_now: datetime | None = None

    def database_url(self, database: str | None = None) -> URL:
        return URL.create(
            "mysql+pymysql",
            username=self.db_user,
            password=self.db_password,
            host=self.db_host,
            port=self.db_port,
            database=database or self.db_name,
            query={"charset": "utf8mb4"},
        )


@lru_cache
def get_settings() -> Settings:
    return Settings()
