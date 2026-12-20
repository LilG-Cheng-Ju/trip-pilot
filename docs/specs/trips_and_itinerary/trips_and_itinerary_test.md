# Trips & Itinerary Test Specification (`trips_and_itinerary`)

- **Spec**: [trips_and_itinerary_spec.md](./trips_and_itinerary_spec.md)
- **Domain**: `trips_and_itinerary`
- **Status**: `Approved`

---

## Coverage Summary

- **Total Scenarios**: `39` (`T-01`..`T-39`)
- **`[COVERED]`**: `31` (full) + `3` (partial: `T-02`, `T-17`, `T-33`)
- **`[MISSING TEST]`**: `5` (`T-15`, `T-16`, `T-21`, `T-25`, `T-38`, plus partial gaps noted on `T-02`, `T-17`, `T-33`)
- **`[DEFERRED — Follow-Up Bug]`**: `0`

---

## 1. Happy Path

### `T-01` Trip creation scaffolds days, `"Plan A"`, active option, and normalized country/currency
- **Linked Rules**: `R-02`
- **Status**: `[COVERED]` — `apps/api/tests/test_trips.py::test_trip_days_plan_a_b_and_items_lifecycle`, `apps/api/tests/test_models.py::test_create_trip_with_day_option_variants`
- **Given**: An authenticated member calls `POST /api/v1/trips` with `country_codes: ["jp"]`, `default_currency: "jpy"`, and a 2-day date span (`2026-11-24` to `2026-11-25`).
- **When**: The trip is persisted and returned.
- **Then**: Response is `201` with `country_codes == ["JP"]`, `default_currency == "JPY"`, `2` ordered `TripDay`s (`day_index` `1..2`), and each day contains one `"Plan A"` `DayOption` assigned as `active_option_id`.

### `T-02` Trips overview UI lists, creates, edits, toggles status, and deletes trips
- **Linked Rules**: `R-02`, `R-03`, `R-04`, `R-20`
- **Status**: `[COVERED]` *(partial: `apps/web/src/app/features/trips/trips-page.component.spec.ts::uses localized placeholders, exposes all 17 currencies, edits trips, and confirms deletion`, `renders de-boxed metadata, Brief/Expenses links without duplicate Itinerary pill, and opens trip on card click/Enter`, `toggles Complete / Undo Complete status cleanly and surfaces API errors without unhandled rejections (TI-BUG-02)`, `apps/web/src/app/features/trips/trip-form-modal.component.spec.ts::closes cleanly when untouched, prompts discard when edited, and clears dirty state on submit`, `does not falsely mark edit modal dirty when async initialNotes resolve after notesReady flips true`, `apps/web/src/app/state/stores-crud.spec.ts::TripStore updates trip metadata and deletes trips cleanly`, `apps/web/src/app/state/stores-guards.spec.ts::TripStore suppresses stale mutations across reset() and concurrent updates, and extracts API detail`; `TripsPageComponent` UI create-modal submission is `[MISSING TEST]`)*.
- **Given**: `TripsPageComponent` and `TripFormModalComponent` hydrated via `TripStore` with an existing `PLANNING` trip (`trip-1`).
- **When**: User opens Create Trip (verifying 17 currencies and domestic/international defaults), edits `trip-1` metadata/notes/status, navigates via card click/Enter, and confirms trip deletion.
- **Then**: `TripStore` updates `trips` and caches, dirty-form discard guard prompts only on unsaved changes (and ignores async `initialNotes` load), and deletion removes `trip-1` from `trips` and resets `lastSelectedTripId`.

### `T-03` Patching `start_date` shifts all `TripDay` dates and `end_date` contiguously
- **Linked Rules**: `R-03`
- **Status**: `[COVERED]` — `apps/api/tests/test_trips.py::test_patch_trip_start_date_shifts_days_and_end_date`, `test_update_trip_start_date_preserves_none_end_date`
- **Given**: An owned 3-day trip (`2026-11-24` to `2026-11-26`), plus an open-ended mock trip (`end_date: None`).
- **When**: Calling `PATCH /api/v1/trips/{trip_id}` shifting `start_date` forward (`2026-12-01`) and backward (`2026-11-10`) with metadata changes.
- **Then**: All `day.date` entries shift monotonically (`day_index - 1` offsets), `end_date` updates to `new_start_date + 2 days` when present, and `None` `end_date` stays `None`.

### `T-04` Append day, update Day Theme, and clone/rename/switch Plan A/B options
- **Linked Rules**: `R-05`, `R-07`, `R-08`
- **Status**: `[COVERED]` — `apps/api/tests/test_trips.py::test_trip_days_plan_a_b_and_items_lifecycle`, `apps/api/tests/test_places_and_choices.py::test_append_day_and_slot_level_choice_groups`, `apps/web/src/app/features/itinerary/itinerary-page.component.spec.ts::renders day chapter, clean plan tabs without km, and diagonal split CTA buttons`, `switches to Plan B preview, shows inline Set Active pill without banner, and activates on click`, `ignores Enter during IME composition on day theme input and saves on confirmed Enter`, `apps/web/src/app/features/itinerary/day-option-modals.component.spec.ts::guards unsaved edits on both Create and Rename modals and closes cleanly on submit`
- **Given**: An owned trip with `Day 1` (`Plan A` with items and cached `RouteSegment`s).
- **When**: User appends `Day 2` (`POST /trips/{id}/days`), edits Day Theme (`PATCH /days/{id}` ignoring IME Enter), clones `Plan A` (`POST /options/{id}/clone`), previews `Plan B`, and sets `Plan B` active (`PATCH /days/{id}/active-option`).
- **Then**: `Day 2` gets `day_index: 2` and `date: start + 1`, cloned `Plan B` copies items and remaps `route_segments`, UI updates preview without switching `active_option_id` until `Set Active` is clicked, and `DayOptionModalsComponent` enforces dirty-form guards.

