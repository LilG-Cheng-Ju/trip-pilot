"""Pydantic schemas for actual trip expenses and category breakdowns."""

import re
from datetime import datetime
from decimal import ROUND_HALF_UP, Decimal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.core.constants import ISO_CURRENCY_CODE_LENGTH, MAX_NOTES_LENGTH
from app.models.enums import ExpenseCategory, ExpenseSplitType

_ISO_CURRENCY_RE = re.compile(r"^[A-Za-z]{3}$")


def normalize_currency_code(value: str) -> str:
    """Trim, uppercase, and enforce a strict 3-letter ASCII alpha currency code."""
    cleaned = value.strip().upper()
    if not _ISO_CURRENCY_RE.fullmatch(cleaned):
        raise ValueError("Currency code must be a 3-letter ISO alpha code")
    return cleaned


class TripMemberCreate(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    avatar_color: str | None = Field(default=None, max_length=16)

    @field_validator("name")
    @classmethod
    def _strip_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Member name cannot be blank")
        return cleaned


class TripMemberUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=60)
    avatar_color: str | None = Field(default=None, max_length=16)

    @field_validator("name")
    @classmethod
    def _strip_optional_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Member name cannot be blank")
        return cleaned


class TripMemberResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    trip_id: str
    name: str
    is_default_self: bool
    avatar_color: str
    sort_order: int
    created_at: datetime


class ExpenseSplitInput(BaseModel):
    member_id: str
    amount_original: Decimal = Field(default=Decimal("0"), ge=Decimal("0"))


class ExpenseSplitResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    member_id: str
    amount_original: Decimal
    amount_home: Decimal
    is_settled: bool


class TripSettlementCreate(BaseModel):
    from_member_id: str
    to_member_id: str
    amount_home: Decimal = Field(gt=Decimal("0"))
    settled_at: datetime | None = None
    notes: str | None = Field(default=None, max_length=MAX_NOTES_LENGTH)

    @field_validator("amount_home")
    @classmethod
    def _validate_quantized_amount_home(cls, value: Decimal) -> Decimal:
        quantized = value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        if quantized <= Decimal("0.00"):
            raise ValueError("amount_home must round to at least 0.01")
        return quantized


class TripSettlementResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    trip_id: str
    from_member_id: str
    to_member_id: str
    amount_home: Decimal
    currency_home: str
    settled_at: datetime
    notes: str | None


class ExpenseCreate(BaseModel):
    trip_day_id: str | None = None
    itinerary_item_id: str | None = None
    title: str = Field(min_length=1, max_length=200)
    category: ExpenseCategory = ExpenseCategory.OTHER
    amount_original: Decimal = Field(gt=Decimal("0"))
    currency_original: str = Field(
        min_length=ISO_CURRENCY_CODE_LENGTH,
        max_length=ISO_CURRENCY_CODE_LENGTH,
        pattern=r"^[A-Za-z]{3}$",
    )
    exchange_rate: Decimal | None = Field(default=None, gt=Decimal("0"))
    amount_home: Decimal | None = Field(default=None, gt=Decimal("0"))
    paid_at: datetime | None = None
    payment_method: str | None = Field(default=None, max_length=60)
    notes: str | None = Field(default=None, max_length=MAX_NOTES_LENGTH)
    paid_by_member_id: str | None = None
    split_type: ExpenseSplitType = ExpenseSplitType.PERSONAL
    splits: list[ExpenseSplitInput] | None = None

    @field_validator("currency_original", mode="before")
    @classmethod
    def _upper_currency(cls, value: object) -> object:
        if isinstance(value, str):
            return normalize_currency_code(value)
        return value


class ExpenseUpdate(BaseModel):
    trip_day_id: str | None = None
    itinerary_item_id: str | None = None
    title: str | None = Field(default=None, min_length=1, max_length=200)
    category: ExpenseCategory | None = None
    amount_original: Decimal | None = Field(default=None, gt=Decimal("0"))
    currency_original: str | None = Field(
        default=None,
        min_length=ISO_CURRENCY_CODE_LENGTH,
        max_length=ISO_CURRENCY_CODE_LENGTH,
        pattern=r"^[A-Za-z]{3}$",
    )
    exchange_rate: Decimal | None = Field(default=None, gt=Decimal("0"))
    amount_home: Decimal | None = Field(default=None, gt=Decimal("0"))
    paid_at: datetime | None = None
    payment_method: str | None = Field(default=None, max_length=60)
    notes: str | None = Field(default=None, max_length=MAX_NOTES_LENGTH)
    paid_by_member_id: str | None = None
    split_type: ExpenseSplitType | None = None
    splits: list[ExpenseSplitInput] | None = None

    @field_validator("currency_original", mode="before")
    @classmethod
    def _upper_currency(cls, value: object) -> object:
        if value is None:
            return None
        if isinstance(value, str):
            return normalize_currency_code(value)
        return value


class ExpenseResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    trip_id: str
    trip_day_id: str | None
    itinerary_item_id: str | None
    title: str
    category: ExpenseCategory
    amount_original: Decimal
    currency_original: str
    exchange_rate: Decimal
    amount_home: Decimal
    currency_home: str
    paid_at: datetime
    payment_method: str | None
    notes: str | None
    paid_by_member_id: str | None = None
    split_type: ExpenseSplitType = ExpenseSplitType.PERSONAL
    splits: list[ExpenseSplitResponse] = Field(default_factory=list)


class TripExpensesSummaryResponse(BaseModel):
    trip_id: str
    home_currency: str
    total_home_amount: Decimal
    my_home_amount: Decimal = Decimal("0.00")
    by_category: dict[str, Decimal]
    items: list[ExpenseResponse]
    members: list[TripMemberResponse] = Field(default_factory=list)
    settlements: list[TripSettlementResponse] = Field(default_factory=list)
