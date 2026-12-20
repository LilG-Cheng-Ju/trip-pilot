"""Deterministic currency-aware arithmetic for splitting expenses across members."""

from decimal import ROUND_HALF_UP, Decimal

SELF_AVATAR_COLOR = "#c4924c"
COMPANION_PALETTE: tuple[str, ...] = (
    "#2f5fb3",
    "#2e7d62",
    "#d45d42",
    "#7c5cbf",
    "#1e6f8c",
    "#a34e68",
)
AVATAR_PALETTE: tuple[str, ...] = (SELF_AVATAR_COLOR, *COMPANION_PALETTE)

# Currencies normally spent in whole integer units when splitting equally.
ZERO_DECIMAL_CURRENCIES: frozenset[str] = frozenset(
    {"JPY", "KRW", "TWD", "VND", "IDR", "HUF", "CLP", "ISK"}
)

CENT = Decimal("0.01")


def split_quantum(currency_code: str, total_amount: Decimal | None = None) -> Decimal:
    """Return the rounding step (1.00 or 0.01) for a currency and total amount."""
    if currency_code.upper() in ZERO_DECIMAL_CURRENCIES:
        if total_amount is None:
            return Decimal("1")
        total_q = total_amount.quantize(CENT, rounding=ROUND_HALF_UP)
        # Fall back to cents if a zero-decimal currency total still includes decimals.
        if total_q == total_q.quantize(Decimal("1"), rounding=ROUND_HALF_UP):
            return Decimal("1")
    return CENT


def allocate_equal_original(
    total_original: Decimal,
    member_ids: list[str],
    currency_code: str,
) -> dict[str, Decimal]:
    """Divide total_original evenly across member_ids so shares sum exactly to total."""
    if not member_ids:
        raise ValueError("member_ids must not be empty")
    total_q = total_original.quantize(CENT, rounding=ROUND_HALF_UP)
    step = split_quantum(currency_code, total_q)
    total_units = int((total_q / step).to_integral_value(rounding=ROUND_HALF_UP))
    base_units, remainder = divmod(total_units, len(member_ids))

    allocated: dict[str, Decimal] = {}
    for idx, member_id in enumerate(member_ids):
        units = base_units + (1 if idx < remainder else 0)
        allocated[member_id] = (Decimal(units) * step).quantize(
            CENT, rounding=ROUND_HALF_UP
        )
    return allocated


def allocate_proportional_home(
    total_home: Decimal,
    splits_original: list[tuple[str, Decimal]],
    total_original: Decimal,
) -> dict[str, Decimal]:
    """Allocate home-currency cents using Hamilton's largest remainder."""
    if not splits_original:
        return {}
    total_home_q = total_home.quantize(CENT, rounding=ROUND_HALF_UP)
    total_cents = int((total_home_q / CENT).to_integral_value(rounding=ROUND_HALF_UP))
    denom = total_original.quantize(CENT, rounding=ROUND_HALF_UP)
    if denom <= Decimal("0.00"):
        return {member_id: Decimal("0.00") for member_id, _ in splits_original}

    exact_cents: list[tuple[int, Decimal, Decimal]] = []
    floor_sum = 0
    for idx, (_member_id, amount_orig) in enumerate(splits_original):
        raw_cents = (amount_orig / denom) * Decimal(total_cents)
        floor_c = int(raw_cents)
        floor_sum += floor_c
        exact_cents.append((idx, Decimal(floor_c), raw_cents - Decimal(floor_c)))

    remaining = total_cents - floor_sum
    # Award leftover cents to the largest fractional remainders (tie-break by order).
    exact_cents.sort(key=lambda row: (-row[2], row[0]))
    cents_by_idx = {idx: int(floor_c) for idx, floor_c, _ in exact_cents}
    for idx, _, _ in exact_cents[:max(0, remaining)]:
        cents_by_idx[idx] += 1

    return {
        member_id: (Decimal(cents_by_idx[idx]) * CENT).quantize(CENT)
        for idx, (member_id, _) in enumerate(splits_original)
    }
