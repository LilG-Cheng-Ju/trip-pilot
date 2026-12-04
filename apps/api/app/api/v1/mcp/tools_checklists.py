"""MCP tools for pre-trip checklists, built-in presets, and user saved lists."""

from datetime import date
from typing import Any, Literal

from app.api.v1.mcp.runtime import json_text, mcp_server, tool_session
from app.models.enums import ChecklistGroup
from app.schemas.checklist import (
    ChecklistItemBatchCreate,
    ChecklistItemCreate,
    ChecklistItemUpdate,
    ChecklistListCreate,
    ChecklistListEntry,
    ImportChecklistRequest,
)
from app.services.checklist_presets import list_builtin_presets
from app.services.checklist_service import ChecklistService

ChecklistGroupLiteral = Literal["TODO", "PACKING"]


def _parse_due_date(raw: str | None) -> date | None:
    if raw is None:
        return None
    cleaned = raw.strip()
    if not cleaned:
        return None
    return date.fromisoformat(cleaned[:10])


@mcp_server.tool()
async def list_trip_checklist(trip_id: str) -> str:
    """List pre-trip TODOs and packing items (with due dates) for a trip."""
    async with tool_session("trips:read") as ctx:
        summary = await ChecklistService(ctx.db).list_trip_checklist(
            trip_id, ctx.auth_ctx.user.id
        )
        return json_text(summary.model_dump(mode="json"))


@mcp_server.tool()
async def add_checklist_items(
    trip_id: str,
    items: list[dict[str, Any]],
) -> str:
    """Batch-add TODO or PACKING checklist items (deduplicated within group).

    Each object in items accepts: title (required), group ("TODO" | "PACKING",
    default "TODO"), optional due_date ("YYYY-MM-DD"), and optional notes.
    """
    async with tool_session("trips:write") as ctx:
        parsed = [
            ChecklistItemCreate(
                title=str(raw["title"]),
                group=ChecklistGroup(str(raw.get("group", "TODO")).upper()),
                due_date=_parse_due_date(
                    str(raw["due_date"]) if raw.get("due_date") else None
                ),
                notes=str(raw["notes"]) if raw.get("notes") is not None else None,
            )
            for raw in items
        ]
        result = await ChecklistService(ctx.db).batch_create_items(
            trip_id,
            ctx.auth_ctx.user.id,
            ChecklistItemBatchCreate(items=parsed),
        )
        return json_text(result.model_dump(mode="json"))


@mcp_server.tool()
async def update_checklist_item(
    item_id: str,
    title: str | None = None,
    group: ChecklistGroupLiteral | None = None,
    due_date: str | None = None,
    clear_due_date: bool = False,
    is_done: bool | None = None,
    notes: str | None = None,
    clear_notes: bool = False,
) -> str:
    """Update a checklist item's completion, title, group, notes, or due_date."""
    async with tool_session("trips:write") as ctx:
        fields: dict[str, Any] = {}
        if title is not None:
            fields["title"] = title
        if group is not None:
            fields["group"] = ChecklistGroup(group)
        if clear_due_date:
            fields["due_date"] = None
        elif due_date is not None:
            fields["due_date"] = _parse_due_date(due_date)
        if is_done is not None:
            fields["is_done"] = is_done
        if clear_notes:
            fields["notes"] = None
        elif notes is not None:
            fields["notes"] = notes

        updated = await ChecklistService(ctx.db).update_item(
            item_id,
            ctx.auth_ctx.user.id,
            ChecklistItemUpdate(**fields),
        )
        return json_text(updated.model_dump(mode="json"))


@mcp_server.tool()
async def delete_checklist_item(item_id: str) -> str:
    """Delete a pre-trip checklist item by ID."""
    async with tool_session("trips:write") as ctx:
        await ChecklistService(ctx.db).delete_item(item_id, ctx.auth_ctx.user.id)
        return json_text({"deleted": True, "item_id": item_id})


@mcp_server.tool()
async def list_saved_checklists(lang: str = "zh-TW") -> str:
    """List the user's reusable saved lists alongside built-in curated presets."""
    async with tool_session("trips:read") as ctx:
        saved = await ChecklistService(ctx.db).list_saved_lists(
            ctx.auth_ctx.user.id
        )
        presets = list_builtin_presets(lang)
        return json_text(
            {
                "saved_lists": [row.model_dump(mode="json") for row in saved],
                "built_in_presets": [p.model_dump(mode="json") for p in presets],
            }
        )


@mcp_server.tool()
async def create_saved_checklist(
    name: str,
    items: list[dict[str, Any]],
) -> str:
    """Save a named reusable checklist module (with TODO/PACKING entries) for later."""
    async with tool_session("trips:write") as ctx:
        entries = [
            ChecklistListEntry(
                title=str(raw["title"]),
                group=ChecklistGroup(str(raw.get("group", "PACKING")).upper()),
                notes=str(raw["notes"]) if raw.get("notes") is not None else None,
            )
            for raw in items
        ]
        created = await ChecklistService(ctx.db).create_saved_list(
            ctx.auth_ctx.user.id,
            ChecklistListCreate(name=name, items=entries),
        )
        return json_text(created.model_dump(mode="json"))


@mcp_server.tool()
async def import_checklist_into_trip(
    trip_id: str,
    preset_ids: list[str] | None = None,
    saved_list_ids: list[str] | None = None,
    source_trip_id: str | None = None,
    lang: str = "zh-TW",
) -> str:
    """Import built-in presets, saved lists, or a past trip's checklist into a trip."""
    async with tool_session("trips:write") as ctx:
        result = await ChecklistService(ctx.db).import_into_trip(
            trip_id,
            ctx.auth_ctx.user.id,
            ImportChecklistRequest(
                preset_ids=preset_ids or [],
                saved_list_ids=saved_list_ids or [],
                source_trip_id=source_trip_id,
                lang=lang,
            ),
        )
        return json_text(result.model_dump(mode="json"))
