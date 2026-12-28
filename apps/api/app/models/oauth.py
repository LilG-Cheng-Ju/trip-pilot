"""Tripilot-bound OAuth 2.1 ORM models created from the decoupled oauth factory."""

from app.core.database import Base
from app.oauth.models import OAuthModels, create_oauth_models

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
