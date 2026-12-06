"""Integration and unit tests for companion splitting, settlements, and stats."""

from decimal import Decimal
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi import HTTPException
from httpx import AsyncClient

from app.models import ExpenseSplitType, User
from app.schemas.expense import ExpenseCategory, ExpenseCreate, ExpenseUpdate
from app.services.expense_service import ExpenseService
from app.services.split_math import (
    allocate_equal_original,
    allocate_proportional_home,
)


def test_split_math_whole_unit_and_home_remainder() -> None:
    """Whole-unit currencies round to integer units; home cents reconcile strictly."""
    jpy_shares = allocate_equal_original(Decimal("1000"), ["m1", "m2", "m3"], "JPY")
    assert jpy_shares == {
        "m1": Decimal("334.00"),
        "m2": Decimal("333.00"),
        "m3": Decimal("333.00"),
    }
    assert sum(jpy_shares.values()) == Decimal("1000.00")

    usd_shares = allocate_equal_original(Decimal("10.00"), ["m1", "m2", "m3"], "USD")
    assert usd_shares == {
        "m1": Decimal("3.34"),
        "m2": Decimal("3.33"),
        "m3": Decimal("3.33"),
    }
    assert sum(usd_shares.values()) == Decimal("10.00")

    home_alloc = allocate_proportional_home(
        Decimal("215.00"),
        list(jpy_shares.items()),
        Decimal("1000.00"),
    )
    assert sum(home_alloc.values()) == Decimal("215.00")


async def _create_trip(client: AsyncClient, headers: dict[str, str]) -> str:
    resp = await client.post(
        "/api/v1/trips",
        headers=headers,
        json={
            "title": "Osaka Food Run",
            "start_date": "2026-10-01",
            "end_date": "2026-10-03",
            "country_codes": ["JP"],
            "default_currency": "JPY",
        },
    )
    assert resp.status_code == 201
    return str(resp.json()["id"])


