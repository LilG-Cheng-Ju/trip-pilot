---
name: tripilot
description: Manage trips, daily itineraries (including Day Themes, Plan A/B day options, slot-level multi-choice alternatives, and cloud attachments), pre-trip TODO/packing checklists and reusable saved lists, travel expenses with live FX rates, companion expense splitting and settlements, Google Places lookups, airport lookups, and annual/lifetime travel stats through Tripilot (Remote MCP or REST API).
---

# Tripilot Agent Skill

Use Tripilot's Remote MCP endpoint (`POST <API_URL>/mcp`) or `/api/v1` REST API with either **MCP OAuth 2.1** (`Authorization: Bearer tp_oat_...`) or a **Personal API Token** (`Authorization: Bearer tp_pat_...`) to read and update the user's travel workspace cleanly.

- **Public AI Guide**: `GET <API_URL>/llms.txt` (English quick reference)
- **OpenAPI Schema (ChatGPT Actions / REST)**: `GET <API_URL>/gpt-openapi.json`
- **Remote MCP (Streamable HTTP / JSON-RPC 2.0)**: `POST <API_URL>/mcp`

## Authentication

1. **MCP OAuth 2.1 (Recommended for Claude, ChatGPT, Gemini, VS Code, MCP Inspector)**:
   - Point the MCP client directly at `POST <API_URL>/mcp` for one-click connection. Unauthenticated requests return `401` with `WWW-Authenticate: Bearer resource_metadata="<API_URL>/.well-known/oauth-protected-resource/mcp"`.
   - **Protected Resource Metadata (RFC 9728)**: `GET <API_URL>/.well-known/oauth-protected-resource/mcp`
   - **Authorization Server Metadata (RFC 8414)**: `GET <API_URL>/.well-known/oauth-authorization-server`
   - **Dynamic Client Registration (RFC 7591)**: `POST <API_URL>/oauth/register`
   - **Interactive Consent & Token Flow**: PKCE `S256`, rotating refresh tokens (`tp_ort_...`), and `Authorization: Bearer tp_oat_...` access tokens (manage or revoke anytime in Tripilot -> Settings -> Connected AI Apps).
2. **Personal API Token (PAT — for scripts, CLIs, and Custom GPT Actions)**:
   - Create a `tp_pat_...` token in Tripilot -> Settings -> API Tokens and send `Authorization: Bearer tp_pat_...`.

## Core Data Model

- **Trip -> TripDay -> DayOption -> ItineraryItem**:
  - Every trip auto-generates one `TripDay` per calendar date (`day_index` 1..N), each with a default `Plan A` `DayOption` set as `active_option_id`.
  - Manage trips with `list_trips`, `get_trip`, `create_trip`, `update_trip` (metadata, status, or shifting `start_date`), and `delete_trip`; extend or trim trip days via `append_day` and `delete_trip_day` (unlinks day expenses and re-indexes remaining days).
  - Always set a concise **Day Theme (`TripDay.title`)** summarizing the main area/focus of each day (e.g., `東釜山體驗日 · 滑車＋天空膠囊`, `Prague Old Town & Castle`) via `update_day_title` or `PATCH /api/v1/days/{day_id}`.
- **Item types (`type`)**:
  - `FLIGHT`: Commercial flights. Include `origin_iata`, `dest_iata`, `flight_number`, `booking_ref`, `origin_terminal`, `dest_terminal`, `seat` in `details`. The backend auto-computes Great-Circle `distance_km` and auto-pins the destination/foreign airport coordinates on the map.
  - `RESERVED_TRANSIT`: Booked rail, Shinkansen, KTX, ÖBB, RegioJet, express bus, or ferry (`operator`, `line_or_train_no`, `car_number`, `seat`, `booking_ref`, `local_name` in `details`). Automatically listed in the Trip Brief page.
  - `LOCAL_TRANSIT`: Metro, bus, taxi, or walking connectors between stops (`mode`, `duration_minutes` in `details`).
  - `STAY`: Hotels or accommodations (`check_in_time`, `check_out_time`, `confirmation_code`, `free_cancellation_deadline`, `local_name` in `details`). Place a `STAY` on each check-in day — Tripilot's **Trip Brief** automatically computes check-in -> check-out night spans and flags hotel changes, while the map inherits the active basecamp hotel across subsequent days.
  - `SPOT`: Sightseeing, museums, parks, activities (`local_name` in `details`).
  - `FOOD`: Restaurants, cafes, bars (`reservation_required`, `reservation_code`, `local_name` in `details`).
