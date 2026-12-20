# MCP, AI Discovery, OpenAPI & Ops Edge Specification

- **Domain**: `mcp_and_openapi`
- **Status**: `Approved`
- **Primary Sources**:
  - `apps/api/app/api/v1/mcp/__init__.py`, `runtime.py`, `discovery.py`, `tools_trips.py`, `tools_itinerary.py`, `tools_checklists.py`, `tools_utilities.py`
  - `apps/api/app/main.py`
  - `apps/api/app/core/http_client.py`, `rate_limit.py`, `net_safety.py`, `logging.py`, `config.py`, `constants.py`, `auth.py`
  - `apps/api/app/api/v1/links.py`, `places.py`, `fx.py`, `airports.py`
  - `.agents/skills/tripilot/SKILL.md`
- **Related Specs**:
  - [overview_spec.md](../overview_spec.md)
  - [decisions.md](../decisions.md) (`ADR-01`, `ADR-02`, `ADR-06`)
  - [mcp_and_openapi_test.md](./mcp_and_openapi_test.md)
  - Sibling domain specs: `auth_and_admin`, `trips_and_itinerary`, `expenses_and_fx`, `checklists`, `public_sharing`

---

## 1. Goal, Scope & Non-Goals

### Goal
Provide an in-process, stateless Streamable HTTP Remote MCP server (`POST /mcp`), public AI discovery contracts (`/gpt-openapi.json`, `/llms.txt`), operational health/readiness probes (`/healthz`, `/readyz`), `DEV`-gated OpenAPI/Swagger endpoints, edge HTTP middleware (request IDs, security headers, CORS, error masking, structured logging), and shared outbound/ingress resilience utilities (`http_client`, `net_safety`, `rate_limit`).

### Scope
- **Remote MCP Server**: `POST /mcp` transport lifecycle, `McpRequestContext` binding, PAT scope enforcement, error/rollback mapping, and all 48 registered MCP tools across trips, itinerary, checklists, shares, places, airports, cloud links, expenses, companions, settlements, FX, and travel stats.
- **AI Discovery & Parity**: `GET /gpt-openapi.json` curated Custom GPT Actions schema generation, `GET /llms.txt` English AI integration guide, and parity tracking against REST endpoints and `.agents/skills/tripilot/SKILL.md`.
- **Ops & HTTP Edge**: `GET /healthz`, `GET /readyz`, `DEV`-only `/api/v1/openapi.json`, `/api/v1/docs`, `/api/v1/redoc`, `attach_request_id` middleware, edge security headers, `CORSMiddleware`, `FxRateUnavailableError` handler, and `configure_logging`.
- **Core Resilience & Safety**: `get_shared_http_client`, `request_with_resilience`, `CircuitBreaker`, `ensure_public_url_target`, and `SlidingWindowRateLimiter`.

### Non-Goals
- **No separate MCP sidecar process**: `POST /mcp` runs in-process inside FastAPI (`ADR-06`).
- **No stateful MCP sessions or SSE push streams**: `StreamableHTTPSessionManager` runs with `stateless=True, json_response=True`.
- **No interactive auth/admin MCP tools or Custom GPT endpoints**: Account settings, PAT lifecycle, invite redemption, and `/admin/*` require `require_human_auth` (`ADR-01`) and are excluded from both MCP and `/gpt-openapi.json`.
- **No distributed rate-limit or circuit-breaker store**: Sliding windows, circuit breakers, and FX caches are process-local in memory.
- **No runtime DDL**: Application lifespan initializes/tears down `mcp_lifespan()` and `close_shared_http_client()` only (`ADR-04`).

---

## 2. Data & State Contracts

### 2.1 In-Memory Runtime & Context State
| State Holder | Scope | Fields / Structure | Lifecycle & Limits |
|---|---|---|---|
| `mcp_ctx` (`ContextVar[McpRequestContext \| None]`) | Per async task / HTTP request (`runtime.py`) | `auth_ctx: AuthContext`, `db: AsyncSession`, `settings: Settings` | Set in `mcp_endpoint`, read by `tool_session`, reset in `finally` |
| `mcp_server` (`MCPServer`) | Module singleton (`runtime.py`) | Name `"tripilot"`, `version=get_settings().app_version`, `instructions` | Registered at import time via `@mcp_server.tool()` across 4 `tools_*.py` modules |
| Active MCP session manager | Module global (`runtime.py`) | `StreamableHTTPSessionManager \| None` | Active during `mcp_lifespan()`; falls back to ephemeral per-request manager when absent |
| `request_id_ctx` (`ContextVar[str]`) | Per async task / HTTP request (`logging.py`) | `str`, default `"-"` | Set in `attach_request_id`, read by log filter, reset in `finally` |
| Shared `httpx.AsyncClient` | Process / event-loop global (`http_client.py`) | `httpx.AsyncClient \| None`, `AbstractEventLoop \| None` | Lazy init (`timeout=5.0s`, `trust_env=False`, max `40` conn, `15` keepalive, `30.0s` expiry); closed in `close_shared_http_client()` |
| Circuit breaker registry | Process global (`http_client.py`) | `dict[str, CircuitBreaker]` (`state`: `closed \| open \| half_open`, `failure_count`, opened timestamp, half-open probe flag) | Threshold `4` consecutive failures, cooldown `30.0s`; cleared on shutdown or `reset_circuit_breakers()` |
| `SlidingWindowRateLimiter` | Process global (`rate_limit.py`) | Per-key hit-timestamp deques (`max_keys=4096`) | `60.0s` monotonic sliding window; evicts stale then oldest-activity key at capacity |

