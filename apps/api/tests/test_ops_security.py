"""Tests for structured logging, request IDs, rate limiting, and hardening."""

import socket
import sqlite3
from collections.abc import AsyncGenerator
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi_core.security.ratelimit import reset_rate_limiters
from fastapi_core.security.ssrf import ensure_public_url_target
from httpx import ASGITransport, AsyncClient
from pydantic import SecretStr, ValidationError
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.config import Settings, get_settings
from app.core.database import Base, configure_sqlite_foreign_keys, get_db
from app.main import create_app
from app.services.places import (
    GooglePlacesProvider,
    PlaceCandidate,
    get_place_search_provider,
)


async def _build_prod_test_client(
    settings: Settings,
) -> tuple[AsyncClient, object, AsyncSession]:
    """Create a standalone AsyncClient configured with custom PROD settings."""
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

    # Attach an unhandled error route solely to verify global exception masking.
    @app.get("/_test/boom")
    async def _boom() -> None:
        raise RuntimeError("sensitive internal database detail")

    client = AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    )
    return client, engine, session_factory()


@pytest.mark.asyncio
async def test_request_id_and_prod_exception_masking() -> None:
    prod_settings = Settings(
        app_env="PROD",
        rate_limit_enabled=False,
    )
    client, engine, session = await _build_prod_test_client(prod_settings)
    await session.close()
    try:
        async with client:
            health = await client.get(
                "/healthz", headers={"X-Request-ID": "req-abc_123"}
            )
            assert health.status_code == 200
            assert health.headers["X-Request-ID"] == "req-abc_123"
            assert "env" not in health.json()

            # Unsafe or oversized request IDs are replaced with generated hex IDs.
            bad_id = await client.get(
                "/healthz", headers={"X-Request-ID": "bad id!@#"}
            )
            assert bad_id.status_code == 200
            assert bad_id.headers["X-Request-ID"] != "bad id!@#"

            # OpenAPI/Swagger UI must be disabled in PROD.
            assert (await client.get("/api/v1/docs")).status_code == 404
            assert (await client.get("/api/v1/openapi.json")).status_code == 404

            boom = await client.get(
                "/_test/boom", headers={"X-Request-ID": "trace-500"}
            )
            assert boom.status_code == 500
            body = boom.json()
            assert body == {
                "detail": "Internal server error",
                "request_id": "trace-500",
            }
            assert "sensitive" not in str(body)
    finally:
        reset_rate_limiters()
        await engine.dispose()  # type: ignore[attr-defined]