### `T-05` Chronological item placement, slot-level choice switching, reordering, and cross-day move
- **Linked Rules**: `R-11`, `R-12`
- **Status**: `[COVERED]` — `apps/api/tests/test_trips.py::test_add_item_chronological_start_time_insertion`, `test_add_item_explicit_sort_order_and_alternatives_preserve_order`, `test_move_item_across_days_syncs_order_choices_expenses_and_blocks_cross_trip`, `apps/api/tests/test_places_and_choices.py::test_append_day_and_slot_level_choice_groups`, `apps/web/src/app/core/utils/travel-format.utils.spec.ts::groups choice-group items in a single pass while preserving order`, `propagates choice_group_id onto the anchor item when adding a slot alternative`, `inserts server-placed primary items at sort_order and shifts subsequent items without mutation`, `computes chronological slots (first_later, last_timed + 1, append) when optimistic/unsorted`, `apps/web/src/app/state/stores-crud.spec.ts::ItineraryStore.reorderSlotIndex reorders slots optimistically, normalizes sort_order, and rolls back on error`, `ItineraryStore.moveItem delegates directly to reorderSlotIndex`, `apps/web/src/app/features/itinerary/move-item-modal.component.spec.ts::disables current option and emits confirmed target option on selection`
- **Given**: A `DayOption` containing timed and untimed primary items plus slot-level `alternative_for_item_id` candidates and linked expenses.
- **When**: Adding timed items, adding alternatives, selecting a choice (`PATCH /items/{id}/select`), dragging/reordering slots (`POST /options/{id}/items/reorder`), and moving a primary item to another day (`PATCH /items/{id}/move`).
- **Then**: Primary items insert in `HH:MM` order keeping equal-time arrival order and keeping untimed items at the tail, alternatives share the anchor's `sort_order` and `choice_group_id`, `select` flips `is_selected` exclusively, moving detaches `choice_group_id` while promoting the left-behind sibling and updating `Expense.trip_day_id`, and `reorderSlotIndex` rolls back on error.

### `T-06` Middle-item insertion, airport transfers, and inherited `STAY` basecamp ground routing
- **Linked Rules**: `R-10`, `R-13`, `R-14`
- **Status**: `[COVERED]` — `apps/api/tests/test_trips.py::test_add_item_middle_insertion_recalculates_routes`, `test_airport_and_inherited_stay_ground_routing`, `apps/api/tests/test_routing_expenses_stats.py::test_stay_update_and_delete_recalculates_downstream_days_and_unlinks_expenses`, `test_osrm_routing_runs_outside_active_db_transaction`, `apps/web/src/app/core/utils/travel-format.utils.spec.ts::connects airport transfers and curved/road basecamp stay legs including single-stop days`
- **Given**: A 3-day trip with arrival `FLIGHT` (`TPE -> NRT`), Day 1 `STAY`, Day 2 single `SPOT`, and Day 3 `SPOT` + departure `FLIGHT` (`NRT -> TPE`).
- **When**: Adding/inserting stops, updating Day 1 `STAY` coordinates, and deleting Day 1 `STAY` (with OSRM mocked).
- **Then**: OSRM runs strictly outside any active DB transaction (`session.in_transaction() == False`), Day 1 links `arrival -> stay`, Day 2 round-trips `stay -> spot2 -> stay`, Day 3 links `stay -> spot3 -> departure`, updating Day 1 `STAY` cascades to Day 2 segments, and deleting Day 1 `STAY` clears Day 2 segments while keeping linked expenses unlinked.

### `T-07` Flight enrichment uses `User.home_country_code` and computes Great-Circle `distance_km`
- **Linked Rules**: `R-10`, `R-18`
- **Status**: `[COVERED]` — `apps/api/tests/test_routing_expenses_stats.py::test_airport_search_and_flight_great_circle`, `test_flight_uses_user_home_country_and_expenses_normalize_home_currency`
- **Given**: An authenticated user configured with `home_country_code: "JP"` (or default `"TW"`).
- **When**: Creating a `FLIGHT` item (`HND -> TSA` or `TSA -> HND`) without explicit coordinates.
- **Then**: `origin_iata`/`dest_iata` uppercase, `details.distance_km` computes `~2095 km` (`2080..2120`), and pin coordinates resolve to the foreign airport (`TSA` for `JP` user, `HND` for `TW` user).

### `T-08` Places search, Google Maps URL resolution, airport autocomplete, and cloud link title parsing
- **Linked Rules**: `R-16`, `R-17`, `R-18`, `R-19`
- **Status**: `[COVERED]` — `apps/api/tests/test_places_and_choices.py::test_parse_google_maps_url_extracts_coords_and_name`, `test_places_search_and_resolve_url_endpoints`, `apps/api/tests/test_links.py::test_extract_html_title_strips_google_drive_suffix`, `apps/web/src/app/shared/airport-picker.component.spec.ts::debounces 2+ character queries by 220ms and selects clicked airport`, `supports keyboard ArrowDown, ArrowUp, Enter, and Escape plus outside click close`, `apps/web/src/app/features/itinerary/item-form-modal.component.spec.ts::auto-resolves a pasted Google Maps short URL without clicking Resolve`, `emits addAnother on Save & Add Another and resets form while carrying end time forward`
- **Given**: Authenticated member sessions and public airport queries.
- **When**: Searching places (`GET /api/v1/places/search`), resolving Maps URLs (`POST /api/v1/places/resolve-url`), searching airports (`GET /api/v1/airports/search?q=HND`), extracting Drive/Docs HTML titles, and interacting with `AppAirportPickerComponent` / `ItemFormModalComponent`.
- **Then**: Place candidates and coordinates return cleanly, airport picker debounces `2+` char queries by `220ms` and supports keyboard selection, pasted Maps URLs auto-resolve, and Google Drive/Docs suffixes strip from `<title>`.