### 2.2 Configuration & Threshold Constants
| Setting / Constant | Default | Source | Notes |
|---|---|---|---|
| `APP_ENV` (`Settings.app_env`) | `"PROD"` | `core/config.py` | Blank/null normalizes to `"PROD"`; `"DEV"` enables Swagger/OpenAPI, `env` in `/healthz`, `DEV` bypass, human logs |
| `CORS_ORIGINS` (`Settings.cors_origins`) | `"http://localhost:4200"` | `core/config.py` | Comma-separated; `"*"` raises `ValidationError` (`allow_credentials=True`) |
| `RATE_LIMIT_ENABLED` (`Settings.rate_limit_enabled`) | `None` (`True` in `PROD`, `False` in `DEV`) | `core/config.py` | Blank string normalizes to `None` |
| `RATE_LIMIT_PLACES_PER_MIN` / `RATE_LIMIT_PUBLIC_PER_MIN` | `30` / `60` | `core/config.py` | `<= 0` disables enforcement in `SlidingWindowRateLimiter.check` |
| Readiness DB timeout | `2.0` s | `main.py` | `asyncio.wait_for` timeout around `SELECT 1` |
| `HTTP_RETRY_MAX_ATTEMPTS` / `HTTP_RETRY_BACKOFF_SEC` | `2` / `0.15` | `core/constants.py` | Retries on `{429, 502, 503, 504}` and `(TimeoutException, TransportError)` |
| `CIRCUIT_BREAKER_FAILURE_THRESHOLD` / `RECOVERY_SEC` | `4` / `30.0` | `core/constants.py` | Process-local monotonic breaker thresholds |
| `LINK_RESOLVE_TIMEOUT_SEC` / `LINK_MAX_REDIRECTS` / `LINK_HTML_MAX_BYTES` / `LINK_TITLE_MAX_LENGTH` | `4.0` / `4` / `32768` / `160` | `core/constants.py` | Cloud link HTML streaming caps |
| `PLACES_HTTP_TIMEOUT_SEC` / `PLACES_MAX_REDIRECTS` | `5.0` / `5` | `core/constants.py` | Places HTTP timeout & Google Maps redirect hop limit |

---

## 3. API & UI Contracts

*(No frontend UI components belong to this domain; surface is HTTP + JSON-RPC/OpenAPI/Ops.)*

### 3.1 HTTP Endpoints
| Method & Path | Auth & Rate Limit | `include_in_schema` / `PROD` Availability | Response Contract |
|---|---|---|---|
| `POST /mcp` | `require_member_auth` (`HTTP 401`/`403`); per-tool PAT scopes (`-32003`); user bucket `"places"` on 3 tools | In `DEV` schema (`router`); enabled in `DEV` & `PROD` | Stateless Streamable HTTP JSON-RPC 2.0 (`200`, `400`, `202`); `Cache-Control: no-store` |
| `GET /gpt-openapi.json` | Public; `limit_public_endpoint("public")` (`60/min` per IP) | `include_in_schema=False`; enabled in `DEV` & `PROD` | OpenAPI JSON filtered to 30 `/api/v1/*` operations, `HTTPBearer` security, pruned schemas (41 models) |
| `GET /llms.txt` | Public; `limit_public_endpoint("public")` (`60/min` per IP) | In `DEV` schema (`discovery_router`); enabled in `DEV` & `PROD` | `text/plain` English AI guide documenting `POST /mcp`, 48 MCP tools, `/gpt-openapi.json`, key REST routes |
| `GET /healthz` | Unauthenticated; unthrottled | In `DEV` schema; enabled in `DEV` & `PROD` | `200 {"status": "ok", "service": "tripilot-api"}` (`+"env": "DEV"` when `is_dev`) |
| `GET /readyz` | Unauthenticated; unthrottled | In `DEV` schema; enabled in `DEV` & `PROD` | `200 {"status": "ok", "service": "tripilot-api", "database": "ok"}` or `503 {"status": "unavailable", "service": "tripilot-api", "database": "unavailable"}` |
| `GET /api/v1/openapi.json`, `/api/v1/docs`, `/api/v1/redoc` | Unauthenticated; unthrottled | `DEV` only (`404` in `PROD`) | Standard FastAPI OpenAPI 3.1 / Swagger UI / ReDoc; `Cache-Control: no-store`; relaxed CSP on `/docs` & `/redoc` |

