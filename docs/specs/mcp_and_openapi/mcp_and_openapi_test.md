# MCP, AI Discovery, OpenAPI & Ops Edge Test Specification

- **Domain**: `mcp_and_openapi`
- **Primary Spec**: [mcp_and_openapi_spec.md](./mcp_and_openapi_spec.md)
- **Status**: `Approved`
- **Test Suites Inspected**:
  - `apps/api/tests/test_mcp_and_llms.py`
  - `apps/api/tests/test_oauth.py`
  - `apps/api/tests/test_ops_security.py`
  - `apps/api/tests/test_http_resilience.py`
  - `apps/api/tests/test_healthz.py`
  - `apps/api/tests/test_links.py`
  - `apps/api/tests/test_places_and_choices.py`
  - `apps/api/tests/test_admin_and_invites.py` (uninvited member check on `POST /mcp`)

---

## Coverage Summary

- **Total Scenarios**: `45` (`T-01`..`T-45`)
- **`[COVERED]`**: `39`
- **`[MISSING TEST]`**: `6` (`T-15`..`T-17`, `T-19`, `T-20`, `T-22`)
- **`[DEFERRED — Follow-Up Bug]`**: `0`

---

## Happy Path

### T-01: MCP Initialize, Tool Discovery (48 Tools), and Private Cache Header `[COVERED]`
- **Linked Rules**: `R-01`, `R-02`, `R-09`, `R-25`
- **Given**: An authenticated member (`DEV` token or valid `tp_pat_*` PAT).
- **When**: The client sends `POST /mcp` with `initialize`, then `tools/list`.
- **Then**: Both return HTTP `200` with `Cache-Control: no-store`, `serverInfo.name == "tripilot"`, and all 48 registered tools with flattened schemas (e.g., `add_itinerary_item.type`, `update_day_title.notes`, optional `add_expense.exchange_rate`).
- **Covered By**:
  - `apps/api/tests/test_mcp_and_llms.py::test_remote_mcp_lifecycle_and_tool_calls`
  - `apps/api/tests/test_mcp_and_llms.py::test_mcp_auto_fx_expense_flat_patches_and_schema_parity`

### T-02: End-to-End MCP Trip, Day, Item, Airport, FX & Stats Lifecycle `[COVERED]`
- **Linked Rules**: `R-03`, `R-08`, `R-09`, `R-12`
- **Given**: A `DEV` (all-scopes) caller on `POST /mcp`.
- **When**: The caller invokes `get_fx_rate` (same-currency identity `TWD->TWD`), `create_trip`, `get_trip`, `update_day_title`, `add_itinerary_item`, `add_item_by_date`, `search_airports`, `list_trips(status="PLANNING")`, `get_travel_stats(year=2026)`, and `delete_trip_day`.
- **Then**: All calls return HTTP `200` with `result.isError == False`, serialized JSON text matching the Pydantic/dataclass contracts, computed flight distance in `get_travel_stats`, and `{"deleted": True, "day_id": ...}` on day deletion.
- **Covered By**:
  - `apps/api/tests/test_mcp_and_llms.py::test_remote_mcp_lifecycle_and_tool_calls`

### T-03: MCP Places Search & Google Maps URL Resolution Serialize Dataclasses `[COVERED]`
- **Linked Rules**: `R-08`, `R-09`, `R-31`
- **Given**: An authorized caller with `trips:read` scope and a place search provider returning `PlaceCandidate` dataclasses.
- **When**: The caller invokes `search_places` and `resolve_google_maps_url` via `POST /mcp`.
- **Then**: Both succeed with `result.isError == False` and valid JSON containing `name`, `latitude`, `longitude`, `google_maps_url`, and `provider`.
- **Covered By**:
  - `apps/api/tests/test_mcp_and_llms.py::test_mcp_places_tools_serialize_dataclasses_and_enforce_pat_scopes`

### T-04: MCP Auto-FX Expenses, Flat Patches, Shares, Cloud Links & Checklist Lifecycle `[COVERED]`
- **Linked Rules**: `R-08`, `R-09`, `R-10`, `R-11`
- **Given**: An authorized member on `POST /mcp` with mocked FX and cloud-link title providers.
- **When**: The caller executes `update_trip` (`start_date` shift), `reorder_itinerary_items`, `move_itinerary_item(target_date=...)`, `recalculate_option_route`, `create_trip_share` / `list_trip_shares` / `revoke_trip_share`, `resolve_link_title`, `add_expense` / `update_expense` (omitting `exchange_rate` for live FX) / `delete_expense`, and the full saved/trip checklist lifecycle (`create_saved_checklist`, `list_saved_checklists` with/without `include_items`, `update_saved_checklist`, `import_checklist_into_trip`, `add_checklist_items`, `update_checklist_item` with `clear_due_date`, `list_trip_checklist`, `delete_checklist_item`, `delete_saved_checklist`, `delete_trip`).
- **Then**: Each tool persists and returns JSON matching REST schemas (`08:30` time normalization, auto-resolved FX rate, `paid_at` date parsing, checklist counts).
- **Covered By**:
  - `apps/api/tests/test_mcp_and_llms.py::test_mcp_auto_fx_expense_flat_patches_and_schema_parity`
  - `apps/api/tests/test_mcp_and_llms.py::test_remote_mcp_full_parity_tools`

