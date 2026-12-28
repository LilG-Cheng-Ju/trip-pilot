"""Integration tests for pre-trip checklists, saved lists, and imports."""

import json
import logging
from collections.abc import AsyncGenerator
from datetime import UTC, datetime
from typing import Any
from unittest.mock import patch

import pytest
from fastapi_core.security.ratelimit import reset_rate_limiters
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.config import Settings, get_settings
from app.core.database import Base, configure_sqlite_foreign_keys, get_db
from app.main import create_app
from app.models import ChecklistList, User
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


@pytest.mark.asyncio
async def test_checklist_self_import_checks_ownership_before_same_trip_400() -> None:
    """CL-BUG-01 / T-28: Unowned/missing trip_id returns 404 even on self-import."""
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
            alice_trip = await _create_trip(client, alice_hdrs, "Alice Private Trip")

            # Missing trip_id with source_trip_id == trip_id must return 404, not 400.
            missing_id = "00000000-0000-0000-0000-000000000000"
            missing_resp = await client.post(
                f"/api/v1/trips/{missing_id}/checklist/import",
                headers=bob_hdrs,
                json={"source_trip_id": missing_id},
            )
            assert missing_resp.status_code == 404
            assert missing_resp.json()["detail"] == "Trip not found"

            # Unowned trip_id called by Bob with source_trip_id == trip_id -> 404.
            foreign_resp = await client.post(
                f"/api/v1/trips/{alice_trip}/checklist/import",
                headers=bob_hdrs,
                json={"source_trip_id": alice_trip},
            )
            assert foreign_resp.status_code == 404
            assert foreign_resp.json()["detail"] == "Trip not found"

            # MCP import_checklist_into_trip also surfaces "Trip not found".
            mcp_foreign = await client.post(
                "/mcp",
                headers=bob_hdrs,
                json={
                    "jsonrpc": "2.0",
                    "id": 1,
                    "method": "tools/call",
                    "params": {
                        "name": "import_checklist_into_trip",
                        "arguments": {
                            "trip_id": alice_trip,
                            "source_trip_id": alice_trip,
                        },
                    },
                },
            )
            assert mcp_foreign.status_code == 200
            assert mcp_foreign.json()["result"]["isError"] is True
            assert (
                "Trip not found"
                in mcp_foreign.json()["result"]["content"][0]["text"]
            )

            # Owned trip_id with source_trip_id == trip_id still returns 400.
            owned_same = await client.post(
                f"/api/v1/trips/{alice_trip}/checklist/import",
                headers=alice_hdrs,
                json={"source_trip_id": alice_trip},
            )
            assert owned_same.status_code == 400
            assert "same trip" in owned_same.json()["detail"]

    reset_rate_limiters()
    await engine.dispose()


