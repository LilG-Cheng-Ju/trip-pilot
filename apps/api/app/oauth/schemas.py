"""Pydantic v2 request and response schemas for the OAuth 2.1 endpoints."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class ProtectedResourceMetadata(BaseModel):
    """RFC 9728 OAuth 2.0 Protected Resource Metadata."""

    resource: str
    authorization_servers: list[str]
    scopes_supported: list[str]
    bearer_methods_supported: list[str] = Field(default_factory=lambda: ["header"])
    resource_name: str


class AuthorizationServerMetadata(BaseModel):
    """RFC 8414 OAuth 2.0 Authorization Server Metadata."""

    issuer: str
    authorization_endpoint: str
    token_endpoint: str
    registration_endpoint: str
    revocation_endpoint: str
    response_types_supported: list[str] = Field(default_factory=lambda: ["code"])
    grant_types_supported: list[str] = Field(
        default_factory=lambda: ["authorization_code", "refresh_token"]
    )
    code_challenge_methods_supported: list[str] = Field(
        default_factory=lambda: ["S256"]
    )
    token_endpoint_auth_methods_supported: list[str] = Field(
        default_factory=lambda: ["none", "client_secret_post", "client_secret_basic"]
    )
    scopes_supported: list[str]
    authorization_response_iss_parameter_supported: bool = True


class ClientRegistrationResponse(BaseModel):
    """RFC 7591 Dynamic Client Registration response."""

    client_id: str
    client_id_issued_at: int
    client_secret: str | None = None
    client_secret_expires_at: int | None = None
    client_name: str
    redirect_uris: list[str]
    grant_types: list[str]
    response_types: list[str]
    token_endpoint_auth_method: str
    scope: str


class OAuthAuthorizePreviewResponse(BaseModel):
    """Interactive consent screen payload returned to the Angular frontend."""

    request_id: str
    client_id: str
    client_name: str
    redirect_uri: str
    redirect_host: str
    is_dynamic: bool
    requested_scopes: list[str]
    available_scopes: list[str]
    resource: str | None
    expires_at: datetime


class OAuthAuthorizeDecisionRequest(BaseModel):
    """User approve/deny consent decision submitted by the Angular frontend."""

    request_id: str = Field(min_length=1, max_length=128)
    decision: Literal["approve", "deny"]
    approved_scopes: list[str] = Field(default_factory=list)


class OAuthAuthorizeDecisionResponse(BaseModel):
    """Validated callback URL returned to the frontend after consent decision."""

    redirect_to: str


class OAuthTokenResponse(BaseModel):
    """RFC 6749 / OAuth 2.1 access and refresh token issuance response."""

    access_token: str
    token_type: Literal["Bearer"] = "Bearer"
    expires_in: int
    refresh_token: str
    scope: str


class OAuthGrantResponse(BaseModel):
    """Connected AI application grant displayed in user Profile settings."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    client_id: str
    client_name: str
    is_dynamic: bool
    scopes: list[str]
    last_used_at: datetime | None
    revoked_at: datetime | None
    created_at: datetime


class OAuthAdminClientCreateRequest(BaseModel):
    """Admin request payload to register a static OAuth 2.1 client."""

    client_name: str = Field(min_length=1, max_length=160)
    redirect_uris: list[str] = Field(min_length=1, max_length=10)
    token_endpoint_auth_method: Literal[
        "none", "client_secret_post", "client_secret_basic"
    ] = "client_secret_post"
    scopes: list[str] | None = None


class OAuthAdminClientResponse(BaseModel):
    """Admin listing representation of a registered OAuth 2.1 client."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    client_id: str
    client_name: str
    redirect_uris: list[str]
    grant_types: list[str]
    response_types: list[str]
    token_endpoint_auth_method: str
    scopes: list[str]
    is_dynamic: bool
    is_active: bool
    created_by_user_id: str | None
    created_at: datetime
    updated_at: datetime


class OAuthAdminClientCreatedResponse(OAuthAdminClientResponse):
    """Admin static client creation response returning plaintext client_secret once."""

    client_secret: str | None = None
