"""MCP tools for places, airports, cloud links, expenses, live FX, and stats."""

from dataclasses import asdict
from decimal import Decimal
from typing import Any, Literal

from app.api.v1.mcp.runtime import (
    ExpenseCategoryLiteral,
    StatsScopeLiteral,
    dump_model,
    json_text,
    mcp_server,
    parse_iso_datetime,
    tool_session,
)
from app.core.constants import (
    AIRPORTS_DEFAULT_LIMIT,
    AIRPORTS_MAX_LIMIT,
    PLACES_DEFAULT_LIMIT,
    PLACES_MAX_LIMIT,
)
from app.core.rate_limit import enforce_user_rate_limit
from app.models.enums import ExpenseCategory, ExpenseSplitType
from app.schemas.expense import (
    ExpenseCreate,
    ExpenseResponse,
    ExpenseSplitInput,
    ExpenseUpdate,
    TripMemberCreate,
    TripMemberResponse,
    TripMemberUpdate,
    TripSettlementCreate,
    TripSettlementResponse,
    normalize_currency_code,
)
from app.services.airport_service import search_airports as svc_search_airports
from app.services.expense_service import ExpenseService
from app.services.fx_service import get_fx_provider
from app.services.places import resolve_google_maps_url as svc_resolve_google_maps_url
from app.services.stats_service import StatsService

ExpenseSplitTypeLiteral = Literal["PERSONAL", "EQUAL", "EXACT"]


@mcp_server.tool()
async def search_places(
    query: str,
    lang: str = "zh-TW",
    limit: int = PLACES_DEFAULT_LIMIT,
) -> str:
    """Geocode places/venues to obtain coordinates, address, and Google Maps link."""
    import app.api.v1.mcp as mcp_pkg

    async with tool_session("trips:read", rate_limit_bucket="places"):
        clamped_limit = max(1, min(limit, PLACES_MAX_LIMIT))
        provider = mcp_pkg.get_place_search_provider()
        results = await provider.search(
            query, language=lang, limit=clamped_limit
        )
        return json_text([asdict(r) for r in results])


@mcp_server.tool()
async def resolve_google_maps_url(url: str) -> str:
    """Resolve a Google Maps URL (full or maps.app.goo.gl) into coordinates."""
    async with tool_session("trips:read", rate_limit_bucket="places"):
        resolved = await svc_resolve_google_maps_url(url)
        if resolved is None:
            raise ValueError(
                "Could not extract coordinates from the provided Google Maps URL"
            )
        return json_text(asdict(resolved))


@mcp_server.tool()
async def search_airports(
    query: str,
    limit: int = AIRPORTS_DEFAULT_LIMIT,
) -> str:
    """Search commercial airports by IATA code, city, or airport name."""
    async with tool_session("trips:read"):
        clamped_limit = max(1, min(limit, AIRPORTS_MAX_LIMIT))
        return json_text(
            [asdict(a) for a in svc_search_airports(query, limit=clamped_limit)]
        )


@mcp_server.tool()
async def resolve_link_title(url: str) -> str:
    """Resolve a display filename/title from a whitelisted cloud share URL."""
    import app.api.v1.mcp as mcp_pkg

    async with tool_session("trips:read", rate_limit_bucket="places"):
        title = await mcp_pkg.fetch_cloud_link_title(url)
        return json_text({"title": title})


@mcp_server.tool()
async def list_expenses(trip_id: str) -> str:
    """List expenses, my_home_amount, category totals, members, and settlements."""
    async with tool_session("expenses:read") as ctx:
        summary = await ExpenseService(ctx.db).list_trip_expenses(
            trip_id, ctx.auth_ctx.user
        )
        return json_text(summary.model_dump(mode="json"))


def _parse_mcp_splits(
    raw_splits: list[dict[str, Any]] | None,
) -> list[ExpenseSplitInput] | None:
    if raw_splits is None:
        return None
    parsed: list[ExpenseSplitInput] = []
    for item in raw_splits:
        if not isinstance(item, dict) or "member_id" not in item:
            raise KeyError("member_id")
        raw_amount = item.get("amount_original", 0)
        parsed.append(
            ExpenseSplitInput(
                member_id=str(item["member_id"]),
                amount_original=Decimal(
                    "0" if raw_amount is None else str(raw_amount)
                ),
            )
        )
    return parsed


