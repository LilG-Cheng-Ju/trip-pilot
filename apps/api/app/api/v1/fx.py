"""Exchange rate lookup endpoint for low-friction multi-currency expenses."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query
from pydantic import AfterValidator, BaseModel

from app.core.auth import AuthContext
from app.core.rate_limit import require_scope_with_rate_limit
from app.schemas.expense import normalize_currency_code
from app.services.fx_service import get_fx_provider

router = APIRouter(tags=["fx"])
ReadExpensesAuth = Annotated[
    AuthContext, Depends(require_scope_with_rate_limit("expenses:read", "places"))
]


class FxRateResponse(BaseModel):
    from_currency: str
    to_currency: str
    rate: float
    source: str
    cached: bool


@router.get("/fx/rate", response_model=FxRateResponse)
async def get_fx_rate(
    _auth_ctx: ReadExpensesAuth,
    from_currency: Annotated[
        str,
        Query(alias="from"),
        AfterValidator(normalize_currency_code),
    ],
    to_currency: Annotated[
        str,
        Query(alias="to"),
        AfterValidator(normalize_currency_code),
    ],
) -> FxRateResponse:
    """Return the conversion rate for 1 unit of `from` currency into `to` currency."""
    provider = get_fx_provider()
    rate, source, cached = await provider.get_rate(from_currency, to_currency)
    return FxRateResponse(
        from_currency=from_currency,
        to_currency=to_currency,
        rate=rate,
        source=source,
        cached=cached,
    )
