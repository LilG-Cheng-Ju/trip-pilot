"""Integration tests for invite-only RBAC, invite redemption, and Admin Console API."""

from collections.abc import AsyncGenerator
from datetime import UTC, datetime, timedelta
from unittest.mock import patch

import pytest
from fastapi_core.security.ratelimit import reset_rate_limiters
from httpx import ASGITransport, AsyncClient
from sqlalchemy import update
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.config import Settings, get_settings
from app.core.database import Base, configure_sqlite_foreign_keys, get_db
from app.main import create_app
from app.models import ApiToken, InviteCode, User, UserRole


def _token_map(raw_token: str) -> dict[str, str]:
    emails = {
        "owner-tok": "billlcj104@gmail.com",
        "admin-tok": "co-admin@example.test",
        "friend-tok": "friend@example.test",
        "stranger1-tok": "stranger1@example.test",
        "stranger2-tok": "stranger2@example.test",
    }
    if raw_token not in emails:
        raise ValueError("Unknown token")
    return {"uid": f"uid-{raw_token}", "email": emails[raw_token]}


@pytest.fixture
async def prod_ctx() -> AsyncGenerator[
    tuple[AsyncClient, async_sessionmaker[AsyncSession]], None
]:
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
        admin_emails="billlcj104@gmail.com",
        allowed_emails="friend@example.test",
        rate_limit_enabled=True,
    )
    app = create_app(prod_settings)
    app.dependency_overrides[get_db] = _override_db
    app.dependency_overrides[get_settings] = lambda: prod_settings

    client = AsyncClient(transport=ASGITransport(app=app), base_url="http://test")
    with (
        patch("app.core.auth._ensure_firebase_initialized"),
        patch(
            "app.core.auth.firebase_auth.verify_id_token",
            side_effect=_token_map,
        ),
    ):
        async with client:
            yield client, session_factory

    reset_rate_limiters()
    await engine.dispose()


