"""Comprehensive tests for MCP OAuth 2.1, discovery, consent, PKCE, and cleanup."""

import base64
from collections.abc import AsyncGenerator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from unittest.mock import patch
from urllib.parse import parse_qs, quote_plus, urlsplit

import pytest
from fastapi_core.oauth import (
    OAuthSettings,
    build_public_oauth_cors_paths,
    compute_pkce_s256,
    create_oauth_models,
)
from fastapi_core.security.ratelimit import reset_rate_limiters
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase

from app.core.auth import ALL_SCOPES
from app.core.config import Settings, get_settings
from app.core.database import Base, configure_sqlite_foreign_keys, get_db
from app.main import create_app
from app.models import (
    OAuthAuthorizationCode,
    OAuthAuthRequest,
    OAuthClient,
    OAuthGrant,
    OAuthToken,
)


async def _build_test_client(
    settings: Settings,
) -> tuple[AsyncClient, Any, async_sessionmaker[AsyncSession]]:
    """Build an isolated AsyncClient + SQLite in-memory engine with FK enforcement."""
    reset_rate_limiters()
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    configure_sqlite_foreign_keys(engine)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(engine, expire_on_commit=False)

    async def _override_db() -> AsyncGenerator[AsyncSession, None]:
        async with session_factory() as session:
            yield session

    app = create_app(settings_override=settings)
    app.dependency_overrides[get_db] = _override_db
    app.dependency_overrides[get_settings] = lambda: settings

    client = AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://test",
    )
    return client, engine, session_factory


async def _register_public_client(
    client: AsyncClient,
    *,
    name: str = "Claude Desktop",
    redirect_uris: list[str] | None = None,
    scope: str | None = None,
) -> dict[str, Any]:
    body: dict[str, Any] = {
        "client_name": name,
        "redirect_uris": redirect_uris or ["https://claude.ai/api/mcp/auth_callback"],
        "token_endpoint_auth_method": "none",
        "software_id": "anthropic-claude",
    }
    if scope is not None:
        body["scope"] = scope
    resp = await client.post("/oauth/register", json=body)
    assert resp.status_code == 201, resp.text
    return resp.json()


async def _complete_pkce_grant(
    client: AsyncClient,
    human_headers: dict[str, str],
    *,
    client_id: str,
    redirect_uri: str,
    verifier: str = "a" * 64,
    scope: str | None = None,
    approved_scopes: list[str] | None = None,
    state: str = "xyz-state",
    resource: str | None = "http://test/mcp",
    client_secret: str | None = None,
) -> dict[str, Any]:
    """Run authorize -> preview -> approve -> token exchange end to end."""
    challenge = compute_pkce_s256(verifier)
    params: dict[str, str] = {
        "client_id": client_id,
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "state": state,
        "code_challenge": challenge,
        "code_challenge_method": "S256",
    }
    if scope is not None:
        params["scope"] = scope
    if resource is not None:
        params["resource"] = resource

    auth_resp = await client.get("/oauth/authorize", params=params)
    assert auth_resp.status_code == 302, auth_resp.text
    loc = urlsplit(auth_resp.headers["location"])
    assert loc.path.endswith("/oauth/consent")
    request_id = parse_qs(loc.query)["request_id"][0]

    preview_resp = await client.get(
        "/api/v1/oauth/authorize/preview",
        params={"request_id": request_id},
        headers=human_headers,
    )
    assert preview_resp.status_code == 200, preview_resp.text
    preview = preview_resp.json()

    chosen_scopes = approved_scopes or preview["requested_scopes"]
    decision_resp = await client.post(
        "/api/v1/oauth/authorize/decision",
        headers=human_headers,
        json={
            "request_id": request_id,
            "decision": "approve",
            "approved_scopes": chosen_scopes,
        },
    )
    assert decision_resp.status_code == 200, decision_resp.text
    callback = urlsplit(decision_resp.json()["redirect_to"])
    cb_qs = parse_qs(callback.query)
    assert cb_qs["state"] == [state]
    code = cb_qs["code"][0]

    form_data: dict[str, str] = {
        "grant_type": "authorization_code",
        "client_id": client_id,
        "code": code,
        "redirect_uri": redirect_uri,
        "code_verifier": verifier,
    }
    if resource is not None:
        form_data["resource"] = resource
    if client_secret is not None:
        form_data["client_secret"] = client_secret

    token_resp = await client.post("/oauth/token", data=form_data)
    assert token_resp.status_code == 200, token_resp.text
    return {
        "preview": preview,
        "code": code,
        "callback_qs": cb_qs,
        "tokens": token_resp.json(),
        "request_id": request_id,
    }


def test_oauth_package_is_decoupled_from_tripilot_domains() -> None:
    """Verify local app/oauth was removed and fastapi_core.oauth stays neutral."""
    oauth_dir = Path(__file__).resolve().parents[1] / "app" / "oauth"
    assert oauth_dir.exists() is False

    # Verify neutral OAuthSettings defaults (no Tripilot-specific tp_* or origin).
    generic_settings = OAuthSettings(supported_scopes=("read",))
    assert generic_settings.frontend_base_url is None
    assert generic_settings.client_id_prefix == "oauth_cid_"
    assert generic_settings.client_secret_prefix == "oauth_ocs_"
    assert generic_settings.code_prefix == "oauth_ocd_"
    assert generic_settings.access_token_prefix == "oauth_oat_"
    assert generic_settings.refresh_token_prefix == "oauth_ort_"

    # Verify model factory binds cleanly to an arbitrary host Base and custom user_fk.
    class _IsolatedBase(DeclarativeBase):
        pass

    isolated = create_oauth_models(_IsolatedBase, user_fk="accounts.uid")
    assert set(_IsolatedBase.metadata.tables.keys()) == {
        "oauth_clients",
        "oauth_auth_requests",
        "oauth_grants",
        "oauth_authorization_codes",
        "oauth_tokens",
    }
    grant_fks = {
        fk.target_fullname for fk in isolated.grant.__table__.foreign_keys
    }
    assert "accounts.uid" in grant_fks

    # Verify public CORS path helper supports custom resource paths.
    cors_paths = build_public_oauth_cors_paths("/custom-mcp")
    assert cors_paths["/.well-known/oauth-protected-resource/custom-mcp"] == (
        "GET, OPTIONS"
    )
    assert cors_paths["/custom-mcp"] == "POST, OPTIONS"


