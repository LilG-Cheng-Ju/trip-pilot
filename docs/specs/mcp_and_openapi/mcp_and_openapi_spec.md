# MCP, AI Discovery, OpenAPI & Ops Edge Specification

- **Domain**: `mcp_and_openapi`
- **Status**: `Approved`
- **Primary Sources**:
  - `apps/api/app/api/v1/mcp/__init__.py`, `runtime.py`, `discovery.py`, `tools_trips.py`, `tools_itinerary.py`, `tools_checklists.py`, `tools_utilities.py`
  - `fastapi-core` `v0.3.0` GitHub Release wheel (`fastapi_core.oauth` including `build_bearer_challenge`, `fastapi_core.security.{headers,origin,ratelimit,ssrf}`, `fastapi_core.openapi.prune`, `fastapi_core.resilience.http`, `fastapi_core.observability.{health,logging}`)
  - `apps/api/app/models/oauth.py`, `apps/api/app/core/oauth_wiring.py`
  - `apps/api/app/main.py`
  - `apps/api/app/core/rate_limit.py`, `config.py`, `constants.py`, `auth.py`
  - `apps/api/app/api/v1/links.py`, `places.py`, `fx.py`, `airports.py`
  - `.agents/skills/tripilot/SKILL.md`
- **Related Specs**:
  - [overview_spec.md](../overview_spec.md)
  - [decisions.md](../decisions.md) (`ADR-01`, `ADR-02`, `ADR-06`, `ADR-09`)
  - [mcp_and_openapi_test.md](./mcp_and_openapi_test.md)
  - Sibling domain specs: `auth_and_admin`, `trips_and_itinerary`, `expenses_and_fx`, `checklists`, `public_sharing`

---

## 1. Goal, Scope & Non-Goals

### Goal
Provide an in-process, stateless Streamable HTTP Remote MCP server (`POST /mcp`) with standards-compliant MCP OAuth 2.1 authorization & discovery (RFC 9728 / 8414 / 7591 / 7636 / 8707 / 9207 / 7009), public AI discovery contracts (`/gpt-openapi.json`, `/llms.txt`), operational health/readiness probes (`/healthz`, `/readyz`), `DEV`-gated OpenAPI/Swagger endpoints, edge HTTP middleware (request IDs, security headers including `Permissions-Policy`, strict credentialed CORS + scoped public OAuth/MCP CORS, error masking, secret-redacting structured logging), and shared outbound/ingress resilience utilities supplied by `fastapi-core` `v0.3.0` (GitHub Release wheel) plus thin Tripilot wrappers (`core/rate_limit.py`).

### Scope
- **Remote MCP Server**: `POST /mcp` transport lifecycle, `require_mcp_member_auth` (`WWW-Authenticate` via `fastapi_core.oauth.build_bearer_challenge` on `401`, omitting `resource_metadata` when origin is unavailable in `PROD`), `McpRequestContext` binding, PAT & OAuth scope enforcement, error/rollback mapping, and all 48 registered MCP tools across trips, itinerary, checklists, shares, places, airports, cloud links, expenses, companions, settlements, FX, and travel stats.
- **MCP OAuth 2.1 Authorization Server (`fastapi_core.oauth`)**: Reusable zero-cross-package-import OAuth 2.1 package bridged via `apps/api/app/core/oauth_wiring.py`, serving `/.well-known/oauth-protected-resource` (+ `/mcp`), `/.well-known/oauth-authorization-server`, `/oauth/register` (DCR), `/oauth/authorize`, `/oauth/token` (`authorization_code` + rotating `refresh_token`), and `/oauth/revoke` (RFC 7009); origin-resolving endpoints (`/.well-known/oauth-*`, `GET /oauth/authorize`, `POST /oauth/token`) fail closed with HTTP `503` in `PROD` when `PUBLIC_BASE_URL` is unset.
- **AI Discovery & Parity**: `GET /gpt-openapi.json` curated Custom GPT Actions schema generation via `fastapi_core.openapi.build_pruned_openapi_schema` (excluding `/api/v1/oauth`), `GET /llms.txt` English AI integration guide (documenting both OAuth 2.1 and PAT auth), and parity tracking against REST endpoints and `.agents/skills/tripilot/SKILL.md`.
- **Ops & HTTP Edge**: `create_health_router` (`GET /healthz`, `GET /readyz`), `DEV`-only `/api/v1/openapi.json`, `/api/v1/docs`, `/api/v1/redoc`, pure ASGI `EdgeSecurityMiddleware` (`install_edge_middleware`, including `Permissions-Policy: geolocation=(), microphone=(), camera=()`, `Cache-Control: no-store` + `Pragma: no-cache` on `/oauth/*`), `CORSMiddleware`, outermost pure ASGI `PublicOAuthCorsMiddleware`, `FxRateUnavailableError` handler, and secret-redacting `configure_logging`.
- **Core Resilience & Safety**: `get_shared_http_client`, `request_with_resilience`, `CircuitBreaker` (`fastapi_core.resilience.http`), `validate_http_origin` / `resolve_public_origin` (`fastapi_core.security.origin`), `ensure_public_url_target` (`fastapi_core.security.ssrf`), and `SlidingWindowRateLimiter` / `extract_client_ip` / `rate_limit_by_ip` (`fastapi_core.security.ratelimit`).

### Non-Goals
- **No separate MCP or OAuth sidecar process**: Both `POST /mcp` and the OAuth 2.1 Authorization Server run in-process inside FastAPI (`ADR-06`, `ADR-09`).
- **No stateful MCP sessions or SSE push streams**: `StreamableHTTPSessionManager` runs with `stateless=True, json_response=True`.
- **No interactive auth/admin MCP tools or Custom GPT endpoints**: Account settings, PAT lifecycle, OAuth consent/grant management, invite redemption, and `/admin/*` require `require_human_auth` (`ADR-01`, `ADR-09`) and are excluded from both MCP and `/gpt-openapi.json`.
- **No distributed rate-limit or circuit-breaker store**: Sliding windows, circuit breakers, and FX caches are process-local in memory.
- **No runtime DDL**: Application lifespan initializes/tears down `mcp_lifespan()` and `close_shared_http_client()` only (`ADR-04`).

---

## 2. Data & State Contracts

