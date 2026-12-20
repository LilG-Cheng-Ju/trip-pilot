"""Business logic for trip expenses, link checks, and currency conversion."""

import asyncio
from collections import defaultdict
from collections.abc import Callable
from datetime import UTC, datetime
from decimal import ROUND_HALF_UP, Decimal

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models import (
    DayOption,
    Expense,
    ExpenseSplit,
    ExpenseSplitType,
    ItineraryItem,
    Trip,
    TripDay,
    TripMember,
    TripSettlement,
    User,
)
from app.schemas.expense import (
    ExpenseCreate,
    ExpenseResponse,
    ExpenseSplitInput,
    ExpenseUpdate,
    TripExpensesSummaryResponse,
    TripMemberCreate,
    TripMemberResponse,
    TripMemberUpdate,
    TripSettlementCreate,
    TripSettlementResponse,
)
from app.services.fx_service import get_fx_provider
from app.services.split_math import (
    COMPANION_PALETTE,
    SELF_AVATAR_COLOR,
    allocate_equal_original,
    allocate_proportional_home,
)


async def resolve_home_rates(
    expenses: list[Expense], target_home_currency: str
) -> dict[str, Decimal]:
    """Fetch distinct foreign-to-home FX conversion rates concurrently once."""
    target = target_home_currency.upper()
    needed_sources = sorted(
        {
            exp.currency_home.upper()
            for exp in expenses
            if exp.currency_home.upper() != target
            and exp.currency_original.upper() != target
        }
    )
    if not needed_sources:
        return {}
    provider = get_fx_provider()
    results = await asyncio.gather(
        *(provider.get_rate(src, target) for src in needed_sources)
    )
    return {
        src: Decimal(str(rate))
        for src, (rate, _, _) in zip(needed_sources, results, strict=True)
    }


def convert_expense_with_rates(
    exp: Expense, target_home_currency: str, rates_by_src: dict[str, Decimal]
) -> Decimal:
    """Normalize an expense into target_home_currency using pre-resolved rates."""
    target = target_home_currency.upper()
    if exp.currency_home.upper() == target:
        return exp.amount_home
    if exp.currency_original.upper() == target:
        return exp.amount_original.quantize(Decimal("0.01"))
    rate = rates_by_src[exp.currency_home.upper()]
    return (exp.amount_home * rate).quantize(Decimal("0.01"))


async def convert_expense_to_home(
    exp: Expense, target_home_currency: str
) -> Decimal:
    """Normalize a single expense's home amount into the user's home currency."""
    rates = await resolve_home_rates([exp], target_home_currency)
    return convert_expense_with_rates(exp, target_home_currency, rates)


def compute_user_share_home(
    exp: Expense,
    self_member_id: str | None,
    target_home_currency: str,
    rates_by_src: dict[str, Decimal],
) -> Decimal:
    """Return strictly the user's own ("Me") home-currency spend for an expense."""
    if not exp.splits:
        # Non-split expense paid by a companion counts as 0 personal spend for "Me".
        if (
            exp.paid_by_member_id is not None
            and exp.paid_by_member_id != self_member_id
        ):
            return Decimal("0.00")
        return convert_expense_with_rates(exp, target_home_currency, rates_by_src)

    if self_member_id is None:
        return Decimal("0.00")
    my_split = next((s for s in exp.splits if s.member_id == self_member_id), None)
    if my_split is None:
        return Decimal("0.00")

    target = target_home_currency.upper()
    if exp.currency_home.upper() == target:
        return my_split.amount_home.quantize(Decimal("0.01"))
    if exp.currency_original.upper() == target:
        return my_split.amount_original.quantize(Decimal("0.01"))
    rate = rates_by_src[exp.currency_home.upper()]
    return (my_split.amount_home * rate).quantize(Decimal("0.01"))