- **Cloud Attachments (`details.attachments`)**:
  - Attach tickets, boarding passes, PDFs, or Drive folders via `details["attachments"] = [{"name": "BR169_Ticket.pdf", "url": "https://drive.google.com/..."}]`.
  - Attachments appear as 1-tap rounded chips on itinerary cards, are aggregated in the **Trip Brief** attachments vault, and are automatically stripped on public shares when booking refs are hidden.
  - To resolve a filename from a whitelisted cloud link (Google Drive, Dropbox, OneDrive, iCloud, Notion), call `resolve_link_title` (`POST /api/v1/links/resolve-title`).
- **Always populate `details.local_name` for international stops**:
  - Whenever adding a `STAY`, `SPOT`, `FOOD`, or `RESERVED_TRANSIT` in a non-Chinese/non-English destination (Japan, South Korea, Europe, etc.), ALWAYS include `details["local_name"]` with the authentic native-language venue name so the traveler can 1-tap copy it into taxi/map apps.
- **Geolocation, Airports, Ordering & Routes**:
  - Call `search_places` (`GET /api/v1/places/search?q=<query>&lang=zh-TW`) or `resolve_google_maps_url` (`POST /api/v1/places/resolve-url`) to populate `latitude`, `longitude`, `address`, and `google_maps_url` for every `SPOT`, `FOOD`, `STAY`, and `RESERVED_TRANSIT`, and call `search_airports` (`GET /api/v1/airports/search?q=<query>`) to verify commercial airport IATA codes.
  - Use `reorder_itinerary_items` (`option_id`, `item_ids`) to reorder all stops inside an option, or `recalculate_option_route` (`option_id`) to force-refresh cached ground route legs and distance.
- **Read-Only Share Links**:
  - Manage public read-only links with `list_trip_shares`, `create_trip_share` (setting `include_booking_refs`, `include_notes`, `include_expenses`, `include_backup_options`, `expires_at`), and `revoke_trip_share`.
- **Expenses, Companions & Live FX**:
  - Categories: `FLIGHT`, `LODGING`, `TRANSIT`, `FOOD`, `ACTIVITY`, `SHOPPING`, `OTHER`.
  - Link expenses to a specific stop via `trip_day_id` and `itinerary_item_id` so they group cleanly on cards and filter in `/trips/:id/expenses?itemId=...`.
  - Manage expenses with `list_expenses`, `add_expense`, `update_expense`, and `delete_expense` (pass optional `paid_at` as `YYYY-MM-DD` or ISO-8601 datetime).
  - For shared trips, manage companions with `add_trip_member`, `update_trip_member`, and `delete_trip_member`, pass `paid_by_member_id`, `split_type` (`PERSONAL` | `EQUAL` | `EXACT`), and `splits` (`[{member_id, amount_original}]`) on `add_expense`/`update_expense`, and record settlements with `add_trip_settlement` / `delete_trip_settlement`. Note: `get_travel_stats` counts strictly the `"Me"` share.
  - Omit `exchange_rate` in `add_expense` or when changing `currency_original` in `update_expense` to auto-resolve the live FX rate into the user's home currency, or call `get_fx_rate` (`from_currency`, optional `to_currency` defaulting to the user's `home_currency`; REST `GET /api/v1/fx/rate?from=JPY&to=TWD`) when inspecting rates directly — never fabricate exchange rates.
