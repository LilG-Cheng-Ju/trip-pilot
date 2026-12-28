"""Decoupled MCP OAuth 2.1 authorization server package."""

from app.oauth.config import OAuthPrincipal, OAuthSettings, OAuthWiring
from app.oauth.middleware import (
    PublicOAuthCorsMiddleware,
    build_public_oauth_cors_paths,
)
from app.oauth.models import OAuthModels, create_oauth_models
from app.oauth.router import OAuthRouters, create_oauth_routers
from app.oauth.service import (
    OAuthProtocolError,
    OAuthService,
    cleanup_user_oauth_records,
    compute_pkce_s256,
    revoke_all_user_grants,
)

__all__ = [
    "OAuthModels",
    "OAuthPrincipal",
    "OAuthProtocolError",
    "OAuthRouters",
    "OAuthService",
    "OAuthSettings",
    "OAuthWiring",
    "PublicOAuthCorsMiddleware",
    "build_public_oauth_cors_paths",
    "cleanup_user_oauth_records",
    "compute_pkce_s256",
    "create_oauth_models",
    "create_oauth_routers",
    "revoke_all_user_grants",
]