@pytest.mark.asyncio
async def test_invite_only_gate_redemption_and_reuse_protection(
    prod_ctx: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, _ = prod_ctx
    owner_hdrs = {"Authorization": "Bearer owner-tok"}
    stranger1_hdrs = {"Authorization": "Bearer stranger1-tok"}
    stranger2_hdrs = {"Authorization": "Bearer stranger2-tok"}

    owner_me = await client.get("/api/v1/me", headers=owner_hdrs)
    assert owner_me.status_code == 200
    assert owner_me.json()["role"] == "OWNER"

    # Uninvited USER gets /me (for UI routing) but is blocked from trips, tokens, MCP.
    s1_me = await client.get("/api/v1/me", headers=stranger1_hdrs)
    assert s1_me.status_code == 200
    assert s1_me.json()["role"] == "USER"
    trips_blocked = await client.get("/api/v1/trips", headers=stranger1_hdrs)
    assert trips_blocked.status_code == 403
    tokens_blocked = await client.get("/api/v1/tokens", headers=stranger1_hdrs)
    assert tokens_blocked.status_code == 403
    assert (
        await client.post(
            "/mcp",
            headers=stranger1_hdrs,
            json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"},
        )
    ).status_code == 403
    admin_blocked = await client.get("/api/v1/admin/users", headers=stranger1_hdrs)
    assert admin_blocked.status_code == 403

    # Owner generates 1 invite code and creates a trip later checks don't fail.
    gen_resp = await client.post(
        "/api/v1/admin/invites",
        headers=owner_hdrs,
        json={"count": 1, "note": "College buddy", "expires_in_days": 7},
    )
    assert gen_resp.status_code == 201
    invite = gen_resp.json()[0]
    assert invite["code"].startswith("TP-")
    assert invite["status"] == "available"

    # Redeem in lowercase with whitespace should succeed cleanly and unlock trips.
    redeem_resp = await client.post(
        "/api/v1/invites/redeem",
        headers=stranger1_hdrs,
        json={"code": f"  {invite['code'].lower()}  "},
    )
    assert redeem_resp.status_code == 200
    assert redeem_resp.json()["role"] == "FRIEND"
    trips_ok = await client.get("/api/v1/trips", headers=stranger1_hdrs)
    assert trips_ok.status_code == 200

    # Reusing an already redeemed code fails cleanly.
    reused = await client.post(
        "/api/v1/invites/redeem",
        headers=stranger2_hdrs,
        json={"code": invite["code"]},
    )
    assert reused.status_code == 400

    # Admin sees invite marked used with redeemer email.
    invites = (await client.get("/api/v1/admin/invites", headers=owner_hdrs)).json()
    assert invites[0]["status"] == "used"
    assert invites[0]["used_by_email"] == "stranger1@example.test"


@pytest.mark.asyncio
async def test_expired_revoked_and_rate_limited_invite_redemption(
    prod_ctx: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, session_factory = prod_ctx
    owner_hdrs = {"Authorization": "Bearer owner-tok"}
    stranger_hdrs = {"Authorization": "Bearer stranger1-tok"}

    codes = (
        await client.post(
            "/api/v1/admin/invites",
            headers=owner_hdrs,
            json={"count": 2, "expires_in_days": 1},
        )
    ).json()
    expired_code = codes[0]
    revoked_code = codes[1]

    # Revoke second code via admin endpoint.
    del_resp = await client.delete(
        f"/api/v1/admin/invites/{revoked_code['id']}", headers=owner_hdrs
    )
    assert del_resp.status_code == 204
    assert (
        await client.post(
            "/api/v1/invites/redeem",
            headers=stranger_hdrs,
            json={"code": revoked_code["code"]},
        )
    ).status_code == 400

    # Backdate expiration of first code directly in DB.
    async with session_factory() as session:
        await session.execute(
            update(InviteCode)
            .where(InviteCode.id == expired_code["id"])
            .values(expires_at=datetime.now(UTC) - timedelta(hours=1))
        )
        await session.commit()

    assert (
        await client.post(
            "/api/v1/invites/redeem",
            headers=stranger_hdrs,
            json={"code": expired_code["code"]},
        )
    ).status_code == 400

    # Exceeding 10 redemption guesses/min returns 429.
    for _ in range(8):
        resp = await client.post(
            "/api/v1/invites/redeem",
            headers=stranger_hdrs,
            json={"code": "TP-ZZZZ-ZZZZ"},
        )
        assert resp.status_code == 404
    blocked = await client.post(
        "/api/v1/invites/redeem",
        headers=stranger_hdrs,
        json={"code": "TP-ZZZZ-ZZZZ"},
    )
    assert blocked.status_code == 429


@pytest.mark.asyncio
async def test_rbac_hierarchy_suspension_pat_revocation_and_owner_delete(
    prod_ctx: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, _ = prod_ctx
    owner_hdrs = {"Authorization": "Bearer owner-tok"}
    admin_hdrs = {"Authorization": "Bearer admin-tok"}
    friend_hdrs = {"Authorization": "Bearer friend-tok"}
    stranger_hdrs = {"Authorization": "Bearer stranger1-tok"}

    # Touch all 4 accounts so they exist.
    owner_me = (await client.get("/api/v1/me", headers=owner_hdrs)).json()
    admin_me = (await client.get("/api/v1/me", headers=admin_hdrs)).json()
    friend_me = (await client.get("/api/v1/me", headers=friend_hdrs)).json()
    stranger_me = (await client.get("/api/v1/me", headers=stranger_hdrs)).json()

    assert owner_me["role"] == UserRole.OWNER.value
    assert friend_me["role"] == UserRole.FRIEND.value
    assert stranger_me["role"] == UserRole.USER.value

    # PAT tokens are always rejected on /api/v1/admin/* and /invites/redeem.
    owner_pat_resp = await client.post(
        "/api/v1/tokens",
        headers=owner_hdrs,
        json={"name": "Owner MCP", "scopes": ["trips:read"]},
    )
    owner_pat_data = owner_pat_resp.json()
    owner_pat = owner_pat_data["plaintext_token"]
    owner_pat_hdrs = {"Authorization": f"Bearer {owner_pat}"}
    assert (
        await client.get("/api/v1/admin/users", headers=owner_pat_hdrs)
    ).status_code == 403
    assert (
        await client.post(
            "/api/v1/invites/redeem",
            headers=owner_pat_hdrs,
            json={"code": "TP-ABCD-2345"},
        )
    ).status_code == 403

    # Cross-user DELETE /api/v1/tokens/{id} returns 404 without revoking owner's PAT.
    cross_del = await client.delete(
        f"/api/v1/tokens/{owner_pat_data['id']}", headers=friend_hdrs
    )
    assert cross_del.status_code == 404
    assert (await client.get("/api/v1/me", headers=owner_pat_hdrs)).status_code == 200

    # Owner promotes co-admin to ADMIN.
    promoted = await client.patch(
        f"/api/v1/admin/users/{admin_me['id']}",
        headers=owner_hdrs,
        json={"role": "ADMIN"},
    )
    assert promoted.status_code == 200
    assert promoted.json()["role"] == "ADMIN"

    # ADMIN cannot promote to ADMIN/OWNER, alter OWNER, or delete users.
    assert (
        await client.patch(
            f"/api/v1/admin/users/{stranger_me['id']}",
            headers=admin_hdrs,
            json={"role": "ADMIN"},
        )
    ).status_code == 403
    assert (
        await client.patch(
            f"/api/v1/admin/users/{owner_me['id']}",
            headers=admin_hdrs,
            json={"is_active": False},
        )
    ).status_code == 403
    assert (
        await client.delete(
            f"/api/v1/admin/users/{stranger_me['id']}", headers=admin_hdrs
        )
    ).status_code == 403

    # ADMIN CAN approve stranger to FRIEND.
    approved = await client.patch(
        f"/api/v1/admin/users/{stranger_me['id']}",
        headers=admin_hdrs,
        json={"role": "FRIEND"},
    )
    assert approved.status_code == 200
    assert approved.json()["role"] == "FRIEND"

    # Friend creates a trip + PAT token; suspension blocks both Firebase and PAT.
    trip_resp = await client.post(
        "/api/v1/trips",
        headers=friend_hdrs,
        json={
            "title": "Friend Osaka Trip",
            "country_codes": ["JP"],
            "start_date": "2026-10-01",
            "end_date": "2026-10-02",
        },
    )
    assert trip_resp.status_code == 201
    friend_pat = (
        await client.post(
            "/api/v1/tokens",
            headers=friend_hdrs,
            json={"name": "Friend CLI", "scopes": ["trips:read"]},
        )
    ).json()["plaintext_token"]
    friend_pat_hdrs = {"Authorization": f"Bearer {friend_pat}"}

    # Verify list_users aggregates trip_count & active_token_count accurately.
    users_list = (
        await client.get("/api/v1/admin/users?q=friend", headers=owner_hdrs)
    ).json()
    assert users_list["total"] == 1
    assert users_list["items"][0]["trip_count"] == 1
    assert users_list["items"][0]["active_token_count"] == 1

    # Suspending friend blocks Firebase session (403) and revokes existing PAT (401).
    susp = await client.patch(
        f"/api/v1/admin/users/{friend_me['id']}",
        headers=admin_hdrs,
        json={"is_active": False},
    )
    assert susp.status_code == 200
    assert (await client.get("/api/v1/me", headers=friend_hdrs)).status_code == 403
    pat_susp = await client.get("/api/v1/trips", headers=friend_pat_hdrs)
    assert pat_susp.status_code == 401

    # Re-activating does NOT resurrect previously revoked PATs.
    await client.patch(
        f"/api/v1/admin/users/{friend_me['id']}",
        headers=admin_hdrs,
        json={"is_active": True},
    )
    pat_still_revoked = await client.get("/api/v1/trips", headers=friend_pat_hdrs)
    assert pat_still_revoked.status_code == 401

    # Newly created PAT works until owner revokes all PATs explicitly.
    friend_pat_2 = (
        await client.post(
            "/api/v1/tokens",
            headers=friend_hdrs,
            json={"name": "Friend CLI 2", "scopes": ["trips:read"]},
        )
    ).json()["plaintext_token"]
    friend_pat_2_hdrs = {"Authorization": f"Bearer {friend_pat_2}"}
    assert (
        await client.get("/api/v1/trips", headers=friend_pat_2_hdrs)
    ).status_code == 200
    rev = await client.post(
        f"/api/v1/admin/users/{friend_me['id']}/revoke-tokens", headers=owner_hdrs
    )
    assert rev.status_code == 200
    assert rev.json()["revoked_count"] == 1
    pat_revoked = await client.get("/api/v1/trips", headers=friend_pat_2_hdrs)
    assert pat_revoked.status_code == 401

    # OWNER can delete a user who owns trips/days/options under FK enforcement.
    deleted = await client.delete(
        f"/api/v1/admin/users/{friend_me['id']}", headers=owner_hdrs
    )
    assert deleted.status_code == 204
    after = (
        await client.get(
            "/api/v1/admin/users?q=friend@example.test", headers=owner_hdrs
        )
    ).json()
    assert after["total"] == 0


@pytest.mark.asyncio
async def test_admin_system_announcement_lifecycle_and_rbac(
    prod_ctx: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, _ = prod_ctx
    owner_hdrs = {"Authorization": "Bearer owner-tok"}
    friend_hdrs = {"Authorization": "Bearer friend-tok"}

    # Initially /me has no announcement, and non-admins get 403 on admin routes.
    me_initial = await client.get("/api/v1/me", headers=friend_hdrs)
    assert me_initial.status_code == 200
    assert me_initial.json()["system_announcement"] is None
    assert (
        await client.get("/api/v1/admin/announcement", headers=friend_hdrs)
    ).status_code == 403

    owner_initial = await client.get("/api/v1/admin/announcement", headers=owner_hdrs)
    assert owner_initial.status_code == 200
    assert owner_initial.json()["is_active"] is False
    assert owner_initial.json()["message"] == ""

    # Active announcement cannot have a blank message.
    bad_publish = await client.put(
        "/api/v1/admin/announcement",
        headers=owner_hdrs,
        json={"is_active": True, "level": "WARNING", "message": "   "},
    )
    assert bad_publish.status_code == 422

    # Publishing INFO exposes banner in /me with non-empty revision.
    pub_info = await client.put(
        "/api/v1/admin/announcement",
        headers=owner_hdrs,
        json={
            "is_active": True,
            "level": "INFO",
            "message": "  Weekend release live!  ",
        },
    )
    assert pub_info.status_code == 200
    rev1 = pub_info.json()["revision"]
    assert rev1
    assert pub_info.json()["message"] == "Weekend release live!"

    me_with_info = (await client.get("/api/v1/me", headers=friend_hdrs)).json()
    assert me_with_info["system_announcement"]["level"] == "INFO"
    assert me_with_info["system_announcement"]["message"] == "Weekend release live!"
    assert me_with_info["system_announcement"]["revision"] == rev1

    # Rebroadcasting identical text rotates revision so dismissed users see it.
    rebroadcast = await client.put(
        "/api/v1/admin/announcement",
        headers=owner_hdrs,
        json={
            "is_active": True,
            "level": "INFO",
            "message": "Weekend release live!",
            "rebroadcast": True,
        },
    )
    assert rebroadcast.status_code == 200
    rev2 = rebroadcast.json()["revision"]
    assert rev2 != rev1

    # Upgrading to ERROR rotates revision as well.
    pub_error = await client.put(
        "/api/v1/admin/announcement",
        headers=owner_hdrs,
        json={
            "is_active": True,
            "level": "ERROR",
            "message": "Expenses API hotfix in progress",
        },
    )
    assert pub_error.status_code == 200
    assert pub_error.json()["revision"] != rev2
    assert (await client.get("/api/v1/me", headers=friend_hdrs)).json()[
        "system_announcement"
    ]["level"] == "ERROR"

    # Turning off removes /me banner while keeping admin draft message intact.
    turned_off = await client.put(
        "/api/v1/admin/announcement",
        headers=owner_hdrs,
        json={
            "is_active": False,
            "level": "ERROR",
            "message": "Expenses API hotfix in progress",
        },
    )
    assert turned_off.status_code == 200
    assert turned_off.json()["is_active"] is False
    assert turned_off.json()["message"] == "Expenses API hotfix in progress"
    assert (await client.get("/api/v1/me", headers=friend_hdrs)).json()[
        "system_announcement"
    ] is None


@pytest.mark.asyncio
async def test_admin_user_directory_sort_filter_page_and_expired_pat_exclusion(
    prod_ctx: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    """T-21 / AA-BUG-05: User directory sort/filter/page and expired PAT exclusion."""
    client, session_factory = prod_ctx
    owner_hdrs = {"Authorization": "Bearer owner-tok"}
    admin_hdrs = {"Authorization": "Bearer admin-tok"}
    friend_hdrs = {"Authorization": "Bearer friend-tok"}
    stranger_hdrs = {"Authorization": "Bearer stranger1-tok"}

    owner_me = (await client.get("/api/v1/me", headers=owner_hdrs)).json()
    admin_me = (await client.get("/api/v1/me", headers=admin_hdrs)).json()
    friend_me = (await client.get("/api/v1/me", headers=friend_hdrs)).json()
    stranger_me = (await client.get("/api/v1/me", headers=stranger_hdrs)).json()

    await client.patch(
        f"/api/v1/admin/users/{admin_me['id']}",
        headers=owner_hdrs,
        json={"role": "ADMIN"},
    )

    # Friend mints 4 PATs: 1 permanent, 1 future-expiring, 1 expired, 1 revoked.
    await client.post(
        "/api/v1/tokens",
        headers=friend_hdrs,
        json={"name": "Permanent Active"},
    )
    await client.post(
        "/api/v1/tokens",
        headers=friend_hdrs,
        json={
            "name": "Future Active",
            "expires_at": (datetime.now(UTC) + timedelta(days=3)).isoformat(),
        },
    )
    expired_tok = (
        await client.post(
            "/api/v1/tokens",
            headers=friend_hdrs,
            json={"name": "Expired Unrevoked"},
        )
    ).json()
    revoked_tok = (
        await client.post(
            "/api/v1/tokens",
            headers=friend_hdrs,
            json={"name": "Explicitly Revoked"},
        )
    ).json()
    await client.delete(f"/api/v1/tokens/{revoked_tok['id']}", headers=friend_hdrs)

    # Keep timestamps inside 900s login throttle so owner's GET leaves order stable.
    base_time = datetime.now(UTC) - timedelta(minutes=10)
    async with session_factory() as session:
        await session.execute(
            update(ApiToken)
            .where(ApiToken.id == expired_tok["id"])
            .values(expires_at=datetime.now(UTC) - timedelta(minutes=10))
        )
        for idx, uid in enumerate(
            [owner_me["id"], admin_me["id"], friend_me["id"], stranger_me["id"]]
        ):
            await session.execute(
                update(User)
                .where(User.id == uid)
                .values(last_login_at=base_time + timedelta(minutes=idx))
            )
        await session.commit()

    # Role ascending sort: OWNER -> ADMIN -> FRIEND -> USER.
    sorted_roles = (
        await client.get(
            "/api/v1/admin/users?sort_by=role&order=asc", headers=owner_hdrs
        )
    ).json()
    assert sorted_roles["total"] == 4
    assert sorted_roles["active_friends_count"] == 3
    assert [u["role"] for u in sorted_roles["items"]] == [
        "OWNER",
        "ADMIN",
        "FRIEND",
        "USER",
    ]

    friend_row = next(
        u for u in sorted_roles["items"] if u["id"] == friend_me["id"]
    )
    assert friend_row["active_token_count"] == 2

    # Role filter + global active_friends_count invariant.
    filtered_friends = (
        await client.get("/api/v1/admin/users?role=FRIEND", headers=owner_hdrs)
    ).json()
    assert filtered_friends["total"] == 1
    assert filtered_friends["active_friends_count"] == 3
    assert filtered_friends["items"][0]["id"] == friend_me["id"]

    # last_login_at descending sort + pagination (skip=1, limit=2).
    paged = (
        await client.get(
            "/api/v1/admin/users?sort_by=last_login_at&order=desc&skip=1&limit=2",
            headers=owner_hdrs,
        )
    ).json()
    assert paged["total"] == 4
    assert [u["id"] for u in paged["items"]] == [friend_me["id"], admin_me["id"]]

    # PATCH /api/v1/admin/users/{id} (_build_user_item) also excludes expired PATs.
    patched_item = await client.patch(
        f"/api/v1/admin/users/{friend_me['id']}",
        headers=owner_hdrs,
        json={"is_active": True},
    )
    assert patched_item.status_code == 200
    assert patched_item.json()["active_token_count"] == 2
