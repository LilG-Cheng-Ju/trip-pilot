# Checklists Domain Test Specification

- **Domain**: `checklists`
- **Specification**: [checklists_spec.md](./checklists_spec.md)
- **Status**: `Approved`

---

## Coverage Summary

- **Total Scenarios**: `33` (`T-01`..`T-33`)
- **`[COVERED]`**: `25` (full) + `3` (partial: `T-14`, `T-17`, `T-26`)
- **`[MISSING TEST]`**: `5` (`T-11`, `T-12`, `T-18`, `T-21`, `T-29`, plus partial gaps on `T-14`, `T-17`, `T-26`)
- **`[DEFERRED — Follow-Up Bug]`**: `0`

---

## Happy Path

### T-01: Empty trip checklist summary & lifecycle CRUD
- **Linked Rules**: `R-01`, `R-03`, `R-04`, `R-08`, `R-09`, `R-13`
- **Status**: `[COVERED]` — `apps/api/tests/test_checklists.py::test_checklist_crud_dedup_and_multisource_import`
- **Given** an authenticated member owns a new trip with no checklist items
- **When** the client lists `GET /api/v1/trips/{trip_id}/checklist`, creates a `TODO` item with `due_date` and `notes`, patches `is_done: true` with `due_date: null, notes: null`, and deletes the item
- **Then** the empty summary returns `total_count: 0, done_count: 0`; creation returns `201` with `is_done: false`; PATCH returns `200` clearing `due_date` and `notes`; and DELETE returns `204`.

### T-02: Batch create deduplicates case-insensitively within group and increments sort_order
- **Linked Rules**: `R-03`, `R-05`, `R-08`
- **Status**: `[COVERED]` — `apps/api/tests/test_checklists.py::test_checklist_crud_dedup_and_multisource_import`
- **Given** a trip already containing `"Buy Skyliners ticket"` in `TODO`
- **When** `POST /api/v1/trips/{trip_id}/checklist/batch` receives `["  buy skyliners ticket " (TODO), "Passport" (PACKING), "passport" (PACKING)]`
- **Then** it returns `201` with `added_count: 1` (`"Passport"` in `PACKING`) and `skipped_duplicates: 2`.

### T-03: Curated built-in presets localization (`zh-TW` and `en`)
- **Linked Rules**: `R-10`
- **Status**: `[COVERED]` — `apps/api/tests/test_checklists.py::test_checklist_crud_dedup_and_multisource_import` (`lang=zh-TW`); `apps/api/tests/test_mcp_and_llms.py::test_remote_mcp_full_parity_tools` (`lang="zh-TW"` and `lang="en"`)
- **Given** an authenticated member calls `GET /api/v1/checklist-presets?lang=zh-TW` or `lang=en` (or MCP `list_saved_checklists`)
- **When** the preset catalog is returned
- **Then** all four built-in presets (`essentials`, `international`, `winter`, `outdoor`) are returned with localized names, descriptions, and item titles.

### T-04: Saved list CRUD and entry deduplication
- **Linked Rules**: `R-01`, `R-03`, `R-06`, `R-08`
- **Status**: `[COVERED]` — `apps/api/tests/test_checklists.py::test_checklist_crud_dedup_and_multisource_import`, `test_checklist_contract_validation_and_dedup_conflicts`
- **Given** an authenticated member
- **When** creating a saved list via `POST /api/v1/checklist-lists` with duplicate entries within `PACKING` and the same title in `TODO`, renaming via `PATCH /api/v1/checklist-lists/{id}`, and deleting via `DELETE /api/v1/checklist-lists/{id}`
- **Then** the saved list keeps the first occurrence per `(group, casefold(title))`, preserves cross-group same-title entries, updates `name`, and deletes with `204`.

### T-05: Multi-source import (preset + saved list + past trip) resets completion and due dates
- **Linked Rules**: `R-05`, `R-08`, `R-10`, `R-11`
- **Status**: `[COVERED]` — `apps/api/tests/test_checklists.py::test_checklist_crud_dedup_and_multisource_import`
- **Given** Trip A has completed/dated items and the user owns a saved list
- **When** `POST /api/v1/trips/{trip_b}/checklist/import` specifies `preset_ids: ["essentials"]`, `saved_list_ids: [saved_id]`, `source_trip_id: trip_a`, `lang: "en"`
- **Then** items from all three sources are inserted into Trip B with `is_done: false`, `due_date: null`, and `done_count: 0`.

