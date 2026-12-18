# Checklists Domain Specification

- **Domain**: `checklists`
- **Status**: `Draft (Reverse-Engineered As-Is)`
- **Primary Sources**:
  - Backend:
    - [checklists.py](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/api/app/api/v1/checklists.py)
    - [tools_checklists.py](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/api/app/api/v1/mcp/tools_checklists.py)
    - [discovery.py](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/api/app/api/v1/mcp/discovery.py)
    - [checklist.py (model)](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/api/app/models/checklist.py)
    - [enums.py](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/api/app/models/enums.py)
    - [checklist.py (schema)](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/api/app/schemas/checklist.py)
    - [checklist_service.py](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/api/app/services/checklist_service.py)
    - [checklist_presets.py](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/api/app/services/checklist_presets.py)
    - [constants.py](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/api/app/core/constants.py)
    - [0007_trip_checklists_and_lists.py](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/api/alembic/versions/0007_trip_checklists_and_lists.py)
    - [trip.py (model)](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/api/app/models/trip.py)
    - [user.py (model)](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/api/app/models/user.py)
    - [admin_service.py](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/api/app/services/admin_service.py)
  - Frontend:
    - [checklist.store.ts](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/web/src/app/state/checklist.store.ts)
    - [checklist.state.ts](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/web/src/app/state/checklist/checklist.state.ts)
    - [checklist-base.feature.ts](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/web/src/app/state/checklist/checklist-base.feature.ts)
    - [checklist-items.feature.ts](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/web/src/app/state/checklist/checklist-items.feature.ts)
    - [checklist-library.feature.ts](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/web/src/app/state/checklist/checklist-library.feature.ts)
    - [checklist.utils.ts](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/web/src/app/core/utils/checklist.utils.ts)
    - [tripilot.models.ts](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/web/src/app/core/models/tripilot.models.ts)
    - [tripilot-api.service.ts](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/web/src/app/core/api/tripilot-api.service.ts)
    - [session-cleanup.service.ts](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/web/src/app/core/auth/session-cleanup.service.ts)
    - [trip-brief-page.component.ts](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/web/src/app/features/itinerary/trip-brief-page.component.ts)
    - [trip-checklist-panel.component.ts](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/web/src/app/features/itinerary/trip-checklist-panel.component.ts)
    - [checklist-item-row.component.ts](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/web/src/app/features/itinerary/checklist-item-row.component.ts)
    - [checklist-quick-add.component.ts](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/web/src/app/features/itinerary/checklist-quick-add.component.ts)
    - [checklist-library-modal.component.ts](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/web/src/app/features/itinerary/checklist-library-modal.component.ts)
    - [saved-checklist-editor.component.ts](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/web/src/app/features/itinerary/saved-checklist-editor.component.ts)
  - Tests:
    - [test_checklists.py](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/api/tests/test_checklists.py)
    - [test_mcp_and_llms.py](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/api/tests/test_mcp_and_llms.py)
    - [checklist.utils.spec.ts](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/web/src/app/core/utils/checklist.utils.spec.ts)
    - [trip-checklist-panel.component.spec.ts](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/web/src/app/features/itinerary/trip-checklist-panel.component.spec.ts)
    - [checklist-item-row.component.spec.ts](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/web/src/app/features/itinerary/checklist-item-row.component.spec.ts)
    - [saved-checklist-editor.component.spec.ts](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/web/src/app/features/itinerary/saved-checklist-editor.component.spec.ts)
    - [trip-brief-page.component.spec.ts](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/web/src/app/features/itinerary/trip-brief-page.component.spec.ts)
    - [stores-crud.spec.ts](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/web/src/app/state/stores-crud.spec.ts)
- **Related Specs**:
  - [overview_spec.md](../overview_spec.md)
  - [decisions.md](../decisions.md)
  - [DESIGN.md](../../../DESIGN.md)
  - `trips_and_itinerary` (parent `Trip` lifecycle, active `DayOption`, `STAY` `free_cancellation_deadline`)
  - `public_sharing` (read-only shares and clones omit checklists)
  - `mcp_and_openapi` (`/mcp` runtime and `/gpt-openapi.json` schema pruning)
  - `auth_and_admin` (`require_scope`, invite gate, `AdminService.delete_user`)

---

## 1. Goal, Scope & Non-Goals

### Goal
Provide single-owner pre-trip preparation tracking (`TODO` tasks and `PACKING` items) per trip, reusable personal saved lists, curated bilingual starter templates (`zh-TW` / `en`), multi-source checklist imports, and client-side hotel cancellation deadline surfacing inside the Trip Brief workspace (`/trips/:tripId/brief`).