@pytest.mark.asyncio
async def test_checklist_auth_rbac_suspended_and_pat_scope_enforcement() -> None:
    """T-30: Enforce 401/403/-32003 auth, RBAC, suspension, and PAT scopes."""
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
        allowed_emails="member@example.test,suspended@example.test",
        rate_limit_enabled=False,
    )
    app = create_app(prod_settings)
    app.dependency_overrides[get_db] = _override_db
    app.dependency_overrides[get_settings] = lambda: prod_settings

    def _verify(raw: str) -> dict[str, str]:
        if raw == "member-tok":
            return {"uid": "uid-member", "email": "member@example.test"}
        if raw == "uninvited-tok":
            return {"uid": "uid-uninvited", "email": "guest@example.test"}
        if raw == "suspended-tok":
            return {"uid": "uid-suspended", "email": "suspended@example.test"}
        raise ValueError("Invalid token")

    member_hdrs = {"Authorization": "Bearer member-tok"}
    uninvited_hdrs = {"Authorization": "Bearer uninvited-tok"}
    suspended_hdrs = {"Authorization": "Bearer suspended-tok"}

    with (
        patch("app.core.auth._ensure_firebase_initialized"),
        patch("app.core.auth.firebase_auth.verify_id_token", side_effect=_verify),
    ):
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as client:
            trip_id = await _create_trip(client, member_hdrs, "Scope Test Trip")
            item_resp = await client.post(
                f"/api/v1/trips/{trip_id}/checklist",
                headers=member_hdrs,
                json={"title": "Book hotel", "group": "TODO"},
            )
            assert item_resp.status_code == 201
            item_id = item_resp.json()["id"]

            list_resp = await client.post(
                "/api/v1/checklist-lists",
                headers=member_hdrs,
                json={
                    "name": "Starter List",
                    "items": [{"title": "Passport", "group": "PACKING"}],
                },
            )
            assert list_resp.status_code == 201
            list_id = list_resp.json()["id"]

            # Mint a trips:read-only PAT for the active member.
            pat_resp = await client.post(
                "/api/v1/tokens",
                headers=member_hdrs,
                json={"name": "Read-Only Agent", "scopes": ["trips:read"]},
            )
            assert pat_resp.status_code == 201
            read_only_pat_hdrs = {
                "Authorization": f"Bearer {pat_resp.json()['plaintext_token']}"
            }

            # Bootstrap suspended member (plus PAT), then mark is_active=False.
            me_resp = await client.get("/api/v1/me", headers=suspended_hdrs)
            assert me_resp.status_code == 200
            susp_pat_resp = await client.post(
                "/api/v1/tokens",
                headers=suspended_hdrs,
                json={
                    "name": "Suspended PAT",
                    "scopes": ["trips:read", "trips:write"],
                },
            )
            assert susp_pat_resp.status_code == 201
            suspended_pat_hdrs = {
                "Authorization": f"Bearer {susp_pat_resp.json()['plaintext_token']}"
            }
            async with session_factory() as session:
                susp_user = await session.scalar(
                    select(User).where(User.firebase_uid == "uid-suspended")
                )
                assert susp_user is not None
                susp_user.is_active = False
                await session.commit()

            write_rest_calls: list[tuple[str, str, dict[str, Any] | None]] = [
                (
                    "POST",
                    f"/api/v1/trips/{trip_id}/checklist",
                    {"title": "New item", "group": "TODO"},
                ),
                (
                    "POST",
                    f"/api/v1/trips/{trip_id}/checklist/batch",
                    {"items": [{"title": "Batch item", "group": "PACKING"}]},
                ),
                (
                    "POST",
                    f"/api/v1/trips/{trip_id}/checklist/import",
                    {"preset_ids": ["essentials"]},
                ),
                (
                    "PATCH",
                    f"/api/v1/checklist-items/{item_id}",
                    {"is_done": True},
                ),
                ("DELETE", f"/api/v1/checklist-items/{item_id}", None),
                (
                    "POST",
                    "/api/v1/checklist-lists",
                    {
                        "name": "Blocked List",
                        "items": [{"title": "Charger", "group": "PACKING"}],
                    },
                ),
                (
                    "PATCH",
                    f"/api/v1/checklist-lists/{list_id}",
                    {"name": "Blocked Rename"},
                ),
                ("DELETE", f"/api/v1/checklist-lists/{list_id}", None),
            ]
            read_rest_paths = [
                f"/api/v1/trips/{trip_id}/checklist",
                "/api/v1/checklist-presets",
                "/api/v1/checklist-lists",
            ]

            # 1) Unauthenticated -> 401 across all 11 checklist REST endpoints & /mcp.
            for path in read_rest_paths:
                assert (await client.get(path)).status_code == 401, path
            for method, path, body in write_rest_calls:
                resp = await client.request(method, path, json=body)
                assert resp.status_code == 401, (method, path)
            assert (
                await client.post(
                    "/mcp",
                    json={
                        "jsonrpc": "2.0",
                        "id": 1,
                        "method": "tools/call",
                        "params": {
                            "name": "list_trip_checklist",
                            "arguments": {"trip_id": trip_id},
                        },
                    },
                )
            ).status_code == 401

            # 2) Uninvited USER & 3) Suspended user (Firebase + PAT) -> 403.
            for blocked_hdrs in (uninvited_hdrs, suspended_hdrs, suspended_pat_hdrs):
                for path in read_rest_paths:
                    resp = await client.get(path, headers=blocked_hdrs)
                    assert resp.status_code == 403, (path, blocked_hdrs)
                for method, path, body in write_rest_calls:
                    resp = await client.request(
                        method, path, headers=blocked_hdrs, json=body
                    )
                    assert resp.status_code == 403, (method, path, blocked_hdrs)
                mcp_blocked = await client.post(
                    "/mcp",
                    headers=blocked_hdrs,
                    json={
                        "jsonrpc": "2.0",
                        "id": 2,
                        "method": "tools/call",
                        "params": {
                            "name": "list_trip_checklist",
                            "arguments": {"trip_id": trip_id},
                        },
                    },
                )
                assert mcp_blocked.status_code == 403

            # 4) trips:read-only PAT succeeds on read endpoints & read MCP tools...
            for path in read_rest_paths:
                resp = await client.get(path, headers=read_only_pat_hdrs)
                assert resp.status_code == 200, path
            for read_tool, read_args in (
                ("list_trip_checklist", {"trip_id": trip_id}),
                ("list_saved_checklists", {"lang": "en"}),
            ):
                mcp_ok = await client.post(
                    "/mcp",
                    headers=read_only_pat_hdrs,
                    json={
                        "jsonrpc": "2.0",
                        "id": 3,
                        "method": "tools/call",
                        "params": {"name": read_tool, "arguments": read_args},
                    },
                )
                assert mcp_ok.status_code == 200, read_tool
                assert mcp_ok.json()["result"]["isError"] is False, read_tool

            # ...and fails with 403 on all 8 checklist write REST endpoints...
            for method, path, body in write_rest_calls:
                resp = await client.request(
                    method, path, headers=read_only_pat_hdrs, json=body
                )
                assert resp.status_code == 403, (method, path)

            # ...and fails with JSON-RPC -32003 on all 7 checklist write MCP tools.
            write_mcp_tools: list[tuple[str, dict[str, Any]]] = [
                (
                    "add_checklist_items",
                    {
                        "trip_id": trip_id,
                        "items": [{"title": "Blocked", "group": "TODO"}],
                    },
                ),
                (
                    "update_checklist_item",
                    {"item_id": item_id, "is_done": True},
                ),
                ("delete_checklist_item", {"item_id": item_id}),
                (
                    "create_saved_checklist",
                    {
                        "name": "Blocked",
                        "items": [{"title": "Charger", "group": "PACKING"}],
                    },
                ),
                (
                    "update_saved_checklist",
                    {"list_id": list_id, "name": "Blocked Rename"},
                ),
                ("delete_saved_checklist", {"list_id": list_id}),
                (
                    "import_checklist_into_trip",
                    {"trip_id": trip_id, "preset_ids": ["essentials"]},
                ),
            ]
            assert len(write_mcp_tools) == 7
            for idx, (tool_name, tool_args) in enumerate(write_mcp_tools, start=10):
                mcp_denied = await client.post(
                    "/mcp",
                    headers=read_only_pat_hdrs,
                    json={
                        "jsonrpc": "2.0",
                        "id": idx,
                        "method": "tools/call",
                        "params": {"name": tool_name, "arguments": tool_args},
                    },
                )
                assert mcp_denied.status_code == 200, tool_name
                err_body = mcp_denied.json()
                assert "error" in err_body, (tool_name, err_body)
                assert err_body["error"]["code"] == -32003, tool_name
                assert "trips:write" in err_body["error"]["message"], tool_name

    reset_rate_limiters()
    await engine.dispose()