### T-06: Remote MCP checklist and saved-list end-to-end tool lifecycle
- **Linked Rules**: `R-02`, `R-06`, `R-09`, `R-10`, `R-11`
- **Status**: `[COVERED]` — `apps/api/tests/test_mcp_and_llms.py::test_remote_mcp_lifecycle_and_tool_calls`, `test_remote_mcp_full_parity_tools`
- **Given** an authenticated member calling `POST /mcp`
- **When** listing tools and executing `create_saved_checklist`, `list_saved_checklists` (compact & `include_items=True`), `update_saved_checklist`, `import_checklist_into_trip`, `add_checklist_items`, `update_checklist_item` (`clear_due_date=True`), `list_trip_checklist`, `delete_checklist_item`, and `delete_saved_checklist`
- **Then** all 9 checklist MCP tools are registered and execute matching REST service semantics.

### T-07: Frontend checklist sorting, urgency classification, due formatting, and STAY alert extraction
- **Linked Rules**: `R-14`, `R-15`, `R-16`
- **Status**: `[COVERED]` — `apps/web/src/app/core/utils/checklist.utils.spec.ts` (`classifies due dates into overdue, today, soon, and normal`, `formats ISO dates as MM/DD and leaves free-text deadlines untruncated`, `sorts unchecked dated items before undated items and completed items last`, `extracts unique STAY free cancellation deadlines from trip days`, `counts urgent STAY deadline alerts across overdue, today, and soon tiers`)
- **Given** checklist items with mixed `is_done`, `due_date`, and `sort_order`, plus a trip with `STAY` items carrying `free_cancellation_deadline` across multiple days
- **When** `sortChecklistItems`, `classifyDueUrgency`, `formatDueShort`, `extractTripDeadlineAlerts`, and `buildSavedEntriesFromItems` run
- **Then** unchecked dated items sort first (`due_date ASC`), then undated unchecked, then completed; urgency tiers match `<0 / 0 / 1..7 / >7` days; `MM/DD` formats ISO dates while preserving free text; and multi-day duplicate `STAY` deadlines collapse into unique alerts.

### T-08: Trip Brief Prep Checklist tab quick-add, toggle, inline edit, delete, and list import
- **Linked Rules**: `R-14`, `R-15`, `R-16`, `R-18`
- **Status**: `[COVERED]` — `apps/web/src/app/features/itinerary/trip-brief-page.component.spec.ts` (`switches to Prep Checklist tab, creates and toggles items, and imports saved lists`, `edits and deletes checklist items via the 3-dot row menu`, `distinguishes due-today (amber) from overdue (red) badges`, `shows the selected count on the sticky import action`, `clears the quick-add draft only after the item is created`, `navigates Summary/Prep tabs with ArrowRight/ArrowLeft and updates roving tabindex`)
- **Given** a loaded trip on `TripBriefPageComponent`
- **When** switching to the Prep Checklist tab via click or `ArrowRight`, toggling a row checkbox, submitting a quick-add item, editing/deleting via the 3-dot menu, and importing selected presets/saved lists in `ChecklistLibraryModalComponent`
- **Then** optimistic UI updates, API calls (`updateChecklistItem`, `createChecklistItem`, `deleteChecklistItem`, `importChecklist`), due-badge styling, and draft clearing behave as specified.

### T-09: Saved checklist editor dirty tracking, IME guard, add/remove, and submit
- **Linked Rules**: `R-18`
- **Status**: `[COVERED]` — `apps/web/src/app/features/itinerary/saved-checklist-editor.component.spec.ts` (`tracks dirty state across name, pending entry, and item list mutations`, `ignores Enter during IME composition and adds/removes entries with selected group`, `enforces maxEntries cap and emits cancelled on cancel click`)
- **Given** `SavedChecklistEditorComponent` in create or edit mode
- **When** typing a list name, pending entry title, selecting `TODO`/`PACKING`, pressing `Enter` during/after IME composition, removing rows, or clicking cancel
- **Then** `dirtyChange` reflects mutations against baseline, IME `Enter` does not add entries, non-IME `Enter` adds entries, `submitted` emits trimmed `name` + `items`, and `maxEntries` disables further additions.

