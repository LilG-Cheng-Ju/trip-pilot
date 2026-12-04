"""Pydantic schemas for pre-trip checklist items, saved lists, and imports."""

from datetime import date, datetime
from typing import Self

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.core.constants import (
    MAX_CHECKLIST_BATCH_ITEMS,
    MAX_CHECKLIST_IMPORT_SOURCE_IDS,
    MAX_SAVED_CHECKLIST_ENTRIES,
)
from app.models.enums import ChecklistGroup

_SOURCE_ID_MAX_LENGTH = 64


def checklist_dedup_key(group: str, title: str) -> tuple[str, str]:
    """Return the canonical (group, title) key used for checklist deduplication."""
    return (str(group), title.strip().casefold())


def _strip_required(value: str, label: str) -> str:
    stripped = value.strip()
    if not stripped:
        raise ValueError(f"{label} cannot be blank")
    return stripped


def _strip_optional(value: str | None) -> str | None:
    if value is None:
        return None
    return value.strip() or None


def _blank_to_none(value: object) -> object:
    if isinstance(value, str) and not value.strip():
        return None
    return value


def _reject_explicit_nulls(model: BaseModel, field_names: tuple[str, ...]) -> None:
    # PATCH semantics: omitted means "leave unchanged", so an explicit null on a
    # non-nullable column is a client bug that must not be silently ignored.
    for name in field_names:
        if name in model.model_fields_set and getattr(model, name) is None:
            raise ValueError(f"{name} cannot be null")


class ChecklistItemCreate(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    group: ChecklistGroup = ChecklistGroup.TODO
    due_date: date | None = None
    notes: str | None = Field(default=None, max_length=280)

    @field_validator("title")
    @classmethod
    def _clean_title(cls, value: str) -> str:
        return _strip_required(value, "Title")

    @field_validator("notes")
    @classmethod
    def _clean_notes(cls, value: str | None) -> str | None:
        return _strip_optional(value)

    @field_validator("due_date", mode="before")
    @classmethod
    def _blank_due_date(cls, value: object) -> object:
        return _blank_to_none(value)


class ChecklistItemBatchCreate(BaseModel):
    items: list[ChecklistItemCreate] = Field(
        min_length=1, max_length=MAX_CHECKLIST_BATCH_ITEMS
    )


class ChecklistItemUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=160)
    group: ChecklistGroup | None = None
    due_date: date | None = None
    is_done: bool | None = None
    notes: str | None = Field(default=None, max_length=280)
    sort_order: int | None = Field(default=None, ge=0, le=1_000_000)

    @field_validator("title")
    @classmethod
    def _clean_title(cls, value: str | None) -> str | None:
        return None if value is None else _strip_required(value, "Title")

    @field_validator("notes")
    @classmethod
    def _clean_notes(cls, value: str | None) -> str | None:
        return _strip_optional(value)

    @field_validator("due_date", mode="before")
    @classmethod
    def _blank_due_date(cls, value: object) -> object:
        return _blank_to_none(value)

    @model_validator(mode="after")
    def _no_null_for_required_columns(self) -> Self:
        _reject_explicit_nulls(self, ("title", "group", "is_done", "sort_order"))
        return self


class ChecklistItemResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    trip_id: str
    group: ChecklistGroup
    title: str
    due_date: date | None
    is_done: bool
    notes: str | None
    sort_order: int
    created_at: datetime
    updated_at: datetime


class TripChecklistSummary(BaseModel):
    trip_id: str
    total_count: int
    done_count: int
    items: list[ChecklistItemResponse]


class ChecklistListEntry(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    group: ChecklistGroup = ChecklistGroup.PACKING
    notes: str | None = Field(default=None, max_length=280)

    @field_validator("title")
    @classmethod
    def _clean_title(cls, value: str) -> str:
        return _strip_required(value, "Entry title")

    @field_validator("notes")
    @classmethod
    def _clean_notes(cls, value: str | None) -> str | None:
        return _strip_optional(value)


def _dedupe_entries(entries: list[ChecklistListEntry]) -> list[ChecklistListEntry]:
    seen: set[tuple[str, str]] = set()
    unique: list[ChecklistListEntry] = []
    for entry in entries:
        key = checklist_dedup_key(entry.group.value, entry.title)
        if key in seen:
            continue
        seen.add(key)
        unique.append(entry)
    return unique


class ChecklistListCreate(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    items: list[ChecklistListEntry] = Field(
        min_length=1, max_length=MAX_SAVED_CHECKLIST_ENTRIES
    )

    @field_validator("name")
    @classmethod
    def _clean_name(cls, value: str) -> str:
        return _strip_required(value, "List name")

    @field_validator("items")
    @classmethod
    def _dedupe_items(cls, value: list[ChecklistListEntry]) -> list[ChecklistListEntry]:
        return _dedupe_entries(value)


class ChecklistListUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    items: list[ChecklistListEntry] | None = Field(
        default=None, min_length=1, max_length=MAX_SAVED_CHECKLIST_ENTRIES
    )

    @field_validator("name")
    @classmethod
    def _clean_name(cls, value: str | None) -> str | None:
        return None if value is None else _strip_required(value, "List name")

    @field_validator("items")
    @classmethod
    def _dedupe_items(
        cls, value: list[ChecklistListEntry] | None
    ) -> list[ChecklistListEntry] | None:
        return None if value is None else _dedupe_entries(value)

    @model_validator(mode="after")
    def _no_null_for_required_columns(self) -> Self:
        _reject_explicit_nulls(self, ("name", "items"))
        return self


class ChecklistListResponse(BaseModel):
    id: str
    name: str
    items: list[ChecklistListEntry]
    created_at: datetime
    updated_at: datetime


class ChecklistPresetResponse(BaseModel):
    id: str
    name: str
    description: str
    items: list[ChecklistListEntry]


def _clean_source_ids(values: list[str]) -> list[str]:
    seen: set[str] = set()
    cleaned: list[str] = []
    for raw in values:
        value = raw.strip()
        if not value or value in seen:
            continue
        seen.add(value)
        cleaned.append(value)
    return cleaned


class ImportChecklistRequest(BaseModel):
    preset_ids: list[str] = Field(
        default_factory=list, max_length=MAX_CHECKLIST_IMPORT_SOURCE_IDS
    )
    saved_list_ids: list[str] = Field(
        default_factory=list, max_length=MAX_CHECKLIST_IMPORT_SOURCE_IDS
    )
    source_trip_id: str | None = Field(default=None, max_length=_SOURCE_ID_MAX_LENGTH)
    lang: str = Field(default="zh-TW", max_length=16)

    @field_validator("preset_ids", "saved_list_ids")
    @classmethod
    def _dedupe_ids(cls, value: list[str]) -> list[str]:
        if any(len(raw) > _SOURCE_ID_MAX_LENGTH for raw in value):
            raise ValueError(f"IDs must be at most {_SOURCE_ID_MAX_LENGTH} characters")
        return _clean_source_ids(value)

    @field_validator("source_trip_id", mode="before")
    @classmethod
    def _blank_source_trip(cls, value: object) -> object:
        cleaned = _blank_to_none(value)
        return cleaned.strip() if isinstance(cleaned, str) else cleaned

    @model_validator(mode="after")
    def _require_any_source(self) -> Self:
        if not self.preset_ids and not self.saved_list_ids and not self.source_trip_id:
            raise ValueError(
                "Provide at least one of preset_ids, saved_list_ids, or source_trip_id"
            )
        return self


class ImportChecklistResponse(BaseModel):
    added_count: int
    skipped_duplicates: int
    added_items: list[ChecklistItemResponse]
