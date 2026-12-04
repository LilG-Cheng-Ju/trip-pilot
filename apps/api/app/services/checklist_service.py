"""Business logic for pre-trip checklist items, saved lists, and imports."""

import logging
from collections.abc import Sequence
from dataclasses import dataclass, field

from fastapi import HTTPException, status
from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.constants import (
    MAX_CHECKLIST_IMPORT_CANDIDATES,
    MAX_CHECKLIST_ITEMS_PER_TRIP,
    MAX_SAVED_CHECKLIST_LISTS_PER_USER,
)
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
    checklist_dedup_key,
)
from app.services.checklist_presets import (
    get_builtin_preset_entries,
    list_builtin_presets,
)

logger = logging.getLogger(__name__)

DedupKey = tuple[str, str]

# Literal code: Starlette renamed the 422 constant and deprecated the old alias.
_HTTP_UNPROCESSABLE = 422


def parse_saved_entries(
    raw: object, *, list_id: str | None = None
) -> list[ChecklistListEntry]:
    """Parse stored saved-list JSON, skipping malformed legacy entries.

    The JSON column is not schema-enforced by the database, so one bad entry
    must not turn every read of the user's library into a 500.
    """
    if not isinstance(raw, list):
        if raw is not None:
            logger.warning("Saved checklist list %s has non-list items JSON", list_id)
        return []
    entries: list[ChecklistListEntry] = []
    skipped = 0
    for value in raw:
        try:
            entries.append(ChecklistListEntry.model_validate(value))
        except ValidationError:
            skipped += 1
    if skipped:
        logger.warning(
            "Skipped %d malformed entries in saved checklist list %s",
            skipped,
            list_id,
        )
    return entries


def saved_list_to_response(saved: ChecklistList) -> ChecklistListResponse:
    """Build an API response for a saved list using defensive entry parsing."""
    return ChecklistListResponse(
        id=saved.id,
        name=saved.name,
        items=parse_saved_entries(saved.items, list_id=saved.id),
        created_at=saved.created_at,
        updated_at=saved.updated_at,
    )


@dataclass
class _TripChecklistIndex:
    """Snapshot of a trip's checklist used for dedup, caps, and ordering."""

    count: int = 0
    next_sort_order: int = 0
    ids_by_key: dict[DedupKey, set[str]] = field(default_factory=dict)

    def conflicts(self, key: DedupKey, exclude_id: str | None = None) -> bool:
        return bool(self.ids_by_key.get(key, set()) - {exclude_id})


def _ensure_trip_capacity(existing_count: int, adding: int) -> None:
    if existing_count + adding <= MAX_CHECKLIST_ITEMS_PER_TRIP:
        return
    remaining = max(0, MAX_CHECKLIST_ITEMS_PER_TRIP - existing_count)
    raise HTTPException(
        status_code=_HTTP_UNPROCESSABLE,
        detail=(
            f"Checklist limit reached: a trip can hold at most "
            f"{MAX_CHECKLIST_ITEMS_PER_TRIP} items ({remaining} slots left, "
            f"{adding} requested)."
        ),
    )


def _duplicate_item_error() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail="An item with the same title already exists in this group.",
    )


