"""Integration tests for Trips, DayOptions (Plan A/B), Items, and Share privacy."""

from collections.abc import AsyncGenerator
from datetime import date
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest
from httpx import AsyncClient

from app.schemas.trip import TripUpdate
from app.services.routing import RouteLegResult
from app.services.trip_service import TripService


@pytest.mark.asyncio
async def test_trip_days_plan_a_b_and_items_lifecycle(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    create_resp = await api_client.post(
        "/api/v1/trips",
        headers=dev_headers,
        json={
            "title": "Tokyo & Izu",
            "destination_summary": "Tokyo, Atami",
            "country_codes": ["jp"],
            "start_date": "2026-11-24",
            "end_date": "2026-11-25",
            "default_currency": "jpy",
        },
    )
    assert create_resp.status_code == 201
    trip = create_resp.json()
    assert trip["country_codes"] == ["JP"]
    assert len(trip["days"]) == 2

    day1 = trip["days"][0]
    assert len(day1["options"]) == 1
    plan_a_id = day1["options"][0]["id"]
    assert day1["active_option_id"] == plan_a_id

    # Add a STAY item with a sensitive confirmation_code and private note.
    stay_resp = await api_client.post(
        f"/api/v1/options/{plan_a_id}/items",
        headers=dev_headers,
        json={
            "type": "STAY",
            "title": "Kai Atami Ryokan",
            "start_time": "15:00",
            "notes": "Ask for ocean view",
            "details": {
                "confirmation_code": "SECRET-9921",
                "check_in_time": "15:00",
            },
        },
    )
    assert stay_resp.status_code == 201
    stay_id = stay_resp.json()["id"]

    # Add a LOCAL_TRANSIT connector and reorder them.
    transit_resp = await api_client.post(
        f"/api/v1/options/{plan_a_id}/items",
        headers=dev_headers,
        json={
            "type": "LOCAL_TRANSIT",
            "title": "Walk to Ryokan",
            "details": {"mode": "WALK", "duration_minutes": 8},
        },
    )
    assert transit_resp.status_code == 201
    transit_id = transit_resp.json()["id"]

    reorder_resp = await api_client.post(
        f"/api/v1/options/{plan_a_id}/items/reorder",
        headers=dev_headers,
        json={"item_ids": [transit_id, stay_id]},
    )
    assert reorder_resp.status_code == 200
    reordered_ids = [item["id"] for item in reorder_resp.json()["items"]]
    assert reordered_ids == [transit_id, stay_id]

    # Clone Plan A into Plan B · Rainy with geolocated spots preserves route_segments.
    mock_leg = RouteLegResult(
        distance_km=3.2,
        duration_min=9,
        geometry_polyline="_p~iF~ps|U_ulLnnqC_mqNvxq`@",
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
                "title": "Atami Castle",
                "latitude": 35.087,
                "longitude": 139.077,
            },
        )
        await api_client.post(
            f"/api/v1/options/{plan_a_id}/items",
            headers=dev_headers,
            json={
                "type": "FOOD",
                "title": "Seafood Don",
                "latitude": 35.095,
                "longitude": 139.072,
            },
        )

    clone_resp = await api_client.post(
        f"/api/v1/options/{plan_a_id}/clone",
        headers=dev_headers,
        json={"label": "Plan B · Rainy"},
    )
    assert clone_resp.status_code == 201
    plan_b_id = clone_resp.json()["id"]
    assert len(clone_resp.json()["items"]) == 4
    assert len(clone_resp.json()["route_segments"]) == 1
    assert (
        clone_resp.json()["route_segments"][0]["geometry_polyline"]
        == "_p~iF~ps|U_ulLnnqC_mqNvxq`@"
    )

    switch_resp = await api_client.patch(
        f"/api/v1/days/{day1['id']}/active-option",
        headers=dev_headers,
        json={"day_option_id": plan_b_id},
    )
    assert switch_resp.status_code == 200
    assert switch_resp.json()["active_option_id"] == plan_b_id

    # Public share omits heavy OSRM polylines (editorial curves render client-side).
    share_resp = await api_client.post(
        f"/api/v1/trips/{trip['id']}/shares",
        headers=dev_headers,
        json={"label": "Public Route"},
    )
    assert share_resp.status_code == 201
    pub_trip = (
        await api_client.get(f"/api/v1/public/trips/{share_resp.json()['token']}")
    ).json()
    pub_segments = pub_trip["days"][0]["options"][0]["route_segments"]
    assert pub_segments == []


