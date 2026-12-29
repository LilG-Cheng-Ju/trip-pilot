"""Application configuration loaded from environment variables."""

from functools import lru_cache
from typing import Any, Literal
from urllib.parse import urlsplit

from pydantic import SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


def _validate_http_origin(
    value: str,
    *,
    field_name: str,
    allow_path: bool = False,
) -> str:
    """Validate an HTTP(S) base URL and normalize trailing slashes."""
    trimmed = value.strip().rstrip("/")
    parsed = urlsplit(trimmed)
    if (
        parsed.scheme not in {"http", "https"}
        or not parsed.netloc
        or not parsed.hostname
    ):
        raise ValueError(f"{field_name} must be a valid http:// or https:// URL")
    if (
        parsed.username is not None
        or parsed.password is not None
        or "@" in parsed.netloc
    ):
        raise ValueError(f"{field_name} must not contain userinfo credentials")
    if parsed.query or parsed.fragment:
        raise ValueError(f"{field_name} must not contain query or fragment")
    if not allow_path and parsed.path:
        raise ValueError(f"{field_name} must be a canonical origin without a path")
    return trimmed


def resolve_public_origin(
    base_url: str,
    forwarded_proto: str | None = None,
    *,
    public_base_url: str | None = None,
) -> str:
    """Resolve canonical public origin without trailing slash."""
    if public_base_url:
        return public_base_url.rstrip("/")
    base = base_url.rstrip("/")
    proto = (forwarded_proto or "").split(",")[0].strip().lower()
    if proto == "https" and base.startswith("http://"):
        return "https://" + base[len("http://") :]
    return base


class Settings(BaseSettings):
    """Typed runtime settings with fail-closed defaults for production."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Tripilot API"
    app_version: str = "0.14.10-beta"
    app_env: Literal["DEV", "PROD"] = "PROD"

    # Strictly honored only when app_env == "DEV".
    dev_user_id: str | None = None

    database_url: str = "sqlite+aiosqlite:///./tripilot.db"
    # Optional PostgreSQL schema for sharing an existing Supabase/Postgres DB.
    db_schema: str | None = None

    cors_origins: str = "http://localhost:4200"
    # Optional canonical public origin override for OAuth 2.1 issuer/resource discovery.
    public_base_url: str | None = None
    # Angular frontend base URL for interactive OAuth 2.1 consent redirects.
    # Unset -> "http://localhost:4200" in DEV, or first https:// CORS origin in PROD.
    frontend_base_url: str | None = None
    osrm_base_url: str = "https://router.project-osrm.org"
    google_places_api_key: SecretStr | None = None
    firebase_credentials_path: str | None = None

    # Comma-separated developer/admin emails (always exempt from rate limits).
    admin_emails: str = ""
    # Optional invite-only allowlist; when non-empty, unlisted Firebase users get 403.
    allowed_emails: str = ""
    # When None, rate limiting defaults to enabled in PROD and disabled in DEV.
    rate_limit_enabled: bool | None = None
    rate_limit_places_per_min: int = 30
    rate_limit_public_per_min: int = 60
    # Number of trusted reverse-proxy hops appending real client IPs to X-Forwarded-For
    # (1 for Cloud Run / single edge proxy; 0 to use request.client.host directly).
    trusted_proxy_hops: int = 1

    @field_validator("app_env", mode="before")
    @classmethod
    def _normalize_app_env(cls, value: Any) -> Any:
        if value is None:
            return "PROD"
        if isinstance(value, str):
            stripped = value.strip()
            return stripped.upper() if stripped else "PROD"
        return value

    @field_validator("cors_origins")
    @classmethod
    def _reject_wildcard_cors_origins(cls, value: str) -> str:
        origins = [origin.strip() for origin in value.split(",") if origin.strip()]
        if "*" in origins:
            raise ValueError(
                "CORS_ORIGINS cannot contain wildcard '*' when credentials are enabled"
            )
        return value

    @field_validator(
        "db_schema",
        "dev_user_id",
        "public_base_url",
        "frontend_base_url",
        "google_places_api_key",
        "firebase_credentials_path",
        "rate_limit_enabled",
        mode="before",
    )
    @classmethod
    def _empty_string_to_none(cls, value: Any) -> Any:
        if isinstance(value, str):
            stripped = value.strip()
            return stripped if stripped else None
        return value

    @field_validator("public_base_url")
    @classmethod
    def _validate_public_base_url(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _validate_http_origin(
            value, field_name="PUBLIC_BASE_URL", allow_path=False
        )

    @field_validator("trusted_proxy_hops")
    @classmethod
    def _validate_trusted_proxy_hops(cls, value: int) -> int:
        if value < 0 or value > 5:
            raise ValueError("TRUSTED_PROXY_HOPS must be between 0 and 5")
        return value

    def model_post_init(self, __context: Any) -> None:
        if (
            not self.is_dev
            and self.public_base_url is not None
            and not self.public_base_url.startswith("https://")
        ):
            raise ValueError("PUBLIC_BASE_URL must use https:// when APP_ENV=PROD")

    @field_validator("frontend_base_url")
    @classmethod
    def _validate_frontend_base_url(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _validate_http_origin(
            value, field_name="FRONTEND_BASE_URL", allow_path=True
        )

    @property
    def resolved_frontend_base_url(self) -> str | None:
        """Resolve consent frontend origin (None in PROD without HTTPS)."""
        if self.frontend_base_url is not None:
            return self.frontend_base_url
        if self.is_dev:
            return "http://localhost:4200"
        for origin in self.cors_origin_list:
            normalized = origin.rstrip("/")
            if normalized.startswith("https://"):
                return normalized
        return None

    @property
    def is_dev(self) -> bool:
        return self.app_env == "DEV"

    @property
    def is_rate_limit_enabled(self) -> bool:
        return (
            self.rate_limit_enabled
            if self.rate_limit_enabled is not None
            else (not self.is_dev)
        )

    @property
    def admin_email_set(self) -> frozenset[str]:
        return frozenset(
            email.strip().lower()
            for email in self.admin_emails.split(",")
            if email.strip()
        )

    @property
    def allowed_email_set(self) -> frozenset[str]:
        return frozenset(
            email.strip().lower()
            for email in self.allowed_emails.split(",")
            if email.strip()
        )

    @property
    def cors_origin_list(self) -> list[str]:
        return [
            origin.strip()
            for origin in self.cors_origins.split(",")
            if origin.strip()
        ]


@lru_cache
def get_settings() -> Settings:
    """Return a cached Settings instance."""
    return Settings()