class ChecklistService:
    """Manages per-trip checklist items and personal reusable saved lists."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def _require_owned_trip(
        self, trip_id: str, user_id: str, *, lock: bool = False
    ) -> Trip:
        stmt = select(Trip).where(Trip.id == trip_id, Trip.user_id == user_id)
        if lock:
            # Row lock on the parent trip serializes concurrent checklist writers
            # (double-submits, MCP retries) so dedup and caps hold on PostgreSQL.
            # SQLite omits FOR UPDATE; its single-writer lock already serializes.
            stmt = stmt.with_for_update()
        trip = await self.db.scalar(stmt)
        if trip is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found"
            )
        return trip

    async def _lock_trip(self, trip_id: str) -> None:
        await self.db.execute(
            select(Trip.id).where(Trip.id == trip_id).with_for_update()
        )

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

    async def _require_owned_saved_lists(
        self, list_ids: Sequence[str], user_id: str
    ) -> list[ChecklistList]:
        if not list_ids:
            return []
        rows = (
            await self.db.scalars(
                select(ChecklistList).where(
                    ChecklistList.id.in_(list_ids), ChecklistList.user_id == user_id
                )
            )
        ).all()
        by_id = {row.id: row for row in rows}
        if any(list_id not in by_id for list_id in list_ids):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Saved list not found",
            )
        return [by_id[list_id] for list_id in list_ids]

    async def _load_trip_index(self, trip_id: str) -> _TripChecklistIndex:
        rows = (
            await self.db.execute(
                select(
                    TripChecklistItem.id,
                    TripChecklistItem.group,
                    TripChecklistItem.title,
                    TripChecklistItem.sort_order,
                ).where(TripChecklistItem.trip_id == trip_id)
            )
        ).all()
        index = _TripChecklistIndex(count=len(rows))
        for item_id, group, title, sort_order in rows:
            key = checklist_dedup_key(group, title)
            index.ids_by_key.setdefault(key, set()).add(item_id)
            index.next_sort_order = max(index.next_sort_order, int(sort_order) + 1)
        return index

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

    async def create_item(
        self, trip_id: str, user_id: str, payload: ChecklistItemCreate
    ) -> ChecklistItemResponse:
        await self._require_owned_trip(trip_id, user_id, lock=True)
        index = await self._load_trip_index(trip_id)
        _ensure_trip_capacity(index.count, 1)
        if index.conflicts(checklist_dedup_key(payload.group.value, payload.title)):
            raise _duplicate_item_error()
        item = TripChecklistItem(
            trip_id=trip_id,
            group=payload.group.value,
            title=payload.title,
            due_date=payload.due_date,
            is_done=False,
            notes=payload.notes,
            sort_order=index.next_sort_order,
        )
        self.db.add(item)
        # Flush populates Python-side defaults (id, timestamps), so no refresh
        # round trip is needed before serializing.
        await self.db.flush()
        response = ChecklistItemResponse.model_validate(item)
        await self.db.commit()
        return response

    async def batch_create_items(
        self, trip_id: str, user_id: str, payload: ChecklistItemBatchCreate
    ) -> ImportChecklistResponse:
        await self._require_owned_trip(trip_id, user_id, lock=True)
        return await self._insert_deduped_items(trip_id, payload.items)

    async def _insert_deduped_items(
        self, trip_id: str, candidates: Sequence[ChecklistItemCreate]
    ) -> ImportChecklistResponse:
        """Insert candidates new to the trip; the caller must hold the trip lock."""
        index = await self._load_trip_index(trip_id)
        seen: set[DedupKey] = set(index.ids_by_key)
        fresh: list[ChecklistItemCreate] = []
        for candidate in candidates:
            key = checklist_dedup_key(candidate.group.value, candidate.title)
            if key in seen:
                continue
            seen.add(key)
            fresh.append(candidate)
        skipped = len(candidates) - len(fresh)

        if not fresh:
            return ImportChecklistResponse(
                added_count=0, skipped_duplicates=skipped, added_items=[]
            )
        _ensure_trip_capacity(index.count, len(fresh))

        added = [
            TripChecklistItem(
                trip_id=trip_id,
                group=candidate.group.value,
                title=candidate.title.strip(),
                due_date=candidate.due_date,
                is_done=False,
                notes=candidate.notes,
                sort_order=index.next_sort_order + offset,
            )
            for offset, candidate in enumerate(fresh)
        ]
        self.db.add_all(added)
        await self.db.flush()
        responses = [ChecklistItemResponse.model_validate(i) for i in added]
        await self.db.commit()
        return ImportChecklistResponse(
            added_count=len(responses),
            skipped_duplicates=skipped,
            added_items=responses,
        )

    async def update_item(
        self, item_id: str, user_id: str, payload: ChecklistItemUpdate
    ) -> ChecklistItemResponse:
        item = await self._require_owned_item(item_id, user_id)
        fields = payload.model_fields_set
        new_title = payload.title if payload.title is not None else item.title
        new_group = payload.group.value if payload.group is not None else item.group

        new_key = checklist_dedup_key(new_group, new_title)
        if new_key != checklist_dedup_key(item.group, item.title):
            await self._lock_trip(item.trip_id)
            index = await self._load_trip_index(item.trip_id)
            if index.conflicts(new_key, exclude_id=item.id):
                raise _duplicate_item_error()

        item.title = new_title
        item.group = new_group
        if "due_date" in fields:
            item.due_date = payload.due_date
        if payload.is_done is not None:
            item.is_done = payload.is_done
        if "notes" in fields:
            item.notes = payload.notes
        if payload.sort_order is not None:
            item.sort_order = payload.sort_order

        await self.db.flush()
        response = ChecklistItemResponse.model_validate(item)
        await self.db.commit()
        return response

    async def delete_item(self, item_id: str, user_id: str) -> None:
        item = await self._require_owned_item(item_id, user_id)
        await self.db.delete(item)
        await self.db.commit()

    async def import_into_trip(
        self, trip_id: str, user_id: str, payload: ImportChecklistRequest
    ) -> ImportChecklistResponse:
        if payload.source_trip_id == trip_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot import checklist from the same trip",
            )
        await self._require_owned_trip(trip_id, user_id, lock=True)
        candidates: list[ChecklistItemCreate] = []

        for preset_id in payload.preset_ids:
            entries = get_builtin_preset_entries(preset_id, lang=payload.lang)
            if entries is None:
                valid_ids = ", ".join(p.id for p in list_builtin_presets())
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Unknown preset: {preset_id}. Valid presets: {valid_ids}",
                )
            candidates.extend(
                ChecklistItemCreate(
                    title=entry.title, group=entry.group, notes=entry.notes
                )
                for entry in entries
            )

        saved_lists = await self._require_owned_saved_lists(
            payload.saved_list_ids, user_id
        )
        for saved in saved_lists:
            candidates.extend(
                ChecklistItemCreate(
                    title=entry.title, group=entry.group, notes=entry.notes
                )
                for entry in parse_saved_entries(saved.items, list_id=saved.id)
            )

        if payload.source_trip_id is not None:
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
            # Completion state and trip-specific due dates are intentionally reset.
            candidates.extend(
                ChecklistItemCreate(
                    title=row.title, group=ChecklistGroup(row.group), notes=row.notes
                )
                for row in src_rows
            )

        unique_count = len(
            {checklist_dedup_key(c.group.value, c.title) for c in candidates}
        )
        if unique_count > MAX_CHECKLIST_IMPORT_CANDIDATES:
            raise HTTPException(
                status_code=_HTTP_UNPROCESSABLE,
                detail=(
                    f"Import too large: {unique_count} unique items exceed the "
                    f"{MAX_CHECKLIST_IMPORT_CANDIDATES}-item per-import limit."
                ),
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
        return [saved_list_to_response(r) for r in rows]

    async def create_saved_list(
        self, user_id: str, payload: ChecklistListCreate
    ) -> ChecklistListResponse:
        # Soft cap: a concurrent create may overshoot by one, which is harmless
        # and avoids locking the user row on every save.
        existing = await self.db.scalar(
            select(func.count())
            .select_from(ChecklistList)
            .where(ChecklistList.user_id == user_id)
        )
        if (existing or 0) >= MAX_SAVED_CHECKLIST_LISTS_PER_USER:
            raise HTTPException(
                status_code=_HTTP_UNPROCESSABLE,
                detail=(
                    f"Saved list limit reached: at most "
                    f"{MAX_SAVED_CHECKLIST_LISTS_PER_USER} lists per user."
                ),
            )
        saved = ChecklistList(
            user_id=user_id,
            name=payload.name,
            items=[entry.model_dump(mode="json") for entry in payload.items],
        )
        self.db.add(saved)
        await self.db.flush()
        response = saved_list_to_response(saved)
        await self.db.commit()
        return response

    async def update_saved_list(
        self, list_id: str, user_id: str, payload: ChecklistListUpdate
    ) -> ChecklistListResponse:
        saved = await self._require_owned_saved_list(list_id, user_id)
        if payload.name is not None:
            saved.name = payload.name
        if payload.items is not None:
            saved.items = [entry.model_dump(mode="json") for entry in payload.items]
        await self.db.flush()
        response = saved_list_to_response(saved)
        await self.db.commit()
        return response

    async def delete_saved_list(self, list_id: str, user_id: str) -> None:
        saved = await self._require_owned_saved_list(list_id, user_id)
        await self.db.delete(saved)
        await self.db.commit()