@pytest.mark.asyncio
async def test_member_lifecycle_and_delete_guards(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    trip_id = await _create_trip(api_client, dev_headers)

    # First companion auto-seeds the default self member ordered first.
    add_friend = await api_client.post(
        f"/api/v1/trips/{trip_id}/members",
        headers=dev_headers,
        json={"name": "小明"},
    )
    assert add_friend.status_code == 201
    friend_id = add_friend.json()["id"]

    members_resp = await api_client.get(
        f"/api/v1/trips/{trip_id}/members", headers=dev_headers
    )
    assert members_resp.status_code == 200
    members = members_resp.json()
    assert len(members) == 2
    assert members[0]["is_default_self"] is True
    assert members[0]["name"] == "我"
    assert members[1]["id"] == friend_id
    assert members[1]["is_default_self"] is False

    self_id = members[0]["id"]
    rename_resp = await api_client.patch(
        f"/api/v1/members/{friend_id}",
        headers=dev_headers,
        json={"name": "阿明"},
    )
    assert rename_resp.status_code == 200
    assert rename_resp.json()["name"] == "阿明"

    delete_self = await api_client.delete(
        f"/api/v1/members/{self_id}", headers=dev_headers
    )
    assert delete_self.status_code == 400

    # Unused companion can be deleted cleanly.
    delete_unused = await api_client.delete(
        f"/api/v1/members/{friend_id}", headers=dev_headers
    )
    assert delete_unused.status_code == 204


@pytest.mark.asyncio
async def test_equal_exact_splits_validation_and_updates(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    trip_id = await _create_trip(api_client, dev_headers)
    m2 = (
        await api_client.post(
            f"/api/v1/trips/{trip_id}/members",
            headers=dev_headers,
            json={"name": "Alice"},
        )
    ).json()
    m3 = (
        await api_client.post(
            f"/api/v1/trips/{trip_id}/members",
            headers=dev_headers,
            json={"name": "Bob"},
        )
    ).json()
    members = (
        await api_client.get(f"/api/v1/trips/{trip_id}/members", headers=dev_headers)
    ).json()
    me_id = members[0]["id"]

    # EQUAL split allocates whole JPY shares cleanly and sums to amount_home.
    eq_resp = await api_client.post(
        f"/api/v1/trips/{trip_id}/expenses",
        headers=dev_headers,
        json={
            "title": "Izakaya Dinner",
            "category": "FOOD",
            "amount_original": 1000,
            "currency_original": "JPY",
            "exchange_rate": 0.215,
            "paid_by_member_id": me_id,
            "split_type": "EQUAL",
            "splits": [
                {"member_id": me_id},
                {"member_id": m2["id"]},
                {"member_id": m3["id"]},
            ],
        },
    )
    assert eq_resp.status_code == 201
    eq_data = eq_resp.json()
    assert eq_data["split_type"] == "EQUAL"
    assert [s["amount_original"] for s in eq_data["splits"]] == [
        "334.00",
        "333.00",
        "333.00",
    ]
    assert sum(Decimal(s["amount_home"]) for s in eq_data["splits"]) == Decimal(
        eq_data["amount_home"]
    )

    # Referenced member cannot be deleted.
    blocked_del = await api_client.delete(
        f"/api/v1/members/{m2['id']}", headers=dev_headers
    )
    assert blocked_del.status_code == 409

    # Updating amount_original recalculates EQUAL splits without duplicate PK errors.
    patch_eq = await api_client.patch(
        f"/api/v1/expenses/{eq_data['id']}",
        headers=dev_headers,
        json={"amount_original": 1500},
    )
    assert patch_eq.status_code == 200
    assert [s["amount_original"] for s in patch_eq.json()["splits"]] == [
        "500.00",
        "500.00",
        "500.00",
    ]

    # Switching back to PERSONAL clears split rows.
    to_personal = await api_client.patch(
        f"/api/v1/expenses/{eq_data['id']}",
        headers=dev_headers,
        json={"split_type": "PERSONAL"},
    )
    assert to_personal.status_code == 200
    assert to_personal.json()["splits"] == []

    # Mismatched EXACT split is rejected with 400.
    bad_exact = await api_client.post(
        f"/api/v1/trips/{trip_id}/expenses",
        headers=dev_headers,
        json={
            "title": "Broken Split",
            "category": "FOOD",
            "amount_original": 1000,
            "currency_original": "TWD",
            "exchange_rate": 1,
            "paid_by_member_id": me_id,
            "split_type": "EXACT",
            "splits": [
                {"member_id": me_id, "amount_original": 400},
                {"member_id": m2["id"], "amount_original": 500},
            ],
        },
    )
    assert bad_exact.status_code == 400


@pytest.mark.asyncio
async def test_stats_strict_me_only_isolation_and_settlements_cascade(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    trip_id = await _create_trip(api_client, dev_headers)
    companion = (
        await api_client.post(
            f"/api/v1/trips/{trip_id}/members",
            headers=dev_headers,
            json={"name": "小明"},
        )
    ).json()
    members = (
        await api_client.get(f"/api/v1/trips/{trip_id}/members", headers=dev_headers)
    ).json()
    me_id = members[0]["id"]
    friend_id = companion["id"]

    # 1) Legacy/solo personal expense (1000 TWD) -> 100% Me.
    await api_client.post(
        f"/api/v1/trips/{trip_id}/expenses",
        headers=dev_headers,
        json={
            "title": "Solo JR Pass",
            "category": "TRANSIT",
            "amount_original": 1000,
            "currency_original": "TWD",
            "exchange_rate": 1,
            "split_type": "PERSONAL",
        },
    )
    # 2) Companion-paid shared EXACT expense (1200 TWD: Me=400, Friend=800).
    shared_exp = (
        await api_client.post(
            f"/api/v1/trips/{trip_id}/expenses",
            headers=dev_headers,
            json={
                "title": "Yakiniku",
                "category": "FOOD",
                "amount_original": 1200,
                "currency_original": "TWD",
                "exchange_rate": 1,
                "paid_by_member_id": friend_id,
                "split_type": "EXACT",
                "splits": [
                    {"member_id": me_id, "amount_original": 400},
                    {"member_id": friend_id, "amount_original": 800},
                ],
            },
        )
    ).json()
    # 3) Companion-only personal expense (3000 TWD, Shopping) -> 0 for Me.
    await api_client.post(
        f"/api/v1/trips/{trip_id}/expenses",
        headers=dev_headers,
        json={
            "title": "Friend Sneakers",
            "category": "SHOPPING",
            "amount_original": 3000,
            "currency_original": "TWD",
            "exchange_rate": 1,
            "paid_by_member_id": friend_id,
            "split_type": "PERSONAL",
        },
    )

    summary = (
        await api_client.get(f"/api/v1/trips/{trip_id}/expenses", headers=dev_headers)
    ).json()
    assert summary["total_home_amount"] == "5200.00"
    assert summary["my_home_amount"] == "1400.00"

    stats = (await api_client.get("/api/v1/stats", headers=dev_headers)).json()
    assert stats["total_spend_home"] == "1400.00"
    assert stats["trips"][0]["spend_home"] == "1400.00"
    assert stats["spend_by_category"] == {
        "TRANSIT": "1000.00",
        "FOOD": "400.00",
    }

    # Record and undo a settlement.
    invalid_settle = await api_client.post(
        f"/api/v1/trips/{trip_id}/settlements",
        headers=dev_headers,
        json={
            "from_member_id": me_id,
            "to_member_id": me_id,
            "amount_home": 400,
        },
    )
    assert invalid_settle.status_code == 400

    settle = await api_client.post(
        f"/api/v1/trips/{trip_id}/settlements",
        headers=dev_headers,
        json={
            "from_member_id": me_id,
            "to_member_id": friend_id,
            "amount_home": 400,
            "notes": "LINE Pay",
        },
    )
    assert settle.status_code == 201
    settle_id = settle.json()["id"]

    # Deleting split expense cascades splits cleanly; deleting trip cascades everything.
    del_exp = await api_client.delete(
        f"/api/v1/expenses/{shared_exp['id']}", headers=dev_headers
    )
    assert del_exp.status_code == 204
    del_trip = await api_client.delete(
        f"/api/v1/trips/{trip_id}", headers=dev_headers
    )
    assert del_trip.status_code == 204

    check_settle = await api_client.delete(
        f"/api/v1/settlements/{settle_id}", headers=dev_headers
    )
    assert check_settle.status_code == 404


@pytest.mark.asyncio
async def test_expense_service_raises_domain_http_error_when_reload_missing() -> None:
    """Missing post-commit reloads raise HTTPException(500) rather than assert."""
    db = MagicMock()
    db.add = MagicMock()
    db.flush = AsyncMock()
    db.commit = AsyncMock()
    db.scalars = AsyncMock(return_value=MagicMock(all=MagicMock(return_value=[])))
    # First scalar ensures trip ownership; second simulates missing reload row.
    db.scalar = AsyncMock(side_effect=[MagicMock(id="trip-1"), None])

    service = ExpenseService(db)
    user = User(id="u-1", email="u@example.test", home_currency="TWD")
    create_payload = ExpenseCreate(
        title="Ramen",
        category=ExpenseCategory.FOOD,
        amount_original=Decimal("1000"),
        currency_original="JPY",
        exchange_rate=Decimal("0.22"),
        split_type=ExpenseSplitType.PERSONAL,
    )
    with pytest.raises(HTTPException) as create_exc:
        await service.create_expense("trip-1", user, create_payload)
    assert create_exc.value.status_code == 500

    existing_expense = MagicMock(
        id="exp-1",
        trip_id="trip-1",
        trip_day_id=None,
        itinerary_item_id=None,
        currency_original="JPY",
        exchange_rate=Decimal("0.22"),
        amount_original=Decimal("1000"),
        amount_home=Decimal("220.00"),
        split_type=ExpenseSplitType.PERSONAL.value,
        paid_by_member_id=None,
        splits=[],
    )
    db.scalar = AsyncMock(side_effect=[existing_expense, None])
    update_payload = ExpenseUpdate(title="Updated Ramen")
    with pytest.raises(HTTPException) as update_exc:
        await service.update_expense("exp-1", user, update_payload)
    assert update_exc.value.status_code == 500