- **Adding, Updating, Deleting & Moving Itinerary Items**:
  - Add stops directly to an option with `add_itinerary_item` (`option_id`, `type`, `title`, ...) or by calendar date with `add_item_by_date` (`trip_id`, `target_date`, `type`, `title`, optional `option_label`), and remove stops with `delete_itinerary_item` (`item_id`).
  - Call `update_itinerary_item` with flat optional fields (`title`, `start_time`, `end_time`, `notes`, `details`, `is_selected`, `sort_order`, etc.) via Remote MCP.
  - Call `move_itinerary_item` (`item_id`, `target_option_id` or `target_date`, optional `option_label`, `sort_order`; REST `PATCH /api/v1/items/{item_id}/move`) to move an item to another day or Plan A/B option; linked expenses and routes sync automatically.
- **Pre-Trip Checklists & Reusable Saved Lists**:
  - Manage per-trip `TODO` (with optional `due_date`) and `PACKING` items via `list_trip_checklist`, `add_checklist_items` (batch of up to 100, case-insensitive deduplicated within each group; a trip holds at most 300 items), `update_checklist_item` (renaming into an existing title fails), and `delete_checklist_item`.
  - Inspect built-in presets + user's personal saved lists via `list_saved_checklists` (compact `{id, name, item_count}` by default; pass `include_items=true` for entries), manage reusable personal lists (max 50, 100 entries each) via `create_saved_checklist`, `update_saved_checklist` (rename and/or replace entries), and `delete_saved_checklist`, and merge presets, saved lists, or past trips into any trip via `import_checklist_into_trip` (`preset_ids`, `saved_list_ids`, `source_trip_id`; at least one is required). Pass `lang` (`zh-TW` | `en`) matching the user's language so preset titles are localized.
  - Equivalent REST routes: `GET/POST /api/v1/trips/{trip_id}/checklist`, `POST /api/v1/trips/{trip_id}/checklist/batch`, `POST /api/v1/trips/{trip_id}/checklist/import`, `PATCH/DELETE /api/v1/checklist-items/{item_id}`, `GET /api/v1/checklist-presets`, `GET/POST /api/v1/checklist-lists`, and `PATCH/DELETE /api/v1/checklist-lists/{list_id}`.

---

## Recipe 1: Parse Gmail / Drive Confirmations into Itinerary + Expenses

1. **Locate or create the target trip**: Call `list_trips` or `create_trip`.
2. **Enrich airports & places**:
   - Verify flight IATA codes via `search_airports` and look up coordinates + `local_name` for hotels, restaurants, and stations via `search_places`.
3. **Insert items by date & attach cloud links**:
   - Add `FLIGHT`, `STAY` (on check-in dates), and `RESERVED_TRANSIT` items via `add_item_by_date` (or `add_itinerary_item`) with `details.attachments` pointing to any Drive tickets/vouchers.
4. **Log paid costs**:
   - Call `add_expense` (omit `exchange_rate` to auto-fetch live FX, or inspect rates first with `get_fx_rate`) with `itinerary_item_id` linked to the created item.

---

## Recipe 2: Whole-Day Plans vs. Slot-Level Alternatives

- **Whole-day variant (e.g., Rainy Day Plan B)**: Call `create_day_option` (`day_id`, `label="Plan B · 雨天"`, optional `clone_from_option_id`, `summary_notes`) to start blank or clone on the same day, or `clone_day_option` (`option_id`, `label="Plan B · 雨天"`) to copy an existing plan. Use `rename_day_option` (`option_id`, `label`, optional `summary_notes`), `set_active_option`, or `delete_day_option` (guarded against removing the last remaining option) to manage variants.
- **Single-slot multi-choice (e.g., 3 lunch candidates)**: Add the primary choice normally via `add_itinerary_item` (or `add_item_by_date`), then add each alternative with `alternative_for_item_id=<primary_item.id>`, and switch with `select_choice_item`.

---

## Recipe 3: Query Dashboard Travel Stats

Call `get_travel_stats` (`year=2026`, `scope="all"`; `scope` supports `"all"`, `"international"`, or `"domestic"`, and `year=None` for all-time). Active day options and selected choice items are aggregated automatically without double-counting backup plans, and spend metrics count strictly your own `"Me"` share from split expenses.