@mcp_server.tool()
async def add_expense(
    trip_id: str,
    title: str,
    category: ExpenseCategoryLiteral,
    amount_original: float,
    currency_original: str,
    exchange_rate: float | None = None,
    trip_day_id: str | None = None,
    itinerary_item_id: str | None = None,
    paid_at: str | None = None,
    payment_method: str | None = None,
    notes: str | None = None,
    paid_by_member_id: str | None = None,
    split_type: ExpenseSplitTypeLiteral = "PERSONAL",
    splits: list[dict[str, Any]] | None = None,
) -> str:
    """Record a trip expense with live FX and optional payer/participant splits.

    Use list_expenses or add_trip_member to obtain member IDs. Pass
    split_type='EQUAL' with splits=[{'member_id': id}] or split_type='EXACT'
    with amounts summing to amount_original.
    """
    async with tool_session("expenses:write") as ctx:
        payload = ExpenseCreate(
            title=title,
            category=ExpenseCategory(category),
            amount_original=Decimal(str(amount_original)),
            currency_original=currency_original,
            exchange_rate=(
                Decimal(str(exchange_rate))
                if exchange_rate is not None
                else None
            ),
            trip_day_id=trip_day_id,
            itinerary_item_id=itinerary_item_id,
            paid_at=parse_iso_datetime(paid_at),
            payment_method=payment_method,
            notes=notes,
            paid_by_member_id=paid_by_member_id,
            split_type=ExpenseSplitType(split_type),
            splits=_parse_mcp_splits(splits),
        )
        created = await ExpenseService(ctx.db).create_expense(
            trip_id,
            ctx.auth_ctx.user,
            payload,
            live_fx_guard=lambda: enforce_user_rate_limit(
                ctx.auth_ctx, ctx.settings, bucket="places"
            ),
        )
        return json_text(dump_model(ExpenseResponse, created))


@mcp_server.tool()
async def update_expense(
    expense_id: str,
    title: str | None = None,
    category: ExpenseCategoryLiteral | None = None,
    amount_original: float | None = None,
    currency_original: str | None = None,
    exchange_rate: float | None = None,
    trip_day_id: str | None = None,
    itinerary_item_id: str | None = None,
    paid_at: str | None = None,
    payment_method: str | None = None,
    notes: str | None = None,
    paid_by_member_id: str | None = None,
    split_type: ExpenseSplitTypeLiteral | None = None,
    splits: list[dict[str, Any]] | None = None,
) -> str:
    """Partially update an expense, FX rate, payer, or split participants/amounts."""
    async with tool_session("expenses:write") as ctx:
        raw: dict[str, Any] = {
            "title": title,
            "category": ExpenseCategory(category)
            if category is not None
            else None,
            "amount_original": Decimal(str(amount_original))
            if amount_original is not None
            else None,
            "currency_original": currency_original
            if currency_original is not None
            else None,
            "exchange_rate": Decimal(str(exchange_rate))
            if exchange_rate is not None
            else None,
            "paid_at": parse_iso_datetime(paid_at),
            "payment_method": payment_method,
            "notes": notes,
            "split_type": ExpenseSplitType(split_type)
            if split_type is not None
            else None,
            "splits": _parse_mcp_splits(splits),
        }
        patch: dict[str, Any] = {k: v for k, v in raw.items() if v is not None}
        if trip_day_id is not None:
            patch["trip_day_id"] = trip_day_id or None
        if itinerary_item_id is not None:
            patch["itinerary_item_id"] = itinerary_item_id or None
        if paid_by_member_id is not None:
            patch["paid_by_member_id"] = paid_by_member_id or None
        updated = await ExpenseService(ctx.db).update_expense(
            expense_id,
            ctx.auth_ctx.user,
            ExpenseUpdate(**patch),
            live_fx_guard=lambda: enforce_user_rate_limit(
                ctx.auth_ctx, ctx.settings, bucket="places"
            ),
        )
        return json_text(dump_model(ExpenseResponse, updated))