### 3.2 `/gpt-openapi.json` Route Inclusion & Exclusion Contract (`discovery.py`)
Excluded `/api/v1/*` prefixes (`_EXCLUDED_GPT_OPENAPI_PREFIXES`):
`/api/v1/admin`, `/api/v1/invites`, `/api/v1/me`, `/api/v1/tokens`, `/api/v1/public`, `/api/v1/shares`, `/api/v1/trips/{trip_id}/shares`, `/api/v1/trips/{trip_id}/members`, `/api/v1/members`, `/api/v1/trips/{trip_id}/settlements`, `/api/v1/settlements`, `/api/v1/trips/{trip_id}/checklist`, `/api/v1/checklist-items`, `/api/v1/checklist-lists`, `/api/v1/checklist-presets`.

Retained `/api/v1/*` operations (**30 total** across 7 tags/routers):
- **Trips, Days, Options & Items (20)**: `GET/POST /trips`, `GET/PATCH/DELETE /trips/{trip_id}`, `POST /trips/{trip_id}/days`, `POST /days/{day_id}/options`, `POST /options/{option_id}/clone`, `PATCH/DELETE /options/{option_id}`, `PATCH/DELETE /days/{day_id}`, `PATCH /days/{day_id}/active-option`, `POST /options/{option_id}/items`, `PATCH/DELETE /items/{item_id}`, `PATCH /items/{item_id}/select`, `PATCH /items/{item_id}/move`, `POST /options/{option_id}/items/reorder`, `POST /options/{option_id}/recalculate-route`.
- **Expenses (4)**: `GET/POST /trips/{trip_id}/expenses`, `PATCH/DELETE /expenses/{expense_id}`.
- **Places, Airports, FX, Links, Stats (6)**: `GET /airports/search`, `GET /places/search`, `POST /places/resolve-url`, `GET /fx/rate`, `POST /links/resolve-title`, `GET /stats`.