### `T-09` MapLibre dual-mode rendering, theme switching, and stable camera framing
- **Linked Rules**: `R-15`
- **Status**: `[COVERED]` — `apps/web/src/app/features/itinerary/itinerary-map.component.spec.ts::shows Overview/Driving toggle only when allowModeToggle is true and routes exist`, `calls map.easeTo when selectedPinId is outside bounds and skips when inside bounds`, `switches style via setStyle on theme toggle and restores route layers on style.load without resetting camera`, `uses distinct dark-mode route and stay-leg colors and semantic map tokens for pins and borders`, `preserves zoom when pins update within the same viewportKey, and re-frames only on viewportKey change or first pins`, `apps/web/src/app/core/utils/travel-format.utils.spec.ts::builds ordered map pins and pinOrder map skipping STAY items`, `decodes Google encoded polylines into [lng, lat] coordinates`, `builds map route path using cached OSRM polylines and excludes flights`
- **Given**: `ItineraryMapComponent` with a mocked MapLibre instance, route lines, `departureStayPin`, `stayPin`, and numbered pins.
- **When**: Toggling Overview/Driving, switching Light/Dark theme, selecting pins inside vs. outside bounds, switching slot choices within the same `viewportKey`, and changing `viewportKey`.
- **Then**: `Overview`/`Driving` updates route GeoJSON without changing pins, theme switch calls `setStyle` and restores GeoJSON sources on `style.load` without fitting camera, in-bounds/choice updates do not call `fitBounds`, out-of-bounds selection pans via `easeTo`, and `STAY` items are excluded from numbered `mapPins`.

### `T-10` Timeline cards, Today highlight, destination-timezone detection, and mobile swipe/sheet UX
- **Linked Rules**: `R-20`, `R-21`
- **Status**: `[COVERED]` — `apps/web/src/app/features/itinerary/itinerary-page.component.spec.ts::highlights Today active slot in destination timezone and scrolls into view only once`, `switches days via mobile horizontal swipe and respects edge, vertical, desktop, and modal guards`, `aborts day swipe after mid-gesture vertical scroll (> 24px) even when finger drifts horizontally near startY`, `marks only the day matching destinationNow().isoDate with .day-chip.is-today`, `apps/web/src/app/features/itinerary/itinerary-card.component.spec.ts::renders a SPOT pin and emits cardClicked and logExpense without bubbling`, `renders LOCAL_TRANSIT as a single-line pill with overflow menu ordering controls`, `renders passive footer details as quiet inline text while keeping interactive links`, `renders restrained Today status badges across venue, flight, and transit cards`, `linkifies HTTP(S) URLs in venue notes without bubbling cardClicked and leaves unsafe schemes as text`, `apps/web/src/app/features/itinerary/mobile-map-sheet.component.spec.ts::closes when the sheet header is dragged downward past the threshold and springs back on short pulls`, `apps/web/src/app/core/utils/trip-context.utils.spec.ts`, `apps/web/src/app/core/utils/swipe-gesture.utils.spec.ts`, `apps/web/src/app/core/utils/note-links.utils.spec.ts`
- **Given**: Multi-day trip viewed in destination timezone (`Asia/Tokyo`) on mobile and desktop viewports.
- **When**: Opening today's trip, swiping timeline horizontally vs. scrolling vertically, clicking cards/menus/note links, and dragging `MobileMapSheetComponent` (`>= 84px`).
- **Then**: Active/next Today badges compute in destination timezone with one-shot `scrollIntoView`, horizontal swipes obey edge (`28px`), axis (`1.8`), vertical abort (`24px`), and modal/desktop guards, `LOCAL_TRANSIT` places ordering inside 3-dot menu, HTTP(S) links in notes linkify safely, and sheet drag `>= 84px` emits `closed`.

### `T-11` Trip Brief dossier aggregation, Local-Name Showcard, and Naver Map regional navigation
- **Linked Rules**: `R-21`
- **Status**: `[COVERED]` — `apps/web/src/app/core/utils/trip-brief.utils.spec.ts`, `apps/web/src/app/features/itinerary/trip-brief-page.component.spec.ts::renders editorial hairline dossier sections without icon boxes or nested brief cards`, `renders Split Pill and Naver Map button for Korea stays and opens the showcard modal`, `apps/web/src/app/shared/local-name-card-modal.component.spec.ts`, `apps/web/src/app/core/services/navigation-preference.service.spec.ts`, `apps/web/src/app/core/utils/travel-format.utils.spec.ts::returns true when trip country codes include KR (trimmed & case-insensitive)`, `returns false immediately when non-KR country codes are explicitly provided`, `detects South Korea coordinates when tripCountryCodes is empty or absent`, `excludes Kyushu/Tsushima and out-of-bounds coordinates when country codes are absent`, `builds route deep link and web search using coordinates and local_name when present`, `opens web URL synchronously in a new tab on desktop without calling openApp or timer`, `invokes app URL immediately and opens same-tab web fallback after 1200ms on mobile`, `cancels web fallback when visibilitychange fires with doc.hidden === true on mobile`, `prefers confirmation_code over booking_ref and formats card data`
- **Given**: Trips targeting `KR` vs. `JP` with multi-night consecutive stays, hotel changes, flights, reserved transit, attachments, and `details.local_name`.
- **When**: Rendering `TripBriefPageComponent`, clicking Split Pill main/copy buttons, clicking `Navigate with Naver Map` on desktop vs. mobile, and opening `LocalNameCardModalComponent` under dark mode.
- **Then**: `deriveStaySpans` merges consecutive identical stays and flags hotel changes, `LocalNameCardModalComponent` remains light-paper styled (`--color-showcard-*`), copies `local_name`/address independently, restores opener focus on close, and `openNaverMapNavigation` opens web tab on desktop or `nmap://` + `1200ms` fallback (cancelled on `visibilitychange`/`pagehide`) on mobile.

