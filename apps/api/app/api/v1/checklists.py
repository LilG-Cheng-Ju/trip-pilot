"""Pre-trip checklist items, reusable saved lists, and built-in presets."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import AuthContext, require_scope
from app.core.database import get_db
from app.schemas.checklist import (
    ChecklistItemBatchCreate,
    ChecklistItemCreate,
    ChecklistItemResponse,
    ChecklistItemUpdate,
    ChecklistListCreate,
    ChecklistListResponse,
    ChecklistListUpdate,
    ChecklistPresetResponse,
    ImportChecklistRequest,
    ImportChecklistResponse,
    TripChecklistSummary,
)
from app.services.checklist_presets import list_builtin_presets
from app.services.checklist_service import ChecklistService

router = APIRouter(tags=["checklists"])

ReadTripsAuth = Annotated[AuthContext, Depends(require_scope("trips:read"))]
WriteTripsAuth = Annotated[AuthContext, Depends(require_scope("trips:write"))]
DbSession = Annotated[AsyncSession, Depends(get_db)]


@router.get("/trips/{trip_id}/checklist", response_model=TripChecklistSummary)
async def get_trip_checklist(
    trip_id: str,
    auth_ctx: ReadTripsAuth,
    db: DbSession,
) -> TripChecklistSummary:
    return await ChecklistService(db).list_trip_checklist(trip_id, auth_ctx.user.id)


@router.post(
    "/trips/{trip_id}/checklist",
    response_model=ChecklistItemResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_checklist_item(
    trip_id: str,
    payload: ChecklistItemCreate,
    auth_ctx: WriteTripsAuth,
    db: DbSession,
) -> ChecklistItemResponse:
    return await ChecklistService(db).create_item(trip_id, auth_ctx.user.id, payload)


@router.post(
    "/trips/{trip_id}/checklist/batch",
    response_model=ImportChecklistResponse,
    status_code=status.HTTP_201_CREATED,
)
async def batch_create_checklist_items(
    trip_id: str,
    payload: ChecklistItemBatchCreate,
    auth_ctx: WriteTripsAuth,
    db: DbSession,
) -> ImportChecklistResponse:
    return await ChecklistService(db).batch_create_items(
        trip_id, auth_ctx.user.id, payload
    )


@router.post(
    "/trips/{trip_id}/checklist/import",
    response_model=ImportChecklistResponse,
    status_code=status.HTTP_201_CREATED,
)
async def import_checklist_items(
    trip_id: str,
    payload: ImportChecklistRequest,
    auth_ctx: WriteTripsAuth,
    db: DbSession,
) -> ImportChecklistResponse:
    return await ChecklistService(db).import_into_trip(
        trip_id, auth_ctx.user.id, payload
    )


@router.patch("/checklist-items/{item_id}", response_model=ChecklistItemResponse)
async def update_checklist_item(
    item_id: str,
    payload: ChecklistItemUpdate,
    auth_ctx: WriteTripsAuth,
    db: DbSession,
) -> ChecklistItemResponse:
    return await ChecklistService(db).update_item(item_id, auth_ctx.user.id, payload)


@router.delete(
    "/checklist-items/{item_id}", status_code=status.HTTP_204_NO_CONTENT
)
async def delete_checklist_item(
    item_id: str,
    auth_ctx: WriteTripsAuth,
    db: DbSession,
) -> None:
    await ChecklistService(db).delete_item(item_id, auth_ctx.user.id)


@router.get("/checklist-presets", response_model=list[ChecklistPresetResponse])
async def get_checklist_presets(
    _auth_ctx: ReadTripsAuth,
    lang: Annotated[str, Query(max_length=16)] = "zh-TW",
) -> list[ChecklistPresetResponse]:
    return list_builtin_presets(lang)


@router.get("/checklist-lists", response_model=list[ChecklistListResponse])
async def list_saved_checklist_lists(
    auth_ctx: ReadTripsAuth,
    db: DbSession,
) -> list[ChecklistListResponse]:
    return await ChecklistService(db).list_saved_lists(auth_ctx.user.id)


@router.post(
    "/checklist-lists",
    response_model=ChecklistListResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_saved_checklist_list(
    payload: ChecklistListCreate,
    auth_ctx: WriteTripsAuth,
    db: DbSession,
) -> ChecklistListResponse:
    return await ChecklistService(db).create_saved_list(auth_ctx.user.id, payload)


@router.patch("/checklist-lists/{list_id}", response_model=ChecklistListResponse)
async def update_saved_checklist_list(
    list_id: str,
    payload: ChecklistListUpdate,
    auth_ctx: WriteTripsAuth,
    db: DbSession,
) -> ChecklistListResponse:
    return await ChecklistService(db).update_saved_list(
        list_id, auth_ctx.user.id, payload
    )


@router.delete(
    "/checklist-lists/{list_id}", status_code=status.HTTP_204_NO_CONTENT
)
async def delete_saved_checklist_list(
    list_id: str,
    auth_ctx: WriteTripsAuth,
    db: DbSession,
) -> None:
    await ChecklistService(db).delete_saved_list(list_id, auth_ctx.user.id)