### 3.3 MCP Tool Inventory (48 Tools) & Parity Mapping
| Module | Tool Name | Required Scope | Rate Limit Bucket | Underlying Service / Parity Notes |
|---|---|---|---|---|
| `tools_trips.py` | `list_trips` | `trips:read` | — | `TripService.list_trips` (`status` optional) |
| `tools_trips.py` | `get_trip` | `trips:read` | — | `TripService.get_trip_detail` + MCP-only `day_index` filter |
| `tools_trips.py` | `create_trip` | `trips:write` | — | `TripService.create_trip` |
| `tools_trips.py` | `update_trip` | `trips:write` | — | `TripService.update_trip` (`None` fields omitted) |
| `tools_trips.py` | `delete_trip` | `trips:write` | — | `TripService.delete_trip` -> `{"deleted": true, "trip_id"}` |
| `tools_trips.py` | `append_day` | `trips:write` | — | `TripService.append_day` *(missing from `SKILL.md`)* |
| `tools_trips.py` | `update_day_title` | `trips:write` | — | `TripService.update_day` (`title`, `notes`) |
| `tools_trips.py` | `delete_trip_day` | `trips:write` | — | `TripService.delete_day` *(missing from `SKILL.md`)* |
| `tools_trips.py` | `create_day_option` | `trips:write` | — | `clone_day_option` if `clone_from_option_id` else `add_day_option` *(`MO-BUG-03`)* |
| `tools_trips.py` | `clone_day_option` | `trips:write` | — | `TripService.clone_day_option` |
| `tools_trips.py` | `rename_day_option` | `trips:write` | — | `TripService.update_day_option` (`label` only; omits `summary_notes`; *`MO-BUG-03`*) |
| `tools_trips.py` | `delete_day_option` | `trips:write` | — | `TripService.delete_day_option` |
| `tools_trips.py` | `set_active_option` | `trips:write` | — | `TripService.set_active_option` |
| `tools_trips.py` | `recalculate_option_route` | `trips:write` | — | `TripService.recalculate_option_route` |
| `tools_trips.py` | `list_trip_shares` | `trips:read` | — | `TripService.list_shares` *(excluded from `/gpt-openapi.json`)* |
| `tools_trips.py` | `create_trip_share` | `trips:write` | — | `TripService.create_share` (`parse_iso_datetime` for `expires_at`) |
| `tools_trips.py` | `revoke_trip_share` | `trips:write` | — | `TripService.revoke_share` -> `{"revoked": true, "share_id"}` |
| `tools_itinerary.py` | `add_itinerary_item` | `trips:write` | — | `TripService.add_item` *(missing from `SKILL.md`)* |
| `tools_itinerary.py` | `add_item_by_date` | `trips:write` | — | MCP-only date/option-label resolver -> `add_item` *(missing from `SKILL.md`)* |
| `tools_itinerary.py` | `update_itinerary_item` | `trips:write` | — | `TripService.update_item` (flat optional args; `None` omitted; *Known Limitation `R-11`*) |
| `tools_itinerary.py` | `delete_itinerary_item` | `trips:write` | — | `TripService.delete_item` *(missing from `SKILL.md`)* |
| `tools_itinerary.py` | `select_choice_item` | `trips:write` | — | `TripService.select_choice_item` |
| `tools_itinerary.py` | `reorder_itinerary_items` | `trips:write` | — | `TripService.reorder_items` |
| `tools_itinerary.py` | `move_itinerary_item` | `trips:write` | — | `TripService.move_item` (`target_option_id` or `target_date` + `option_label`) |
| `tools_checklists.py` | `list_trip_checklist` | `trips:read` | — | `ChecklistService.list_trip_checklist` |
| `tools_checklists.py` | `add_checklist_items` | `trips:write` | — | `ChecklistService.batch_create_items` (max 100/call, 300/trip) |
| `tools_checklists.py` | `update_checklist_item` | `trips:write` | — | `ChecklistService.update_item` (supports `clear_due_date`, `clear_notes`) |
| `tools_checklists.py` | `delete_checklist_item` | `trips:write` | — | `ChecklistService.delete_item` |
| `tools_checklists.py` | `list_saved_checklists` | `trips:read` | — | Combines `list_saved_lists` + `list_builtin_presets(lang)` (`include_items` toggle) |
| `tools_checklists.py` | `create_saved_checklist` | `trips:write` | — | `ChecklistService.create_saved_list` |
| `tools_checklists.py` | `update_saved_checklist` | `trips:write` | — | `ChecklistService.update_saved_list` (validates args before scope check; *`MO-BUG-02`*) |
| `tools_checklists.py` | `delete_saved_checklist` | `trips:write` | — | `ChecklistService.delete_saved_list` |
| `tools_checklists.py` | `import_checklist_into_trip` | `trips:write` | — | `ChecklistService.import_into_trip` (validates args before scope check; *`MO-BUG-02`*) |
| `tools_utilities.py` | `search_places` | `trips:read` | `"places"` | `get_place_search_provider().search` (`limit` clamped `1..10`) |
| `tools_utilities.py` | `resolve_google_maps_url` | `trips:read` | `"places"` | `places.resolve_google_maps_url` (raises `ValueError` -> `ToolError` on `None`) |
| `tools_utilities.py` | `search_airports` | `trips:read` | — | `airport_service.search_airports` (`limit` `1..30`; *missing from `SKILL.md` — `MO-BUG-04`*) |
| `tools_utilities.py` | `resolve_link_title` | `trips:read` | `"places"` | `fetch_cloud_link_title` -> `{"title": ...}` |
| `tools_utilities.py` | `list_expenses` | `expenses:read` | — | `ExpenseService.list_trip_expenses` |
| `tools_utilities.py` | `add_expense` | `expenses:write` | — | `ExpenseService.create_expense` (omitted `exchange_rate` triggers live FX) |
| `tools_utilities.py` | `update_expense` | `expenses:write` | — | `ExpenseService.update_expense` (`""` clears `trip_day_id`/`itinerary_item_id`/`paid_by_member_id`) |
| `tools_utilities.py` | `delete_expense` | `expenses:write` | — | `ExpenseService.delete_expense` |
| `tools_utilities.py` | `add_trip_member` | `expenses:write` | — | `ExpenseService.create_trip_member` |
| `tools_utilities.py` | `update_trip_member` | `expenses:write` | — | `ExpenseService.update_trip_member` |
| `tools_utilities.py` | `delete_trip_member` | `expenses:write` | — | `ExpenseService.delete_trip_member` |
| `tools_utilities.py` | `add_trip_settlement` | `expenses:write` | — | `ExpenseService.create_trip_settlement` |
| `tools_utilities.py` | `delete_trip_settlement` | `expenses:write` | — | `ExpenseService.delete_trip_settlement` |
| `tools_utilities.py` | `get_fx_rate` | `expenses:read` | — | `get_fx_provider().get_rate`; defaults `to_currency="TWD"` *(`MO-BUG-01`)* |
| `tools_utilities.py` | `get_travel_stats` | `stats:read` | — | `StatsService.get_travel_stats(year, scope)` |

---

## 4. Business Rules