### Scope
- **Backend persistence & services**: `TripChecklistItem` (`trip_checklist_items`), `ChecklistList` (`checklist_lists`), `ChecklistGroup` (`TODO | PACKING`), `ChecklistService`, and `checklist_presets`.
- **REST & MCP surfaces**: 11 REST endpoints under `/api/v1` and 9 Remote MCP tools under `POST /mcp`.
- **Frontend state & UI**: `ChecklistStore`, `checklist.utils.ts`, and the Trip Brief Prep Checklist tab components (`TripBriefPageComponent`, `TripChecklistPanelComponent`, `ChecklistQuickAddComponent`, `ChecklistItemRowComponent`, `ChecklistLibraryModalComponent`, `SavedChecklistEditorComponent`).

### Non-Goals
- **No public sharing or share-link cloning**: `TripShare` (`GET /api/v1/public/trips/{share_token}`) and `clone_public_trip` (`POST /api/v1/shares/{share_token}/clone`) omit checklist items (`apps/api/app/services/trip_service/shares.py`).
- **No Custom GPT OpenAPI exposure**: All checklist REST prefixes (`/api/v1/trips/{trip_id}/checklist`, `/api/v1/checklist-items`, `/api/v1/checklist-lists`, `/api/v1/checklist-presets`) are excluded from `/gpt-openapi.json` by `_EXCLUDED_GPT_OPENAPI_PREFIXES` (`ADR-06`); AI assistants use Remote MCP tools instead.
- **No offline SWR caching**: Unlike `TripStore` and `ItineraryStore`, `ChecklistStore` does not read from or write to `OfflineCacheService`.
- **No multi-user collaboration or assignees**: Every `TripChecklistItem` belongs solely to its parent `Trip.user_id`, and every `ChecklistList` belongs solely to `User.id`.
- **No due dates on templates**: `ChecklistPresetResponse` and `ChecklistList` store `{ title, group, notes? }` only; cloning from a past trip intentionally resets `due_date` and `is_done`.

---

## 2. Data & State Contracts

### Enumerations & Domain Thresholds
- `ChecklistGroup` (`apps/api/app/models/enums.py`, `apps/web/src/app/core/models/tripilot.models.ts`): `'TODO' | 'PACKING'`.
- Centralized backend constants (`apps/api/app/core/constants.py`):
  - `MAX_CHECKLIST_ITEMS_PER_TRIP = 300`
  - `MAX_CHECKLIST_BATCH_ITEMS = 100`
  - `MAX_CHECKLIST_IMPORT_CANDIDATES = 200`
  - `MAX_SAVED_CHECKLIST_LISTS_PER_USER = 50`
  - `MAX_SAVED_CHECKLIST_ENTRIES = 100` (mirrored on frontend as `MAX_LIST_ENTRIES = 100` in `checklist-library-modal.component.ts` and default `maxEntries = 100` in `saved-checklist-editor.component.ts`)
  - `MAX_CHECKLIST_IMPORT_SOURCE_IDS = 20`
  - `_SOURCE_ID_MAX_LENGTH = 64` (`apps/api/app/schemas/checklist.py`)

### Database Schema (`0007_trip_checklists_and_lists.py`, `models/checklist.py`)

#### `trip_checklist_items` (`TripChecklistItem`)
| Column | SQL Type | Nullable | Default | Constraints / Notes |
|---|---|---|---|---|
| `id` | `String(36)` | No | UUIDv4 string | Primary key |
| `trip_id` | `String(36)` | No | — | FK -> `trips.id` (`ondelete="CASCADE"`), indexed |
| `group` | `String(16)` | No | `'TODO'` | `CHECK ("group" IN ('TODO', 'PACKING'))` |
| `title` | `String(160)` | No | — | Trimmed non-blank enforced at schema layer |
| `due_date` | `Date` | Yes | `None` | ISO `YYYY-MM-DD` |
| `is_done` | `Boolean` | No | `False` | Completion flag |
| `notes` | `String(280)` | Yes | `None` | Optional note (REST/MCP only; hidden in Web UI) |
| `sort_order` | `Integer` | No | `0` | Display tie-breaker (`0..1_000_000` on PATCH) |
| `created_at` | `DateTime(tz)` | No | `utcnow` | UTC timestamp |
| `updated_at` | `DateTime(tz)` | No | `utcnow` | Updated on ORM update (`onupdate=utcnow`) |

- No database-level unique constraint exists on `(trip_id, group, title)`. `[TBD]`

