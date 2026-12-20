"""Trip expense tracking endpoints (separate from daily itinerary headers)."""

from typing import Annotated

from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import AuthContext, require_scope
from app.core.config import Settings, get_settings
from app.core.database import get_db
from app.core.rate_limit import enforce_user_rate_limit
from app.schemas.expense import (
    ExpenseCreate,
    ExpenseResponse,
    ExpenseUpdate,
    TripExpensesSummaryResponse,
    TripMemberCreate,
    TripMemberResponse,
    TripMemberUpdate,
    TripSettlementCreate,
    TripSettlementResponse,
)
from app.services.expense_service import ExpenseService

router = APIRouter(tags=["expenses"])

ReadExpensesAuth = Annotated[AuthContext, Depends(require_scope("expenses:read"))]
WriteExpensesAuth = Annotated[AuthContext, Depends(require_scope("expenses:write"))]
DbSession = Annotated[AsyncSession, Depends(get_db)]
SettingsDep = Annotated[Settings, Depends(get_settings)]


@router.get("/trips/{trip_id}/members", response_model=list[TripMemberResponse])
async def list_trip_members(
    trip_id: str,
    auth_ctx: ReadExpensesAuth,
    db: DbSession,
) -> list[TripMemberResponse]:
    return await ExpenseService(db).list_trip_members(trip_id, auth_ctx.user.id)


@router.post(
    "/trips/{trip_id}/members",
    response_model=TripMemberResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_trip_member(
    trip_id: str,
    payload: TripMemberCreate,
    auth_ctx: WriteExpensesAuth,
    db: DbSession,
) -> TripMemberResponse:
    return await ExpenseService(db).create_trip_member(
        trip_id, auth_ctx.user.id, payload
    )


@router.patch("/members/{member_id}", response_model=TripMemberResponse)
async def update_trip_member(
    member_id: str,
    payload: TripMemberUpdate,
    auth_ctx: WriteExpensesAuth,
    db: DbSession,
) -> TripMemberResponse:
    return await ExpenseService(db).update_trip_member(
        member_id, auth_ctx.user.id, payload
    )


@router.delete("/members/{member_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_trip_member(
    member_id: str,
    auth_ctx: WriteExpensesAuth,
    db: DbSession,
) -> None:
    await ExpenseService(db).delete_trip_member(member_id, auth_ctx.user.id)


@router.post(
    "/trips/{trip_id}/settlements",
    response_model=TripSettlementResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_trip_settlement(
    trip_id: str,
    payload: TripSettlementCreate,
    auth_ctx: WriteExpensesAuth,
    db: DbSession,
) -> TripSettlementResponse:
    return await ExpenseService(db).create_trip_settlement(
        trip_id, auth_ctx.user, payload
    )


@router.delete(
    "/settlements/{settlement_id}", status_code=status.HTTP_204_NO_CONTENT
)
async def delete_trip_settlement(
    settlement_id: str,
    auth_ctx: WriteExpensesAuth,
    db: DbSession,
) -> None:
    await ExpenseService(db).delete_trip_settlement(settlement_id, auth_ctx.user.id)


@router.get(
    "/trips/{trip_id}/expenses", response_model=TripExpensesSummaryResponse
)
async def list_trip_expenses(
    trip_id: str,
    auth_ctx: ReadExpensesAuth,
    db: DbSession,
) -> TripExpensesSummaryResponse:
    return await ExpenseService(db).list_trip_expenses(trip_id, auth_ctx.user)


@router.post(
    "/trips/{trip_id}/expenses",
    response_model=ExpenseResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_expense(
    trip_id: str,
    payload: ExpenseCreate,
    auth_ctx: WriteExpensesAuth,
    db: DbSession,
    settings: SettingsDep,
) -> ExpenseResponse:
    return await ExpenseService(db).create_expense(
        trip_id,
        auth_ctx.user,
        payload,
        live_fx_guard=lambda: enforce_user_rate_limit(
            auth_ctx, settings, bucket="places"
        ),
    )


@router.patch("/expenses/{expense_id}", response_model=ExpenseResponse)
async def update_expense(
    expense_id: str,
    payload: ExpenseUpdate,
    auth_ctx: WriteExpensesAuth,
    db: DbSession,
    settings: SettingsDep,
) -> ExpenseResponse:
    return await ExpenseService(db).update_expense(
        expense_id,
        auth_ctx.user,
        payload,
        live_fx_guard=lambda: enforce_user_rate_limit(
            auth_ctx, settings, bucket="places"
        ),
    )


@router.delete("/expenses/{expense_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_expense(
    expense_id: str,
    auth_ctx: WriteExpensesAuth,
    db: DbSession,
) -> None:
    await ExpenseService(db).delete_expense(expense_id, auth_ctx.user.id)