### 2.1 In-Memory Runtime & Context State
| State Holder | Scope | Fields / Structure | Lifecycle & Limits |
|---|---|---|---|
| `mcp_ctx` (`ContextVar[McpRequestContext \| None]`) | Per async task / HTTP request (`runtime.py`) | `auth_ctx: AuthContext`, `db: AsyncSession`, `settings: Settings` | Set in `mcp_endpoint`, read by `tool_session`, reset in `finally` |
| `mcp_server` (`MCPServer`) | Module singleton (`runtime.py`) | Name `"tripilot"`, `title="Tripilot"`, `version=get_settings().app_version`, `website_url`, `icons` (`Icon[]`), `instructions` | Registered at import time via `@mcp_server.tool()` across 4 `tools_*.py` modules |
| Active MCP session manager | Module global (`runtime.py`) | `StreamableHTTPSessionManager \| None` | Active during `mcp_lifespan()`; falls back to ephemeral per-request manager when absent |
| `request_id_ctx` (`ContextVar[str]`) | Per async task / HTTP request (`fastapi_core.observability.logging`) | `str`, default `"-"` | Set in pure ASGI `EdgeSecurityMiddleware`, read by log filter, reset in `finally` |
| Shared `httpx.AsyncClient` | Process / event-loop global (`fastapi_core.resilience.http`) | `httpx.AsyncClient \| None`, `AbstractEventLoop \| None` | Lazy init (`timeout=5.0s`, `trust_env=False`, max `40` conn, `15` keepalive, `30.0s` expiry); closed in `close_shared_http_client()` |
| Circuit breaker registry | Process global (`fastapi_core.resilience.http`) | `dict[str, CircuitBreaker]` (`state`: `closed \| open \| half_open`, `failure_count`, opened timestamp, half-open probe flag) | Threshold `4` consecutive failures, cooldown `30.0s`; cleared on shutdown or `reset_circuit_breakers()` |
| `SlidingWindowRateLimiter` | Process global (`fastapi_core.security.ratelimit`) | Thread-safe (`threading.Lock`) per-key hit-timestamp deques (`max_keys=4096`) | `60.0s` monotonic sliding window; evicts stale then oldest-activity key at capacity |

### 2.2 Configuration & Threshold Constants
| Setting / Constant | Default | Source | Notes |
|---|---|---|---|
| `APP_ENV` (`Settings.app_env`) | `"PROD"` | `core/config.py` | Blank/null normalizes to `"PROD"`; `"DEV"` enables Swagger/OpenAPI, `env` in `/healthz`, `DEV` bypass, human logs |
| `CORS_ORIGINS` (`Settings.cors_origins`) | `"http://localhost:4200"` | `core/config.py` | Comma-separated; `"*"` raises `ValidationError` (`allow_credentials=True`) |
| `PUBLIC_BASE_URL` (`Settings.public_base_url`) | `None` | `core/config.py` | Canonical HTTP(S) origin validated via `validate_http_origin` (no path/query/fragment/userinfo); **required in `PROD`** (OAuth discovery `/.well-known/oauth-*`, `GET /oauth/authorize`, and `POST /oauth/token` fail closed with HTTP `503`, and `/mcp` `401` omits `resource_metadata` when unset) |
| `FRONTEND_BASE_URL` (`Settings.frontend_base_url`) | `None` (`http://localhost:4200` in `DEV`, first `https://` `CORS_ORIGINS` in `PROD`) | `core/config.py` | Angular SPA origin for `/oauth/authorize` -> `/oauth/consent` redirects; `OAuthSettings.frontend_base_url` defaults fail-closed to `None` (`503` on `/oauth/authorize`) |
| `RATE_LIMIT_ENABLED` (`Settings.rate_limit_enabled`) | `None` (`True` in `PROD`, `False` in `DEV`) | `core/config.py` | Blank string normalizes to `None` |
| `RATE_LIMIT_PLACES_PER_MIN` / `RATE_LIMIT_PUBLIC_PER_MIN` | `30` / `60` | `core/config.py` | `<= 0` disables enforcement in `SlidingWindowRateLimiter.check` |
| `TRUSTED_PROXY_HOPS` (`Settings.trusted_proxy_hops`) | `1` (validated `0..5`) | `core/config.py` | Passed to `extract_client_ip`; picks the Nth entry from the right of `X-Forwarded-For` (`0` uses `request.client.host`) |
| `OAUTH_AUTH_REQUEST_TTL_SEC` / `OAUTH_AUTH_CODE_TTL_SEC` | `600` / `60` | `core/constants.py` | Opaque consent ticket (`10 min`) and single-use auth code (`60 s`) lifetimes |
| `OAUTH_ACCESS_TOKEN_TTL_SEC` / `OAUTH_REFRESH_TOKEN_TTL_SEC` | `3600` / `2592000` (`30 d`) | `core/constants.py` | OAuth 2.1 access (`tp_oat_*`) and rotating refresh (`tp_ort_*`) token lifetimes |
| `OAUTH_LAST_USED_MIN_INTERVAL_SEC` / `OAUTH_DCR_MAX_PER_MIN` / `OAUTH_TOKEN_MAX_PER_MIN` | `300` / `20` / `60` | `core/constants.py` | `OAuthGrant.last_used_at` write throttle and IP rate limits on `/oauth/register` & `/oauth/{token,revoke}` |
| `DEFAULT_READYZ_TIMEOUT_SECONDS` | `2.0` s | `fastapi_core.observability.health` | `asyncio.wait_for` timeout around `SELECT 1` |
| `DEFAULT_HTTP_RETRY_MAX_ATTEMPTS` / `DEFAULT_HTTP_RETRY_BACKOFF_SEC` | `2` / `0.15` | `fastapi_core.resilience.http` | Retries on `{429, 502, 503, 504}` and transport/timeout errors (non-idempotent methods retry only pre-send errors unless `retry_non_idempotent=True`) |
| `DEFAULT_CIRCUIT_BREAKER_FAILURE_THRESHOLD` / `RECOVERY_SEC` | `4` / `30.0` | `fastapi_core.resilience.http` | Process-local monotonic breaker thresholds |
| `LINK_RESOLVE_TIMEOUT_SEC` / `LINK_MAX_REDIRECTS` / `LINK_HTML_MAX_BYTES` / `LINK_TITLE_MAX_LENGTH` | `4.0` / `4` / `32768` / `160` | `core/constants.py` | Cloud link HTML streaming caps |
| `PLACES_HTTP_TIMEOUT_SEC` / `PLACES_MAX_REDIRECTS` | `5.0` / `5` | `core/constants.py` | Places HTTP timeout & Google Maps redirect hop limit |

---

## 3. API & UI Contracts

*(No frontend UI components belong to this domain; surface is HTTP + JSON-RPC/OpenAPI/Ops.)*

