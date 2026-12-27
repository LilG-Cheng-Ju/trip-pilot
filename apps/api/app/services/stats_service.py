"""Business logic for annual and lifetime travel statistics aggregation."""

import re
from collections import defaultdict
from datetime import UTC, date, datetime, time, timedelta, timezone
from decimal import Decimal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models import DayOption, Expense, ItemType, Trip, TripDay, TripStatus, User
from app.schemas.stats import (
    FlightRouteStat,
    StatsScope,
    TravelStatsResponse,
    TripStatSummary,
)
from app.services.airport_service import AirportEntry, get_airport, haversine_km
from app.services.expense_service import compute_user_share_home, resolve_home_rates

_HHMM_RE = re.compile(r"^(\d{1,2}):(\d{2})(?::(\d{2}))?$")


def _parse_hhmm(raw: str | None) -> time | None:
    """Parse 24-hour HH:MM or HH:MM:SS clock strings into a time value."""
    if not raw:
        return None
    match = _HHMM_RE.fullmatch(raw.strip())
    if match is None:
        return None
    hour, minute, second = int(match[1]), int(match[2]), int(match[3] or 0)
    if not (0 <= hour <= 23 and 0 <= minute <= 59 and 0 <= second <= 59):
        return None
    return time(hour, minute, second)


def _safe_zoneinfo(tz_name: str | None) -> ZoneInfo | timezone:
    """Resolve an IANA timezone name, falling back to UTC when missing or invalid."""
    if not tz_name:
        return UTC
    try:
        return ZoneInfo(tz_name)
    except ZoneInfoNotFoundError:
        return UTC


def has_flight_landed(
    day_date: date,
    start_time: str | None,
    end_time: str | None,
    origin_ap: AirportEntry,
    dest_ap: AirportEntry,
    now_utc: datetime,
) -> bool:
    """Return True once the flight has landed in the destination airport timezone."""
    current_utc = (
        now_utc.astimezone(UTC) if now_utc.tzinfo else now_utc.replace(tzinfo=UTC)
    )
    dest_tz = _safe_zoneinfo(dest_ap.timezone)
    arrival_t = _parse_hhmm(end_time)
    if arrival_t is not None:
        arrival_utc = datetime.combine(day_date, arrival_t, tzinfo=dest_tz).astimezone(
            UTC
        )
        depart_t = _parse_hhmm(start_time)
        if depart_t is not None:
            origin_tz = _safe_zoneinfo(origin_ap.timezone)
            depart_utc = datetime.combine(
                day_date, depart_t, tzinfo=origin_tz
            ).astimezone(UTC)
            # Overnight/red-eye flights land next calendar day when arrival <= depart.
            if arrival_utc <= depart_utc:
                arrival_utc = datetime.combine(
                    day_date + timedelta(days=1), arrival_t, tzinfo=dest_tz
                ).astimezone(UTC)
        return current_utc >= arrival_utc

    day_end_utc = datetime.combine(
        day_date + timedelta(days=1), time(0, 0), tzinfo=dest_tz
    ).astimezone(UTC)
    return current_utc >= day_end_utc


def _is_international_trip(trip: Trip, home_country: str) -> bool:
    trip_countries = {c.upper() for c in (trip.country_codes or [])}
    return any(code != home_country for code in trip_countries)


def _canonical_flight_pair(
    origin_ap: AirportEntry,
    dest_ap: AirportEntry,
    home_country: str,
) -> tuple[AirportEntry, AirportEntry]:
    """Order an airport pair deterministically so round-trips share one key."""
    if origin_ap.country_code == home_country and dest_ap.country_code != home_country:
        return origin_ap, dest_ap
    if dest_ap.country_code == home_country and origin_ap.country_code != home_country:
        return dest_ap, origin_ap
    if origin_ap.iata < dest_ap.iata:
        return origin_ap, dest_ap
    return dest_ap, origin_ap


def _serialize_flight_routes(
    route_map: dict[tuple[str, str], tuple[AirportEntry, AirportEntry, int]],
) -> list[FlightRouteStat]:
    """Serialize aggregated flight pairs sorted by descending segment count."""
    return [
        FlightRouteStat(
            origin_iata=first_ap.iata,
            dest_iata=second_ap.iata,
            origin_country_code=first_ap.country_code,
            dest_country_code=second_ap.country_code,
            origin_lat=first_ap.latitude,
            origin_lng=first_ap.longitude,
            dest_lat=second_ap.latitude,
            dest_lng=second_ap.longitude,
            count=cnt,
        )
        for (first_ap, second_ap, cnt) in sorted(
            route_map.values(),
            key=lambda row: (-row[2], row[0].iata, row[1].iata),
        )
    ]