@pytest.mark.asyncio
async def test_rate_limit_and_admin_exemption_across_firebase_and_pat() -> None:
    prod_settings = Settings(
        app_env="PROD",
        admin_emails="billlcj104@gmail.com",
        allowed_emails="friend@example.test",
        rate_limit_enabled=True,
        rate_limit_places_per_min=2,
        rate_limit_public_per_min=2,
    )
    client, engine, session = await _build_prod_test_client(prod_settings)
    await session.close()
    try:
        fake_candidate = PlaceCandidate(
            name="Spot",
            address="Tokyo",
            latitude=35.68,
            longitude=139.76,
            google_maps_url="https://maps.google.com/?q=35.68,139.76",
            provider="photon_osm",
        )

        class _FakeProvider:
            async def search(
                self, query: str, language: str = "zh-TW", limit: int = 5
            ) -> list[PlaceCandidate]:
                del query, language, limit
                return [fake_candidate]

        def _verify_token(token: str) -> dict[str, str]:
            if token == "admin-tok":
                return {"uid": "uid-admin", "email": "billlcj104@gmail.com"}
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
                patch(
                    "app.api.v1.places.get_place_search_provider",
                    return_value=_FakeProvider(),
                ),
            ):
                # Uninvited stranger can load /me (role=USER) to see the invite gate,
                # but cannot access member/places endpoints until redeeming an invite.
                stranger_me = await client.get(
                    "/api/v1/me",
                    headers={"Authorization": "Bearer stranger-tok"},
                )
                assert stranger_me.status_code == 200
                assert stranger_me.json()["role"] == "USER"
                stranger_places = await client.get(
                    "/api/v1/places/search?q=Tokyo",
                    headers={"Authorization": "Bearer stranger-tok"},
                )
                assert stranger_places.status_code == 403

                # Listed friend succeeds up to 2 places calls/min, 3rd returns 429.
                friend_hdrs = {"Authorization": "Bearer friend-tok"}
                assert (
                    await client.get(
                        "/api/v1/places/search?q=Tokyo", headers=friend_hdrs
                    )
                ).status_code == 200
                assert (
                    await client.get(
                        "/api/v1/places/search?q=Kyoto", headers=friend_hdrs
                    )
                ).status_code == 200
                blocked = await client.get(
                    "/api/v1/places/search?q=Osaka", headers=friend_hdrs
                )
                assert blocked.status_code == 429
                assert int(blocked.headers["Retry-After"]) >= 1

                # Admin email is exempt on both Firebase session AND Personal API Token.
                admin_hdrs = {"Authorization": "Bearer admin-tok"}
                pat_resp = await client.post(
                    "/api/v1/tokens",
                    headers=admin_hdrs,
                    json={"name": "Admin MCP", "scopes": ["trips:read"]},
                )
                assert pat_resp.status_code == 201
                admin_pat_hdrs = {
                    "Authorization": f"Bearer {pat_resp.json()['plaintext_token']}"
                }
                for _ in range(5):
                    assert (
                        await client.get(
                            "/api/v1/places/search?q=Sapporo", headers=admin_hdrs
                        )
                    ).status_code == 200
                    assert (
                        await client.get(
                            "/api/v1/places/search?q=Naha", headers=admin_pat_hdrs
                        )
                    ).status_code == 200

            # Public endpoints respect rate_limit_public_per_min=2.
            tpe_resp = await client.get("/api/v1/airports/search?q=TPE")
            hnd_resp = await client.get("/api/v1/airports/search?q=HND")
            assert tpe_resp.status_code == 200
            assert hnd_resp.status_code == 200
            pub_blocked = await client.get("/api/v1/airports/search?q=NRT")
            assert pub_blocked.status_code == 429
    finally:
        reset_rate_limiters()
        await engine.dispose()  # type: ignore[attr-defined]