### T-05: MCP Companion Split/Settlement & DayOption Variant Tools `[COVERED]`
- **Linked Rules**: `R-09`, `R-10`
- **Given**: An authorized member with `trips:write` and `expenses:write` scopes and an existing trip.
- **When**: The caller invokes `append_day`, `create_day_option`, `clone_day_option`, `rename_day_option`, `set_active_option`, `delete_day_option`, `select_choice_item`, `delete_itinerary_item`, `add_trip_member`, `update_trip_member`, `delete_trip_member`, `add_trip_settlement`, and `delete_trip_settlement` via `POST /mcp`.
- **Then**: Each tool mutates the database via `TripService` / `ExpenseService` and returns serialized response JSON.
- **Covered By**:
  - `apps/api/tests/test_mcp_and_llms.py::test_mcp_day_options_choice_items_and_companion_settlement_tools`

### T-06: Public `/llms.txt` Integration Guide `[COVERED]`
- **Linked Rules**: `R-14`, `R-19`
- **Given**: An unauthenticated HTTP client.
- **When**: It requests `GET /llms.txt`.
- **Then**: It receives HTTP `200` `text/plain` documenting `/mcp`, `/gpt-openapi.json`, attachment conventions, checklist/day tools, and key `/api/v1` REST routes.
- **Covered By**:
  - `apps/api/tests/test_mcp_and_llms.py::test_llms_txt_is_public_and_documents_mcp`

### T-07: Curated `/gpt-openapi.json` Discovery in `DEV` and `PROD` `[COVERED]`
- **Linked Rules**: `R-15`, `R-16`, `R-17`, `R-18`, `R-22`
- **Given**: An unauthenticated client requesting `GET /gpt-openapi.json` with `X-Forwarded-Proto: https` (in `DEV` and `PROD`).
- **When**: The OpenAPI schema is generated.
- **Then**: It returns HTTP `200` with `https://` `servers[0].url`, `HTTPBearer` security scheme and per-operation `security`, excluded `/admin`, `/invites`, `/me`, `/tokens`, `/public`, and `/shares` paths, unique `operationId` (`<= 64` chars), and `1 <= len(operations) <= 30`, remaining available in `PROD` while `/api/v1/openapi.json` returns `404`.
- **Covered By**:
  - `apps/api/tests/test_mcp_and_llms.py::test_gpt_openapi_schema_is_public_curated_and_within_chatgpt_limits`

### T-08: Liveness (`/healthz`) and Database Readiness (`/readyz`) Probes `[COVERED]`
- **Linked Rules**: `R-20`, `R-21`
- **Given**: A running API instance with a reachable database.
- **When**: An unauthenticated client requests `GET /healthz` and `GET /readyz`.
- **Then**: `/healthz` returns `200 {"status": "ok", "service": "tripilot-api"}` (`+"env"` only when `is_dev`), and `/readyz` returns `200 {"status": "ok", "service": "tripilot-api", "database": "ok"}`.
- **Covered By**:
  - `apps/api/tests/test_healthz.py::test_healthz_returns_ok`
  - `apps/api/tests/test_healthz.py::test_readyz_returns_ok_when_db_is_reachable`
  - `apps/api/tests/test_ops_security.py::test_request_id_and_prod_exception_masking`

### T-09: Request-ID Propagation, Baseline Security Headers & Allowed CORS Preflight `[COVERED]`
- **Linked Rules**: `R-23`, `R-25`, `R-26`
- **Given**: A `PROD` app with `cors_origins="http://localhost:4200"`.
- **When**: Clients send requests with valid `X-Request-ID: req-abc_123`, read `/healthz` / `/readyz` / `/api/v1/airports/search`, and send allowed `OPTIONS` preflights (`Origin: http://localhost:4200`, `Access-Control-Request-Headers: Authorization, Content-Type, X-Request-ID`).
- **Then**: Valid `X-Request-ID` is echoed; responses carry `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: geolocation=(), microphone=(), camera=()`, and `Content-Security-Policy` with `frame-ancestors 'none'`; `/api/v1/airports/search` omits `Cache-Control`; allowed preflight returns `200` with explicit non-wildcard methods/headers.
- **Covered By**:
  - `apps/api/tests/test_ops_security.py::test_request_id_and_prod_exception_masking`
  - `apps/api/tests/test_ops_security.py::test_api_edge_security_headers_and_cors_allowlist`

### T-10: Outbound HTTP Transient `503` Retry Succeeds `[COVERED]`
- **Linked Rules**: `R-29`
- **Given**: An upstream returning `503` on attempt 1 and `200` on attempt 2.
- **When**: `request_with_resilience(..., max_attempts=2)` executes.
- **Then**: It retries once, returns the `200` response, and leaves the circuit breaker `closed` with `failure_count == 0`.
- **Covered By**:
  - `apps/api/tests/test_http_resilience.py::test_transient_503_retries_and_succeeds_on_200`