@pytest.mark.asyncio
async def test_discovery_metadata_www_authenticate_and_public_base_url() -> None:
    settings = Settings(
        app_env="PROD",
        public_base_url="https://api.tripilot.example",
        frontend_base_url="https://tripilot.example",
        rate_limit_enabled=False,
    )
    client, engine, _ = await _build_test_client(settings)
    try:
        async with client:
            for prm_path in (
                "/.well-known/oauth-protected-resource",
                "/.well-known/oauth-protected-resource/mcp",
            ):
                resp = await client.get(prm_path)
                assert resp.status_code == 200
                data = resp.json()
                assert data == {
                    "resource": "https://api.tripilot.example/mcp",
                    "authorization_servers": ["https://api.tripilot.example"],
                    "scopes_supported": list(ALL_SCOPES),
                    "bearer_methods_supported": ["header"],
                    "resource_name": "Tripilot MCP",
                }

            as_resp = await client.get("/.well-known/oauth-authorization-server")
            assert as_resp.status_code == 200
            as_data = as_resp.json()
            assert as_data["issuer"] == "https://api.tripilot.example"
            assert (
                as_data["authorization_endpoint"]
                == "https://api.tripilot.example/oauth/authorize"
            )
            assert (
                as_data["token_endpoint"]
                == "https://api.tripilot.example/oauth/token"
            )
            assert (
                as_data["registration_endpoint"]
                == "https://api.tripilot.example/oauth/register"
            )
            assert (
                as_data["revocation_endpoint"]
                == "https://api.tripilot.example/oauth/revoke"
            )
            assert as_data["code_challenge_methods_supported"] == ["S256"]
            assert as_data["authorization_response_iss_parameter_supported"] is True

            # POST /mcp without bearer token -> 401 + RFC 9728 WWW-Authenticate
            no_tok = await client.post(
                "/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "initialize"}
            )
            assert no_tok.status_code == 401
            assert no_tok.headers["WWW-Authenticate"] == (
                'Bearer resource_metadata='
                '"https://api.tripilot.example/.well-known/oauth-protected-resource/mcp"'
            )

            # POST /mcp with invalid tp_oat_ -> 401 + error="invalid_token"
            bad_tok = await client.post(
                "/mcp",
                headers={"Authorization": "Bearer tp_oat_invalid_token_12345"},
                json={"jsonrpc": "2.0", "id": 2, "method": "initialize"},
            )
            assert bad_tok.status_code == 401
            assert bad_tok.headers["WWW-Authenticate"] == (
                'Bearer error="invalid_token", resource_metadata='
                '"https://api.tripilot.example/.well-known/oauth-protected-resource/mcp"'
            )

            # /gpt-openapi.json excludes /api/v1/oauth* and honors PUBLIC_BASE_URL
            gpt = await client.get("/gpt-openapi.json")
            assert gpt.status_code == 200
            schema = gpt.json()
            assert schema["servers"] == [{"url": "https://api.tripilot.example"}]
            for path in schema["paths"]:
                assert not path.startswith("/api/v1/oauth")
                assert not path.startswith("/api/v1/admin")

            # /llms.txt documents OAuth 2.1 alongside PAT
            llms = await client.get("/llms.txt")
            assert llms.status_code == 200
            assert "/.well-known/oauth-protected-resource/mcp" in llms.text
            assert "/.well-known/oauth-authorization-server" in llms.text
            assert "tp_oat_" in llms.text
            assert "tp_pat_" in llms.text
    finally:
        reset_rate_limiters()
        await engine.dispose()


@pytest.mark.asyncio
async def test_public_oauth_cors_and_no_store_headers() -> None:
    settings = Settings(
        app_env="PROD",
        public_base_url="https://api.tripilot.example",
        cors_origins="https://tripilot.example",
        rate_limit_enabled=False,
    )
    client, engine, _ = await _build_test_client(settings)
    try:
        async with client:
            inspector_origin = "http://localhost:6274"
            # Browser MCP client preflight on discovery, register, token, revoke, /mcp
            for path, method in (
                ("/.well-known/oauth-protected-resource/mcp", "GET"),
                ("/.well-known/oauth-authorization-server", "GET"),
                ("/oauth/register", "POST"),
                ("/oauth/token", "POST"),
                ("/oauth/revoke", "POST"),
                ("/mcp", "POST"),
            ):
                pre = await client.options(
                    path,
                    headers={
                        "Origin": inspector_origin,
                        "Access-Control-Request-Method": method,
                        "Access-Control-Request-Headers": (
                            "Authorization, Content-Type, MCP-Protocol-Version"
                        ),
                    },
                )
                assert pre.status_code == 204
                assert pre.headers["Access-Control-Allow-Origin"] == "*"
                assert "Access-Control-Allow-Credentials" not in pre.headers

            # Disallowed preflight header rejected on public OAuth/MCP CORS
            bad_pre = await client.options(
                "/mcp",
                headers={
                    "Origin": inspector_origin,
                    "Access-Control-Request-Method": "POST",
                    "Access-Control-Request-Headers": "X-Evil-Header",
                },
            )
            assert bad_pre.status_code == 400

            # Actual response exposes WWW-Authenticate and strips Allow-Credentials
            mcp_401 = await client.post(
                "/mcp",
                headers={"Origin": inspector_origin},
                json={"jsonrpc": "2.0", "id": 1, "method": "initialize"},
            )
            assert mcp_401.status_code == 401
            assert mcp_401.headers["Access-Control-Allow-Origin"] == "*"
            assert "Access-Control-Allow-Credentials" not in mcp_401.headers
            assert (
                "WWW-Authenticate"
                in mcp_401.headers["Access-Control-Expose-Headers"]
            )

            # Credentialed /api/v1/oauth/* remains locked to cors_origins (NO wildcard)
            api_pre = await client.options(
                "/api/v1/oauth/grants",
                headers={
                    "Origin": inspector_origin,
                    "Access-Control-Request-Method": "GET",
                    "Access-Control-Request-Headers": "Authorization",
                },
            )
            assert api_pre.status_code == 400
            assert api_pre.headers.get("Access-Control-Allow-Origin") != "*"

            # /oauth/* responses always carry Cache-Control: no-store & Pragma: no-cache
            bad_auth = await client.get("/oauth/authorize")
            assert bad_auth.status_code == 400
            assert bad_auth.headers["Cache-Control"] == "no-store"
            assert bad_auth.headers["Pragma"] == "no-cache"
    finally:
        reset_rate_limiters()
        await engine.dispose()