@pytest.mark.asyncio
async def test_public_share_clone_and_gpt_openapi_exclude_checklists(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    """T-31: Public shares, cloned trips, and /gpt-openapi.json omit checklists."""
    trip_id = await _create_trip(api_client, dev_headers, "Shared Kyoto Trip")
    secret_todo = "Private Passport Renewal Reminder"
    secret_pack = "Private Prescription Medication"

    batch_resp = await api_client.post(
        f"/api/v1/trips/{trip_id}/checklist/batch",
        headers=dev_headers,
        json={
            "items": [
                {"title": secret_todo, "group": "TODO", "notes": "Do not share"},
                {"title": secret_pack, "group": "PACKING"},
            ]
        },
    )
    assert batch_resp.status_code == 201
    assert batch_resp.json()["added_count"] == 2

    share_resp = await api_client.post(
        f"/api/v1/trips/{trip_id}/shares",
        headers=dev_headers,
        json={
            "label": "Public Link",
            "visibility_policy": {
                "include_booking_refs": True,
                "include_notes": True,
                "include_expenses": True,
                "include_backup_options": True,
            },
        },
    )
    assert share_resp.status_code == 201
    share_token = share_resp.json()["token"]

    # 1) Public read-only share omits checklist fields and private item titles.
    public_resp = await api_client.get(f"/api/v1/public/trips/{share_token}")
    assert public_resp.status_code == 200
    public_json = public_resp.json()
    assert "checklist" not in public_json
    assert "checklist_items" not in public_json
    serialized_public = json.dumps(public_json)
    assert secret_todo not in serialized_public
    assert secret_pack not in serialized_public

    # 2) Cloning a public share creates a trip with 0 checklist items.
    clone_resp = await api_client.post(
        f"/api/v1/shares/{share_token}/clone",
        headers=dev_headers,
    )
    assert clone_resp.status_code == 201
    cloned_trip_id = clone_resp.json()["id"]
    assert cloned_trip_id != trip_id
    assert "checklist" not in clone_resp.json()
    assert "checklist_items" not in clone_resp.json()

    cloned_checklist = await api_client.get(
        f"/api/v1/trips/{cloned_trip_id}/checklist",
        headers=dev_headers,
    )
    assert cloned_checklist.status_code == 200
    assert cloned_checklist.json()["total_count"] == 0
    assert cloned_checklist.json()["items"] == []

    # 3) /gpt-openapi.json excludes all checklist paths and prunes checklist schemas.
    gpt_resp = await api_client.get("/gpt-openapi.json")
    assert gpt_resp.status_code == 200
    gpt_schema = gpt_resp.json()
    for path in gpt_schema["paths"]:
        assert "checklist" not in path, path
    for schema_name in gpt_schema.get("components", {}).get("schemas", {}):
        assert "Checklist" not in schema_name, schema_name