### T-11: Application Lifespan Does Not Run Runtime DDL `[COVERED]`
- **Linked Rules**: `R-01`, `R-28`
- **Given**: A `DEV` app pointing at an empty SQLite file.
- **When**: `app.router.lifespan_context(app)` enters (`mcp_lifespan`) and exits (`close_shared_http_client`).
- **Then**: No tables are created by startup/shutdown (`sqlite_master` stays empty).
- **Covered By**:
  - `apps/api/tests/test_ops_security.py::test_dev_lifespan_does_not_run_create_all_or_alter_table`

---

## Edge Cases

### T-12: MCP JSON-RPC Notifications Return HTTP `202` `[COVERED]`
- **Linked Rules**: `R-07`
- **Given**: An authorized caller on `POST /mcp`.
- **When**: It sends `{"jsonrpc": "2.0", "method": "notifications/initialized"}` (no `id`).
- **Then**: The server returns HTTP `202`.
- **Covered By**:
  - `apps/api/tests/test_mcp_and_llms.py::test_mcp_protocol_validation_and_notifications`

### T-13: Malformed `X-Request-ID` Replacement & Blank Env Defaults `[COVERED]`
- **Linked Rules**: `R-22`, `R-23`, `R-33`
- **Given**: Requests carrying invalid `X-Request-ID: bad id!@#` and environments with blank `APP_ENV=""` or `RATE_LIMIT_ENABLED=""`.
- **When**: Settings load and requests traverse pure ASGI `EdgeSecurityMiddleware`.
- **Then**: Unsafe `X-Request-ID` is replaced with a generated hex ID; `Settings().app_env` defaults to `"PROD"`; `Settings().rate_limit_enabled` defaults to `None` (`True` in `PROD`, `False` in `DEV`).
- **Covered By**:
  - `apps/api/tests/test_ops_security.py::test_request_id_and_prod_exception_masking`
  - `apps/api/tests/test_ops_security.py::test_blank_rate_limit_enabled_env_defaults_cleanly`
  - `apps/api/tests/test_ops_security.py::test_settings_fail_closed_cors_app_env_and_secret_masking`

### T-14: Circuit Breaker Cooldown Transition & Single Half-Open Probe `[COVERED]`
- **Linked Rules**: `R-29`
- **Given**: An open circuit breaker after `DEFAULT_CIRCUIT_BREAKER_FAILURE_THRESHOLD` (`4`) failures and monotonic clock advanced past `DEFAULT_CIRCUIT_BREAKER_RECOVERY_SEC` (`30.0s`).
- **When**: Two concurrent callers invoke `request_with_resilience` while the first probe is in flight.
- **Then**: The breaker enters `half_open`, permits the first probe, immediately raises `UpstreamUnavailableError` for the concurrent second call, and transitions to `closed` (`failure_count == 0`) once the probe returns `200`.
- **Covered By**:
  - `apps/api/tests/test_http_resilience.py::test_circuit_breaker_opens_and_recovers_after_cooldown`
  - `apps/api/tests/test_http_resilience.py::test_half_open_circuit_allows_single_probe_only`

### T-15: `get_trip(day_index=...)` Filtering & Date/Option-Label Lookup Edge Cases `[MISSING TEST]`
- **Linked Rules**: `R-05`, `R-10`
- **Given**: A multi-day trip with Plan A/B options on `POST /mcp`.
- **When**: `get_trip` filters by valid/missing `day_index`, or `add_item_by_date` / `move_itinerary_item` specifies a case-mismatched `option_label`, an unknown `target_date`, or omits both `target_option_id` and `target_date`.
- **Then**: Valid `day_index` returns only that day and case-insensitive `option_label` matches; invalid `day_index`, missing date/option, or missing target raises `ValueError` mapped to `ToolError`.
- **Status**: `[MISSING TEST]`

### T-16: `parse_iso_datetime` Date-Only, Naive Datetime & Blank String Normalization `[MISSING TEST]`
- **Linked Rules**: `R-08`
- **Given**: `parse_iso_datetime` inputs `None`, `"   "`, `"2026-10-03"`, `"2026-10-03T14:30:00"`, and `"2026-10-03T14:30:00+09:00"`.
- **When**: Parsed by `runtime.parse_iso_datetime`.
- **Then**: `None`/whitespace yield `None`; date-only yields `2026-10-03T00:00:00+00:00`; naive datetime gets `tzinfo=UTC`; aware datetime preserves offset.
- **Status**: `[MISSING TEST]`

### T-17: `/gpt-openapi.json` Recursive Schema Pruning & `operationId` Collision Deduplication `[MISSING TEST]`
- **Linked Rules**: `R-17`
- **Given**: Full app routes passed through `gpt_openapi_schema`.
- **When**: Excluded prefixes (`/api/v1/admin`, `/api/v1/checklist-*`, `/api/v1/members`, `/api/v1/settlements`, etc.) are filtered out and `operationId`s collide after `_api_v1_` stripping/truncation.
- **Then**: Unreferenced schemas (e.g., `AdminUserItem`, `ChecklistListResponse`) are absent from `components.schemas`, and colliding `operationId`s receive `_2`, `_3` suffixes within 64 chars.
- **Status**: `[MISSING TEST]`