class ExpenseService:
    """Orchestrates expense CRUD, ownership checks, and home-currency summaries."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def _ensure_trip_owned(self, trip_id: str, user_id: str) -> Trip:
        trip = await self.db.scalar(
            select(Trip).where(Trip.id == trip_id, Trip.user_id == user_id)
        )
        if trip is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found"
            )
        return trip

    async def _validate_expense_links(
        self,
        trip_id: str,
        trip_day_id: str | None,
        itinerary_item_id: str | None,
    ) -> None:
        """Prevent linking an expense across trips or to an item on a different day."""
        if trip_day_id is not None:
            day_exists = await self.db.scalar(
                select(TripDay.id).where(
                    TripDay.id == trip_day_id,
                    TripDay.trip_id == trip_id,
                )
            )
            if day_exists is None:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="trip_day_id does not belong to this trip",
                )
        if itinerary_item_id is not None:
            item_day_id = await self.db.scalar(
                select(DayOption.trip_day_id)
                .join(ItineraryItem, ItineraryItem.day_option_id == DayOption.id)
                .join(TripDay, TripDay.id == DayOption.trip_day_id)
                .where(
                    ItineraryItem.id == itinerary_item_id,
                    TripDay.trip_id == trip_id,
                )
            )
            if item_day_id is None:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="itinerary_item_id does not belong to this trip",
                )
            if trip_day_id is not None and item_day_id != trip_day_id:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="itinerary_item_id does not belong to trip_day_id",
                )

    async def _load_trip_member_ids(self, trip_id: str) -> set[str]:
        rows = (
            await self.db.scalars(
                select(TripMember.id).where(TripMember.trip_id == trip_id)
            )
        ).all()
        return set(rows)

    async def _ensure_self_member(self, trip_id: str) -> TripMember:
        """Guarantee the trip has a default self participant row ordered first."""
        existing = await self.db.scalar(
            select(TripMember).where(
                TripMember.trip_id == trip_id,
                TripMember.is_default_self.is_(True),
            )
        )
        if existing is not None:
            return existing
        self_member = TripMember(
            trip_id=trip_id,
            name="我",
            is_default_self=True,
            avatar_color=SELF_AVATAR_COLOR,
            sort_order=0,
        )
        self.db.add(self_member)
        await self.db.flush()
        return self_member

    async def _apply_splits(
        self,
        expense: Expense,
        trip_id: str,
        split_type: ExpenseSplitType,
        split_inputs: list[ExpenseSplitInput] | None,
        paid_by_member_id: str | None,
    ) -> None:
        """Validate payer/participants and replace ExpenseSplit rows."""
        member_ids = await self._load_trip_member_ids(trip_id)
        if paid_by_member_id is not None and paid_by_member_id not in member_ids:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="paid_by_member_id does not belong to this trip",
            )

        if split_type == ExpenseSplitType.PERSONAL:
            expense.split_type = split_type.value
            if expense.splits:
                expense.splits.clear()
                await self.db.flush()
            return

        if not split_inputs:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Split expenses require at least one participant",
            )

        seen_ids: set[str] = set()
        ordered_inputs: list[ExpenseSplitInput] = []
        for item in split_inputs:
            if item.member_id not in member_ids:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Split participant does not belong to this trip",
                )
            if item.member_id in seen_ids:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Duplicate member_id in splits",
                )
            seen_ids.add(item.member_id)
            ordered_inputs.append(item)

        if split_type == ExpenseSplitType.EQUAL:
            orig_by_member = allocate_equal_original(
                expense.amount_original,
                [row.member_id for row in ordered_inputs],
                expense.currency_original,
            )
        else:
            orig_by_member = {
                row.member_id: row.amount_original.quantize(Decimal("0.01"))
                for row in ordered_inputs
            }
            expected_total = expense.amount_original.quantize(Decimal("0.01"))
            actual_total = sum(orig_by_member.values(), Decimal("0.00"))
            if actual_total != expected_total:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Split amounts must sum to amount_original",
                )

        home_by_member = allocate_proportional_home(
            expense.amount_home,
            list(orig_by_member.items()),
            expense.amount_original,
        )

        expense.split_type = split_type.value
        # Flush deletions first to avoid violating uq_expense_splits_expense_member.
        if expense.splits:
            expense.splits.clear()
            await self.db.flush()

        for member_id, amount_orig in orig_by_member.items():
            expense.splits.append(
                ExpenseSplit(
                    expense_id=expense.id,
                    member_id=member_id,
                    amount_original=amount_orig,
                    amount_home=home_by_member[member_id],
                    is_settled=False,
                )
            )

    async def list_trip_members(
        self, trip_id: str, user_id: str
    ) -> list[TripMemberResponse]:
        await self._ensure_trip_owned(trip_id, user_id)
        rows = (
            await self.db.scalars(
                select(TripMember)
                .where(TripMember.trip_id == trip_id)
                .order_by(TripMember.sort_order.asc(), TripMember.created_at.asc())
            )
        ).all()
        return [TripMemberResponse.model_validate(m) for m in rows]

    async def create_trip_member(
        self, trip_id: str, user_id: str, payload: TripMemberCreate
    ) -> TripMemberResponse:
        await self._ensure_trip_owned(trip_id, user_id)
        # Auto-seed the default self member before adding the first companion.
        await self._ensure_self_member(trip_id)

        max_sort = await self.db.scalar(
            select(func.max(TripMember.sort_order)).where(
                TripMember.trip_id == trip_id
            )
        )
        next_sort = (max_sort or 0) + 1
        color = (
            payload.avatar_color
            or COMPANION_PALETTE[max(0, next_sort - 1) % len(COMPANION_PALETTE)]
        )

        member = TripMember(
            trip_id=trip_id,
            name=payload.name,
            is_default_self=False,
            avatar_color=color,
            sort_order=next_sort,
        )
        self.db.add(member)
        await self.db.commit()
        await self.db.refresh(member)
        return TripMemberResponse.model_validate(member)

    async def update_trip_member(
        self, member_id: str, user_id: str, payload: TripMemberUpdate
    ) -> TripMemberResponse:
        member = await self.db.scalar(
            select(TripMember)
            .join(Trip, Trip.id == TripMember.trip_id)
            .where(TripMember.id == member_id, Trip.user_id == user_id)
        )
        if member is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Member not found"
            )
        updates = payload.model_dump(exclude_unset=True)
        for field, value in updates.items():
            if value is not None:
                setattr(member, field, value)
        await self.db.commit()
        await self.db.refresh(member)
        return TripMemberResponse.model_validate(member)

    async def delete_trip_member(self, member_id: str, user_id: str) -> None:
        member = await self.db.scalar(
            select(TripMember)
            .join(Trip, Trip.id == TripMember.trip_id)
            .where(TripMember.id == member_id, Trip.user_id == user_id)
        )
        if member is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Member not found"
            )
        if member.is_default_self:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot delete the default self member",
            )
        has_split = await self.db.scalar(
            select(ExpenseSplit.id).where(ExpenseSplit.member_id == member_id).limit(1)
        )
        has_paid = await self.db.scalar(
            select(Expense.id)
            .where(Expense.paid_by_member_id == member_id)
            .limit(1)
        )
        has_settlement = await self.db.scalar(
            select(TripSettlement.id)
            .where(
                or_(
                    TripSettlement.from_member_id == member_id,
                    TripSettlement.to_member_id == member_id,
                )
            )
            .limit(1)
        )
        if has_split or has_paid or has_settlement:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Cannot delete member with existing expenses or settlements",
            )
        await self.db.delete(member)
        await self.db.commit()

    async def create_trip_settlement(
        self, trip_id: str, user: User, payload: TripSettlementCreate
    ) -> TripSettlementResponse:
        await self._ensure_trip_owned(trip_id, user.id)
        if payload.from_member_id == payload.to_member_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Settlement sender and recipient must differ",
            )
        member_ids = await self._load_trip_member_ids(trip_id)
        if (
            payload.from_member_id not in member_ids
            or payload.to_member_id not in member_ids
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Settlement members must belong to this trip",
            )
        quantized_amount = payload.amount_home.quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        )
        if quantized_amount <= Decimal("0.00"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Settlement amount_home must be at least 0.01",
            )
        settlement = TripSettlement(
            trip_id=trip_id,
            from_member_id=payload.from_member_id,
            to_member_id=payload.to_member_id,
            amount_home=quantized_amount,
            currency_home=user.home_currency,
            settled_at=payload.settled_at or datetime.now(UTC),
            notes=payload.notes,
        )
        self.db.add(settlement)
        await self.db.commit()
        await self.db.refresh(settlement)
        return TripSettlementResponse.model_validate(settlement)

    async def delete_trip_settlement(
        self, settlement_id: str, user_id: str
    ) -> None:
        settlement = await self.db.scalar(
            select(TripSettlement)
            .join(Trip, Trip.id == TripSettlement.trip_id)
            .where(TripSettlement.id == settlement_id, Trip.user_id == user_id)
        )
        if settlement is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Settlement not found"
            )
        await self.db.delete(settlement)
        await self.db.commit()

    async def list_trip_expenses(
        self, trip_id: str, user: User
    ) -> TripExpensesSummaryResponse:
        await self._ensure_trip_owned(trip_id, user.id)
        expenses = list(
            (
                await self.db.scalars(
                    select(Expense)
                    .where(Expense.trip_id == trip_id)
                    .options(selectinload(Expense.splits))
                    .order_by(Expense.paid_at.desc())
                )
            ).all()
        )
        members = list(
            (
                await self.db.scalars(
                    select(TripMember)
                    .where(TripMember.trip_id == trip_id)
                    .order_by(TripMember.sort_order.asc(), TripMember.created_at.asc())
                )
            ).all()
        )
        settlements = list(
            (
                await self.db.scalars(
                    select(TripSettlement)
                    .where(TripSettlement.trip_id == trip_id)
                    .order_by(
                        TripSettlement.settled_at.desc(),
                        TripSettlement.created_at.desc(),
                    )
                )
            ).all()
        )
        self_member = next((m for m in members if m.is_default_self), None)
        self_member_id = self_member.id if self_member is not None else None

        total_home = Decimal("0.00")
        my_home = Decimal("0.00")
        by_category: dict[str, Decimal] = defaultdict(lambda: Decimal("0.00"))
        rates_by_src = await resolve_home_rates(expenses, user.home_currency)
        for exp in expenses:
            normalized_amount = convert_expense_with_rates(
                exp, user.home_currency, rates_by_src
            )
            total_home += normalized_amount
            my_home += compute_user_share_home(
                exp, self_member_id, user.home_currency, rates_by_src
            )
            by_category[exp.category] += normalized_amount

        return TripExpensesSummaryResponse(
            trip_id=trip_id,
            home_currency=user.home_currency,
            total_home_amount=total_home.quantize(Decimal("0.01")),
            my_home_amount=my_home.quantize(Decimal("0.01")),
            by_category={
                cat: amt.quantize(Decimal("0.01"))
                for cat, amt in by_category.items()
            },
            items=[ExpenseResponse.model_validate(exp) for exp in expenses],
            members=[TripMemberResponse.model_validate(m) for m in members],
            settlements=[TripSettlementResponse.model_validate(s) for s in settlements],
        )

    async def create_expense(
        self,
        trip_id: str,
        user: User,
        payload: ExpenseCreate,
        *,
        live_fx_guard: Callable[[], None] | None = None,
    ) -> ExpenseResponse:
        await self._ensure_trip_owned(trip_id, user.id)
        await self._validate_expense_links(
            trip_id, payload.trip_day_id, payload.itinerary_item_id
        )
        # Resolve live FX outside the write tx when amount_home and rate are omitted.
        if payload.amount_home is not None:
            amount_home = payload.amount_home.quantize(Decimal("0.01"))
            resolved_rate = (amount_home / payload.amount_original).quantize(
                Decimal("0.000001")
            )
            if resolved_rate <= Decimal("0"):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="amount_home produces a non-positive exchange_rate",
                )
        else:
            if payload.exchange_rate is not None:
                resolved_rate = payload.exchange_rate
            elif payload.currency_original.upper() == user.home_currency.upper():
                resolved_rate = Decimal("1.000000")
            else:
                if live_fx_guard is not None:
                    live_fx_guard()
                raw_rate, _, _ = await get_fx_provider().get_rate(
                    payload.currency_original, user.home_currency
                )
                resolved_rate = Decimal(str(raw_rate))

            amount_home = (payload.amount_original * resolved_rate).quantize(
                Decimal("0.01")
            )
        expense = Expense(
            trip_id=trip_id,
            trip_day_id=payload.trip_day_id,
            itinerary_item_id=payload.itinerary_item_id,
            title=payload.title,
            category=payload.category.value,
            amount_original=payload.amount_original,
            currency_original=payload.currency_original,
            exchange_rate=resolved_rate,
            amount_home=amount_home,
            currency_home=user.home_currency,
            paid_at=payload.paid_at or datetime.now(UTC),
            payment_method=payload.payment_method,
            notes=payload.notes,
            paid_by_member_id=payload.paid_by_member_id,
            split_type=payload.split_type.value,
            splits=[],
        )
        self.db.add(expense)
        await self.db.flush()
        await self._apply_splits(
            expense,
            trip_id,
            payload.split_type,
            payload.splits,
            payload.paid_by_member_id,
        )
        await self.db.commit()
        created = await self.db.scalar(
            select(Expense)
            .where(Expense.id == expense.id)
            .options(selectinload(Expense.splits))
        )
        if created is None:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to reload created expense",
            )
        return ExpenseResponse.model_validate(created)

    async def update_expense(
        self,
        expense_id: str,
        user: User,
        payload: ExpenseUpdate,
        *,
        live_fx_guard: Callable[[], None] | None = None,
    ) -> ExpenseResponse:
        expense = await self.db.scalar(
            select(Expense)
            .join(Trip, Trip.id == Expense.trip_id)
            .where(Expense.id == expense_id, Trip.user_id == user.id)
            .options(selectinload(Expense.splits))
        )
        if expense is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Expense not found"
            )

        updates = payload.model_dump(exclude_unset=True)
        raw_splits = updates.pop("splits", None)
        split_type_provided = updates.pop("split_type", None)

        if "trip_day_id" in updates or "itinerary_item_id" in updates:
            effective_day_id = updates.get("trip_day_id", expense.trip_day_id)
            effective_item_id = updates.get(
                "itinerary_item_id", expense.itinerary_item_id
            )
            await self._validate_expense_links(
                expense.trip_id,
                effective_day_id,
                effective_item_id,
            )
        for non_nullable_field in (
            "amount_home",
            "exchange_rate",
            "amount_original",
            "currency_original",
            "title",
            "category",
            "paid_at",
        ):
            if non_nullable_field in updates and updates[non_nullable_field] is None:
                updates.pop(non_nullable_field, None)

        if "category" in updates:
            updates["category"] = updates["category"].value
        if (
            "exchange_rate" not in updates
            and "amount_home" not in updates
            and ("currency_original" in updates or "amount_original" in updates)
        ):
            effective_currency = str(
                updates.get("currency_original", expense.currency_original)
            ).upper()
            currency_changed = (
                "currency_original" in updates
                and effective_currency != expense.currency_original.upper()
            )
            home_currency_stale = (
                str(expense.currency_home).upper() != user.home_currency.upper()
            )
            if currency_changed or home_currency_stale:
                if effective_currency == user.home_currency.upper():
                    updates["exchange_rate"] = Decimal("1.000000")
                else:
                    if live_fx_guard is not None:
                        live_fx_guard()
                    raw_rate, _, _ = await get_fx_provider().get_rate(
                        effective_currency, user.home_currency
                    )
                    updates["exchange_rate"] = Decimal(str(raw_rate))

        amount_changed = any(
            k in updates
            for k in (
                "amount_original",
                "exchange_rate",
                "currency_original",
                "amount_home",
            )
        )
        for field, value in updates.items():
            setattr(expense, field, value)

        if "amount_home" in updates:
            expense.amount_home = expense.amount_home.quantize(Decimal("0.01"))
            derived_rate = (
                expense.amount_home / expense.amount_original
            ).quantize(Decimal("0.000001"))
            if derived_rate <= Decimal("0"):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="amount_home produces a non-positive exchange_rate",
                )
            expense.exchange_rate = derived_rate
            expense.currency_home = user.home_currency
        elif amount_changed:
            expense.amount_home = (
                expense.amount_original * expense.exchange_rate
            ).quantize(Decimal("0.01"))
            expense.currency_home = user.home_currency

        next_split_type = (
            ExpenseSplitType(split_type_provided)
            if split_type_provided is not None
            else ExpenseSplitType(expense.split_type)
        )
        if raw_splits is not None:
            parsed_splits = [ExpenseSplitInput(**row) for row in raw_splits]
            await self._apply_splits(
                expense,
                expense.trip_id,
                next_split_type,
                parsed_splits,
                expense.paid_by_member_id,
            )
        elif (
            split_type_provided is not None
            or "paid_by_member_id" in updates
            or amount_changed
        ):
            existing_inputs = (
                [
                    ExpenseSplitInput(
                        member_id=s.member_id, amount_original=s.amount_original
                    )
                    for s in expense.splits
                ]
                if next_split_type != ExpenseSplitType.PERSONAL
                else None
            )
            await self._apply_splits(
                expense,
                expense.trip_id,
                next_split_type,
                existing_inputs,
                expense.paid_by_member_id,
            )

        await self.db.commit()
        updated = await self.db.scalar(
            select(Expense)
            .where(Expense.id == expense.id)
            .options(selectinload(Expense.splits))
        )
        if updated is None:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to reload updated expense",
            )
        return ExpenseResponse.model_validate(updated)

    async def delete_expense(self, expense_id: str, user_id: str) -> None:
        expense = await self.db.scalar(
            select(Expense)
            .join(Trip, Trip.id == Expense.trip_id)
            .where(Expense.id == expense_id, Trip.user_id == user_id)
        )
        if expense is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Expense not found"
            )
        await self.db.delete(expense)
        await self.db.commit()