#### `checklist_lists` (`ChecklistList`)
| Column | SQL Type | Nullable | Default | Constraints / Notes |
|---|---|---|---|---|
| `id` | `String(36)` | No | UUIDv4 string | Primary key |
| `user_id` | `String(36)` | No | — | FK -> `users.id` (`ondelete="CASCADE"`), indexed |
| `name` | `String(80)` | No | — | Non-unique per user |
| `items` | `JSON` | No | `list` | JSON array of `{ title, group, notes? }` |
| `created_at` | `DateTime(tz)` | No | `utcnow` | UTC timestamp |
| `updated_at` | `DateTime(tz)` | No | `utcnow` | Updated on ORM update (`onupdate=utcnow`) |

### API Schemas (`apps/api/app/schemas/checklist.py`)
- `checklist_dedup_key(group, title)`: `(str(group), title.strip().casefold())`.
- `ChecklistItemCreate`: `title` (`1..160`, stripped non-blank), `group` (`ChecklistGroup`, default `TODO`), `due_date` (`date | None`, blank strings coerced to `None`), `notes` (`max 280`, blank/whitespace coerced to `None`).
- `ChecklistItemBatchCreate`: `items: list[ChecklistItemCreate]` (`1..100`).
- `ChecklistItemUpdate`: all fields optional (`title`, `group`, `due_date`, `is_done`, `notes`, `sort_order` bounded `0..1_000_000`). Model validator rejects explicit `null` for `title`, `group`, `is_done`, `sort_order`; `due_date: null` and `notes: null` clear the field.
- `ChecklistItemResponse`: `id, trip_id, group, title, due_date, is_done, notes, sort_order, created_at, updated_at`.
- `TripChecklistSummary`: `trip_id, total_count, done_count, items`.
- `ChecklistListEntry`: `title` (`1..160`, stripped non-blank), `group` (default `PACKING`), `notes` (`max 280`, blank coerced to `None`).
- `ChecklistListCreate`: `name` (`1..80`, stripped non-blank), `items` (`1..100` `ChecklistListEntry`, list max length checked prior to deduplication by `checklist_dedup_key`).
- `ChecklistListUpdate`: optional `name`, optional `items` (`1..100` deduped); rejects explicit `null` for `name` or `items`.
- `ChecklistListResponse`: `id, name, items, created_at, updated_at`.
- `ChecklistPresetResponse`: `id, name, description, items`.
- `ImportChecklistRequest`: `preset_ids` (list `<= 20`, item `<= 64`), `saved_list_ids` (list `<= 20`, item `<= 64`), `source_trip_id` (`<= 64`, blank coerced to `None`), `lang` (`max_length=16`, default `"zh-TW"`). IDs are stripped, blanks dropped, and deduplicated preserving order. Requires at least one non-empty source after cleaning.
- `ImportChecklistResponse`: `added_count, skipped_duplicates, added_items`.

### Frontend State & Computed Contracts
- **`ChecklistState`** (`checklist.state.ts`):
  - `tripId: string | null`, `items: ChecklistItem[]`, `presets: ChecklistPreset[]`, `savedLists: ChecklistSavedList[]`, `libraryLocale: string | null`, `loading: boolean`, `libraryLoading: boolean`, `mutating: boolean`, `error: string | null`.
- **`ChecklistRuntime`** (`checklist.state.ts`):
  - `{ sessionEpoch, loadSeq, librarySeq, mutationSeq, pendingMutations, toggleSeqById: Map<string, number> }`.
  - `ChecklistStore.reset()` increments `sessionEpoch`, `loadSeq`, `librarySeq`, `mutationSeq`, sets `pendingMutations = 0`, clears `toggleSeqById`, and restores `initialChecklistState`.
- **Store selectors** (`checklist-base.feature.ts`):
  - `todoItems`: `sortChecklistItems(items.filter(group === 'TODO'))`
  - `packingItems`: `sortChecklistItems(items.filter(group === 'PACKING'))`
  - `totalCount`: `items.length`
  - `doneCount`: `items.filter(is_done).length`
  - `progressPercent`: `total === 0 ? 0 : Math.round((done / total) * 100)`
  - `urgentCount`: count of unchecked items (`!is_done`) across both `TODO` and `PACKING` whose `classifyDueUrgency(due_date)` is `'overdue' | 'today' | 'soon'`.
- **Page-derived signals** (`trip-brief-page.component.ts`, `checklist.utils.ts`):
  - `deadlineAlerts`: `extractTripDeadlineAlerts(store.trip())` -> `TripDeadlineAlert[]` (`{ id, stayTitle, deadline, urgency, daysLeft }`).
  - `currentTripEntries`: `buildSavedEntriesFromItems(checklistStore.items())` -> `ChecklistListEntry[]`.

---

## 3. API & UI Contracts

### REST Endpoints (`/api/v1`)
All endpoints enforce `require_member_auth` (`FRIEND | ADMIN | OWNER`), scope checks via `require_scope`, and attach `Cache-Control: no-store` (`apps/api/app/main.py`).