### 3.1 HTTP Endpoints
| Method & Path | Auth & Rate Limit | `include_in_schema` / `PROD` Availability | Response Contract |
|---|---|---|---|
| `POST /mcp` | `require_mcp_member_auth` (`HTTP 401` with RFC 9728 `WWW-Authenticate` via `build_bearer_challenge`, omitting `resource_metadata` in `PROD` when `PUBLIC_BASE_URL` is unset / `403`); per-tool PAT & OAuth scopes (`-32003`); user bucket `"places"` on 4 tools | In `DEV` schema (`router`); enabled in `DEV` & `PROD` | Stateless Streamable HTTP JSON-RPC 2.0 (`200`, `400`, `202`); `Cache-Control: no-store`; public non-credentialed CORS (`PublicOAuthCorsMiddleware`) |
| `GET /.well-known/oauth-protected-resource` & `GET /.well-known/oauth-protected-resource/mcp` | Public; `limit_public_endpoint("public")` (`60/min` per IP) | In `DEV` schema (`oauth.public_router`); enabled in `DEV` & `PROD` | `200 ProtectedResourceMetadata` (RFC 9728: `resource`, `authorization_servers`, `scopes_supported`, `bearer_methods_supported: ["header"]`, `resource_name`) or `503` in `PROD` if `PUBLIC_BASE_URL` is unset; public CORS |
| `GET /.well-known/oauth-authorization-server` | Public; `limit_public_endpoint("public")` (`60/min` per IP) | In `DEV` schema (`oauth.public_router`); enabled in `DEV` & `PROD` | `200 AuthorizationServerMetadata` (RFC 8414: `issuer`, `authorization_endpoint`, `token_endpoint`, `registration_endpoint`, `revocation_endpoint`, `code_challenge_methods_supported: ["S256"]`, `authorization_response_iss_parameter_supported: true`) or `503` in `PROD` if `PUBLIC_BASE_URL` is unset; public CORS |
| `POST /oauth/register` | Public; IP bucket `"oauth_register"` (`min(rate_limit_public_per_min, 20)/min`) | In `DEV` schema (`oauth.public_router`); enabled in `DEV` & `PROD` | `201 ClientRegistrationResponse` (RFC 7591) or `400` RFC 6749 JSON error; `Cache-Control: no-store`, `Pragma: no-cache`; public CORS |
| `GET /oauth/authorize` | Public; `limit_public_endpoint("public")` (`60/min` per IP) | In `DEV` schema (`oauth.public_router`); enabled in `DEV` & `PROD` | `302` to `{FRONTEND_BASE_URL}/oauth/consent?request_id=...` or error redirect with `iss` + `state` (`400` JSON on invalid client/redirect; `503` if `PUBLIC_BASE_URL` or consent frontend unconfigured in `PROD`); `Cache-Control: no-store`, `Pragma: no-cache`; **no public CORS** |
| `POST /oauth/token` | Public + client auth (Basic / form / `none`); IP bucket `"oauth_token"` (`min(rate_limit_public_per_min, 60)/min`) | In `DEV` schema (`oauth.public_router`); enabled in `DEV` & `PROD` | `application/x-www-form-urlencoded`; `200 OAuthTokenResponse` (`tp_oat_*` + rotating `tp_ort_*`), `400`/`401` RFC 6749 JSON error (`WWW-Authenticate: Basic` on Basic `invalid_client`), or `503` in `PROD` if `PUBLIC_BASE_URL` is unset; `Cache-Control: no-store`, `Pragma: no-cache`; public CORS |
| `POST /oauth/revoke` | Public + client auth; IP bucket `"oauth_token"` (`min(rate_limit_public_per_min, 60)/min`) | In `DEV` schema (`oauth.public_router`); enabled in `DEV` & `PROD` | `application/x-www-form-urlencoded`; `200 {}` (RFC 7009, client-scoped); `Cache-Control: no-store`, `Pragma: no-cache`; public CORS |
| `GET /gpt-openapi.json` | Public; `limit_public_endpoint("public")` (`60/min` per IP) | `include_in_schema=False`; enabled in `DEV` & `PROD` | OpenAPI JSON via `build_pruned_openapi_schema` filtered to 30 `/api/v1/*` operations, `HTTPBearer` security, pruned schemas (41 models) |
| `GET /llms.txt` | Public; `limit_public_endpoint("public")` (`60/min` per IP) | In `DEV` schema (`discovery_router`); enabled in `DEV` & `PROD` | `text/plain` English AI guide documenting MCP OAuth 2.1 + PAT auth, `POST /mcp`, 48 MCP tools, `/gpt-openapi.json`, key REST routes |
| `GET /favicon.ico`, `/favicon.svg`, `/apple-touch-icon.png`, `/icon.png`, `/icon-192.png` | Unauthenticated; unthrottled | `include_in_schema=False`; enabled in `DEV` & `PROD` | Bundled Tripilot brand icons from `app/data/icons/` (`Cache-Control: public, max-age=86400`) for AI connector icon discovery |
| `GET /healthz` | Unauthenticated; unthrottled | In `DEV` schema; enabled in `DEV` & `PROD` | `200 {"status": "ok", "service": "tripilot-api"}` (`+"env": "DEV"` when `is_dev`) |
| `GET /readyz` | Unauthenticated; unthrottled | In `DEV` schema; enabled in `DEV` & `PROD` | `200 {"status": "ok", "service": "tripilot-api", "database": "ok"}` or `503 {"status": "unavailable", "service": "tripilot-api", "database": "unavailable"}` |
| `GET /api/v1/openapi.json`, `/api/v1/docs`, `/api/v1/redoc` | Unauthenticated; unthrottled | `DEV` only (`404` in `PROD`) | Standard FastAPI OpenAPI 3.1 / Swagger UI / ReDoc; `Cache-Control: no-store`; relaxed CSP on `/docs` & `/redoc` |