### T-18: `DEV` Docs CSP Relaxation vs. Public Discovery `Cache-Control` `[COVERED]`
- **Linked Rules**: `R-22`, `R-25`
- **Given**: An app instantiated with `Settings(app_env="DEV")`.
- **When**: Clients request `GET /api/v1/docs`, `GET /api/v1/redoc`, `GET /llms.txt`, and `GET /gpt-openapi.json`.
- **Then**: `/api/v1/docs` and `/api/v1/redoc` return `200` with `Content-Security-Policy: frame-ancestors 'none'` and `Cache-Control: no-store`, while `/llms.txt` and `/gpt-openapi.json` return `"default-src 'none'; frame-ancestors 'none'"` and omit `Cache-Control: no-store`.
- **Covered By**:
  - `apps/api/tests/test_ops_security.py::test_dev_docs_csp_relaxation_vs_public_discovery_headers`

### T-19: Structured Cloud JSON Logging & Handler Idempotency `[MISSING TEST]`
- **Linked Rules**: `R-27`
- **Given**: Repeated `create_app(Settings(app_env="PROD"))` / `configure_logging(is_dev=False)` invocations.
- **When**: Records are logged inside and outside an HTTP request context.
- **Then**: Only one stream handler exists on root, and emitted lines parse as valid JSON with `timestamp`, `severity`, `logger`, `message`, `request_id` (`"-"` outside request, active ID inside), and optional `exception`.
- **Status**: `[MISSING TEST]`

### T-20: Rate Limiter Eviction (`4096` Cap) / `limit <= 0` & Half-Open Probe Cancellation `[MISSING TEST]`
- **Linked Rules**: `R-29`, `R-32`
- **Given**: `SlidingWindowRateLimiter(max_keys=...)` filled to capacity and a `half_open` probe task cancelled mid-flight (`asyncio.CancelledError`).
- **When**: New keys arrive at capacity, `check(..., limit=0)` runs, or the probe task is cancelled.
- **Then**: Stale/oldest keys evict cleanly without unbounded growth; `limit <= 0` never throttles; `abort_probe()` clears the in-flight half-open probe flag so the next probe is not permanently locked out.
- **Status**: `[MISSING TEST]`

### T-21: MCP `get_fx_rate` Home-Currency Fallback, Scope-First Checklist Validation, `create_day_option` / `rename_day_option` Parity & AI Discovery/Skill Parity `[COVERED]`
- **Linked Rules**: `R-04`, `R-05`, `R-10`, `R-12`, `R-14`
- **Given**: MCP wrappers, `/llms.txt`, and `.agents/skills/tripilot/SKILL.md`.
- **When**: A non-TWD user calls `get_fx_rate("JPY")` without `to_currency`; an under-scoped PAT calls `update_saved_checklist` or `import_checklist_into_trip` with missing arguments; `create_day_option` clones with `summary_notes` or a cross-day `clone_from_option_id`; `rename_day_option` updates `summary_notes`; invalid split/Decimal arguments trigger `KeyError` / `InvalidOperation` / `ValidationError`; and `tools/list` is compared against `/llms.txt` and `SKILL.md`.
- **Then**: `get_fx_rate` defaults `to_currency=None` to `user.home_currency` and enforces `rate_limit_bucket="places"`; under-scoped PAT calls return JSON-RPC `-32003` before argument `ToolError`s; `create_day_option` rejects cross-day clone IDs and persists `summary_notes`; `rename_day_option` updates `summary_notes`; `KeyError`, `InvalidOperation`, and `ValidationError` roll back `ctx.db` and return descriptive validation `ToolError`s; and all 48 MCP tools plus all 5 whitelisted cloud link providers (`Google Drive`, `Dropbox`, `OneDrive`, `iCloud`, `Notion`) stay in full parity across `/llms.txt` and `SKILL.md`.
- **Covered By**:
  - `apps/api/tests/test_mcp_and_llms.py::test_mcp_tools_llms_txt_and_skill_md_stay_in_full_parity`
  - `apps/api/tests/test_mcp_and_llms.py::test_mcp_bug_regressions_fx_home_currency_scope_order_and_option_validation`

### T-22: CORS Preflight (`OPTIONS`) Bypass of Request-ID & Security Headers `[MISSING TEST]`
- **Linked Rules**: `R-26`
- **Given**: `CORSMiddleware` and `PublicOAuthCorsMiddleware` registered outside `EdgeSecurityMiddleware` in `main.py`.
- **When**: A browser sends an `OPTIONS` preflight request to `/api/v1/trips` or `/mcp`.
- **Then**: `CORSMiddleware` / `PublicOAuthCorsMiddleware` handles the response directly without invoking `EdgeSecurityMiddleware`, omitting `X-Request-ID` and edge security headers (Intentional As-Is).
- **Status**: `[MISSING TEST]`

---

## Failure & Security

### T-23: Unauthenticated & Uninvited `USER` Access Rejected on `POST /mcp` `[COVERED]`
- **Linked Rules**: `R-02`
- **Given**: A missing bearer token or an uninvited Firebase user (`role == "USER"`).
- **When**: Either calls `POST /mcp` (`initialize` or `tools/list`).
- **Then**: Unauthenticated callers receive HTTP `401`; uninvited `USER` callers receive HTTP `403`.
- **Covered By**:
  - `apps/api/tests/test_mcp_and_llms.py::test_remote_mcp_lifecycle_and_tool_calls`
  - `apps/api/tests/test_admin_and_invites.py::test_invite_only_gate_redemption_and_reuse_protection`

