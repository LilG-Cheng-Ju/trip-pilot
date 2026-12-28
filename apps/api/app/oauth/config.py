"""Decoupled configuration and host-wiring contracts for the OAuth 2.1 package.

This module intentionally has zero imports from host application domains so
``app/oauth/`` can be extracted into a reusable Python package in the future.
"""

from collections.abc import AsyncGenerator, Awaitable, Callable
from dataclasses import dataclass

from fastapi import Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.oauth.models import OAuthModels


@dataclass(frozen=True)
class OAuthSettings:
    """Protocol settings and token/TTL configuration for the OAuth 2.1 engine."""

    supported_scopes: tuple[str, ...]
    frontend_base_url: str | None = "http://localhost:4200"
    public_base_url: str | None = None
    resource_path: str = "/mcp"
    resource_name: str = "MCP Resource"
    auth_request_ttl_seconds: int = 600
    auth_code_ttl_seconds: int = 60
    access_token_ttl_seconds: int = 3600
    refresh_token_ttl_seconds: int = 30 * 86400
    last_used_min_interval_seconds: int = 300
    client_id_prefix: str = "oauth_cid_"
    client_secret_prefix: str = "oauth_ocs_"
    code_prefix: str = "oauth_ocd_"
    access_token_prefix: str = "oauth_oat_"
    refresh_token_prefix: str = "oauth_ort_"
    token_prefix_length: int = 14


@dataclass(frozen=True)
class OAuthPrincipal:
    """Host-agnostic identity record returned by the host application adapter."""

    user_id: str
    is_active: bool
    is_member: bool
    is_admin: bool = False


DbDependency = Callable[[], AsyncGenerator[AsyncSession, None]]
SettingsDependency = Callable[..., OAuthSettings]
PrincipalDependency = Callable[..., OAuthPrincipal | Awaitable[OAuthPrincipal]]
PrincipalLookupFn = Callable[[AsyncSession, str], Awaitable[OAuthPrincipal | None]]
OriginResolverFn = Callable[[Request, OAuthSettings], str]
RateLimitDependency = Callable[..., None]


@dataclass(frozen=True)
class OAuthWiring:
    """Dependency bundle connecting the standalone OAuth 2.1 engine to a host app."""

    models: OAuthModels
    get_db: DbDependency
    get_oauth_settings: SettingsDependency
    require_consent_user: PrincipalDependency
    require_admin_user: PrincipalDependency
    lookup_principal: PrincipalLookupFn
    resolve_public_origin: OriginResolverFn
    rate_limit_discovery: RateLimitDependency
    rate_limit_register: RateLimitDependency
    rate_limit_authorize: RateLimitDependency
    rate_limit_token: RateLimitDependency
    resource_path: str = "/mcp"