@pytest.mark.asyncio
async def test_item_time_and_details_validation(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    trip = (
        await api_client.post(
            "/api/v1/trips",
            headers=dev_headers,
            json={
                "title": "Validation Trip",
                "country_codes": ["JP"],
                "start_date": "2026-11-24",
                "end_date": "2026-11-24",
            },
        )
    ).json()
    opt_id = trip["days"][0]["active_option_id"]

    # Reject malformed or out-of-range times.
    for bad_time in ("25:00", "12:60", "noon", "12:00:00"):
        resp = await api_client.post(
            f"/api/v1/options/{opt_id}/items",
            headers=dev_headers,
            json={"type": "SPOT", "title": "Bad Time", "start_time": bad_time},
        )
        assert resp.status_code == 422

    # Valid H:MM normalizes to zero-padded HH:MM.
    good = await api_client.post(
        f"/api/v1/options/{opt_id}/items",
        headers=dev_headers,
        json={"type": "SPOT", "title": "Morning Spot", "start_time": "8:05"},
    )
    assert good.status_code == 201
    assert good.json()["start_time"] == "08:05"

    # Malformed attachments or oversized details payload must return 422.
    bad_att_type = await api_client.post(
        f"/api/v1/options/{opt_id}/items",
        headers=dev_headers,
        json={
            "type": "SPOT",
            "title": "Bad Attachments",
            "details": {"attachments": "not-a-list"},
        },
    )
    assert bad_att_type.status_code == 422

    bad_att_entry = await api_client.post(
        f"/api/v1/options/{opt_id}/items",
        headers=dev_headers,
        json={
            "type": "SPOT",
            "title": "Missing URL",
            "details": {"attachments": [{"name": "ticket.pdf"}]},
        },
    )
    assert bad_att_entry.status_code == 422

    oversized = await api_client.post(
        f"/api/v1/options/{opt_id}/items",
        headers=dev_headers,
        json={
            "type": "SPOT",
            "title": "Oversized Details",
            "details": {"blob": "x" * 20_000},
        },
    )
    assert oversized.status_code == 422

    # Typed ItemType details validation on create and partial PATCH updates.
    bad_iata = await api_client.post(
        f"/api/v1/options/{opt_id}/items",
        headers=dev_headers,
        json={
            "type": "FLIGHT",
            "title": "Invalid IATA",
            "details": {"origin_iata": "ABCD", "dest_iata": "HND"},
        },
    )
    assert bad_iata.status_code == 422

    bad_dist = await api_client.post(
        f"/api/v1/options/{opt_id}/items",
        headers=dev_headers,
        json={
            "type": "FLIGHT",
            "title": "Negative Distance",
            "details": {"origin_iata": "TSA", "dest_iata": "HND", "distance_km": -10},
        },
    )
    assert bad_dist.status_code == 422

    bad_transit = await api_client.post(
        f"/api/v1/options/{opt_id}/items",
        headers=dev_headers,
        json={
            "type": "LOCAL_TRANSIT",
            "title": "Bad Duration",
            "details": {"duration_minutes": "about 20 min"},
        },
    )
    assert bad_transit.status_code == 422

    bad_transit_neg = await api_client.post(
        f"/api/v1/options/{opt_id}/items",
        headers=dev_headers,
        json={
            "type": "LOCAL_TRANSIT",
            "title": "Negative Duration",
            "details": {"duration_minutes": -5},
        },
    )
    assert bad_transit_neg.status_code == 422

    bad_stay_time = await api_client.post(
        f"/api/v1/options/{opt_id}/items",
        headers=dev_headers,
        json={
            "type": "STAY",
            "title": "Bad Check-in",
            "details": {"check_in_time": "25:00"},
        },
    )
    assert bad_stay_time.status_code == 422

    good_stay = await api_client.post(
        f"/api/v1/options/{opt_id}/items",
        headers=dev_headers,
        json={
            "type": "STAY",
            "title": "Good Ryokan",
            "details": {"check_in_time": "9:05"},
        },
    )
    assert good_stay.status_code == 201
    assert good_stay.json()["details"]["check_in_time"] == "09:05"

    # PATCH omitting `type` must still validate `details` against the stored type.
    transit = await api_client.post(
        f"/api/v1/options/{opt_id}/items",
        headers=dev_headers,
        json={
            "type": "LOCAL_TRANSIT",
            "title": "Metro Line",
            "details": {"mode": "METRO", "duration_minutes": 10},
        },
    )
    assert transit.status_code == 201
    transit_id = transit.json()["id"]

    bad_patch = await api_client.patch(
        f"/api/v1/items/{transit_id}",
        headers=dev_headers,
        json={"details": {"duration_minutes": "bad"}},
    )
    assert bad_patch.status_code == 422

    good_patch = await api_client.patch(
        f"/api/v1/items/{transit_id}",
        headers=dev_headers,
        json={"details": {"duration_minutes": 12, "custom_note": "ICOCA"}},
    )
    assert good_patch.status_code == 200
    assert good_patch.json()["details"]["duration_minutes"] == 12
    assert good_patch.json()["details"]["custom_note"] == "ICOCA"


@pytest.mark.asyncio
async def test_ensure_public_url_target_blocks_private_addresses() -> None:
    await ensure_public_url_target("8.8.8.8")

    for private_ip in ("127.0.0.1", "169.254.169.254", "10.0.0.1", "::1"):
        with pytest.raises(ValueError):
            await ensure_public_url_target(private_ip)

    async def _fake_getaddrinfo(
        *_args: object, **_kwargs: object
    ) -> list[tuple[object, ...]]:
        return [
            (
                socket.AF_INET,
                socket.SOCK_STREAM,
                6,
                "",
                ("192.168.1.10", 0),
            )
        ]

    with (
        patch("asyncio.AbstractEventLoop.getaddrinfo", side_effect=_fake_getaddrinfo),
        pytest.raises(ValueError),
    ):
        await ensure_public_url_target("rebind.example.test")


def test_blank_rate_limit_enabled_env_defaults_cleanly(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("RATE_LIMIT_ENABLED", "")
    assert Settings().rate_limit_enabled is None


def test_settings_fail_closed_cors_app_env_and_secret_masking(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    for bad_cors in ("*", "https://a.test, *"):
        with pytest.raises(ValidationError, match="CORS_ORIGINS"):
            Settings(cors_origins=bad_cors)

    monkeypatch.setenv("APP_ENV", "")
    assert Settings().app_env == "PROD"
    assert Settings(app_env="  ").app_env == "PROD"
    assert Settings(app_env="dev").app_env == "DEV"

    secret_val = "AIzaSuperSecretPlacesKey123"
    sec_settings = Settings(google_places_api_key=SecretStr(secret_val))
    assert isinstance(sec_settings.google_places_api_key, SecretStr)
    assert secret_val not in repr(sec_settings)
    with patch("app.services.places.get_settings", return_value=sec_settings):
        provider = get_place_search_provider()
    assert isinstance(provider, GooglePlacesProvider)
    assert provider.api_key == secret_val


@pytest.mark.asyncio
async def test_api_edge_security_headers_and_cors_allowlist() -> None:
    prod_settings = Settings(
        app_env="PROD",
        cors_origins="http://localhost:4200",
        rate_limit_enabled=False,
    )
    client, engine, session = await _build_prod_test_client(prod_settings)
    await session.close()
    try:
        async with client:
            for path, expected_status in (
                ("/healthz", 200),
                ("/readyz", 200),
                ("/_test/boom", 500),
            ):
                resp = await client.get(path)
                assert resp.status_code == expected_status
                assert resp.headers["X-Content-Type-Options"] == "nosniff"
                assert resp.headers["X-Frame-Options"] == "DENY"
                assert (
                    resp.headers["Referrer-Policy"]
                    == "strict-origin-when-cross-origin"
                )
                assert (
                    resp.headers["Permissions-Policy"]
                    == "geolocation=(), microphone=(), camera=()"
                )
                csp = resp.headers["Content-Security-Policy"]
                assert "frame-ancestors 'none'" in csp

            mcp_resp = await client.post(
                "/mcp",
                json={"jsonrpc": "2.0", "id": 1, "method": "initialize"},
            )
            assert mcp_resp.status_code == 401
            assert mcp_resp.headers["Cache-Control"] == "no-store"

            public_resp = await client.get("/api/v1/airports/search?q=TPE")
            assert public_resp.status_code == 200
            assert "Cache-Control" not in public_resp.headers

            # Public share endpoints must emit Cache-Control: no-store (PS-BUG-01).
            share_missing_resp = await client.get("/api/v1/public/trips/missing-token")
            assert share_missing_resp.status_code == 404
            assert share_missing_resp.headers["Cache-Control"] == "no-store"
            assert share_missing_resp.headers["X-Content-Type-Options"] == "nosniff"
            assert share_missing_resp.headers["X-Frame-Options"] == "DENY"

            # Allowed CORS preflight succeeds with explicit allowlists (no wildcards).
            ok_preflight = await client.options(
                "/api/v1/trips",
                headers={
                    "Origin": "http://localhost:4200",
                    "Access-Control-Request-Method": "PATCH",
                    "Access-Control-Request-Headers": (
                        "Authorization, Content-Type, X-Request-ID"
                    ),
                },
            )
            assert ok_preflight.status_code == 200
            assert "*" not in ok_preflight.headers["Access-Control-Allow-Methods"]
            assert "*" not in ok_preflight.headers["Access-Control-Allow-Headers"]

            # Unlisted headers must be rejected by CORSMiddleware.
            bad_preflight = await client.options(
                "/api/v1/trips",
                headers={
                    "Origin": "http://localhost:4200",
                    "Access-Control-Request-Method": "PATCH",
                    "Access-Control-Request-Headers": "X-Arbitrary-Evil",
                },
            )
            assert bad_preflight.status_code == 400
    finally:
        reset_rate_limiters()
        await engine.dispose()  # type: ignore[attr-defined]


@pytest.mark.asyncio
async def test_dev_lifespan_does_not_run_create_all_or_alter_table(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    db_file = tmp_path / "lifespan_pure_alembic.db"
    dev_settings = Settings(
        app_env="DEV",
        database_url=f"sqlite+aiosqlite:///{db_file.as_posix()}",
        rate_limit_enabled=False,
    )
    monkeypatch.setattr("app.main.get_settings", lambda: dev_settings)

    app = create_app(settings_override=dev_settings)
    async with app.router.lifespan_context(app):
        pass

    if db_file.exists():
        with sqlite3.connect(db_file) as conn:
            tables = conn.execute(
                "SELECT name FROM sqlite_master WHERE type='table'"
            ).fetchall()
        assert tables == []


@pytest.mark.asyncio
async def test_public_trip_share_cache_control_headers_and_ip_rate_limit() -> None:
    prod_settings = Settings(
        app_env="PROD",
        admin_emails="owner@example.test",
        rate_limit_enabled=True,
        rate_limit_public_per_min=2,
    )
    client, engine, session = await _build_prod_test_client(prod_settings)
    await session.close()
    try:
        async with client:
            with (
                patch("app.core.auth._ensure_firebase_initialized"),
                patch(
                    "app.core.auth.firebase_auth.verify_id_token",
                    return_value={"uid": "uid-owner", "email": "owner@example.test"},
                ),
            ):
                owner_hdrs = {"Authorization": "Bearer owner-tok"}
                trip = (
                    await client.post(
                        "/api/v1/trips",
                        headers=owner_hdrs,
                        json={
                            "title": "Public Rate Limit & Cache Trip",
                            "country_codes": ["JP"],
                            "start_date": "2026-12-01",
                            "end_date": "2026-12-01",
                        },
                    )
                ).json()
                share = (
                    await client.post(
                        f"/api/v1/trips/{trip['id']}/shares",
                        headers=owner_hdrs,
                        json={
                            "label": "Booking Ref Share",
                            "visibility_policy": {
                                "include_booking_refs": True,
                                "include_notes": False,
                                "include_expenses": False,
                                "include_backup_options": False,
                            },
                        },
                    )
                ).json()
                share_token = share["token"]

            for _ in range(2):
                ok_resp = await client.get(f"/api/v1/public/trips/{share_token}")
                assert ok_resp.status_code == 200
                assert ok_resp.headers["Cache-Control"] == "no-store"
                assert ok_resp.headers["X-Content-Type-Options"] == "nosniff"
                assert ok_resp.headers["X-Frame-Options"] == "DENY"
                assert (
                    ok_resp.headers["Referrer-Policy"]
                    == "strict-origin-when-cross-origin"
                )
                assert (
                    ok_resp.headers["Content-Security-Policy"]
                    == "default-src 'none'; frame-ancestors 'none'"
                )

            throttled = await client.get(f"/api/v1/public/trips/{share_token}")
            assert throttled.status_code == 429
            assert int(throttled.headers["Retry-After"]) >= 1
            assert throttled.headers["Cache-Control"] == "no-store"
            assert throttled.headers["X-Content-Type-Options"] == "nosniff"
    finally:
        reset_rate_limiters()
        await engine.dispose()  # type: ignore[attr-defined]


@pytest.mark.asyncio
async def test_public_discovery_endpoints_share_ip_rate_limit_bucket() -> None:
    prod_settings = Settings(
        app_env="PROD",
        rate_limit_enabled=True,
        rate_limit_public_per_min=2,
    )
    client, engine, session = await _build_prod_test_client(prod_settings)
    await session.close()
    try:
        async with client:
            first = await client.get("/gpt-openapi.json")
            second = await client.get("/llms.txt")
            third = await client.get("/api/v1/airports/search?q=TPE")

            assert first.status_code == 200
            assert second.status_code == 200
            assert third.status_code == 429
            assert int(third.headers["Retry-After"]) >= 1

            # Verify /gpt-openapi.json and /llms.txt directly return 429 + Retry-After.
            reset_rate_limiters()
            assert (
                await client.get("/api/v1/airports/search?q=TPE")
            ).status_code == 200
            assert (await client.get("/llms.txt")).status_code == 200

            gpt_blocked = await client.get("/gpt-openapi.json")
            assert gpt_blocked.status_code == 429
            assert int(gpt_blocked.headers["Retry-After"]) >= 1

            llms_blocked = await client.get("/llms.txt")
            assert llms_blocked.status_code == 429
            assert int(llms_blocked.headers["Retry-After"]) >= 1
    finally:
        reset_rate_limiters()
        await engine.dispose()  # type: ignore[attr-defined]


@pytest.mark.asyncio
async def test_dev_docs_csp_relaxation_vs_public_discovery_headers() -> None:
    dev_settings = Settings(
        app_env="DEV",
        rate_limit_enabled=False,
    )
    client, engine, session = await _build_prod_test_client(dev_settings)
    await session.close()
    try:
        async with client:
            for docs_path in ("/api/v1/docs", "/api/v1/redoc"):
                docs_resp = await client.get(docs_path)
                assert docs_resp.status_code == 200
                assert (
                    docs_resp.headers["Content-Security-Policy"]
                    == "frame-ancestors 'none'"
                )
                assert docs_resp.headers["Cache-Control"] == "no-store"
                assert docs_resp.headers["X-Content-Type-Options"] == "nosniff"
                assert docs_resp.headers["X-Frame-Options"] == "DENY"

            for discovery_path in ("/llms.txt", "/gpt-openapi.json"):
                disc_resp = await client.get(discovery_path)
                assert disc_resp.status_code == 200
                assert (
                    disc_resp.headers["Content-Security-Policy"]
                    == "default-src 'none'; frame-ancestors 'none'"
                )
                assert "Cache-Control" not in disc_resp.headers
    finally:
        reset_rate_limiters()
        await engine.dispose()  # type: ignore[attr-defined]


def test_logging_redacts_tripilot_tokens_bearer_and_query_secrets() -> None:
    import io
    import logging

    from fastapi_core.observability.logging import configure_logging

    token_prefixes = ("tp_pat_", "tp_oat_", "tp_ort_", "tp_ocs_", "tp_ocd_")
    secrets_to_mask = (
        "tp_pat_secretPatValue12345",
        "tp_oat_secretOAuthAccess67890",
        "tp_ort_secretOAuthRefreshABCDE",
        "tp_ocs_secretClientSecretFGHIJ",
        "tp_ocd_secretAuthCodeKLMNO",
        "eyJhbGciOiJSUzI1NiJ9.bearerPayload.sig",
        "querySecretToken999",
    )

    root = logging.getLogger()
    original_handlers = list(root.handlers)
    original_level = root.level
    try:
        for is_dev in (False, True):
            stream = io.StringIO()
            configure_logging(
                is_dev,
                stream=stream,
                token_prefixes=token_prefixes,
            )
            test_logger = logging.getLogger(
                f"test.redaction.{'dev' if is_dev else 'prod'}"
            )
            test_logger.info(
                "Tokens: %s %s %s %s %s Authorization: Bearer %s "
                "url=https://api.example/mcp?token=%s",
                *secrets_to_mask,
            )
            try:
                raise RuntimeError(
                    f"boom pat={secrets_to_mask[0]} oat={secrets_to_mask[1]} "
                    f"ort={secrets_to_mask[2]} ocs={secrets_to_mask[3]} "
                    f"ocd={secrets_to_mask[4]} Bearer {secrets_to_mask[5]} "
                    f"https://api.example/cb?token={secrets_to_mask[6]}"
                )
            except RuntimeError:
                test_logger.exception("Caught failure with secrets")

            output = stream.getvalue()
            assert "[REDACTED]" in output
            for raw_secret in secrets_to_mask:
                assert raw_secret not in output
            for prefix in token_prefixes:
                assert f"{prefix}[REDACTED]" in output
            assert "Bearer [REDACTED]" in output
            assert "?token=[REDACTED]" in output
    finally:
        root.handlers = original_handlers
        root.setLevel(original_level)