class StatsService:
    """Aggregates trip, distance, country, and normalized expense statistics."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def get_travel_stats(
        self,
        user: User,
        year: int | None = None,
        scope: StatsScope = "all",
        now_utc: datetime | None = None,
    ) -> TravelStatsResponse:
        """Aggregate travel metrics across non-archived trips using active options."""
        effective_now = now_utc or datetime.now(UTC)
        years_stmt = select(Trip.start_date).where(
            Trip.user_id == user.id,
            Trip.status != TripStatus.ARCHIVED.value,
        )
        available_years = sorted(
            {d.year for d in (await self.db.scalars(years_stmt)).all()},
            reverse=True,
        )

        stmt = (
            select(Trip)
            .where(
                Trip.user_id == user.id,
                Trip.status != TripStatus.ARCHIVED.value,
            )
            .options(
                selectinload(Trip.days)
                .selectinload(TripDay.options)
                .selectinload(DayOption.items),
                selectinload(Trip.expenses).selectinload(Expense.splits),
                selectinload(Trip.members),
            )
        )
        if year is not None:
            stmt = stmt.where(
                Trip.start_date >= date(year, 1, 1),
                Trip.start_date <= date(year, 12, 31),
            )

        home_country = user.home_country_code.upper()
        trips = list((await self.db.scalars(stmt)).all())
        if scope == "domestic":
            trips = [t for t in trips if not _is_international_trip(t, home_country)]
        elif scope == "international":
            trips = [t for t in trips if _is_international_trip(t, home_country)]

        trips.sort(key=lambda t: t.start_date, reverse=True)

        countries: set[str] = set()
        country_visit_counts: dict[str, int] = defaultdict(int)
        domestic_trips = 0
        international_trips = 0
        total_days = 0
        flight_count = 0
        total_flight_km = 0.0
        total_ground_km = 0.0
        total_spend = Decimal("0.00")
        spend_by_category: dict[str, Decimal] = defaultdict(lambda: Decimal("0.00"))
        route_map: dict[tuple[str, str], tuple[AirportEntry, AirportEntry, int]] = {}
        trip_summaries: list[TripStatSummary] = []

        all_expenses = [exp for trip in trips for exp in trip.expenses]
        rates_by_src = await resolve_home_rates(all_expenses, user.home_currency)

        for trip in trips:
            days_count = (trip.end_date - trip.start_date).days + 1
            total_days += days_count
            trip_countries = {c.upper() for c in (trip.country_codes or [])}
            countries.update(trip_countries)
            for code in trip_countries:
                country_visit_counts[code] += 1

            is_intl = _is_international_trip(trip, home_country)
            if is_intl:
                international_trips += 1
            else:
                domestic_trips += 1

            # Count only active_option_id so Plan B backups are never doubled.
            for day in trip.days:
                active_opt = next(
                    (opt for opt in day.options if opt.id == day.active_option_id),
                    None,
                )
                if active_opt is None:
                    continue
                total_ground_km += active_opt.cached_ground_distance_km
                for item in active_opt.items:
                    if not item.is_selected:
                        continue
                    if item.type == ItemType.FLIGHT.value:
                        flight_count += 1
                        origin_raw = item.details.get("origin_iata")
                        dest_raw = item.details.get("dest_iata")
                        origin_ap = (
                            get_airport(origin_raw)
                            if isinstance(origin_raw, str)
                            else None
                        )
                        dest_ap = (
                            get_airport(dest_raw)
                            if isinstance(dest_raw, str)
                            else None
                        )
                        dist = item.details.get("distance_km")
                        if (
                            isinstance(dist, (int, float))
                            and not isinstance(dist, bool)
                            and float(dist) > 0
                        ):
                            total_flight_km += float(dist)
                        elif (
                            origin_ap is not None
                            and dest_ap is not None
                            and origin_ap.iata != dest_ap.iata
                        ):
                            # Fallback Great-Circle distance when distance_km is absent.
                            total_flight_km += haversine_km(
                                origin_ap.latitude,
                                origin_ap.longitude,
                                dest_ap.latitude,
                                dest_ap.longitude,
                            )
                        if (
                            origin_ap is not None
                            and dest_ap is not None
                            and origin_ap.iata != dest_ap.iata
                            and has_flight_landed(
                                day.date,
                                item.start_time,
                                item.end_time,
                                origin_ap,
                                dest_ap,
                                effective_now,
                            )
                        ):
                            first_ap, second_ap = _canonical_flight_pair(
                                origin_ap, dest_ap, home_country
                            )
                            key = (first_ap.iata, second_ap.iata)
                            prev = route_map.get(key)
                            route_map[key] = (
                                first_ap,
                                second_ap,
                                (prev[2] + 1) if prev else 1,
                            )

            self_member = next((m for m in trip.members if m.is_default_self), None)
            self_member_id = self_member.id if self_member is not None else None
            trip_spend = Decimal("0.00")
            for exp in trip.expenses:
                normalized_amount = compute_user_share_home(
                    exp, self_member_id, user.home_currency, rates_by_src
                )
                trip_spend += normalized_amount
                total_spend += normalized_amount
                if normalized_amount > Decimal("0.00"):
                    spend_by_category[exp.category] += normalized_amount

            trip_summaries.append(
                TripStatSummary(
                    id=trip.id,
                    title=trip.title,
                    start_date=trip.start_date,
                    end_date=trip.end_date,
                    days=days_count,
                    country_codes=sorted(trip_countries),
                    is_international=is_intl,
                    spend_home=trip_spend.quantize(Decimal("0.01")),
                )
            )

        avg_per_day = (
            (total_spend / Decimal(total_days)).quantize(Decimal("0.01"))
            if total_days > 0
            else Decimal("0.00")
        )

        return TravelStatsResponse(
            year=year,
            scope=scope,
            home_country_code=home_country,
            home_currency=user.home_currency,
            available_years=available_years,
            total_trips=len(trips),
            domestic_trips=domestic_trips,
            international_trips=international_trips,
            countries_visited=sorted(countries),
            country_visit_counts=dict(
                sorted(country_visit_counts.items(), key=lambda kv: (-kv[1], kv[0]))
            ),
            total_travel_days=total_days,
            flight_count=flight_count,
            total_flight_distance_km=round(total_flight_km, 2),
            total_ground_distance_km=round(total_ground_km, 2),
            total_spend_home=total_spend.quantize(Decimal("0.01")),
            avg_spend_per_day=avg_per_day,
            spend_by_category={
                cat: amt.quantize(Decimal("0.01"))
                for cat, amt in spend_by_category.items()
            },
            trips=trip_summaries,
            flight_routes=_serialize_flight_routes(route_map),
        )