---

## 2. Edge Cases

### `T-12` Deleting a middle or first day re-indexes days, shifts dates, unlinks expenses, and cascades stays
- **Linked Rules**: `R-06`
- **Status**: `[COVERED]` — `apps/api/tests/test_trips.py::test_delete_day_reindexes_shifts_dates_and_unlinks_expenses`, `apps/web/src/app/state/stores-crud.spec.ts::ItineraryStore deletes a day, reindexes dates, clamps selectedDayIndex, and protects last day`
- **Given**: A 3-day trip with a Day 1 `STAY`, Day 2 `FOOD` + linked expense, and Day 3 linked expense.
- **When**: Deleting Day 2 (`DELETE /days/{day2_id}`) then Day 1 (`DELETE /days/{day1_id}`).
- **Then**: Remaining days re-index contiguously (`1..M`) without unique-constraint collision, `date` and `end_date` contract, Day 2's expense stays in the trip with `trip_day_id=None` & `itinerary_item_id=None`, Day 3's expense remains linked, and `ItineraryStore` clamps `selectedDayIndex`.

### `T-13` Deleting active `DayOption` promotes remaining option; deleting sole option is blocked
- **Linked Rules**: `R-08`
- **Status**: `[COVERED]` — `apps/api/tests/test_trips.py::test_day_option_rename_and_delete_guard`
- **Given**: A day with `Plan A` (active) and `Plan B`, and earlier when only `Plan A` exists.
- **When**: Calling `DELETE /api/v1/options/{option_id}` on the sole option vs. on active `Plan A` when `Plan B` exists.
- **Then**: Sole option delete returns `400`; deleting `Plan A` returns `200 TripDayResponse` with `Plan B` promoted as `active_option_id`.

### `T-14` Deleting or moving away a selected choice-group item promotes its sibling without double-counting stats
- **Linked Rules**: `R-11`
- **Status**: `[COVERED]` — `apps/api/tests/test_places_and_choices.py::test_append_day_and_slot_level_choice_groups`, `apps/api/tests/test_trips.py::test_move_item_across_days_syncs_order_choices_expenses_and_blocks_cross_trip`, `apps/web/src/app/core/utils/travel-format.utils.spec.ts::promotes the first remaining sibling when deleting the selected choice item`
- **Given**: A 2-item choice group (`is_selected=True` on item 1, `is_selected=False` on item 2), and a 2-flight choice group.
- **When**: Deleting or moving item 1 out of the option.
- **Then**: Item 2 promotes to `is_selected=True` automatically, and unselected flight alternatives are excluded from flight distance totals.

### `T-15` Airport fallback role heuristic and >350 km ground-leg suppression
- **Linked Rules**: `R-13`
- **Status**: `[MISSING TEST]`
- **Given**: A `FLIGHT` item lacking `origin_iata`/`dest_iata` in `airports.json` and lacking `details.airport_role`, followed by a `SPOT` `400 km` away (`> MAX_AIRPORT_GROUND_LEG_KM = 350.0`), and a pair of consecutive `FLIGHT` items or duplicate coordinates (`< 1e-5°`).
- **When**: Running `build_day_ground_pairs()` and `buildDayMapRoutes()`.
- **Then**: Legs exceeding `350 km`, `FLIGHT -> FLIGHT`, identical coordinates, outbound legs from `DEPARTURE`, and inbound legs to `ARRIVAL` are omitted, while positional fallback infers `ARRIVAL` or `DEPARTURE` within `350 km`.

### `T-16` OSRM timeout/error falls back to Haversine (`is_approx=True`) and `recalculate-route` forces refresh
- **Linked Rules**: `R-14`
- **Status**: `[MISSING TEST]`
- **Given**: Two geolocated stops where OSRM initially fails/times out (persisting `is_approx=True`, `duration_min=None`, `geometry_polyline=None`), and OSRM later recovers.
- **When**: Adding the stops during OSRM failure, then calling `POST /api/v1/options/{option_id}/recalculate-route`.
- **Then**: Initial creation succeeds without error using Haversine `is_approx=True`; `POST /recalculate-route` calls OSRM (`force_refresh=True`) and replaces the approximate leg with `is_approx=False` polyline and `duration_min`.

### `T-17` `ItineraryStore` auto-selects today in destination timezone, backfills Road routes once, and clears SWR cache on sign-out
- **Linked Rules**: `R-15`, `R-20`
- **Status**: `[COVERED]` — `apps/web/src/app/state/stores-crud.spec.ts::ItineraryStore auto-selects today when loading an in-progress trip and resets when switching trips`, `apps/web/src/app/core/utils/travel-format.utils.spec.ts::clears SWR cache and FX rate keys on sign-out cleanup` *(Note: `ensureOptionRoadRoutes` single-flight deduplication and offline SWR fallback in `ItineraryStore.loadTrip` are `[MISSING TEST]`)*.
- **Given**: An in-progress `ACTIVE` trip spanning yesterday..tomorrow in `Asia/Tokyo` (`country_codes: ["JP"]`) and cached `tripilot.swr.*` keys.
- **When**: Calling `ItineraryStore.loadTrip()`, toggling `mapRouteMode` to `'road'`, and calling `OfflineCacheService.clearAll()` on sign-out.
- **Then**: `selectedDayIndex` defaults to today's day in `Asia/Tokyo`, switching trips resets selection, and `clearAll()` deletes `tripilot.swr.*` without deleting `tripilot.locale`.

