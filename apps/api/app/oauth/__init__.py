"""Decoupled MCP OAuth 2.1 authorization server package."""

from app.oauth.config import OAuthPrincipal, OAuthSettings, OAuthWiring
from app.oauth.models import (
    OAuthAuthorizationCode,
    OAuthAuthRequest,
    OAuthClient,
    OAuthGrant,
    OAuthToken,
)
from app.oauth.router import OAuthRouters, create_oauth_routers
from app.oauth.service import (
    OAuthProtocolError,
    OAuthService,
    cleanup_user_oauth_records,
    compute_pkce_s256,
    revoke_all_user_grants,
)

__all__ = [
    "OAuthAuthRequest",
    "OAuthAuthorizationCode",
    "OAuthClient",
    "OAuthGrant",
    "OAuthPrincipal",
    "OAuthProtocolError",
    "OAuthRouters",
    "OAuthService",
    "OAuthSettings",
    "OAuthToken",
    "OAuthWiring",
    "cleanup_user_oauth_records",
    "compute_pkce_s256",
    "create_oauth_routers",
    "revoke_all_user_grants",
]
