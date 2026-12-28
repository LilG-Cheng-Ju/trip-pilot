"""Thin Tripilot auth/settings wrappers over fastapi_core rate limiting."""

from collections.abc import Callable
from typing import Annotated

from fastapi import Depends
from fastapi_core.security.ratelimit import (
    RateLimitConfig,
    enforce_key_rate_limit,
    rate_limit_by_ip,
)

from app.core.auth import AuthContext, require_scope
from app.core.config import Settings, get_settings


def enforce_user_rate_limit(
    auth_ctx: AuthContext,
    settings: Settings,
    *,
    bucket: str = "places",
) -> None:
    """Enforce per-user limits while exempting configured admin/developer emails."""
    if not settings.is_rate_limit_enabled or auth_ctx.is_admin(settings):
        return
    enforce_key_rate_limit(
        f"user:{auth_ctx.user.id}:{bucket}",
        settings.rate_limit_places_per_min,
    )


def require_scope_with_rate_limit(
    scope: str, bucket: str = "places"
) -> Callable[..., AuthContext]:
    """Enforce both a PAT scope and the configurable per-user rate limit."""
    scope_dep = require_scope(scope)

    def _checker(
        auth_ctx: Annotated[AuthContext, Depends(scope_dep)],
        settings: Annotated[Settings, Depends(get_settings)],
    ) -> AuthContext:
        enforce_user_rate_limit(auth_ctx, settings, bucket=bucket)
        return auth_ctx

    return _checker


def limit_public_endpoint(bucket: str) -> Callable[..., None]:
    """Dependency factory rate-limiting unauthenticated public endpoints by IP."""

    def _config(
        settings: Annotated[Settings, Depends(get_settings)],
    ) -> RateLimitConfig:
        return RateLimitConfig(
            enabled=settings.is_rate_limit_enabled,
            limit=settings.rate_limit_public_per_min,
            trusted_proxy_hops=settings.trusted_proxy_hops,
        )

    return rate_limit_by_ip(bucket, config_dependency=_config)