### T-10: Inline row edit focus management, draft reset, and IME guard
- **Linked Rules**: `R-18`
- **Status**: `[COVERED]` — `apps/web/src/app/features/itinerary/checklist-item-row.component.spec.ts` (all 3 specs); `apps/web/src/app/features/itinerary/trip-checklist-panel.component.spec.ts` (`ignores Enter during CJK IME composition when editing a row and closes only after updateSuccessSeq increments`)
- **Given** `ChecklistItemRowComponent` entering or leaving `editing` mode
- **When** `editing` transitions `false -> true`, `item` updates mid-edit, or `Enter` is pressed with `isComposing: true` vs `false`
- **Then** focus moves to the edit input only on initial enter, exiting resets unsaved drafts, external `item` updates sync values without stealing focus, and only non-IME `Enter` commits.

### T-11: Saved list listing order (`updated_at DESC`) & `save-current` modal flow
- **Linked Rules**: `R-08`, `R-18`
- **Status**: `[MISSING TEST]`
- **Given** a user has multiple saved lists updated at different times and a trip with checklist items
- **When** `GET /api/v1/checklist-lists` is queried, or the user clicks `Save as My List` in `TripChecklistPanelComponent` and submits
- **Then** `GET /api/v1/checklist-lists` returns lists ordered by `updated_at DESC`, and `save-current` pre-fills `trip.title`, shows `TODO`/`PACKING` breakdown, calls `createSavedList`, closes the modal, and displays the confirmation pill.

### T-12: Quick-add `PACKING` group toggle clears due date and hides date trigger
- **Linked Rules**: `R-18`
- **Status**: `[MISSING TEST]`
- **Given** `ChecklistQuickAddComponent` has `draftGroup = 'TODO'` and a selected `draftDueDate`
- **When** the user clicks the `PACKING` toggle chip
- **Then** `draftDueDate` resets to `''`, the `AppDateInputComponent` trigger is hidden, and submitting emits `due_date: null`.

---

## Edge Cases

### T-13: Same-title items allowed across `TODO` and `PACKING`; case/whitespace-only PATCH allowed
- **Linked Rules**: `R-05`
- **Status**: `[COVERED]` — `apps/api/tests/test_checklists.py::test_checklist_contract_validation_and_dedup_conflicts` (case-only PATCH `Visa -> VISA`, saved-list cross-group dedup)
- **Given** a trip with `"Visa"` in `TODO` and `"Passport"` in `PACKING`
- **When** patching `"Visa"` to `"VISA"`
- **Then** `PATCH` succeeds (`200`) with `"VISA"`, without self-conflicting on `(TODO, "visa")`.

### T-14: Duplicate preset IDs in `ImportChecklistRequest` and cross-source overlap counting
- **Linked Rules**: `R-05`, `R-11`
- **Status**: `[COVERED]` (partial) — `apps/api/tests/test_checklists.py::test_checklist_contract_validation_and_dedup_conflicts` tests `preset_ids: ["essentials", "essentials"]` (`added_count: 6, skipped_duplicates: 0`); cross-source overlap (`skipped_duplicates > 0` on import) is `[MISSING TEST]`.
- **Given** `ImportChecklistRequest` with repeated `preset_ids` or two sources sharing an identical `(group, casefold(title))` entry
- **When** `POST /api/v1/trips/{trip_id}/checklist/import` executes
- **Then** repeated IDs in `preset_ids`/`saved_list_ids` are deduplicated before loading candidates, and overlapping candidates across distinct sources or existing trip items increment `skipped_duplicates`.

### T-15: Malformed legacy JSON entries in `ChecklistList.items` skipped cleanly
- **Linked Rules**: `R-12`
- **Status**: `[COVERED]` — `apps/api/tests/test_checklists.py::test_saved_list_response_skips_malformed_legacy_entries`
- **Given** a `ChecklistList` row whose `items` JSON contains valid entries alongside blank titles, invalid groups (`"LUGGAGE"`), and non-object entries
- **When** `saved_list_to_response` (or `import_into_trip`) parses `items`
- **Then** invalid entries are skipped with a warning log and valid entries are returned/imported without a `500` error.

### T-16: Batch write with 100% duplicates succeeds even when trip is at 300-item cap
- **Linked Rules**: `R-07`
- **Status**: `[COVERED]` — `apps/api/tests/test_checklists.py::test_checklist_caps_reject_oversized_writes` (`only_dupes`)
- **Given** a trip already at `MAX_CHECKLIST_ITEMS_PER_TRIP` capacity
- **When** `POST /api/v1/trips/{trip_id}/checklist/batch` submits only duplicate items
- **Then** it returns `201` with `added_count: 0` and `skipped_duplicates: 1` without triggering the capacity error.

