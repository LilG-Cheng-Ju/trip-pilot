"""Pydantic schemas for pre-trip checklist items, saved lists, and imports."""

from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.enums import ChecklistGroup


class ChecklistItemCreate(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    group: ChecklistGroup = ChecklistGroup.TODO
    due_date: date | None = None
    notes: str | None = Field(default=None, max_length=280)

    @field_validator("title")
    @classmethod
    def _clean_title(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Title cannot be blank")
        return stripped

    @field_validator("notes")
    @classmethod
    def _clean_notes(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


class ChecklistItemBatchCreate(BaseModel):
    items: list[ChecklistItemCreate] = Field(min_length=1, max_length=100)


class ChecklistItemUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=160)
    group: ChecklistGroup | None = None
    due_date: date | None = None
    is_done: bool | None = None
    notes: str | None = Field(default=None, max_length=280)
    sort_order: int | None = Field(default=None, ge=0, le=10000)

    @field_validator("title")
    @classmethod
    def _clean_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        if not stripped:
            raise ValueError("Title cannot be blank")
        return stripped

    @field_validator("notes")
    @classmethod
    def _clean_notes(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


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
        stripped = value.strip()
        if not stripped:
            raise ValueError("Entry title cannot be blank")
        return stripped

    @field_validator("notes")
    @classmethod
    def _clean_notes(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


class ChecklistListCreate(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    items: list[ChecklistListEntry] = Field(min_length=1, max_length=100)

    @field_validator("name")
    @classmethod
    def _clean_name(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("List name cannot be blank")
        return stripped


class ChecklistListUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    items: list[ChecklistListEntry] | None = Field(
        default=None, min_length=1, max_length=100
    )

    @field_validator("name")
    @classmethod
    def _clean_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        if not stripped:
            raise ValueError("List name cannot be blank")
        return stripped


class ChecklistListResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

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


class ImportChecklistRequest(BaseModel):
    preset_ids: list[str] = Field(default_factory=list, max_length=20)
    saved_list_ids: list[str] = Field(default_factory=list, max_length=20)
    source_trip_id: str | None = None
    lang: str = Field(default="zh-TW", max_length=16)


class ImportChecklistResponse(BaseModel):
    added_count: int
    skipped_duplicates: int
    added_items: list[ChecklistItemResponse]