| Method & Path | Scope | Request | Success | Error Statuses |
|---|---|---|---|---|
| `GET /api/v1/trips/{trip_id}/checklist` | `trips:read` | — | `200 TripChecklistSummary` | `401, 403, 404` |
| `POST /api/v1/trips/{trip_id}/checklist` | `trips:write` | `ChecklistItemCreate` | `201 ChecklistItemResponse` | `401, 403, 404, 409, 422` |
| `POST /api/v1/trips/{trip_id}/checklist/batch` | `trips:write` | `ChecklistItemBatchCreate` | `201 ImportChecklistResponse` | `401, 403, 404, 422` |
| `POST /api/v1/trips/{trip_id}/checklist/import` | `trips:write` | `ImportChecklistRequest` | `201 ImportChecklistResponse` | `400, 401, 403, 404, 422` |
| `PATCH /api/v1/checklist-items/{item_id}` | `trips:write` | `ChecklistItemUpdate` | `200 ChecklistItemResponse` | `401, 403, 404, 409, 422` |
| `DELETE /api/v1/checklist-items/{item_id}` | `trips:write` | — | `204 No Content` | `401, 403, 404` |
| `GET /api/v1/checklist-presets` | `trips:read` | `?lang=zh-TW` (`max 16`) | `200 list[ChecklistPresetResponse]` | `401, 403, 422` |
| `GET /api/v1/checklist-lists` | `trips:read` | — | `200 list[ChecklistListResponse]` | `401, 403` |
| `POST /api/v1/checklist-lists` | `trips:write` | `ChecklistListCreate` | `201 ChecklistListResponse` | `401, 403, 422` |
| `PATCH /api/v1/checklist-lists/{list_id}` | `trips:write` | `ChecklistListUpdate` | `200 ChecklistListResponse` | `401, 403, 404, 422` |
| `DELETE /api/v1/checklist-lists/{list_id}` | `trips:write` | — | `204 No Content` | `401, 403, 404` |

### Remote MCP Tools (`POST /mcp`)
All tools require `require_member_auth` at `/mcp` and `tool_session(scope)` (`tools_checklists.py`, `runtime.py`). Insufficient scope raises JSON-RPC error `-32003`; `HTTPException` and `ValueError` convert to MCP `ToolError` with DB rollback.

| Tool Name | Scope | Parameters & Behavioral Notes |
|---|---|---|
| `list_trip_checklist` | `trips:read` | `(trip_id: str)` -> `TripChecklistSummary` JSON |
| `add_checklist_items` | `trips:write` | `(trip_id: str, items: list[ChecklistItemCreate])` -> delegates to `batch_create_items` (`1..100` items; deduped) |
| `update_checklist_item` | `trips:write` | `(item_id, title?, group?, due_date?, clear_due_date=False, is_done?, notes?, clear_notes=False)` -> `sort_order` not exposed; `due_date` parsed via `date.fromisoformat`; `clear_*=True` wins over non-null value |
| `delete_checklist_item` | `trips:write` | `(item_id: str)` -> `{"deleted": true, "item_id": item_id}` |
| `list_saved_checklists` | `trips:read` | `(lang: "zh-TW" \| "en" = "zh-TW", include_items: bool = False)` -> returns `{saved_lists, built_in_presets}`; compact summaries (`item_count`) when `include_items=False` |
| `create_saved_checklist` | `trips:write` | `(name: str, items: list[ChecklistListEntry])` -> `ChecklistListResponse` JSON |
| `update_saved_checklist` | `trips:write` | `(list_id: str, name?, items?)` -> raises `ToolError` if both `name` and `items` are `None` |
| `delete_saved_checklist` | `trips:write` | `(list_id: str)` -> `{"deleted": true, "list_id": list_id}` |
| `import_checklist_into_trip` | `trips:write` | `(trip_id, preset_ids?, saved_list_ids?, source_trip_id?, lang: "zh-TW" \| "en" = "zh-TW")` -> rejects all-empty sources with `ToolError` before `import_into_trip` |

### Web UI Contract (`/trips/:tripId/brief` -> "Prep Checklist" tab)
- **`TripBriefPageComponent`**: Renders `Trip Dossier` (`summary`) and `Prep Checklist` (`checklist`) tabs with arrow-key roving `tabindex`. Tab displays `{doneCount}/{totalCount}` when `totalCount > 0` and an urgent dot when `urgentCount > 0`. Mount triggers `loadTripChecklist(tripId)` unconditionally. Shows error alert when modal is closed and auto-dismissing status pill (`2800ms`) after imports or save-current.
- **`TripChecklistPanelComponent`**:
  - Hero header (only when `totalCount > 0`): progress fraction, optional `{count} due soon` chip, `Save as My List` button, `Import Lists` button, and `role="progressbar"` bar.
  - Quick-add bar (`ChecklistQuickAddComponent`): always visible.
  - Empty / loading states: two-column skeleton while `loading && totalCount === 0`; `.first-run` prompt with CTA to open Import Lists modal when `totalCount === 0`.
  - Two-column ledger (`totalCount > 0`): `Pre-Trip Tasks` (`TODO`) with top `deadlineAlerts` strip + sorted rows, and `Packing List` (`PACKING`) with sorted rows.
