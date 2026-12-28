"""Tests for FX exchange rate lookup endpoint and caching."""

import asyncio
from collections.abc import AsyncGenerator
from unittest.mock import AsyncMock, patch

import httpx
import pytest
from fastapi_core.security.ratelimit import reset_rate_limiters
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.config import Settings, get_settings
from app.core.database import Base, configure_sqlite_foreign_keys, get_db
from app.main import create_app
from app.services.fx_service import (
    FxRateUnavailableError,
    OpenErApiProvider,
    _round_rate,
)


def test_round_rate_preserves_precision_for_micro_currencies() -> None:
    assert _round_rate(0.215432) == 0.2154
    assert _round_rate(0.00003937) == 0.00003937


@pytest.mark.asyncio
async def test_fx_rate_requires_auth_and_returns_rate(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    unauth = await api_client.get("/api/v1/fx/rate?from=JPY&to=TWD")
    assert unauth.status_code == 401

    same = await api_client.get("/api/v1/fx/rate?from=TWD&to=TWD", headers=dev_headers)
    assert same.status_code == 200
    assert same.json()["rate"] == 1.0

    with patch(
        "app.services.fx_service.OpenErApiProvider.get_rate",
        new=AsyncMock(return_value=(0.2135, "open_er_api", False)),
    ):
        resp = await api_client.get(
            "/api/v1/fx/rate?from=jpy&to=twd", headers=dev_headers
        )
    assert resp.status_code == 200
    body = resp.json()
    assert body["from_currency"] == "JPY"
    assert body["to_currency"] == "TWD"
    assert body["rate"] == 0.2135


@pytest.mark.asyncio
async def test_fx_provider_deduplicates_concurrent_lookups_and_bounds_cache() -> None:
    provider = OpenErApiProvider(ttl_seconds=60, max_cache_entries=2)
    upstream_calls = 0

    async def _fake_request(*_args: object, **_kwargs: object) -> httpx.Response:
        nonlocal upstream_calls
        upstream_calls += 1
        await asyncio.sleep(0.02)
        base = str(_args[2]).rsplit("/", maxsplit=1)[-1]
        return httpx.Response(200, json={"rates": {"TWD": 0.22, "USD": 0.007, base: 1}})

    with patch(
        "app.services.fx_service.request_with_resilience",
        side_effect=_fake_request,
    ):
        results = await asyncio.gather(
            *(provider.get_rate("JPY", "TWD") for _ in range(8))
        )
        assert upstream_calls == 1
        assert all(rate == 0.22 for rate, _, _ in results)

        # Filling past max_cache_entries=2 evicts the oldest base currency.
        await provider.get_rate("EUR", "TWD")
        await provider.get_rate("KRW", "TWD")
        assert len(provider._cache) == 2
        assert "JPY" not in provider._cache


@pytest.mark.asyncio
async def test_fx_provider_fails_closed_on_upstream_errors_and_invalid_rates() -> None:
    provider = OpenErApiProvider(ttl_seconds=60, max_cache_entries=4)

    # Upstream HTTP 503 fails closed for both known and previously uncached pairs.
    with patch(
        "app.services.fx_service.request_with_resilience",
        new=AsyncMock(return_value=httpx.Response(503, json={"error": "down"})),
    ):
        for src in ("JPY", "THB"):
            with pytest.raises(FxRateUnavailableError) as exc_info:
                await provider.get_rate(src, "TWD")
            assert exc_info.value.from_currency == src
            assert exc_info.value.to_currency == "TWD"
            assert f"{src}->TWD" in str(exc_info.value)

    # Network error fails closed.
    with (
        patch(
            "app.services.fx_service.request_with_resilience",
            new=AsyncMock(side_effect=httpx.ConnectError("network unreachable")),
        ),
        pytest.raises(FxRateUnavailableError),
    ):
        await provider.get_rate("JPY", "TWD")

    # Missing target currency, boolean, zero, negative, or non-finite rates fail closed.
    for raw_resp in (
        httpx.Response(200, json={"rates": {"USD": 0.007}}),
        httpx.Response(200, json={"rates": {"TWD": True}}),
        httpx.Response(200, json={"rates": {"TWD": 0}}),
        httpx.Response(200, json={"rates": {"TWD": -0.21}}),
        httpx.Response(
            200,
            content=b'{"rates": {"TWD": NaN}}',
            headers={"Content-Type": "application/json"},
        ),
        httpx.Response(
            200,
            content=b'{"rates": {"TWD": Infinity}}',
            headers={"Content-Type": "application/json"},
        ),
        httpx.Response(200, json="not-a-dict"),
        httpx.Response(200, content=b"{invalid-json"),
    ):
        with (
            patch(
                "app.services.fx_service.request_with_resilience",
                new=AsyncMock(return_value=raw_resp),
            ),
            pytest.raises(FxRateUnavailableError),
        ):
            await provider.get_rate("JPY", "TWD")


@pytest.mark.asyncio
async def test_fx_rate_endpoint_returns_503_when_upstream_unavailable(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    with patch(
        "app.services.fx_service.request_with_resilience",
        new=AsyncMock(side_effect=httpx.ConnectError("offline")),
    ):
        resp = await api_client.get(
            "/api/v1/fx/rate?from=THB&to=TWD", headers=dev_headers
        )
    assert resp.status_code == 503
    assert "THB->TWD" in resp.json()["detail"]


@pytest.mark.asyncio
async def test_fx_rejects_non_alpha_currency_codes_in_provider_and_endpoints(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    """EFX-BUG-05 / T-29c: Enforce strict ^[A-Za-z]{3}$ across FX and expense APIs."""
    provider = OpenErApiProvider(ttl_seconds=60, max_cache_entries=4)
    mock_http = AsyncMock()
    with patch("app.services.fx_service.request_with_resilience", new=mock_http):
        for bad_src, bad_dst in (
            ("   ", "   "),
            ("a/b", "TWD"),
            ("JPY", "123"),
            ("JP", "TWD"),
            ("JPYX", "TWD"),
        ):
            with pytest.raises(ValueError, match="3-letter ISO alpha"):
                await provider.get_rate(bad_src, bad_dst)
    assert mock_http.await_count == 0

    for query in (
        "from=%20%20%20&to=%20%20%20",
        "from=a/b&to=TWD",
        "from=JPY&to=123",
        "from=JP&to=TWD",
    ):
        bad_fx = await api_client.get(
            f"/api/v1/fx/rate?{query}", headers=dev_headers
        )
        assert bad_fx.status_code == 422

    # Leading/trailing whitespace around a valid 3-letter alpha code trims cleanly.
    with patch(
        "app.services.fx_service.OpenErApiProvider.get_rate",
        new=AsyncMock(return_value=(0.214, "open_er_api", False)),
    ):
        trimmed_fx = await api_client.get(
            "/api/v1/fx/rate?from=%20jpy%20&to=%20twd%20", headers=dev_headers
        )
    assert trimmed_fx.status_code == 200
    assert trimmed_fx.json()["from_currency"] == "JPY"
    assert trimmed_fx.json()["to_currency"] == "TWD"

    trip = (
        await api_client.post(
            "/api/v1/trips",
            headers=dev_headers,
            json={
                "title": "Currency Validation Trip",
                "country_codes": ["JP"],
                "start_date": "2026-10-01",
                "end_date": "2026-10-02",
            },
        )
    ).json()

    for invalid_code in ("   ", "a/b", "123", "JP"):
        bad_create = await api_client.post(
            f"/api/v1/trips/{trip['id']}/expenses",
            headers=dev_headers,
            json={
                "title": "Invalid Currency",
                "category": "FOOD",
                "amount_original": "100",
                "currency_original": invalid_code,
            },
        )
        assert bad_create.status_code == 422

    valid_exp = (
        await api_client.post(
            f"/api/v1/trips/{trip['id']}/expenses",
            headers=dev_headers,
            json={
                "title": "Valid Ramen",
                "category": "FOOD",
                "amount_original": "1000",
                "currency_original": " jpy ",
                "exchange_rate": "0.21",
            },
        )
    ).json()
    assert valid_exp["currency_original"] == "JPY"

    for invalid_code in ("   ", "a/b", "123"):
        bad_patch = await api_client.patch(
            f"/api/v1/expenses/{valid_exp['id']}",
            headers=dev_headers,
            json={"currency_original": invalid_code},
        )
        assert bad_patch.status_code == 422

    # Explicit null on non-nullable currency_original continues to be ignored per R-06.
    null_patch = await api_client.patch(
        f"/api/v1/expenses/{valid_exp['id']}",
        headers=dev_headers,
        json={"currency_original": None, "title": "Still JPY"},
    )
    assert null_patch.status_code == 200
    assert null_patch.json()["currency_original"] == "JPY"


@pytest.mark.asyncio
async def test_prod_fx_rate_limits_admin_exemption_and_no_store_headers() -> None:
    """EFX-BUG-05 / T-28: Align PROD places rate limit & Cache-Control: no-store."""
    prod_settings = Settings(
        app_env="PROD",
        admin_emails="admin@example.test",
        allowed_emails="friend@example.test",
        rate_limit_enabled=True,
        rate_limit_places_per_min=2,
    )
    reset_rate_limiters()
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    configure_sqlite_foreign_keys(engine)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    session_factory = async_sessionmaker(engine, expire_on_commit=False)

    async def _override_db() -> AsyncGenerator[AsyncSession, None]:
        async with session_factory() as session:
            yield session

    app = create_app(settings_override=prod_settings)
    app.dependency_overrides[get_db] = _override_db
    app.dependency_overrides[get_settings] = lambda: prod_settings

    def _verify_token(token: str) -> dict[str, str]:
        if token == "admin-tok":
            return {"uid": "uid-admin", "email": "admin@example.test"}
        return {"uid": "uid-friend", "email": "friend@example.test"}

    friend_headers = {"Authorization": "Bearer friend-tok"}
    admin_headers = {"Authorization": "Bearer admin-tok"}

    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as client:
            with (
                patch("app.core.auth._ensure_firebase_initialized"),
                patch(
                    "app.core.auth.firebase_auth.verify_id_token",
                    side_effect=_verify_token,
                ),
                patch(
                    "app.services.fx_service.OpenErApiProvider.get_rate",
                    new=AsyncMock(return_value=(0.215, "open_er_api", False)),
                ),
            ):
                trip = (
                    await client.post(
                        "/api/v1/trips",
                        headers=friend_headers,
                        json={
                            "title": "PROD Rate Limit Trip",
                            "country_codes": ["JP"],
                            "start_date": "2026-11-01",
                            "end_date": "2026-11-02",
                        },
                    )
                ).json()

                # Domestic and manual-rate expenses never consume the places FX bucket.
                for idx in range(3):
                    dom_exp = await client.post(
                        f"/api/v1/trips/{trip['id']}/expenses",
                        headers=friend_headers,
                        json={
                            "title": f"Domestic {idx}",
                            "category": "FOOD",
                            "amount_original": "100",
                            "currency_original": "TWD",
                        },
                    )
                    assert dom_exp.status_code == 201
                    assert dom_exp.headers["Cache-Control"] == "no-store"

                    manual_exp = await client.post(
                        f"/api/v1/trips/{trip['id']}/expenses",
                        headers=friend_headers,
                        json={
                            "title": f"Manual FX {idx}",
                            "category": "FOOD",
                            "amount_original": "1000",
                            "currency_original": "JPY",
                            "exchange_rate": "0.21",
                        },
                    )
                    assert manual_exp.status_code == 201

                # Hit 1/2: GET /api/v1/fx/rate succeeds with Cache-Control: no-store.
                fx_ok = await client.get(
                    "/api/v1/fx/rate?from=JPY&to=TWD", headers=friend_headers
                )
                assert fx_ok.status_code == 200
                assert fx_ok.headers["Cache-Control"] == "no-store"

                # Hit 2/2: Cross-currency POST /expenses without rate uses bucket.
                live_exp = await client.post(
                    f"/api/v1/trips/{trip['id']}/expenses",
                    headers=friend_headers,
                    json={
                        "title": "Live FX Expense",
                        "category": "TRANSIT",
                        "amount_original": "2000",
                        "currency_original": "JPY",
                    },
                )
                assert live_exp.status_code == 201
                live_exp_id = live_exp.json()["id"]

                # Hit 3+: GET /fx/rate, live-FX POST/PATCH /expenses, and MCP throttle.
                fx_429 = await client.get(
                    "/api/v1/fx/rate?from=JPY&to=TWD", headers=friend_headers
                )
                assert fx_429.status_code == 429
                assert int(fx_429.headers["Retry-After"]) >= 1

                post_429 = await client.post(
                    f"/api/v1/trips/{trip['id']}/expenses",
                    headers=friend_headers,
                    json={
                        "title": "Throttled Live FX Create",
                        "category": "FOOD",
                        "amount_original": "500",
                        "currency_original": "EUR",
                    },
                )
                assert post_429.status_code == 429
                assert int(post_429.headers["Retry-After"]) >= 1

                patch_429 = await client.patch(
                    f"/api/v1/expenses/{live_exp_id}",
                    headers=friend_headers,
                    json={"currency_original": "EUR"},
                )
                assert patch_429.status_code == 429

                mcp_429 = await client.post(
                    "/mcp",
                    headers=friend_headers,
                    json={
                        "jsonrpc": "2.0",
                        "id": 1,
                        "method": "tools/call",
                        "params": {
                            "name": "get_fx_rate",
                            "arguments": {
                                "from_currency": "JPY",
                                "to_currency": "TWD",
                            },
                        },
                    },
                )
                assert mcp_429.status_code == 200
                assert mcp_429.headers["Cache-Control"] == "no-store"
                assert mcp_429.json()["result"]["isError"] is True
                assert (
                    "Rate limit exceeded"
                    in mcp_429.json()["result"]["content"][0]["text"]
                )

                # Even while FX rate-limited, manual-rate expense & stats/summary work!
                manual_still_ok = await client.post(
                    f"/api/v1/trips/{trip['id']}/expenses",
                    headers=friend_headers,
                    json={
                        "title": "Manual Still Works",
                        "category": "FOOD",
                        "amount_original": "500",
                        "currency_original": "EUR",
                        "exchange_rate": "35.0",
                    },
                )
                assert manual_still_ok.status_code == 201

                summary_resp = await client.get(
                    f"/api/v1/trips/{trip['id']}/expenses", headers=friend_headers
                )
                assert summary_resp.status_code == 200
                assert summary_resp.headers["Cache-Control"] == "no-store"

                stats_resp = await client.get("/api/v1/stats", headers=friend_headers)
                assert stats_resp.status_code == 200
                assert stats_resp.headers["Cache-Control"] == "no-store"

                # Admin email is exempt from places rate limiting across repeated calls.
                for _ in range(4):
                    admin_fx = await client.get(
                        "/api/v1/fx/rate?from=JPY&to=TWD", headers=admin_headers
                    )
                    assert admin_fx.status_code == 200
    finally:
        reset_rate_limiters()
        await engine.dispose()
