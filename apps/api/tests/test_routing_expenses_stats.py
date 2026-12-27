"""Tests for IATA flight distance, routing cache, expenses, and annual stats."""

from datetime import UTC, date, datetime
from decimal import Decimal
from unittest.mock import AsyncMock, patch

import httpx
import pytest
from httpx import AsyncClient

from app.services.airport_service import get_airport
from app.services.routing import RouteLegResult
from app.services.stats_service import has_flight_landed


@pytest.mark.asyncio
async def test_airport_search_and_flight_great_circle(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    search_resp = await api_client.get("/api/v1/airports/search?q=HND")
    assert search_resp.status_code == 200
    results = search_resp.json()
    assert results[0]["iata"] == "HND"
    assert results[0]["country_code"] == "JP"

    trip = (
        await api_client.post(
            "/api/v1/trips",
            headers=dev_headers,
            json={
                "title": "Tokyo Weekend",
                "country_codes": ["JP"],
                "start_date": "2026-11-24",
                "end_date": "2026-11-26",
            },
        )
    ).json()
    plan_a_id = trip["days"][0]["active_option_id"]

    flight_resp = await api_client.post(
        f"/api/v1/options/{plan_a_id}/items",
        headers=dev_headers,
        json={
            "type": "FLIGHT",
            "title": "NH852 TSA -> HND",
            "details": {"origin_iata": "tsa", "dest_iata": "hnd"},
        },
    )
    assert flight_resp.status_code == 201
    details = flight_resp.json()["details"]
    assert details["origin_iata"] == "TSA"
    assert details["dest_iata"] == "HND"
    # Great-circle distance TSA <-> HND is approximately 2,095 km.
    assert 2080.0 <= details["distance_km"] <= 2120.0


@pytest.mark.asyncio
async def test_ground_routing_cache_expenses_and_annual_stats(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    # Create an international trip (JP) and a domestic trip (TW).
    jp_trip = (
        await api_client.post(
            "/api/v1/trips",
            headers=dev_headers,
            json={
                "title": "Izu Peninsula",
                "country_codes": ["JP"],
                "start_date": "2025-11-24",
                "end_date": "2025-11-25",
                "default_currency": "JPY",
            },
        )
    ).json()
    await api_client.post(
        "/api/v1/trips",
        headers=dev_headers,
        json={
            "title": "Tainan Food Run",
            "country_codes": ["TW"],
            "start_date": "2025-08-01",
            "end_date": "2025-08-02",
            "default_currency": "TWD",
        },
    )

    day1 = jp_trip["days"][0]
    plan_a_id = day1["active_option_id"]

    # Mock OSRM routing so the test is deterministic and offline.
    mock_leg = RouteLegResult(
        distance_km=12.4,
        duration_min=22,
        geometry_polyline="mock_polyline",
        is_approx=False,
    )
    with patch(
        "app.services.routing.OsrmRoutingProvider.compute_leg",
        new=AsyncMock(return_value=mock_leg),
    ):
        await api_client.post(
            f"/api/v1/options/{plan_a_id}/items",
            headers=dev_headers,
            json={
                "type": "SPOT",
                "title": "Tokyo Station",
                "latitude": 35.6812,
                "longitude": 139.7671,
            },
        )
        await api_client.post(
            f"/api/v1/options/{plan_a_id}/items",
            headers=dev_headers,
            json={
                "type": "FOOD",
                "title": "Ginza Ramen",
                "latitude": 35.6717,
                "longitude": 139.7650,
            },
        )

    # Add an active flight to Plan A and a backup flight to Plan B (not active).
    await api_client.post(
        f"/api/v1/options/{plan_a_id}/items",
        headers=dev_headers,
        json={
            "type": "FLIGHT",
            "title": "Active Flight",
            "details": {"origin_iata": "TSA", "dest_iata": "HND"},
        },
    )
    plan_b = (
        await api_client.post(
            f"/api/v1/days/{day1['id']}/options",
            headers=dev_headers,
            json={"label": "Plan B · Backup"},
        )
    ).json()
    await api_client.post(
        f"/api/v1/options/{plan_b['id']}/items",
        headers=dev_headers,
        json={
            "type": "FLIGHT",
            "title": "Backup Flight Should Not Count",
            "details": {"origin_iata": "TPE", "dest_iata": "NRT"},
        },
    )

    # Record an expense in JPY converted to TWD (home currency).
    exp_resp = await api_client.post(
        f"/api/v1/trips/{jp_trip['id']}/expenses",
        headers=dev_headers,
        json={
            "title": "Shinkansen Tickets",
            "category": "TRANSIT",
            "amount_original": "10000.00",
            "currency_original": "JPY",
            "exchange_rate": "0.215",
        },
    )
    assert exp_resp.status_code == 201
    assert exp_resp.json()["amount_home"] == "2150.00"

    exp_summary = (
        await api_client.get(
            f"/api/v1/trips/{jp_trip['id']}/expenses", headers=dev_headers
        )
    ).json()
    assert exp_summary["total_home_amount"] == "2150.00"
    assert exp_summary["by_category"]["TRANSIT"] == "2150.00"

    # Verify annual stats exclude Plan B backup flight and classify international trips.
    stats = (
        await api_client.get("/api/v1/stats?year=2025", headers=dev_headers)
    ).json()
    assert stats["total_trips"] == 2
    assert stats["domestic_trips"] == 1
    assert stats["international_trips"] == 1
    assert stats["countries_visited"] == ["JP", "TW"]
    assert stats["country_visit_counts"] == {"JP": 1, "TW": 1}
    assert stats["total_travel_days"] == 4
    assert stats["flight_count"] == 1
    assert stats["total_ground_distance_km"] == 12.4
    assert 2080.0 <= stats["total_flight_distance_km"] <= 2120.0
    assert stats["total_spend_home"] == "2150.00"
    assert stats["avg_spend_per_day"] == "537.50"
    assert len(stats["trips"]) == 2
    assert 2025 in stats["available_years"]
    assert len(stats["flight_routes"]) == 1
    route = stats["flight_routes"][0]
    assert route["origin_iata"] == "TSA"
    assert route["dest_iata"] == "HND"
    assert route["origin_country_code"] == "TW"
    assert route["dest_country_code"] == "JP"
    assert route["count"] == 1
    assert isinstance(route["origin_lat"], float)
    assert isinstance(route["dest_lng"], float)

    # Verify scope filtering cleanly splits domestic vs international metrics.
    intl_stats = (
        await api_client.get(
            "/api/v1/stats?year=2025&scope=international", headers=dev_headers
        )
    ).json()
    assert intl_stats["total_trips"] == 1
    assert intl_stats["domestic_trips"] == 0
    assert intl_stats["international_trips"] == 1
    assert intl_stats["countries_visited"] == ["JP"]

    dom_stats = (
        await api_client.get(
            "/api/v1/stats?year=2025&scope=domestic", headers=dev_headers
        )
    ).json()
    assert dom_stats["total_trips"] == 1
    assert dom_stats["domestic_trips"] == 1
    assert dom_stats["international_trips"] == 0
    assert dom_stats["total_spend_home"] == "0.00"
    assert dom_stats["flight_routes"] == []


@pytest.mark.asyncio
async def test_stats_flight_routes_aggregate_round_trip_and_ignore_non_flown_countries(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    trip = (
        await api_client.post(
            "/api/v1/trips",
            headers=dev_headers,
            json={
                "title": "Czechia & Austria (Prague In/Out)",
                "country_codes": ["CZ", "AT"],
                "start_date": "2025-05-15",
                "end_date": "2025-05-16",
            },
        )
    ).json()
    opt_day1 = trip["days"][0]["active_option_id"]
    opt_day2 = trip["days"][1]["active_option_id"]

    await api_client.post(
        f"/api/v1/options/{opt_day1}/items",
        headers=dev_headers,
        json={
            "type": "FLIGHT",
            "title": "CI067 TPE -> PRG",
            "details": {"origin_iata": "TPE", "dest_iata": "PRG"},
        },
    )
    await api_client.post(
        f"/api/v1/options/{opt_day2}/items",
        headers=dev_headers,
        json={
            "type": "FLIGHT",
            "title": "CI068 PRG -> TPE",
            "details": {"origin_iata": "PRG", "dest_iata": "TPE"},
        },
    )

    stats = (
        await api_client.get("/api/v1/stats?year=2025", headers=dev_headers)
    ).json()
    assert stats["countries_visited"] == ["AT", "CZ"]
    assert len(stats["flight_routes"]) == 1
    route = stats["flight_routes"][0]
    assert route["origin_iata"] == "TPE"
    assert route["dest_iata"] == "PRG"
    assert route["count"] == 2


@pytest.mark.asyncio
async def test_expense_rejects_cross_trip_day_or_item_links(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    trip_a = (
        await api_client.post(
            "/api/v1/trips",
            headers=dev_headers,
            json={
                "title": "Trip A",
                "country_codes": ["JP"],
                "start_date": "2026-10-01",
                "end_date": "2026-10-01",
            },
        )
    ).json()
    trip_b = (
        await api_client.post(
            "/api/v1/trips",
            headers=dev_headers,
            json={
                "title": "Trip B",
                "country_codes": ["TW"],
                "start_date": "2026-10-05",
                "end_date": "2026-10-05",
            },
        )
    ).json()

    trip_b_day_id = trip_b["days"][0]["id"]
    trip_b_opt_id = trip_b["days"][0]["active_option_id"]
    trip_b_item = (
        await api_client.post(
            f"/api/v1/options/{trip_b_opt_id}/items",
            headers=dev_headers,
            json={"type": "FOOD", "title": "Trip B Lunch"},
        )
    ).json()

    bad_day = await api_client.post(
        f"/api/v1/trips/{trip_a['id']}/expenses",
        headers=dev_headers,
        json={
            "title": "Cross-trip day",
            "category": "FOOD",
            "amount_original": "100.00",
            "currency_original": "JPY",
            "trip_day_id": trip_b_day_id,
        },
    )
    assert bad_day.status_code == 400

    bad_item = await api_client.post(
        f"/api/v1/trips/{trip_a['id']}/expenses",
        headers=dev_headers,
        json={
            "title": "Cross-trip item",
            "category": "FOOD",
            "amount_original": "100.00",
            "currency_original": "JPY",
            "exchange_rate": "0.21",
            "itinerary_item_id": trip_b_item["id"],
        },
    )
    assert bad_item.status_code == 400

    # Same-trip Day 1 item linked with trip_day_id=Day 2 is rejected with 400 (T-25).
    two_day_trip = (
        await api_client.post(
            "/api/v1/trips",
            headers=dev_headers,
            json={
                "title": "Two Day Link Check",
                "country_codes": ["TW"],
                "start_date": "2026-10-10",
                "end_date": "2026-10-11",
            },
        )
    ).json()
    day1 = two_day_trip["days"][0]
    day2 = two_day_trip["days"][1]
    day1_item = (
        await api_client.post(
            f"/api/v1/options/{day1['active_option_id']}/items",
            headers=dev_headers,
            json={"type": "FOOD", "title": "Day 1 Dinner"},
        )
    ).json()

    mismatched_create = await api_client.post(
        f"/api/v1/trips/{two_day_trip['id']}/expenses",
        headers=dev_headers,
        json={
            "title": "Mismatched Day/Item",
            "category": "FOOD",
            "amount_original": "250.00",
            "currency_original": "TWD",
            "trip_day_id": day2["id"],
            "itinerary_item_id": day1_item["id"],
        },
    )
    assert mismatched_create.status_code == 400
    assert "does not belong to trip_day_id" in mismatched_create.json()["detail"]

    # Omitting trip_day_id while linking a same-trip itinerary_item_id is permitted,
    # whereas patching trip_day_id to Day 2 while keeping Day 1's item is rejected.
    item_only_exp = await api_client.post(
        f"/api/v1/trips/{two_day_trip['id']}/expenses",
        headers=dev_headers,
        json={
            "title": "Item-Only Link",
            "category": "FOOD",
            "amount_original": "250.00",
            "currency_original": "TWD",
            "itinerary_item_id": day1_item["id"],
        },
    )
    assert item_only_exp.status_code == 201
    mismatched_patch = await api_client.patch(
        f"/api/v1/expenses/{item_only_exp.json()['id']}",
        headers=dev_headers,
        json={"trip_day_id": day2["id"]},
    )
    assert mismatched_patch.status_code == 400


@pytest.mark.asyncio
async def test_flight_uses_user_home_country_and_expenses_normalize_home_currency(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    # Configure user as Japan-based with JPY home currency.
    patch_resp = await api_client.patch(
        "/api/v1/me",
        headers=dev_headers,
        json={"home_country_code": "JP", "home_currency": "TWD"},
    )
    assert patch_resp.status_code == 200

    trip = (
        await api_client.post(
            "/api/v1/trips",
            headers=dev_headers,
            json={
                "title": "Taipei Trip from Tokyo",
                "country_codes": ["TW"],
                "start_date": "2026-11-24",
                "end_date": "2026-11-24",
                "default_currency": "TWD",
            },
        )
    ).json()
    opt_id = trip["days"][0]["active_option_id"]

    # Flight HND -> TSA for a JP resident should pin TSA (~25.07N, ~121.55E).
    flight_resp = await api_client.post(
        f"/api/v1/options/{opt_id}/items",
        headers=dev_headers,
        json={
            "type": "FLIGHT",
            "title": "JL97 HND -> TSA",
            "details": {"origin_iata": "HND", "dest_iata": "TSA"},
        },
    )
    assert flight_resp.status_code == 201
    flight = flight_resp.json()
    assert 24.5 <= flight["latitude"] <= 25.5
    assert 121.0 <= flight["longitude"] <= 122.0

    # Log 1000 JPY while home_currency is TWD (rate 0.2 -> 200 TWD).
    await api_client.post(
        f"/api/v1/trips/{trip['id']}/expenses",
        headers=dev_headers,
        json={
            "title": "Airport Ramen",
            "category": "FOOD",
            "amount_original": "1000.00",
            "currency_original": "JPY",
            "exchange_rate": "0.2",
        },
    )

    # Switch home currency to JPY; summaries should normalize to 1000.00 JPY.
    await api_client.patch(
        "/api/v1/me",
        headers=dev_headers,
        json={"home_currency": "JPY"},
    )
    exp_summary = (
        await api_client.get(
            f"/api/v1/trips/{trip['id']}/expenses", headers=dev_headers
        )
    ).json()
    assert exp_summary["home_currency"] == "JPY"
    assert exp_summary["total_home_amount"] == "1000.00"

    stats = (
        await api_client.get("/api/v1/stats?year=2026", headers=dev_headers)
    ).json()
    assert stats["home_currency"] == "JPY"
    assert stats["total_spend_home"] == "1000.00"


@pytest.mark.asyncio
async def test_airport_and_inherited_stay_ground_routing(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    trip = (
        await api_client.post(
            "/api/v1/trips",
            headers=dev_headers,
            json={
                "title": "Tokyo Transfers",
                "country_codes": ["JP"],
                "start_date": "2026-12-01",
                "end_date": "2026-12-03",
                "default_currency": "JPY",
            },
        )
    ).json()
    opt1_id = trip["days"][0]["active_option_id"]
    opt2_id = trip["days"][1]["active_option_id"]
    opt3_id = trip["days"][2]["active_option_id"]

    mock_leg = RouteLegResult(
        distance_km=15.0,
        duration_min=25,
        geometry_polyline="poly_leg",
        is_approx=False,
    )
    with patch(
        "app.services.routing.OsrmRoutingProvider.compute_leg",
        new=AsyncMock(return_value=mock_leg),
    ):
        flight_arr = (
            await api_client.post(
                f"/api/v1/options/{opt1_id}/items",
                headers=dev_headers,
                json={
                    "type": "FLIGHT",
                    "title": "TPE -> NRT",
                    "details": {"origin_iata": "TPE", "dest_iata": "NRT"},
                },
            )
        ).json()
        assert flight_arr["details"]["airport_role"] == "ARRIVAL"

        stay = (
            await api_client.post(
                f"/api/v1/options/{opt1_id}/items",
                headers=dev_headers,
                json={
                    "type": "STAY",
                    "title": "Shinjuku Basecamp",
                    "latitude": 35.6909,
                    "longitude": 139.7003,
                },
            )
        ).json()

        # Single-stop Day 2 should round-trip from/to the inherited Day 1 stay.
        spot2 = (
            await api_client.post(
                f"/api/v1/options/{opt2_id}/items",
                headers=dev_headers,
                json={
                    "type": "SPOT",
                    "title": "Mt. Fuji Viewpoint",
                    "latitude": 35.3606,
                    "longitude": 138.7274,
                },
            )
        ).json()

        # Day 3 connects inherited stay -> Ueno -> departure airport (no stay return).
        spot3 = (
            await api_client.post(
                f"/api/v1/options/{opt3_id}/items",
                headers=dev_headers,
                json={
                    "type": "SPOT",
                    "title": "Ueno Park",
                    "latitude": 35.7148,
                    "longitude": 139.7745,
                },
            )
        ).json()
        flight_dep = (
            await api_client.post(
                f"/api/v1/options/{opt3_id}/items",
                headers=dev_headers,
                json={
                    "type": "FLIGHT",
                    "title": "NRT -> TPE",
                    "details": {"origin_iata": "NRT", "dest_iata": "TPE"},
                },
            )
        ).json()
        assert flight_dep["details"]["airport_role"] == "DEPARTURE"

    detail = (
        await api_client.get(f"/api/v1/trips/{trip['id']}", headers=dev_headers)
    ).json()

    day1_pairs = [
        (s["from_item_id"], s["to_item_id"])
        for s in detail["days"][0]["options"][0]["route_segments"]
    ]
    assert day1_pairs == [(flight_arr["id"], stay["id"])]

    day2_pairs = [
        (s["from_item_id"], s["to_item_id"])
        for s in detail["days"][1]["options"][0]["route_segments"]
    ]
    assert day2_pairs == [(stay["id"], spot2["id"]), (spot2["id"], stay["id"])]

    day3_pairs = [
        (s["from_item_id"], s["to_item_id"])
        for s in detail["days"][2]["options"][0]["route_segments"]
    ]
    assert day3_pairs == [(stay["id"], spot3["id"]), (spot3["id"], flight_dep["id"])]


@pytest.mark.asyncio
async def test_patch_expense_updates_and_clears_trip_day_attribution(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    trip = (
        await api_client.post(
            "/api/v1/trips",
            headers=dev_headers,
            json={
                "title": "Expense Attribution Trip",
                "country_codes": ["JP"],
                "start_date": "2026-11-24",
                "end_date": "2026-11-25",
                "default_currency": "JPY",
            },
        )
    ).json()
    other_trip = (
        await api_client.post(
            "/api/v1/trips",
            headers=dev_headers,
            json={
                "title": "Other Trip",
                "country_codes": ["TW"],
                "start_date": "2026-12-01",
                "end_date": "2026-12-01",
            },
        )
    ).json()
    day1_id = trip["days"][0]["id"]
    day2_id = trip["days"][1]["id"]
    other_day_id = other_trip["days"][0]["id"]

    exp = (
        await api_client.post(
            f"/api/v1/trips/{trip['id']}/expenses",
            headers=dev_headers,
            json={
                "title": "ICOCA Card",
                "category": "TRANSIT",
                "amount_original": "2000.00",
                "currency_original": "JPY",
                "exchange_rate": "0.21",
            },
        )
    ).json()
    assert exp["trip_day_id"] is None

    # Assign to Day 1.
    set_day1 = await api_client.patch(
        f"/api/v1/expenses/{exp['id']}",
        headers=dev_headers,
        json={"trip_day_id": day1_id},
    )
    assert set_day1.status_code == 200
    assert set_day1.json()["trip_day_id"] == day1_id

    # Move to Day 2.
    set_day2 = await api_client.patch(
        f"/api/v1/expenses/{exp['id']}",
        headers=dev_headers,
        json={"trip_day_id": day2_id},
    )
    assert set_day2.status_code == 200
    assert set_day2.json()["trip_day_id"] == day2_id

    # Unrelated patch preserves existing trip_day_id.
    keep_day = await api_client.patch(
        f"/api/v1/expenses/{exp['id']}",
        headers=dev_headers,
        json={"title": "ICOCA Top-up"},
    )
    assert keep_day.status_code == 200
    assert keep_day.json()["title"] == "ICOCA Top-up"
    assert keep_day.json()["trip_day_id"] == day2_id

    # Reject cross-trip day link.
    bad_link = await api_client.patch(
        f"/api/v1/expenses/{exp['id']}",
        headers=dev_headers,
        json={"trip_day_id": other_day_id},
    )
    assert bad_link.status_code == 400

    # Clear trip_day_id explicitly with null.
    cleared = await api_client.patch(
        f"/api/v1/expenses/{exp['id']}",
        headers=dev_headers,
        json={"trip_day_id": None},
    )
    assert cleared.status_code == 200
    assert cleared.json()["trip_day_id"] is None


@pytest.mark.asyncio
async def test_stay_update_and_delete_recalculates_downstream_days_and_unlinks_expenses(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    trip = (
        await api_client.post(
            "/api/v1/trips",
            headers=dev_headers,
            json={
                "title": "Stay Cascade & FK Trip",
                "country_codes": ["JP"],
                "start_date": "2026-12-01",
                "end_date": "2026-12-02",
                "default_currency": "JPY",
            },
        )
    ).json()
    opt1_id = trip["days"][0]["active_option_id"]
    day2_id = trip["days"][1]["id"]
    opt2_id = trip["days"][1]["active_option_id"]

    leg_15 = RouteLegResult(
        distance_km=15.0,
        duration_min=25,
        geometry_polyline="poly_15",
        is_approx=False,
    )
    with patch(
        "app.services.routing.OsrmRoutingProvider.compute_leg",
        new=AsyncMock(return_value=leg_15),
    ):
        stay = (
            await api_client.post(
                f"/api/v1/options/{opt1_id}/items",
                headers=dev_headers,
                json={
                    "type": "STAY",
                    "title": "Hotel A",
                    "latitude": 35.6909,
                    "longitude": 139.7003,
                },
            )
        ).json()
        spot2 = (
            await api_client.post(
                f"/api/v1/options/{opt2_id}/items",
                headers=dev_headers,
                json={
                    "type": "SPOT",
                    "title": "Day 2 Spot",
                    "latitude": 35.7148,
                    "longitude": 139.7745,
                },
            )
        ).json()

    # Link an expense to Day 2's spot so we can verify FK cleanup on delete_item.
    linked_exp = (
        await api_client.post(
            f"/api/v1/trips/{trip['id']}/expenses",
            headers=dev_headers,
            json={
                "title": "Spot Entry Ticket",
                "category": "ACTIVITY",
                "amount_original": "1500.00",
                "currency_original": "JPY",
                "exchange_rate": "0.21",
                "trip_day_id": day2_id,
                "itinerary_item_id": spot2["id"],
            },
        )
    ).json()

    initial_day2 = (
        await api_client.get(f"/api/v1/trips/{trip['id']}", headers=dev_headers)
    ).json()["days"][1]["options"][0]
    assert initial_day2["cached_ground_distance_km"] == 30.0
    assert len(initial_day2["route_segments"]) == 2

    # Updating Day 1 STAY coordinates must cascade and recalculate Day 2's routes.
    leg_22 = RouteLegResult(
        distance_km=22.5,
        duration_min=35,
        geometry_polyline="poly_22",
        is_approx=False,
    )
    with patch(
        "app.services.routing.OsrmRoutingProvider.compute_leg",
        new=AsyncMock(return_value=leg_22),
    ):
        upd_stay = await api_client.patch(
            f"/api/v1/items/{stay['id']}",
            headers=dev_headers,
            json={"latitude": 35.6585, "longitude": 139.7454},
        )
        assert upd_stay.status_code == 200

    after_stay_move = (
        await api_client.get(f"/api/v1/trips/{trip['id']}", headers=dev_headers)
    ).json()["days"][1]["options"][0]
    assert after_stay_move["cached_ground_distance_km"] == 45.0

    # Deleting Day 1 STAY clears Day 2's inherited segments and resets distance to 0.
    del_stay = await api_client.delete(
        f"/api/v1/items/{stay['id']}", headers=dev_headers
    )
    assert del_stay.status_code == 204
    after_stay_del = (
        await api_client.get(f"/api/v1/trips/{trip['id']}", headers=dev_headers)
    ).json()["days"][1]["options"][0]
    assert after_stay_del["route_segments"] == []
    assert after_stay_del["cached_ground_distance_km"] == 0.0

    # Deleting Day 2 spot preserves the expense while clearing itinerary_item_id.
    del_spot = await api_client.delete(
        f"/api/v1/items/{spot2['id']}", headers=dev_headers
    )
    assert del_spot.status_code == 204
    expenses = (
        await api_client.get(
            f"/api/v1/trips/{trip['id']}/expenses", headers=dev_headers
        )
    ).json()["items"]
    assert len(expenses) == 1
    assert expenses[0]["id"] == linked_exp["id"]
    assert expenses[0]["itinerary_item_id"] is None
    assert expenses[0]["trip_day_id"] == day2_id

    # Deleting the entire populated trip must succeed under PRAGMA foreign_keys=ON.
    del_trip = await api_client.delete(
        f"/api/v1/trips/{trip['id']}", headers=dev_headers
    )
    assert del_trip.status_code == 204


@pytest.mark.asyncio
async def test_osrm_routing_runs_outside_active_db_transaction() -> None:
    from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

    from app.core.database import Base, configure_sqlite_foreign_keys
    from app.models import RouteProfile, User
    from app.schemas.trip import ItineraryItemCreate, TripCreate
    from app.services.trip_service import TripService

    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    configure_sqlite_foreign_keys(engine)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(engine, expire_on_commit=False)
    async with session_factory() as session:
        user = User(firebase_uid="tx-check-user", email="tx@example.test")
        session.add(user)
        await session.commit()

        observed_in_tx: list[bool] = []

        class _TxCheckingRouter:
            async def compute_leg(
                self,
                lat1: float,
                lng1: float,
                lat2: float,
                lng2: float,
                profile: RouteProfile = RouteProfile.DRIVING,
            ) -> RouteLegResult:
                del lat1, lng1, lat2, lng2, profile
                observed_in_tx.append(session.in_transaction())
                return RouteLegResult(
                    distance_km=4.2,
                    duration_min=10,
                    geometry_polyline="poly",
                    is_approx=False,
                )

        svc = TripService(session, routing_provider=_TxCheckingRouter())
        trip = await svc.create_trip(
            user.id,
            TripCreate(
                title="No TX Lock Trip",
                country_codes=["JP"],
                start_date="2027-01-01",
                end_date="2027-01-01",
            ),
        )
        opt_id = trip.days[0].active_option_id
        assert opt_id is not None

        await svc.add_item(
            opt_id,
            user.id,
            ItineraryItemCreate(
                title="Spot 1",
                latitude=35.6812,
                longitude=139.7671,
            ),
        )
        await svc.add_item(
            opt_id,
            user.id,
            ItineraryItemCreate(
                title="Spot 2",
                latitude=35.7148,
                longitude=139.7745,
            ),
        )

        assert observed_in_tx == [False]

    await engine.dispose()


@pytest.mark.asyncio
async def test_expense_fx_fail_closed_and_patch_amount_home_integrity(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    trip = (
        await api_client.post(
            "/api/v1/trips",
            headers=dev_headers,
            json={
                "title": "FX Integrity Trip",
                "country_codes": ["JP"],
                "start_date": "2026-12-10",
                "end_date": "2026-12-11",
                "default_currency": "JPY",
            },
        )
    ).json()

    # Cross-currency expense without manual exchange_rate fails closed with HTTP 503.
    with patch(
        "app.services.fx_service.request_with_resilience",
        new=AsyncMock(side_effect=httpx.ConnectError("upstream down")),
    ):
        failed_create = await api_client.post(
            f"/api/v1/trips/{trip['id']}/expenses",
            headers=dev_headers,
            json={
                "title": "Shinkansen",
                "category": "TRANSIT",
                "amount_original": "10000",
                "currency_original": "JPY",
            },
        )
    assert failed_create.status_code == 503
    assert "JPY->TWD" in failed_create.json()["detail"]

    # Providing manual exchange_rate succeeds offline.
    created = await api_client.post(
        f"/api/v1/trips/{trip['id']}/expenses",
        headers=dev_headers,
        json={
            "title": "Shinkansen",
            "category": "TRANSIT",
            "amount_original": "1000",
            "currency_original": "JPY",
            "exchange_rate": "0.21",
        },
    )
    assert created.status_code == 201
    exp = created.json()
    assert exp["amount_home"] == "210.00"

    # PATCH with amount_home=null + new amount_original recalculates amount_home.
    recalc = await api_client.patch(
        f"/api/v1/expenses/{exp['id']}",
        headers=dev_headers,
        json={
            "amount_home": None,
            "amount_original": 2000,
            "title": None,
        },
    )
    assert recalc.status_code == 200
    assert recalc.json()["title"] == "Shinkansen"
    assert Decimal(recalc.json()["amount_original"]) == Decimal("2000.00")
    assert recalc.json()["amount_home"] == "420.00"

    # Explicit amount_home override quantizes to 0.01 and updates exchange_rate.
    override = await api_client.patch(
        f"/api/v1/expenses/{exp['id']}",
        headers=dev_headers,
        json={"amount_home": "433.336"},
    )
    assert override.status_code == 200
    assert override.json()["amount_home"] == "433.34"
    assert override.json()["exchange_rate"] == "0.216670"

    # Non-positive derived exchange_rate is rejected cleanly with 400.
    tiny_override = await api_client.patch(
        f"/api/v1/expenses/{exp['id']}",
        headers=dev_headers,
        json={"amount_home": "0.001"},
    )
    assert tiny_override.status_code == 400


def test_has_flight_landed_timezones_redeye_and_untimed() -> None:
    tpe = get_airport("TPE")
    nrt = get_airport("NRT")
    sfo = get_airport("SFO")
    assert tpe is not None and nrt is not None and sfo is not None

    # Standard daytime flight: TPE (UTC+8) -> NRT (UTC+9) landing 13:00 JST = 04:00 UTC.
    assert not has_flight_landed(
        date(2026, 12, 10),
        "09:00",
        "13:00",
        tpe,
        nrt,
        datetime(2026, 12, 10, 3, 59, tzinfo=UTC),
    )
    assert has_flight_landed(
        date(2026, 12, 10),
        "09:00",
        "13:00",
        tpe,
        nrt,
        datetime(2026, 12, 10, 4, 0, tzinfo=UTC),
    )

    # Overnight red-eye: 23:30 TPE -> 06:30 NRT lands day+1 (Dec 10 21:30 UTC).
    assert not has_flight_landed(
        date(2026, 12, 10),
        "23:30",
        "06:30",
        tpe,
        nrt,
        datetime(2026, 12, 10, 21, 29, tzinfo=UTC),
    )
    assert has_flight_landed(
        date(2026, 12, 10),
        "23:30",
        "06:30",
        tpe,
        nrt,
        datetime(2026, 12, 10, 21, 30, tzinfo=UTC),
    )

    # Trans-Pacific eastbound: 23:55 TPE (15:55 UTC) -> 19:30 SFO (Dec 11 03:30 UTC).
    # Arrival is already later in UTC on the same date, so do NOT shift to Dec 11 SFO.
    assert not has_flight_landed(
        date(2026, 12, 10),
        "23:55",
        "19:30",
        tpe,
        sfo,
        datetime(2026, 12, 11, 3, 29, tzinfo=UTC),
    )
    assert has_flight_landed(
        date(2026, 12, 10),
        "23:55",
        "19:30",
        tpe,
        sfo,
        datetime(2026, 12, 11, 3, 30, tzinfo=UTC),
    )

    # Without end_time (none or start_time only), wait until end of day in dest tz.
    # Dec 10 23:59 JST = Dec 10 14:59 UTC; Dec 11 00:00 JST = Dec 10 15:00 UTC.
    for start_only in (None, "10:00"):
        assert not has_flight_landed(
            date(2026, 12, 10),
            start_only,
            None,
            tpe,
            nrt,
            datetime(2026, 12, 10, 14, 59, tzinfo=UTC),
        )
        assert has_flight_landed(
            date(2026, 12, 10),
            start_only,
            None,
            tpe,
            nrt,
            datetime(2026, 12, 10, 15, 0, tzinfo=UTC),
        )


@pytest.mark.asyncio
async def test_stats_excludes_unlanded_future_flights_from_flight_routes(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    trip = (
        await api_client.post(
            "/api/v1/trips",
            headers=dev_headers,
            json={
                "title": "Future Tokyo Trip",
                "country_codes": ["JP"],
                "start_date": "2099-05-01",
                "end_date": "2099-05-02",
            },
        )
    ).json()
    opt_id = trip["days"][0]["active_option_id"]

    await api_client.post(
        f"/api/v1/options/{opt_id}/items",
        headers=dev_headers,
        json={
            "type": "FLIGHT",
            "title": "Future Flight TPE -> NRT",
            "start_time": "09:00",
            "end_time": "13:00",
            "details": {"origin_iata": "TPE", "dest_iata": "NRT"},
        },
    )

    stats = (
        await api_client.get("/api/v1/stats?year=2099", headers=dev_headers)
    ).json()
    assert stats["total_trips"] == 1
    assert stats["flight_count"] == 1
    assert stats["total_flight_distance_km"] > 2000.0
    assert stats["flight_routes"] == []


@pytest.mark.asyncio
async def test_patch_expense_updates_currency_home_after_user_home_currency_change(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    """EFX-BUG-02 / T-18: PATCH recalculating FX updates Expense.currency_home."""
    trip = (
        await api_client.post(
            "/api/v1/trips",
            headers=dev_headers,
            json={
                "title": "Home Currency Switch Trip",
                "country_codes": ["JP"],
                "start_date": "2026-09-01",
                "end_date": "2026-09-02",
                "default_currency": "JPY",
            },
        )
    ).json()

    created = (
        await api_client.post(
            f"/api/v1/trips/{trip['id']}/expenses",
            headers=dev_headers,
            json={
                "title": "Sushi",
                "category": "FOOD",
                "amount_original": "1000.00",
                "currency_original": "JPY",
                "exchange_rate": "0.21",
            },
        )
    ).json()
    assert created["currency_home"] == "TWD"
    assert created["amount_home"] == "210.00"

    # Switch user's home currency from TWD to USD.
    me_patch = await api_client.patch(
        "/api/v1/me",
        headers=dev_headers,
        json={"home_currency": "USD"},
    )
    assert me_patch.status_code == 200

    # Non-monetary PATCH preserves historical currency_home and amount_home.
    title_only = (
        await api_client.patch(
            f"/api/v1/expenses/{created['id']}",
            headers=dev_headers,
            json={"title": "Omakase Sushi"},
        )
    ).json()
    assert title_only["currency_home"] == "TWD"
    assert title_only["amount_home"] == "210.00"

    # Patching amount_original after home_currency changed re-fetches JPY->USD FX
    # and updates currency_home to USD instead of leaving stale TWD.
    with patch(
        "app.services.fx_service.OpenErApiProvider.get_rate",
        new=AsyncMock(return_value=(0.0065, "open_er_api", False)),
    ):
        updated_amt = await api_client.patch(
            f"/api/v1/expenses/{created['id']}",
            headers=dev_headers,
            json={"amount_original": "2000.00"},
        )
    assert updated_amt.status_code == 200
    amt_body = updated_amt.json()
    assert amt_body["currency_home"] == "USD"
    assert Decimal(amt_body["exchange_rate"]) == Decimal("0.0065")
    assert amt_body["amount_home"] == "13.00"

    # Patching currency_original after another home_currency change updates it too.
    await api_client.patch(
        "/api/v1/me",
        headers=dev_headers,
        json={"home_currency": "EUR"},
    )
    with patch(
        "app.services.fx_service.OpenErApiProvider.get_rate",
        new=AsyncMock(return_value=(0.92, "open_er_api", False)),
    ):
        updated_curr = await api_client.patch(
            f"/api/v1/expenses/{created['id']}",
            headers=dev_headers,
            json={"currency_original": "USD", "amount_original": "50.00"},
        )
    assert updated_curr.status_code == 200
    curr_body = updated_curr.json()
    assert curr_body["currency_original"] == "USD"
    assert curr_body["currency_home"] == "EUR"
    assert curr_body["amount_home"] == "46.00"

    summary = (
        await api_client.get(
            f"/api/v1/trips/{trip['id']}/expenses", headers=dev_headers
        )
    ).json()
    assert summary["home_currency"] == "EUR"
    assert summary["total_home_amount"] == "46.00"
    assert summary["items"][0]["currency_home"] == "EUR"


@pytest.mark.asyncio
async def test_stats_excludes_archived_trips_and_handles_empty_countries_and_cross_year(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    """T-17: ARCHIVED trips excluded; empty country_codes domestic; cross-year."""
    archived = (
        await api_client.post(
            "/api/v1/trips",
            headers=dev_headers,
            json={
                "title": "Archived 2024 Trip",
                "country_codes": ["JP"],
                "start_date": "2024-04-01",
                "end_date": "2024-04-03",
            },
        )
    ).json()
    await api_client.patch(
        f"/api/v1/trips/{archived['id']}",
        headers=dev_headers,
        json={"status": "ARCHIVED"},
    )

    await api_client.post(
        "/api/v1/trips",
        headers=dev_headers,
        json={
            "title": "Unclassified Weekend",
            "country_codes": [],
            "start_date": "2025-06-01",
            "end_date": "2025-06-02",
        },
    )
    cross_year = (
        await api_client.post(
            "/api/v1/trips",
            headers=dev_headers,
            json={
                "title": "NYE Tokyo Countdown",
                "country_codes": ["JP"],
                "start_date": "2025-12-29",
                "end_date": "2026-01-03",
            },
        )
    ).json()
    await api_client.post(
        f"/api/v1/trips/{cross_year['id']}/expenses",
        headers=dev_headers,
        json={
            "title": "NYE Soba",
            "category": "FOOD",
            "amount_original": "1200.00",
            "currency_original": "TWD",
        },
    )

    stats_2025 = (
        await api_client.get("/api/v1/stats?year=2025", headers=dev_headers)
    ).json()
    assert 2024 not in stats_2025["available_years"]
    assert stats_2025["available_years"] == [2025]
    assert stats_2025["total_trips"] == 2
    assert stats_2025["domestic_trips"] == 1
    assert stats_2025["international_trips"] == 1
    assert stats_2025["total_travel_days"] == 8
    assert stats_2025["total_spend_home"] == "1200.00"

    stats_2026 = (
        await api_client.get("/api/v1/stats?year=2026", headers=dev_headers)
    ).json()
    assert stats_2026["total_trips"] == 0
    assert stats_2026["total_travel_days"] == 0
    assert stats_2026["total_spend_home"] == "0.00"


@pytest.mark.asyncio
async def test_stats_flight_distance_fallback_and_ukb_airport(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    """T-31: Stats fallback computes missing flight distance and supports UKB."""
    from sqlalchemy import update

    from app.core.database import get_db
    from app.models import ItineraryItem
    from app.services.airport_service import compute_flight_distance_km

    # Verify UKB (Kobe Airport) is searchable via the public airport catalog.
    ukb_resp = await api_client.get("/api/v1/airports/search?q=UKB")
    assert ukb_resp.status_code == 200
    ukb_results = ukb_resp.json()
    assert ukb_results and ukb_results[0]["iata"] == "UKB"
    assert ukb_results[0]["country_code"] == "JP"

    trip = (
        await api_client.post(
            "/api/v1/trips",
            headers=dev_headers,
            json={
                "title": "2025 Legacy Flights & Kobe",
                "country_codes": ["CZ", "JP"],
                "start_date": "2025-05-01",
                "end_date": "2025-05-02",
            },
        )
    ).json()
    day1_opt = trip["days"][0]["active_option_id"]

    async def _add_flight(title: str, details: dict[str, object]) -> str:
        resp = await api_client.post(
            f"/api/v1/options/{day1_opt}/items",
            headers=dev_headers,
            json={"type": "FLIGHT", "title": title, "details": details},
        )
        assert resp.status_code == 201
        return str(resp.json()["id"])

    # (a) Legacy TPE->PRG with omitted distance_km
    f_missing = await _add_flight(
        "Legacy TPE->PRG", {"origin_iata": "TPE", "dest_iata": "PRG"}
    )
    # (b) PRG->TPE variants with 0, None, and boolean True distance_km
    f_zero = await _add_flight(
        "Zero PRG->TPE", {"origin_iata": "PRG", "dest_iata": "TPE"}
    )
    f_none = await _add_flight(
        "None PRG->TPE", {"origin_iata": "PRG", "dest_iata": "TPE"}
    )
    f_bool = await _add_flight(
        "Bool PRG->TPE", {"origin_iata": "PRG", "dest_iata": "TPE"}
    )
    # (c) TPE->UKB with omitted distance_km (should resolve via airports.json)
    f_ukb = await _add_flight(
        "JX834 TPE->UKB", {"origin_iata": "TPE", "dest_iata": "UKB"}
    )
    # (d) Positive stored distance_km should be preserved as-is
    await _add_flight(
        "Stored TPE->NRT",
        {"origin_iata": "TPE", "dest_iata": "NRT", "distance_km": 2500.5},
    )
    # (e) Unknown IATA and identical origin==dest contribute 0 safely
    await _add_flight(
        "Unknown TPE->ZZZ", {"origin_iata": "TPE", "dest_iata": "ZZZ"}
    )
    await _add_flight(
        "Same TPE->TPE", {"origin_iata": "TPE", "dest_iata": "TPE"}
    )

    # Simulate legacy persisted rows with missing/non-positive/boolean distance_km.
    transport = api_client._transport
    db_gen = transport.app.dependency_overrides[get_db]()  # type: ignore[attr-defined]
    session = await anext(db_gen)
    try:
        legacy_patches: list[tuple[str, dict[str, object]]] = [
            (f_missing, {"origin_iata": "TPE", "dest_iata": "PRG"}),
            (f_zero, {"origin_iata": "PRG", "dest_iata": "TPE", "distance_km": 0}),
            (f_none, {"origin_iata": "PRG", "dest_iata": "TPE", "distance_km": None}),
            (f_bool, {"origin_iata": "PRG", "dest_iata": "TPE", "distance_km": True}),
            (f_ukb, {"origin_iata": "TPE", "dest_iata": "UKB"}),
        ]
        for item_id, raw_details in legacy_patches:
            await session.execute(
                update(ItineraryItem)
                .where(ItineraryItem.id == item_id)
                .values(details=raw_details)
            )
        await session.commit()
    finally:
        await db_gen.aclose()

    stats = (
        await api_client.get("/api/v1/stats?year=2025", headers=dev_headers)
    ).json()

    tpe_prg = compute_flight_distance_km("TPE", "PRG")
    tpe_ukb = compute_flight_distance_km("TPE", "UKB")
    assert tpe_prg is not None and tpe_prg > 8500.0
    assert tpe_ukb is not None and 1600.0 <= tpe_ukb <= 1800.0

    expected_km = round(tpe_prg * 4 + tpe_ukb + 2500.5, 2)
    assert stats["flight_count"] == 8
    assert stats["total_flight_distance_km"] == pytest.approx(expected_km, abs=0.02)

    routes = {
        (r["origin_iata"], r["dest_iata"]): r["count"]
        for r in stats["flight_routes"]
    }
    assert routes[("TPE", "PRG")] == 4
    assert routes[("TPE", "UKB")] == 1
    assert routes[("TPE", "NRT")] == 1
    assert ("TPE", "ZZZ") not in routes
    assert ("TPE", "TPE") not in routes