### Remote MCP Transport, Auth & Tool Runtime
- **R-01** (`mcp/runtime.py`): `POST /mcp` runs in-process over official MCP Streamable HTTP (`StreamableHTTPSessionManager(..., json_response=True, stateless=True)`). When FastAPI lifespan has started, requests dispatch through the active lifespan session manager; otherwise `dispatch_stateless_mcp` creates an ephemeral `StreamableHTTPSessionManager` per request. Module-global session management and import-time `mcp_server` version binding intentionally target single-process deployment.
- **R-02** (`mcp/__init__.py`): `POST /mcp` requires `require_member_auth`, returning HTTP `401` for missing/invalid tokens and HTTP `403` for suspended or uninvited `USER` accounts before any JSON-RPC dispatch. Authorized requests bind `McpRequestContext(auth_ctx, db, settings)` in `mcp_ctx` and reset it in `finally`.
- **R-03** (`mcp/runtime.py`): Every tool opens `tool_session(scope, ...)`; if `not ctx.auth_ctx.has_scope(scope)`, `tool_session` raises `MCPError(code=-32003, message=f"Missing required scope: {scope}")`, serialized as HTTP `200` JSON-RPC `error.code == -32003`.
- **R-04** (`mcp/tools_checklists.py`): `update_saved_checklist` and `import_checklist_into_trip` validate required argument presence *before* entering `tool_session("trips:write")`, so missing-argument calls fail with `ToolError` prior to scope checking. *(Follow-Up Bug `MO-BUG-02`: argument validation should occur after `tool_session("trips:write")` scope enforcement so under-scoped PATs receive `-32003`; see Section 6.)*
- **R-05** (`mcp/runtime.py`): Inside `tool_session`, `MCPError` propagates unchanged; `HTTPException`, `FxRateUnavailableError`, and `ValueError` invoke `await ctx.db.rollback()` and raise `ToolError` (`result.isError = True`) carrying the error message; any other `Exception` invokes `await ctx.db.rollback()`, logs the traceback, and raises `ToolError("Unexpected server error while executing tool.")`. *(Follow-Up Bug `MO-BUG-03`: `KeyError` and `decimal.InvalidOperation` currently collapse into the generic server error instead of validation errors; see Section 6.)*
- **R-06** (`mcp/runtime.py`, `core/rate_limit.py`): When `rate_limit_bucket` is set on `tool_session`, `enforce_user_rate_limit` raises `HTTPException(429)` on overflow, which `tool_session` intentionally intercepts and maps to HTTP `200` `ToolError` (stripping status `429` and `Retry-After`) per JSON-RPC tool-error convention.
- **R-07** (`mcp/runtime.py`): Streamable HTTP transport rejects malformed JSON bodies with HTTP `400` (`error.code == -32700`), rejects JSON-RPC batch arrays with HTTP `400` (`error.code == -32602`), and returns HTTP `202` for JSON-RPC notifications such as `notifications/initialized`.
- **R-08** (`mcp/runtime.py`): Tool results serialize via `json_text` (`json.dumps(..., ensure_ascii=False, indent=2, default=str)`). `parse_iso_datetime` maps blank strings to `None`, 10-char `YYYY-MM-DD` strings to UTC midnight (`00:00:00+00:00`), and naive ISO datetimes to UTC.

### MCP Tool Contracts & Parity
- **R-09** (`mcp/tools_*.py`): Exactly 48 MCP tools are registered across `tools_trips.py` (17), `tools_itinerary.py` (7), `tools_checklists.py` (9), and `tools_utilities.py` (15).
- **R-10** (`mcp/tools_trips.py`, `mcp/tools_itinerary.py`):
  - `get_trip` filters `days` by `day_index` when provided, raising `ValueError` if absent.
  - `add_item_by_date` and `move_itinerary_item` resolve `target_date` (`YYYY-MM-DD`) and optional case-insensitive `option_label` (defaulting to `active_option_id`).
  - `create_day_option` delegates to `clone_day_option` when `clone_from_option_id` is truthy without verifying `clone_from_option_id` belongs to `day_id` and ignores `summary_notes` *(Follow-Up Bug `MO-BUG-03`; see Section 6)*.
  - `rename_day_option` updates `label` only and cannot modify `summary_notes` (unlike REST `PATCH /api/v1/options/{option_id}`) *(Follow-Up Bug `MO-BUG-03`; see Section 6)*.
- **R-11** (`mcp/tools_*.py`): `update_trip`, `update_day_title`, `update_itinerary_item`, and `update_expense` (non-FK fields) omit `None` parameters when constructing Pydantic patch models. Only `update_checklist_item` (`clear_due_date`, `clear_notes`) and `update_expense` (`""` -> `None` for `trip_day_id`, `itinerary_item_id`, `paid_by_member_id`) can clear existing nullable values via MCP. *(Known Limitation: scalar nullable fields on general MCP update tools cannot be cleared via `None`.)*
- **R-12** (`mcp/tools_utilities.py`, `api/v1/fx.py`, `api/v1/airports.py`): `get_fx_rate` declares `to_currency: str = "TWD"`, making the `user.home_currency` fallback unreachable unless `""` is explicitly passed; unlike REST `GET /api/v1/fx/rate` (`"places"` bucket), MCP `get_fx_rate` is unthrottled. *(Follow-Up Bug `MO-BUG-01`: `to_currency` should default to `None` so `user.home_currency` fallback works, and align FX rate limiting with `EFX-BUG-05`; see Section 6.)* Conversely, MCP `search_airports` intentionally requires member auth + `trips:read` (no rate limit), whereas REST `GET /api/v1/airports/search` is public and IP-rate-limited.
- **R-13** (`mcp/tools_*.py`, `api/v1/*.py`): REST routes without 1:1 MCP tool counterparts are `POST /api/v1/shares/{share_token}/clone`, `GET /api/v1/public/trips/{share_token}`, `GET /api/v1/checklist-presets` (folded into `list_saved_checklists`), `POST /api/v1/trips/{trip_id}/checklist` (folded into `add_checklist_items`), and human-only `/me`, `/tokens*`, `/invites/redeem`, `/admin/*`.
- **R-14** (`mcp/discovery.py`, `.agents/skills/tripilot/SKILL.md`, `api/v1/links.py`): `/llms.txt` lists all 48 MCP tools, while its REST summary for `/api/v1/links/resolve-title` omits `iCloud` and `Notion` (`*.notion.site`) despite both being whitelisted in `links.py` and documented in `SKILL.md`. `SKILL.md` omits 6 of the 48 MCP tool names (`append_day`, `delete_trip_day`, `add_itinerary_item`, `add_item_by_date`, `delete_itinerary_item`, `search_airports`). *(Follow-Up Bug `MO-BUG-04`: sync `/llms.txt` and `SKILL.md` parity with all 48 MCP tools and whitelisted link hosts; see Section 6.)*

