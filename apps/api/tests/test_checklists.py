"""Integration tests for pre-trip checklists, saved lists, and imports."""

from collections.abc import AsyncGenerator
from unittest.mock import patch

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.config import Settings, get_settings
from app.core.database import Base, configure_sqlite_foreign_keys, get_db
from app.core.rate_limit import reset_rate_limiters
from app.main import create_app


async def _create_trip(
    client: AsyncClient, headers: dict[str, str], title: str
) -> str:
    resp = await client.post(
        "/api/v1/trips",
        headers=headers,
        json={
            "title": title,
            "start_date": "2026-10-10",
            "end_date": "2026-10-14",
            "country_codes": ["JP"],
            "default_currency": "JPY",
        },
    )
    assert resp.status_code == 201
    return str(resp.json()["id"])


@pytest.mark.asyncio
async def test_checklist_crud_dedup_and_multisource_import(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    trip_a = await _create_trip(api_client, dev_headers, "Autumn Tokyo")
    trip_b = await _create_trip(api_client, dev_headers, "Spring Kyoto")

    # Initial trip checklist is empty.
    empty = await api_client.get(
        f"/api/v1/trips/{trip_a}/checklist", headers=dev_headers
    )
    assert empty.status_code == 200
    assert empty.json()["total_count"] == 0
    assert empty.json()["done_count"] == 0

    # Create a TODO item with due_date + notes.
    created = await api_client.post(
        f"/api/v1/trips/{trip_a}/checklist",
        headers=dev_headers,
        json={
            "title": "Buy Skyliners ticket",
            "group": "TODO",
            "due_date": "2026-10-01",
            "notes": "Morning train",
        },
    )
    assert created.status_code == 201
    item = created.json()
    assert item["due_date"] == "2026-10-01"
    assert item["is_done"] is False

    # Mark done and clear due_date / notes via PATCH.
    updated = await api_client.patch(
        f"/api/v1/checklist-items/{item['id']}",
        headers=dev_headers,
        json={"is_done": True, "due_date": None, "notes": None},
    )
    assert updated.status_code == 200
    assert updated.json()["is_done"] is True
    assert updated.json()["due_date"] is None
    assert updated.json()["notes"] is None

    # Batch create deduplicates case-insensitively within the same group.
    batch = await api_client.post(
        f"/api/v1/trips/{trip_a}/checklist/batch",
        headers=dev_headers,
        json={
            "items": [
                {"title": "  buy skyliners ticket ", "group": "TODO"},
                {"title": "Passport", "group": "PACKING"},
                {"title": "passport", "group": "PACKING"},
            ]
        },
    )
    assert batch.status_code == 201
    assert batch.json()["added_count"] == 1
    assert batch.json()["skipped_duplicates"] == 2

    # Presets endpoint returns curated bilingual lists.
    presets_zh = await api_client.get(
        "/api/v1/checklist-presets?lang=zh-TW", headers=dev_headers
    )
    assert presets_zh.status_code == 200
    preset_ids = [p["id"] for p in presets_zh.json()]
    assert "essentials" in preset_ids
    assert "international" in preset_ids

    # User creates, updates, and uses a personal saved list.
    saved_create = await api_client.post(
        "/api/v1/checklist-lists",
        headers=dev_headers,
        json={
            "name": "Camera Kit",
            "items": [
                {"title": "Mirrorless body", "group": "PACKING"},
                {"title": "SD Cards", "group": "PACKING", "notes": "2x 128GB"},
            ],
        },
    )
    assert saved_create.status_code == 201
    saved_id = saved_create.json()["id"]

    saved_patch = await api_client.patch(
        f"/api/v1/checklist-lists/{saved_id}",
        headers=dev_headers,
        json={"name": "Photo Gear"},
    )
    assert saved_patch.status_code == 200
    assert saved_patch.json()["name"] == "Photo Gear"

    # Multi-source import into Trip B: preset + saved list + past trip A.
    imported = await api_client.post(
        f"/api/v1/trips/{trip_b}/checklist/import",
        headers=dev_headers,
        json={
            "preset_ids": ["essentials"],
            "saved_list_ids": [saved_id],
            "source_trip_id": trip_a,
            "lang": "en",
        },
    )
    assert imported.status_code == 201
    assert imported.json()["added_count"] >= 9

    # Imported items from Trip A have completion reset to False.
    b_list = (
        await api_client.get(
            f"/api/v1/trips/{trip_b}/checklist", headers=dev_headers
        )
    ).json()
    b_by_title = {row["title"]: row for row in b_list["items"]}
    assert b_by_title["Buy Skyliners ticket"]["is_done"] is False
    assert b_by_title["Mirrorless body"]["group"] == "PACKING"
    assert b_list["done_count"] == 0

    # Delete a checklist item and saved list cleanly.
    del_item = await api_client.delete(
        f"/api/v1/checklist-items/{item['id']}", headers=dev_headers
    )
    assert del_item.status_code == 204
    del_saved = await api_client.delete(
        f"/api/v1/checklist-lists/{saved_id}", headers=dev_headers
    )
    assert del_saved.status_code == 204


@pytest.mark.asyncio
async def test_checklist_cross_user_isolation() -> None:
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
        allowed_emails="alice@example.test,bob@example.test",
        rate_limit_enabled=False,
    )
    app = create_app(prod_settings)
    app.dependency_overrides[get_db] = _override_db
    app.dependency_overrides[get_settings] = lambda: prod_settings

    def _verify(raw: str) -> dict[str, str]:
        if raw == "alice-tok":
            return {"uid": "uid-alice", "email": "alice@example.test"}
        if raw == "bob-tok":
            return {"uid": "uid-bob", "email": "bob@example.test"}
        raise ValueError("Invalid token")

    alice_hdrs = {"Authorization": "Bearer alice-tok"}
    bob_hdrs = {"Authorization": "Bearer bob-tok"}

    with (
        patch("app.core.auth._ensure_firebase_initialized"),
        patch("app.core.auth.firebase_auth.verify_id_token", side_effect=_verify),
    ):
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as client:
            alice_trip = await _create_trip(client, alice_hdrs, "Alice Trip")
            alice_item = (
                await client.post(
                    f"/api/v1/trips/{alice_trip}/checklist",
                    headers=alice_hdrs,
                    json={"title": "Secret item", "group": "TODO"},
                )
            ).json()
            alice_list = (
                await client.post(
                    "/api/v1/checklist-lists",
                    headers=alice_hdrs,
                    json={
                        "name": "Alice Kit",
                        "items": [{"title": "Adapter", "group": "PACKING"}],
                    },
                )
            ).json()

            # Bob cannot read/modify Alice's checklist items or saved lists.
            assert (
                await client.get(
                    f"/api/v1/trips/{alice_trip}/checklist", headers=bob_hdrs
                )
            ).status_code == 404
            assert (
                await client.patch(
                    f"/api/v1/checklist-items/{alice_item['id']}",
                    headers=bob_hdrs,
                    json={"is_done": True},
                )
            ).status_code == 404
            assert (
                await client.delete(
                    f"/api/v1/checklist-lists/{alice_list['id']}",
                    headers=bob_hdrs,
                )
            ).status_code == 404
            assert (
                await client.patch(
                    f"/api/v1/checklist-lists/{alice_list['id']}",
                    headers=bob_hdrs,
                    json={"name": "Hijacked"},
                )
            ).status_code == 404

            bob_trip = await _create_trip(client, bob_hdrs, "Bob Trip")
            assert (
                await client.post(
                    f"/api/v1/trips/{bob_trip}/checklist/import",
                    headers=bob_hdrs,
                    json={"source_trip_id": alice_trip},
                )
            ).status_code == 404
            assert (
                await client.post(
                    f"/api/v1/trips/{bob_trip}/checklist/import",
                    headers=bob_hdrs,
                    json={"saved_list_ids": [alice_list["id"]]},
                )
            ).status_code == 404

    reset_rate_limiters()
    await engine.dispose()