### 3.2 `/gpt-openapi.json` Route Inclusion & Exclusion Contract (`discovery.py`)
Excluded `/api/v1/*` prefixes (`_EXCLUDED_GPT_OPENAPI_PREFIXES`):
`/api/v1/admin`, `/api/v1/invites`, `/api/v1/me`, `/api/v1/oauth`, `/api/v1/tokens`, `/api/v1/public`, `/api/v1/shares`, `/api/v1/trips/{trip_id}/shares`, `/api/v1/trips/{trip_id}/members`, `/api/v1/members`, `/api/v1/trips/{trip_id}/settlements`, `/api/v1/settlements`, `/api/v1/trips/{trip_id}/checklist`, `/api/v1/checklist-items`, `/api/v1/checklist-lists`, `/api/v1/checklist-presets`.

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
| `tools_trips.py` | `append_day` | `trips:write` | — | `TripService.append_day` |
| `tools_trips.py` | `update_day_title` | `trips:write` | — | `TripService.update_day` (`title`, `notes`) |
| `tools_trips.py` | `delete_trip_day` | `trips:write` | — | `TripService.delete_day` |
| `tools_trips.py` | `create_day_option` | `trips:write` | — | `clone_day_option` (validates `day_id` membership + optional `summary_notes`) if `clone_from_option_id` else `add_day_option` |
| `tools_trips.py` | `clone_day_option` | `trips:write` | — | `TripService.clone_day_option` |
| `tools_trips.py` | `rename_day_option` | `trips:write` | — | `TripService.update_day_option` (`label`, optional `summary_notes`) |
| `tools_trips.py` | `delete_day_option` | `trips:write` | — | `TripService.delete_day_option` |
| `tools_trips.py` | `set_active_option` | `trips:write` | — | `TripService.set_active_option` |
| `tools_trips.py` | `recalculate_option_route` | `trips:write` | — | `TripService.recalculate_option_route` |
| `tools_trips.py` | `list_trip_shares` | `trips:read` | — | `TripService.list_shares` *(excluded from `/gpt-openapi.json`)* |
| `tools_trips.py` | `create_trip_share` | `trips:write` | — | `TripService.create_share` (`parse_iso_datetime` for `expires_at`) |
| `tools_trips.py` | `revoke_trip_share` | `trips:write` | — | `TripService.revoke_share` -> `{"revoked": true, "share_id"}` |
| `tools_itinerary.py` | `add_itinerary_item` | `trips:write` | — | `TripService.add_item` |
| `tools_itinerary.py` | `add_item_by_date` | `trips:write` | — | MCP-only date/option-label resolver -> `add_item` |
| `tools_itinerary.py` | `update_itinerary_item` | `trips:write` | — | `TripService.update_item` (flat optional args; `None` omitted; *Known Limitation `R-11`*) |
| `tools_itinerary.py` | `delete_itinerary_item` | `trips:write` | — | `TripService.delete_item` |
| `tools_itinerary.py` | `select_choice_item` | `trips:write` | — | `TripService.select_choice_item` |
| `tools_itinerary.py` | `reorder_itinerary_items` | `trips:write` | — | `TripService.reorder_items` |
| `tools_itinerary.py` | `move_itinerary_item` | `trips:write` | — | `TripService.move_item` (`target_option_id` or `target_date` + `option_label`) |
| `tools_checklists.py` | `list_trip_checklist` | `trips:read` | — | `ChecklistService.list_trip_checklist` |
| `tools_checklists.py` | `add_checklist_items` | `trips:write` | — | `ChecklistService.batch_create_items` (max 100/call, 300/trip) |
| `tools_checklists.py` | `update_checklist_item` | `trips:write` | — | `ChecklistService.update_item` (supports `clear_due_date`, `clear_notes`) |
| `tools_checklists.py` | `delete_checklist_item` | `trips:write` | — | `ChecklistService.delete_item` |
| `tools_checklists.py` | `list_saved_checklists` | `trips:read` | — | Combines `list_saved_lists` + `list_builtin_presets(lang)` (`include_items` toggle) |
| `tools_checklists.py` | `create_saved_checklist` | `trips:write` | — | `ChecklistService.create_saved_list` |
| `tools_checklists.py` | `update_saved_checklist` | `trips:write` | — | `ChecklistService.update_saved_list` (validates args after `trips:write` scope check) |
| `tools_checklists.py` | `delete_saved_checklist` | `trips:write` | — | `ChecklistService.delete_saved_list` |
| `tools_checklists.py` | `import_checklist_into_trip` | `trips:write` | — | `ChecklistService.import_into_trip` (validates args after `trips:write` scope check) |
| `tools_utilities.py` | `search_places` | `trips:read` | `"places"` | `get_place_search_provider().search` (`limit` clamped `1..10`) |
| `tools_utilities.py` | `resolve_google_maps_url` | `trips:read` | `"places"` | `places.resolve_google_maps_url` (raises `ValueError` -> `ToolError` on `None`) |
| `tools_utilities.py` | `search_airports` | `trips:read` | — | `airport_service.search_airports` (`limit` `1..30`) |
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
| `tools_utilities.py` | `get_fx_rate` | `expenses:read` | `"places"` | `get_fx_provider().get_rate`; `to_currency` defaults to `None` -> `user.home_currency` |
| `tools_utilities.py` | `get_travel_stats` | `stats:read` | — | `StatsService.get_travel_stats(year, scope)` |

---

## 4. Business Rules

### Remote MCP Transport, Auth & Tool Runtime
- **R-01** (`mcp/runtime.py`): `POST /mcp` runs in-process over official MCP Streamable HTTP (`StreamableHTTPSessionManager(..., json_response=True, stateless=True)`). When FastAPI lifespan has started, requests dispatch through the active lifespan session manager; otherwise `dispatch_stateless_mcp` creates an ephemeral `StreamableHTTPSessionManager` per request. Module-global session management and import-time `mcp_server` version binding intentionally target single-process deployment.
- **R-02** (`mcp/__init__.py`, `core/auth.py`, `fastapi_core.oauth.challenge`): `POST /mcp` requires `require_mcp_member_auth`, returning HTTP `401` with `WWW-Authenticate` built via `build_bearer_challenge` (`Bearer resource_metadata="<origin>/.well-known/oauth-protected-resource/mcp"` when no bearer token is supplied, or `Bearer error="invalid_token", resource_metadata="..."` when an invalid/expired/revoked/refresh token was supplied—including PAT and OAuth tokens revoked upon user suspension; when no canonical public origin is configured in `PROD`, `resource_metadata` is omitted, returning `Bearer` or `Bearer error="invalid_token"`), and HTTP `403` for uninvited `USER` or Firebase-authenticated suspended accounts before any JSON-RPC dispatch. Authorized requests (PAT, OAuth `tp_oat_*`, Firebase, or `DEV`) bind `McpRequestContext(auth_ctx, db, settings)` in `mcp_ctx` and reset it in `finally`.
- **R-03** (`mcp/runtime.py`): Every tool opens `tool_session(scope, ...)`; if `not ctx.auth_ctx.has_scope(scope)`, `tool_session` raises `MCPError(code=-32003, message=f"Missing required scope: {scope}")`, serialized as HTTP `200` JSON-RPC `error.code == -32003`.
- **R-04** (`mcp/tools_checklists.py`): `update_saved_checklist` and `import_checklist_into_trip` validate required argument presence *inside* `tool_session("trips:write")`, so under-scoped PATs and OAuth tokens always receive JSON-RPC `-32003` (`Missing required scope: trips:write`) before argument `ToolError` checks.
- **R-05** (`mcp/runtime.py`): Inside `tool_session`, `MCPError` propagates unchanged; `ToolError`, `HTTPException`, `FxRateUnavailableError`, Pydantic `ValidationError`, `decimal.InvalidOperation`, `KeyError`, and `ValueError` invoke `await ctx.db.rollback()` and raise descriptive `ToolError` (`result.isError = True`); any other `Exception` invokes `await ctx.db.rollback()`, logs the traceback, and raises `ToolError("Unexpected server error while executing tool.")`.
- **R-06** (`mcp/runtime.py`, `core/rate_limit.py`): When `rate_limit_bucket` is set on `tool_session`, `enforce_user_rate_limit` raises `HTTPException(429)` on overflow, which `tool_session` intentionally intercepts and maps to HTTP `200` `ToolError` (stripping status `429` and `Retry-After`) per JSON-RPC tool-error convention.
- **R-07** (`mcp/runtime.py`): Streamable HTTP transport rejects malformed JSON bodies with HTTP `400` (`error.code == -32700`), rejects JSON-RPC batch arrays with HTTP `400` (`error.code == -32602`), and returns HTTP `202` for JSON-RPC notifications such as `notifications/initialized`.
- **R-08** (`mcp/runtime.py`): Tool results serialize via `json_text` (`json.dumps(..., ensure_ascii=False, indent=2, default=str)`). `parse_iso_datetime` maps blank strings to `None`, 10-char `YYYY-MM-DD` strings to UTC midnight (`00:00:00+00:00`), and naive ISO datetimes to UTC.

### MCP Tool Contracts & Parity
- **R-09** (`mcp/tools_*.py`): Exactly 48 MCP tools are registered across `tools_trips.py` (17), `tools_itinerary.py` (7), `tools_checklists.py` (9), and `tools_utilities.py` (15).
- **R-10** (`mcp/tools_trips.py`, `mcp/tools_itinerary.py`):
  - `get_trip` filters `days` by `day_index` when provided, raising `ValueError` if absent.
  - `add_item_by_date` and `move_itinerary_item` resolve `target_date` (`YYYY-MM-DD`) and optional case-insensitive `option_label` (defaulting to `active_option_id`).
  - `create_day_option` verifies `day_id` ownership and `clone_from_option_id` membership on `day_id` before delegating to `clone_day_option` (and persists optional `summary_notes` when provided), or delegates to `add_day_option` when `clone_from_option_id` is omitted.
  - `rename_day_option` updates `label` and optional `summary_notes` (matching REST `PATCH /api/v1/options/{option_id}` when `summary_notes` is provided).
