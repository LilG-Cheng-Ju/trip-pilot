"""Smoke tests for the system liveness and DB readiness endpoints."""

import asyncio
from collections.abc import AsyncGenerator
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi_core.observability.health import (
    DEFAULT_READYZ_TIMEOUT_SECONDS,
    create_health_router,
)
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
    assert DEFAULT_READYZ_TIMEOUT_SECONDS == 2.0

    # 1. App-level /readyz maps TimeoutError cleanly to 503 without leaking internals.
    class _TimeoutSession:
        async def execute(self, *_args: object, **_kwargs: object) -> None:
            raise TimeoutError("db probe timed out")

    async def _override_timeout_db() -> AsyncGenerator[_TimeoutSession, None]:
        yield _TimeoutSession()

    app = create_app()
    app.dependency_overrides[get_db] = _override_timeout_db

    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        app_response = await client.get("/readyz")

    assert app_response.status_code == 503
    assert app_response.json() == {
        "status": "unavailable",
        "service": "tripilot-api",
        "database": "unavailable",
    }
    assert "Traceback" not in app_response.text
    assert "TimeoutError" not in app_response.text

    # 2. Public create_health_router enforces readyz_timeout_seconds on hanging DB.
    class _HangingSession:
        async def execute(self, *_args: object, **_kwargs: object) -> None:
            await asyncio.Event().wait()

    async def _hanging_db() -> AsyncGenerator[Any, None]:
        yield _HangingSession()

    bounded_app = FastAPI()
    bounded_app.include_router(
        create_health_router(
            service_name="tripilot-api",
            get_db=_hanging_db,
            readyz_timeout_seconds=0.05,
        )
    )

    async with AsyncClient(
        transport=ASGITransport(app=bounded_app),
        base_url="http://test",
    ) as client:
        response = await client.get("/readyz")

    assert response.status_code == 503
    assert response.json() == {
        "status": "unavailable",
        "service": "tripilot-api",
        "database": "unavailable",
    }
    assert "Traceback" not in response.text
    assert "TimeoutError" not in response.text
    assert "postgresql://" not in response.text