@pytest.mark.asyncio
async def test_dcr_validation_and_rate_limiting() -> None:
    settings = Settings(
        app_env="PROD",
        rate_limit_enabled=True,
        rate_limit_public_per_min=2,
    )
    client, engine, _ = await _build_test_client(settings)
    try:
        async with client:
            # Invalid redirect URIs rejected with RFC 7591 JSON error
            for bad_uri in (
                "http://example.com/callback",
                "javascript:alert(1)",
                "data:text/html,hi",
                "https://example.com/cb#fragment",
                "https://example.com/*",
                "https://user:pass@example.com/cb",
                "https://example.com/cb\r\nX-Injected: 1",
            ):
                reset_rate_limiters()
                resp = await client.post(
                    "/oauth/register",
                    json={"client_name": "Evil", "redirect_uris": [bad_uri]},
                )
                assert resp.status_code == 400, bad_uri
                assert resp.json()["error"] == "invalid_redirect_uri"

            # Reject implicit grant_type and unknown scopes
            reset_rate_limiters()
            bad_grant = await client.post(
                "/oauth/register",
                json={
                    "redirect_uris": ["https://client.example/cb"],
                    "grant_types": ["implicit"],
                },
            )
            assert bad_grant.status_code == 400
            assert bad_grant.json()["error"] == "invalid_client_metadata"

            # RFC 7591 §2: DCR silently drops unknown/OIDC scopes instead of failing
            reset_rate_limiters()
            partial_scope = await client.post(
                "/oauth/register",
                json={
                    "redirect_uris": ["https://client.example/cb"],
                    "scope": "openid profile trips:read unknown:scope",
                },
            )
            assert partial_scope.status_code == 201
            assert partial_scope.json()["scope"] == "trips:read"

            all_unknown_scope = await client.post(
                "/oauth/register",
                json={
                    "redirect_uris": ["https://client.example/cb"],
                    "scope": "openid profile email",
                },
            )
            assert all_unknown_scope.status_code == 201
            assert all_unknown_scope.json()["scope"] == " ".join(ALL_SCOPES)

            # Valid loopback IPv4, localhost, IPv6, and HTTPS URIs succeed
            reset_rate_limiters()
            ok1 = await client.post(
                "/oauth/register",
                json={
                    "client_name": "MCP Inspector",
                    "redirect_uris": [
                        "http://localhost:6274/oauth/callback",
                        "http://127.0.0.1:8080/cb",
                        "http://[::1]:9000/cb",
                        "https://claude.ai/api/mcp/auth_callback",
                    ],
                    "token_endpoint_auth_method": "none",
                },
            )
            assert ok1.status_code == 201
            d1 = ok1.json()
            assert d1["client_id"].startswith("tp_cid_")
            assert "client_secret" not in d1

            # Confidential DCR client receives one-time client_secret
            ok2 = await client.post(
                "/oauth/register",
                json={
                    "client_name": "ChatGPT MCP",
                    "redirect_uris": ["https://chatgpt.com/connector_platform_oauth_redirect"],
                    "token_endpoint_auth_method": "client_secret_post",
                },
            )
            assert ok2.status_code == 201
            d2 = ok2.json()
            assert d2["client_secret"].startswith("tp_ocs_")
            assert d2["client_secret_expires_at"] == 0

            # 3rd registration hits rate limit (rate_limit_public_per_min=2)
            throttled = await client.post(
                "/oauth/register",
                json={"redirect_uris": ["https://third.example/cb"]},
            )
            assert throttled.status_code == 429
            assert int(throttled.headers["Retry-After"]) >= 1
    finally:
        reset_rate_limiters()
        await engine.dispose()