### AI Discovery (`/gpt-openapi.json` & `/llms.txt`)
- **R-15** (`mcp/discovery.py`): `GET /gpt-openapi.json` is public, excluded from the default Swagger schema (`include_in_schema=False`), rate-limited under `"public"`, remains active when `APP_ENV=PROD`, and intentionally regenerates the OpenAPI dict dynamically on every request.
- **R-16** (`mcp/discovery.py`): `/gpt-openapi.json` keeps only `/api/v1/*` routes whose paths do not start with `_EXCLUDED_GPT_OPENAPI_PREFIXES`, currently yielding exactly `30` operations (intentionally matching the ChatGPT Custom GPT Actions ceiling).
- **R-17** (`mcp/discovery.py`): `/gpt-openapi.json` strips `_api_v1_*` suffixes from `operationId` (truncating to `64` chars with `_{suffix}` deduplication starting at `2`), intentionally sets `security: [{"HTTPBearer": []}]` globally and on all 30 operations (including unauthenticated `GET /api/v1/airports/search`), and recursively prunes unreferenced `#/components/schemas/*` entries (41 schemas retained).
- **R-18** (`mcp/discovery.py`): Public origin resolution derives from `request.base_url` and upgrades `http://` to `https://` when the first comma-separated token of `X-Forwarded-Proto` is `"https"`. *(Known Limitation: ignores `X-Forwarded-Host`.)*
- **R-19** (`mcp/discovery.py`): `GET /llms.txt` is public, rate-limited under `"public"`, and returns `text/plain` embedding `{base}/mcp`, `{base}/api/v1`, and `{base}/gpt-openapi.json` from resolved public origin.