- **`ChecklistQuickAddComponent`**: Group toggle (`TODO` default / `PACKING`; switching to `PACKING` clears `draftDueDate` and hides the date picker), `maxlength="160"` title input, date trigger (`TODO` only), `Add` button (disabled while `mutating` or blank title). Draft clears and input refocuses only on `createSuccessSeq` bump.
- **`ChecklistItemRowComponent`**: Display mode shows check toggle (`aria-pressed`), title, optional `MM/DD` due pill with urgency styling (`overdue` / `today` / `soon`, suppressed when `is_done`), and 3-dot `Edit`/`Delete` menu. Edit mode focuses input on open, syncs `title` and `due_date` on `item` updates, shows date trigger only when `group === 'TODO' || !!due_date`, commits on non-IME `Enter` or Save button, and cancels on `Escape` or Cancel button.
- **`ChecklistLibraryModalComponent`** (`@defer` when open):
  - `save-current` mode: pre-fills `trip.title`, shows `TODO` / `PACKING` counts and 100-item cap notice, slices first 100 entries.
  - `import` mode: `Lists & Templates` tab (My Lists with checkboxes + 3-dot `Edit`/`Delete` requiring inline confirmation, plus Built-in Templates with checkboxes) and `Other Trips` tab (radio group excluding `currentTripId`). Switching tabs clears selections on the prior tab. Supports launching `SavedChecklistEditorComponent` (with `AppModalComponent` dirty-close guard) and returns to list view on `saveCompletedSeq` increment.

---

## 4. Business Rules

- **R-01 — Ownership Isolation**: All trip checklist operations verify `Trip.id == trip_id AND Trip.user_id == user_id` (or join `Trip` for `item_id`); all saved-list operations verify `ChecklistList.id == list_id AND ChecklistList.user_id == user_id`. Missing or unowned resources return `404` (`"Trip not found"`, `"Checklist item not found"`, `"Saved list not found"`).
- **R-02 — Auth Scope & Member Gate**: All REST and MCP checklist operations require an active member (`FRIEND | ADMIN | OWNER`) and scope `trips:read` (list/presets/saved-lists) or `trips:write` (create/batch/import/update/delete). Uninvited `USER` accounts, suspended accounts, and insufficient-scope PATs are rejected (`403` REST / JSON-RPC `-32003` MCP).
- **R-03 — Group Domain**: Checklist items and saved-list entries belong strictly to `'TODO'` or `'PACKING'` (enforced by `ChecklistGroup` enum and DB `CHECK` constraint on `trip_checklist_items`). Defaults are `'TODO'` on `ChecklistItemCreate` and `'PACKING'` on `ChecklistListEntry`.
- **R-04 — Text & Date Normalization**: Titles (`1..160`) and list names (`1..80`) are whitespace-stripped and rejected (`422`) when blank. Optional `notes` (`<= 280`) are stripped and stored as `None` when empty/whitespace. Blank `due_date` strings coerce to `None`.
- **R-05 — Per-Trip Within-Group Case-Insensitive Deduplication `[TBD]`**: Within a trip, uniqueness is keyed by `(group, title.strip().casefold())`. The same title may exist simultaneously in `TODO` and `PACKING`.
  - Single-item create rejects conflicts with `409 Conflict`.
  - Item `PATCH` checks conflicts (`exclude_id = item.id`) only when the normalized `(group, title)` key changes, allowing case-only/whitespace edits on the same row while rejecting collisions with `409`.
  - Batch create and multi-source import skip duplicates (both against existing trip items and earlier candidates in the same operation) and report them in `skipped_duplicates`.
  - `[TBD]`: No database unique constraint backs `(trip_id, group, casefold(title))`, and `update_item` loads the row before acquiring `_lock_trip`.
