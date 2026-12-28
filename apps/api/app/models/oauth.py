"""Tripilot-bound OAuth 2.1 ORM models created from fastapi_core.oauth factory."""

from fastapi_core.oauth import OAuthModels, create_oauth_models

from app.core.database import Base

OAUTH_MODELS: OAuthModels = create_oauth_models(Base, user_fk="users.id")

OAuthClient = OAUTH_MODELS.client
OAuthAuthRequest = OAUTH_MODELS.auth_request
OAuthGrant = OAUTH_MODELS.grant
OAuthAuthorizationCode = OAUTH_MODELS.authorization_code
OAuthToken = OAUTH_MODELS.token

__all__ = [
    "OAUTH_MODELS",
    "OAuthAuthRequest",
    "OAuthAuthorizationCode",
    "OAuthClient",
    "OAuthGrant",
    "OAuthToken",
]
