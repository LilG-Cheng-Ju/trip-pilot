"""Smoke tests for the system liveness and DB readiness endpoints."""

import asyncio
from collections.abc import AsyncGenerator, Coroutine
from typing import Any
from unittest.mock import patch

import fastapi_core.observability.health as health_module
import pytest
from httpx import ASGITransport, AsyncClient

from app.core.database import get_db
from app.main import create_app


@pytest.mark.asyncio
async def test_healthz_returns_ok(api_client: AsyncClient) -> None:
    response = await api_client.get("/healthz")

    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["service"] == "tripilot-api"


@pytest.mark.asyncio
async def test_readyz_returns_ok_when_db_is_reachable(
    api_client: AsyncClient,
) -> None:
    response = await api_client.get("/readyz")

    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "service": "tripilot-api",
        "database": "ok",
    }


@pytest.mark.asyncio
async def test_readyz_returns_503_without_leaking_internals_when_db_fails() -> None:
    class _BrokenSession:
        async def execute(self, *_args: object, **_kwargs: object) -> None:
            raise RuntimeError("postgresql://secret_user:secret_pw@db.internal/prod")

    async def _override_broken_db() -> AsyncGenerator[_BrokenSession, None]:
        yield _BrokenSession()

    app = create_app()
    app.dependency_overrides[get_db] = _override_broken_db

    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        response = await client.get("/readyz")

    assert response.status_code == 503
    assert response.json() == {
        "status": "unavailable",
        "service": "tripilot-api",
        "database": "unavailable",
    }
    assert "secret" not in response.text
    assert "postgresql://" not in response.text


@pytest.mark.asyncio
async def test_readyz_returns_503_when_db_probe_times_out() -> None:
    assert health_module.DEFAULT_READYZ_TIMEOUT_SECONDS == 2.0
    observed_timeouts: list[float | None] = []
    real_wait_for = asyncio.wait_for

    class _HangingSession:
        async def execute(self, *_args: object, **_kwargs: object) -> None:
            await asyncio.Event().wait()

    async def _override_hanging_db() -> AsyncGenerator[_HangingSession, None]:
        yield _HangingSession()

    async def _fast_wait_for(
        fut: Coroutine[Any, Any, Any], timeout: float | None
    ) -> Any:
        observed_timeouts.append(timeout)
        return await real_wait_for(fut, timeout=0.02)

    app = create_app()
    app.dependency_overrides[get_db] = _override_hanging_db

    with patch(
        "fastapi_core.observability.health.asyncio.wait_for",
        side_effect=_fast_wait_for,
    ):
        async with AsyncClient(
            transport=ASGITransport(app=app),
            base_url="http://test",
        ) as client:
            response = await client.get("/readyz")

    assert observed_timeouts == [2.0]
    assert response.status_code == 503
    assert response.json() == {
        "status": "unavailable",
        "service": "tripilot-api",
        "database": "unavailable",
    }
    assert "Traceback" not in response.text
    assert "TimeoutError" not in response.text
    assert "postgresql://" not in response.text