- **R-06 — Saved List Deduplication & Non-Unique Names**: `ChecklistListCreate` and `ChecklistListUpdate` validate `items` length (`1..100`) first, then deduplicate entries by `(group, title.strip().casefold())` keeping the first entry. Saved list `name` has no uniqueness constraint per user.
- **R-07 — Capacity & Write-Amplification Caps `[TBD]`**:
  - Max `300` items per trip (`MAX_CHECKLIST_ITEMS_PER_TRIP`). Batch/import computes fresh non-duplicate items first: if `0` fresh items remain, it returns `201` (`added_count=0`) even if the trip is at `300` items; otherwise if `existing + adding > 300`, the write fails atomically with `422`.
  - Max `100` items per `/checklist/batch` request (`MAX_CHECKLIST_BATCH_ITEMS`).
  - Max `20` IDs per `preset_ids` or `saved_list_ids` array (`MAX_CHECKLIST_IMPORT_SOURCE_IDS`) and max `200` unique candidates per import (`MAX_CHECKLIST_IMPORT_CANDIDATES`). `[TBD]`: Because `200 < 300`, importing a `source_trip_id` with `201..300` unique items fails with `422`.
  - Max `100` entries per saved list (`MAX_SAVED_CHECKLIST_ENTRIES`).
  - Max `50` saved lists per user (`MAX_SAVED_CHECKLIST_LISTS_PER_USER`), enforced via a soft count check without locking the `User` row (`422` when `>= 50`).
- **R-08 — Append `sort_order` & Query Ordering**: New items created via create, batch, or import receive sequential `sort_order` starting at `max(existing.sort_order + 1, 0)` (starting at `0`). Backend lists trip items ordered by `(sort_order ASC, created_at ASC)` and saved lists ordered by `updated_at DESC`.
- **R-09 — PATCH Null Semantics `[TBD]`**: On `PATCH /checklist-items/{item_id}`, omitted keys leave columns unchanged; explicit `null` clears `due_date` or `notes`, while explicit `null` on `title`, `group`, `is_done`, or `sort_order` fails with `422`. On `PATCH /checklist-lists/{list_id}`, explicit `null` on `name` or `items` fails with `422`. `[TBD]`: Empty REST PATCH `{}` is accepted (`200`), whereas MCP `update_saved_checklist` rejects all-None arguments with `ToolError`.
- **R-10 — Curated Built-In Presets & Localization `[TBD]`**: Four built-in presets exist (`essentials` [6 items], `international` [9 items], `winter` [5 items], `outdoor` [5 items]). `checklist_presets.py` returns English whenever `lang.strip().lower().startswith("en")` and `"zh-TW"` otherwise. `[TBD]`: REST accepts any `<=16`-char `lang` (falling back to `"zh-TW"`), whereas MCP enforces `Literal["zh-TW", "en"]`. Unknown `preset_id` on import returns `404` listing valid preset IDs.
- **R-11 — Multi-Source Import & State Reset `[TBD]`**: `ImportChecklistRequest` requires at least one non-blank source among `preset_ids`, `saved_list_ids`, or `source_trip_id` (`422` otherwise). Self-import (`source_trip_id == trip_id`) is rejected with `400 Bad Request` (`[TBD]`: checked before `_require_owned_trip` ownership verification). Candidates are collected in order `presets -> saved_lists -> source_trip_id`, and all imported items start with `is_done = False` and `due_date = None`.
- **R-12 — Defensive Saved-List JSON Parsing**: `parse_saved_entries` skips non-list JSON and individual invalid entries (logging a warning) so malformed legacy rows do not trigger `500` on `GET /checklist-lists` or `import_into_trip`.
- **R-13 — Cascade & Account Cleanup**: Deleting a `Trip` deletes its `TripChecklistItem` rows (`ON DELETE CASCADE` + ORM `delete-orphan`). `AdminService.delete_user` deletes owned `Trip`s and `ChecklistList`s. Web sign-out invokes `ChecklistStore.reset()` via `SessionCleanupService`.
- **R-14 — Client-Side Display Sorting**: `sortChecklistItems` sorts each group (`TODO`, `PACKING`) with: (1) unchecked (`!is_done`) before checked; (2) among unchecked items only, dated items (`due_date` present) before undated items sorted lexicographically ascending by `due_date`; (3) tie-breakers (and order for undated unchecked and all checked items) by `sort_order ASC`, then `created_at ASC`.
- **R-15 — Due-Date Urgency & Progress Metrics**: `classifyDueUrgency` parses strict `YYYY-MM-DD` in UTC against local calendar `todayIso`: `days < 0 -> 'overdue'`, `days === 0 -> 'today'`, `1 <= days <= 7 -> 'soon'`, `days > 7` or invalid/null -> `'normal'`. Completed items force `'normal'` display urgency and are excluded from `urgentCount()`. `progressPercent` computes `Math.round((done / total) * 100)` (`0` when empty).
- **R-16 — Auto-Extracted `STAY` Cancellation Alerts `[TBD]`**: `extractTripDeadlineAlerts` reads active `DayOption`s and `is_selected === true` `STAY` items across `trip.days` sorted by `day_index`, extracts `details.free_cancellation_deadline`, and deduplicates by `(title.trim().toLowerCase(), deadline)`. `[TBD]`: Alerts render inside `.ledger-body` only when `totalCount > 0` (the `totalCount === 0` first-run view hides them), and `STAY` alerts do not increment `ChecklistStore.urgentCount()` or trigger the Prep tab urgent dot.
- **R-17 — Store Concurrency Guards & Optimistic Updates `[TBD]`**:
  - `loadTripChecklist` clears `items` and `toggleSeqById` only on `tripId` change and drops responses if `sessionEpoch`, `loadSeq`, or `tripId` changed (does not check `mutationSeq`).
  - `toggleItem` applies optimistic `is_done`, leaves `mutating` false, patches only `{ is_done, updated_at }` on resolve, and reverts only that row's `is_done` on error if `(sessionEpoch, loadSeq, tripId, toggleSeq)` still match. `[TBD]`: Concurrent `updateItem` replaces the full `ChecklistItem` row on resolve and can overwrite an in-flight/earlier sibling `toggleItem`'s `is_done`.
  - `deleteItem` removes optimistically (without setting `mutating`) and restores `[...current, removed]` on error if `(sessionEpoch, loadSeq, tripId)` match (`[TBD]`: ignores `mutationSeq` and appends to the tail of `items()`).
  - `createItem`, `updateItem`, `importIntoTrip`, `createSavedList`, `updateSavedList`, and `deleteSavedList` track `pendingMutations` (`mutating: true`) and discard commits if `sessionEpoch` (or `tripId` for trip-scoped mutations) changed.
