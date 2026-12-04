"""Integration tests for pre-trip checklists, saved lists, and imports."""

import logging
from collections.abc import AsyncGenerator
from datetime import UTC, datetime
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
from app.models import ChecklistList
from app.services import checklist_service
from app.services.checklist_service import saved_list_to_response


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


@pytest.mark.asyncio
async def test_checklist_contract_validation_and_dedup_conflicts(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    trip_id = await _create_trip(api_client, dev_headers, "Contract Trip")
    base = f"/api/v1/trips/{trip_id}/checklist"

    passport = await api_client.post(
        base, headers=dev_headers, json={"title": "Passport", "group": "PACKING"}
    )
    assert passport.status_code == 201

    dup = await api_client.post(
        base, headers=dev_headers, json={"title": "  PASSPORT ", "group": "PACKING"}
    )
    assert dup.status_code == 409

    blank_due = await api_client.post(
        base,
        headers=dev_headers,
        json={"title": "Visa", "group": "TODO", "due_date": ""},
    )
    assert blank_due.status_code == 201
    assert blank_due.json()["due_date"] is None
    visa_id = blank_due.json()["id"]
    visa_url = f"/api/v1/checklist-items/{visa_id}"

    regroup_into_dup = await api_client.patch(
        visa_url, headers=dev_headers, json={"title": "passport", "group": "PACKING"}
    )
    assert regroup_into_dup.status_code == 409

    case_only = await api_client.patch(
        visa_url, headers=dev_headers, json={"title": "VISA"}
    )
    assert case_only.status_code == 200
    assert case_only.json()["title"] == "VISA"
    assert case_only.json()["updated_at"]

    for field in ("title", "group", "is_done", "sort_order"):
        null_patch = await api_client.patch(
            visa_url, headers=dev_headers, json={field: None}
        )
        assert null_patch.status_code == 422, field
    clear_due = await api_client.patch(
        visa_url, headers=dev_headers, json={"due_date": None}
    )
    assert clear_due.status_code == 200

    same_trip = await api_client.post(
        f"{base}/import", headers=dev_headers, json={"source_trip_id": trip_id}
    )
    assert same_trip.status_code == 400

    unknown = await api_client.post(
        f"{base}/import", headers=dev_headers, json={"preset_ids": ["nope"]}
    )
    assert unknown.status_code == 404
    assert "essentials" in unknown.json()["detail"]

    for empty_payload in ({}, {"source_trip_id": "  "}, {"preset_ids": [" "]}):
        empty = await api_client.post(
            f"{base}/import", headers=dev_headers, json=empty_payload
        )
        assert empty.status_code == 422, empty_payload

    repeated = await api_client.post(
        f"{base}/import",
        headers=dev_headers,
        json={"preset_ids": ["essentials", "essentials"], "lang": "en"},
    )
    assert repeated.status_code == 201
    assert repeated.json()["added_count"] == 6
    assert repeated.json()["skipped_duplicates"] == 0

    saved = await api_client.post(
        "/api/v1/checklist-lists",
        headers=dev_headers,
        json={
            "name": "Dupes",
            "items": [
                {"title": "Adapter", "group": "PACKING"},
                {"title": " adapter", "group": "PACKING"},
                {"title": "Adapter", "group": "TODO"},
            ],
        },
    )
    assert saved.status_code == 201
    assert [(e["title"], e["group"]) for e in saved.json()["items"]] == [
        ("Adapter", "PACKING"),
        ("Adapter", "TODO"),
    ]
    for field in ("name", "items"):
        null_list_patch = await api_client.patch(
            f"/api/v1/checklist-lists/{saved.json()['id']}",
            headers=dev_headers,
            json={field: None},
        )
        assert null_list_patch.status_code == 422, field

    missing_list = await api_client.post(
        f"{base}/import",
        headers=dev_headers,
        json={"saved_list_ids": [saved.json()["id"], "missing-id"]},
    )
    assert missing_list.status_code == 404

    deleted_trip = await api_client.delete(
        f"/api/v1/trips/{trip_id}", headers=dev_headers
    )
    assert deleted_trip.status_code == 204
    orphan = await api_client.patch(
        visa_url, headers=dev_headers, json={"is_done": True}
    )
    assert orphan.status_code == 404


@pytest.mark.asyncio
async def test_checklist_caps_reject_oversized_writes(
    api_client: AsyncClient,
    dev_headers: dict[str, str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(checklist_service, "MAX_CHECKLIST_ITEMS_PER_TRIP", 3)
    monkeypatch.setattr(checklist_service, "MAX_SAVED_CHECKLIST_LISTS_PER_USER", 1)
    monkeypatch.setattr(checklist_service, "MAX_CHECKLIST_IMPORT_CANDIDATES", 5)

    trip_id = await _create_trip(api_client, dev_headers, "Capped Trip")
    base = f"/api/v1/trips/{trip_id}/checklist"

    filled = await api_client.post(
        f"{base}/batch",
        headers=dev_headers,
        json={"items": [{"title": t, "group": "TODO"} for t in ("A", "B", "C")]},
    )
    assert filled.status_code == 201
    assert [i["sort_order"] for i in filled.json()["added_items"]] == [0, 1, 2]

    over_single = await api_client.post(
        base, headers=dev_headers, json={"title": "D", "group": "TODO"}
    )
    assert over_single.status_code == 422
    assert "limit" in over_single.json()["detail"]

    over_batch = await api_client.post(
        f"{base}/batch",
        headers=dev_headers,
        json={"items": [{"title": "a", "group": "TODO"}, {"title": "E"}]},
    )
    assert over_batch.status_code == 422

    only_dupes = await api_client.post(
        f"{base}/batch",
        headers=dev_headers,
        json={"items": [{"title": "a", "group": "TODO"}]},
    )
    assert only_dupes.status_code == 201
    assert only_dupes.json()["added_count"] == 0
    assert only_dupes.json()["skipped_duplicates"] == 1

    other_trip = await _create_trip(api_client, dev_headers, "Import Cap Trip")
    too_large = await api_client.post(
        f"/api/v1/trips/{other_trip}/checklist/import",
        headers=dev_headers,
        json={"preset_ids": ["international"]},
    )
    assert too_large.status_code == 422
    assert "Import too large" in too_large.json()["detail"]

    first_list = await api_client.post(
        "/api/v1/checklist-lists",
        headers=dev_headers,
        json={"name": "One", "items": [{"title": "X"}]},
    )
    assert first_list.status_code == 201
    second_list = await api_client.post(
        "/api/v1/checklist-lists",
        headers=dev_headers,
        json={"name": "Two", "items": [{"title": "Y"}]},
    )
    assert second_list.status_code == 422


def test_saved_list_response_skips_malformed_legacy_entries(
    caplog: pytest.LogCaptureFixture,
) -> None:
    now = datetime.now(UTC)
    legacy = ChecklistList(
        id="legacy-list",
        user_id="someone",
        name="Legacy",
        items=[
            {"title": "Adapter", "group": "PACKING"},
            {"title": "   ", "group": "PACKING"},
            {"title": "Bogus group", "group": "LUGGAGE"},
            "not-an-object",
        ],
        created_at=now,
        updated_at=now,
    )
    with caplog.at_level(logging.WARNING):
        response = saved_list_to_response(legacy)
    assert [entry.title for entry in response.items] == ["Adapter"]
    assert "Skipped 3 malformed entries" in caplog.text
