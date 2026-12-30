"""Tests for the Remote Streamable HTTP MCP endpoint (/mcp) and public /llms.txt."""

import json
from collections.abc import AsyncGenerator
from pathlib import Path
from typing import Any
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
from app.services.places import PlaceCandidate
from app.services.trip_service import TripService


@pytest.mark.asyncio
async def test_llms_txt_is_public_and_documents_mcp(api_client: AsyncClient) -> None:
    resp = await api_client.get("/llms.txt")
    assert resp.status_code == 200
    assert "Tripilot" in resp.text
    assert "/mcp" in resp.text
    assert "/gpt-openapi.json" in resp.text
    assert "details.attachments" in resp.text
    assert "delete_trip_day" in resp.text
    assert "list_trip_checklist" in resp.text
    assert "DELETE /api/v1/days/{day_id}" in resp.text
    assert "start_date" in resp.text


@pytest.mark.asyncio
async def test_gpt_openapi_schema_is_public_curated_and_within_chatgpt_limits(
    api_client: AsyncClient,
) -> None:
    resp = await api_client.get(
        "/gpt-openapi.json",
        headers={"X-Forwarded-Proto": "https"},
    )
    assert resp.status_code == 200
    schema = resp.json()
    assert schema["servers"][0]["url"].startswith("https://")
    assert set(schema["components"]["securitySchemes"].keys()) == {"HTTPBearer"}

    operations: list[dict[str, Any]] = []
    for path, path_item in schema["paths"].items():
        assert not path.startswith("/api/v1/admin")
        assert not path.startswith("/api/v1/invites")
        assert not path.startswith("/api/v1/me")
        assert not path.startswith("/api/v1/tokens")
        assert not path.startswith("/api/v1/public")
        assert "/shares" not in path
        for method in ("get", "post", "patch", "put", "delete"):
            if method in path_item:
                op = path_item[method]
                operations.append(op)
                assert len(op["operationId"]) <= 64
                assert op["security"] == [{"HTTPBearer": []}]

    assert 1 <= len(operations) <= 30
    assert len({op["operationId"] for op in operations}) == len(operations)
    assert "/api/v1/trips" in schema["paths"]
    assert "/api/v1/places/search" in schema["paths"]

    # PROD disables full /api/v1/openapi.json, while /gpt-openapi.json stays available.
    prod_app = create_app(Settings(app_env="PROD", rate_limit_enabled=False))
    async with AsyncClient(
        transport=ASGITransport(app=prod_app), base_url="http://testserver"
    ) as prod_client:
        assert (await prod_client.get("/api/v1/openapi.json")).status_code == 404
        prod_gpt = await prod_client.get("/gpt-openapi.json")
        assert prod_gpt.status_code == 200
        assert "/api/v1/trips" in prod_gpt.json()["paths"]