- **R-18 — Web UI / Backend Surface Divergences `[TBD]`**:
  - Web UI does not expose `notes` display/editing, item `group` changes, `sort_order` editing, or `/checklist/batch` (though `buildSavedEntriesFromItems` and untouched `SavedChecklistEditor` edits preserve existing `notes`).
  - `TripChecklistPanelComponent.handleEditSaved` clears `editingId` synchronously before `updateItem` resolves, closing the inline editor on `409 Conflict` `[TBD]`.
  - `ChecklistLibraryModalComponent.switchTab` clears selections from the other tab (preventing combined Saved + Other Trip import in one UI action), and its open-reset `effect()` tracks `defaultListName` outside `untracked()` `[TBD]`.
  - `SavedChecklistEditorComponent` allows duplicate entries in local draft state (relying on backend dedup on save), counts un-added `entryTitle` text toward `dirty` state, and drops un-added `entryTitle` text on submit.
  - `save-current` mode slices the first 100 entries from `store.items()` (order is DB `sort_order, created_at` plus appended items) and deduplicates via `.toLowerCase()` rather than `.casefold()` `[TBD]`.

---

## 5. Failure, Edge & Security Invariants

- **Cross-User Isolation**: Any read, update, delete, or import referencing another user's `trip_id`, `item_id`, `list_id`, or `source_trip_id` fails with `404` (`ToolError` over MCP) without leaking existence of foreign IDs.
- **Role, Suspension & Scope Enforcement**: `USER` role accounts (prior to invite redemption), suspended users (`is_active=False`), and PATs missing `trips:read` / `trips:write` cannot access any checklist REST endpoint or MCP tool (`401`/`403` REST, JSON-RPC `-32003` MCP).
- **Privacy & Cache Isolation**: Private checklist REST responses and `/mcp` responses always carry `Cache-Control: no-store`. Checklists are excluded from `PublicTripResponse`, shared trip clones, and `/gpt-openapi.json`.
- **PostgreSQL Write Serialization**: `create_item`, `batch_create_items`, and `import_into_trip` lock the parent `Trip` row (`SELECT ... FOR UPDATE`), and `update_item` calls `_lock_trip` on dedup-key changes, preventing concurrent double-submits from overshooting `MAX_CHECKLIST_ITEMS_PER_TRIP` or inserting duplicate keys.
- **Atomic Batch & Import Failure**: If a batch or import exceeds `MAX_CHECKLIST_ITEMS_PER_TRIP` (`300`), `MAX_CHECKLIST_IMPORT_CANDIDATES` (`200`), or references an unknown `preset_id` / `saved_list_id` / `source_trip_id`, no items are inserted.
- **Resilience to Stale List Deletion in UI**: `ChecklistLibraryModalComponent.submitImport` filters `selectedSavedIds` against current `savedLists()` IDs before emitting `importConfirmed`.
- **IME Composition Safety**: `ChecklistItemRowComponent` and `SavedChecklistEditorComponent` ignore `Enter` keypresses when `isImeComposing(event)` is true so CJK candidate confirmation never submits prematurely.

---

## 6. Ambiguities & Suspicious Behavior (`[TBD]`)