@pytest.mark.asyncio
async def test_public_share_enforces_visibility_policy(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    trip_resp = await api_client.post(
        "/api/v1/trips",
        headers=dev_headers,
        json={
            "title": "Kyoto Escape",
            "country_codes": ["JP"],
            "start_date": "2026-12-01",
            "end_date": "2026-12-01",
        },
    )
    trip = trip_resp.json()
    day1 = trip["days"][0]
    plan_a_id = day1["active_option_id"]

    flight_resp = await api_client.post(
        f"/api/v1/options/{plan_a_id}/items",
        headers=dev_headers,
        json={
            "type": "FLIGHT",
            "title": "BR132 TPE -> KIX",
            "notes": "Private passport reminder",
            "details": {
                "origin_iata": "TPE",
                "dest_iata": "KIX",
                "booking_ref": "PNR-XYZ123",
            },
        },
    )
    flight_id = flight_resp.json()["id"]
    await api_client.post(
        f"/api/v1/options/{plan_a_id}/items",
        headers=dev_headers,
        json={
            "type": "FLIGHT",
            "title": "JL814 Backup Flight",
            "alternative_for_item_id": flight_id,
        },
    )
    await api_client.post(
        f"/api/v1/days/{day1['id']}/options",
        headers=dev_headers,
        json={"label": "Plan B · Rainy"},
    )

    # Default share hides booking_ref, notes, and backup options/choices.
    share_resp = await api_client.post(
        f"/api/v1/trips/{trip['id']}/shares",
        headers=dev_headers,
        json={"label": "Public Link"},
    )
    assert share_resp.status_code == 201
    share_token = share_resp.json()["token"]

    pub_resp = await api_client.get(f"/api/v1/public/trips/{share_token}")
    assert pub_resp.status_code == 200
    pub_trip = pub_resp.json()
    assert len(pub_trip["days"][0]["options"]) == 1
    assert len(pub_trip["days"][0]["options"][0]["items"]) == 1
    pub_item = pub_trip["days"][0]["options"][0]["items"][0]
    assert pub_item["notes"] is None
    assert "booking_ref" not in pub_item["details"]
    assert pub_item["details"]["origin_iata"] == "TPE"

    # Companion share explicitly exposes booking_ref and backup options/choices.
    companion_resp = await api_client.post(
        f"/api/v1/trips/{trip['id']}/shares",
        headers=dev_headers,
        json={
            "label": "Travel Companion",
            "visibility_policy": {
                "include_booking_refs": True,
                "include_notes": True,
                "include_backup_options": True,
            },
        },
    )
    companion_token = companion_resp.json()["token"]
    comp_pub = (
        await api_client.get(f"/api/v1/public/trips/{companion_token}")
    ).json()
    assert len(comp_pub["days"][0]["options"]) == 2
    assert len(comp_pub["days"][0]["options"][0]["items"]) == 2
    comp_item = comp_pub["days"][0]["options"][0]["items"][0]
    assert comp_item["details"]["booking_ref"] == "PNR-XYZ123"
    assert comp_item["notes"] == "Private passport reminder"


@pytest.mark.asyncio
async def test_day_option_rename_and_delete_guard(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    trip_resp = await api_client.post(
        "/api/v1/trips",
        headers=dev_headers,
        json={
            "title": "Plan Options Guard Test",
            "country_codes": ["JP"],
            "start_date": "2027-04-01",
            "end_date": "2027-04-01",
            "default_currency": "JPY",
        },
    )
    assert trip_resp.status_code == 201
    day = trip_resp.json()["days"][0]
    plan_a_id = day["options"][0]["id"]

    # Deleting the only remaining option must be rejected.
    blocked = await api_client.delete(
        f"/api/v1/options/{plan_a_id}", headers=dev_headers
    )
    assert blocked.status_code == 400

    # Rename Plan A.
    renamed = await api_client.patch(
        f"/api/v1/options/{plan_a_id}",
        headers=dev_headers,
        json={"label": "Sunny Outdoor"},
    )
    assert renamed.status_code == 200
    assert renamed.json()["label"] == "Sunny Outdoor"

    # Add a blank Plan B.
    plan_b_resp = await api_client.post(
        f"/api/v1/days/{day['id']}/options",
        headers=dev_headers,
        json={"label": "Rainy Indoor"},
    )
    assert plan_b_resp.status_code == 201
    plan_b_id = plan_b_resp.json()["id"]
    assert plan_b_resp.json()["items"] == []

    # Deleting the active option (Plan A) succeeds and promotes Plan B as active.
    deleted = await api_client.delete(
        f"/api/v1/options/{plan_a_id}", headers=dev_headers
    )
    assert deleted.status_code == 200
    updated_day = deleted.json()
    assert len(updated_day["options"]) == 1
    assert updated_day["options"][0]["id"] == plan_b_id
    assert updated_day["active_option_id"] == plan_b_id


@pytest.mark.asyncio
async def test_item_rejects_non_http_urls_in_maps_and_attachments(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    trip = (
        await api_client.post(
            "/api/v1/trips",
            headers=dev_headers,
            json={
                "title": "URL Validation Trip",
                "country_codes": ["JP"],
                "start_date": "2027-05-01",
                "end_date": "2027-05-01",
            },
        )
    ).json()
    plan_a_id = trip["days"][0]["active_option_id"]

    bad_maps = await api_client.post(
        f"/api/v1/options/{plan_a_id}/items",
        headers=dev_headers,
        json={
            "type": "SPOT",
            "title": "XSS Spot",
            "google_maps_url": "javascript:alert(1)",
        },
    )
    assert bad_maps.status_code == 422

    bad_att = await api_client.post(
        f"/api/v1/options/{plan_a_id}/items",
        headers=dev_headers,
        json={
            "type": "SPOT",
            "title": "XSS Attachment",
            "details": {
                "attachments": [{"name": "evil", "url": "javascript:alert(1)"}]
            },
        },
    )
    assert bad_att.status_code == 422


@pytest.mark.asyncio
async def test_patch_trip_start_date_shifts_days_and_end_date(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    created = (
        await api_client.post(
            "/api/v1/trips",
            headers=dev_headers,
            json={
                "title": "Hokkaido Roadtrip",
                "country_codes": ["JP"],
                "start_date": "2026-11-24",
                "end_date": "2026-11-26",
            },
        )
    ).json()
    trip_id = created["id"]
    assert [d["date"] for d in created["days"]] == [
        "2026-11-24",
        "2026-11-25",
        "2026-11-26",
    ]

    # Shift forward by 7 days.
    shifted_fwd = await api_client.patch(
        f"/api/v1/trips/{trip_id}",
        headers=dev_headers,
        json={"start_date": "2026-12-01"},
    )
    assert shifted_fwd.status_code == 200
    fwd_trip = shifted_fwd.json()
    assert fwd_trip["start_date"] == "2026-12-01"
    assert fwd_trip["end_date"] == "2026-12-03"
    assert [(d["day_index"], d["date"]) for d in fwd_trip["days"]] == [
        (1, "2026-12-01"),
        (2, "2026-12-02"),
        (3, "2026-12-03"),
    ]

    # Shift backward together with metadata update.
    shifted_back = await api_client.patch(
        f"/api/v1/trips/{trip_id}",
        headers=dev_headers,
        json={"title": "Hokkaido Winter", "start_date": "2026-11-10"},
    )
    assert shifted_back.status_code == 200
    back_trip = shifted_back.json()
    assert back_trip["title"] == "Hokkaido Winter"
    assert back_trip["start_date"] == "2026-11-10"
    assert back_trip["end_date"] == "2026-11-12"
    assert [(d["day_index"], d["date"]) for d in back_trip["days"]] == [
        (1, "2026-11-10"),
        (2, "2026-11-11"),
        (3, "2026-11-12"),
    ]


@pytest.mark.asyncio
async def test_update_trip_start_date_preserves_none_end_date() -> None:
    fake_db = SimpleNamespace(commit=AsyncMock())
    svc = TripService(fake_db)  # type: ignore[arg-type]
    open_ended_trip = SimpleNamespace(
        id="trip-open",
        start_date=date(2026, 11, 1),
        end_date=None,
        days=[
            SimpleNamespace(day_index=1, date=date(2026, 11, 1)),
            SimpleNamespace(day_index=2, date=date(2026, 11, 2)),
        ],
    )
    svc.get_trip_detail = AsyncMock(return_value=open_ended_trip)  # type: ignore[method-assign]

    updated = await svc.update_trip(
        "trip-open",
        "user-1",
        TripUpdate(start_date=date(2026, 11, 5)),
    )
    assert updated.start_date == date(2026, 11, 5)
    assert updated.end_date is None
    assert [d.date for d in updated.days] == [date(2026, 11, 5), date(2026, 11, 6)]


@pytest.mark.asyncio
async def test_delete_day_reindexes_shifts_dates_and_unlinks_expenses(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    created = (
        await api_client.post(
            "/api/v1/trips",
            headers=dev_headers,
            json={
                "title": "Kyushu Three Days",
                "country_codes": ["JP"],
                "start_date": "2026-12-10",
                "end_date": "2026-12-12",
                "default_currency": "JPY",
            },
        )
    ).json()
    trip_id = created["id"]
    day1_id, day2_id, day3_id = (d["id"] for d in created["days"])
    day1_opt = created["days"][0]["active_option_id"]
    day2_opt = created["days"][1]["active_option_id"]

    mock_leg = RouteLegResult(
        distance_km=5.0,
        duration_min=10,
        geometry_polyline="poly",
        is_approx=False,
    )
    with patch(
        "app.services.routing.OsrmRoutingProvider.compute_leg",
        new=AsyncMock(return_value=mock_leg),
    ):
        await api_client.post(
            f"/api/v1/options/{day1_opt}/items",
            headers=dev_headers,
            json={
                "type": "STAY",
                "title": "Hakata Hotel",
                "latitude": 33.5902,
                "longitude": 130.4207,
            },
        )
        day2_item = (
            await api_client.post(
                f"/api/v1/options/{day2_opt}/items",
                headers=dev_headers,
                json={
                    "type": "FOOD",
                    "title": "Ramen Stadium",
                    "latitude": 33.5898,
                    "longitude": 130.4108,
                },
            )
        ).json()

    exp_day2 = (
        await api_client.post(
            f"/api/v1/trips/{trip_id}/expenses",
            headers=dev_headers,
            json={
                "title": "Tonkotsu Ramen",
                "category": "FOOD",
                "amount_original": "1200.00",
                "currency_original": "JPY",
                "exchange_rate": "0.21",
                "trip_day_id": day2_id,
                "itinerary_item_id": day2_item["id"],
            },
        )
    ).json()
    exp_day3 = (
        await api_client.post(
            f"/api/v1/trips/{trip_id}/expenses",
            headers=dev_headers,
            json={
                "title": "Dazaifu Train",
                "category": "TRANSIT",
                "amount_original": "820.00",
                "currency_original": "JPY",
                "exchange_rate": "0.21",
                "trip_day_id": day3_id,
            },
        )
    ).json()

    # Delete middle day (Day 2).
    del_mid = await api_client.delete(
        f"/api/v1/days/{day2_id}", headers=dev_headers
    )
    assert del_mid.status_code == 204

    after_mid = (
        await api_client.get(f"/api/v1/trips/{trip_id}", headers=dev_headers)
    ).json()
    assert after_mid["end_date"] == "2026-12-11"
    assert [(d["id"], d["day_index"], d["date"]) for d in after_mid["days"]] == [
        (day1_id, 1, "2026-12-10"),
        (day3_id, 2, "2026-12-11"),
    ]

    # Expense from Day 2 is preserved with day & item cleared; Day 3 stays linked.
    expenses = (
        await api_client.get(
            f"/api/v1/trips/{trip_id}/expenses", headers=dev_headers
        )
    ).json()["items"]
    by_id = {e["id"]: e for e in expenses}
    assert set(by_id.keys()) == {exp_day2["id"], exp_day3["id"]}
    assert by_id[exp_day2["id"]]["trip_day_id"] is None
    assert by_id[exp_day2["id"]]["itinerary_item_id"] is None
    assert by_id[exp_day3["id"]]["trip_day_id"] == day3_id

    # Delete Day 1 (holding a STAY) and confirm remaining day shifts to Day 1.
    del_first = await api_client.delete(
        f"/api/v1/days/{day1_id}", headers=dev_headers
    )
    assert del_first.status_code == 204

    after_first = (
        await api_client.get(f"/api/v1/trips/{trip_id}", headers=dev_headers)
    ).json()
    assert after_first["end_date"] == "2026-12-10"
    assert [(d["id"], d["day_index"], d["date"]) for d in after_first["days"]] == [
        (day3_id, 1, "2026-12-10"),
    ]

    # Deleting the sole remaining day must return 400.
    blocked = await api_client.delete(
        f"/api/v1/days/{day3_id}", headers=dev_headers
    )
    assert blocked.status_code == 400
    assert "last remaining day" in blocked.json()["detail"].lower()

    # Appending a new day after deletion continues sequentially without conflicts.
    appended = await api_client.post(
        f"/api/v1/trips/{trip_id}/days", headers=dev_headers
    )
    assert appended.status_code == 201
    assert appended.json()["day_index"] == 2
    assert appended.json()["date"] == "2026-12-11"

    # Deleting a non-existent day returns 404.
    missing = await api_client.delete(
        "/api/v1/days/non-existent-day", headers=dev_headers
    )
    assert missing.status_code == 404


@pytest.mark.asyncio
async def test_add_item_chronological_start_time_insertion(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    trip = (
        await api_client.post(
            "/api/v1/trips",
            headers=dev_headers,
            json={
                "title": "Chronological Sort Trip",
                "country_codes": ["JP"],
                "start_date": "2027-01-10",
                "end_date": "2027-01-14",
            },
        )
    ).json()
    opt_earliest = trip["days"][0]["active_option_id"]
    opt_middle = trip["days"][1]["active_option_id"]
    opt_before_untimed = trip["days"][2]["active_option_id"]
    opt_equal = trip["days"][3]["active_option_id"]
    opt_all_untimed = trip["days"][4]["active_option_id"]

    async def _post_item(
        option_id: str, title: str, start_time: str | None = None
    ) -> dict[str, object]:
        payload: dict[str, object] = {"type": "SPOT", "title": title}
        if start_time is not None:
            payload["start_time"] = start_time
        resp = await api_client.post(
            f"/api/v1/options/{option_id}/items",
            headers=dev_headers,
            json=payload,
        )
        assert resp.status_code == 201
        return dict(resp.json())

    # Case 1: Insert 08:30 before [10:00, 14:00].
    await _post_item(opt_earliest, "Morning 10:00", "10:00")
    await _post_item(opt_earliest, "Afternoon 14:00", "14:00")
    early = await _post_item(opt_earliest, "Early 08:30", "08:30")
    assert early["sort_order"] == 0

    # Case 2: Insert 11:30 between [10:00, 14:00, untimed_end].
    await _post_item(opt_middle, "Morning 10:00", "10:00")
    await _post_item(opt_middle, "Afternoon 14:00", "14:00")
    await _post_item(opt_middle, "Untimed End", None)
    mid = await _post_item(opt_middle, "Mid 11:30", "11:30")
    assert mid["sort_order"] == 1

    # Case 3: Insert 18:00 after 14:00 and before untimed_end.
    await _post_item(opt_before_untimed, "Morning 10:00", "10:00")
    await _post_item(opt_before_untimed, "Afternoon 14:00", "14:00")
    await _post_item(opt_before_untimed, "Untimed End", None)
    evening = await _post_item(opt_before_untimed, "Evening 18:00", "18:00")
    assert evening["sort_order"] == 2

    # Case 4: Equal start_time preserves arrival order after existing equal-time items.
    await _post_item(opt_equal, "Ten A", "10:00")
    await _post_item(opt_equal, "Fourteen", "14:00")
    ten_b = await _post_item(opt_equal, "Ten B", "10:00")
    ten_c = await _post_item(opt_equal, "Ten C", "10:00")
    assert ten_b["sort_order"] == 1
    assert ten_c["sort_order"] == 2

    # Case 5: All untimed items append new timed item, then H:MM normalizes cleanly.
    await _post_item(opt_all_untimed, "Untimed A", None)
    await _post_item(opt_all_untimed, "Untimed B", "")
    nine = await _post_item(opt_all_untimed, "Nine", "09:00")
    assert nine["sort_order"] == 2
    eight_thirty = await _post_item(opt_all_untimed, "Eight Thirty", "8:30")
    assert eight_thirty["sort_order"] == 2

    refreshed = (
        await api_client.get(f"/api/v1/trips/{trip['id']}", headers=dev_headers)
    ).json()
    days = refreshed["days"]

    assert [
        (i["title"], i["sort_order"]) for i in days[0]["options"][0]["items"]
    ] == [
        ("Early 08:30", 0),
        ("Morning 10:00", 1),
        ("Afternoon 14:00", 2),
    ]
    assert [
        (i["title"], i["sort_order"]) for i in days[1]["options"][0]["items"]
    ] == [
        ("Morning 10:00", 0),
        ("Mid 11:30", 1),
        ("Afternoon 14:00", 2),
        ("Untimed End", 3),
    ]
    assert [
        (i["title"], i["sort_order"]) for i in days[2]["options"][0]["items"]
    ] == [
        ("Morning 10:00", 0),
        ("Afternoon 14:00", 1),
        ("Evening 18:00", 2),
        ("Untimed End", 3),
    ]
    assert [
        (i["title"], i["sort_order"]) for i in days[3]["options"][0]["items"]
    ] == [
        ("Ten A", 0),
        ("Ten B", 1),
        ("Ten C", 2),
        ("Fourteen", 3),
    ]
    assert [
        (i["title"], i["sort_order"]) for i in days[4]["options"][0]["items"]
    ] == [
        ("Untimed A", 0),
        ("Untimed B", 1),
        ("Eight Thirty", 2),
        ("Nine", 3),
    ]


@pytest.mark.asyncio
async def test_add_item_explicit_sort_order_and_alternatives_preserve_order(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    trip = (
        await api_client.post(
            "/api/v1/trips",
            headers=dev_headers,
            json={
                "title": "Override & Alternative Order Trip",
                "country_codes": ["JP"],
                "start_date": "2027-02-01",
                "end_date": "2027-02-01",
            },
        )
    ).json()
    opt_id = trip["days"][0]["active_option_id"]

    item_10 = (
        await api_client.post(
            f"/api/v1/options/{opt_id}/items",
            headers=dev_headers,
            json={"type": "SPOT", "title": "Ten Spot", "start_time": "10:00"},
        )
    ).json()
    item_14 = (
        await api_client.post(
            f"/api/v1/options/{opt_id}/items",
            headers=dev_headers,
            json={"type": "SPOT", "title": "Fourteen Spot", "start_time": "14:00"},
        )
    ).json()

    # Explicit sort_order overrides chronological auto-sort.
    item_explicit = (
        await api_client.post(
            f"/api/v1/options/{opt_id}/items",
            headers=dev_headers,
            json={
                "type": "SPOT",
                "title": "Explicit End 08:30",
                "start_time": "08:30",
                "sort_order": 2,
            },
        )
    ).json()
    assert item_explicit["sort_order"] == 2

    # Adding a slot alternative must not alter existing primary item order.
    alt = (
        await api_client.post(
            f"/api/v1/options/{opt_id}/items",
            headers=dev_headers,
            json={
                "type": "SPOT",
                "title": "Ten Alt 07:00",
                "start_time": "07:00",
                "alternative_for_item_id": item_10["id"],
            },
        )
    ).json()
    assert alt["sort_order"] == item_10["sort_order"]
    assert alt["is_selected"] is False

    before_insert = (
        await api_client.get(f"/api/v1/trips/{trip['id']}", headers=dev_headers)
    ).json()["days"][0]["options"][0]["items"]
    primary_before = [i for i in before_insert if i["is_selected"]]
    assert [(i["id"], i["sort_order"]) for i in primary_before] == [
        (item_10["id"], 0),
        (item_14["id"], 1),
        (item_explicit["id"], 2),
    ]

    # Inserting 09:00 shifts the entire 10:00 choice group together to sort_order=1.
    item_09 = (
        await api_client.post(
            f"/api/v1/options/{opt_id}/items",
            headers=dev_headers,
            json={"type": "SPOT", "title": "Nine Spot", "start_time": "09:00"},
        )
    ).json()
    assert item_09["sort_order"] == 0

    after_insert = (
        await api_client.get(f"/api/v1/trips/{trip['id']}", headers=dev_headers)
    ).json()["days"][0]["options"][0]["items"]
    sort_by_title = {i["title"]: i["sort_order"] for i in after_insert}
    assert sort_by_title == {
        "Nine Spot": 0,
        "Ten Spot": 1,
        "Ten Alt 07:00": 1,
        "Fourteen Spot": 2,
        "Explicit End 08:30": 3,
    }


@pytest.mark.asyncio
async def test_add_item_middle_insertion_recalculates_routes(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    trip = (
        await api_client.post(
            "/api/v1/trips",
            headers=dev_headers,
            json={
                "title": "Chronological Route Recalc Trip",
                "country_codes": ["JP"],
                "start_date": "2027-03-01",
                "end_date": "2027-03-01",
            },
        )
    ).json()
    opt_id = trip["days"][0]["active_option_id"]

    mock_leg = RouteLegResult(
        distance_km=4.5,
        duration_min=12,
        geometry_polyline="poly",
        is_approx=False,
    )
    with patch(
        "app.services.routing.OsrmRoutingProvider.compute_leg",
        new=AsyncMock(return_value=mock_leg),
    ):
        spot_a = (
            await api_client.post(
                f"/api/v1/options/{opt_id}/items",
                headers=dev_headers,
                json={
                    "type": "SPOT",
                    "title": "Tokyo Tower",
                    "start_time": "10:00",
                    "latitude": 35.65858,
                    "longitude": 139.74543,
                },
            )
        ).json()
        spot_c = (
            await api_client.post(
                f"/api/v1/options/{opt_id}/items",
                headers=dev_headers,
                json={
                    "type": "SPOT",
                    "title": "Senso-ji",
                    "start_time": "16:00",
                    "latitude": 35.71476,
                    "longitude": 139.79665,
                },
            )
        ).json()

        before = (
            await api_client.get(f"/api/v1/trips/{trip['id']}", headers=dev_headers)
        ).json()["days"][0]["options"][0]
        assert [
            (seg["from_item_id"], seg["to_item_id"]) for seg in before["route_segments"]
        ] == [(spot_a["id"], spot_c["id"])]

        spot_b = (
            await api_client.post(
                f"/api/v1/options/{opt_id}/items",
                headers=dev_headers,
                json={
                    "type": "SPOT",
                    "title": "Tokyo Station",
                    "start_time": "12:00",
                    "latitude": 35.68123,
                    "longitude": 139.76712,
                },
            )
        ).json()

    after = (
        await api_client.get(f"/api/v1/trips/{trip['id']}", headers=dev_headers)
    ).json()["days"][0]["options"][0]
    assert [(i["id"], i["sort_order"]) for i in after["items"]] == [
        (spot_a["id"], 0),
        (spot_b["id"], 1),
        (spot_c["id"], 2),
    ]
    assert [
        (seg["from_item_id"], seg["to_item_id"]) for seg in after["route_segments"]
    ] == [
        (spot_a["id"], spot_b["id"]),
        (spot_b["id"], spot_c["id"]),
    ]
    assert after["cached_ground_distance_km"] == 9.0


@pytest.mark.asyncio
async def test_move_item_across_days_syncs_order_choices_expenses_and_blocks_cross_trip(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    trip_resp = await api_client.post(
        "/api/v1/trips",
        headers=dev_headers,
        json={
            "title": "Kyoto Week",
            "destination_summary": "Kyoto",
            "country_codes": ["JP"],
            "start_date": "2026-11-01",
            "end_date": "2026-11-02",
            "default_currency": "JPY",
        },
    )
    assert trip_resp.status_code == 201
    trip = trip_resp.json()
    day1, day2 = trip["days"][0], trip["days"][1]
    opt1 = day1["active_option_id"]
    opt2 = day2["active_option_id"]

    other_trip = (
        await api_client.post(
            "/api/v1/trips",
            headers=dev_headers,
            json={
                "title": "Osaka Side",
                "destination_summary": "Osaka",
                "country_codes": ["JP"],
                "start_date": "2026-12-01",
                "end_date": "2026-12-01",
                "default_currency": "JPY",
            },
        )
    ).json()
    other_opt = other_trip["days"][0]["active_option_id"]

    # Day 1 has a slot with primary + backup alternative.
    primary = (
        await api_client.post(
            f"/api/v1/options/{opt1}/items",
            headers=dev_headers,
            json={"type": "SPOT", "title": "Fushimi Inari", "start_time": "10:00"},
        )
    ).json()
    backup = (
        await api_client.post(
            f"/api/v1/options/{opt1}/items",
            headers=dev_headers,
            json={
                "type": "SPOT",
                "title": "Tofuku-ji",
                "start_time": "10:00",
                "alternative_for_item_id": primary["id"],
            },
        )
    ).json()

    # Day 2 starts with a later-timed item so moving primary inserts before it.
    day2_later = (
        await api_client.post(
            f"/api/v1/options/{opt2}/items",
            headers=dev_headers,
            json={"type": "FOOD", "title": "Nishiki Dinner", "start_time": "18:00"},
        )
    ).json()

    # Expense linked to primary on Day 1.
    exp = (
        await api_client.post(
            f"/api/v1/trips/{trip['id']}/expenses",
            headers=dev_headers,
            json={
                "title": "Omamori",
                "category": "ACTIVITY",
                "amount_original": "800.00",
                "currency_original": "JPY",
                "exchange_rate": "0.21",
                "trip_day_id": day1["id"],
                "itinerary_item_id": primary["id"],
            },
        )
    ).json()
    assert exp["trip_day_id"] == day1["id"]

    # Cross-trip move must be rejected.
    bad_move = await api_client.patch(
        f"/api/v1/items/{primary['id']}/move",
        headers=dev_headers,
        json={"target_option_id": other_opt},
    )
    assert bad_move.status_code == 400

    # Move primary from Day 1 -> Day 2.
    moved_resp = await api_client.patch(
        f"/api/v1/items/{primary['id']}/move",
        headers=dev_headers,
        json={"target_option_id": opt2},
    )
    assert moved_resp.status_code == 200
    moved = moved_resp.json()
    assert moved["day_option_id"] == opt2
    assert moved["choice_group_id"] is None
    assert moved["is_selected"] is True
    assert moved["sort_order"] == 0

    refreshed = (
        await api_client.get(f"/api/v1/trips/{trip['id']}", headers=dev_headers)
    ).json()
    day1_items = refreshed["days"][0]["options"][0]["items"]
    day2_items = refreshed["days"][1]["options"][0]["items"]
    assert [(i["id"], i["is_selected"]) for i in day1_items] == [
        (backup["id"], True)
    ]
    assert [(i["id"], i["sort_order"]) for i in day2_items] == [
        (primary["id"], 0),
        (day2_later["id"], 1),
    ]

    expenses_after = (
        await api_client.get(
            f"/api/v1/trips/{trip['id']}/expenses", headers=dev_headers
        )
    ).json()["items"]
    assert expenses_after[0]["trip_day_id"] == day2["id"]


@pytest.mark.asyncio
async def test_clone_shared_trip_enforces_privacy_auth_and_isolation() -> None:
    from fastapi_core.security.ratelimit import reset_rate_limiters
    from httpx import ASGITransport
    from sqlalchemy.ext.asyncio import (
        AsyncSession,
        async_sessionmaker,
        create_async_engine,
    )

    from app.core.config import Settings, get_settings
    from app.core.database import Base, configure_sqlite_foreign_keys, get_db
    from app.main import create_app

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
        admin_emails="owner@example.test",
        allowed_emails="friend@example.test",
        rate_limit_enabled=True,
    )
    app = create_app(prod_settings)
    app.dependency_overrides[get_db] = _override_db
    app.dependency_overrides[get_settings] = lambda: prod_settings

    tok_map = {
        "owner-tok": {"uid": "uid-owner", "email": "owner@example.test"},
        "friend-tok": {"uid": "uid-friend", "email": "friend@example.test"},
        "stranger-tok": {"uid": "uid-stranger", "email": "stranger@example.test"},
    }
    owner_hdrs = {"Authorization": "Bearer owner-tok"}
    friend_hdrs = {"Authorization": "Bearer friend-tok"}
    stranger_hdrs = {"Authorization": "Bearer stranger-tok"}

    try:
        with (
            patch("app.core.auth._ensure_firebase_initialized"),
            patch(
                "app.core.auth.firebase_auth.verify_id_token",
                side_effect=lambda raw, check_revoked=False: tok_map[raw],
            ),
        ):
            async with AsyncClient(
                transport=ASGITransport(app=app), base_url="http://test"
            ) as client:
                created = (
                    await client.post(
                        "/api/v1/trips",
                        headers=owner_hdrs,
                        json={
                            "title": "Busan Getaway",
                            "destination_summary": "Busan",
                            "country_codes": ["KR"],
                            "start_date": "2026-12-10",
                            "end_date": "2026-12-10",
                            "default_currency": "KRW",
                            "notes": "Private trip-level memo",
                        },
                    )
                ).json()
                trip_id = created["id"]
                day_id = created["days"][0]["id"]
                plan_a_id = created["days"][0]["active_option_id"]

                # Populate Plan A with secrets + choice group + private note.
                stay_item = (
                    await client.post(
                        f"/api/v1/options/{plan_a_id}/items",
                        headers=owner_hdrs,
                        json={
                            "type": "STAY",
                            "title": "SOTA SUITE",
                            "notes": "Owner door pin 1234",
                            "details": {
                                "local_name": "소타스위트 서면",
                                "confirmation_code": "CONF-777",
                                "check_in_time": "15:00",
                                "attachments": [
                                    {"name": "Gmail", "url": "https://mail.google.com/mail/u/0/#all/abc"}
                                ],
                            },
                        },
                    )
                ).json()
                lunch_primary = (
                    await client.post(
                        f"/api/v1/options/{plan_a_id}/items",
                        headers=owner_hdrs,
                        json={
                            "type": "FOOD",
                            "title": "Bujebi",
                            "details": {"local_name": "부제비"},
                        },
                    )
                ).json()
                lunch_alt = (
                    await client.post(
                        f"/api/v1/options/{plan_a_id}/items",
                        headers=owner_hdrs,
                        json={
                            "type": "FOOD",
                            "title": "Outdark Alt",
                            "alternative_for_item_id": lunch_primary["id"],
                        },
                    )
                ).json()
                assert lunch_alt["choice_group_id"] is not None
                source_group_id = lunch_alt["choice_group_id"]

                # Add a backup Plan B option and an expense excluded from clones.
                plan_b = (
                    await client.post(
                        f"/api/v1/days/{day_id}/options",
                        headers=owner_hdrs,
                        json={"label": "Plan B Rainy"},
                    )
                ).json()
                await client.post(
                    f"/api/v1/options/{plan_b['id']}/items",
                    headers=owner_hdrs,
                    json={"type": "SPOT", "title": "Spa Land"},
                )
                await client.post(
                    f"/api/v1/trips/{trip_id}/expenses",
                    headers=owner_hdrs,
                    json={
                        "title": "Flight ticket",
                        "category": "FLIGHT",
                        "amount_original": "9500",
                        "currency_original": "TWD",
                        "exchange_rate": "1.0",
                        "trip_day_id": day_id,
                    },
                )

                # Share 1: strict privacy (hide refs, notes, and backups).
                strict_share = (
                    await client.post(
                        f"/api/v1/trips/{trip_id}/shares",
                        headers=owner_hdrs,
                        json={
                            "label": "Public strict",
                            "visibility_policy": {
                                "include_booking_refs": False,
                                "include_notes": False,
                                "include_expenses": False,
                                "include_backup_options": False,
                            },
                        },
                    )
                ).json()

                # Unauthenticated and uninvited users cannot clone.
                assert (
                    await client.post(f"/api/v1/shares/{strict_share['token']}/clone")
                ).status_code == 401
                assert (
                    await client.post(
                        f"/api/v1/shares/{strict_share['token']}/clone",
                        headers=stranger_hdrs,
                    )
                ).status_code == 403

                # Friend clones strict share -> sanitized copy owned by friend.
                strict_clone_resp = await client.post(
                    f"/api/v1/shares/{strict_share['token']}/clone",
                    headers=friend_hdrs,
                )
                assert strict_clone_resp.status_code == 201
                strict_clone = strict_clone_resp.json()
                assert strict_clone["id"] != trip_id
                assert strict_clone["notes"] is None
                assert len(strict_clone["days"]) == 1
                strict_day = strict_clone["days"][0]
                assert len(strict_day["options"]) == 1
                strict_items = strict_day["options"][0]["items"]
                assert [i["title"] for i in strict_items] == ["SOTA SUITE", "Bujebi"]
                assert strict_items[0]["notes"] is None
                assert strict_items[0]["details"] == {
                    "local_name": "소타스위트 서면",
                    "check_in_time": "15:00",
                }
                # Filtered alternative leaves one item -> clear orphan group ID.
                assert strict_items[1]["choice_group_id"] is None
                assert strict_items[0]["id"] != stay_item["id"]

                # Anti-IDOR: owner cannot read clone, and expenses are not copied.
                assert (
                    await client.get(
                        f"/api/v1/trips/{strict_clone['id']}", headers=owner_hdrs
                    )
                ).status_code == 404
                friend_expenses = (
                    await client.get(
                        f"/api/v1/trips/{strict_clone['id']}/expenses",
                        headers=friend_hdrs,
                    )
                ).json()["items"]
                assert friend_expenses == []

                # Share 2: notes and backups included, refs still hidden.
                full_share = (
                    await client.post(
                        f"/api/v1/trips/{trip_id}/shares",
                        headers=owner_hdrs,
                        json={
                            "label": "Friend full",
                            "visibility_policy": {
                                "include_booking_refs": False,
                                "include_notes": True,
                                "include_expenses": False,
                                "include_backup_options": True,
                            },
                        },
                    )
                ).json()
                full_clone = (
                    await client.post(
                        f"/api/v1/shares/{full_share['token']}/clone",
                        headers=friend_hdrs,
                    )
                ).json()
                assert full_clone["notes"] == "Private trip-level memo"
                full_day = full_clone["days"][0]
                assert len(full_day["options"]) == 2
                cloned_plan_a, cloned_plan_b = full_day["options"]
                assert full_day["active_option_id"] == cloned_plan_a["id"]
                assert cloned_plan_b["items"][0]["title"] == "Spa Land"
                cloned_lunch = cloned_plan_a["items"][1]
                cloned_alt = cloned_plan_a["items"][2]
                assert cloned_lunch["choice_group_id"] is not None
                assert cloned_lunch["choice_group_id"] != source_group_id
                assert cloned_alt["choice_group_id"] == cloned_lunch["choice_group_id"]
                assert cloned_alt["is_selected"] is False

                # Revoking share immediately returns 404 on subsequent clone attempts.
                del_resp = await client.delete(
                    f"/api/v1/trips/{trip_id}/shares/{full_share['id']}",
                    headers=owner_hdrs,
                )
                assert del_resp.status_code == 204
                assert (
                    await client.post(
                        f"/api/v1/shares/{full_share['token']}/clone",
                        headers=friend_hdrs,
                    )
                ).status_code == 404
    finally:
        reset_rate_limiters()
        await engine.dispose()


@pytest.mark.asyncio
async def test_public_share_rejects_unknown_revoked_and_expired_tokens(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    trip = (
        await api_client.post(
            "/api/v1/trips",
            headers=dev_headers,
            json={
                "title": "Expiry & Revocation Trip",
                "country_codes": ["JP"],
                "start_date": "2026-12-05",
                "end_date": "2026-12-05",
            },
        )
    ).json()
    trip_id = trip["id"]

    # Unknown token returns 404 with no-store cache directive.
    unknown_resp = await api_client.get("/api/v1/public/trips/non-existent-share-token")
    assert unknown_resp.status_code == 404
    assert unknown_resp.json()["detail"] == "Share link not found or revoked"
    assert unknown_resp.headers["Cache-Control"] == "no-store"

    # Soft-revoked token returns 404.
    revokable = (
        await api_client.post(
            f"/api/v1/trips/{trip_id}/shares",
            headers=dev_headers,
            json={"label": "To Revoke"},
        )
    ).json()
    revoke_resp = await api_client.delete(
        f"/api/v1/trips/{trip_id}/shares/{revokable['id']}",
        headers=dev_headers,
    )
    assert revoke_resp.status_code == 204
    revoked_get = await api_client.get(f"/api/v1/public/trips/{revokable['token']}")
    assert revoked_get.status_code == 404
    assert revoked_get.json()["detail"] == "Share link not found or revoked"

    # Timezone-aware past expires_at returns 404 for both public GET and clone.
    expired_aware = (
        await api_client.post(
            f"/api/v1/trips/{trip_id}/shares",
            headers=dev_headers,
            json={"label": "Expired Aware", "expires_at": "2020-01-01T00:00:00Z"},
        )
    ).json()
    expired_aware_get = await api_client.get(
        f"/api/v1/public/trips/{expired_aware['token']}"
    )
    assert expired_aware_get.status_code == 404
    assert expired_aware_get.json()["detail"] == "Share link has expired"
    expired_clone = await api_client.post(
        f"/api/v1/shares/{expired_aware['token']}/clone",
        headers=dev_headers,
    )
    assert expired_clone.status_code == 404

    # Naive UTC past expires_at is normalized as UTC and rejected with 404.
    expired_naive = (
        await api_client.post(
            f"/api/v1/trips/{trip_id}/shares",
            headers=dev_headers,
            json={"label": "Expired Naive", "expires_at": "2020-01-01T00:00:00"},
        )
    ).json()
    expired_naive_get = await api_client.get(
        f"/api/v1/public/trips/{expired_naive['token']}"
    )
    assert expired_naive_get.status_code == 404
    assert expired_naive_get.json()["detail"] == "Share link has expired"

    # Future expires_at remains accessible.
    active_future = (
        await api_client.post(
            f"/api/v1/trips/{trip_id}/shares",
            headers=dev_headers,
            json={"label": "Future Share", "expires_at": "2099-01-01T00:00:00Z"},
        )
    ).json()
    future_get = await api_client.get(f"/api/v1/public/trips/{active_future['token']}")
    assert future_get.status_code == 200
    assert future_get.headers["Cache-Control"] == "no-store"


@pytest.mark.asyncio
async def test_trip_share_crud_enforces_auth_pat_scopes_and_anti_idor() -> None:
    from fastapi_core.security.ratelimit import reset_rate_limiters
    from httpx import ASGITransport
    from sqlalchemy.ext.asyncio import (
        AsyncSession,
        async_sessionmaker,
        create_async_engine,
    )

    from app.core.config import Settings, get_settings
    from app.core.database import Base, configure_sqlite_foreign_keys, get_db
    from app.main import create_app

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
        admin_emails="owner@example.test",
        allowed_emails="friend@example.test",
        rate_limit_enabled=False,
    )
    app = create_app(prod_settings)
    app.dependency_overrides[get_db] = _override_db
    app.dependency_overrides[get_settings] = lambda: prod_settings

    tok_map = {
        "owner-tok": {"uid": "uid-owner", "email": "owner@example.test"},
        "friend-tok": {"uid": "uid-friend", "email": "friend@example.test"},
        "stranger-tok": {"uid": "uid-stranger", "email": "stranger@example.test"},
    }
    owner_hdrs = {"Authorization": "Bearer owner-tok"}
    friend_hdrs = {"Authorization": "Bearer friend-tok"}
    stranger_hdrs = {"Authorization": "Bearer stranger-tok"}

    try:
        with (
            patch("app.core.auth._ensure_firebase_initialized"),
            patch(
                "app.core.auth.firebase_auth.verify_id_token",
                side_effect=lambda raw, check_revoked=False: tok_map[raw],
            ),
        ):
            async with AsyncClient(
                transport=ASGITransport(app=app), base_url="http://test"
            ) as client:
                trip = (
                    await client.post(
                        "/api/v1/trips",
                        headers=owner_hdrs,
                        json={
                            "title": "Share Auth & IDOR Trip",
                            "country_codes": ["JP"],
                            "start_date": "2026-12-10",
                            "end_date": "2026-12-10",
                        },
                    )
                ).json()
                trip_id = trip["id"]
                share = (
                    await client.post(
                        f"/api/v1/trips/{trip_id}/shares",
                        headers=owner_hdrs,
                        json={"label": "Owner Share"},
                    )
                ).json()
                share_id = share["id"]
                share_token = share["token"]

                # Mint PATs with narrow scopes to verify share CRUD & clone scope gates.
                stats_pat = (
                    await client.post(
                        "/api/v1/tokens",
                        headers=owner_hdrs,
                        json={"name": "Stats Only", "scopes": ["stats:read"]},
                    )
                ).json()["plaintext_token"]
                read_pat = (
                    await client.post(
                        "/api/v1/tokens",
                        headers=owner_hdrs,
                        json={"name": "Trips Read Only", "scopes": ["trips:read"]},
                    )
                ).json()["plaintext_token"]
                stats_pat_hdrs = {"Authorization": f"Bearer {stats_pat}"}
                read_pat_hdrs = {"Authorization": f"Bearer {read_pat}"}

                # 1. Unauthenticated callers receive 401 across share management CRUD.
                assert (
                    await client.get(f"/api/v1/trips/{trip_id}/shares")
                ).status_code == 401
                assert (
                    await client.post(
                        f"/api/v1/trips/{trip_id}/shares",
                        json={"label": "Anon"},
                    )
                ).status_code == 401
                assert (
                    await client.delete(f"/api/v1/trips/{trip_id}/shares/{share_id}")
                ).status_code == 401

                # 2. Uninvited USER callers receive 403 across share management CRUD.
                assert (
                    await client.get(
                        f"/api/v1/trips/{trip_id}/shares", headers=stranger_hdrs
                    )
                ).status_code == 403
                assert (
                    await client.post(
                        f"/api/v1/trips/{trip_id}/shares",
                        headers=stranger_hdrs,
                        json={"label": "Uninvited"},
                    )
                ).status_code == 403
                assert (
                    await client.delete(
                        f"/api/v1/trips/{trip_id}/shares/{share_id}",
                        headers=stranger_hdrs,
                    )
                ).status_code == 403

                # 3. Under-scoped PATs get 403; trips:read allows GET only.
                assert (
                    await client.get(
                        f"/api/v1/trips/{trip_id}/shares", headers=stats_pat_hdrs
                    )
                ).status_code == 403
                assert (
                    await client.get(
                        f"/api/v1/trips/{trip_id}/shares", headers=read_pat_hdrs
                    )
                ).status_code == 200
                assert (
                    await client.post(
                        f"/api/v1/trips/{trip_id}/shares",
                        headers=read_pat_hdrs,
                        json={"label": "ReadOnly PAT"},
                    )
                ).status_code == 403
                assert (
                    await client.delete(
                        f"/api/v1/trips/{trip_id}/shares/{share_id}",
                        headers=read_pat_hdrs,
                    )
                ).status_code == 403
                assert (
                    await client.post(
                        f"/api/v1/shares/{share_token}/clone",
                        headers=read_pat_hdrs,
                    )
                ).status_code == 403

                # 4. Cross-user anti-IDOR: another member gets 404 on non-owned shares.
                assert (
                    await client.get(
                        f"/api/v1/trips/{trip_id}/shares", headers=friend_hdrs
                    )
                ).status_code == 404
                assert (
                    await client.post(
                        f"/api/v1/trips/{trip_id}/shares",
                        headers=friend_hdrs,
                        json={"label": "Hijack"},
                    )
                ).status_code == 404
                assert (
                    await client.delete(
                        f"/api/v1/trips/{trip_id}/shares/{share_id}",
                        headers=friend_hdrs,
                    )
                ).status_code == 404
    finally:
        reset_rate_limiters()
        await engine.dispose()


@pytest.mark.asyncio
async def test_patch_item_merges_details_validates_type_switch_and_regeocodes_flights(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    """TI-BUG-01 / T-22: PATCH merges details, checks type switches, and re-geocodes."""
    trip = (
        await api_client.post(
            "/api/v1/trips",
            headers=dev_headers,
            json={
                "title": "Item Patch Hardening Trip",
                "country_codes": ["JP"],
                "start_date": "2027-06-01",
                "end_date": "2027-06-01",
            },
        )
    ).json()
    opt_id = trip["days"][0]["active_option_id"]

    # 1. Partial PATCH merges details and treats explicit null values as key deletions.
    transit = (
        await api_client.post(
            f"/api/v1/options/{opt_id}/items",
            headers=dev_headers,
            json={
                "type": "RESERVED_TRANSIT",
                "title": "Nozomi 21",
                "details": {
                    "operator": "JR Central",
                    "line_or_train_no": "Nozomi 21",
                    "car_number": "7",
                    "seat": "12E",
                    "custom_mcp_tag": "green-car",
                },
            },
        )
    ).json()

    merged_resp = await api_client.patch(
        f"/api/v1/items/{transit['id']}",
        headers=dev_headers,
        json={"details": {"seat": "14A", "car_number": None}},
    )
    assert merged_resp.status_code == 200
    assert merged_resp.json()["details"] == {
        "operator": "JR Central",
        "line_or_train_no": "Nozomi 21",
        "seat": "14A",
        "custom_mcp_tag": "green-car",
    }

    # 2. Switching type without details re-validates existing details against new type.
    spot_bad_duration = (
        await api_client.post(
            f"/api/v1/options/{opt_id}/items",
            headers=dev_headers,
            json={
                "type": "SPOT",
                "title": "Draft Connector",
                "details": {"duration_minutes": "twenty"},
            },
        )
    ).json()
    invalid_switch = await api_client.patch(
        f"/api/v1/items/{spot_bad_duration['id']}",
        headers=dev_headers,
        json={"type": "LOCAL_TRANSIT"},
    )
    assert invalid_switch.status_code == 422

    # 3. Switching type without details to FLIGHT enriches distance & geocodes.
    spot_flight_seed = (
        await api_client.post(
            f"/api/v1/options/{opt_id}/items",
            headers=dev_headers,
            json={
                "type": "SPOT",
                "title": "JL96 TPE -> HND",
                "details": {"origin_iata": "tpe", "dest_iata": "hnd"},
            },
        )
    ).json()
    assert spot_flight_seed["latitude"] is None
    switched_flight_resp = await api_client.patch(
        f"/api/v1/items/{spot_flight_seed['id']}",
        headers=dev_headers,
        json={"type": "FLIGHT"},
    )
    assert switched_flight_resp.status_code == 200
    switched_flight = switched_flight_resp.json()
    assert switched_flight["details"]["origin_iata"] == "TPE"
    assert switched_flight["details"]["dest_iata"] == "HND"
    assert switched_flight["details"]["distance_km"] > 2000
    assert switched_flight["details"]["airport_role"] == "ARRIVAL"
    assert switched_flight["latitude"] is not None
    assert switched_flight["longitude"] is not None
    hnd_lat = switched_flight["latitude"]
    nrt_check_dist = switched_flight["details"]["distance_km"]

    # 4. Editing dest_iata on FLIGHT recomputes distance and re-geocodes airport coords.
    regeocoded_resp = await api_client.patch(
        f"/api/v1/items/{switched_flight['id']}",
        headers=dev_headers,
        json={
            "latitude": None,
            "longitude": None,
            "details": {"dest_iata": "KIX", "origin_terminal": "2"},
        },
    )
    assert regeocoded_resp.status_code == 200
    regeocoded = regeocoded_resp.json()
    assert regeocoded["details"]["origin_iata"] == "TPE"
    assert regeocoded["details"]["dest_iata"] == "KIX"
    assert regeocoded["details"]["origin_terminal"] == "2"
    assert regeocoded["details"]["distance_km"] != nrt_check_dist
    assert regeocoded["latitude"] is not None
    assert abs(regeocoded["latitude"] - hnd_lat) > 0.5

    # Flipping direction to KIX -> TPE updates inferred airport_role to DEPARTURE.
    return_leg_resp = await api_client.patch(
        f"/api/v1/items/{switched_flight['id']}",
        headers=dev_headers,
        json={"details": {"origin_iata": "KIX", "dest_iata": "TPE"}},
    )
    assert return_leg_resp.status_code == 200
    assert return_leg_resp.json()["details"]["airport_role"] == "DEPARTURE"

    # Switching FLIGHT -> SPOT drops flight-only typed keys and keeps shared keys.
    to_spot_resp = await api_client.patch(
        f"/api/v1/items/{switched_flight['id']}",
        headers=dev_headers,
        json={"type": "SPOT", "details": {"local_name": "関西空港展望ホール"}},
    )
    assert to_spot_resp.status_code == 200
    spot_details = to_spot_resp.json()["details"]
    assert spot_details == {"local_name": "関西空港展望ホール"}


@pytest.mark.asyncio
async def test_option_blank_labels_and_reorder_duplicate_or_mismatched_ids_rejected(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    """TI-BUG-03 / T-24 / T-29: Reject blank labels, missing anchors, bad reorders."""
    trip = (
        await api_client.post(
            "/api/v1/trips",
            headers=dev_headers,
            json={
                "title": "Option & Reorder Guard Trip",
                "country_codes": ["JP"],
                "start_date": "2027-07-01",
                "end_date": "2027-07-02",
            },
        )
    ).json()
    day1_id = trip["days"][0]["id"]
    opt1_id = trip["days"][0]["active_option_id"]
    opt2_id = trip["days"][1]["active_option_id"]

    # Blank / whitespace-only option labels fail closed with 422 on create/clone/patch.
    for blank in ("", "   ", "\t\n"):
        assert (
            await api_client.post(
                f"/api/v1/days/{day1_id}/options",
                headers=dev_headers,
                json={"label": blank},
            )
        ).status_code == 422
        assert (
            await api_client.post(
                f"/api/v1/options/{opt1_id}/clone",
                headers=dev_headers,
                json={"label": blank},
            )
        ).status_code == 422
        assert (
            await api_client.patch(
                f"/api/v1/options/{opt1_id}",
                headers=dev_headers,
                json={"label": blank},
            )
        ).status_code == 422

    # Surrounding whitespace is trimmed on valid labels.
    trimmed = await api_client.patch(
        f"/api/v1/options/{opt1_id}",
        headers=dev_headers,
        json={"label": "  Plan A · Trimmed  "},
    )
    assert trimmed.status_code == 200
    assert trimmed.json()["label"] == "Plan A · Trimmed"

    item_a = (
        await api_client.post(
            f"/api/v1/options/{opt1_id}/items",
            headers=dev_headers,
            json={"type": "SPOT", "title": "Spot A"},
        )
    ).json()
    item_b = (
        await api_client.post(
            f"/api/v1/options/{opt1_id}/items",
            headers=dev_headers,
            json={"type": "SPOT", "title": "Spot B"},
        )
    ).json()
    other_opt_item = (
        await api_client.post(
            f"/api/v1/options/{opt2_id}/items",
            headers=dev_headers,
            json={"type": "SPOT", "title": "Day 2 Spot"},
        )
    ).json()

    # T-29: alternative_for_item_id referencing missing or foreign item returns 404.
    for bad_anchor_id in ("missing-item-id", other_opt_item["id"]):
        bad_alt = await api_client.post(
            f"/api/v1/options/{opt1_id}/items",
            headers=dev_headers,
            json={
                "type": "SPOT",
                "title": "Orphan Alt",
                "alternative_for_item_id": bad_anchor_id,
            },
        )
        assert bad_alt.status_code == 404

    # TI-BUG-03 / T-24 / T-29: duplicate, partial, and foreign item_ids return 400.
    for bad_order in (
        [item_a["id"], item_a["id"], item_b["id"]],
        [item_a["id"], item_a["id"]],
        [item_a["id"]],
        [item_a["id"], other_opt_item["id"]],
    ):
        bad_reorder = await api_client.post(
            f"/api/v1/options/{opt1_id}/items/reorder",
            headers=dev_headers,
            json={"item_ids": bad_order},
        )
        assert bad_reorder.status_code == 400

    # Verify original sort_order was not mutated by rejected reorder payloads.
    unchanged = (
        await api_client.get(f"/api/v1/trips/{trip['id']}", headers=dev_headers)
    ).json()["days"][0]["options"][0]["items"]
    assert [(i["id"], i["sort_order"]) for i in unchanged] == [
        (item_a["id"], 0),
        (item_b["id"], 1),
    ]


@pytest.mark.asyncio
async def test_trip_date_bounds_append_day_cap_and_concurrency_conflict(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    """T-28: Reject invalid date spans (422), >61-day append (400), and race (409)."""
    from sqlalchemy.exc import IntegrityError

    # end_date < start_date -> 422.
    inverted = await api_client.post(
        "/api/v1/trips",
        headers=dev_headers,
        json={
            "title": "Inverted Dates",
            "country_codes": ["JP"],
            "start_date": "2027-05-10",
            "end_date": "2027-05-09",
        },
    )
    assert inverted.status_code == 422

    # 62-day span ((end - start).days == 61 > MAX_TRIP_DATE_SPAN_DAYS) -> 422.
    too_long = await api_client.post(
        "/api/v1/trips",
        headers=dev_headers,
        json={
            "title": "62 Days",
            "country_codes": ["JP"],
            "start_date": "2027-05-01",
            "end_date": "2027-07-01",
        },
    )
    assert too_long.status_code == 422

    # Exact 61-day ceiling succeeds; append_day rejects day 62 with 400.
    max_trip_resp = await api_client.post(
        "/api/v1/trips",
        headers=dev_headers,
        json={
            "title": "61 Days Max",
            "country_codes": ["JP"],
            "start_date": "2027-05-01",
            "end_date": "2027-06-30",
        },
    )
    assert max_trip_resp.status_code == 201
    max_trip = max_trip_resp.json()
    assert len(max_trip["days"]) == 61

    over_cap = await api_client.post(
        f"/api/v1/trips/{max_trip['id']}/days",
        headers=dev_headers,
    )
    assert over_cap.status_code == 400
    assert "61 days" in over_cap.json()["detail"]

    # Concurrent uq_trip_days_trip_day_index IntegrityError maps to 409 and rolls back.
    fake_db = SimpleNamespace(
        add=lambda _obj: None,
        flush=AsyncMock(side_effect=IntegrityError("INSERT", {}, Exception("dup"))),
        rollback=AsyncMock(),
        commit=AsyncMock(),
    )
    svc = TripService(fake_db)  # type: ignore[arg-type]
    svc.get_trip_detail = AsyncMock(  # type: ignore[method-assign]
        return_value=SimpleNamespace(
            id="trip-race",
            start_date=date(2027, 5, 1),
            end_date=date(2027, 5, 1),
            days=[SimpleNamespace(day_index=1, date=date(2027, 5, 1))],
        )
    )
    from fastapi import HTTPException

    with pytest.raises(HTTPException) as exc_info:
        await svc.append_day("trip-race", "user-1")
    assert exc_info.value.status_code == 409
    fake_db.rollback.assert_awaited_once()


@pytest.mark.asyncio
async def test_direct_trip_routes_enforce_auth_scopes_and_anti_idor() -> None:
    """T-26: Unauth 401, USER 403, under-scoped PAT 403, and cross-user 404."""
    from fastapi_core.security.ratelimit import reset_rate_limiters
    from httpx import ASGITransport
    from sqlalchemy.ext.asyncio import (
        AsyncSession,
        async_sessionmaker,
        create_async_engine,
    )

    from app.core.config import Settings, get_settings
    from app.core.database import Base, configure_sqlite_foreign_keys, get_db
    from app.main import create_app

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
        admin_emails="owner@example.test",
        allowed_emails="friend@example.test",
        rate_limit_enabled=False,
    )
    app = create_app(prod_settings)
    app.dependency_overrides[get_db] = _override_db
    app.dependency_overrides[get_settings] = lambda: prod_settings

    tok_map = {
        "owner-tok": {"uid": "uid-owner", "email": "owner@example.test"},
        "friend-tok": {"uid": "uid-friend", "email": "friend@example.test"},
        "stranger-tok": {"uid": "uid-stranger", "email": "stranger@example.test"},
    }
    owner_hdrs = {"Authorization": "Bearer owner-tok"}
    friend_hdrs = {"Authorization": "Bearer friend-tok"}
    stranger_hdrs = {"Authorization": "Bearer stranger-tok"}

    try:
        with (
            patch("app.core.auth._ensure_firebase_initialized"),
            patch(
                "app.core.auth.firebase_auth.verify_id_token",
                side_effect=lambda raw, check_revoked=False: tok_map[raw],
            ),
        ):
            async with AsyncClient(
                transport=ASGITransport(app=app), base_url="http://test"
            ) as client:
                trip = (
                    await client.post(
                        "/api/v1/trips",
                        headers=owner_hdrs,
                        json={
                            "title": "Owner Private Trip",
                            "country_codes": ["JP"],
                            "start_date": "2027-08-01",
                            "end_date": "2027-08-02",
                        },
                    )
                ).json()
                trip_id = trip["id"]
                day1_id = trip["days"][0]["id"]
                opt1_id = trip["days"][0]["active_option_id"]
                opt2_id = trip["days"][1]["active_option_id"]

                opt_b = (
                    await client.post(
                        f"/api/v1/days/{day1_id}/options",
                        headers=owner_hdrs,
                        json={"label": "Plan B"},
                    )
                ).json()
                opt_b_id = opt_b["id"]

                item = (
                    await client.post(
                        f"/api/v1/options/{opt1_id}/items",
                        headers=owner_hdrs,
                        json={"type": "SPOT", "title": "Owner Secret Spot"},
                    )
                ).json()
                item_id = item["id"]

                friend_trip = (
                    await client.post(
                        "/api/v1/trips",
                        headers=friend_hdrs,
                        json={
                            "title": "Friend Trip",
                            "country_codes": ["JP"],
                            "start_date": "2027-09-01",
                            "end_date": "2027-09-01",
                        },
                    )
                ).json()
                friend_opt_id = friend_trip["days"][0]["active_option_id"]

                read_pat = (
                    await client.post(
                        "/api/v1/tokens",
                        headers=owner_hdrs,
                        json={"name": "Read Trips Only", "scopes": ["trips:read"]},
                    )
                ).json()["plaintext_token"]
                stats_pat = (
                    await client.post(
                        "/api/v1/tokens",
                        headers=owner_hdrs,
                        json={"name": "Stats Only", "scopes": ["stats:read"]},
                    )
                ).json()["plaintext_token"]
                read_pat_hdrs = {"Authorization": f"Bearer {read_pat}"}
                stats_pat_hdrs = {"Authorization": f"Bearer {stats_pat}"}

                read_calls = [
                    ("GET", "/api/v1/trips", None),
                    ("GET", f"/api/v1/trips/{trip_id}", None),
                ]
                write_calls: list[tuple[str, str, dict[str, object] | None]] = [
                    (
                        "POST",
                        "/api/v1/trips",
                        {
                            "title": "New",
                            "country_codes": ["JP"],
                            "start_date": "2027-08-01",
                            "end_date": "2027-08-01",
                        },
                    ),
                    ("PATCH", f"/api/v1/trips/{trip_id}", {"title": "Hijack"}),
                    ("DELETE", f"/api/v1/trips/{trip_id}", None),
                    ("POST", f"/api/v1/trips/{trip_id}/days", None),
                    ("PATCH", f"/api/v1/days/{day1_id}", {"title": "Hijack Day"}),
                    ("DELETE", f"/api/v1/days/{day1_id}", None),
                    (
                        "PATCH",
                        f"/api/v1/days/{day1_id}/active-option",
                        {"day_option_id": opt_b_id},
                    ),
                    ("POST", f"/api/v1/days/{day1_id}/options", {"label": "Plan C"}),
                    ("POST", f"/api/v1/options/{opt1_id}/clone", {"label": "Clone"}),
                    ("PATCH", f"/api/v1/options/{opt1_id}", {"label": "Renamed"}),
                    ("DELETE", f"/api/v1/options/{opt_b_id}", None),
                    (
                        "POST",
                        f"/api/v1/options/{opt1_id}/items",
                        {"type": "SPOT", "title": "Injected"},
                    ),
                    ("PATCH", f"/api/v1/items/{item_id}", {"title": "Edited"}),
                    ("PATCH", f"/api/v1/items/{item_id}/select", None),
                    (
                        "PATCH",
                        f"/api/v1/items/{item_id}/move",
                        {"target_option_id": opt2_id},
                    ),
                    ("DELETE", f"/api/v1/items/{item_id}", None),
                    (
                        "POST",
                        f"/api/v1/options/{opt1_id}/items/reorder",
                        {"item_ids": [item_id]},
                    ),
                    ("POST", f"/api/v1/options/{opt1_id}/recalculate-route", None),
                ]

                # 1. Unauthenticated -> 401; uninvited USER -> 403 across all routes.
                for method, url, body in [*read_calls, *write_calls]:
                    unauth_resp = await client.request(method, url, json=body)
                    assert unauth_resp.status_code == 401, (method, url)
                    user_resp = await client.request(
                        method, url, headers=stranger_hdrs, json=body
                    )
                    assert user_resp.status_code == 403, (method, url)

                # 2. PAT scopes: stats:read -> 403; trips:read -> 200 reads, 403 writes.
                for method, url, body in read_calls:
                    assert (
                        await client.request(
                            method, url, headers=stats_pat_hdrs, json=body
                        )
                    ).status_code == 403, (method, url)
                    assert (
                        await client.request(
                            method, url, headers=read_pat_hdrs, json=body
                        )
                    ).status_code == 200, (method, url)

                for method, url, body in write_calls:
                    assert (
                        await client.request(
                            method, url, headers=read_pat_hdrs, json=body
                        )
                    ).status_code == 403, (method, url)

                # 3. Cross-user anti-IDOR: friend gets 404 on every owner resource.
                idor_calls = [
                    ("GET", f"/api/v1/trips/{trip_id}", None),
                    *(call for call in write_calls if call[1] != "/api/v1/trips"),
                    (
                        "PATCH",
                        f"/api/v1/items/{item_id}/move",
                        {"target_option_id": friend_opt_id},
                    ),
                ]
                for method, url, body in idor_calls:
                    idor_resp = await client.request(
                        method, url, headers=friend_hdrs, json=body
                    )
                    assert idor_resp.status_code == 404, (method, url)
    finally:
        reset_rate_limiters()
        await engine.dispose()