### T-17: Blank `due_date` / `notes` normalization & `ChecklistItemUpdate` explicit `sort_order`
- **Linked Rules**: `R-04`, `R-08`, `R-09`
- **Status**: `[COVERED]` (partial) — `apps/api/tests/test_checklists.py::test_checklist_contract_validation_and_dedup_conflicts` covers `due_date: ""` on create; blank `notes` normalization and valid/invalid `sort_order` updates are `[MISSING TEST]`.
- **Given** create/update payloads with `due_date: ""`, `notes: "   "`, or `sort_order: 10`
- **When** submitted to REST create/update endpoints
- **Then** `due_date` and `notes` normalize to `None`, and `sort_order: 10` persists and alters `GET` ordering.

### T-18: Importing from an owned trip with 0 checklist items
- **Linked Rules**: `R-11`
- **Status**: `[MISSING TEST]`
- **Given** an authenticated user owns empty Trip A and target Trip B
- **When** `POST /api/v1/trips/{trip_b}/checklist/import` specifies only `source_trip_id: trip_a`
- **Then** it returns `201` with `added_count: 0, skipped_duplicates: 0, added_items: []`.

### T-19: `ChecklistStore` stale trip-load suppression & out-of-order toggle protection
- **Linked Rules**: `R-17`
- **Status**: `[COVERED]` — `apps/web/src/app/state/stores-crud.spec.ts` (`ChecklistStore discards stale trip load and out-of-order toggle responses`)
- **Given** `ChecklistStore` issues `loadTripChecklist('trip-1')` then switches to `loadTripChecklist('trip-2')`, or issues two rapid `toggleItem` calls where the first resolves after the second
- **When** the earlier async response resolves late
- **Then** the stale trip load is discarded and the final `is_done` value reflects the latest toggle sequence.

### T-20: Empty checklist first-run prompt vs `STAY` deadline alert visibility
- **Linked Rules**: `R-16`, `R-18`
- **Status**: `[COVERED]` — `apps/web/src/app/features/itinerary/trip-checklist-panel.component.spec.ts` (`surfaces STAY free-cancellation deadline alerts above first-run when totalCount is 0 (CL-BUG-02 / T-20)`); `apps/web/src/app/features/itinerary/trip-brief-page.component.spec.ts` (`shows a single first-run prompt instead of the hero when the checklist is empty and surfaces STAY deadline alerts + Prep tab urgency dot (CL-BUG-02 / T-20)`)
- **Given** a trip has `STAY` items with `free_cancellation_deadline` and `0` checklist items
- **When** `TripBriefPageComponent` and `TripChecklistPanelComponent` render
- **Then** `.alerts-strip--empty` surfaces the `STAY` free-cancellation deadline alerts above `.first-run` (without rendering `.ledger-hero` or `.ledger-body`), and urgent (`overdue | today | soon`) `STAY` deadlines light the Prep Checklist tab urgency dot even when `totalCount === 0`.

### T-21: `ChecklistLibraryModalComponent` `save-current` 100-entry truncation & tab-switch selection clearing
- **Linked Rules**: `R-07`, `R-18`
- **Status**: `[MISSING TEST]`
- **Given** a trip with `> 100` checklist items in `save-current` mode, or an `import` modal with checkboxes selected on `Lists & Templates`
- **When** submitting `save-current` or switching to `Other Trips` tab
- **Then** `save-current` slices the first 100 entries in `store.items()` order and displays the cap warning; switching tabs clears prior selections (Known Limitation).

### T-22: `ChecklistStore` `reset()` on sign-out, `loadLibrary` locale caching, and `deleteItem` / `createItem` error recovery
- **Linked Rules**: `R-13`, `R-17`
- **Status**: `[COVERED]` — `apps/web/src/app/state/checklist.store.spec.ts` (`caches loadLibrary per locale, reloads on locale switch or force=true, and drops in-flight loads on reset() (T-22)`, `recovers from createItem failure and restores failed deleteItem at its original index unless superseded by a newer item mutation (T-22 / CL-BUG-03 / T-33)`)
- **Given** `ChecklistStore` has loaded items/library for locale `'en'`
- **When** `loadLibrary()` is called again without locale change vs after switching locale to `'zh-TW'` (or `force=true`), when `createItem` or `deleteItem` fails on the API, or when `ChecklistStore.reset()` runs
- **Then** `loadLibrary()` skips duplicate fetch for the same locale and reloads on locale switch or `force=true`; failed `createItem` retains existing items and sets `error`; failed `deleteItem` restores the removed item at its original index; and `reset()` clears state and increments `sessionEpoch` so in-flight responses are dropped.