- **R-11** (`mcp/tools_*.py`): `update_trip`, `update_day_title`, `update_itinerary_item`, and `update_expense` (non-FK fields) omit `None` parameters when constructing Pydantic patch models. Only `update_checklist_item` (`clear_due_date`, `clear_notes`) and `update_expense` (`""` -> `None` for `trip_day_id`, `itinerary_item_id`, `paid_by_member_id`) can clear existing nullable values via MCP. *(Known Limitation: scalar nullable fields on general MCP update tools cannot be cleared via `None`.)*
- **R-12** (`mcp/tools_utilities.py`, `api/v1/fx.py`, `api/v1/airports.py`): `get_fx_rate` declares `to_currency: str | None = None`, resolving omitted or blank `to_currency` to `ctx.auth_ctx.user.home_currency`, and enforces `rate_limit_bucket="places"` (matching REST `GET /api/v1/fx/rate` and live-FX expense create/update lookups). Conversely, MCP `search_airports` intentionally requires member auth + `trips:read` (no rate limit), whereas REST `GET /api/v1/airports/search` is public and IP-rate-limited.
- **R-13** (`mcp/tools_*.py`, `api/v1/*.py`): REST routes without 1:1 MCP tool counterparts are `POST /api/v1/shares/{share_token}/clone`, `GET /api/v1/public/trips/{share_token}`, `GET /api/v1/checklist-presets` (folded into `list_saved_checklists`), `POST /api/v1/trips/{trip_id}/checklist` (folded into `add_checklist_items`), and human-only `/me`, `/tokens*`, `/oauth/*`, `/invites/redeem`, `/admin/*`.
- **R-14** (`mcp/discovery.py`, `.agents/skills/tripilot/SKILL.md`, `api/v1/links.py`): Both `/llms.txt` and `.agents/skills/tripilot/SKILL.md` document MCP OAuth 2.1 discovery alongside `tp_pat_*` PATs, all 48 registered MCP tool names in backticks, and all 5 whitelisted cloud link providers (`Google Drive`, `Dropbox`, `OneDrive`, `iCloud`, `Notion`), guarded by an automated parity test in `tests/test_mcp_and_llms.py`.

### AI Discovery (`/gpt-openapi.json` & `/llms.txt`)
- **R-15** (`mcp/discovery.py`): `GET /gpt-openapi.json` is public, excluded from the default Swagger schema (`include_in_schema=False`), rate-limited under `"public"`, remains active when `APP_ENV=PROD`, and intentionally regenerates the OpenAPI dict dynamically on every request.
- **R-16** (`mcp/discovery.py`): `/gpt-openapi.json` keeps only `/api/v1/*` routes whose paths do not start with `_EXCLUDED_GPT_OPENAPI_PREFIXES` (explicitly excluding `/api/v1/oauth` alongside admin/account/token/invite/share/member/settlement/checklist routes), currently yielding exactly `30` operations (intentionally matching the ChatGPT Custom GPT Actions ceiling).
- **R-17** (`mcp/discovery.py`, `fastapi_core.openapi.prune`): `/gpt-openapi.json` delegates to `build_pruned_openapi_schema`, stripping `_api_v1_*` suffixes from `operationId` (truncating to `64` chars with `_{suffix}` deduplication starting at `2`), intentionally setting `security: [{"HTTPBearer": []}]` globally and on all 30 operations (including unauthenticated `GET /api/v1/airports/search`), and recursively pruning unreferenced `#/components/schemas/*` entries (41 schemas retained).
- **R-18** (`core/config.py`, `core/oauth_wiring.py`, `mcp/discovery.py`, `fastapi_core.security.origin`): Origin validation uses `validate_http_origin` (`Settings.public_base_url`, canonical HTTP(S) origin without path/query/fragment/userinfo) and origin resolution uses `resolve_public_origin`:
  - On origin-resolving OAuth endpoints (`/.well-known/oauth-*`, `GET /oauth/authorize`, `POST /oauth/token` via `core/oauth_wiring.py`), `PROD` calls `resolve_public_origin(..., fail_closed=True)` and fails closed with HTTP `503` when `PUBLIC_BASE_URL` is unset (never trusting request `Host` headers in `PROD`); `POST /mcp` `401` challenges (`build_bearer_challenge`) omit `resource_metadata` when no canonical origin is available in `PROD`. (`/oauth/register` and `/oauth/revoke` do not resolve public origin.)
  - In `DEV` (and for `/llms.txt` / `/gpt-openapi.json` discovery helpers when `PUBLIC_BASE_URL` is unset), `resolve_public_origin` prefers explicit `Settings.public_base_url` before falling back to `request.base_url` with `http://` -> `https://` upgrade when the first comma-separated token of `X-Forwarded-Proto` is `"https"`. *(Known Limitation: non-OAuth discovery fallback without `PUBLIC_BASE_URL` derives host from request `Host` header and ignores `X-Forwarded-Host`.)*
- **R-19** (`mcp/discovery.py`): `GET /llms.txt` is public, rate-limited under `"public"`, and returns `text/plain` embedding MCP OAuth 2.1 discovery endpoints (`/.well-known/oauth-protected-resource/mcp`, `/.well-known/oauth-authorization-server`, `/oauth/register`), `{base}/mcp`, `{base}/api/v1`, and `{base}/gpt-openapi.json` from resolved public origin.

