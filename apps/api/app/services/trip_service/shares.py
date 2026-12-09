"""Read-only trip sharing links and privacy-filtered public trip projection."""

import copy
import secrets
import uuid
from collections import Counter
from datetime import UTC, datetime

from fastapi import HTTPException, status

from app.models import (
    DayOption,
    ItineraryItem,
    Trip,
    TripDay,
    TripShare,
    TripStatus,
)
from app.schemas.trip import (
    DayOptionResponse,
    ItineraryItemResponse,
    PublicTripResponse,
    ShareVisibilityPolicy,
    TripDayResponse,
    TripShareCreate,
    sanitize_item_for_share,
)
from app.services.trip_service.days import TripDaysMixin


class TripSharesMixin(TripDaysMixin):
    """Share-link lifecycle and sanitized public itinerary projection."""

    async def create_share(
        self, trip_id: str, user_id: str, payload: TripShareCreate
    ) -> TripShare:
        await self.get_trip_detail(trip_id, user_id)
        share = TripShare(
            trip_id=trip_id,
            token=secrets.token_urlsafe(24),
            label=payload.label,
            visibility_policy=payload.visibility_policy.model_dump(),
            expires_at=payload.expires_at,
        )
        self.db.add(share)
        await self.db.commit()
        await self.db.refresh(share)
        return share

    async def list_shares(self, trip_id: str, user_id: str) -> list[TripShare]:
        await self.get_trip_detail(trip_id, user_id)
        return await self.repo.list_shares(trip_id, user_id)

    async def revoke_share(self, trip_id: str, share_id: str, user_id: str) -> None:
        shares = await self.list_shares(trip_id, user_id)
        target = next((s for s in shares if s.id == share_id), None)
        if target is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Share link not found"
            )
        target.revoked_at = datetime.now(UTC)
        await self.db.commit()

    async def get_public_trip(self, share_token: str) -> PublicTripResponse:
        share = await self.repo.get_share_by_token(share_token)
        now = datetime.now(UTC)
        if share is None or share.revoked_at is not None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Share link not found or revoked",
            )
        if share.expires_at is not None:
            expires = (
                share.expires_at
                if share.expires_at.tzinfo is not None
                else share.expires_at.replace(tzinfo=UTC)
            )
            if expires <= now:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Share link has expired",
                )

        policy = ShareVisibilityPolicy.model_validate(share.visibility_policy)
        trip = share.trip

        sanitized_days: list[TripDayResponse] = []
        for day in trip.days:
            visible_options = (
                day.options
                if policy.include_backup_options
                else [opt for opt in day.options if opt.id == day.active_option_id]
            )
            sanitized_options: list[DayOptionResponse] = []
            for opt in visible_options:
                visible_items = [
                    sanitize_item_for_share(
                        ItineraryItemResponse.model_validate(item), policy
                    )
                    for item in opt.items
                    if policy.include_backup_options or item.is_selected
                ]
                sanitized_options.append(
                    DayOptionResponse(
                        id=opt.id,
                        trip_day_id=opt.trip_day_id,
                        label=opt.label,
                        sort_order=opt.sort_order,
                        summary_notes=(
                            opt.summary_notes if policy.include_notes else None
                        ),
                        cached_ground_distance_km=opt.cached_ground_distance_km,
                        cached_distance_is_approx=opt.cached_distance_is_approx,
                        items=visible_items,
                        # Omit OSRM polylines; public share maps render
                        # editorial curves client-side.
                        route_segments=[],
                    )
                )
            sanitized_days.append(
                TripDayResponse(
                    id=day.id,
                    trip_id=day.trip_id,
                    day_index=day.day_index,
                    date=day.date,
                    title=day.title,
                    active_option_id=day.active_option_id,
                    notes=day.notes if policy.include_notes else None,
                    options=sanitized_options,
                )
            )

        return PublicTripResponse(
            title=trip.title,
            destination_summary=trip.destination_summary,
            country_codes=trip.country_codes,
            start_date=trip.start_date,
            end_date=trip.end_date,
            default_currency=trip.default_currency,
            cover_image_url=trip.cover_image_url,
            notes=trip.notes if policy.include_notes else None,
            visibility_policy=policy,
            days=sanitized_days,
        )

    async def clone_public_trip(self, share_token: str, user_id: str) -> Trip:
        """Deep-clone a privacy-filtered shared trip into the target user's account."""
        public_trip = await self.get_public_trip(share_token)

        new_trip = Trip(
            user_id=user_id,
            title=public_trip.title,
            destination_summary=public_trip.destination_summary,
            country_codes=list(public_trip.country_codes),
            start_date=public_trip.start_date,
            end_date=public_trip.end_date,
            default_currency=public_trip.default_currency,
            cover_image_url=public_trip.cover_image_url,
            status=TripStatus.PLANNING.value,
            notes=public_trip.notes,
        )
        self.db.add(new_trip)
        await self.db.flush()

        for src_day in sorted(public_trip.days, key=lambda d: d.day_index):
            new_day = TripDay(
                trip_id=new_trip.id,
                day_index=src_day.day_index,
                date=src_day.date,
                title=src_day.title,
                notes=src_day.notes,
            )
            self.db.add(new_day)
            await self.db.flush()

            option_id_remap: dict[str, str] = {}
            first_option_id: str | None = None

            if src_day.options:
                for opt_idx, src_opt in enumerate(src_day.options):
                    new_opt = DayOption(
                        trip_day_id=new_day.id,
                        label=src_opt.label,
                        sort_order=opt_idx,
                        summary_notes=src_opt.summary_notes,
                        cached_ground_distance_km=src_opt.cached_ground_distance_km,
                        cached_distance_is_approx=src_opt.cached_distance_is_approx,
                    )
                    self.db.add(new_opt)
                    await self.db.flush()
                    option_id_remap[src_opt.id] = new_opt.id
                    if first_option_id is None:
                        first_option_id = new_opt.id

                    # Drop orphaned single-item groups left by share filtering.
                    group_counts = Counter(
                        item.choice_group_id
                        for item in src_opt.items
                        if item.choice_group_id
                    )
                    group_remap: dict[str, str] = {}
                    for src_item in src_opt.items:
                        raw_group = src_item.choice_group_id
                        cloned_group_id: str | None = None
                        if raw_group and group_counts[raw_group] > 1:
                            cloned_group_id = group_remap.setdefault(
                                raw_group, str(uuid.uuid4())
                            )

                        raw_type = (
                            src_item.type.value
                            if hasattr(src_item.type, "value")
                            else str(src_item.type)
                        )
                        self.db.add(
                            ItineraryItem(
                                id=str(uuid.uuid4()),
                                day_option_id=new_opt.id,
                                type=raw_type,
                                sort_order=src_item.sort_order,
                                title=src_item.title,
                                start_time=src_item.start_time,
                                end_time=src_item.end_time,
                                timezone=src_item.timezone,
                                address=src_item.address,
                                latitude=src_item.latitude,
                                longitude=src_item.longitude,
                                google_maps_url=src_item.google_maps_url,
                                notes=src_item.notes,
                                details=copy.deepcopy(dict(src_item.details)),
                                choice_group_id=cloned_group_id,
                                is_selected=src_item.is_selected,
                            )
                        )
            else:
                plan_a = DayOption(
                    trip_day_id=new_day.id,
                    label="Plan A",
                    sort_order=0,
                )
                self.db.add(plan_a)
                await self.db.flush()
                first_option_id = plan_a.id

            new_day.active_option_id = (
                option_id_remap.get(src_day.active_option_id or "") or first_option_id
            )

        await self.db.commit()
        return await self.get_trip_detail(new_trip.id, user_id)
