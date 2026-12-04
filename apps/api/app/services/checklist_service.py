"""Business logic for pre-trip checklist items, saved lists, and imports."""

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import ChecklistList, Trip, TripChecklistItem
from app.models.enums import ChecklistGroup
from app.schemas.checklist import (
    ChecklistItemBatchCreate,
    ChecklistItemCreate,
    ChecklistItemResponse,
    ChecklistItemUpdate,
    ChecklistListCreate,
    ChecklistListEntry,
    ChecklistListResponse,
    ChecklistListUpdate,
    ImportChecklistRequest,
    ImportChecklistResponse,
    TripChecklistSummary,
)
from app.services.checklist_presets import get_builtin_preset_entries


class ChecklistService:
    """Manages per-trip checklist items and personal reusable saved lists."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def _require_owned_trip(self, trip_id: str, user_id: str) -> Trip:
        trip = await self.db.scalar(
            select(Trip).where(Trip.id == trip_id, Trip.user_id == user_id)
        )
        if trip is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found"
            )
        return trip

    async def _require_owned_item(
        self, item_id: str, user_id: str
    ) -> TripChecklistItem:
        stmt = (
            select(TripChecklistItem)
            .join(Trip, TripChecklistItem.trip_id == Trip.id)
            .where(TripChecklistItem.id == item_id, Trip.user_id == user_id)
        )
        item = await self.db.scalar(stmt)
        if item is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Checklist item not found",
            )
        return item

    async def _require_owned_saved_list(
        self, list_id: str, user_id: str
    ) -> ChecklistList:
        saved = await self.db.scalar(
            select(ChecklistList).where(
                ChecklistList.id == list_id, ChecklistList.user_id == user_id
            )
        )
        if saved is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Saved list not found",
            )
        return saved

    async def list_trip_checklist(
        self, trip_id: str, user_id: str
    ) -> TripChecklistSummary:
        await self._require_owned_trip(trip_id, user_id)
        rows = (
            await self.db.scalars(
                select(TripChecklistItem)
                .where(TripChecklistItem.trip_id == trip_id)
                .order_by(
                    TripChecklistItem.sort_order.asc(),
                    TripChecklistItem.created_at.asc(),
                )
            )
        ).all()
        items = [ChecklistItemResponse.model_validate(r) for r in rows]
        done_count = sum(1 for r in rows if r.is_done)
        return TripChecklistSummary(
            trip_id=trip_id,
            total_count=len(items),
            done_count=done_count,
            items=items,
        )

    async def _next_sort_order(self, trip_id: str) -> int:
        current_max = await self.db.scalar(
            select(func.max(TripChecklistItem.sort_order)).where(
                TripChecklistItem.trip_id == trip_id
            )
        )
        return 0 if current_max is None else int(current_max) + 1

    async def create_item(
        self, trip_id: str, user_id: str, payload: ChecklistItemCreate
    ) -> ChecklistItemResponse:
        await self._require_owned_trip(trip_id, user_id)
        next_order = await self._next_sort_order(trip_id)
        item = TripChecklistItem(
            trip_id=trip_id,
            group=payload.group.value,
            title=payload.title,
            due_date=payload.due_date,
            is_done=False,
            notes=payload.notes,
            sort_order=next_order,
        )
        self.db.add(item)
        await self.db.commit()
        await self.db.refresh(item)
        return ChecklistItemResponse.model_validate(item)

    async def batch_create_items(
        self, trip_id: str, user_id: str, payload: ChecklistItemBatchCreate
    ) -> ImportChecklistResponse:
        await self._require_owned_trip(trip_id, user_id)
        return await self._insert_deduped_items(trip_id, payload.items)

    async def _insert_deduped_items(
        self, trip_id: str, candidates: list[ChecklistItemCreate]
    ) -> ImportChecklistResponse:
        existing_rows = (
            await self.db.execute(
                select(TripChecklistItem.group, TripChecklistItem.title).where(
                    TripChecklistItem.trip_id == trip_id
                )
            )
        ).all()
        seen: set[tuple[str, str]] = {
            (row[0], row[1].strip().lower()) for row in existing_rows
        }
        next_order = await self._next_sort_order(trip_id)

        added: list[TripChecklistItem] = []
        skipped = 0
        for candidate in candidates:
            key = (candidate.group.value, candidate.title.strip().lower())
            if key in seen:
                skipped += 1
                continue
            seen.add(key)
            item = TripChecklistItem(
                trip_id=trip_id,
                group=candidate.group.value,
                title=candidate.title.strip(),
                due_date=candidate.due_date,
                is_done=False,
                notes=candidate.notes,
                sort_order=next_order,
            )
            next_order += 1
            self.db.add(item)
            added.append(item)

        if added:
            await self.db.commit()
            for item in added:
                await self.db.refresh(item)

        return ImportChecklistResponse(
            added_count=len(added),
            skipped_duplicates=skipped,
            added_items=[ChecklistItemResponse.model_validate(i) for i in added],
        )

    async def update_item(
        self, item_id: str, user_id: str, payload: ChecklistItemUpdate
    ) -> ChecklistItemResponse:
        item = await self._require_owned_item(item_id, user_id)
        fields = payload.model_fields_set
        if "title" in fields and payload.title is not None:
            item.title = payload.title
        if "group" in fields and payload.group is not None:
            item.group = payload.group.value
        if "due_date" in fields:
            item.due_date = payload.due_date
        if "is_done" in fields and payload.is_done is not None:
            item.is_done = payload.is_done
        if "notes" in fields:
            item.notes = payload.notes
        if "sort_order" in fields and payload.sort_order is not None:
            item.sort_order = payload.sort_order

        await self.db.commit()
        await self.db.refresh(item)
        return ChecklistItemResponse.model_validate(item)

    async def delete_item(self, item_id: str, user_id: str) -> None:
        item = await self._require_owned_item(item_id, user_id)
        await self.db.delete(item)
        await self.db.commit()

    async def import_into_trip(
        self, trip_id: str, user_id: str, payload: ImportChecklistRequest
    ) -> ImportChecklistResponse:
        await self._require_owned_trip(trip_id, user_id)
        candidates: list[ChecklistItemCreate] = []

        for preset_id in payload.preset_ids:
            entries = get_builtin_preset_entries(preset_id, lang=payload.lang)
            if entries is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Unknown preset: {preset_id}",
                )
            candidates.extend(
                ChecklistItemCreate(
                    title=entry.title,
                    group=entry.group,
                    due_date=None,
                    notes=entry.notes,
                )
                for entry in entries
            )

        for list_id in payload.saved_list_ids:
            saved = await self._require_owned_saved_list(list_id, user_id)
            for raw_entry in saved.items or []:
                parsed = ChecklistListEntry.model_validate(raw_entry)
                candidates.append(
                    ChecklistItemCreate(
                        title=parsed.title,
                        group=parsed.group,
                        due_date=None,
                        notes=parsed.notes,
                    )
                )

        if payload.source_trip_id is not None:
            if payload.source_trip_id == trip_id:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Cannot import checklist from the same trip",
                )
            await self._require_owned_trip(payload.source_trip_id, user_id)
            src_rows = (
                await self.db.scalars(
                    select(TripChecklistItem)
                    .where(TripChecklistItem.trip_id == payload.source_trip_id)
                    .order_by(
                        TripChecklistItem.sort_order.asc(),
                        TripChecklistItem.created_at.asc(),
                    )
                )
            ).all()
            # Reset completion and trip-specific due dates when cloning.
            candidates.extend(
                ChecklistItemCreate(
                    title=row.title,
                    group=ChecklistGroup(row.group),
                    due_date=None,
                    notes=row.notes,
                )
                for row in src_rows
            )

        if not candidates:
            return ImportChecklistResponse(
                added_count=0, skipped_duplicates=0, added_items=[]
            )
        return await self._insert_deduped_items(trip_id, candidates)

    async def list_saved_lists(self, user_id: str) -> list[ChecklistListResponse]:
        rows = (
            await self.db.scalars(
                select(ChecklistList)
                .where(ChecklistList.user_id == user_id)
                .order_by(ChecklistList.updated_at.desc())
            )
        ).all()
        return [ChecklistListResponse.model_validate(r) for r in rows]

    async def create_saved_list(
        self, user_id: str, payload: ChecklistListCreate
    ) -> ChecklistListResponse:
        saved = ChecklistList(
            user_id=user_id,
            name=payload.name,
            items=[entry.model_dump(mode="json") for entry in payload.items],
        )
        self.db.add(saved)
        await self.db.commit()
        await self.db.refresh(saved)
        return ChecklistListResponse.model_validate(saved)

    async def update_saved_list(
        self, list_id: str, user_id: str, payload: ChecklistListUpdate
    ) -> ChecklistListResponse:
        saved = await self._require_owned_saved_list(list_id, user_id)
        if payload.name is not None:
            saved.name = payload.name
        if payload.items is not None:
            saved.items = [entry.model_dump(mode="json") for entry in payload.items]
        await self.db.commit()
        await self.db.refresh(saved)
        return ChecklistListResponse.model_validate(saved)

    async def delete_saved_list(self, list_id: str, user_id: str) -> None:
        saved = await self._require_owned_saved_list(list_id, user_id)
        await self.db.delete(saved)
        await self.db.commit()
