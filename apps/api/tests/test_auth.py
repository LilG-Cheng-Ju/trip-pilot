"""Tests for Auth Strategy Chain, user profile, and Personal API Tokens."""

from collections.abc import AsyncGenerator
from datetime import UTC, datetime, timedelta
from unittest.mock import AsyncMock, patch

import pytest
from fastapi import HTTPException
from fastapi_core.security.ratelimit import reset_rate_limiters
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.auth import _verify_pat, generate_personal_token
from app.core.config import Settings, get_settings
from app.core.database import Base, configure_sqlite_foreign_keys, get_db
from app.main import create_app
from app.models import ApiToken, User, UserRole


@pytest.mark.asyncio
async def test_missing_token_returns_401(api_client: AsyncClient) -> None:
    response = await api_client.get("/api/v1/me")
    assert response.status_code == 401


@pytest.mark.asyncio
async def test_dev_auth_profile_and_update(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    me_resp = await api_client.get("/api/v1/me", headers=dev_headers)
    assert me_resp.status_code == 200
    profile = me_resp.json()
    assert profile["home_country_code"] == "TW"
    assert profile["home_currency"] == "TWD"

    patch_resp = await api_client.patch(
        "/api/v1/me",
        headers=dev_headers,
        json={"display_name": "Clement", "home_country_code": "tw"},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["display_name"] == "Clement"
    assert patch_resp.json()["home_country_code"] == "TW"


@pytest.mark.asyncio
async def test_pat_lifecycle_and_restrictions(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    create_resp = await api_client.post(
        "/api/v1/tokens",
        headers=dev_headers,
        json={"name": "Antigravity MCP", "scopes": ["trips:read", "trips:write"]},
    )
    assert create_resp.status_code == 201
    token_data = create_resp.json()
    plaintext = token_data["plaintext_token"]
    assert plaintext.startswith("tp_pat_")

    pat_headers = {"Authorization": f"Bearer {plaintext}"}

    # PAT can authenticate against /me.
    me_resp = await api_client.get("/api/v1/me", headers=pat_headers)
    assert me_resp.status_code == 200

    # PAT cannot mint another PAT, mutate user preferences, or enumerate/revoke tokens.
    mint_resp = await api_client.post(
        "/api/v1/tokens",
        headers=pat_headers,
        json={"name": "Nested Token", "scopes": ["trips:read"]},
    )
    assert mint_resp.status_code == 403

    patch_me_resp = await api_client.patch(
        "/api/v1/me",
        headers=pat_headers,
        json={"home_currency": "USD"},
    )
    assert patch_me_resp.status_code == 403

    list_tok_resp = await api_client.get("/api/v1/tokens", headers=pat_headers)
    assert list_tok_resp.status_code == 403

    revoke_tok_resp = await api_client.delete(
        f"/api/v1/tokens/{token_data['id']}", headers=pat_headers
    )
    assert revoke_tok_resp.status_code == 403

    # Revoking the PAT via human session immediately invalidates it.
    del_resp = await api_client.delete(
        f"/api/v1/tokens/{token_data['id']}", headers=dev_headers
    )
    assert del_resp.status_code == 204

    revoked_resp = await api_client.get("/api/v1/me", headers=pat_headers)
    assert revoked_resp.status_code == 401


@pytest.mark.asyncio
async def test_auxiliary_endpoints_enforce_pat_scopes(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    create_resp = await api_client.post(
        "/api/v1/tokens",
        headers=dev_headers,
        json={"name": "Trips Reader", "scopes": ["trips:read"]},
    )
    assert create_resp.status_code == 201
    pat_headers = {"Authorization": f"Bearer {create_resp.json()['plaintext_token']}"}

    # trips:read permits link/place utilities (400 here is SSRF validation, not 403).
    link_resp = await api_client.post(
        "/api/v1/links/resolve-title",
        headers=pat_headers,
        json={"url": "http://169.254.169.254/latest/meta-data/"},
    )
    assert link_resp.status_code == 400

    # trips:read alone is rejected by FX endpoint which requires expenses:read.
    fx_resp = await api_client.get(
        "/api/v1/fx/rate?from=TWD&to=TWD", headers=pat_headers
    )
    assert fx_resp.status_code == 403


@pytest.mark.asyncio
async def test_profile_update_null_rejection_iso_validation_and_display_name_strip(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    """T-18 / AA-BUG-02: PATCH /me strips display_name and validates ISO fields."""
    ok_resp = await api_client.patch(
        "/api/v1/me",
        headers=dev_headers,
        json={
            "display_name": "  Clement Lin  ",
            "home_country_code": "jp",
            "home_currency": "jpy",
        },
    )
    assert ok_resp.status_code == 200
    body = ok_resp.json()
    assert body["display_name"] == "Clement Lin"
    assert body["home_country_code"] == "JP"
    assert body["home_currency"] == "JPY"

    # Explicit null on nullable display_name clears it cleanly.
    clear_name = await api_client.patch(
        "/api/v1/me",
        headers=dev_headers,
        json={"display_name": None},
    )
    assert clear_name.status_code == 200
    assert clear_name.json()["display_name"] is None
    assert clear_name.json()["home_country_code"] == "JP"

    # Reject whitespace display_name, null non-nullable ISO fields, or non-alpha codes.
    invalid_payloads: list[dict[str, object]] = [
        {"display_name": "   "},
        {"home_country_code": None},
        {"home_currency": None},
        {"home_country_code": "12"},
        {"home_country_code": "T "},
        {"home_country_code": "TWN"},
        {"home_currency": "123"},
        {"home_currency": "US"},
        {"home_currency": "USDT"},
    ]
    for bad_payload in invalid_payloads:
        bad_resp = await api_client.patch(
            "/api/v1/me", headers=dev_headers, json=bad_payload
        )
        assert bad_resp.status_code == 422, f"Expected 422 for {bad_payload}"


@pytest.mark.asyncio
async def test_pat_listing_order_validation_and_idempotent_delete(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    """T-03, T-19, T-34 / AA-BUG-02: listing order, name/scope validation, delete."""
    # Reject empty/whitespace names and empty or unsupported scopes with 422.
    for bad_token_payload in (
        {"name": "   "},
        {"name": "Empty Scopes", "scopes": []},
        {"name": "Bad Scope", "scopes": ["admin:all"]},
    ):
        bad_resp = await api_client.post(
            "/api/v1/tokens", headers=dev_headers, json=bad_token_payload
        )
        assert bad_resp.status_code == 422

    first_resp = await api_client.post(
        "/api/v1/tokens",
        headers=dev_headers,
        json={"name": "  First Agent  ", "scopes": ["trips:read"]},
    )
    assert first_resp.status_code == 201
    first_tok = first_resp.json()
    assert first_tok["name"] == "First Agent"

    future_expiry = (datetime.now(UTC) + timedelta(days=14)).isoformat()
    second_resp = await api_client.post(
        "/api/v1/tokens",
        headers=dev_headers,
        json={
            "name": "  Second Agent  ",
            "scopes": ["trips:write", "trips:read", "trips:write"],
            "expires_at": future_expiry,
        },
    )
    assert second_resp.status_code == 201
    second_tok = second_resp.json()
    assert second_tok["name"] == "Second Agent"
    assert second_tok["scopes"] == ["trips:write", "trips:read"]
    assert second_tok["expires_at"] is not None

    # GET /api/v1/tokens lists newest-first without exposing token_hash or plaintext.
    list_resp = await api_client.get("/api/v1/tokens", headers=dev_headers)
    assert list_resp.status_code == 200
    listed = list_resp.json()
    assert [item["id"] for item in listed[:2]] == [second_tok["id"], first_tok["id"]]
    for item in listed:
        assert "token_hash" not in item
        assert "plaintext_token" not in item

    # Repeated DELETE is idempotent (204 both times).
    del_once = await api_client.delete(
        f"/api/v1/tokens/{first_tok['id']}", headers=dev_headers
    )
    assert del_once.status_code == 204
    del_twice = await api_client.delete(
        f"/api/v1/tokens/{first_tok['id']}", headers=dev_headers
    )
    assert del_twice.status_code == 204


@pytest.mark.asyncio
async def test_prod_rejects_dev_bypass_bad_jwt_and_invalid_pats() -> None:
    """T-31, T-32, T-33 & AA-BUG-01: PROD fail-closed auth and suspension pre-check."""
    reset_rate_limiters()
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    configure_sqlite_foreign_keys(engine)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(engine, expire_on_commit=False)

    async def _override_db() -> AsyncGenerator[AsyncSession, None]:
        async with session_factory() as session:
            yield session

    prod_settings = Settings(
        app_env="PROD",
        dev_user_id="dev-test-user",
        admin_emails="promoted-owner@example.test",
        rate_limit_enabled=False,
    )
    app = create_app(prod_settings)
    app.dependency_overrides[get_db] = _override_db
    app.dependency_overrides[get_settings] = lambda: prod_settings

    def _fake_verify(raw_token: str) -> dict[str, str]:
        if raw_token == "malformed-no-uid":
            return {"email": "nouid@example.test"}
        if raw_token == "suspended-relogin":
            return {
                "uid": "uid-suspended-1",
                "email": "promoted-owner@example.test",
            }
        raise ValueError("Invalid JWT signature")

    old_login = datetime(2026, 1, 1, 0, 0, tzinfo=UTC)
    expired_plaintext, expired_prefix, expired_hash = generate_personal_token()
    orphan_plaintext, _orphan_prefix, orphan_hash = generate_personal_token()

    async with session_factory() as session:
        suspended_user = User(
            firebase_uid="uid-suspended-1",
            email="original@example.test",
            display_name="Original",
            role=UserRole.USER.value,
            is_active=False,
            last_login_at=old_login,
        )
        active_member = User(
            firebase_uid="uid-active-1",
            email="active@example.test",
            display_name="Active",
            role=UserRole.FRIEND.value,
            is_active=True,
        )
        session.add_all([suspended_user, active_member])
        await session.flush()

        session.add(
            ApiToken(
                user_id=active_member.id,
                name="Expired CLI",
                token_prefix=expired_prefix,
                token_hash=expired_hash,
                scopes=["trips:read"],
                expires_at=datetime.now(UTC) - timedelta(minutes=5),
            )
        )
        await session.commit()

    client = AsyncClient(transport=ASGITransport(app=app), base_url="http://test")
    try:
        with (
            patch("app.core.auth._ensure_firebase_initialized"),
            patch(
                "app.core.auth.firebase_auth.verify_id_token",
                side_effect=_fake_verify,
            ),
        ):
            async with client:
                # T-31: DEV_USER_ID bearer token is rejected in PROD -> 401.
                dev_in_prod = await client.get(
                    "/api/v1/me", headers={"Authorization": "Bearer dev-test-user"}
                )
                assert dev_in_prod.status_code == 401
                assert dev_in_prod.json()["detail"] == "Invalid authentication token"

                # T-32: Invalid Firebase JWT -> 401; missing uid claim -> 401.
                bad_jwt = await client.get(
                    "/api/v1/me", headers={"Authorization": "Bearer bad-firebase-jwt"}
                )
                assert bad_jwt.status_code == 401
                assert bad_jwt.json()["detail"] == "Invalid authentication token"

                no_uid = await client.get(
                    "/api/v1/me", headers={"Authorization": "Bearer malformed-no-uid"}
                )
                assert no_uid.status_code == 401
                assert no_uid.json()["detail"] == "Malformed Firebase token"

                # AA-BUG-01: Suspended user raises 403 before mutating DB metadata.
                susp_resp = await client.get(
                    "/api/v1/me",
                    headers={"Authorization": "Bearer suspended-relogin"},
                )
                assert susp_resp.status_code == 403
                assert susp_resp.json()["detail"] == "Account has been suspended"

                async with session_factory() as check_session:
                    reloaded = await check_session.scalar(
                        select(User).where(User.firebase_uid == "uid-suspended-1")
                    )
                    assert reloaded is not None
                    assert reloaded.email == "original@example.test"
                    assert reloaded.role == UserRole.USER.value
                    assert reloaded.last_login_at in (
                        old_login,
                        old_login.replace(tzinfo=None),
                    )

                # T-33: Unknown PAT -> 401; Expired PAT -> 401.
                unknown_pat = await client.get(
                    "/api/v1/me",
                    headers={"Authorization": "Bearer tp_pat_unknown_token_value"},
                )
                assert unknown_pat.status_code == 401
                assert unknown_pat.json()["detail"] == "Invalid or revoked API token"

                expired_pat = await client.get(
                    "/api/v1/me",
                    headers={"Authorization": f"Bearer {expired_plaintext}"},
                )
                assert expired_pat.status_code == 401
                assert expired_pat.json()["detail"] == "API token has expired"

        # T-33: Orphan PAT (missing owner row) -> 401 Token owner not found.
        orphan_token_row = ApiToken(
            id="tok-orphan",
            user_id="missing-user-id",
            name="Orphan",
            token_prefix="tp_pat_orphan0",
            token_hash=orphan_hash,
            scopes=["trips:read"],
        )
        fake_db = AsyncMock(spec=AsyncSession)
        fake_db.scalar.return_value = orphan_token_row
        fake_db.get.return_value = None
        with pytest.raises(HTTPException) as exc_info:
            await _verify_pat(fake_db, orphan_plaintext)
        assert exc_info.value.status_code == 401
        assert exc_info.value.detail == "Token owner not found"
    finally:
        reset_rate_limiters()
        await engine.dispose()