### T-24: PAT Scope Enforcement Returns JSON-RPC `-32003` on Under-Scoped MCP Tool Calls `[COVERED]`
- **Linked Rules**: `R-03`
- **Given**: A Personal API Token minted with only `["trips:read"]`.
- **When**: The caller executes `list_trips` (`trips:read`), then attempts `create_trip` (`trips:write`), `add_expense` (`expenses:write`), and `get_travel_stats` (`stats:read`).
- **Then**: `list_trips` succeeds; the three under-scoped calls return HTTP `200` with JSON-RPC `error.code == -32003` (`Missing required scope: ...`).
- **Covered By**:
  - `apps/api/tests/test_mcp_and_llms.py::test_mcp_places_tools_serialize_dataclasses_and_enforce_pat_scopes`

### T-25: Malformed JSON (`-32700`) and JSON-RPC Batch Requests (`-32602`) Rejected with HTTP `400` `[COVERED]`
- **Linked Rules**: `R-07`
- **Given**: An authorized caller on `POST /mcp`.
- **When**: It sends invalid JSON bytes (`b"{not-valid-json"`) or a JSON array batch (`[{"jsonrpc": "2.0", ...}]`).
- **Then**: Both return HTTP `400` with JSON-RPC error codes `-32700` and `-32602` respectively.
- **Covered By**:
  - `apps/api/tests/test_mcp_and_llms.py::test_mcp_protocol_validation_and_notifications`

### T-26: MCP `ToolError` Mapping on Validation & Upstream FX Failures `[COVERED]`
- **Linked Rules**: `R-05`
- **Given**: An authorized caller on `POST /mcp`.
- **When**: `import_checklist_into_trip` is invoked with no sources, or `get_fx_rate` hits an offline upstream (`httpx.ConnectError` -> `FxRateUnavailableError`).
- **Then**: Both return HTTP `200` with `Cache-Control: no-store`, `result.isError == True`, and descriptive error text (without crashing the MCP transport).
- **Covered By**:
  - `apps/api/tests/test_mcp_and_llms.py::test_remote_mcp_full_parity_tools`

### T-27: `PROD` Exception Masking & Swagger/OpenAPI Lockdown `[COVERED]`
- **Linked Rules**: `R-22`, `R-24`
- **Given**: A `PROD` app where an internal route raises an unhandled `RuntimeError("sensitive internal database detail")`.
- **When**: Clients request `GET /api/v1/docs`, `GET /api/v1/openapi.json`, and the failing route with `X-Request-ID: trace-500`.
- **Then**: `/api/v1/docs` and `/api/v1/openapi.json` return `404`; the failing route returns `500 {"detail": "Internal server error", "request_id": "trace-500"}` with no internal exception message leaked.
- **Covered By**:
  - `apps/api/tests/test_ops_security.py::test_request_id_and_prod_exception_masking`

### T-28: `/readyz` Database Failure & Timeout Masking `[COVERED]`
- **Linked Rules**: `R-21`
- **Given**: A DB session raising an exception containing connection credentials (`postgresql://secret_user:secret_pw@db.internal/prod`) or exceeding `asyncio.wait_for(..., timeout=2.0)`.
- **When**: A client calls `GET /readyz`.
- **Then**: `/readyz` returns HTTP `503 {"status": "unavailable", "service": "tripilot-api", "database": "unavailable"}` with zero credential or stack-trace leakage.
- **Covered By**:
  - `apps/api/tests/test_healthz.py::test_readyz_returns_503_without_leaking_internals_when_db_fails`
  - `apps/api/tests/test_healthz.py::test_readyz_returns_503_when_db_probe_times_out`

### T-29: Sliding-Window Rate Limiting & Admin Exemptions Across Firebase and PAT `[COVERED]`
- **Linked Rules**: `R-32`, `R-33`, `R-34`
- **Given**: A `PROD` app with `rate_limit_enabled=True`, `rate_limit_places_per_min=2`, `rate_limit_public_per_min=2`, and configured `admin_emails` / `allowed_emails`.
- **When**: A non-admin friend makes 3 `/api/v1/places/search` requests, an unauthenticated IP makes 3 `/api/v1/airports/search` requests, and an admin makes 5 calls each via Firebase and PAT.
- **Then**: The 3rd friend and public requests return `429` (friend response verified with `Retry-After >= 1`), while all admin calls succeed (`200`).
- **Covered By**:
  - `apps/api/tests/test_ops_security.py::test_rate_limit_and_admin_exemption_across_firebase_and_pat`

### T-30: Wildcard CORS Rejection & Unlisted Preflight Header Denial `[COVERED]`
- **Linked Rules**: `R-26`
- **Given**: `Settings(cors_origins="*")` or `"https://a.test, *"`, and a `PROD` app with explicit CORS allowlists.
- **When**: Settings are instantiated, or an `OPTIONS` preflight sends `Access-Control-Request-Headers: X-Arbitrary-Evil`.
- **Then**: Wildcard `CORS_ORIGINS` raises Pydantic `ValidationError`; the unlisted header preflight returns `400`.
- **Covered By**:
  - `apps/api/tests/test_ops_security.py::test_settings_fail_closed_cors_app_env_and_secret_masking`
  - `apps/api/tests/test_ops_security.py::test_api_edge_security_headers_and_cors_allowlist`

