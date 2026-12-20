"""MCP tools for pre-trip checklists, built-in presets, and user saved lists."""

from datetime import date
from typing import Any, Literal

from mcp.server.mcpserver.exceptions import ToolError

from app.api.v1.mcp.runtime import json_text, mcp_server, tool_session
from app.models.enums import ChecklistGroup
from app.schemas.checklist import (
    ChecklistItemBatchCreate,
    ChecklistItemCreate,
    ChecklistItemUpdate,
    ChecklistListCreate,
    ChecklistListEntry,
    ChecklistListUpdate,
    ImportChecklistRequest,
)
from app.services.checklist_presets import list_builtin_presets
from app.services.checklist_service import ChecklistService

ChecklistGroupLiteral = Literal["TODO", "PACKING"]
ChecklistLangLiteral = Literal["zh-TW", "en"]


def _parse_due_date(raw: str | None) -> date | None:
    if raw is None:
        return None
    cleaned = raw.strip()
    if not cleaned:
        return None
    return date.fromisoformat(cleaned)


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
    items: list[ChecklistItemCreate],
) -> str:
    """Batch-add up to 100 TODO or PACKING items to a trip.

    Titles are deduplicated case-insensitively within each group (existing
    matches are skipped and counted in `skipped_duplicates`). A trip holds at
    most 300 checklist items. `due_date` is optional ISO YYYY-MM-DD.
    """
    async with tool_session("trips:write") as ctx:
        result = await ChecklistService(ctx.db).batch_create_items(
            trip_id,
            ctx.auth_ctx.user.id,
            ChecklistItemBatchCreate(items=items),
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
    """Update a checklist item's completion, title, group, notes, or due_date.

    Omitted fields stay unchanged; use `clear_due_date` / `clear_notes` to
    remove values. Renaming or regrouping into an existing item fails.
    """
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
async def list_saved_checklists(
    lang: ChecklistLangLiteral = "zh-TW",
    include_items: bool = False,
) -> str:
    """List the user's saved lists and built-in presets for import.

    Returns compact `{id, name, item_count}` summaries by default; pass
    `include_items=true` to also return every entry. Preset names and entries
    are localized by `lang` ("zh-TW" or "en").
    """
    async with tool_session("trips:read") as ctx:
        saved = await ChecklistService(ctx.db).list_saved_lists(
            ctx.auth_ctx.user.id
        )
        presets = list_builtin_presets(lang)
        if include_items:
            saved_payload = [row.model_dump(mode="json") for row in saved]
            preset_payload = [p.model_dump(mode="json") for p in presets]
        else:
            saved_payload = [
                {
                    "id": row.id,
                    "name": row.name,
                    "item_count": len(row.items),
                    "updated_at": row.updated_at.isoformat(),
                }
                for row in saved
            ]
            preset_payload = [
                {
                    "id": p.id,
                    "name": p.name,
                    "description": p.description,
                    "item_count": len(p.items),
                }
                for p in presets
            ]
        return json_text(
            {"saved_lists": saved_payload, "built_in_presets": preset_payload}
        )


@mcp_server.tool()
async def create_saved_checklist(
    name: str,
    items: list[ChecklistListEntry],
) -> str:
    """Save a named reusable list of up to 100 TODO/PACKING entries (max 50 lists)."""
    async with tool_session("trips:write") as ctx:
        created = await ChecklistService(ctx.db).create_saved_list(
            ctx.auth_ctx.user.id,
            ChecklistListCreate(name=name, items=items),
        )
        return json_text(created.model_dump(mode="json"))


@mcp_server.tool()
async def update_saved_checklist(
    list_id: str,
    name: str | None = None,
    items: list[ChecklistListEntry] | None = None,
) -> str:
    """Rename a saved list and/or replace all of its entries (full overwrite)."""
    async with tool_session("trips:write") as ctx:
        if name is None and items is None:
            raise ToolError("Provide `name` and/or `items` to update.")
        fields: dict[str, Any] = {}
        if name is not None:
            fields["name"] = name
        if items is not None:
            fields["items"] = items
        updated = await ChecklistService(ctx.db).update_saved_list(
            list_id, ctx.auth_ctx.user.id, ChecklistListUpdate(**fields)
        )
        return json_text(updated.model_dump(mode="json"))


@mcp_server.tool()
async def delete_saved_checklist(list_id: str) -> str:
    """Delete one of the user's saved checklist lists by ID."""
    async with tool_session("trips:write") as ctx:
        await ChecklistService(ctx.db).delete_saved_list(
            list_id, ctx.auth_ctx.user.id
        )
        return json_text({"deleted": True, "list_id": list_id})


@mcp_server.tool()
async def import_checklist_into_trip(
    trip_id: str,
    preset_ids: list[str] | None = None,
    saved_list_ids: list[str] | None = None,
    source_trip_id: str | None = None,
    lang: ChecklistLangLiteral = "zh-TW",
) -> str:
    """Import built-in presets, saved lists, and/or another trip's checklist.

    Provide at least one source. `lang` ("zh-TW" or "en") selects the language
    of built-in preset titles, so match it to the user's language. Existing
    titles are skipped; completion and due dates are reset when cloning a trip.
    """
    async with tool_session("trips:write") as ctx:
        if (
            not preset_ids
            and not saved_list_ids
            and not (source_trip_id or "").strip()
        ):
            raise ToolError(
                "Provide at least one of preset_ids, saved_list_ids, "
                "or source_trip_id."
            )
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