@mcp_server.tool()
async def delete_expense(expense_id: str) -> str:
    """Delete an expense record by ID."""
    async with tool_session("expenses:write") as ctx:
        await ExpenseService(ctx.db).delete_expense(
            expense_id, ctx.auth_ctx.user.id
        )
        return json_text({"deleted": True, "expense_id": expense_id})


@mcp_server.tool()
async def add_trip_member(
    trip_id: str,
    name: str,
    avatar_color: str | None = None,
) -> str:
    """Add a travel companion to a trip (auto-seeds the default self member)."""
    async with tool_session("expenses:write") as ctx:
        created = await ExpenseService(ctx.db).create_trip_member(
            trip_id,
            ctx.auth_ctx.user.id,
            TripMemberCreate(name=name, avatar_color=avatar_color),
        )
        return json_text(dump_model(TripMemberResponse, created))


@mcp_server.tool()
async def update_trip_member(
    member_id: str,
    name: str | None = None,
    avatar_color: str | None = None,
) -> str:
    """Rename a trip companion (including 'Me') or update their avatar color."""
    async with tool_session("expenses:write") as ctx:
        patch = {
            k: v
            for k, v in {"name": name, "avatar_color": avatar_color}.items()
            if v is not None
        }
        updated = await ExpenseService(ctx.db).update_trip_member(
            member_id,
            ctx.auth_ctx.user.id,
            TripMemberUpdate(**patch),
        )
        return json_text(dump_model(TripMemberResponse, updated))


@mcp_server.tool()
async def delete_trip_member(member_id: str) -> str:
    """Remove an unused companion from a trip by member ID."""
    async with tool_session("expenses:write") as ctx:
        await ExpenseService(ctx.db).delete_trip_member(
            member_id, ctx.auth_ctx.user.id
        )
        return json_text({"deleted": True, "member_id": member_id})


@mcp_server.tool()
async def add_trip_settlement(
    trip_id: str,
    from_member_id: str,
    to_member_id: str,
    amount_home: float,
    settled_at: str | None = None,
    notes: str | None = None,
) -> str:
    """Record a home-currency settlement repayment between two trip members."""
    async with tool_session("expenses:write") as ctx:
        created = await ExpenseService(ctx.db).create_trip_settlement(
            trip_id,
            ctx.auth_ctx.user,
            TripSettlementCreate(
                from_member_id=from_member_id,
                to_member_id=to_member_id,
                amount_home=Decimal(str(amount_home)),
                settled_at=parse_iso_datetime(settled_at),
                notes=notes,
            ),
        )
        return json_text(dump_model(TripSettlementResponse, created))


@mcp_server.tool()
async def delete_trip_settlement(settlement_id: str) -> str:
    """Delete/undo a recorded settlement transfer by ID."""
    async with tool_session("expenses:write") as ctx:
        await ExpenseService(ctx.db).delete_trip_settlement(
            settlement_id, ctx.auth_ctx.user.id
        )
        return json_text({"deleted": True, "settlement_id": settlement_id})


@mcp_server.tool()
async def get_fx_rate(
    from_currency: str,
    to_currency: str | None = None,
) -> str:
    """Get the cached live exchange rate between two ISO-4217 currency codes.

    Defaults `to_currency` to the authenticated user's `home_currency` when omitted.
    """
    async with tool_session("expenses:read", rate_limit_bucket="places") as ctx:
        src = normalize_currency_code(from_currency)
        target_currency = (
            (to_currency or "").strip() or ctx.auth_ctx.user.home_currency
        )
        dst = normalize_currency_code(target_currency)
        rate, source, cached = await get_fx_provider().get_rate(src, dst)
        return json_text(
            {
                "from_currency": src,
                "to_currency": dst,
                "rate": rate,
                "source": source,
                "cached": cached,
            }
        )


@mcp_server.tool()
async def get_travel_stats(
    year: int | None = None,
    scope: StatsScopeLiteral = "all",
) -> str:
    """Get travel stats (spend counts strictly your own 'Me' share from splits)."""
    async with tool_session("stats:read") as ctx:
        stats = await StatsService(ctx.db).get_travel_stats(
            ctx.auth_ctx.user,
            year=year,
            scope=scope,
        )
        return json_text(stats.model_dump(mode="json"))