### T-31: SSRF Guard Rejects Private Literal IPs & Private DNS Resolutions `[COVERED]`
- **Linked Rules**: `R-30`
- **Given**: Public IP `8.8.8.8`, private/loopback/link-local IPs (`127.0.0.1`, `169.254.169.254`, `10.0.0.1`, `::1`), and a hostname resolving via `getaddrinfo` to `192.168.1.10`.
- **When**: `ensure_public_url_target` evaluates each target.
- **Then**: `8.8.8.8` passes; all private IPs and private DNS resolutions raise `ValueError`.
- **Covered By**:
  - `apps/api/tests/test_ops_security.py::test_ensure_public_url_target_blocks_private_addresses`

### T-32: Open Circuit Breaker Fast-Fail & `503` Endpoint Mapping `[COVERED]`
- **Linked Rules**: `R-29`
- **Given**: `4` consecutive `503` failures tripping the breaker to `open`, or `get_place_search_provider` raising `UpstreamUnavailableError`.
- **When**: `request_with_resilience` or `GET /api/v1/places/search` is called before cooldown elapses.
- **Then**: `request_with_resilience` raises `UpstreamUnavailableError` without invoking HTTP transport; `/api/v1/places/search` returns HTTP `503`.
- **Covered By**:
  - `apps/api/tests/test_http_resilience.py::test_circuit_breaker_opens_and_recovers_after_cooldown`
  - `apps/api/tests/test_http_resilience.py::test_places_search_maps_circuit_open_to_503`

### T-33: Public Discovery Rate Limit (`429`) & Shared `"public"` Bucket `[COVERED]`
- **Linked Rules**: `R-15`, `R-19`, `R-34`
- **Given**: A `PROD` app with `rate_limit_enabled=True` and `rate_limit_public_per_min=2`.
- **When**: One client IP makes consecutive requests across `/gpt-openapi.json`, `/llms.txt`, and `/api/v1/airports/search`.
- **Then**: The 3rd request within 60 seconds receives HTTP `429` with `Retry-After` header because all public routes share `ip:{host}:public` (including direct `429` + `Retry-After` responses on `/gpt-openapi.json` and `/llms.txt`).
- **Covered By**:
  - `apps/api/tests/test_ops_security.py::test_public_discovery_endpoints_share_ip_rate_limit_bucket`

### T-34: Redirect-Hop SSRF & Content Guard in `fetch_cloud_link_title` & `resolve_google_maps_url` `[COVERED]`
- **Linked Rules**: `R-30`, `R-31`
- **Given**: A whitelisted cloud URL (`drive.google.com`) or short Maps URL (`maps.app.goo.gl`) returning `302` to `http://127.0.0.1/admin`, `http://169.254.169.254/...`, a private DNS-resolved host (`10.0.0.8`), or a non-whitelisted host, or returning `200` `application/pdf` or oversized (`> 32 KiB`) HTML.
- **When**: `fetch_cloud_link_title` or `resolve_google_maps_url` processes the stream/redirects.
- **Then**: Disallowed/private redirects abort immediately without requesting the blocked hop and return `None` (`200 {"title": null}` on `/links/resolve-title`; `422` on `/places/resolve-url`); non-HTML skips body extraction and returns `None`; HTML reads stop at `32,768` bytes.
- **Covered By**:
  - `apps/api/tests/test_links.py::test_resolve_link_title_blocks_unsafe_redirect_hops`
  - `apps/api/tests/test_links.py::test_resolve_link_title_skips_non_html_and_caps_oversized_streams`
  - `apps/api/tests/test_places_and_choices.py::test_resolve_google_maps_url_blocks_unsafe_redirect_hops`

### T-35: MCP Rate-Limit `ToolError` Masking & DB Rollback on Unhandled Exception `[COVERED]`
- **Linked Rules**: `R-05`, `R-06`
- **Given**: A `PROD` app with `rate_limit_enabled=True`, `rate_limit_places_per_min=1`, or an MCP tool raising an unexpected `RuntimeError` after flushing a DB row.
- **When**: A non-admin caller invokes `search_places` twice, or triggers the unexpected `RuntimeError`.
- **Then**: The 2nd `search_places` call returns HTTP `200` with `result.isError == True` (`"Rate limit exceeded..."`) rather than HTTP `429` + `Retry-After` (Intentional As-Is); the unexpected `RuntimeError` rolls back `ctx.db` and returns `"Unexpected server error while executing tool."`.
- **Covered By**:
  - `apps/api/tests/test_mcp_and_llms.py::test_mcp_rate_limit_tool_error_mapping_and_unhandled_error_db_rollback`