### `T-18` `AppAirportPickerComponent` preserves manual 3-letter IATA fallback offline and when unfound
- **Linked Rules**: `R-18`
- **Status**: `[COVERED]` — `apps/web/src/app/shared/airport-picker.component.spec.ts::preserves manual 3-letter uppercase IATA fallback offline or when unfound and closes on blur`
- **Given**: `AppAirportPickerComponent` when `searchAirports` rejects (offline) or returns `[]`.
- **When**: User types `"kix"` or `"xyz"` and blurs the input.
- **Then**: Empty state or offline failure never clears the input, and `valueChange` emits uppercase `"KIX"` / `"XYZ"`.

### `T-19` `ItemFormModalComponent` dirty-guard, keyboard accessibility (`ItineraryPage`, `TripsPage`, `ItineraryCardMenu`), and scroll-close overlay
- **Linked Rules**: `R-21`
- **Status**: `[COVERED]` — `apps/web/src/app/features/itinerary/item-form-modal.component.spec.ts::guards unsaved edits with discard confirmation and clears dirty state on submit or resetForNext`, `displays typed modal title and allows switching type without losing draft title`, `apps/web/src/app/features/itinerary/itinerary-page.component.spec.ts::closes the Add Item type menu when scrolling past the close threshold`, `navigates day tabs with ArrowRight/ArrowLeft and updates roving tabindex`, `navigates Add Item menu with ArrowDown/ArrowUp and restores focus on Escape`, `apps/web/src/app/features/itinerary/itinerary-card-menu.component.spec.ts::moves focus across enabled menuitems with ArrowDown/ArrowUp/Home/End and restores trigger focus on Escape`
- **Given**: Open modals, day tablist, Add Item overlay menu, and 3-dot card menu.
- **When**: Cancelling clean vs. dirty modals, scrolling window `40px` while menu is open, and navigating tabs/menus via Arrow/Home/End/Escape keys.
- **Then**: Dirty guard intercepts unsaved closes, scrolling closes the Add Item menu, and roving `tabindex` / `focus()` restoration conform to WAI-ARIA.

### `T-20` `TripStore` and `ItineraryStore` discard out-of-order and post-`reset()` async mutation responses
- **Linked Rules**: `R-20`
- **Status**: `[COVERED]` — `apps/web/src/app/state/stores-guards.spec.ts::TripStore suppresses stale mutations across reset() and concurrent updates, and extracts API detail`, `ItineraryStore suppresses stale addItem, updateItem, moveItemToOption, and option/day mutations`, `ItineraryStore, StatsStore, and ExpenseStore extract HttpErrorResponse detail messages`
- **Given**: In-flight `TripStore` / `ItineraryStore` promises superseded by newer mutations, `loadTrip` switches, or `reset()`.
- **When**: Resolving stale promises after newer responses or `reset()`.
- **Then**: Stale mutations do not overwrite store signals or caches, and `HttpErrorResponse.error.detail` surfaces in `store.error`.

### `T-21` `TripFormModalComponent` 60-day UI cap vs. backend 61-day span & `"open"` TBD mode
- **Linked Rules**: `R-02`, `R-05`
- **Status**: `[MISSING TEST]`
- **Given**: Backend `MAX_TRIP_DATE_SPAN_DAYS = 60` (`61` calendar days allowed on `POST /trips` and `POST /trips/{id}/days`) vs. frontend `TripFormModalComponent` `MAX_TRIP_DURATION_DAYS = 60` and `"open"` date mode.
- **When**: Creating a 61-day trip via API vs. UI stepper, or creating an `"open"` trip in UI.
- **Then**: Backend accepts `(end - start).days == 60` (`61` days) and rejects `62` days (`400`/`422`), whereas UI stepper clamps at `60` days (Known Limitation) and `"open"` submits a `1`-day trip (`end_date == start_date`, Intentional As-Is).

### `T-22` Partial `PATCH /items/{id}` `details` merge, type-change validation, flight IATA re-geocoding, and UI extra-field preservation
- **Linked Rules**: `R-09`, `R-10`, `R-12`
- **Status**: `[COVERED]` — `apps/api/tests/test_trips.py::test_patch_item_merges_details_validates_type_switch_and_regeocodes_flights`, `apps/web/src/app/features/itinerary/item-form-modal.component.spec.ts::preserves unexposed details keys on edit, nulls cleared exposed keys, and drops incompatible old-type keys (TI-BUG-01)`, `nulls stale flight coordinates on IATA change and clears pinnedPlace when switching to FLIGHT or LOCAL_TRANSIT (TI-BUG-01)`
- **Given**: An item with unexposed `details` keys (`operator`, `car_number`, `check_in_time`, `check_out_time`, `reservation_required`, `origin_terminal`, `dest_terminal`, custom MCP keys), an item with incompatible typed `details`, or a `FLIGHT` item with auto-resolved coordinates edited in `ItemFormModalComponent`.
- **When**: Patching `details` partially via REST (including explicit `null` key deletions), changing `type` via `PATCH` without `details`, editing `FLIGHT` IATA codes in `ItemFormModalComponent`, or switching `type` to `FLIGHT` / `LOCAL_TRANSIT`.
- **Then**: Backend merges `details` (deleting explicit `null` keys and dropping old-type-exclusive typed keys on `type` switches), re-validates against `effective_type` (`422` on invalid values), and recomputes flight `distance_km` + airport coordinates on IATA/`FLIGHT` switches; `ItemFormModalComponent` preserves compatible unexposed `details` keys, nulls stale flight coordinates on IATA changes, and clears `pinnedPlace`/address/maps URL when switching to `FLIGHT` or `LOCAL_TRANSIT`.

