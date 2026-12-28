"""FastAPI routers for the decoupled MCP OAuth 2.1 authorization server."""

from dataclasses import dataclass
from typing import Annotated, Any
from urllib.parse import urlencode

from fastapi import APIRouter, Depends, Query, Request, Response, status
from fastapi.responses import JSONResponse, RedirectResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.oauth.config import OAuthPrincipal, OAuthSettings, OAuthWiring
from app.oauth.middleware import build_public_oauth_cors_paths
from app.oauth.schemas import (
    AuthorizationServerMetadata,
    OAuthAdminClientCreatedResponse,
    OAuthAdminClientCreateRequest,
    OAuthAdminClientResponse,
    OAuthAuthorizeDecisionRequest,
    OAuthAuthorizeDecisionResponse,
    OAuthAuthorizePreviewResponse,
    OAuthGrantResponse,
    ProtectedResourceMetadata,
)
from app.oauth.service import OAuthProtocolError, OAuthService

_NO_STORE_HEADERS = {
    "Cache-Control": "no-store",
    "Pragma": "no-cache",
}


@dataclass(frozen=True)
class OAuthRouters:
    """Routers and public CORS path map exposed by the OAuth 2.1 package."""

    public_router: APIRouter
    api_router: APIRouter
    admin_router: APIRouter
    public_cors_paths: dict[str, str]


def _form_str(form: Any, key: str) -> str | None:
    val = form.get(key)
    return val if isinstance(val, str) else None


async def _parse_urlencoded_form(request: Request) -> Any:
    content_type = request.headers.get("content-type", "").split(";")[0].strip().lower()
    if content_type and content_type != "application/x-www-form-urlencoded":
        raise OAuthProtocolError(
            "invalid_request",
            "Content-Type must be application/x-www-form-urlencoded",
        )
    try:
        return await request.form()
    except Exception as exc:
        raise OAuthProtocolError(
            "invalid_request", "Malformed form-encoded request body"
        ) from exc