### T-36: Extracted `fastapi_core.oauth` Boundary & Neutral Defaults `[COVERED]`
- **Linked Rules**: `R-35`
- **Given**: Removed `apps/api/app/oauth/` and imported `fastapi_core.oauth` (`v0.3.0` GitHub Release wheel).
- **When**: Checking `(Path("apps/api/app/oauth")).exists()`, `OAuthSettings(supported_scopes=("read",))`, isolated `create_oauth_models()`, and `build_public_oauth_cors_paths()`.
- **Then**: Local `apps/api/app/oauth/` does not exist; `OAuthSettings` defaults to `frontend_base_url=None` and neutral `oauth_*` prefixes; `create_oauth_models` and `build_public_oauth_cors_paths` bind to arbitrary host bases/paths. (Cross-package AST boundary test lives in `LilG-Cheng-Ju/fastapi-core`.)
- **Covered By**:
  - `apps/api/tests/test_oauth.py::test_oauth_package_is_decoupled_from_tripilot_domains`

### T-37: RFC 9728 / RFC 8414 Discovery Metadata, `POST /mcp` `WWW-Authenticate` & `PUBLIC_BASE_URL` `[COVERED]`
- **Linked Rules**: `R-02`, `R-16`, `R-18`, `R-19`, `R-36`
- **Given**: A `PROD` app configured with `PUBLIC_BASE_URL="https://api.tripilot.example"`.
- **When**: Clients request `GET /.well-known/oauth-protected-resource`, `GET /.well-known/oauth-protected-resource/mcp`, `GET /.well-known/oauth-authorization-server`, `POST /mcp` (unauthenticated and invalid token), `GET /llms.txt`, and `GET /gpt-openapi.json`.
- **Then**: Discovery endpoints advertise canonical `PUBLIC_BASE_URL` metadata; `POST /mcp` returns `401` with `WWW-Authenticate: Bearer [error="invalid_token", ]resource_metadata="https://api.tripilot.example/.well-known/oauth-protected-resource/mcp"`; `/llms.txt` documents OAuth 2.1; `/gpt-openapi.json` excludes `/api/v1/oauth` and stays `<= 30` ops.
- **Covered By**:
  - `apps/api/tests/test_oauth.py::test_discovery_metadata_www_authenticate_and_public_base_url`

### T-38: Scoped `PublicOAuthCorsMiddleware` & `/oauth/*` `Cache-Control: no-store` / `Pragma: no-cache` `[COVERED]`
- **Linked Rules**: `R-25`, `R-26`
- **Given**: Cross-origin requests from an external MCP Inspector origin vs allowed `CORS_ORIGINS`.
- **When**: Sending `OPTIONS` preflights and requests to `/.well-known/oauth-*`, `/oauth/{register,token,revoke}`, `/mcp`, `/oauth/authorize`, and `/api/v1/trips`.
- **Then**: Public OAuth/MCP paths return `204` / `Access-Control-Allow-Origin: *` without `Access-Control-Allow-Credentials` and expose `WWW-Authenticate` (rejecting unlisted preflight headers with `400`); `/oauth/authorize` emits no CORS; `/api/v1/*` rejects evil origins (`400`); `/oauth/*` responses always include `Cache-Control: no-store` and `Pragma: no-cache`.
- **Covered By**:
  - `apps/api/tests/test_oauth.py::test_public_oauth_cors_and_no_store_headers`

### T-39: RFC 7591 Dynamic Client Registration Validation, Unknown-Scope Dropping & Rate Limiting `[COVERED]`
- **Linked Rules**: `R-34`, `R-37`
- **Given**: `POST /oauth/register` with valid/invalid `redirect_uris`, unknown/OIDC scopes (`openid profile trips:read`), and `rate_limit_enabled=True`.
- **When**: Clients register public or confidential clients, submit wildcard/fragment/non-loopback-HTTP/userinfo URIs, or exceed the DCR rate limit.
- **Then**: Invalid redirect URIs/metadata return `400`; unknown scopes are silently dropped (defaulting to `ALL_SCOPES` when none remain); exceeding `oauth_register` limit returns `429` with `Retry-After`.
- **Covered By**:
  - `apps/api/tests/test_oauth.py::test_dcr_validation_and_rate_limiting`

### T-40: Full PKCE `S256` OAuth 2.1 -> `POST /mcp` Handshake, Scope Enforcement & Human-Route Isolation `[COVERED]`
- **Linked Rules**: `R-02`, `R-03`, `R-38`, `R-39`
- **Given**: A DCR public client completing `GET /oauth/authorize` -> preview -> approve (trimmed scopes) -> `POST /oauth/token` with PKCE `S256` and `resource`.
- **When**: The client calls `POST /mcp` (`initialize`, `tools/list`, allowed & disallowed tools), sends `tp_ort_*` as bearer, and calls `require_human_auth` endpoints with `tp_oat_*`.
- **Then**: Callback includes RFC 9207 `iss` + `state`; `tp_oat_*` executes allowed MCP tools, receives `-32003` on missing scopes, receives `403` on human-only endpoints, and `tp_ort_*` fails with `401`.
- **Covered By**:
  - `apps/api/tests/test_oauth.py::test_end_to_end_pkce_mcp_scopes_and_privilege_isolation`