### `T-23` Frontend downstream `STAY` route refresh, `selectChoiceItem` error recording, and `TripStore.updateTripStatus` cache sync
- **Linked Rules**: `R-03`, `R-06`, `R-08`, `R-11`
- **Status**: `[COVERED]` — `apps/web/src/app/state/stores-crud.spec.ts::ItineraryStore refreshes downstream STAY routes on deleteDay, setActiveOption, selectChoiceItem, and promoted-sibling deleteItem (TI-BUG-02 / T-23)`, `TripStore.updateTripStatus syncs OfflineCacheService and ItineraryStore, records error, and rethrows (TI-BUG-02 / T-23)`, `apps/web/src/app/state/stores-guards.spec.ts::TripStore suppresses stale mutations across reset() and concurrent updates, and extracts API detail`, `ItineraryStore suppresses stale addItem, updateItem, moveItemToOption, and option/day mutations`, `apps/web/src/app/features/trips/trips-page.component.spec.ts::toggles Complete / Undo Complete status cleanly and surfaces API errors without unhandled rejections (TI-BUG-02)`
- **Given**: Multi-day trip in `ItineraryStore` where Day 1 has a `STAY` and Day 2 inherits `departureStay`, plus choice-group items and `TripStore` loaded with `trip-1`.
- **When**: Deleting Day 1 via `deleteDay`, switching Day 1 active plan via `setActiveOption`, switching or failing `selectChoiceItem`, deleting a non-geolocated selected choice that promotes a geolocated sibling, or calling `TripStore.updateTripStatus`.
- **Then**: `ItineraryStore` fires `refreshTripSilently` on cascading `STAY`/geolocated/promoted-sibling mutations, `selectChoiceItem` reverts optimistic state and records `extractApiErrorMessage` into `store.error` (sequence-guarded), and `TripStore.updateTripStatus` syncs `trip.<id>` cache (when present) and `ItineraryStore` (if loaded), records `store.error`, and rethrows cleanly.

### `T-24` Option `label` whitespace validation (`422`) & `reorder_items` duplicate ID rejection (`400`)
- **Linked Rules**: `R-08`, `R-12`
- **Status**: `[COVERED]` — `apps/api/tests/test_trips.py::test_option_blank_labels_and_reorder_duplicate_or_mismatched_ids_rejected`
- **Given**: A `DayOption` with items `[a, b]`.
- **When**: Sending `POST /days/{id}/options`, `POST /options/{id}/clone`, or `PATCH /options/{id}` with `{"label": "   "}`, or `POST /options/{id}/items/reorder` with `{"item_ids": ["a", "a", "b"]}`.
- **Then**: Empty/whitespace-only option labels fail Pydantic validation with `422`, valid labels strip surrounding whitespace, and duplicate `item_ids` in `reorder_items` fail with `400` without mutating `sort_order`.

### `T-25` `deriveStaySpans` first-stay selection and gap-day merging
- **Linked Rules**: `R-21`
- **Status**: `[MISSING TEST]`
- **Given**: A 3-day trip where Day 1 and Day 3 select `"Hotel A"` while Day 2 has no `STAY` item (or a 1-day trip with 1 `STAY`).
- **When**: Computing `deriveStaySpans(trip)`.
- **Then**: Day 3 merges into Day 1's span across the gap day, and a 1-day stay reports `checkInDate === checkOutDate` with `nights: 1` (Known Limitation).

---

## 3. Failure & Security

### `T-26` Unauthenticated, uninvited `USER`, and anti-IDOR cross-user access rejected across trip/day/option/item/place/link APIs
- **Linked Rules**: `R-01`, `R-16`, `R-17`, `R-19`
- **Status**: `[COVERED]` — `apps/api/tests/test_trips.py::test_direct_trip_routes_enforce_auth_scopes_and_anti_idor`, `apps/api/tests/test_places_and_choices.py::test_places_search_and_resolve_url_endpoints`, `apps/api/tests/test_links.py::test_resolve_link_title_requires_auth_and_rejects_ssrf`, `apps/api/tests/test_ops_security.py::test_rate_limit_and_admin_exemption_across_firebase_and_pat`
- **Given**: Unauthenticated request (`401`), uninvited `USER` (`403`), PAT lacking `trips:write` (`403`), and another user's `trip_id`/`day_id`/`option_id`/`item_id`.
- **When**: Calling protected endpoints in `trips.py`, `places.py`, and `links.py`.
- **Then**: Returns `401` / `403` for auth/scope failures and `404` (never leaking cross-owner existence) for another user's resources.

### `T-27` Validation rejects invalid item times, non-HTTP(S) URLs, oversized `details`, and invalid typed details (`422`)
- **Linked Rules**: `R-09`
- **Status**: `[COVERED]` — `apps/api/tests/test_trips.py::test_item_rejects_non_http_urls_in_maps_and_attachments`, `apps/api/tests/test_ops_security.py::test_item_time_and_details_validation`
- **Given**: Authenticated member creating or patching `ItineraryItem`s.
- **When**: Submitting `"25:00"` / `"12:60"` / `"noon"` times, `javascript:` URLs in `google_maps_url` or `details.attachments`, `> 16,384`-byte `details`, invalid IATA (`"ABCD"`), negative `distance_km` / `duration_minutes`, non-int `duration_minutes`, or invalid `check_in_time`.
- **Then**: All invalid payloads return `422 Unprocessable Entity`; `H:MM` normalizes to `HH:MM` and valid partial `PATCH` updates succeed.