---

## Failure & Security

### T-23: Cross-user isolation across trip items, saved lists, and imports
- **Linked Rules**: `R-01`
- **Status**: `[COVERED]` — `apps/api/tests/test_checklists.py::test_checklist_cross_user_isolation`
- **Given** Alice owns a trip, checklist item, and saved list, and Bob is another authenticated member
- **When** Bob attempts `GET` on Alice's trip checklist, `PATCH` on Alice's item, `PATCH`/`DELETE` on Alice's saved list, or `POST .../import` referencing Alice's `trip_id` or `saved_list_id`
- **Then** every request returns `404` without exposing Alice's data.

### T-24: Duplicate item conflict (`409`) on create and regroup/rename update
- **Linked Rules**: `R-05`
- **Status**: `[COVERED]` — `apps/api/tests/test_checklists.py::test_checklist_contract_validation_and_dedup_conflicts`
- **Given** a trip contains `"Passport"` in `PACKING` and `"Visa"` in `TODO`
- **When** posting `"  PASSPORT "` to `PACKING` or patching `"Visa"` to `{title: "passport", group: "PACKING"}`
- **Then** both requests fail with `409 Conflict`.

### T-25: Explicit `null` rejection (`422`) on required PATCH fields
- **Linked Rules**: `R-09`
- **Status**: `[COVERED]` — `apps/api/tests/test_checklists.py::test_checklist_contract_validation_and_dedup_conflicts`
- **Given** an existing checklist item and saved list
- **When** sending `PATCH` with `null` for `title`, `group`, `is_done`, or `sort_order` on the item, or `null` for `name` or `items` on the saved list
- **Then** every request is rejected with `422 Unprocessable Entity`.

### T-26: Oversized writes rejected atomically (`300` trip cap, `200` import cap, `50` saved-list cap, `100` entry cap)
- **Linked Rules**: `R-07`
- **Status**: `[COVERED]` (partial) — `apps/api/tests/test_checklists.py::test_checklist_caps_reject_oversized_writes` covers per-trip, import-candidate, and per-user list caps via monkeypatch; `MAX_CHECKLIST_BATCH_ITEMS (100)` and `MAX_SAVED_CHECKLIST_ENTRIES (100)` payload rejections are `[MISSING TEST]`.
- **Given** a trip at capacity or an import/list payload exceeding configured bounds
- **When** creating a single item, batch-creating items that overflow the trip cap, importing `> MAX_CHECKLIST_IMPORT_CANDIDATES` unique items, or creating a `51st` saved list
- **Then** the API returns `422` atomically with zero partial inserts.

### T-27: Self-import rejection (`400`), unknown preset (`404`), missing saved list (`404`), and empty import sources (`422` / `ToolError`)
- **Linked Rules**: `R-01`, `R-10`, `R-11`
- **Status**: `[COVERED]` — `apps/api/tests/test_checklists.py::test_checklist_contract_validation_and_dedup_conflicts`; `apps/api/tests/test_mcp_and_llms.py::test_remote_mcp_full_parity_tools`
- **Given** an authenticated member
- **When** calling `POST /checklist/import` with `source_trip_id == trip_id`, `preset_ids: ["nope"]`, `saved_list_ids: [valid_id, "missing-id"]`, or empty/whitespace-only sources (`{}` / `{"source_trip_id": "  "}` / `{"preset_ids": [" "]}`)
- **Then** the API returns `400` (self-import), `404` (unknown preset listing valid IDs, or missing saved list), and `422` / MCP `ToolError` (no source provided).

### T-28: Self-import ownership check precedes same-trip check on unowned/missing trip
- **Linked Rules**: `R-01`, `R-11`
- **Status**: `[COVERED]` — `apps/api/tests/test_checklists.py::test_checklist_self_import_checks_ownership_before_same_trip_400`
- **Given** `trip_id` does not exist or belongs to another user, and `source_trip_id == trip_id`
- **When** `POST /api/v1/trips/{trip_id}/checklist/import` (or MCP `import_checklist_into_trip`) is called
- **Then** target trip existence and ownership verification runs first and returns `404` (`"Trip not found"`, or MCP `ToolError` `"Trip not found"`) without leaking `400`.

