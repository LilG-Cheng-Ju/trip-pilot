"""SQLAlchemy ORM model factory for MCP OAuth 2.1 clients, codes, grants, and tokens."""

import secrets
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

import sqlalchemy as sa
from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, String, Text
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


def utcnow() -> datetime:
    """Return the current timezone-aware UTC timestamp."""
    return datetime.now(UTC)


@dataclass(frozen=True)
class OAuthModels:
    """Bound SQLAlchemy ORM model classes produced by ``create_oauth_models``."""

    client: type[Any]
    auth_request: type[Any]
    grant: type[Any]
    authorization_code: type[Any]
    token: type[Any]


def create_oauth_models(
    base: type[DeclarativeBase],
    *,
    user_fk: str = "users.id",
) -> OAuthModels:
    """Bind the 5 OAuth 2.1 ORM models to a host SQLAlchemy ``DeclarativeBase``."""

    class OAuthClient(base):  # type: ignore[valid-type,misc]
        """Registered OAuth 2.1 client (dynamic RFC 7591 or static admin)."""

        __tablename__ = "oauth_clients"
        __mapper_args__ = {"confirm_deleted_rows": False}

        id: Mapped[str] = mapped_column(
            String(36), primary_key=True, default=lambda: str(uuid.uuid4())
        )
        # Table-level UNIQUE constraint guarantees PostgreSQL FK references succeed.
        client_id: Mapped[str] = mapped_column(String(128), unique=True, nullable=False)
        client_secret_hash: Mapped[str | None] = mapped_column(
            String(64), nullable=True
        )
        client_name: Mapped[str] = mapped_column(String(160), nullable=False)
        redirect_uris: Mapped[list[str]] = mapped_column(
            JSON, nullable=False, default=list
        )
        grant_types: Mapped[list[str]] = mapped_column(
            JSON, nullable=False, default=list
        )
        response_types: Mapped[list[str]] = mapped_column(
            JSON, nullable=False, default=list
        )
        token_endpoint_auth_method: Mapped[str] = mapped_column(
            String(32), nullable=False, default="none", server_default="none"
        )
        scopes: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
        is_dynamic: Mapped[bool] = mapped_column(
            Boolean, nullable=False, default=True, server_default=sa.true()
        )
        is_active: Mapped[bool] = mapped_column(
            Boolean, nullable=False, default=True, server_default=sa.true()
        )
        created_by_user_id: Mapped[str | None] = mapped_column(
            String(36),
            ForeignKey(user_fk, ondelete="SET NULL"),
            index=True,
            nullable=True,
        )
        created_at: Mapped[datetime] = mapped_column(
            DateTime(timezone=True), nullable=False, default=utcnow
        )
        updated_at: Mapped[datetime] = mapped_column(
            DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
        )

    class OAuthAuthRequest(base):  # type: ignore[valid-type,misc]
        """Opaque short-lived server-side ticket for interactive user consent."""

        __tablename__ = "oauth_auth_requests"
        __mapper_args__ = {"confirm_deleted_rows": False}

        id: Mapped[str] = mapped_column(
            String(64), primary_key=True, default=lambda: secrets.token_urlsafe(32)
        )
        client_id: Mapped[str] = mapped_column(
            String(128),
            ForeignKey("oauth_clients.client_id", ondelete="CASCADE"),
            index=True,
            nullable=False,
        )
        redirect_uri: Mapped[str] = mapped_column(String(1024), nullable=False)
        state: Mapped[str | None] = mapped_column(Text, nullable=True)
        requested_scopes: Mapped[list[str]] = mapped_column(
            JSON, nullable=False, default=list
        )
        resource: Mapped[str | None] = mapped_column(String(512), nullable=True)
        code_challenge: Mapped[str | None] = mapped_column(String(128), nullable=True)
        code_challenge_method: Mapped[str | None] = mapped_column(
            String(16), nullable=True
        )
        expires_at: Mapped[datetime] = mapped_column(
            DateTime(timezone=True), index=True, nullable=False
        )
        consumed_at: Mapped[datetime | None] = mapped_column(
            DateTime(timezone=True), nullable=True
        )
        created_at: Mapped[datetime] = mapped_column(
            DateTime(timezone=True), nullable=False, default=utcnow
        )

    class OAuthGrant(base):  # type: ignore[valid-type,misc]
        """Persistent user-to-client authorization grant backing issued OAuth tokens."""

        __tablename__ = "oauth_grants"
        __mapper_args__ = {"confirm_deleted_rows": False}

        id: Mapped[str] = mapped_column(
            String(36), primary_key=True, default=lambda: str(uuid.uuid4())
        )
        user_id: Mapped[str] = mapped_column(
            String(36),
            ForeignKey(user_fk, ondelete="CASCADE"),
            index=True,
            nullable=False,
        )
        client_id: Mapped[str] = mapped_column(
            String(128),
            ForeignKey("oauth_clients.client_id", ondelete="CASCADE"),
            index=True,
            nullable=False,
        )
        scopes: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
        resource: Mapped[str | None] = mapped_column(String(512), nullable=True)
        last_used_at: Mapped[datetime | None] = mapped_column(
            DateTime(timezone=True), nullable=True
        )
        revoked_at: Mapped[datetime | None] = mapped_column(
            DateTime(timezone=True), nullable=True
        )
        created_at: Mapped[datetime] = mapped_column(
            DateTime(timezone=True), nullable=False, default=utcnow
        )

    class OAuthAuthorizationCode(base):  # type: ignore[valid-type,misc]
        """Single-use, 60-second OAuth 2.1 authorization code (SHA-256 hashed)."""

        __tablename__ = "oauth_authorization_codes"
        __mapper_args__ = {"confirm_deleted_rows": False}

        id: Mapped[str] = mapped_column(
            String(36), primary_key=True, default=lambda: str(uuid.uuid4())
        )
        code_hash: Mapped[str] = mapped_column(
            String(64), unique=True, index=True, nullable=False
        )
        client_id: Mapped[str] = mapped_column(
            String(128),
            ForeignKey("oauth_clients.client_id", ondelete="CASCADE"),
            index=True,
            nullable=False,
        )
        user_id: Mapped[str] = mapped_column(
            String(36),
            ForeignKey(user_fk, ondelete="CASCADE"),
            index=True,
            nullable=False,
        )
        grant_id: Mapped[str | None] = mapped_column(
            String(36),
            ForeignKey("oauth_grants.id", ondelete="SET NULL"),
            index=True,
            nullable=True,
        )
        redirect_uri: Mapped[str] = mapped_column(String(1024), nullable=False)
        scopes: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
        resource: Mapped[str | None] = mapped_column(String(512), nullable=True)
        code_challenge: Mapped[str | None] = mapped_column(String(128), nullable=True)
        code_challenge_method: Mapped[str | None] = mapped_column(
            String(16), nullable=True
        )
        expires_at: Mapped[datetime] = mapped_column(
            DateTime(timezone=True), index=True, nullable=False
        )
        used_at: Mapped[datetime | None] = mapped_column(
            DateTime(timezone=True), nullable=True
        )
        created_at: Mapped[datetime] = mapped_column(
            DateTime(timezone=True), nullable=False, default=utcnow
        )

    class OAuthToken(base):  # type: ignore[valid-type,misc]
        """Hashed OAuth 2.1 access or refresh token bound to an OAuthGrant."""

        __tablename__ = "oauth_tokens"
        __mapper_args__ = {"confirm_deleted_rows": False}

        id: Mapped[str] = mapped_column(
            String(36), primary_key=True, default=lambda: str(uuid.uuid4())
        )
        grant_id: Mapped[str] = mapped_column(
            String(36),
            ForeignKey("oauth_grants.id", ondelete="CASCADE"),
            index=True,
            nullable=False,
        )
        token_type: Mapped[str] = mapped_column(String(16), nullable=False)
        token_hash: Mapped[str] = mapped_column(
            String(64), unique=True, index=True, nullable=False
        )
        token_prefix: Mapped[str] = mapped_column(String(16), nullable=False)
        scopes: Mapped[list[str] | None] = mapped_column(JSON, nullable=True)
        expires_at: Mapped[datetime] = mapped_column(
            DateTime(timezone=True), index=True, nullable=False
        )
        rotated_at: Mapped[datetime | None] = mapped_column(
            DateTime(timezone=True), nullable=True
        )
        revoked_at: Mapped[datetime | None] = mapped_column(
            DateTime(timezone=True), nullable=True
        )
        created_at: Mapped[datetime] = mapped_column(
            DateTime(timezone=True), nullable=False, default=utcnow
        )

    return OAuthModels(
        client=OAuthClient,
        auth_request=OAuthAuthRequest,
        grant=OAuthGrant,
        authorization_code=OAuthAuthorizationCode,
        token=OAuthToken,
    )