### `T-28` Trip validation rejects `end_date < start_date`, `> 61`-day spans, and `append_day` past `61` days / `409` race
- **Linked Rules**: `R-02`, `R-05`
- **Status**: `[COVERED]` — `apps/api/tests/test_trips.py::test_trip_date_bounds_append_day_cap_and_concurrency_conflict`
- **Given**: `TripCreate` with `end_date < start_date` or `(end_date - start_date).days == 61`, and an existing 61-day trip calling `POST /trips/{id}/days`.
- **When**: Submitting invalid create or append-day requests, or concurrent `append_day` raising `IntegrityError`.
- **Then**: `TripCreate` fails with `422`, `append_day` past 61 days returns `400`, and `IntegrityError` maps to `409`.

### `T-29` Cross-trip item move (`400`), missing alternative anchor (`404`), and mismatched/duplicate reorder IDs (`400`)
- **Linked Rules**: `R-11`, `R-12`
- **Status**: `[COVERED]` — `apps/api/tests/test_trips.py::test_move_item_across_days_syncs_order_choices_expenses_and_blocks_cross_trip`, `test_option_blank_labels_and_reorder_duplicate_or_mismatched_ids_rejected`
- **Given**: Two distinct trips `A` and `B`, and a multi-day trip with items across options.
- **When**: Moving an item from `A` to `B`, creating an alternative referencing a missing item or an item in another option (`404`), or calling `reorder` with missing, foreign, or duplicate IDs (`400`).
- **Then**: Requests fail with `400` / `404` without mutating DB state.

### `T-30` Delete sole remaining `TripDay` (`400`) and non-existent day (`404`)
- **Linked Rules**: `R-06`
- **Status**: `[COVERED]` — `apps/api/tests/test_trips.py::test_delete_day_reindexes_shifts_dates_and_unlinks_expenses`
- **Given**: A 1-day trip and an unknown `day_id`.
- **When**: Calling `DELETE /api/v1/days/{day_id}` on each.
- **Then**: Sole remaining day returns `400` (`"Cannot delete the last remaining day"`), and unknown day returns `404`.

### `T-31` SSRF protection blocks private/metadata IPs, DNS rebinding, and disallowed redirect hosts on Maps & cloud links
- **Linked Rules**: `R-17`, `R-19`
- **Status**: `[COVERED]` — `apps/api/tests/test_places_and_choices.py::test_places_search_and_resolve_url_endpoints`, `apps/api/tests/test_places_and_choices.py::test_resolve_google_maps_url_blocks_unsafe_redirect_hops`, `apps/api/tests/test_links.py::test_resolve_link_title_requires_auth_and_rejects_ssrf`, `apps/api/tests/test_links.py::test_resolve_link_title_blocks_unsafe_redirect_hops`, `apps/api/tests/test_links.py::test_resolve_link_title_skips_non_html_and_caps_oversized_streams`, `apps/api/tests/test_ops_security.py::test_ensure_public_url_target_blocks_private_addresses`
- **Given**: Requests to `/places/resolve-url` and `/links/resolve-title` targeting `http://169.254.169.254/...`, private/loopback IPs (`127.0.0.1`, `10.0.0.1`, `::1`), DNS resolving to `192.168.1.10` / `10.0.0.8`, allowed hosts returning `302` to private/metadata/non-whitelisted targets, or cloud links returning non-HTML (`application/pdf`) or oversized (`> 32,768`-byte) HTML streams.
- **When**: Calling endpoints, `resolve_google_maps_url`, `fetch_cloud_link_title`, or `ensure_public_url_target`.
- **Then**: `/places/resolve-url` returns `422` (and aborts unsafe redirect hops without requesting them), `/links/resolve-title` returns `400` for non-whitelisted initial hosts and `200 {"title": null}` for unsafe redirect hops, non-HTML responses, or titles past `32,768` bytes, and `ensure_public_url_target` raises `ValueError`.

### `T-32` Rate limiting (`429` + `Retry-After`) on `places`, `links`, and `airports`, with admin/DEV exemption
- **Linked Rules**: `R-16`, `R-18`, `R-19`
- **Status**: `[COVERED]` — `apps/api/tests/test_ops_security.py::test_rate_limit_and_admin_exemption_across_firebase_and_pat`
- **Given**: `APP_ENV=PROD` with `rate_limit_enabled=True`, `rate_limit_places_per_min=2`, `rate_limit_public_per_min=2`.
- **When**: A `FRIEND` exceeds 2 calls/min on `/places/search`, an unauthenticated client exceeds 2 calls/min on `/airports/search`, and an `ADMIN_EMAILS` user (via Firebase and PAT) makes 5+ calls.
- **Then**: Non-exempt callers receive `429` with `Retry-After >= 1`; admins remain exempt on both Firebase and PAT.

### `T-33` Places upstream circuit breaker open maps to `503` and upstream HTTP error maps to `502`
- **Linked Rules**: `R-16`
- **Status**: `[COVERED]` *(partial: `503` covered in `apps/api/tests/test_http_resilience.py::test_places_search_maps_circuit_open_to_503`; `502` on upstream `httpx.HTTPStatusError`/`TransportError` is `[MISSING TEST]`)*.
- **Given**: `GooglePlacesProvider` / `PhotonOsmProvider` raising `UpstreamUnavailableError` or `httpx.HTTPError`.
- **When**: Calling `GET /api/v1/places/search`.
- **Then**: `UpstreamUnavailableError` returns `503`, and upstream HTTP/JSON error returns `502`.

