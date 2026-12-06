"""Smoke tests for the system liveness and DB readiness endpoints."""

from collections.abc import AsyncGenerator

import pytest
from httpx import AsyncClient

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

    from httpx import ASGITransport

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