1. **`[TBD]` Application-Only Deduplication & Pre-Lock Read in `update_item`**: `TripChecklistItem` (`apps/api/app/models/checklist.py#L27-L57`) has no database unique constraint on `(trip_id, group, lower(title))`. Additionally, `ChecklistService.update_item` (`apps/api/app/services/checklist_service.py#L314-L325`) loads `item` before calling `_lock_trip(item.trip_id)`.
2. **`[TBD]` Import Candidate Cap Below Trip Item Cap**: `MAX_CHECKLIST_IMPORT_CANDIDATES = 200` (`apps/api/app/core/constants.py#L35`) is lower than `MAX_CHECKLIST_ITEMS_PER_TRIP = 300` (`#L33`), so cloning a trip containing `201..300` unique checklist items via `POST /trips/{trip_id}/checklist/import` fails with `422`.
3. **`[TBD]` Self-Import Check Precedes Ownership Check**: `ChecklistService.import_into_trip` (`apps/api/app/services/checklist_service.py#L350-L355`) checks `source_trip_id == trip_id` (`400`) before `_require_owned_trip` (`404`), returning `400` instead of `404` for an unowned/non-existent `trip_id` when matched by `source_trip_id`.
4. **`[TBD]` Empty PATCH & Preset Locale Divergence Between REST and MCP**:
   - MCP `update_saved_checklist` (`apps/api/app/api/v1/mcp/tools_checklists.py#L178-L179`) raises `ToolError` if both `name` and `items` are omitted, while REST `PATCH /checklist-lists/{list_id}` and `PATCH /checklist-items/{item_id}` (and MCP `update_checklist_item`) accept `{}` as `200`.
   - REST `GET /checklist-presets` and `ImportChecklistRequest` accept arbitrary `lang` strings (`max_length=16`) falling back to `"zh-TW"` (`apps/api/app/services/checklist_presets.py#L102`), whereas MCP restricts `lang` to `Literal["zh-TW", "en"]`.
5. **`[TBD]` Backend Capabilities Unexposed in Web UI**: Web components (`checklist-quick-add.component.ts`, `checklist-item-row.component.ts`, `trip-checklist-panel.component.ts`, `saved-checklist-editor.component.ts`) never display or edit `notes`, item `group`, or `sort_order`, and do not call `/checklist/batch`. Existing `notes` from API/MCP items are preserved silently in `buildSavedEntriesFromItems` and untouched entries in `SavedChecklistEditorComponent`.
6. **`[TBD]` `STAY` Cancellation Alerts Hidden When Checklist Empty & Excluded From Urgent Count**: In `trip-checklist-panel.component.ts#L122-L166`, `totalCount() === 0` renders `.first-run` and suppresses `.ledger-body`, hiding `deadlineAlerts()` even when `STAY` items have `free_cancellation_deadline`. Moreover, `ChecklistStore.urgentCount()` (`checklist-base.feature.ts#L37-L49`) excludes `deadlineAlerts`.
7. **`[TBD]` Inline Edit Closes Before Server Ack**: `TripChecklistPanelComponent.handleEditSaved` (`trip-checklist-panel.component.ts#L608-L611`) sets `editingId.set(null)` synchronously upon emit; a `409 Conflict` duplicate error closes the row editor and surfaces only in the top alert banner.
8. **`[TBD]` Store Concurrent Mutation & Rollback Races**:
   - `updateItem` (`checklist-items.feature.ts#L161`) replaces the entire `ChecklistItem` object on resolve, risking overwriting a sibling `toggleItem`'s optimistic `is_done`.
   - `deleteItem` (`checklist-items.feature.ts#L192-L206`) increments `mutationSeq` without checking it in `catch`, and appends restored rows to the end of `items()` (affecting raw array order for `save-current` slicing even though UI sorting uses `sortChecklistItems`).
   - `loadTripChecklist` (`checklist-items.feature.ts#L34-L41`) does not check `mutationSeq`, allowing an in-flight load to overwrite a faster concurrent mutation on the same trip.
9. **`[TBD]` Modal Tab Switching, Effect Tracking, and Case Folding**:
   - `ChecklistLibraryModalComponent.switchTab` (`checklist-library-modal.component.ts#L679-L688`) clears prior-tab selections, preventing combined Saved List + Other Trip imports from the UI.
   - `ChecklistLibraryModalComponent` open-reset `effect()` (`#L640-L655`) reads `defaultListName()` outside `untracked()`, so changing `trip.title` while open would reset modal state.
   - `buildSavedEntriesFromItems` (`checklist.utils.ts#L162`) deduplicates with `.toLowerCase()` whereas backend `checklist_dedup_key` uses `.casefold()`.