### `T-34` Unified read-only UI guard disables all mutations without duplicate page/subnav banners or `title` tooltips on disabled buttons
- **Linked Rules**: `R-20`
- **Status**: `[COVERED]` — `apps/web/src/app/features/trips/trips-page.component.spec.ts::disables write actions offline, avoids JP home-country conflict on create, and supports keyboard country picker`, `apps/web/src/app/features/itinerary/itinerary-page.component.spec.ts::disables write actions offline without duplicate subnav status pills or title tooltips on disabled buttons (T-34, T-39)`
- **Given**: `NetworkStatusService.isOnline` set to `false`, `ConnectivityService.isServerUnreachable` set to `true`, or store `usingOfflineCache` set to `true`.
- **When**: Rendering `TripsPageComponent` and `ItineraryPageComponent`.
- **Then**: Duplicate in-page `.offline-notice` and subnav `.status-pill.offline`/`.syncing` are absent (delegated to shell `AppConnectivityPillComponent`), all mutation buttons are disabled, and zero disabled buttons carry `title` tooltips.

### `T-35` Secret masking of `GOOGLE_PLACES_API_KEY` and `GooglePlacesProvider` selection
- **Linked Rules**: `R-16`
- **Status**: `[COVERED]` — `apps/api/tests/test_ops_security.py::test_settings_fail_closed_cors_app_env_and_secret_masking`
- **Given**: `Settings(google_places_api_key=SecretStr(...))` vs. unset key.
- **When**: Inspecting `repr(settings)` and calling `get_place_search_provider()`.
- **Then**: API key is masked in `repr(settings)` (`SecretStr`), `GooglePlacesProvider` is returned when configured, and `PhotonOsmProvider` is selected when absent.

### `T-36` Mobile `LocalNameCardModalComponent` & `MobileMapSheetComponent` guard Escape under IME & stacked CDK overlays
- **Linked Rules**: `R-21`
- **Status**: `[COVERED]` — `apps/web/src/app/shared/local-name-card-modal.component.spec.ts::closes via top-right close button, backdrop click, swipe-down on mobile, and Escape (respecting IME & CDK overlays)`, `apps/web/src/app/features/itinerary/mobile-map-sheet.component.spec.ts::ignores Escape while a higher modal is stacked or IME is composing`
- **Given**: Open `LocalNameCardModalComponent` or `MobileMapSheetComponent`.
- **When**: Pressing `Escape` during IME composition (`isComposing` / `keyCode === 229`), while an `OverlayContainer` child exists, or while a higher `ModalStackService` token is registered.
- **Then**: Escape is ignored until IME/overlay/higher modal clears, and closing never steals focus or dismisses multiple layers at once.

### `T-37` `TripStore.loadTrips` & `ItineraryStore.loadTrip` offline SWR fallback on network failure
- **Linked Rules**: `R-20`
- **Status**: `[COVERED]` — `apps/web/src/app/state/stores-guards.spec.ts::TripStore, ItineraryStore, and ExpenseStore distinguish connectivity/gateway SWR fallback from FastAPI application errors and auto-recover (T-30, T-37, T-39)`
- **Given**: Warm `tripilot.swr.trips` and `tripilot.swr.trip.<id>` entries in `localStorage` while `api.listTrips` / `api.getTrip` rejects.
- **When**: Calling `TripStore.loadTrips()` and `ItineraryStore.loadTrip(id)`.
- **Then**: Both stores hydrate from cache immediately, set `usingOfflineCache = true`, keep `error = null`, and allow read-only rendering without crashing.

### `T-38` `GET /api/v1/places/search` query validation & `POST /api/v1/links/resolve-title` shared `"places"` rate-limit bucket
- **Linked Rules**: `R-16`, `R-19`
- **Status**: `[MISSING TEST]`
- **Given**: Empty `q=""` or `limit=11` on `/places/search`, or exhausting `rate_limit_places_per_min` across `/places/search` and `/links/resolve-title`.
- **When**: Sending invalid query bounds or alternating calls between `/places/search` and `/links/resolve-title`.
- **Then**: Out-of-bounds query params return `422`, and `/links/resolve-title` shares the `"places"` rate-limit bucket returning `429` + `Retry-After`.

### `T-39` `TripStore` & `ItineraryStore` distinguish connectivity/gateway fallback from FastAPI application errors and auto-unlock on recovery
- **Linked Rules**: `R-20`
- **Status**: `[COVERED]` — `apps/web/src/app/state/stores-guards.spec.ts::TripStore, ItineraryStore, and ExpenseStore distinguish connectivity/gateway SWR fallback from FastAPI application errors and auto-recover (T-30, T-37, T-39)`
- **Given**: Warm `tripilot.swr.trips` and `tripilot.swr.trip.<id>` entries in `OfflineCacheService`.
- **When**: `TripStore.loadTrips()` and `ItineraryStore.loadTrip(id)` fail with `isConnectivityOrGatewayFailure` (`status === 0`, `TimeoutError`, or non-application gateway `502..504`) vs a FastAPI application error (`X-Request-ID` + JSON `{ detail }`), followed by `ConnectivityService` active (`[Retry]`, `visibilitychange`, `window 'online'`) or passive (`isServerUnreachable` `true -> false`) recovery.
- **Then**: Connectivity/gateway failures hydrate cached data in `0ms` with `usingOfflineCache === true` and `error === null`, whereas FastAPI application errors set `usingOfflineCache === false` and surface `store.error`; upon recovery, stores with `usingOfflineCache === true` reload automatically, clear `usingOfflineCache === false`, and re-enable page write controls.