### Edge Middleware, Probes, Security Headers, CORS & Logging
- **R-20** (`main.py`): `GET /healthz` is unauthenticated and unthrottled, returning `{"status": "ok", "service": "tripilot-api"}` in `PROD` and adding `"env": settings.app_env` when `settings.is_dev`.
- **R-21** (`main.py`): `GET /readyz` is unauthenticated and unthrottled, executing `SELECT 1` with `asyncio.wait_for(..., timeout=2.0)`; returns `200` (`database: "ok"`) on success or `503` (`status: "unavailable", database: "unavailable"`) on any error, logging only `type(exc).__name__`.
- **R-22** (`main.py`, `core/config.py`): `/api/v1/openapi.json`, `/api/v1/docs`, and `/api/v1/redoc` are registered only when `settings.is_dev` (`APP_ENV=DEV`); missing or blank `APP_ENV` fails closed to `"PROD"`, returning `404` for all three routes.
- **R-23** (`main.py`): `attach_request_id` validates incoming `X-Request-ID` against `^[A-Za-z0-9._-]{1,64}$`, falling back to `uuid.uuid4().hex[:16]`, binds `request_id_ctx`, echoes `X-Request-ID` on the response, and resets `request_id_ctx` in `finally`.
- **R-24** (`main.py`): Unhandled exceptions inside `attach_request_id` are logged via `logger.exception` and masked as HTTP `500 {"detail": "Internal server error", "request_id": req_id}`; `FxRateUnavailableError` is handled by FastAPI's exception handler as HTTP `503 {"detail": str(exc)}`.
- **R-25** (`main.py`): Edge security header logic sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Content-Security-Policy` (`"frame-ancestors 'none'"` on `DEV` `/api/v1/docs` & `/api/v1/redoc`, `"default-src 'none'; frame-ancestors 'none'"` elsewhere), and `Cache-Control: no-store` on `/mcp`, `/mcp/*`, and `/api/v1/*` (including `/api/v1/public/trips/*`) except `/api/v1/airports/*`.
- **R-26** (`main.py`, `core/config.py`): `CORSMiddleware` enforces `settings.cors_origin_list` (wildcard `"*"` forbidden at `Settings` validation), explicit methods (`GET, POST, PUT, PATCH, DELETE, OPTIONS`), explicit request headers (`Authorization, Content-Type, X-Request-ID, Accept, Accept-Language, Mcp-Session-Id`), and exposed headers (`X-Request-ID, Retry-After, Mcp-Session-Id`). Registered outermost by design, `CORSMiddleware` handles `OPTIONS` preflight responses directly without invoking `attach_request_id` or attaching edge security headers.
- **R-27** (`core/logging.py`): `configure_logging(is_dev)` sets root level `INFO`, removes prior Tripilot stream handlers (avoiding duplication without removing third-party handlers), attaches a request-ID log filter, and formats stdout logs as human-readable text in `DEV` or single-line Cloud Logging JSON (`timestamp`, `severity`, `logger`, `message`, `request_id`, optional `exception`) in `PROD`.

### Outbound HTTP Resilience, SSRF Safety & Rate Limiting
- **R-28** (`core/http_client.py`): `get_shared_http_client()` lazily binds an `httpx.AsyncClient` (`timeout=5.0s`, `trust_env=False`, pool limits `40`/`15`/`30.0s`) to the current running event loop; `close_shared_http_client()` closes it and resets all circuit breakers on shutdown. *(Known Limitation: switching event loops—primarily in tests—replaces the client without closing the prior instance.)*
- **R-29** (`core/http_client.py`): `request_with_resilience` executes up to `max_attempts=2` with `backoff_sec=0.15` on `(httpx.TimeoutException, httpx.TransportError)` or HTTP `{429, 502, 503, 504}`. Per-upstream `CircuitBreaker` opens after `4` consecutive failures, blocks calls with `UpstreamUnavailableError` for `30.0s`, permits `1` concurrent `half_open` probe (calling `abort_probe()` in `finally` if unsettled), and closes on any non-429 `< 500` status.
- **R-30** (`core/net_safety.py`): `ensure_public_url_target(hostname)` rejects empty/dot-only hostnames, checks literal IPs directly, resolves hostnames via `loop.getaddrinfo(host, None, type=SOCK_STREAM)`, and rejects empty results or any IP with `is_private`, `is_loopback`, `is_link_local`, `is_multicast`, `is_reserved`, or `is_unspecified` (`ValueError`). *(Known Limitation: resolution occurs prior to `httpx` socket connection — pre-connect DNS-rebinding TOCTOU window.)*
- **R-31** (`api/v1/links.py`, `services/places.py`): `fetch_cloud_link_title` and `resolve_google_maps_url` allow only `http`/`https` schemes and whitelisted hosts (`drive/docs.google.com`, `dropbox.com`, `onedrive.live.com`, `1drv.ms`, `icloud.com`, `notion.so`, `*.notion.site` for cloud links; Google Maps host/shortener regexes for Maps URLs), disable `follow_redirects`, validate every redirect hop via `ensure_public_url_target` up to `4` / `5` hops, cap cloud HTML reads at `32,768` bytes / `160`-char titles, and collapse network/SSRF exceptions to `None` (REST `200 {"title": null}` or `422`). *(Known Limitation: manual redirect streams bypass `request_with_resilience`.)*
- **R-32** (`core/rate_limit.py`): `SlidingWindowRateLimiter` records monotonic timestamps in a `60.0s` sliding window capped at `4096` keys (evicting stale keys first, then oldest last-hit key) and raises `HTTPException(429, headers={"Retry-After": ceil(remaining)})` when count `>= limit > 0` (`limit <= 0` bypasses). *(Known Limitation: counters are process-local in memory.)*
- **R-33** (`core/rate_limit.py`, `core/auth.py`): `enforce_user_rate_limit` / `require_scope_with_rate_limit` limits callers by `user:{user.id}:{bucket}` against `settings.rate_limit_places_per_min` (`30/min`) only when `settings.is_rate_limit_enabled` is `True` and `not auth_ctx.is_admin(settings)` (`DEV`, `OWNER`/`ADMIN`, or `ADMIN_EMAILS`, covering both Firebase and PAT).
- **R-34** (`core/rate_limit.py`): `limit_public_endpoint("public")` limits `/gpt-openapi.json`, `/llms.txt`, `/api/v1/airports/search`, and `/api/v1/public/trips/{share_token}` by `ip:{request.client.host}:{bucket}` against `settings.rate_limit_public_per_min` (`60/min`) when `settings.is_rate_limit_enabled` is `True`. *(Known Limitation: reads `request.client.host` without parsing `X-Forwarded-For`.)*

---

## 5. Failure, Edge & Security Invariants

1. **Fail-Closed Defaults**: `Settings.app_env` defaults to `"PROD"` even when `APP_ENV=""` or whitespace, disabling `/api/v1/openapi.json`, `/api/v1/docs`, `/api/v1/redoc`, and `DEV` auth bypass while enabling rate limiting.
2. **Secret & Internal Detail Masking**:
   - `Settings.google_places_api_key` uses `SecretStr` (redacted in `repr`).
   - `/readyz` failure returns generic `database: "unavailable"` and logs only `type(exc).__name__`.
   - `attach_request_id` masks unhandled `500` errors behind `{"detail": "Internal server error", "request_id": req_id}`.
   - `tool_session` masks unexpected tool exceptions behind `ToolError("Unexpected server error while executing tool.")` after rolling back the DB session.
3. **Header & Transport Hardening**:
   - Every response routed through `attach_request_id` carries `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Content-Security-Policy` with `frame-ancestors 'none'`.
   - All `/mcp*` and private `/api/v1/*` responses carry `Cache-Control: no-store`.
   - `CORS_ORIGINS` strictly forbids `"*"` when `allow_credentials=True`; `CORSMiddleware` rejects unlisted request headers (e.g., `400` on preflight).
   - `get_shared_http_client()` sets `trust_env=False` so ambient proxy/`HTTP_PROXY` variables cannot hijack outbound calls.
4. **SSRF & Redirect Containment**:
   - Both `fetch_cloud_link_title` and `resolve_google_maps_url` disable automatic `httpx` redirects and re-validate both hostname allowlists and `ensure_public_url_target` on every redirect hop (`4` / `5` max hops) using streaming reads (`32 KiB` HTML limit for cloud links; headers-only for Maps redirects).
   - Literal loopback/link-local/private/IPv6-loopback IPs (`127.0.0.1`, `169.254.169.254`, `10.0.0.1`, `::1`) and hostnames resolving to private IPs are blocked with `ValueError`.
5. **Authorization Isolation on AI Surfaces**:
   - `POST /mcp` enforces `require_member_auth` + per-tool PAT scopes (`-32003` on denial) and never exposes human-only account/PAT/invite/admin tools.
   - `/gpt-openapi.json` strips admin/account/token/invite/share/member/settlement/checklist paths and prunes unreferenced component schemas so excluded models never appear in the public schema.
6. **Clean DB Rollback & Probe Release**:
   - Failed MCP tool calls roll back `ctx.db` before returning `ToolError` so partial mutations do not persist.
   - Cancelled or aborted half-open circuit probes release the single-probe lock in `finally`, preventing permanent circuit lockup.

---

## 6. Known Limitations & Follow-Up Bugs

### Known Limitations (Deferred)
1. **Single-process limiters/breakers, proxy IP, & origin headers (`R-18`, `R-32`, `R-34`)**: `SlidingWindowRateLimiter` and circuit breakers are in-memory per process; `limit_public_endpoint` keys by `request.client.host` without `X-Forwarded-For` and shares one `"public"` bucket across 4 endpoints; public origin resolution reads `X-Forwarded-Proto` while ignoring `X-Forwarded-Host`.
2. **DNS-rebinding TOCTOU, unclosed loop-switch client, & manual redirect streams (`R-28`, `R-30`, `R-31`)**: `ensure_public_url_target` resolves DNS prior to `httpx` socket connection; `get_shared_http_client()` replaces old-loop clients (test-only) without closing them; `fetch_cloud_link_title` and `resolve_google_maps_url` bypass `request_with_resilience`.
3. **Clearing nullable columns via general MCP update tools (`R-11`)**: `update_trip`, `update_day_title`, `update_itinerary_item`, and scalar `update_expense` treat `None` as omitted and cannot clear nullable fields (unlike `update_checklist_item`'s `clear_*` flags and `update_expense`'s `""` FK clear).

### Follow-Up Bugs (To Fix in Separate CL Post-Merge)
- **`MO-BUG-01`** (`R-12`, `T-21`): **MCP `get_fx_rate` default `"TWD"` blocks `user.home_currency` fallback & omits rate limit.** *As-Is*: `tools_utilities.get_fx_rate` declares `to_currency: str = "TWD"`, making `ctx.auth_ctx.user.home_currency` fallback unreachable unless `""` is explicitly passed, and omits `rate_limit_bucket="places"`. *Expected*: Default `to_currency: str | None = None` to honor `user.home_currency` and align FX rate limiting (`EFX-BUG-05`).
- **`MO-BUG-02`** (`R-04`, `T-21`): **Pre-scope argument validation in checklist MCP tools.** *As-Is*: `update_saved_checklist` and `import_checklist_into_trip` raise argument `ToolError` before `tool_session("trips:write")` enforces PAT scope. *Expected*: Move argument validation inside `tool_session("trips:write")` so under-scoped PATs consistently receive `-32003`.
- **`MO-BUG-03`** (`R-05`, `R-10`, `T-21`): **`create_day_option` clone validation, `rename_day_option` notes, & parse-error mapping.** *As-Is*: `create_day_option` skips `day_id` membership validation and ignores `summary_notes` when `clone_from_option_id` is passed; `rename_day_option` cannot modify `summary_notes`; `KeyError` (split parsing) and `decimal.InvalidOperation` collapse into generic `"Unexpected server error while executing tool."`. *Expected*: Validate `day_id` ownership / support `summary_notes` consistently, and map `KeyError`/`InvalidOperation` to descriptive validation `ToolError`s.
- **`MO-BUG-04`** (`R-14`, `T-21`): **AI discovery & skill parity drift.** *As-Is*: `/llms.txt` omits `iCloud` and `Notion` (`*.notion.site`) under `/api/v1/links/resolve-title`, and `.agents/skills/tripilot/SKILL.md` omits 6 of 48 MCP tool names (`append_day`, `delete_trip_day`, `add_itinerary_item`, `add_item_by_date`, `delete_itinerary_item`, `search_airports`). *Expected*: Restore full parity in `discovery.py` and `SKILL.md` (and consider an automated parity test).