@pytest.mark.asyncio
async def test_remote_mcp_lifecycle_and_tool_calls(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    unauth = await api_client.post(
        "/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "initialize"}
    )
    assert unauth.status_code == 401

    init = await api_client.post(
        "/mcp",
        headers=dev_headers,
        json={
            "jsonrpc": "2.0",
            "id": 1,
            "method": "initialize",
            "params": {
                "protocolVersion": "2025-03-26",
                "capabilities": {},
                "clientInfo": {"name": "pytest-client", "version": "1.0.0"},
            },
        },
    )
    assert init.status_code == 200
    assert init.headers["Cache-Control"] == "no-store"
    assert init.json()["result"]["serverInfo"]["name"] == "tripilot"

    tools = await api_client.post(
        "/mcp",
        headers=dev_headers,
        json={"jsonrpc": "2.0", "id": 2, "method": "tools/list"},
    )
    assert tools.status_code == 200
    tool_names = {t["name"] for t in tools.json()["result"]["tools"]}
    expected = {
        "list_trips",
        "get_trip",
        "create_trip",
        "update_trip",
        "delete_trip",
        "append_day",
        "update_day_title",
        "delete_trip_day",
        "create_day_option",
        "clone_day_option",
        "rename_day_option",
        "delete_day_option",
        "set_active_option",
        "recalculate_option_route",
        "add_itinerary_item",
        "add_item_by_date",
        "update_itinerary_item",
        "delete_itinerary_item",
        "select_choice_item",
        "reorder_itinerary_items",
        "move_itinerary_item",
        "list_trip_shares",
        "create_trip_share",
        "revoke_trip_share",
        "search_places",
        "resolve_google_maps_url",
        "search_airports",
        "resolve_link_title",
        "list_expenses",
        "add_expense",
        "update_expense",
        "delete_expense",
        "add_trip_member",
        "update_trip_member",
        "delete_trip_member",
        "add_trip_settlement",
        "delete_trip_settlement",
        "get_fx_rate",
        "get_travel_stats",
        "list_trip_checklist",
        "add_checklist_items",
        "update_checklist_item",
        "delete_checklist_item",
        "list_saved_checklists",
        "create_saved_checklist",
        "update_saved_checklist",
        "delete_saved_checklist",
        "import_checklist_into_trip",
    }
    assert len(expected) == 48
    assert expected <= tool_names

    fx = await api_client.post(
        "/mcp",
        headers=dev_headers,
        json={
            "jsonrpc": "2.0",
            "id": 3,
            "method": "tools/call",
            "params": {
                "name": "get_fx_rate",
                "arguments": {"from_currency": "TWD", "to_currency": "TWD"},
            },
        },
    )
    assert fx.status_code == 200
    payload = json.loads(fx.json()["result"]["content"][0]["text"])
    assert payload["rate"] == 1.0

    # End-to-end MCP trip CRUD: create_trip -> get_trip -> update_day_title -> add_item.
    created = await api_client.post(
        "/mcp",
        headers=dev_headers,
        json={
            "jsonrpc": "2.0",
            "id": 4,
            "method": "tools/call",
            "params": {
                "name": "create_trip",
                "arguments": {
                    "title": "Prague MCP Test",
                    "start_date": "2026-05-01",
                    "end_date": "2026-05-02",
                    "country_codes": ["CZ", "AT"],
                    "default_currency": "EUR",
                },
            },
        },
    )
    trip_id = json.loads(created.json()["result"]["content"][0]["text"])["id"]

    detail_res = await api_client.post(
        "/mcp",
        headers=dev_headers,
        json={
            "jsonrpc": "2.0",
            "id": 5,
            "method": "tools/call",
            "params": {"name": "get_trip", "arguments": {"trip_id": trip_id}},
        },
    )
    detail = json.loads(detail_res.json()["result"]["content"][0]["text"])
    assert detail["id"] == trip_id
    day1_id = detail["days"][0]["id"]
    opt1_id = detail["days"][0]["active_option_id"]

    upd_day = await api_client.post(
        "/mcp",
        headers=dev_headers,
        json={
            "jsonrpc": "2.0",
            "id": 6,
            "method": "tools/call",
            "params": {
                "name": "update_day_title",
                "arguments": {"day_id": day1_id, "title": "Prague Old Town"},
            },
        },
    )
    upd_body = json.loads(upd_day.json()["result"]["content"][0]["text"])
    assert upd_body["title"] == "Prague Old Town"

    add_flt = await api_client.post(
        "/mcp",
        headers=dev_headers,
        json={
            "jsonrpc": "2.0",
            "id": 7,
            "method": "tools/call",
            "params": {
                "name": "add_itinerary_item",
                "arguments": {
                    "option_id": opt1_id,
                    "type": "FLIGHT",
                    "title": "CI67 TPE -> PRG",
                    "details": {"origin_iata": "TPE", "dest_iata": "PRG"},
                },
            },
        },
    )
    assert add_flt.json()["result"]["isError"] is False

    add_by_date = await api_client.post(
        "/mcp",
        headers=dev_headers,
        json={
            "jsonrpc": "2.0",
            "id": 71,
            "method": "tools/call",
            "params": {
                "name": "add_item_by_date",
                "arguments": {
                    "trip_id": trip_id,
                    "target_date": "2026-05-01",
                    "type": "SPOT",
                    "title": "Charles Bridge",
                },
            },
        },
    )
    assert add_by_date.json()["result"]["isError"] is False
    date_item = json.loads(add_by_date.json()["result"]["content"][0]["text"])
    assert date_item["title"] == "Charles Bridge"

    airport_res = await api_client.post(
        "/mcp",
        headers=dev_headers,
        json={
            "jsonrpc": "2.0",
            "id": 72,
            "method": "tools/call",
            "params": {"name": "search_airports", "arguments": {"query": "PRG"}},
        },
    )
    assert airport_res.json()["result"]["isError"] is False
    airports = json.loads(airport_res.json()["result"]["content"][0]["text"])
    assert any(a["iata"] == "PRG" for a in airports)

    list_planning = await api_client.post(
        "/mcp",
        headers=dev_headers,
        json={
            "jsonrpc": "2.0",
            "id": 73,
            "method": "tools/call",
            "params": {"name": "list_trips", "arguments": {"status": "PLANNING"}},
        },
    )
    assert list_planning.json()["result"]["isError"] is False
    planning_trips = json.loads(list_planning.json()["result"]["content"][0]["text"])
    assert any(t["id"] == trip_id for t in planning_trips)

    stats_res = await api_client.post(
        "/mcp",
        headers=dev_headers,
        json={
            "jsonrpc": "2.0",
            "id": 8,
            "method": "tools/call",
            "params": {"name": "get_travel_stats", "arguments": {"year": 2026}},
        },
    )
    stats = json.loads(stats_res.json()["result"]["content"][0]["text"])
    assert stats["total_flight_distance_km"] > 8000.0

    day2_id = detail["days"][1]["id"]
    del_day_res = await api_client.post(
        "/mcp",
        headers=dev_headers,
        json={
            "jsonrpc": "2.0",
            "id": 9,
            "method": "tools/call",
            "params": {"name": "delete_trip_day", "arguments": {"day_id": day2_id}},
        },
    )
    assert del_day_res.status_code == 200
    assert del_day_res.json()["result"]["isError"] is False
    assert json.loads(del_day_res.json()["result"]["content"][0]["text"]) == {
        "deleted": True,
        "day_id": day2_id,
    }


@pytest.mark.asyncio
async def test_mcp_places_tools_serialize_dataclasses_and_enforce_pat_scopes(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    fake_candidate = PlaceCandidate(
        name="Senso-ji",
        address="Tokyo, Japan",
        latitude=35.7147,
        longitude=139.7966,
        google_maps_url="https://maps.google.com/?cid=1",
        provider="google_places",
    )

    class _FakeProvider:
        async def search(
            self, query: str, language: str = "zh-TW", limit: int = 5
        ) -> list[PlaceCandidate]:
            del query, language, limit
            return [fake_candidate]

    with patch(
        "app.api.v1.mcp.get_place_search_provider", return_value=_FakeProvider()
    ):
        places_res = await api_client.post(
            "/mcp",
            headers=dev_headers,
            json={
                "jsonrpc": "2.0",
                "id": 10,
                "method": "tools/call",
                "params": {"name": "search_places", "arguments": {"query": "Senso-ji"}},
            },
        )
    assert places_res.status_code == 200
    assert places_res.json()["result"]["isError"] is False
    parsed_places = json.loads(places_res.json()["result"]["content"][0]["text"])
    assert parsed_places[0]["name"] == "Senso-ji"

    resolve_res = await api_client.post(
        "/mcp",
        headers=dev_headers,
        json={
            "jsonrpc": "2.0",
            "id": 11,
            "method": "tools/call",
            "params": {
                "name": "resolve_google_maps_url",
                "arguments": {
                    "url": "https://www.google.com/maps/place/Tokyo+Tower/@35.65858,139.74543,17z"
                },
            },
        },
    )
    assert resolve_res.status_code == 200
    assert resolve_res.json()["result"]["isError"] is False
    resolved = json.loads(resolve_res.json()["result"]["content"][0]["text"])
    assert resolved["name"] == "Tokyo Tower"

    # Mint a read-only PAT with only trips:read and verify scope enforcement on /mcp.
    token_resp = await api_client.post(
        "/api/v1/tokens",
        headers=dev_headers,
        json={"name": "Read Only MCP", "scopes": ["trips:read"]},
    )
    assert token_resp.status_code == 201
    pat_headers = {"Authorization": f"Bearer {token_resp.json()['plaintext_token']}"}

    allowed = await api_client.post(
        "/mcp",
        headers=pat_headers,
        json={
            "jsonrpc": "2.0",
            "id": 12,
            "method": "tools/call",
            "params": {"name": "list_trips", "arguments": {}},
        },
    )
    assert allowed.status_code == 200
    assert allowed.json()["result"]["isError"] is False

    for req_id, tool_name, arguments in (
        (
            13,
            "create_trip",
            {
                "title": "Blocked",
                "start_date": "2026-06-01",
                "end_date": "2026-06-02",
                "country_codes": ["JP"],
            },
        ),
        (
            14,
            "add_expense",
            {
                "trip_id": "missing",
                "title": "Coffee",
                "category": "FOOD",
                "amount_original": 500,
                "currency_original": "JPY",
            },
        ),
        (15, "get_travel_stats", {"year": 2026}),
    ):
        denied = await api_client.post(
            "/mcp",
            headers=pat_headers,
            json={
                "jsonrpc": "2.0",
                "id": req_id,
                "method": "tools/call",
                "params": {"name": tool_name, "arguments": arguments},
            },
        )
        assert denied.status_code == 200
        assert denied.json()["error"]["code"] == -32003


@pytest.mark.asyncio
async def test_mcp_protocol_validation_and_notifications(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    malformed = await api_client.post(
        "/mcp",
        headers={**dev_headers, "Content-Type": "application/json"},
        content=b"{not-valid-json",
    )
    assert malformed.status_code == 400
    assert malformed.json()["error"]["code"] == -32700

    batch = await api_client.post(
        "/mcp",
        headers=dev_headers,
        json=[{"jsonrpc": "2.0", "id": 1, "method": "tools/list"}],
    )
    assert batch.status_code == 400
    assert batch.json()["error"]["code"] == -32602

    notif = await api_client.post(
        "/mcp",
        headers=dev_headers,
        json={"jsonrpc": "2.0", "method": "notifications/initialized"},
    )
    assert notif.status_code == 202


@pytest.mark.asyncio
async def test_mcp_auto_fx_expense_flat_patches_and_schema_parity(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    tools_res = await api_client.post(
        "/mcp",
        headers=dev_headers,
        json={"jsonrpc": "2.0", "id": 20, "method": "tools/list"},
    )
    assert tools_res.status_code == 200
    tools_by_name = {t["name"]: t for t in tools_res.json()["result"]["tools"]}
    assert len(tools_by_name) == 48
    add_props = tools_by_name["add_itinerary_item"]["inputSchema"]["properties"]
    assert "type" in add_props
    assert "item_type" not in add_props
    upd_props = tools_by_name["update_itinerary_item"]["inputSchema"]["properties"]
    assert "title" in upd_props
    assert "limit" in tools_by_name["search_airports"]["inputSchema"]["properties"]
    assert "notes" in tools_by_name["update_day_title"]["inputSchema"]["properties"]
    assert "exchange_rate" not in tools_by_name["add_expense"]["inputSchema"].get(
        "required", []
    )

    trip_res = await api_client.post(
        "/mcp",
        headers=dev_headers,
        json={
            "jsonrpc": "2.0",
            "id": 21,
            "method": "tools/call",
            "params": {
                "name": "create_trip",
                "arguments": {
                    "title": "Kyoto AutoFX Test",
                    "start_date": "2026-09-10",
                    "end_date": "2026-09-10",
                    "country_codes": ["JP"],
                },
            },
        },
    )
    trip = json.loads(trip_res.json()["result"]["content"][0]["text"])
    day_id = trip["days"][0]["id"]
    opt_id = trip["days"][0]["active_option_id"]

    day_res = await api_client.post(
        "/mcp",
        headers=dev_headers,
        json={
            "jsonrpc": "2.0",
            "id": 22,
            "method": "tools/call",
            "params": {
                "name": "update_day_title",
                "arguments": {
                    "day_id": day_id,
                    "title": "Higashiyama Walk",
                    "notes": "Bring ICOCA",
                },
            },
        },
    )
    updated_day = json.loads(day_res.json()["result"]["content"][0]["text"])
    assert updated_day["title"] == "Higashiyama Walk"
    assert updated_day["notes"] == "Bring ICOCA"

    item_res = await api_client.post(
        "/mcp",
        headers=dev_headers,
        json={
            "jsonrpc": "2.0",
            "id": 23,
            "method": "tools/call",
            "params": {
                "name": "add_itinerary_item",
                "arguments": {
                    "option_id": opt_id,
                    "type": "SPOT",
                    "title": "Kiyomizu",
                },
            },
        },
    )
    item = json.loads(item_res.json()["result"]["content"][0]["text"])

    patch_res = await api_client.post(
        "/mcp",
        headers=dev_headers,
        json={
            "jsonrpc": "2.0",
            "id": 24,
            "method": "tools/call",
            "params": {
                "name": "update_itinerary_item",
                "arguments": {
                    "item_id": item["id"],
                    "title": "Kiyomizu-dera",
                    "start_time": "8:30",
                    "notes": "Arrive early",
                },
            },
        },
    )
    patched = json.loads(patch_res.json()["result"]["content"][0]["text"])
    assert patched["title"] == "Kiyomizu-dera"
    assert patched["start_time"] == "08:30"
    assert patched["notes"] == "Arrive early"

    class _FakeFx:
        async def get_rate(self, src: str, dst: str) -> tuple[float, str, bool]:
            assert src == "JPY"
            assert dst == "TWD"
            return 0.215, "fake-fx", False

    with patch("app.services.expense_service.get_fx_provider", return_value=_FakeFx()):
        exp_res = await api_client.post(
            "/mcp",
            headers=dev_headers,
            json={
                "jsonrpc": "2.0",
                "id": 25,
                "method": "tools/call",
                "params": {
                    "name": "add_expense",
                    "arguments": {
                        "trip_id": trip["id"],
                        "title": "Matcha Parfait",
                        "category": "FOOD",
                        "amount_original": 2000,
                        "currency_original": "JPY",
                        "itinerary_item_id": item["id"],
                    },
                },
            },
        )
    exp = json.loads(exp_res.json()["result"]["content"][0]["text"])
    assert exp["trip_id"] == trip["id"]
    assert exp["currency_home"] == "TWD"
    assert float(exp["exchange_rate"]) == pytest.approx(0.215)
    assert float(exp["amount_home"]) == pytest.approx(430.0)
    assert "paid_at" in exp


@pytest.mark.asyncio
async def test_remote_mcp_full_parity_tools(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    async def _call(tool_name: str, arguments: dict[str, Any]) -> dict[str, Any]:
        resp = await api_client.post(
            "/mcp",
            headers=dev_headers,
            json={
                "jsonrpc": "2.0",
                "id": 99,
                "method": "tools/call",
                "params": {"name": tool_name, "arguments": arguments},
            },
        )
        assert resp.status_code == 200
        body = resp.json()
        assert "error" not in body, body
        assert body["result"]["isError"] is False, body
        parsed: dict[str, Any] = json.loads(body["result"]["content"][0]["text"])
        return parsed

    trip = await _call(
        "create_trip",
        {
            "title": "Seoul Draft",
            "start_date": "2026-10-01",
            "end_date": "2026-10-02",
            "country_codes": ["KR"],
            "default_currency": "KRW",
        },
    )
    trip_id = str(trip["id"])
    days = trip["days"]
    assert isinstance(days, list)
    opt_id = str(days[0]["active_option_id"])

    updated_trip = await _call(
        "update_trip",
        {
            "trip_id": trip_id,
            "title": "Seoul Autumn",
            "start_date": "2026-10-03",
            "status": "ACTIVE",
        },
    )
    assert updated_trip["title"] == "Seoul Autumn"
    assert updated_trip["start_date"] == "2026-10-03"
    assert updated_trip["end_date"] == "2026-10-04"
    assert updated_trip["status"] == "ACTIVE"

    item1 = await _call(
        "add_itinerary_item",
        {"option_id": opt_id, "type": "SPOT", "title": "Gyeongbokgung"},
    )
    item2 = await _call(
        "add_itinerary_item",
        {"option_id": opt_id, "type": "FOOD", "title": "Tosokchon"},
    )
    reordered = await _call(
        "reorder_itinerary_items",
        {"option_id": opt_id, "item_ids": [item2["id"], item1["id"]]},
    )
    reordered_items = reordered["items"]
    assert isinstance(reordered_items, list)
    assert [it["id"] for it in reordered_items] == [item2["id"], item1["id"]]

    moved_item = await _call(
        "move_itinerary_item",
        {"item_id": item1["id"], "target_date": "2026-10-04"},
    )
    day2_opt_id = str(days[1]["active_option_id"])
    assert moved_item["day_option_id"] == day2_opt_id

    recalc = await _call("recalculate_option_route", {"option_id": opt_id})
    assert recalc["id"] == opt_id

    share = await _call(
        "create_trip_share",
        {
            "trip_id": trip_id,
            "label": "Friends",
            "include_notes": True,
            "expires_at": "2027-01-01",
        },
    )
    assert share["label"] == "Friends"
    shares_list = await api_client.post(
        "/mcp",
        headers=dev_headers,
        json={
            "jsonrpc": "2.0",
            "id": 100,
            "method": "tools/call",
            "params": {"name": "list_trip_shares", "arguments": {"trip_id": trip_id}},
        },
    )
    assert len(json.loads(shares_list.json()["result"]["content"][0]["text"])) == 1
    revoked = await _call(
        "revoke_trip_share", {"trip_id": trip_id, "share_id": share["id"]}
    )
    assert revoked == {"revoked": True, "share_id": share["id"]}

    with patch(
        "app.api.v1.mcp.fetch_cloud_link_title",
        return_value="Seoul_Tickets.pdf",
    ):
        link_res = await _call(
            "resolve_link_title",
            {"url": "https://drive.google.com/file/d/abc123/view"},
        )
    assert link_res == {"title": "Seoul_Tickets.pdf"}

    class _FakeFx:
        async def get_rate(self, src: str, dst: str) -> tuple[float, str, bool]:
            assert dst == "TWD"
            return (0.024 if src == "KRW" else 32.0), "fake", False

    with patch("app.services.expense_service.get_fx_provider", return_value=_FakeFx()):
        exp = await _call(
            "add_expense",
            {
                "trip_id": trip_id,
                "title": "Samgyetang",
                "category": "FOOD",
                "amount_original": 20000,
                "currency_original": "KRW",
                "paid_at": "2026-10-03",
            },
        )
        assert exp["paid_at"].startswith("2026-10-03")
        assert float(exp["amount_home"]) == pytest.approx(480.0)

        # Updating currency_original without exchange_rate refreshes FX automatically.
        updated_exp = await _call(
            "update_expense",
            {
                "expense_id": exp["id"],
                "amount_original": 10,
                "currency_original": "USD",
            },
        )
        assert updated_exp["currency_original"] == "USD"
        assert float(updated_exp["exchange_rate"]) == pytest.approx(32.0)
        assert float(updated_exp["amount_home"]) == pytest.approx(320.0)

    deleted_exp = await _call("delete_expense", {"expense_id": exp["id"]})
    assert deleted_exp == {"deleted": True, "expense_id": exp["id"]}

    # Checklist & Saved List MCP lifecycle
    saved_list = await _call(
        "create_saved_checklist",
        {
            "name": "Winter Photo Pack",
            "items": [{"title": "Camera batteries", "group": "PACKING"}],
        },
    )
    assert saved_list["name"] == "Winter Photo Pack"

    library = await _call("list_saved_checklists", {"lang": "zh-TW"})
    assert len(library["saved_lists"]) == 1
    assert library["saved_lists"][0]["item_count"] == 1
    assert "items" not in library["saved_lists"][0]
    assert any(p["id"] == "essentials" for p in library["built_in_presets"])

    full_library = await _call(
        "list_saved_checklists", {"lang": "en", "include_items": True}
    )
    assert full_library["saved_lists"][0]["items"][0]["title"] == "Camera batteries"
    assert all(p["items"] for p in full_library["built_in_presets"])

    renamed_list = await _call(
        "update_saved_checklist",
        {
            "list_id": saved_list["id"],
            "name": "Winter Camera Pack",
            "items": [
                {"title": "Camera batteries", "group": "PACKING"},
                {"title": "camera batteries", "group": "PACKING"},
                {"title": "Lens cloth", "group": "PACKING"},
            ],
        },
    )
    assert renamed_list["name"] == "Winter Camera Pack"
    assert [e["title"] for e in renamed_list["items"]] == [
        "Camera batteries",
        "Lens cloth",
    ]

    imported_ck = await _call(
        "import_checklist_into_trip",
        {
            "trip_id": trip_id,
            "preset_ids": ["essentials"],
            "saved_list_ids": [saved_list["id"]],
            "lang": "en",
        },
    )
    assert imported_ck["added_count"] >= 7

    added_ck = await _call(
        "add_checklist_items",
        {
            "trip_id": trip_id,
            "items": [
                {
                    "title": "Buy K-ETA",
                    "group": "TODO",
                    "due_date": "2026-09-20",
                }
            ],
        },
    )
    assert added_ck["added_count"] == 1
    ck_item_id = added_ck["added_items"][0]["id"]

    toggled_ck = await _call(
        "update_checklist_item",
        {"item_id": ck_item_id, "is_done": True, "clear_due_date": True},
    )
    assert toggled_ck["is_done"] is True
    assert toggled_ck["due_date"] is None

    ck_summary = await _call("list_trip_checklist", {"trip_id": trip_id})
    assert ck_summary["done_count"] == 1

    assert (await _call("delete_checklist_item", {"item_id": ck_item_id})) == {
        "deleted": True,
        "item_id": ck_item_id,
    }

    assert (
        await _call("delete_saved_checklist", {"list_id": saved_list["id"]})
    ) == {"deleted": True, "list_id": saved_list["id"]}
    assert (await _call("list_saved_checklists", {}))["saved_lists"] == []

    no_source = await api_client.post(
        "/mcp",
        headers=dev_headers,
        json={
            "jsonrpc": "2.0",
            "id": 100,
            "method": "tools/call",
            "params": {
                "name": "import_checklist_into_trip",
                "arguments": {"trip_id": trip_id},
            },
        },
    )
    assert no_source.json()["result"]["isError"] is True
    assert "at least one" in no_source.json()["result"]["content"][0]["text"]

    # FX upstream failure surfaces cleanly as an MCP ToolError without crashing.
    with patch(
        "app.services.fx_service.request_with_resilience",
        new=AsyncMock(side_effect=httpx.ConnectError("offline")),
    ):
        fx_fail = await api_client.post(
            "/mcp",
            headers=dev_headers,
            json={
                "jsonrpc": "2.0",
                "id": 101,
                "method": "tools/call",
                "params": {
                    "name": "get_fx_rate",
                    "arguments": {"from_currency": "THB", "to_currency": "TWD"},
                },
            },
        )
    assert fx_fail.status_code == 200
    assert fx_fail.headers["Cache-Control"] == "no-store"
    assert fx_fail.json()["result"]["isError"] is True
    assert "THB->TWD" in fx_fail.json()["result"]["content"][0]["text"]

    deleted_trip = await _call("delete_trip", {"trip_id": trip_id})
    assert deleted_trip == {"deleted": True, "trip_id": trip_id}


@pytest.mark.asyncio
async def test_mcp_tools_llms_txt_and_skill_md_stay_in_full_parity(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    tools_resp = await api_client.post(
        "/mcp",
        headers=dev_headers,
        json={"jsonrpc": "2.0", "id": 201, "method": "tools/list"},
    )
    assert tools_resp.status_code == 200
    registered_tools = {
        tool["name"] for tool in tools_resp.json()["result"]["tools"]
    }
    assert len(registered_tools) == 48

    llms_resp = await api_client.get("/llms.txt")
    assert llms_resp.status_code == 200
    llms_text = llms_resp.text

    repo_root = Path(__file__).resolve().parents[3]
    skill_path = repo_root / ".agents" / "skills" / "tripilot" / "SKILL.md"
    skill_text = skill_path.read_text(encoding="utf-8")

    missing_in_llms = sorted(
        name for name in registered_tools if f"`{name}`" not in llms_text
    )
    missing_in_skill = sorted(
        name for name in registered_tools if f"`{name}`" not in skill_text
    )
    assert missing_in_llms == []
    assert missing_in_skill == []

    expected_link_providers = (
        "Google Drive",
        "Dropbox",
        "OneDrive",
        "iCloud",
        "Notion",
    )
    for provider in expected_link_providers:
        assert provider in llms_text
        assert provider in skill_text


@pytest.mark.asyncio
async def test_mcp_bug_regressions_fx_home_currency_scope_order_and_option_validation(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    async def _raw_call(
        tool_name: str,
        arguments: dict[str, Any],
        *,
        headers: dict[str, str] | None = None,
    ) -> dict[str, Any]:
        resp = await api_client.post(
            "/mcp",
            headers=headers or dev_headers,
            json={
                "jsonrpc": "2.0",
                "id": 301,
                "method": "tools/call",
                "params": {"name": tool_name, "arguments": arguments},
            },
        )
        assert resp.status_code == 200
        result: dict[str, Any] = resp.json()
        return result

    # MO-BUG-01: get_fx_rate defaults omitted/blank to_currency to user.home_currency.
    me_patch = await api_client.patch(
        "/api/v1/me",
        headers=dev_headers,
        json={"home_currency": "USD"},
    )
    assert me_patch.status_code == 200
    assert me_patch.json()["home_currency"] == "USD"

    class _FakeUsdFx:
        async def get_rate(self, src: str, dst: str) -> tuple[float, str, bool]:
            assert src == "JPY"
            assert dst == "USD"
            return 0.0067, "fake-fx", True

    with patch(
        "app.api.v1.mcp.tools_utilities.get_fx_provider",
        return_value=_FakeUsdFx(),
    ):
        omitted_fx = await _raw_call("get_fx_rate", {"from_currency": "jpy"})
        assert omitted_fx["result"]["isError"] is False
        omitted_payload = json.loads(omitted_fx["result"]["content"][0]["text"])
        assert omitted_payload["from_currency"] == "JPY"
        assert omitted_payload["to_currency"] == "USD"
        assert omitted_payload["rate"] == pytest.approx(0.0067)

        blank_fx = await _raw_call(
            "get_fx_rate", {"from_currency": "JPY", "to_currency": "   "}
        )
        assert blank_fx["result"]["isError"] is False
        blank_payload = json.loads(blank_fx["result"]["content"][0]["text"])
        assert blank_payload["to_currency"] == "USD"

    # MO-BUG-02: under-scoped PAT receives -32003 before checklist arg checks.
    pat_resp = await api_client.post(
        "/api/v1/tokens",
        headers=dev_headers,
        json={"name": "Read-Only Checklist PAT", "scopes": ["trips:read"]},
    )
    assert pat_resp.status_code == 201
    readonly_pat = {
        "Authorization": f"Bearer {pat_resp.json()['plaintext_token']}"
    }

    denied_update = await _raw_call(
        "update_saved_checklist",
        {"list_id": "missing-list"},
        headers=readonly_pat,
    )
    assert denied_update["error"]["code"] == -32003
    assert "trips:write" in denied_update["error"]["message"]

    denied_import = await _raw_call(
        "import_checklist_into_trip",
        {"trip_id": "missing-trip"},
        headers=readonly_pat,
    )
    assert denied_import["error"]["code"] == -32003
    assert "trips:write" in denied_import["error"]["message"]

    missing_update_args = await _raw_call(
        "update_saved_checklist", {"list_id": "missing-list"}
    )
    assert missing_update_args["result"]["isError"] is True
    assert (
        "Provide `name` and/or `items`"
        in missing_update_args["result"]["content"][0]["text"]
    )

    # MO-BUG-03: create_day_option clone day_id check + summary_notes,
    # rename_day_option summary_notes, and validation error mapping.
    trip_body = await _raw_call(
        "create_trip",
        {
            "title": "Option Validation Trip",
            "start_date": "2026-11-01",
            "end_date": "2026-11-02",
            "country_codes": ["JP"],
            "default_currency": "USD",
        },
    )
    trip = json.loads(trip_body["result"]["content"][0]["text"])
    day1_id = trip["days"][0]["id"]
    day1_opt_id = trip["days"][0]["active_option_id"]
    day2_opt_id = trip["days"][1]["active_option_id"]

    await _raw_call(
        "add_itinerary_item",
        {"option_id": day1_opt_id, "type": "SPOT", "title": "Ueno Park"},
    )

    cross_day_clone = await _raw_call(
        "create_day_option",
        {
            "day_id": day1_id,
            "label": "Cross-Day Invalid Clone",
            "clone_from_option_id": day2_opt_id,
        },
    )
    assert cross_day_clone["result"]["isError"] is True
    assert (
        "does not belong to this day"
        in cross_day_clone["result"]["content"][0]["text"]
    )

    cloned_with_notes_res = await _raw_call(
        "create_day_option",
        {
            "day_id": day1_id,
            "label": "Plan B · Rainy",
            "clone_from_option_id": day1_opt_id,
            "summary_notes": "Indoor museum alternative",
        },
    )
    assert cloned_with_notes_res["result"]["isError"] is False
    cloned_opt = json.loads(
        cloned_with_notes_res["result"]["content"][0]["text"]
    )
    assert cloned_opt["trip_day_id"] == day1_id
    assert cloned_opt["label"] == "Plan B · Rainy"
    assert cloned_opt["summary_notes"] == "Indoor museum alternative"
    assert len(cloned_opt["items"]) == 1

    renamed_with_notes_res = await _raw_call(
        "rename_day_option",
        {
            "option_id": cloned_opt["id"],
            "label": "Plan B · Heavy Rain",
            "summary_notes": "Subway + museum pass",
        },
    )
    assert renamed_with_notes_res["result"]["isError"] is False
    renamed_opt = json.loads(
        renamed_with_notes_res["result"]["content"][0]["text"]
    )
    assert renamed_opt["label"] == "Plan B · Heavy Rain"
    assert renamed_opt["summary_notes"] == "Subway + museum pass"

    # Omitting summary_notes on rename_day_option preserves existing notes.
    renamed_label_only_res = await _raw_call(
        "rename_day_option",
        {"option_id": cloned_opt["id"], "label": "Plan B · Drizzle"},
    )
    renamed_label_only = json.loads(
        renamed_label_only_res["result"]["content"][0]["text"]
    )
    assert renamed_label_only["label"] == "Plan B · Drizzle"
    assert renamed_label_only["summary_notes"] == "Subway + museum pass"

    blank_label_err = await _raw_call(
        "create_day_option", {"day_id": day1_id, "label": "   "}
    )
    assert blank_label_err["result"]["isError"] is True
    assert (
        "Unexpected server error"
        not in blank_label_err["result"]["content"][0]["text"]
    )

    missing_member_err = await _raw_call(
        "add_expense",
        {
            "trip_id": trip["id"],
            "title": "Split Missing Member",
            "category": "FOOD",
            "amount_original": 40,
            "currency_original": "USD",
            "split_type": "EXACT",
            "splits": [{"amount_original": 40}],
        },
    )
    assert missing_member_err["result"]["isError"] is True
    missing_member_text = missing_member_err["result"]["content"][0]["text"]
    assert "Missing required field: member_id" in missing_member_text
    assert "Unexpected server error" not in missing_member_text

    bad_decimal_err = await _raw_call(
        "add_expense",
        {
            "trip_id": trip["id"],
            "title": "Split Invalid Decimal",
            "category": "FOOD",
            "amount_original": 40,
            "currency_original": "USD",
            "split_type": "EXACT",
            "splits": [{"member_id": "m1", "amount_original": "not-a-decimal"}],
        },
    )
    assert bad_decimal_err["result"]["isError"] is True
    bad_decimal_text = bad_decimal_err["result"]["content"][0]["text"]
    assert "Invalid decimal value" in bad_decimal_text
    assert "Unexpected server error" not in bad_decimal_text


@pytest.mark.asyncio
async def test_mcp_day_options_choice_items_and_companion_settlement_tools(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    async def _call(
        tool_name: str, arguments: dict[str, Any]
    ) -> dict[str, Any]:
        resp = await api_client.post(
            "/mcp",
            headers=dev_headers,
            json={
                "jsonrpc": "2.0",
                "id": 401,
                "method": "tools/call",
                "params": {"name": tool_name, "arguments": arguments},
            },
        )
        assert resp.status_code == 200
        body = resp.json()
        assert "error" not in body, body
        assert body["result"]["isError"] is False, body
        parsed: dict[str, Any] = json.loads(
            body["result"]["content"][0]["text"]
        )
        return parsed

    trip = await _call(
        "create_trip",
        {
            "title": "Tainan Food & Friends",
            "start_date": "2026-12-05",
            "end_date": "2026-12-05",
            "country_codes": ["TW"],
            "default_currency": "TWD",
        },
    )
    trip_id = str(trip["id"])
    day1_id = str(trip["days"][0]["id"])
    opt_a_id = str(trip["days"][0]["active_option_id"])

    appended_day = await _call("append_day", {"trip_id": trip_id})
    assert appended_day["day_index"] == 2
    assert appended_day["date"] == "2026-12-06"

    opt_b = await _call(
        "create_day_option",
        {
            "day_id": day1_id,
            "label": "Plan B",
            "summary_notes": "Anping coastal loop",
        },
    )
    opt_b_id = str(opt_b["id"])
    assert opt_b["summary_notes"] == "Anping coastal loop"

    opt_c = await _call(
        "clone_day_option", {"option_id": opt_a_id, "label": "Plan C"}
    )
    opt_c_id = str(opt_c["id"])

    renamed_c = await _call(
        "rename_day_option",
        {
            "option_id": opt_c_id,
            "label": "Plan C · Night Market",
            "summary_notes": "Garden Night Market focus",
        },
    )
    assert renamed_c["label"] == "Plan C · Night Market"
    assert renamed_c["summary_notes"] == "Garden Night Market focus"

    activated_day = await _call(
        "set_active_option", {"day_id": day1_id, "option_id": opt_b_id}
    )
    assert activated_day["active_option_id"] == opt_b_id

    after_delete_day = await _call("delete_day_option", {"option_id": opt_c_id})
    assert {o["id"] for o in after_delete_day["options"]} == {
        opt_a_id,
        opt_b_id,
    }

    primary_lunch = await _call(
        "add_itinerary_item",
        {"option_id": opt_b_id, "type": "FOOD", "title": "Beef Soup A"},
    )
    alt_lunch = await _call(
        "add_itinerary_item",
        {
            "option_id": opt_b_id,
            "type": "FOOD",
            "title": "Eel Noodles B",
            "alternative_for_item_id": primary_lunch["id"],
        },
    )
    selected_opt = await _call(
        "select_choice_item", {"item_id": alt_lunch["id"]}
    )
    items_by_id = {item["id"]: item for item in selected_opt["items"]}
    assert items_by_id[alt_lunch["id"]]["is_selected"] is True
    assert items_by_id[primary_lunch["id"]]["is_selected"] is False

    deleted_item = await _call(
        "delete_itinerary_item", {"item_id": primary_lunch["id"]}
    )
    assert deleted_item == {"deleted": True, "item_id": primary_lunch["id"]}

    alice = await _call(
        "add_trip_member",
        {"trip_id": trip_id, "name": "Alice", "avatar_color": "#10B981"},
    )
    temp_guest = await _call(
        "add_trip_member", {"trip_id": trip_id, "name": "Temp Guest"}
    )

    updated_alice = await _call(
        "update_trip_member",
        {
            "member_id": alice["id"],
            "name": "Alice Lin",
            "avatar_color": "#2563EB",
        },
    )
    assert updated_alice["name"] == "Alice Lin"
    assert updated_alice["avatar_color"] == "#2563EB"

    deleted_guest = await _call(
        "delete_trip_member", {"member_id": temp_guest["id"]}
    )
    assert deleted_guest == {"deleted": True, "member_id": temp_guest["id"]}

    ledger_before = await _call("list_expenses", {"trip_id": trip_id})
    self_member = next(
        m for m in ledger_before["members"] if m["is_default_self"]
    )

    await _call(
        "add_expense",
        {
            "trip_id": trip_id,
            "title": "Shared Dinner",
            "category": "FOOD",
            "amount_original": 1000,
            "currency_original": "TWD",
            "paid_by_member_id": self_member["id"],
            "split_type": "EQUAL",
            "splits": [
                {"member_id": self_member["id"]},
                {"member_id": updated_alice["id"]},
            ],
        },
    )

    settlement = await _call(
        "add_trip_settlement",
        {
            "trip_id": trip_id,
            "from_member_id": updated_alice["id"],
            "to_member_id": self_member["id"],
            "amount_home": 500,
            "settled_at": "2026-12-06",
            "notes": "Line Pay transfer",
        },
    )
    assert float(settlement["amount_home"]) == pytest.approx(500.0)
    assert settlement["notes"] == "Line Pay transfer"

    deleted_settlement = await _call(
        "delete_trip_settlement", {"settlement_id": settlement["id"]}
    )
    assert deleted_settlement == {
        "deleted": True,
        "settlement_id": settlement["id"],
    }
    ledger_after = await _call("list_expenses", {"trip_id": trip_id})
    assert ledger_after["settlements"] == []


@pytest.mark.asyncio
async def test_mcp_rate_limit_tool_error_mapping_and_unhandled_error_db_rollback() -> (
    None
):
    reset_rate_limiters()
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    configure_sqlite_foreign_keys(engine)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    session_factory = async_sessionmaker(engine, expire_on_commit=False)
    shared_session = session_factory()

    async def _override_db() -> AsyncGenerator[AsyncSession, None]:
        yield shared_session

    prod_settings = Settings(
        app_env="PROD",
        allowed_emails="friend@example.test",
        rate_limit_enabled=True,
        rate_limit_places_per_min=1,
    )
    app = create_app(settings_override=prod_settings)
    app.dependency_overrides[get_db] = _override_db
    app.dependency_overrides[get_settings] = lambda: prod_settings

    fake_candidate = PlaceCandidate(
        name="Taipei 101",
        address="Taipei, Taiwan",
        latitude=25.0339,
        longitude=121.5644,
        google_maps_url="https://maps.google.com/?cid=101",
        provider="google_places",
    )

    class _FakePlaceProvider:
        async def search(
            self, query: str, language: str = "zh-TW", limit: int = 5
        ) -> list[PlaceCandidate]:
            del query, language, limit
            return [fake_candidate]

    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as client:
            with (
                patch("app.core.auth._ensure_firebase_initialized"),
                patch(
                    "app.core.auth.firebase_auth.verify_id_token",
                    return_value={
                        "uid": "uid-friend-mcp",
                        "email": "friend@example.test",
                    },
                ),
            ):
                tok_resp = await client.post(
                    "/api/v1/tokens",
                    headers={"Authorization": "Bearer friend-firebase-tok"},
                    json={
                        "name": "Friend MCP PAT",
                        "scopes": ["trips:read", "trips:write"],
                    },
                )
                assert tok_resp.status_code == 201
                pat_headers = {
                    "Authorization": f"Bearer {tok_resp.json()['plaintext_token']}"
                }

            with patch(
                "app.api.v1.mcp.get_place_search_provider",
                return_value=_FakePlaceProvider(),
            ):
                first_places = await client.post(
                    "/mcp",
                    headers=pat_headers,
                    json={
                        "jsonrpc": "2.0",
                        "id": 501,
                        "method": "tools/call",
                        "params": {
                            "name": "search_places",
                            "arguments": {"query": "Taipei 101"},
                        },
                    },
                )
                assert first_places.status_code == 200
                assert first_places.json()["result"]["isError"] is False

                second_places = await client.post(
                    "/mcp",
                    headers=pat_headers,
                    json={
                        "jsonrpc": "2.0",
                        "id": 502,
                        "method": "tools/call",
                        "params": {
                            "name": "search_places",
                            "arguments": {"query": "Taipei 101"},
                        },
                    },
                )
                assert second_places.status_code == 200
                assert "Retry-After" not in second_places.headers
                assert second_places.json()["result"]["isError"] is True
                assert (
                    "Rate limit exceeded"
                    in second_places.json()["result"]["content"][0]["text"]
                )

            # Unhandled RuntimeError after flushing a DB write rolls back cleanly.
            created_resp = await client.post(
                "/mcp",
                headers=pat_headers,
                json={
                    "jsonrpc": "2.0",
                    "id": 503,
                    "method": "tools/call",
                    "params": {
                        "name": "create_trip",
                        "arguments": {
                            "title": "Atomic Rollback Trip",
                            "start_date": "2026-12-10",
                            "end_date": "2026-12-10",
                            "country_codes": ["TW"],
                            "default_currency": "TWD",
                        },
                    },
                },
            )
            created_trip = json.loads(
                created_resp.json()["result"]["content"][0]["text"]
            )
            trip_id = str(created_trip["id"])

            async def _flushing_runtime_crash(
                self: TripService, target_trip_id: str, user_id: str
            ) -> Any:
                trip_obj = await self.repo.get_detail(target_trip_id, user_id)
                assert trip_obj is not None
                trip_obj.title = "Dirty Flushed Title That Must Roll Back"
                await self.db.flush()
                raise RuntimeError("sensitive internal crash detail")

            with patch.object(
                TripService, "append_day", new=_flushing_runtime_crash
            ):
                crash_resp = await client.post(
                    "/mcp",
                    headers=pat_headers,
                    json={
                        "jsonrpc": "2.0",
                        "id": 504,
                        "method": "tools/call",
                        "params": {
                            "name": "append_day",
                            "arguments": {"trip_id": trip_id},
                        },
                    },
                )
            assert crash_resp.status_code == 200
            crash_result = crash_resp.json()["result"]
            assert crash_result["isError"] is True
            assert (
                "Unexpected server error while executing tool."
                in crash_result["content"][0]["text"]
            )
            assert "sensitive" not in crash_resp.text

            verify_resp = await client.post(
                "/mcp",
                headers=pat_headers,
                json={
                    "jsonrpc": "2.0",
                    "id": 505,
                    "method": "tools/call",
                    "params": {
                        "name": "get_trip",
                        "arguments": {"trip_id": trip_id},
                    },
                },
            )
            verified_trip = json.loads(
                verify_resp.json()["result"]["content"][0]["text"]
            )
            assert verified_trip["title"] == "Atomic Rollback Trip"
            assert len(verified_trip["days"]) == 1
    finally:
        await shared_session.close()
        reset_rate_limiters()
        await engine.dispose()


@pytest.mark.asyncio
async def test_configure_mcp_branding_updates_initialize_server_info(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    from app.api.v1.mcp.runtime import configure_mcp_branding

    branded_settings = Settings(
        app_env="PROD",
        app_version="9.9.9-test",
        public_base_url="https://api.tripilot.example",
        frontend_base_url="https://tripilot.example",
        rate_limit_enabled=False,
    )
    try:
        configure_mcp_branding(branded_settings)
        init = await api_client.post(
            "/mcp",
            headers=dev_headers,
            json={
                "jsonrpc": "2.0",
                "id": 999,
                "method": "initialize",
                "params": {
                    "protocolVersion": "2025-11-25",
                    "capabilities": {},
                    "clientInfo": {"name": "pytest-branding", "version": "1.0.0"},
                },
            },
        )
        assert init.status_code == 200
        server_info = init.json()["result"]["serverInfo"]
        assert server_info["version"] == "9.9.9-test"
        assert server_info["websiteUrl"] == "https://tripilot.example"
        assert server_info["icons"] == [
            {
                "src": "https://api.tripilot.example/icon-192.png",
                "mimeType": "image/png",
                "sizes": ["192x192"],
            },
            {
                "src": "https://api.tripilot.example/icon.png",
                "mimeType": "image/png",
                "sizes": ["512x512"],
            },
            {
                "src": "https://api.tripilot.example/favicon.svg",
                "mimeType": "image/svg+xml",
                "sizes": ["any"],
            },
        ]
    finally:
        configure_mcp_branding(get_settings())