@pytest.mark.asyncio
async def test_end_to_end_pkce_mcp_scopes_and_privilege_isolation(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    reg = await _register_public_client(api_client)
    client_id = reg["client_id"]
    redirect_uri = reg["redirect_uris"][0]

    # Authorize with OIDC + offline_access (ignored cleanly) + downscope at consent
    flow = await _complete_pkce_grant(
        api_client,
        dev_headers,
        client_id=client_id,
        redirect_uri=redirect_uri,
        scope="openid profile email trips:read trips:write offline_access",
        approved_scopes=["trips:read"],
    )
    assert flow["callback_qs"]["iss"] == ["http://test"]
    assert flow["preview"]["redirect_host"] == "claude.ai"
    assert flow["preview"]["is_dynamic"] is True
    assert flow["preview"]["requested_scopes"] == ["trips:read", "trips:write"]

    access_token = flow["tokens"]["access_token"]
    refresh_token = flow["tokens"]["refresh_token"]
    assert access_token.startswith("tp_oat_")
    assert refresh_token.startswith("tp_ort_")
    assert flow["tokens"]["token_type"] == "Bearer"
    assert flow["tokens"]["expires_in"] == 3600
    assert flow["tokens"]["scope"] == "trips:read"

    oauth_headers = {"Authorization": f"Bearer {access_token}"}

    # 1. MCP list_trips works (has trips:read)
    list_resp = await api_client.post(
        "/mcp",
        headers=oauth_headers,
        json={
            "jsonrpc": "2.0",
            "id": 10,
            "method": "tools/call",
            "params": {"name": "list_trips", "arguments": {}},
        },
    )
    assert list_resp.status_code == 200
    assert "result" in list_resp.json()

    # 2. MCP create_trip blocked with JSON-RPC -32003 (missing trips:write)
    create_resp = await api_client.post(
        "/mcp",
        headers=oauth_headers,
        json={
            "jsonrpc": "2.0",
            "id": 11,
            "method": "tools/call",
            "params": {
                "name": "create_trip",
                "arguments": {
                    "title": "Blocked Trip",
                    "start_date": "2026-06-01",
                    "end_date": "2026-06-02",
                    "country_codes": ["JP"],
                    "default_currency": "JPY",
                },
            },
        },
    )
    assert create_resp.status_code == 200
    assert create_resp.json()["error"]["code"] == -32003

    # 3. Refresh token MUST NEVER work as a Bearer access token
    refresh_as_bearer = await api_client.post(
        "/mcp",
        headers={"Authorization": f"Bearer {refresh_token}"},
        json={"jsonrpc": "2.0", "id": 12, "method": "tools/list"},
    )
    assert refresh_as_bearer.status_code == 401
    assert 'error="invalid_token"' in refresh_as_bearer.headers["WWW-Authenticate"]

    # 4. Privilege isolation: OAuth token blocked on ALL human-only endpoints
    for method, path, body in (
        ("PATCH", "/api/v1/me", {"home_currency": "USD"}),
        ("GET", "/api/v1/tokens", None),
        ("POST", "/api/v1/tokens", {"name": "Escalated PAT"}),
        ("POST", "/api/v1/invites/redeem", {"code": "TP-AAAA-BBBB"}),
        ("GET", "/api/v1/oauth/grants", None),
        ("GET", "/api/v1/oauth/authorize/preview?request_id=abc", None),
        ("GET", "/api/v1/admin/users", None),
        ("GET", "/api/v1/admin/oauth/clients", None),
    ):
        resp = await api_client.request(
            method, path, headers=oauth_headers, json=body
        )
        assert resp.status_code == 403, f"{method} {path} returned {resp.status_code}"

    # 5. Re-submitting consumed consent request_id returns 410 Gone
    replay_consent = await api_client.post(
        "/api/v1/oauth/authorize/decision",
        headers=dev_headers,
        json={
            "request_id": flow["request_id"],
            "decision": "approve",
            "approved_scopes": ["trips:read"],
        },
    )
    assert replay_consent.status_code == 410


@pytest.mark.asyncio
async def test_authorization_code_replay_revokes_issued_grant(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    reg = await _register_public_client(api_client)
    verifier = "v" * 50
    flow = await _complete_pkce_grant(
        api_client,
        dev_headers,
        client_id=reg["client_id"],
        redirect_uri=reg["redirect_uris"][0],
        verifier=verifier,
    )
    access_token = flow["tokens"]["access_token"]

    # Access token works initially
    ok = await api_client.post(
        "/mcp",
        headers={"Authorization": f"Bearer {access_token}"},
        json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"},
    )
    assert ok.status_code == 200

    # Replaying the authorization code fails AND revokes the grant!
    replay = await api_client.post(
        "/oauth/token",
        data={
            "grant_type": "authorization_code",
            "client_id": reg["client_id"],
            "code": flow["code"],
            "redirect_uri": reg["redirect_uris"][0],
            "code_verifier": verifier,
        },
    )
    assert replay.status_code == 400
    assert replay.json()["error"] == "invalid_grant"

    # Previously issued access token is now revoked (401)
    revoked = await api_client.post(
        "/mcp",
        headers={"Authorization": f"Bearer {access_token}"},
        json={"jsonrpc": "2.0", "id": 2, "method": "tools/list"},
    )
    assert revoked.status_code == 401


@pytest.mark.asyncio
async def test_refresh_rotation_reuse_detection_and_cross_client_isolation(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    reg_a = await _register_public_client(api_client, name="Client A")
    reg_b = await _register_public_client(api_client, name="Client B")

    flow = await _complete_pkce_grant(
        api_client,
        dev_headers,
        client_id=reg_a["client_id"],
        redirect_uri=reg_a["redirect_uris"][0],
        scope="trips:read trips:write",
    )
    rt1 = flow["tokens"]["refresh_token"]
    at1 = flow["tokens"]["access_token"]

    # Client B attempting to use Client A's refresh token fails WITHOUT burning Grant A!
    steal = await api_client.post(
        "/oauth/token",
        data={
            "grant_type": "refresh_token",
            "client_id": reg_b["client_id"],
            "refresh_token": rt1,
        },
    )
    assert steal.status_code == 400
    assert steal.json()["error"] == "invalid_grant"

    # Client A refreshes with narrower scope using public empty-secret Basic auth!
    pub_basic = base64.b64encode(f"{reg_a['client_id']}:".encode()).decode()
    refreshed = await api_client.post(
        "/oauth/token",
        headers={"Authorization": f"Basic {pub_basic}"},
        data={
            "grant_type": "refresh_token",
            "refresh_token": rt1,
            "scope": "trips:read",
        },
    )
    assert refreshed.status_code == 200
    t2 = refreshed.json()
    assert t2["scope"] == "trips:read"
    at2 = t2["access_token"]
    rt2 = t2["refresh_token"]
    assert at2 != at1
    assert rt2 != rt1

    # Narrowed access token at2 enforces trips:read only (blocks create_trip)
    blocked_write = await api_client.post(
        "/mcp",
        headers={"Authorization": f"Bearer {at2}"},
        json={
            "jsonrpc": "2.0",
            "id": 20,
            "method": "tools/call",
            "params": {
                "name": "create_trip",
                "arguments": {
                    "title": "Should Block",
                    "start_date": "2026-06-01",
                    "end_date": "2026-06-02",
                    "country_codes": ["JP"],
                    "default_currency": "JPY",
                },
            },
        },
    )
    assert blocked_write.status_code == 200
    assert blocked_write.json()["error"]["code"] == -32003

    # Scope outside original grant (expenses:write) fails with invalid_scope
    beyond_grant = await api_client.post(
        "/oauth/token",
        data={
            "grant_type": "refresh_token",
            "client_id": reg_a["client_id"],
            "refresh_token": rt2,
            "scope": "trips:read expenses:write",
        },
    )
    assert beyond_grant.status_code == 400
    assert beyond_grant.json()["error"] == "invalid_scope"

    # RFC 6749 §6: re-requesting originally granted scopes works after downscoping!
    restored = await api_client.post(
        "/oauth/token",
        data={
            "grant_type": "refresh_token",
            "client_id": reg_a["client_id"],
            "refresh_token": rt2,
            "scope": "trips:read trips:write",
        },
    )
    assert restored.status_code == 200
    t3 = restored.json()
    assert t3["scope"] == "trips:read trips:write"
    at3 = t3["access_token"]
    rt3 = t3["refresh_token"]

    # Reusing rotated rt1 triggers REUSE DETECTION -> revokes entire grant + at3 + rt3!
    reuse = await api_client.post(
        "/oauth/token",
        data={
            "grant_type": "refresh_token",
            "client_id": reg_a["client_id"],
            "refresh_token": rt1,
        },
    )
    assert reuse.status_code == 400
    assert reuse.json()["error"] == "invalid_grant"

    # Both at3 and rt3 are now dead!
    assert (
        await api_client.post(
            "/mcp",
            headers={"Authorization": f"Bearer {at3}"},
            json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"},
        )
    ).status_code == 401
    assert (
        await api_client.post(
            "/oauth/token",
            data={
                "grant_type": "refresh_token",
                "client_id": reg_a["client_id"],
                "refresh_token": rt3,
            },
        )
    ).status_code == 400


@pytest.mark.asyncio
async def test_authorize_errors_loopback_port_and_prod_fail_closed() -> None:
    # 1. PROD without FRONTEND_BASE_URL or HTTPS CORS fails closed on /oauth/authorize.
    prod_no_fe = Settings(
        app_env="PROD",
        public_base_url="https://api.tripilot.example",
        cors_origins="http://localhost:4200",
        rate_limit_enabled=False,
    )
    client1, engine1, _ = await _build_test_client(prod_no_fe)
    try:
        async with client1:
            reg = await _register_public_client(client1)
            resp = await client1.get(
                "/oauth/authorize",
                params={
                    "client_id": reg["client_id"],
                    "redirect_uri": reg["redirect_uris"][0],
                    "response_type": "code",
                    "code_challenge": compute_pkce_s256("x" * 50),
                    "code_challenge_method": "S256",
                },
            )
            assert resp.status_code == 503
            assert resp.json()["error"] == "server_error"
    finally:
        reset_rate_limiters()
        await engine1.dispose()

    # 2. PROD with https:// CORS origin automatically resolves frontend_base_url
    prod_with_cors = Settings(
        app_env="PROD",
        public_base_url="https://api.tripilot.example",
        cors_origins="https://tripilot.example",
        rate_limit_enabled=False,
    )
    client2, engine2, _ = await _build_test_client(prod_with_cors)
    try:
        async with client2:
            reg = await _register_public_client(
                client2, redirect_uris=["http://127.0.0.1/cb"]
            )
            # Unknown client or unregistered redirect_uri -> 400 (never redirect).
            assert (
                await client2.get(
                    "/oauth/authorize",
                    params={
                        "client_id": "unknown",
                        "redirect_uri": "https://evil.example/cb",
                        "response_type": "code",
                    },
                )
            ).status_code == 400
            assert (
                await client2.get(
                    "/oauth/authorize",
                    params={
                        "client_id": reg["client_id"],
                        "redirect_uri": "https://evil.example/cb",
                        "response_type": "code",
                    },
                )
            ).status_code == 400

            # PKCE plain rejected via 302 error redirect with iss + state
            plain_resp = await client2.get(
                "/oauth/authorize",
                params={
                    "client_id": reg["client_id"],
                    "redirect_uri": "http://127.0.0.1:54321/cb",
                    "response_type": "code",
                    "state": "s1",
                    "code_challenge": "a" * 50,
                    "code_challenge_method": "plain",
                },
            )
            assert plain_resp.status_code == 302
            err_qs = parse_qs(urlsplit(plain_resp.headers["location"]).query)
            assert err_qs["error"] == ["invalid_request"]
            assert err_qs["state"] == ["s1"]
            assert err_qs["iss"] == ["https://api.tripilot.example"]

            # Mismatched resource -> 302 error=invalid_target
            bad_res = await client2.get(
                "/oauth/authorize",
                params={
                    "client_id": reg["client_id"],
                    "redirect_uri": "http://127.0.0.1:54321/cb",
                    "response_type": "code",
                    "code_challenge": compute_pkce_s256("y" * 50),
                    "code_challenge_method": "S256",
                    "resource": "https://other.example/mcp",
                },
            )
            assert bad_res.status_code == 302
            assert parse_qs(urlsplit(bad_res.headers["location"]).query)["error"] == [
                "invalid_target"
            ]

            # Valid RFC 8252 §7.3 loopback dynamic port -> 302 to https://tripilot.example/oauth/consent
            ok_loop = await client2.get(
                "/oauth/authorize",
                params={
                    "client_id": reg["client_id"],
                    "redirect_uri": "http://127.0.0.1:54321/cb",
                    "response_type": "code",
                    "code_challenge": compute_pkce_s256("z" * 50),
                    "code_challenge_method": "S256",
                    "resource": "https://api.tripilot.example/mcp/",
                },
            )
            assert ok_loop.status_code == 302
            assert ok_loop.headers["location"].startswith(
                "https://tripilot.example/oauth/consent?request_id="
            )
    finally:
        reset_rate_limiters()
        await engine2.dispose()


@pytest.mark.asyncio
async def test_static_confidential_client_basic_auth_pkce_downgrade_and_revoke(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    # Admin creates a static confidential client (e.g., Gemini Enterprise without PKCE)
    created_resp = await api_client.post(
        "/api/v1/admin/oauth/clients",
        headers=dev_headers,
        json={
            "client_name": "Gemini Enterprise",
            "redirect_uris": ["https://vertexaisearch.cloud.google.com/oauth-redirect"],
            "token_endpoint_auth_method": "client_secret_basic",
        },
    )
    assert created_resp.status_code == 201, created_resp.text
    created = created_resp.json()
    cid = created["client_id"]
    csecret = created["client_secret"]
    assert csecret.startswith("tp_ocs_")
    assert created["is_dynamic"] is False

    # Listing admin clients never returns client_secret
    listed = await api_client.get("/api/v1/admin/oauth/clients", headers=dev_headers)
    assert listed.status_code == 200
    assert any(c["client_id"] == cid for c in listed.json())
    assert "client_secret" not in listed.json()[0]

    # Authorize WITHOUT PKCE (allowed for pre-registered static confidential clients)
    auth_resp = await api_client.get(
        "/oauth/authorize",
        params={
            "client_id": cid,
            "redirect_uri": created["redirect_uris"][0],
            "response_type": "code",
            "state": "gemini-st",
        },
    )
    assert auth_resp.status_code == 302
    req_id = parse_qs(urlsplit(auth_resp.headers["location"]).query)["request_id"][0]

    # Approve consent
    dec = await api_client.post(
        "/api/v1/oauth/authorize/decision",
        headers=dev_headers,
        json={
            "request_id": req_id,
            "decision": "approve",
            "approved_scopes": ["trips:read", "stats:read"],
        },
    )
    assert dec.status_code == 200
    code = parse_qs(urlsplit(dec.json()["redirect_to"]).query)["code"][0]

    # 1. Public unauthenticated client_id MUST fail for confidential client (401)
    unauth = await api_client.post(
        "/oauth/token",
        data={
            "grant_type": "authorization_code",
            "client_id": cid,
            "code": code,
            "redirect_uri": created["redirect_uris"][0],
        },
    )
    assert unauth.status_code == 401
    assert unauth.json()["error"] == "invalid_client"

    # 2. Wrong Basic credentials return 401 + WWW-Authenticate: Basic
    bad_basic = base64.b64encode(f"{cid}:wrong-secret".encode()).decode()
    bad_basic_resp = await api_client.post(
        "/oauth/token",
        headers={"Authorization": f"Basic {bad_basic}"},
        data={
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": created["redirect_uris"][0],
        },
    )
    assert bad_basic_resp.status_code == 401
    assert bad_basic_resp.headers["WWW-Authenticate"].startswith("Basic ")

    # 3. RFC 9700 §2.1.1: sending code_verifier for a non-PKCE code MUST fail!
    good_basic = base64.b64encode(
        f"{quote_plus(cid)}:{quote_plus(csecret)}".encode()
    ).decode()
    downgrade = await api_client.post(
        "/oauth/token",
        headers={"Authorization": f"Basic {good_basic}"},
        data={
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": created["redirect_uris"][0],
            "code_verifier": "a" * 64,
        },
    )
    assert downgrade.status_code == 400
    assert downgrade.json()["error"] == "invalid_grant"

    # 4. Valid Basic exchange without code_verifier succeeds!
    ok_token = await api_client.post(
        "/oauth/token",
        headers={"Authorization": f"Basic {good_basic}"},
        data={
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": created["redirect_uris"][0],
        },
    )
    assert ok_token.status_code == 200, ok_token.text
    at = ok_token.json()["access_token"]
    assert ok_token.headers["Cache-Control"] == "no-store"
    assert ok_token.headers["Pragma"] == "no-cache"

    # 5. RFC 7009 revoke unknown token -> 200; revoke owned token -> 200 & kills access
    unk = await api_client.post(
        "/oauth/revoke",
        headers={"Authorization": f"Basic {good_basic}"},
        data={"token": "tp_oat_does_not_exist"},
    )
    assert unk.status_code == 200

    rev = await api_client.post(
        "/oauth/revoke",
        headers={"Authorization": f"Basic {good_basic}"},
        data={"token": at},
    )
    assert rev.status_code == 200
    assert (
        await api_client.post(
            "/mcp",
            headers={"Authorization": f"Bearer {at}"},
            json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"},
        )
    ).status_code == 401

    # 6. Admin deactivate client returns 204
    deact = await api_client.delete(
        f"/api/v1/admin/oauth/clients/{cid}", headers=dev_headers
    )
    assert deact.status_code == 204


@pytest.mark.asyncio
async def test_consent_deny_user_grants_and_admin_revoke_and_delete_user() -> None:
    prod_settings = Settings(
        app_env="PROD",
        admin_emails="owner@example.test",
        allowed_emails="friend@example.test",
        public_base_url="https://api.tripilot.example",
        frontend_base_url="https://tripilot.example",
        rate_limit_enabled=False,
    )
    client, engine, session_factory = await _build_test_client(prod_settings)
    try:
        def _verify_token(token: str) -> dict[str, str]:
            if token == "owner-tok":
                return {"uid": "uid-owner", "email": "owner@example.test"}
            if token == "friend-tok":
                return {"uid": "uid-friend", "email": "friend@example.test"}
            return {"uid": "uid-stranger", "email": "stranger@example.test"}

        async with client:
            with (
                patch("app.core.auth._ensure_firebase_initialized"),
                patch(
                    "app.core.auth.firebase_auth.verify_id_token",
                    side_effect=_verify_token,
                ),
            ):
                owner_hdrs = {"Authorization": "Bearer owner-tok"}
                friend_hdrs = {"Authorization": "Bearer friend-tok"}
                stranger_hdrs = {"Authorization": "Bearer stranger-tok"}

                # Provision accounts
                owner_me_resp = await client.get("/api/v1/me", headers=owner_hdrs)
                assert owner_me_resp.status_code == 200
                friend_me = (
                    await client.get("/api/v1/me", headers=friend_hdrs)
                ).json()
                friend_id = friend_me["id"]
                stranger_me_resp = await client.get("/api/v1/me", headers=stranger_hdrs)
                assert stranger_me_resp.status_code == 200

                reg = await _register_public_client(client)

                # Uninvited USER cannot preview or approve consent (403)
                auth_r = await client.get(
                    "/oauth/authorize",
                    params={
                        "client_id": reg["client_id"],
                        "redirect_uri": reg["redirect_uris"][0],
                        "response_type": "code",
                        "state": "deny-st",
                        "code_challenge": compute_pkce_s256("d" * 50),
                        "code_challenge_method": "S256",
                    },
                )
                deny_req_id = parse_qs(urlsplit(auth_r.headers["location"]).query)[
                    "request_id"
                ][0]
                assert (
                    await client.get(
                        "/api/v1/oauth/authorize/preview",
                        params={"request_id": deny_req_id},
                        headers=stranger_hdrs,
                    )
                ).status_code == 403

                # Friend denies consent -> access_denied redirect
                deny_resp = await client.post(
                    "/api/v1/oauth/authorize/decision",
                    headers=friend_hdrs,
                    json={"request_id": deny_req_id, "decision": "deny"},
                )
                assert deny_resp.status_code == 200
                deny_qs = parse_qs(urlsplit(deny_resp.json()["redirect_to"]).query)
                assert deny_qs["error"] == ["access_denied"]
                assert deny_qs["state"] == ["deny-st"]
                assert deny_qs["iss"] == ["https://api.tripilot.example"]

                # Friend approves two grants + creates a PAT
                g1 = await _complete_pkce_grant(
                    client,
                    friend_hdrs,
                    client_id=reg["client_id"],
                    redirect_uri=reg["redirect_uris"][0],
                    verifier="g" * 50,
                    resource="https://api.tripilot.example/mcp",
                )
                g2 = await _complete_pkce_grant(
                    client,
                    friend_hdrs,
                    client_id=reg["client_id"],
                    redirect_uri=reg["redirect_uris"][0],
                    verifier="h" * 50,
                    resource="https://api.tripilot.example/mcp",
                )
                pat = await client.post(
                    "/api/v1/tokens",
                    headers=friend_hdrs,
                    json={"name": "Friend PAT"},
                )
                assert pat.status_code == 201

                # Friend lists grants; owner cannot revoke friend's grant via user route
                grants = (
                    await client.get("/api/v1/oauth/grants", headers=friend_hdrs)
                ).json()
                assert len(grants) == 2
                assert (
                    await client.delete(
                        f"/api/v1/oauth/grants/{grants[0]['id']}", headers=owner_hdrs
                    )
                ).status_code == 404
                assert (
                    await client.delete(
                        f"/api/v1/oauth/grants/{grants[0]['id']}", headers=friend_hdrs
                    )
                ).status_code == 204

                # Admin revoke-tokens revokes remaining PAT (1) + OAuth grant (1) = 2
                rev_res = await client.post(
                    f"/api/v1/admin/users/{friend_id}/revoke-tokens",
                    headers=owner_hdrs,
                )
                assert rev_res.status_code == 200
                assert rev_res.json() == {"revoked_count": 2}

                # Both OAuth tokens are now 401
                for tok in (
                    g1["tokens"]["access_token"],
                    g2["tokens"]["access_token"],
                ):
                    assert (
                        await client.post(
                            "/mcp",
                            headers={"Authorization": f"Bearer {tok}"},
                            json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"},
                        )
                    ).status_code == 401

                # Another grant + suspend friend -> 401 on MCP (revoked), 400 refresh
                g3 = await _complete_pkce_grant(
                    client,
                    friend_hdrs,
                    client_id=reg["client_id"],
                    redirect_uri=reg["redirect_uris"][0],
                    verifier="k" * 50,
                    resource="https://api.tripilot.example/mcp",
                )
                assert (
                    await client.patch(
                        f"/api/v1/admin/users/{friend_id}",
                        headers=owner_hdrs,
                        json={"is_active": False},
                    )
                ).status_code == 200
                assert (
                    await client.post(
                        "/mcp",
                        headers={
                            "Authorization": f"Bearer {g3['tokens']['access_token']}"
                        },
                        json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"},
                    )
                ).status_code == 401
                assert (
                    await client.post(
                        "/oauth/token",
                        data={
                            "grant_type": "refresh_token",
                            "client_id": reg["client_id"],
                            "refresh_token": g3["tokens"]["refresh_token"],
                        },
                    )
                ).status_code == 400

                # OWNER deletes friend -> cleans up OAuth grants/codes/tokens (FK=ON)
                del_res = await client.delete(
                    f"/api/v1/admin/users/{friend_id}", headers=owner_hdrs
                )
                assert del_res.status_code == 204

                async with session_factory() as db:
                    assert (
                        await db.scalars(
                            select(OAuthGrant).where(OAuthGrant.user_id == friend_id)
                        )
                    ).all() == []
                    assert (
                        await db.scalars(
                            select(OAuthAuthorizationCode).where(
                                OAuthAuthorizationCode.user_id == friend_id
                            )
                        )
                    ).all() == []
                    assert (await db.scalars(select(OAuthToken))).all() == []
                    # Dynamic OAuthClient remains intact
                    assert (
                        await db.scalar(
                            select(OAuthClient).where(
                                OAuthClient.client_id == reg["client_id"]
                            )
                        )
                    ) is not None
    finally:
        reset_rate_limiters()
        await engine.dispose()


@pytest.mark.asyncio
async def test_expired_auth_request_code_access_token_and_content_type(
    dev_headers: dict[str, str],
) -> None:
    settings = Settings(
        app_env="DEV",
        dev_user_id="dev-test-user",
        rate_limit_enabled=False,
    )
    client, engine, session_factory = await _build_test_client(settings)
    try:
        async with client:
            reg = await _register_public_client(client)
            verifier = "e" * 50

            # 1. Expired auth_request returns 410; missing returns 404
            auth_resp = await client.get(
                "/oauth/authorize",
                params={
                    "client_id": reg["client_id"],
                    "redirect_uri": reg["redirect_uris"][0],
                    "response_type": "code",
                    "code_challenge": compute_pkce_s256(verifier),
                    "code_challenge_method": "S256",
                },
            )
            req_id = parse_qs(urlsplit(auth_resp.headers["location"]).query)[
                "request_id"
            ][0]
            async with session_factory() as db:
                row = await db.get(OAuthAuthRequest, req_id)
                assert row is not None
                row.expires_at = datetime.now(UTC) - timedelta(seconds=5)
                await db.commit()

            assert (
                await client.get(
                    "/api/v1/oauth/authorize/preview",
                    params={"request_id": req_id},
                    headers=dev_headers,
                )
            ).status_code == 410
            assert (
                await client.get(
                    "/api/v1/oauth/authorize/preview",
                    params={"request_id": "nonexistent-id"},
                    headers=dev_headers,
                )
            ).status_code == 404

            # 2. Expired authorization code returns RFC 6749 400 invalid_grant
            auth_resp2 = await client.get(
                "/oauth/authorize",
                params={
                    "client_id": reg["client_id"],
                    "redirect_uri": reg["redirect_uris"][0],
                    "response_type": "code",
                    "code_challenge": compute_pkce_s256(verifier),
                    "code_challenge_method": "S256",
                },
            )
            req_id2 = parse_qs(urlsplit(auth_resp2.headers["location"]).query)[
                "request_id"
            ][0]
            dec2 = await client.post(
                "/api/v1/oauth/authorize/decision",
                headers=dev_headers,
                json={
                    "request_id": req_id2,
                    "decision": "approve",
                    "approved_scopes": ["trips:read"],
                },
            )
            expired_code = parse_qs(urlsplit(dec2.json()["redirect_to"]).query)["code"][
                0
            ]
            async with session_factory() as db:
                code_rows: list[Any] = list(
                    (await db.scalars(select(OAuthAuthorizationCode))).all()
                )
                for c_row in code_rows:
                    c_row.expires_at = datetime.now(UTC) - timedelta(seconds=5)
                await db.commit()

            exp_code_resp = await client.post(
                "/oauth/token",
                data={
                    "grant_type": "authorization_code",
                    "client_id": reg["client_id"],
                    "code": expired_code,
                    "redirect_uri": reg["redirect_uris"][0],
                    "code_verifier": verifier,
                },
            )
            assert exp_code_resp.status_code == 400
            assert exp_code_resp.json()["error"] == "invalid_grant"

            # 3. Expired OAuth access token on POST /mcp -> 401 + WWW-Authenticate
            flow = await _complete_pkce_grant(
                client,
                dev_headers,
                client_id=reg["client_id"],
                redirect_uri=reg["redirect_uris"][0],
                verifier="m" * 50,
            )
            async with session_factory() as db:
                tok_rows: list[Any] = list(
                    (
                        await db.scalars(
                            select(OAuthToken).where(OAuthToken.token_type == "access")
                        )
                    ).all()
                )
                for t_row in tok_rows:
                    t_row.expires_at = datetime.now(UTC) - timedelta(seconds=5)
                await db.commit()

            exp_mcp = await client.post(
                "/mcp",
                headers={
                    "Authorization": f"Bearer {flow['tokens']['access_token']}"
                },
                json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"},
            )
            assert exp_mcp.status_code == 401
            assert 'error="invalid_token"' in exp_mcp.headers["WWW-Authenticate"]

            # 4. Non-form Content-Type on /oauth/token returns RFC 6749 400 (not 422)
            bad_ct = await client.post(
                "/oauth/token",
                json={"grant_type": "authorization_code"},
            )
            assert bad_ct.status_code == 400
            assert bad_ct.json()["error"] == "invalid_request"
    finally:
        reset_rate_limiters()
        await engine.dispose()


@pytest.mark.asyncio
async def test_dcr_rate_limit_xff_and_stale_ticket_pruning() -> None:
    from pydantic import ValidationError

    # PROD rejects insecure http:// PUBLIC_BASE_URL.
    with pytest.raises(ValidationError):
        Settings(app_env="PROD", public_base_url="http://insecure.example")

    settings = Settings(
        app_env="PROD",
        public_base_url="https://api.tripilot.example",
        frontend_base_url="https://tripilot.example",
        rate_limit_enabled=True,
        rate_limit_public_per_min=2,
        trusted_proxy_hops=1,
    )
    client, engine, session_factory = await _build_test_client(settings)
    try:
        async with client:
            # Spoofing leftmost X-Forwarded-For cannot bypass DCR rate limit because
            # trusted_proxy_hops=1 reads the rightmost proxy-appended client IP.
            body = {
                "client_name": "Spoofer",
                "redirect_uris": ["https://client.example/cb"],
                "token_endpoint_auth_method": "none",
            }
            r1 = await client.post(
                "/oauth/register",
                json=body,
                headers={"X-Forwarded-For": "1.1.1.1, 203.0.113.10"},
            )
            r2 = await client.post(
                "/oauth/register",
                json=body,
                headers={"X-Forwarded-For": "2.2.2.2, 203.0.113.10"},
            )
            r3 = await client.post(
                "/oauth/register",
                json=body,
                headers={"X-Forwarded-For": "3.3.3.3, 203.0.113.10"},
            )
            assert r1.status_code == 201
            assert r2.status_code == 201
            assert r3.status_code == 429

            # Insert a >24h expired auth request and verify lazy pruning removes it.
            cid = r1.json()["client_id"]
            async with session_factory() as db:
                db.add(
                    OAuthAuthRequest(
                        id="stale-ticket-id",
                        client_id=cid,
                        redirect_uri="https://client.example/cb",
                        requested_scopes=["trips:read"],
                        expires_at=datetime.now(UTC) - timedelta(hours=30),
                        created_at=datetime.now(UTC) - timedelta(hours=31),
                    )
                )
                await db.commit()

            auth_resp = await client.get(
                "/oauth/authorize",
                params={
                    "client_id": cid,
                    "redirect_uri": "https://client.example/cb",
                    "response_type": "code",
                    "state": "S" * 1500,
                    "code_challenge": compute_pkce_s256("z" * 48),
                    "code_challenge_method": "S256",
                },
            )
            assert auth_resp.status_code == 302
            async with session_factory() as db:
                assert await db.get(OAuthAuthRequest, "stale-ticket-id") is None

            # Oversized state (>4096 chars) is still rejected with invalid_request.
            too_long = await client.get(
                "/oauth/authorize",
                params={
                    "client_id": cid,
                    "redirect_uri": "https://client.example/cb",
                    "response_type": "code",
                    "state": "S" * 4097,
                    "code_challenge": compute_pkce_s256("y" * 48),
                    "code_challenge_method": "S256",
                },
            )
            assert too_long.status_code == 400
            assert too_long.json()["error"] == "invalid_request"
    finally:
        reset_rate_limiters()
        await engine.dispose()


@pytest.mark.asyncio
async def test_prod_without_public_base_url_fails_closed_on_oauth_and_keeps_mcp_401(
) -> None:
    prod_settings = Settings(
        app_env="PROD",
        public_base_url=None,
        frontend_base_url="https://tripilot.example",
        rate_limit_enabled=False,
    )
    client, engine, _ = await _build_test_client(prod_settings)
    try:
        async with client:
            for discovery_path in (
                "/.well-known/oauth-protected-resource",
                "/.well-known/oauth-protected-resource/mcp",
                "/.well-known/oauth-authorization-server",
            ):
                resp = await client.get(discovery_path)
                assert resp.status_code == 503, discovery_path

            auth_resp = await client.get("/oauth/authorize")
            assert auth_resp.status_code == 503

            token_resp = await client.post(
                "/oauth/token",
                data={"grant_type": "authorization_code"},
            )
            assert token_resp.status_code == 503

            # POST /mcp without token stays 401 and omits resource_metadata (not 503).
            no_tok = await client.post(
                "/mcp",
                json={"jsonrpc": "2.0", "id": 1, "method": "initialize"},
            )
            assert no_tok.status_code == 401
            assert no_tok.headers["WWW-Authenticate"] == "Bearer"
            assert "resource_metadata" not in no_tok.headers["WWW-Authenticate"]

            # POST /mcp with invalid token MUST stay 401 and omit resource_metadata.
            bad_tok = await client.post(
                "/mcp",
                headers={"Authorization": "Bearer tp_oat_invalid_token_12345"},
                json={"jsonrpc": "2.0", "id": 2, "method": "initialize"},
            )
            assert bad_tok.status_code == 401
            assert bad_tok.headers["WWW-Authenticate"] == 'Bearer error="invalid_token"'
            assert "resource_metadata" not in bad_tok.headers["WWW-Authenticate"]
    finally:
        reset_rate_limiters()
        await engine.dispose()


@pytest.mark.asyncio
async def test_suspend_user_revokes_oauth_and_pat_and_reactivation_does_not_resurrect(
) -> None:
    prod_settings = Settings(
        app_env="PROD",
        admin_emails="owner@example.test",
        allowed_emails="friend@example.test",
        public_base_url="https://api.tripilot.example",
        frontend_base_url="https://tripilot.example",
        rate_limit_enabled=False,
    )
    client, engine, _ = await _build_test_client(prod_settings)
    try:
        def _verify_token(token: str) -> dict[str, str]:
            if token == "owner-tok":
                return {"uid": "uid-owner", "email": "owner@example.test"}
            return {"uid": "uid-friend", "email": "friend@example.test"}

        async with client:
            with (
                patch("app.core.auth._ensure_firebase_initialized"),
                patch(
                    "app.core.auth.firebase_auth.verify_id_token",
                    side_effect=_verify_token,
                ),
            ):
                owner_hdrs = {"Authorization": "Bearer owner-tok"}
                friend_hdrs = {"Authorization": "Bearer friend-tok"}

                owner_me_resp = await client.get("/api/v1/me", headers=owner_hdrs)
                assert owner_me_resp.status_code == 200
                friend_me = (await client.get("/api/v1/me", headers=friend_hdrs)).json()
                friend_id = friend_me["id"]

                # Issue both an active PAT and an active OAuth grant.
                pat_resp = await client.post(
                    "/api/v1/tokens",
                    headers=friend_hdrs,
                    json={"name": "Friend PAT", "scopes": ["trips:read"]},
                )
                assert pat_resp.status_code == 201
                pat_hdrs = {
                    "Authorization": f"Bearer {pat_resp.json()['plaintext_token']}"
                }

                reg = await _register_public_client(client)
                grant = await _complete_pkce_grant(
                    client,
                    friend_hdrs,
                    client_id=reg["client_id"],
                    redirect_uri=reg["redirect_uris"][0],
                    verifier="s" * 50,
                    resource="https://api.tripilot.example/mcp",
                )
                oauth_hdrs = {
                    "Authorization": f"Bearer {grant['tokens']['access_token']}"
                }
                refresh_token = grant["tokens"]["refresh_token"]

                # Both credentials work before suspension.
                assert (
                    await client.get("/api/v1/trips", headers=pat_hdrs)
                ).status_code == 200
                assert (
                    await client.post(
                        "/mcp",
                        headers=oauth_hdrs,
                        json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"},
                    )
                ).status_code == 200

                # Suspending user atomically revokes both PAT and OAuth grants/tokens.
                suspend_resp = await client.patch(
                    f"/api/v1/admin/users/{friend_id}",
                    headers=owner_hdrs,
                    json={"is_active": False},
                )
                assert suspend_resp.status_code == 200
                assert suspend_resp.json()["active_token_count"] == 0

                assert (
                    await client.get("/api/v1/trips", headers=pat_hdrs)
                ).status_code == 401
                assert (
                    await client.post(
                        "/mcp",
                        headers=oauth_hdrs,
                        json={"jsonrpc": "2.0", "id": 2, "method": "tools/list"},
                    )
                ).status_code == 401
                assert (
                    await client.post(
                        "/oauth/token",
                        data={
                            "grant_type": "refresh_token",
                            "client_id": reg["client_id"],
                            "refresh_token": refresh_token,
                        },
                    )
                ).status_code == 400

                # Reactivating user does NOT resurrect old PAT or OAuth credentials.
                reactivate_resp = await client.patch(
                    f"/api/v1/admin/users/{friend_id}",
                    headers=owner_hdrs,
                    json={"is_active": True},
                )
                assert reactivate_resp.status_code == 200

                assert (
                    await client.get("/api/v1/trips", headers=pat_hdrs)
                ).status_code == 401
                assert (
                    await client.post(
                        "/mcp",
                        headers=oauth_hdrs,
                        json={"jsonrpc": "2.0", "id": 3, "method": "tools/list"},
                    )
                ).status_code == 401
                assert (
                    await client.post(
                        "/oauth/token",
                        data={
                            "grant_type": "refresh_token",
                            "client_id": reg["client_id"],
                            "refresh_token": refresh_token,
                        },
                    )
                ).status_code == 400
    finally:
        reset_rate_limiters()
        await engine.dispose()