### Edge Middleware, Probes, Security Headers, CORS & Logging
- **R-20** (`main.py`, `fastapi_core.observability.health`): `GET /healthz` is unauthenticated and unthrottled (registered via `create_health_router`), returning `{"status": "ok", "service": "tripilot-api"}` in `PROD` and adding `"env": settings.app_env` when `settings.is_dev` (via `_get_health_dev_env`).
- **R-21** (`main.py`, `fastapi_core.observability.health`): `GET /readyz` is unauthenticated and unthrottled, executing `SELECT 1` with `asyncio.wait_for(..., timeout=DEFAULT_READYZ_TIMEOUT_SECONDS)` (`2.0s`); returns `200` (`database: "ok"`) on success or `503` (`status: "unavailable", database: "unavailable"`) on any error, logging only `type(exc).__name__`.
- **R-22** (`main.py`, `core/config.py`): `/api/v1/openapi.json`, `/api/v1/docs`, and `/api/v1/redoc` are registered only when `settings.is_dev` (`APP_ENV=DEV`); missing or blank `APP_ENV` fails closed to `"PROD"`, returning `404` for all three routes.
- **R-23** (`main.py`, `fastapi_core.security.headers`): Pure ASGI `EdgeSecurityMiddleware` (installed via `install_edge_middleware`) validates incoming `X-Request-ID` against `^[A-Za-z0-9._-]{1,64}$`, falling back to `uuid.uuid4().hex[:16]`, binds `request_id_ctx`, echoes `X-Request-ID` on the response, and resets `request_id_ctx` in `finally`.
- **R-24** (`main.py`, `fastapi_core.security.headers`): Unhandled exceptions inside `EdgeSecurityMiddleware` (before response start) are logged via `logger.exception` and masked as HTTP `500 {"detail": "Internal server error", "request_id": req_id}`; `FxRateUnavailableError` is handled by FastAPI's exception handler as HTTP `503 {"detail": str(exc)}`.
- **R-25** (`main.py`, `fastapi_core.security.headers`): `EdgeSecurityMiddleware` (`apply_security_headers`) sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: geolocation=(), microphone=(), camera=()`, `Content-Security-Policy` (`"frame-ancestors 'none'"` on `DEV` `/api/v1/docs` & `/api/v1/redoc`, `"default-src 'none'; frame-ancestors 'none'"` elsewhere), `Cache-Control: no-store` on `/mcp`, `/mcp/*`, `/oauth/*`, and `/api/v1/*` (including `/api/v1/public/trips/*`) except `/api/v1/airports/*`, plus `Pragma: no-cache` on `/oauth/*`.
- **R-26** (`main.py`, `core/config.py`, `fastapi_core.oauth.middleware`):
  - Middleware order in `create_app`: `install_edge_middleware` (innermost) -> `CORSMiddleware` -> pure ASGI `PublicOAuthCorsMiddleware` (outermost).
  - `CORSMiddleware` enforces `settings.cors_origin_list` (wildcard `"*"` forbidden at `Settings` validation) with `allow_credentials=True`, explicit methods (`GET, POST, PUT, PATCH, DELETE, OPTIONS`), explicit request headers (`Authorization, Content-Type, X-Request-ID, Accept, Accept-Language, Mcp-Session-Id, MCP-Protocol-Version`), and exposed headers (`X-Request-ID, Retry-After, Mcp-Session-Id, WWW-Authenticate`).
  - Pure ASGI `PublicOAuthCorsMiddleware` is registered outermost (after `CORSMiddleware`) and applies strictly to the 7 non-credentialed OAuth/MCP paths (`/.well-known/oauth-protected-resource`, `/.well-known/oauth-protected-resource/mcp`, `/.well-known/oauth-authorization-server`, `/oauth/register`, `/oauth/token`, `/oauth/revoke`, `/mcp`): when an `Origin` header is present, `OPTIONS` preflights return `204` with `Access-Control-Allow-Origin: *`, path-specific methods, and `Access-Control-Allow-Headers` (`Authorization, Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id, X-Request-ID`, rejecting unlisted headers with `400`), while non-preflight responses attach `Access-Control-Allow-Origin: *`, `Access-Control-Expose-Headers: WWW-Authenticate, Mcp-Session-Id, X-Request-ID, Retry-After`, and strip any `Access-Control-Allow-Credentials`. `/oauth/authorize` and `/api/v1/*` are never handled by `PublicOAuthCorsMiddleware`. Both CORS middlewares handle `OPTIONS` preflight directly without invoking `EdgeSecurityMiddleware`.
- **R-27** (`main.py`, `fastapi_core.observability.logging`): `configure_logging(is_dev, token_prefixes=("tp_pat_", "tp_oat_", "tp_ort_", "tp_ocs_", "tp_ocd_"))` sets root level `INFO`, removes prior managed stream handlers (avoiding duplication without removing third-party handlers), attaches a request-ID log filter and `SecretRedactionFilter` (redacting `Bearer <token>`, `?token=<value>`, and `tp_*` prefixed secrets to `[REDACTED]` across log messages, args, and exception tracebacks), and formats stdout logs as human-readable text in `DEV` or single-line Cloud Logging JSON (`timestamp`, `severity`, `logger`, `message`, `request_id`, optional `exception`) in `PROD`.

### Outbound HTTP Resilience, SSRF Safety & Rate Limiting
- **R-28** (`fastapi_core.resilience.http`): `get_shared_http_client()` lazily binds an `httpx.AsyncClient` (`timeout=5.0s`, `trust_env=False`, pool limits `40`/`15`/`30.0s`) to the current running event loop; `close_shared_http_client()` closes it and resets all circuit breakers on shutdown. *(Known Limitation: switching event loops—primarily in tests—replaces the client without closing the prior instance.)*
- **R-29** (`fastapi_core.resilience.http`, `services/places.py`): `request_with_resilience` executes up to `max_attempts=2` with `backoff_sec=0.15` on HTTP `{429, 502, 503, 504}` and transport/timeout errors; non-idempotent methods (`POST`/`PATCH`) retry only pre-send errors (`ConnectError`, `ConnectTimeout`, `PoolTimeout`) unless `retry_non_idempotent=True`. Tripilot's read-only Google Places `POST searchText` call (`services/places.py`) explicitly passes `retry_non_idempotent=True` to preserve transient-5xx retries. Per-upstream `CircuitBreaker` opens after `4` consecutive failures, blocks calls with `UpstreamUnavailableError` for `30.0s`, permits `1` concurrent `half_open` probe (calling `abort_probe()` in `finally` if unsettled), and closes on any non-429 `< 500` status.
- **R-30** (`fastapi_core.security.ssrf`): `ensure_public_url_target(hostname)` rejects empty/dot-only hostnames, checks literal IPs directly (including explicit blocking of 6to4 `2002::/16` and Teredo `2001::/32`), resolves hostnames via `loop.getaddrinfo(host, None, type=SOCK_STREAM)`, and rejects empty results or any IP failing `is_global` or matching non-public flags (`ValueError`). *(Known Limitation: resolution occurs prior to `httpx` socket connection — pre-connect DNS-rebinding TOCTOU window.)*
- **R-31** (`api/v1/links.py`, `services/places.py`): `fetch_cloud_link_title` and `resolve_google_maps_url` allow only `http`/`https` schemes and whitelisted hosts (`drive/docs.google.com`, `dropbox.com`, `onedrive.live.com`, `1drv.ms`, `icloud.com`, `notion.so`, `*.notion.site` for cloud links; Google Maps host/shortener regexes for Maps URLs), disable `follow_redirects`, validate every redirect hop via `ensure_public_url_target` up to `4` / `5` hops, cap cloud HTML reads at `32,768` bytes / `160`-char titles, and collapse network/SSRF exceptions to `None` (REST `200 {"title": null}` or `422`). *(Known Limitation: manual redirect streams bypass `request_with_resilience`.)*
- **R-32** (`fastapi_core.security.ratelimit`): Thread-safe `SlidingWindowRateLimiter` (`threading.Lock`) records monotonic timestamps in a `60.0s` sliding window capped at `4096` keys (evicting stale keys first, then oldest last-hit key) and raises `HTTPException(429, headers={"Retry-After": ceil(remaining)})` when count `>= limit > 0` (`limit <= 0` bypasses; `window_sec <= 0` raises `ValueError`). *(Known Limitation: counters are process-local in memory.)*
- **R-33** (`core/rate_limit.py`, `core/auth.py`): `enforce_user_rate_limit` / `require_scope_with_rate_limit` delegates to `enforce_key_rate_limit` limiting callers by `user:{user.id}:{bucket}` against `settings.rate_limit_places_per_min` (`30/min`) only when `settings.is_rate_limit_enabled` is `True` and `not auth_ctx.is_admin(settings)` (`DEV`, `OWNER`/`ADMIN`, or `ADMIN_EMAILS`, covering Firebase, PAT, and OAuth).
- **R-34** (`core/rate_limit.py`, `fastapi_core.security.ratelimit`, `core/oauth_wiring.py`): `limit_public_endpoint("public")` delegates to `rate_limit_by_ip` using `extract_client_ip(request, settings.trusted_proxy_hops)` (`TRUSTED_PROXY_HOPS` defaults to `1`, combining multiple `X-Forwarded-For` headers and selecting the Nth rightmost hop; `0` falls back to `request.client.host`). It limits `/gpt-openapi.json`, `/llms.txt`, `/api/v1/airports/search`, `/api/v1/public/trips/{share_token}`, `/.well-known/oauth-*`, and `/oauth/authorize` by `ip:{client_ip}:public` (`60/min`); `/oauth/register` uses `ip:{client_ip}:oauth_register` (`min(rate_limit_public_per_min, 20)/min`) and `/oauth/{token,revoke}` use `ip:{client_ip}:oauth_token` (`min(rate_limit_public_per_min, 60)/min`) when `settings.is_rate_limit_enabled` is `True`.

### MCP OAuth 2.1 Authorization Server (`fastapi_core.oauth`)
- **R-35 (Decoupled Package Boundary)**: `fastapi_core.oauth` (`LilG-Cheng-Ju/fastapi-core` `v0.3.0`, GitHub Release wheel) has zero cross-package imports (enforced by AST static test in `fastapi-core`). ORM models are bound via `create_oauth_models(Base, user_fk="users.id")` in `apps/api/app/models/oauth.py`, `OAuthSettings` defaults fail-closed (`frontend_base_url=None`, neutral `oauth_*` prefixes), and all Tripilot bindings (`tp_*` prefixes, `resource_path="/mcp"`, `OAUTH_MODELS`, `PUBLIC_BASE_URL` `PROD` fail-closed origin resolver, auth/rate-limit adapters) live in `apps/api/app/core/oauth_wiring.py`. `apps/api/tests/test_oauth.py` asserts `apps/api/app/oauth` does not exist and checks `fastapi_core.oauth` neutral defaults.
- **R-36 (RFC 9728 / RFC 8414 Discovery & Fail-Closed Origins in `PROD`)**: `/.well-known/oauth-protected-resource` and `/.well-known/oauth-protected-resource/mcp` advertise `resource="{origin}/mcp"`, `authorization_servers=[origin]`, `scopes_supported=ALL_SCOPES`, `bearer_methods_supported=["header"]`, and `resource_name="Tripilot MCP"`. `/.well-known/oauth-authorization-server` advertises `issuer=origin`, `/oauth/{authorize,token,register,revoke}`, `code_challenge_methods_supported=["S256"]`, `token_endpoint_auth_methods_supported=["none", "client_secret_post", "client_secret_basic"]`, and `authorization_response_iss_parameter_supported=True`. In `PROD`, if `PUBLIC_BASE_URL` is unset, origin-resolving OAuth endpoints (`/.well-known/oauth-*`, `GET /oauth/authorize`, `POST /oauth/token`) fail closed with HTTP `503` (never trusting request `Host` headers); if `frontend_base_url` resolves to `None` in `PROD`, `GET /oauth/authorize` fails closed with HTTP `503 {"error": "server_error", ...}`.
- **R-37 (RFC 7591 Dynamic Client Registration)**: `POST /oauth/register` validates `redirect_uris` (`1..10` URIs, `<= 1024` chars, strictly `https://` or loopback `http://` for `localhost`/`127.0.0.1`/`::1`, rejecting wildcards, fragments, userinfo, whitespace, and control chars), strips control chars from `client_name` (`<= 160` chars, default `"MCP Client"`), validates `token_endpoint_auth_method` / `grant_types` (requiring `authorization_code`) / `response_types` (`code`), silently drops unsupported scopes per RFC 7591 §2 (defaulting to `ALL_SCOPES` when none remain), hashes any issued `tp_ocs_*` secret with SHA-256, and returns `201` with `client_id` (`tp_cid_*`).
- **R-38 (Authorization Entry, PKCE, Loopback Port Matching & Resource Binding)**: `GET /oauth/authorize` rejects unknown/inactive `client_id`, unregistered `redirect_uri`, or invalid `state` directly with `400` JSON (never redirecting to unverified URIs). Loopback `http://` redirect URIs permit RFC 8252 §7.3 dynamic port matching on identical scheme, host, path, and query. After `client_id` and `redirect_uri` verify, protocol errors redirect with `error`, `error_description`, `iss`, and `state`. PKCE `S256` (`code_challenge` 43..128 base64url chars) is mandatory for all public and DCR clients (and optional for static confidential clients unless supplied, in which case `S256` is required). Standard OIDC/offline scopes (`offline_access`, `openid`, `profile`, `email`) are ignored while unknown Tripilot scopes fail with `invalid_scope`. Optional RFC 8707 `resource` must match `{origin}/mcp` (`invalid_target` otherwise). Valid requests create a `600 s` `OAuthAuthRequest` ticket and `302`-redirect to `{frontend_base_url}/oauth/consent?request_id=...`.
- **R-39 (Token Endpoint, Client Auth, Replay & Refresh Rotation)**: `POST /oauth/token` requires `application/x-www-form-urlencoded` (rejecting JSON bodies with RFC 6749 `400 invalid_request`). Client authentication supports HTTP Basic (RFC 6749 §2.3.1 `unquote_plus`, returning `401` + `WWW-Authenticate: Basic realm="OAuth"` on Basic `invalid_client`, accepting empty-secret Basic auth for `token_endpoint_auth_method == "none"` public clients while rejecting non-empty secrets), form `client_secret`, or public `client_id`, and rejects mixed mechanisms.
  - `grant_type=authorization_code`: verifies active client, `redirect_uri`, PKCE `S256` (plus RFC 9700 §2.1.1 rejection of unexpected `code_verifier` on non-PKCE static confidential codes), RFC 8707 `resource`, and active member principal; atomically consumes `OAuthAuthorizationCode` (`60 s` TTL, `UPDATE ... RETURNING id`), revoking the linked `OAuthGrant` + all its tokens if a code is replayed; creates `OAuthGrant` and issues a `3600 s` `tp_oat_*` access token + `30 d` `tp_ort_*` refresh token.
  - `grant_type=refresh_token`: verifies owning `grant.client_id == client.client_id` **before** mutating any rotation/revocation state; on reuse of an already-rotated token (`rotated_at is not None` or atomic `UPDATE ... RETURNING id` miss), revokes the entire `OAuthGrant` and all tokens; validates optional `resource` and subset `scope`, preserving original `grant.scopes` while recording effective scopes on the new access token's `oauth_tokens.scopes` (RFC 6749 §6).
- **R-40 (RFC 7009 Client-Scoped Revocation)**: `POST /oauth/revoke` authenticates the client (`application/x-www-form-urlencoded`), requires `token`, revokes the matching `OAuthGrant` and all its tokens only when `grant.client_id == client.client_id`, and always returns `200 {}` for unknown or cross-client tokens without leaking token existence.

---

## 5. Failure, Edge & Security Invariants

1. **Fail-Closed Defaults**: `Settings.app_env` defaults to `"PROD"` even when `APP_ENV=""` or whitespace, disabling `/api/v1/openapi.json`, `/api/v1/docs`, `/api/v1/redoc`, and `DEV` auth bypass while enabling rate limiting; missing `PUBLIC_BASE_URL` in `PROD` fails closed with HTTP `503` on origin-resolving OAuth endpoints (`/.well-known/oauth-*`, `GET /oauth/authorize`, `POST /oauth/token`) and omits `resource_metadata` from `POST /mcp` `401` challenges; `OAuthSettings.frontend_base_url` defaults to `None` so missing `FRONTEND_BASE_URL` and HTTPS `CORS_ORIGINS` in `PROD` fails closed with `503` on `/oauth/authorize`.
2. **Secret & Internal Detail Masking**:
   - `Settings.google_places_api_key` uses `SecretStr` (redacted in `repr`).
   - `configure_logging(..., token_prefixes=("tp_pat_", "tp_oat_", "tp_ort_", "tp_ocs_", "tp_ocd_"))` attaches `SecretRedactionFilter` to redact `Bearer` tokens, `?token=` query parameters, and `tp_*` secrets across log messages and exception tracebacks.
   - `/readyz` failure returns generic `database: "unavailable"` and logs only `type(exc).__name__`.
   - `EdgeSecurityMiddleware` masks unhandled `500` errors behind `{"detail": "Internal server error", "request_id": req_id}`.
   - `tool_session` masks unexpected tool exceptions behind `ToolError("Unexpected server error while executing tool.")` after rolling back the DB session.
3. **Header & Transport Hardening**:
   - Every response routed through `EdgeSecurityMiddleware` carries `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: geolocation=(), microphone=(), camera=()`, and `Content-Security-Policy` with `frame-ancestors 'none'`.
   - All `/mcp*`, `/oauth/*`, and private `/api/v1/*` responses carry `Cache-Control: no-store` (plus `Pragma: no-cache` on `/oauth/*`).
   - `CORS_ORIGINS` strictly forbids `"*"` when `allow_credentials=True`; `CORSMiddleware` rejects unlisted request headers (e.g., `400` on preflight); pure ASGI `PublicOAuthCorsMiddleware` (`fastapi_core.oauth.middleware`) grants non-credentialed `*` CORS strictly on the 7 public OAuth/MCP paths and never on `/oauth/authorize` or `/api/v1/*`.
   - `get_shared_http_client()` sets `trust_env=False` so ambient proxy/`HTTP_PROXY` variables cannot hijack outbound calls.
4. **SSRF & Redirect Containment**:
   - Both `fetch_cloud_link_title` and `resolve_google_maps_url` disable automatic `httpx` redirects and re-validate both hostname allowlists and `ensure_public_url_target` on every redirect hop (`4` / `5` max hops) using streaming reads (`32 KiB` HTML limit for cloud links; headers-only for Maps redirects).
   - Literal loopback/link-local/private/IPv6-loopback/6to4/Teredo IPs (`127.0.0.1`, `169.254.169.254`, `10.0.0.1`, `::1`, `2002::/16`, `2001::/32`) and hostnames resolving to non-global IPs are blocked with `ValueError`.
5. **Authorization & OAuth 2.1 Protocol Isolation on AI Surfaces**:
   - `POST /mcp` enforces `require_mcp_member_auth` (`WWW-Authenticate` via `build_bearer_challenge` on `401` including revoked PAT/OAuth tokens of suspended users; `403` for uninvited `USER` or Firebase-authenticated suspended accounts) + per-tool PAT/OAuth scopes (`-32003` on denial) and never exposes human-only account/PAT/OAuth/invite/admin tools.
   - `/gpt-openapi.json` delegates to `fastapi_core.openapi.build_pruned_openapi_schema` to strip `/api/v1/{admin,invites,me,oauth,tokens,public,shares,members,settlements,checklist*}` paths and prune unreferenced component schemas so excluded models never appear in the public schema.
   - OAuth 2.1 enforces SHA-256 secret/code/token hashing, PKCE `S256` (+ RFC 9700 §2.1.1 downgrade rejection), RFC 8707 `resource` binding, RFC 9207 `iss`, single-use code replay revocation, atomic refresh rotation with cross-client isolation + reuse revocation, and client-scoped RFC 7009 revocation.
6. **Clean DB Rollback & Probe Release**:
   - Failed MCP tool calls roll back `ctx.db` before returning `ToolError` so partial mutations do not persist.
   - Cancelled or aborted half-open circuit probes release the single-probe lock in `finally`, preventing permanent circuit lockup.

---

## 6. Known Limitations & Follow-Up Bugs

### Known Limitations (Deferred)
1. **Single-process limiters/breakers, shared `"public"` bucket, & non-OAuth origin fallback (`R-18`, `R-32`, `R-34`)**: `SlidingWindowRateLimiter` and circuit breakers are in-memory per process; `limit_public_endpoint("public")` parses `X-Forwarded-For` via `extract_client_ip(..., TRUSTED_PROXY_HOPS)` (default `1`) but still shares one `"public"` bucket across public endpoints; when `PUBLIC_BASE_URL` is unset, non-OAuth discovery routes (`/llms.txt`, `/gpt-openapi.json`) fall back to `request.base_url` + `X-Forwarded-Proto` while ignoring `X-Forwarded-Host` (origin-resolving OAuth endpoints `/.well-known/oauth-*`, `GET /oauth/authorize`, and `POST /oauth/token` fail closed with `503` in `PROD` until `PUBLIC_BASE_URL` is set).
2. **DNS-rebinding TOCTOU, unclosed loop-switch client, & manual redirect streams (`R-28`, `R-30`, `R-31`)**: `ensure_public_url_target` resolves DNS prior to `httpx` socket connection; `get_shared_http_client()` replaces old-loop clients (test-only) without closing them; `fetch_cloud_link_title` and `resolve_google_maps_url` bypass `request_with_resilience`.
3. **Clearing nullable columns via general MCP update tools (`R-11`)**: `update_trip`, `update_day_title`, `update_itinerary_item`, and scalar `update_expense` treat `None` as omitted and cannot clear nullable fields (unlike `update_checklist_item`'s `clear_*` flags and `update_expense`'s `""` FK clear).
4. **Expired OAuth row garbage collection (`R-37`, `R-38`, `R-39`)**: Expired `oauth_auth_requests`, `oauth_authorization_codes`, `oauth_tokens`, and unused dynamic `oauth_clients` are rejected at verification time but not yet purged by a background task.

### Follow-Up Bugs
None — `MO-BUG-01`..`MO-BUG-04` resolved in `v0.13.9-beta`.
