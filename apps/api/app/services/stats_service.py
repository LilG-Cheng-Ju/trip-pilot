"""Business logic for annual and lifetime travel statistics aggregation."""

from collections import defaultdict
from datetime import date
from decimal import Decimal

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
from app.services.airport_service import AirportEntry, get_airport
from app.services.expense_service import compute_user_share_home, resolve_home_rates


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
    ) -> TravelStatsResponse:
        """Aggregate travel metrics across non-archived trips using active options."""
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
                        dist = item.details.get("distance_km")
                        if isinstance(dist, (int, float)):
                            total_flight_km += float(dist)
                        origin_raw = item.details.get("origin_iata")
                        dest_raw = item.details.get("dest_iata")
                        if isinstance(origin_raw, str) and isinstance(dest_raw, str):
                            origin_ap = get_airport(origin_raw)
                            dest_ap = get_airport(dest_raw)
                            if origin_ap and dest_ap and origin_ap.iata != dest_ap.iata:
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