### T-29: Cloning a trip with `201..300` unique checklist items fails import cap
- **Linked Rules**: `R-07`
- **Status**: `[MISSING TEST]`
- **Given** owned Trip A has `201` unique checklist items (valid under `300` trip cap)
- **When** importing `source_trip_id: trip_a` into Trip B
- **Then** `import_into_trip` rejects with `422` (`Import too large: 201 unique items exceed the 200-item per-import limit`) (Known Limitation).

### T-30: Auth, RBAC (`USER` / suspended), and PAT scope enforcement on checklist REST & MCP
- **Linked Rules**: `R-02`
- **Status**: `[COVERED]` — `apps/api/tests/test_checklists.py::test_checklist_auth_rbac_suspended_and_pat_scope_enforcement`
- **Given** an unauthenticated caller, an uninvited `USER` account, a suspended user, or a PAT holding only `trips:read`
- **When** invoking checklist REST endpoints or checklist MCP write tools (`add_checklist_items`, `update_checklist_item`, `delete_checklist_item`, `create_saved_checklist`, `update_saved_checklist`, `delete_saved_checklist`, `import_checklist_into_trip`)
- **Then** REST returns `401`/`403` and MCP returns `401`/`403` or JSON-RPC `-32003` (`Missing required scope: trips:write`).

### T-31: Public share projection, cloned public trips, and `/gpt-openapi.json` exclude checklists
- **Linked Rules**: Non-Goals (Section 1), Security Invariants
- **Status**: `[COVERED]` — `apps/api/tests/test_checklists.py::test_public_share_clone_and_gpt_openapi_exclude_checklists`
- **Given** a trip with checklist items and an active `TripShare` link
- **When** fetching `GET /api/v1/public/trips/{token}`, cloning via `POST /api/v1/shares/{token}/clone`, or fetching `GET /gpt-openapi.json`
- **Then** checklist items are absent from the public response and cloned trip, and all `/checklist*` paths and checklist schemas are absent from `/gpt-openapi.json`.

### T-32: Inline saved-list deletion confirmation & failed quick-add draft retention in Web UI
- **Linked Rules**: `R-18`
- **Status**: `[COVERED]` — `apps/web/src/app/features/itinerary/trip-brief-page.component.spec.ts` (`requires an inline confirmation before deleting a saved list`, `keeps the quick-add draft when creating the item fails`)
- **Given** a user clicks Delete on a saved list row or submits a quick-add item that rejects on the API
- **When** Cancel is clicked in the inline confirmation or `createChecklistItem` rejects
- **Then** no delete API call fires on cancel, and the quick-add draft remains intact on create failure.

### T-33: Inline edit server-ack retention on `409`, store `mutationSeq` / `toggleSeqById` concurrency guards, & `untracked()` modal `defaultListName`
- **Linked Rules**: `R-17`, `R-18`
- **Status**: `[COVERED]` — `apps/web/src/app/features/itinerary/trip-brief-page.component.spec.ts` (`keeps the inline row editor open with the user draft intact when PATCH fails with 409 Conflict (CL-BUG-03 / T-33)`); `apps/web/src/app/features/itinerary/trip-checklist-panel.component.spec.ts` (`ignores Enter during CJK IME composition when editing a row and closes only after updateSuccessSeq increments`, `does not reset user input in ChecklistLibraryModalComponent when defaultListName refreshes while open (CL-BUG-03 / T-33)`); `apps/web/src/app/state/checklist.store.spec.ts` (`recovers from createItem failure and restores failed deleteItem at its original index unless superseded by a newer item mutation (T-22 / CL-BUG-03 / T-33)`, `discards stale loadTripChecklist responses when an item mutation advances mutationSeq mid-flight (CL-BUG-03 / T-33)`, `preserves concurrent toggleItem is_done when updateItem edits title/due_date in either ordering (CL-BUG-03 / T-33)`)
- **Given** `ChecklistItemRowComponent` submits an edit that fails with `409 Conflict`, `ChecklistStore` runs `updateItem` concurrently with `toggleItem` or races `loadTripChecklist` / `deleteItem` rollback against newer item mutations, or `ChecklistLibraryModalComponent` receives an updated `defaultListName` while open
- **When** `handleEditSaved` runs, concurrent store operations settle, or parent trip metadata refreshes
- **Then** the inline editor stays open with the user's draft intact on `409`, `ChecklistStore` honors `mutationSeq` (restoring failed `deleteItem` rows at their original index and discarding stale loads/rollbacks) without clobbering concurrent `toggleItem` `is_done`, and `ChecklistLibraryModalComponent` preserves open modal user input via `untracked(() => this.defaultListName())`.
