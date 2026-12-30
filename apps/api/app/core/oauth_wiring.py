"""Thin adapter wiring fastapi_core.oauth into Tripilot."""

from collections.abc import Callable
from typing import Annotated

from fastapi import Depends, HTTPException, Request, status
from fastapi_core.oauth import (
    OAuthPrincipal,
    OAuthRouters,
    OAuthSettings,
    OAuthWiring,
    create_oauth_routers,
)
from fastapi_core.security.origin import resolve_public_origin as _resolve_origin
from fastapi_core.security.ratelimit import (
    enforce_key_rate_limit,
    extract_client_ip,
)
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import (
    ALL_SCOPES,
    AuthContext,
    require_admin_human,
    require_member_human,
)
from app.core.config import Settings, get_settings
from app.core.constants import (
    API_TOKEN_PREFIX_LENGTH,
    OAUTH_ACCESS_TOKEN_TTL_SEC,
    OAUTH_AUTH_CODE_TTL_SEC,
    OAUTH_AUTH_REQUEST_TTL_SEC,
    OAUTH_DCR_MAX_PER_MIN,
    OAUTH_LAST_USED_MIN_INTERVAL_SEC,
    OAUTH_REFRESH_TOKEN_TTL_SEC,
    OAUTH_TOKEN_MAX_PER_MIN,
)
from app.core.database import get_db
from app.core.rate_limit import limit_public_endpoint
from app.models import OAUTH_MODELS, User, UserRole

_MEMBER_ROLES: frozenset[str] = frozenset(
    {UserRole.OWNER.value, UserRole.ADMIN.value, UserRole.FRIEND.value}
)
_ADMIN_ROLES: frozenset[str] = frozenset(
    {UserRole.OWNER.value, UserRole.ADMIN.value}
)


def _get_runtime_settings(request: Request) -> Settings:
    """Resolve runtime Settings honoring FastAPI dependency overrides in tests."""
    override = request.app.dependency_overrides.get(get_settings)
    if callable(override):
        resolved = override()
        if isinstance(resolved, Settings):
            return resolved
    return get_settings()


def resolve_public_origin(
    request: Request,
    settings: Settings | OAuthSettings | None = None,
) -> str:
    """Resolve canonical public origin, failing closed with 503 in PROD when unset."""
    if isinstance(settings, Settings):
        runtime_settings = settings
        configured: str | None = settings.public_base_url
    else:
        runtime_settings = _get_runtime_settings(request)
        raw_configured = getattr(settings, "public_base_url", None)
        configured = (
            raw_configured
            if isinstance(raw_configured, str)
            else runtime_settings.public_base_url
        )

    origin = _resolve_origin(
        str(request.base_url),
        request.headers.get("x-forwarded-proto"),
        public_base_url=configured,
        fail_closed=not runtime_settings.is_dev,
    )
    if origin is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "OAuth public origin is not configured "
                "(PUBLIC_BASE_URL is required in PROD)"
            ),
        )
    return origin


def build_oauth_settings(settings: Settings) -> OAuthSettings:
    """Translate Tripilot Settings into decoupled OAuthSettings."""
    return OAuthSettings(
        supported_scopes=ALL_SCOPES,
        frontend_base_url=settings.resolved_frontend_base_url,
        public_base_url=settings.public_base_url,
        resource_path="/mcp",
        resource_name="Tripilot MCP",
        auth_request_ttl_seconds=OAUTH_AUTH_REQUEST_TTL_SEC,
        auth_code_ttl_seconds=OAUTH_AUTH_CODE_TTL_SEC,
        access_token_ttl_seconds=OAUTH_ACCESS_TOKEN_TTL_SEC,
        refresh_token_ttl_seconds=OAUTH_REFRESH_TOKEN_TTL_SEC,
        last_used_min_interval_seconds=OAUTH_LAST_USED_MIN_INTERVAL_SEC,
        client_id_prefix="tp_cid_",
        client_secret_prefix="tp_ocs_",
        code_prefix="tp_ocd_",
        access_token_prefix="tp_oat_",
        refresh_token_prefix="tp_ort_",
        token_prefix_length=API_TOKEN_PREFIX_LENGTH,
    )


def get_oauth_settings(
    settings: Annotated[Settings, Depends(get_settings)],
) -> OAuthSettings:
    """FastAPI dependency returning OAuthSettings derived from runtime Settings."""
    return build_oauth_settings(settings)


def _require_consent_principal(
    auth_ctx: Annotated[AuthContext, Depends(require_member_human)],
) -> OAuthPrincipal:
    return OAuthPrincipal(
        user_id=auth_ctx.user.id,
        is_active=auth_ctx.user.is_active,
        is_member=auth_ctx.has_member_access,
        is_admin=auth_ctx.user.role in _ADMIN_ROLES,
    )


def _require_admin_principal(
    auth_ctx: Annotated[AuthContext, Depends(require_admin_human)],
) -> OAuthPrincipal:
    return OAuthPrincipal(
        user_id=auth_ctx.user.id,
        is_active=auth_ctx.user.is_active,
        is_member=auth_ctx.has_member_access,
        is_admin=True,
    )


async def _lookup_tripilot_principal(
    db: AsyncSession, user_id: str
) -> OAuthPrincipal | None:
    user = await db.get(User, user_id)
    if user is None:
        return None
    return OAuthPrincipal(
        user_id=user.id,
        is_active=user.is_active,
        is_member=user.role in _MEMBER_ROLES,
        is_admin=user.role in _ADMIN_ROLES,
    )


def _limit_oauth_endpoint(bucket: str, max_per_min: int) -> Callable[..., None]:
    def _checker(
        request: Request,
        settings: Annotated[Settings, Depends(get_settings)],
    ) -> None:
        if not settings.is_rate_limit_enabled:
            return
        client_ip = extract_client_ip(request, settings.trusted_proxy_hops)
        limit = min(settings.rate_limit_public_per_min, max_per_min)
        enforce_key_rate_limit(f"ip:{client_ip}:{bucket}", limit)

    return _checker


def build_tripilot_oauth_routers() -> OAuthRouters:
    """Wire Tripilot auth, DB, origin, and rate limits into fastapi_core.oauth."""
    wiring = OAuthWiring(
        models=OAUTH_MODELS,
        get_db=get_db,
        get_oauth_settings=get_oauth_settings,
        require_consent_user=_require_consent_principal,
        require_admin_user=_require_admin_principal,
        lookup_principal=_lookup_tripilot_principal,
        resolve_public_origin=resolve_public_origin,
        rate_limit_discovery=limit_public_endpoint("public"),
        rate_limit_register=_limit_oauth_endpoint(
            "oauth_register", OAUTH_DCR_MAX_PER_MIN
        ),
        rate_limit_authorize=limit_public_endpoint("public"),
        rate_limit_token=_limit_oauth_endpoint(
            "oauth_token", OAUTH_TOKEN_MAX_PER_MIN
        ),
    )
    return create_oauth_routers(wiring)
