"""Integration and unit tests for companion splitting, settlements, and stats."""

from collections.abc import AsyncGenerator
from decimal import Decimal
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi import HTTPException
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
from app.models import ExpenseSplitType, User
from app.schemas.expense import (
    ExpenseCategory,
    ExpenseCreate,
    ExpenseUpdate,
    TripSettlementCreate,
)
from app.services.expense_service import ExpenseService
from app.services.split_math import (
    ZERO_DECIMAL_CURRENCIES,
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


def test_zero_decimal_currencies_allocate_whole_units() -> None:
    """EFX-BUG-01 / T-19: Canonical 8 zero-decimal currencies split in whole units."""
    expected_codes = frozenset(
        {"JPY", "KRW", "TWD", "VND", "IDR", "HUF", "CLP", "ISK"}
    )
    assert expected_codes == ZERO_DECIMAL_CURRENCIES

    for code in expected_codes:
        shares = allocate_equal_original(
            Decimal("1000"), ["m1", "m2", "m3"], code
        )
        assert shares == {
            "m1": Decimal("334.00"),
            "m2": Decimal("333.00"),
            "m3": Decimal("333.00"),
        }
        assert sum(shares.values()) == Decimal("1000.00")

    # Fractional input on a zero-decimal currency still falls back cleanly to cents.
    idr_fractional = allocate_equal_original(
        Decimal("1000.50"), ["m1", "m2"], "IDR"
    )
    assert idr_fractional == {
        "m1": Decimal("500.25"),
        "m2": Decimal("500.25"),
    }


@pytest.mark.asyncio
async def test_patch_personal_to_split_without_splits_and_quantized_zero_settlement(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    """EFX-BUG-03 / EFX-BUG-04 / T-29a,b: Reject empty split PATCH & 0.001 settle."""
    trip_id = await _create_trip(api_client, dev_headers)
    friend = (
        await api_client.post(
            f"/api/v1/trips/{trip_id}/members",
            headers=dev_headers,
            json={"name": "Alice"},
        )
    ).json()
    members = (
        await api_client.get(f"/api/v1/trips/{trip_id}/members", headers=dev_headers)
    ).json()
    me_id = members[0]["id"]

    personal_exp = (
        await api_client.post(
            f"/api/v1/trips/{trip_id}/expenses",
            headers=dev_headers,
            json={
                "title": "Solo Coffee",
                "category": "FOOD",
                "amount_original": "150",
                "currency_original": "TWD",
                "split_type": "PERSONAL",
            },
        )
    ).json()

    # T-29a: Switching PERSONAL -> EQUAL/EXACT without splits must fail with 400.
    for bad_patch in (
        {"split_type": "EQUAL"},
        {"split_type": "EXACT"},
        {"split_type": "EQUAL", "splits": None},
    ):
        resp = await api_client.patch(
            f"/api/v1/expenses/{personal_exp['id']}",
            headers=dev_headers,
            json=bad_patch,
        )
        assert resp.status_code == 400
        assert "at least one participant" in resp.json()["detail"]

    summary = (
        await api_client.get(f"/api/v1/trips/{trip_id}/expenses", headers=dev_headers)
    ).json()
    assert summary["items"][0]["split_type"] == "PERSONAL"

    # T-29b: Settlements that quantize to 0.00 in home currency are rejected with 422.
    for sub_cent in ("0.001", "0.004"):
        bad_settle = await api_client.post(
            f"/api/v1/trips/{trip_id}/settlements",
            headers=dev_headers,
            json={
                "from_member_id": me_id,
                "to_member_id": friend["id"],
                "amount_home": sub_cent,
            },
        )
        assert bad_settle.status_code == 422

    # Defensive service-level check also rejects unvalidated sub-cent settlement DTOs.
    db = MagicMock()
    db.scalar = AsyncMock(return_value=MagicMock(id=trip_id))
    db.scalars = AsyncMock(
        return_value=MagicMock(
            all=MagicMock(return_value=[me_id, friend["id"]])
        )
    )
    bypassed_dto = TripSettlementCreate.model_construct(
        from_member_id=me_id,
        to_member_id=friend["id"],
        amount_home=Decimal("0.001"),
        settled_at=None,
        notes=None,
    )
    user = User(id="u-1", email="u@example.test", home_currency="TWD")
    with pytest.raises(HTTPException) as svc_exc:
        await ExpenseService(db).create_trip_settlement(
            trip_id, user, bypassed_dto
        )
    assert svc_exc.value.status_code == 400


@pytest.mark.asyncio
async def test_cross_trip_members_duplicate_splits_and_empty_split_rejections(
    api_client: AsyncClient, dev_headers: dict[str, str]
) -> None:
    """T-25: Reject cross-trip members/settlements, duplicate & empty splits."""
    trip_a = await _create_trip(api_client, dev_headers)
    trip_b = await _create_trip(api_client, dev_headers)

    friend_a = (
        await api_client.post(
            f"/api/v1/trips/{trip_a}/members",
            headers=dev_headers,
            json={"name": "Alice A"},
        )
    ).json()
    friend_b = (
        await api_client.post(
            f"/api/v1/trips/{trip_b}/members",
            headers=dev_headers,
            json={"name": "Bob B"},
        )
    ).json()
    members_a = (
        await api_client.get(f"/api/v1/trips/{trip_a}/members", headers=dev_headers)
    ).json()
    me_a = members_a[0]["id"]

    # Cross-trip paid_by_member_id is rejected with 400.
    cross_payer = await api_client.post(
        f"/api/v1/trips/{trip_a}/expenses",
        headers=dev_headers,
        json={
            "title": "Cross Payer",
            "category": "FOOD",
            "amount_original": "300",
            "currency_original": "TWD",
            "paid_by_member_id": friend_b["id"],
            "split_type": "PERSONAL",
        },
    )
    assert cross_payer.status_code == 400

    # Cross-trip split participant is rejected with 400.
    cross_split = await api_client.post(
        f"/api/v1/trips/{trip_a}/expenses",
        headers=dev_headers,
        json={
            "title": "Cross Split",
            "category": "FOOD",
            "amount_original": "300",
            "currency_original": "TWD",
            "paid_by_member_id": me_a,
            "split_type": "EQUAL",
            "splits": [{"member_id": me_a}, {"member_id": friend_b["id"]}],
        },
    )
    assert cross_split.status_code == 400

    # Duplicate member_id in splits is rejected with 400.
    dup_split = await api_client.post(
        f"/api/v1/trips/{trip_a}/expenses",
        headers=dev_headers,
        json={
            "title": "Duplicate Split",
            "category": "FOOD",
            "amount_original": "300",
            "currency_original": "TWD",
            "paid_by_member_id": me_a,
            "split_type": "EQUAL",
            "splits": [{"member_id": me_a}, {"member_id": me_a}],
        },
    )
    assert dup_split.status_code == 400
    assert "Duplicate member_id" in dup_split.json()["detail"]

    # Empty splits on POST EQUAL and EXACT are rejected with 400.
    for split_mode, splits_val in (("EQUAL", []), ("EXACT", None)):
        empty_split = await api_client.post(
            f"/api/v1/trips/{trip_a}/expenses",
            headers=dev_headers,
            json={
                "title": f"Empty {split_mode}",
                "category": "FOOD",
                "amount_original": "300",
                "currency_original": "TWD",
                "paid_by_member_id": me_a,
                "split_type": split_mode,
                "splits": splits_val,
            },
        )
        assert empty_split.status_code == 400

    # Cross-trip settlement member is rejected with 400.
    cross_settle = await api_client.post(
        f"/api/v1/trips/{trip_a}/settlements",
        headers=dev_headers,
        json={
            "from_member_id": friend_a["id"],
            "to_member_id": friend_b["id"],
            "amount_home": "100.00",
        },
    )
    assert cross_settle.status_code == 400


@pytest.mark.asyncio
async def test_cross_user_anti_idor_across_expenses_members_settlements_and_stats(
) -> None:
    """T-22: User B gets 404 on User A expense/member/settlement rows & clean stats."""
    prod_settings = Settings(
        app_env="PROD",
        allowed_emails="user-a@example.test,user-b@example.test",
        rate_limit_enabled=False,
    )
    reset_rate_limiters()
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    configure_sqlite_foreign_keys(engine)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    session_factory = async_sessionmaker(engine, expire_on_commit=False)

    async def _override_db() -> AsyncGenerator[AsyncSession, None]:
        async with session_factory() as session:
            yield session

    app = create_app(settings_override=prod_settings)
    app.dependency_overrides[get_db] = _override_db
    app.dependency_overrides[get_settings] = lambda: prod_settings

    def _verify_token(token: str) -> dict[str, str]:
        if token == "tok-a":
            return {"uid": "uid-user-a", "email": "user-a@example.test"}
        return {"uid": "uid-user-b", "email": "user-b@example.test"}

    headers_a = {"Authorization": "Bearer tok-a"}
    headers_b = {"Authorization": "Bearer tok-b"}

    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as client:
            with (
                patch("app.core.auth._ensure_firebase_initialized"),
                patch(
                    "app.core.auth.firebase_auth.verify_id_token",
                    side_effect=_verify_token,
                ),
            ):
                trip_a = await _create_trip(client, headers_a)
                friend_a = (
                    await client.post(
                        f"/api/v1/trips/{trip_a}/members",
                        headers=headers_a,
                        json={"name": "Companion A"},
                    )
                ).json()
                members_a = (
                    await client.get(
                        f"/api/v1/trips/{trip_a}/members", headers=headers_a
                    )
                ).json()
                me_a = members_a[0]["id"]

                exp_a = (
                    await client.post(
                        f"/api/v1/trips/{trip_a}/expenses",
                        headers=headers_a,
                        json={
                            "title": "User A Dinner",
                            "category": "FOOD",
                            "amount_original": "800",
                            "currency_original": "TWD",
                        },
                    )
                ).json()
                settle_a = (
                    await client.post(
                        f"/api/v1/trips/{trip_a}/settlements",
                        headers=headers_a,
                        json={
                            "from_member_id": me_a,
                            "to_member_id": friend_a["id"],
                            "amount_home": "200.00",
                        },
                    )
                ).json()

                # User B must receive 404 across every trip/entity read and mutation.
                assert (
                    await client.get(
                        f"/api/v1/trips/{trip_a}/expenses", headers=headers_b
                    )
                ).status_code == 404
                assert (
                    await client.post(
                        f"/api/v1/trips/{trip_a}/expenses",
                        headers=headers_b,
                        json={
                            "title": "Injected",
                            "category": "FOOD",
                            "amount_original": "100",
                            "currency_original": "TWD",
                        },
                    )
                ).status_code == 404
                assert (
                    await client.patch(
                        f"/api/v1/expenses/{exp_a['id']}",
                        headers=headers_b,
                        json={"title": "Tampered"},
                    )
                ).status_code == 404
                assert (
                    await client.delete(
                        f"/api/v1/expenses/{exp_a['id']}", headers=headers_b
                    )
                ).status_code == 404

                assert (
                    await client.get(
                        f"/api/v1/trips/{trip_a}/members", headers=headers_b
                    )
                ).status_code == 404
                assert (
                    await client.post(
                        f"/api/v1/trips/{trip_a}/members",
                        headers=headers_b,
                        json={"name": "Intruder"},
                    )
                ).status_code == 404
                assert (
                    await client.patch(
                        f"/api/v1/members/{friend_a['id']}",
                        headers=headers_b,
                        json={"name": "Tampered"},
                    )
                ).status_code == 404
                assert (
                    await client.delete(
                        f"/api/v1/members/{friend_a['id']}", headers=headers_b
                    )
                ).status_code == 404

                assert (
                    await client.post(
                        f"/api/v1/trips/{trip_a}/settlements",
                        headers=headers_b,
                        json={
                            "from_member_id": me_a,
                            "to_member_id": friend_a["id"],
                            "amount_home": "50.00",
                        },
                    )
                ).status_code == 404
                assert (
                    await client.delete(
                        f"/api/v1/settlements/{settle_a['id']}", headers=headers_b
                    )
                ).status_code == 404

                # User B's stats completely exclude User A's trip and spending.
                stats_b = (
                    await client.get("/api/v1/stats", headers=headers_b)
                ).json()
                assert stats_b["total_trips"] == 0
                assert stats_b["total_spend_home"] == "0.00"
                assert stats_b["trips"] == []

                # User A's ledger remains intact.
                summary_a = (
                    await client.get(
                        f"/api/v1/trips/{trip_a}/expenses", headers=headers_a
                    )
                ).json()
                assert summary_a["total_home_amount"] == "800.00"
                assert len(summary_a["settlements"]) == 1
    finally:
        reset_rate_limiters()
        await engine.dispose()