def create_oauth_routers(wiring: OAuthWiring) -> OAuthRouters:
    """Build decoupled public, interactive API, and admin OAuth 2.1 routers."""
    public_router = APIRouter(tags=["oauth"])
    api_router = APIRouter(tags=["oauth"])
    admin_router = APIRouter(tags=["admin"])

    DbSession = Annotated[AsyncSession, Depends(wiring.get_db)]
    SettingsDep = Annotated[OAuthSettings, Depends(wiring.get_oauth_settings)]
    ConsentUser = Annotated[OAuthPrincipal, Depends(wiring.require_consent_user)]
    AdminUser = Annotated[OAuthPrincipal, Depends(wiring.require_admin_user)]

    def _build_protected_resource_metadata(
        request: Request, oauth_settings: OAuthSettings
    ) -> ProtectedResourceMetadata:
        origin = wiring.resolve_public_origin(request, oauth_settings)
        return ProtectedResourceMetadata(
            resource=f"{origin}{oauth_settings.resource_path}",
            authorization_servers=[origin],
            scopes_supported=list(oauth_settings.supported_scopes),
            bearer_methods_supported=["header"],
            resource_name=oauth_settings.resource_name,
        )

    @public_router.get(
        "/.well-known/oauth-protected-resource",
        response_model=ProtectedResourceMetadata,
        dependencies=[Depends(wiring.rate_limit_discovery)],
    )
    async def oauth_protected_resource_root(
        request: Request,
        oauth_settings: SettingsDep,
    ) -> ProtectedResourceMetadata:
        """RFC 9728 Protected Resource Metadata (root discovery path)."""
        return _build_protected_resource_metadata(request, oauth_settings)

    normalized_resource_path = "/" + wiring.resource_path.strip("/")
    resource_metadata_path = (
        f"/.well-known/oauth-protected-resource{normalized_resource_path}"
    )

    @public_router.get(
        resource_metadata_path,
        response_model=ProtectedResourceMetadata,
        dependencies=[Depends(wiring.rate_limit_discovery)],
    )
    async def oauth_protected_resource_mcp(
        request: Request,
        oauth_settings: SettingsDep,
    ) -> ProtectedResourceMetadata:
        """RFC 9728 Protected Resource Metadata for the configured resource path."""
        return _build_protected_resource_metadata(request, oauth_settings)

    @public_router.get(
        "/.well-known/oauth-authorization-server",
        response_model=AuthorizationServerMetadata,
        dependencies=[Depends(wiring.rate_limit_discovery)],
    )
    async def oauth_authorization_server_metadata(
        request: Request,
        oauth_settings: SettingsDep,
    ) -> AuthorizationServerMetadata:
        """RFC 8414 OAuth 2.1 Authorization Server Metadata."""
        origin = wiring.resolve_public_origin(request, oauth_settings)
        return AuthorizationServerMetadata(
            issuer=origin,
            authorization_endpoint=f"{origin}/oauth/authorize",
            token_endpoint=f"{origin}/oauth/token",
            registration_endpoint=f"{origin}/oauth/register",
            revocation_endpoint=f"{origin}/oauth/revoke",
            response_types_supported=["code"],
            grant_types_supported=["authorization_code", "refresh_token"],
            code_challenge_methods_supported=["S256"],
            token_endpoint_auth_methods_supported=[
                "none",
                "client_secret_post",
                "client_secret_basic",
            ],
            scopes_supported=list(oauth_settings.supported_scopes),
            authorization_response_iss_parameter_supported=True,
        )

    @public_router.post(
        "/oauth/register",
        dependencies=[Depends(wiring.rate_limit_register)],
    )
    async def oauth_register_client(
        request: Request,
        db: DbSession,
        oauth_settings: SettingsDep,
    ) -> JSONResponse:
        """RFC 7591 Dynamic Client Registration."""
        try:
            body = await request.json()
        except Exception:
            return OAuthProtocolError(
                "invalid_client_metadata", "Request body must be valid JSON"
            ).to_json_response()

        try:
            registered = await OAuthService(
                db, oauth_settings, wiring.models
            ).register_dynamic_client(body)
        except OAuthProtocolError as exc:
            return exc.to_json_response()

        return JSONResponse(
            status_code=status.HTTP_201_CREATED,
            content=registered.model_dump(exclude_none=True),
            headers=_NO_STORE_HEADERS,
        )

    @public_router.get(
        "/oauth/authorize",
        dependencies=[Depends(wiring.rate_limit_authorize)],
    )
    async def oauth_authorize(
        request: Request,
        db: DbSession,
        oauth_settings: SettingsDep,
        client_id: str | None = None,
        redirect_uri: str | None = None,
        response_type: str | None = None,
        scope: str | None = None,
        state: str | None = None,
        code_challenge: str | None = None,
        code_challenge_method: str | None = None,
        resource: str | None = None,
    ) -> Response:
        """OAuth 2.1 authorization entry point redirecting to the Angular consent UI."""
        origin = wiring.resolve_public_origin(request, oauth_settings)
        try:
            auth_req, error_redirect = await OAuthService(
                db, oauth_settings, wiring.models
            ).create_authorization_request(
                origin=origin,
                client_id=client_id,
                redirect_uri=redirect_uri,
                response_type=response_type,
                scope=scope,
                state=state,
                code_challenge=code_challenge,
                code_challenge_method=code_challenge_method,
                resource=resource,
            )
        except OAuthProtocolError as exc:
            return exc.to_json_response()

        if error_redirect is not None:
            return RedirectResponse(
                url=error_redirect,
                status_code=status.HTTP_302_FOUND,
                headers=_NO_STORE_HEADERS,
            )

        if auth_req is None or not oauth_settings.frontend_base_url:
            return OAuthProtocolError(
                "server_error",
                "Unable to initialize OAuth authorization request",
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            ).to_json_response()
        consent_query = urlencode({"request_id": auth_req.id})
        consent_url = (
            f"{oauth_settings.frontend_base_url}/oauth/consent?{consent_query}"
        )
        return RedirectResponse(
            url=consent_url,
            status_code=status.HTTP_302_FOUND,
            headers=_NO_STORE_HEADERS,
        )

    @public_router.post(
        "/oauth/token",
        dependencies=[Depends(wiring.rate_limit_token)],
    )
    async def oauth_token(
        request: Request,
        db: DbSession,
        oauth_settings: SettingsDep,
    ) -> JSONResponse:
        """OAuth 2.1 token endpoint supporting authorization_code and refresh_token."""
        origin = wiring.resolve_public_origin(request, oauth_settings)
        service = OAuthService(db, oauth_settings, wiring.models)
        try:
            form = await _parse_urlencoded_form(request)
            client = await service.authenticate_client(
                authorization_header=request.headers.get("authorization"),
                form_client_id=_form_str(form, "client_id"),
                form_client_secret=_form_str(form, "client_secret"),
            )
            grant_type = _form_str(form, "grant_type")
            if grant_type == "authorization_code":
                token_resp = await service.exchange_authorization_code(
                    client=client,
                    origin=origin,
                    code=_form_str(form, "code"),
                    redirect_uri=_form_str(form, "redirect_uri"),
                    code_verifier=_form_str(form, "code_verifier"),
                    resource=_form_str(form, "resource"),
                    lookup_principal=wiring.lookup_principal,
                )
            elif grant_type == "refresh_token":
                token_resp = await service.refresh_access_token(
                    client=client,
                    origin=origin,
                    refresh_token=_form_str(form, "refresh_token"),
                    scope=_form_str(form, "scope"),
                    resource=_form_str(form, "resource"),
                    lookup_principal=wiring.lookup_principal,
                )
            elif not grant_type:
                raise OAuthProtocolError(
                    "invalid_request", "Missing grant_type parameter"
                )
            else:
                raise OAuthProtocolError(
                    "unsupported_grant_type",
                    f"Unsupported grant_type: {grant_type}",
                )
        except OAuthProtocolError as exc:
            return exc.to_json_response()

        return JSONResponse(
            status_code=status.HTTP_200_OK,
            content=token_resp.model_dump(),
            headers=_NO_STORE_HEADERS,
        )

    @public_router.post(
        "/oauth/revoke",
        dependencies=[Depends(wiring.rate_limit_token)],
    )
    async def oauth_revoke(
        request: Request,
        db: DbSession,
        oauth_settings: SettingsDep,
    ) -> JSONResponse:
        """RFC 7009 token revocation endpoint."""
        service = OAuthService(db, oauth_settings, wiring.models)
        try:
            form = await _parse_urlencoded_form(request)
            client = await service.authenticate_client(
                authorization_header=request.headers.get("authorization"),
                form_client_id=_form_str(form, "client_id"),
                form_client_secret=_form_str(form, "client_secret"),
            )
            await service.revoke_token(
                client=client,
                token=_form_str(form, "token"),
            )
        except OAuthProtocolError as exc:
            return exc.to_json_response()

        return JSONResponse(
            status_code=status.HTTP_200_OK,
            content={},
            headers=_NO_STORE_HEADERS,
        )

    # ------------------------------------------------------------------
    # Interactive Angular Consent & Connected-App Grants API (/api/v1/oauth/*)
    # ------------------------------------------------------------------

    @api_router.get(
        "/oauth/authorize/preview",
        response_model=OAuthAuthorizePreviewResponse,
    )
    async def oauth_authorize_preview(
        request_id: Annotated[str, Query(min_length=1, max_length=128)],
        _user: ConsentUser,
        db: DbSession,
        oauth_settings: SettingsDep,
    ) -> OAuthAuthorizePreviewResponse:
        """Inspect a pending OAuth authorization request for the consent screen."""
        return await OAuthService(
            db, oauth_settings, wiring.models
        ).preview_authorization_request(request_id)

    @api_router.post(
        "/oauth/authorize/decision",
        response_model=OAuthAuthorizeDecisionResponse,
    )
    async def oauth_authorize_decision(
        request: Request,
        payload: OAuthAuthorizeDecisionRequest,
        user: ConsentUser,
        db: DbSession,
        oauth_settings: SettingsDep,
    ) -> OAuthAuthorizeDecisionResponse:
        """Approve or deny a pending OAuth authorization request."""
        origin = wiring.resolve_public_origin(request, oauth_settings)
        return await OAuthService(
            db, oauth_settings, wiring.models
        ).decide_authorization_request(
            user_id=user.user_id,
            origin=origin,
            payload=payload,
        )

    @api_router.get(
        "/oauth/grants",
        response_model=list[OAuthGrantResponse],
    )
    async def list_oauth_grants(
        user: ConsentUser,
        db: DbSession,
        oauth_settings: SettingsDep,
    ) -> list[OAuthGrantResponse]:
        """List connected OAuth applications granted by the current user."""
        return await OAuthService(
            db, oauth_settings, wiring.models
        ).list_user_grants(user.user_id)

    @api_router.delete(
        "/oauth/grants/{grant_id}",
        status_code=status.HTTP_204_NO_CONTENT,
    )
    async def revoke_oauth_grant(
        grant_id: str,
        user: ConsentUser,
        db: DbSession,
        oauth_settings: SettingsDep,
    ) -> None:
        """Revoke an OAuth application grant owned by the current user."""
        await OAuthService(db, oauth_settings, wiring.models).revoke_user_grant(
            user_id=user.user_id,
            grant_id=grant_id,
        )

    # ------------------------------------------------------------------
    # Admin Static Client Management (/api/v1/admin/oauth/clients)
    # ------------------------------------------------------------------

    @admin_router.get(
        "/admin/oauth/clients",
        response_model=list[OAuthAdminClientResponse],
    )
    async def list_admin_oauth_clients(
        _admin: AdminUser,
        db: DbSession,
        oauth_settings: SettingsDep,
    ) -> list[OAuthAdminClientResponse]:
        """List all registered OAuth clients for Admin Console management."""
        return await OAuthService(
            db, oauth_settings, wiring.models
        ).list_admin_clients()

    @admin_router.post(
        "/admin/oauth/clients",
        response_model=OAuthAdminClientCreatedResponse,
        status_code=status.HTTP_201_CREATED,
    )
    async def create_admin_oauth_client(
        payload: OAuthAdminClientCreateRequest,
        admin: AdminUser,
        db: DbSession,
        oauth_settings: SettingsDep,
    ) -> OAuthAdminClientCreatedResponse:
        """Register a static confidential or public OAuth client."""
        return await OAuthService(
            db, oauth_settings, wiring.models
        ).create_admin_client(
            actor_user_id=admin.user_id,
            payload=payload,
        )

    @admin_router.delete(
        "/admin/oauth/clients/{client_id}",
        status_code=status.HTTP_204_NO_CONTENT,
    )
    async def deactivate_admin_oauth_client(
        client_id: str,
        _admin: AdminUser,
        db: DbSession,
        oauth_settings: SettingsDep,
    ) -> None:
        """Deactivate an OAuth client and revoke all grants/tokens issued to it."""
        await OAuthService(
            db, oauth_settings, wiring.models
        ).deactivate_admin_client(client_id)

    public_cors_paths = build_public_oauth_cors_paths(wiring.resource_path)

    return OAuthRouters(
        public_router=public_router,
        api_router=api_router,
        admin_router=admin_router,
        public_cors_paths=public_cors_paths,
    )