### T-41: Authorization-Code Replay Revokes Grant & Refresh Rotation / Downscope / Reuse Detection `[COVERED]`
- **Linked Rules**: `R-39`
- **Given**: Issued authorization codes and rotating refresh tokens across two clients.
- **When**: A used authorization code is replayed; a second client presents the first client's refresh token; a refresh token narrows `scope` and later re-requests original grant scopes; or a previously rotated refresh token is reused.
- **Then**: Code replay revokes the issued grant and tokens; cross-client refresh returns `invalid_grant` without mutating the victim's grant; per-token `oauth_tokens.scopes` enforces narrowed scopes without shrinking `grant.scopes`; and refresh reuse revokes the entire grant and all active access tokens.
- **Covered By**:
  - `apps/api/tests/test_oauth.py::test_authorization_code_replay_revokes_issued_grant`
  - `apps/api/tests/test_oauth.py::test_refresh_rotation_reuse_detection_and_cross_client_isolation`

### T-42: Authorize Errors, RFC 8252 Loopback Port Matching, OIDC Scope Filtering & `PROD` Fail-Closed `503` `[COVERED]`
- **Linked Rules**: `R-36`, `R-38`
- **Given**: `GET /oauth/authorize` requests with invalid client/redirect, missing/invalid PKCE, OIDC scopes (`openid profile email offline_access`), dynamic loopback port, mismatched `resource`, or `PROD` without `FRONTEND_BASE_URL` / HTTPS `CORS_ORIGINS`.
- **When**: Calling `GET /oauth/authorize`.
- **Then**: Invalid client/redirect return `400` JSON (no open redirect); valid client errors redirect with `iss` + `state`; loopback dynamic port succeeds; OIDC scopes are silently ignored; invalid `resource` redirects with `invalid_target`; unconfigured `PROD` frontend returns `503`.
- **Covered By**:
  - `apps/api/tests/test_oauth.py::test_authorize_errors_loopback_port_and_prod_fail_closed`

### T-43: Static Confidential Client Basic Auth, Public Empty-Secret Basic, PKCE Downgrade, RFC 7009 Revoke & Expiry/Content-Type Guards `[COVERED]`
- **Linked Rules**: `R-39`, `R-40`
- **Given**: Admin-provisioned static confidential client, public `none` client, and expired tickets/codes/tokens.
- **When**: Exchanging tokens with RFC 6749 §2.3.1 Basic auth (valid, wrong secret -> `401` + `WWW-Authenticate: Basic`, empty-secret Basic on public `none` client), sending unexpected `code_verifier` on non-PKCE static code (RFC 9700 §2.1.1), sending JSON body to `/oauth/token`, calling `/oauth/revoke` (valid, unknown, cross-client), or using expired auth request/code/access token.
- **Then**: Valid Basic & empty-secret public Basic succeed; invalid Basic returns `401` + `WWW-Authenticate: Basic`; PKCE downgrade returns `invalid_grant`; JSON body returns `400 invalid_request`; `/oauth/revoke` revokes only client-owned grants and returns `200 {}` otherwise; expired artifacts fail cleanly (`410`/`invalid_grant`/`401`).
- **Covered By**:
  - `apps/api/tests/test_oauth.py::test_static_confidential_client_basic_auth_pkce_downgrade_and_revoke`
  - `apps/api/tests/test_oauth.py::test_expired_auth_request_code_access_token_and_content_type`

### T-44: `PROD` Without `PUBLIC_BASE_URL` Fails Closed (`503`) on Origin-Resolving OAuth Endpoints & Keeps `POST /mcp` `401` Without `resource_metadata` `[COVERED]`
- **Linked Rules**: `R-02`, `R-18`, `R-36`
- **Given**: A `PROD` app (`APP_ENV="PROD"`) with `PUBLIC_BASE_URL=None`.
- **When**: Clients call OAuth discovery (`/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server`), `GET /oauth/authorize`, `POST /oauth/token`, and unauthenticated / invalid-token `POST /mcp`.
- **Then**: OAuth discovery, `GET /oauth/authorize`, and `POST /oauth/token` fail closed with HTTP `503` (never trusting request `Host` headers), while `POST /mcp` still returns HTTP `401` with `WWW-Authenticate: Bearer` / `Bearer error="invalid_token"` omitting `resource_metadata` (never `503`).
- **Covered By**:
  - `apps/api/tests/test_oauth.py::test_prod_without_public_base_url_fails_closed_on_oauth_and_keeps_mcp_401`

### T-45: Log Secret Redaction for `Bearer`, `?token=`, and `tp_*` Prefixes Across Messages & Tracebacks `[COVERED]`
- **Linked Rules**: `R-27`
- **Given**: `configure_logging(is_dev, token_prefixes=("tp_pat_", "tp_oat_", "tp_ort_", "tp_ocs_", "tp_ocd_"))` in both `PROD` (`is_dev=False`) and `DEV` (`is_dev=True`).
- **When**: Log records and exception tracebacks contain `tp_pat_*`, `tp_oat_*`, `tp_ort_*`, `tp_ocs_*`, `tp_ocd_*`, `Bearer <jwt>`, and `?token=<secret>`.
- **Then**: All raw secret values are replaced with `[REDACTED]` (`tp_*[REDACTED]`, `Bearer [REDACTED]`, `?token=[REDACTED]`) in both log messages and exception tracebacks.
- **Covered By**:
  - `apps/api/tests/test_ops_security.py::test_logging_redacts_tripilot_tokens_bearer_and_query_secrets`
