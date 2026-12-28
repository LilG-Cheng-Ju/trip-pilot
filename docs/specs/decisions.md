# Tripilot Architectural Decision Log (`decisions.md`)

Concise registry of high-stakes, non-obvious architectural trade-offs verified against the current codebase. Every domain spec must conform to these decisions.

---

## ADR-01: Fail-Closed Auth Strategy Chain, Invite Gating & Human-vs-PAT Separation
- **Context**: Tripilot serves interactive browser users (Firebase Google Sign-In), automated MCP/GPT agents (`tp_pat_*` Personal API Tokens), and local developers without Firebase credentials.
- **Decision**:
  - `Settings.app_env` defaults fail-closed to `"PROD"`. The `DEV` bearer bypass in `apps/api/app/core/auth.py` is honored **only** when `APP_ENV == "DEV"` and `DEV_USER_ID` matches via `secrets.compare_digest`.
  - Bearer resolution order is `PAT (tp_pat_*) -> DEV bypass -> Firebase ID token`. PATs are stored solely as SHA-256 hashes (`ApiToken.token_hash`).
  - Access is two-tiered: RBAC role (`USER` blocked by `require_member_auth` until promoted via `InviteCode`, `ALLOWED_EMAILS`, or Admin promotion to `FRIEND | ADMIN | OWNER`) plus `AuthContext.scopes` (Firebase/DEV sessions receive `ALL_SCOPES`; PATs receive configured scopes).
  - Account settings, PAT creation/revocation, invite redemption, and `/admin/*` endpoints require `require_human_auth` (explicitly rejecting `AuthMethod.PAT`).
- **Consequences**: Automated agents cannot escalate privileges, mint new PATs, or alter admin state; production deployments cannot accidentally open dev bypasses.

## ADR-02: Fail-Closed Live FX Resolution Without Stale Fallback Guessing
- **Context**: Multi-currency travel expenses require FX rates between arbitrary currency pairs without API key costs (`open.er-api.com`).
- **Decision**: `OpenErApiProvider` (`apps/api/app/services/fx_service.py`) caches base-currency rate tables in memory with singleflight `asyncio.Lock` per base currency, `6h` TTL (`FX_CACHE_TTL_SECONDS = 21600`), and `64`-entry bounded cache. If upstream fails, returns invalid/non-positive rates, or lacks the target currency, it raises `FxRateUnavailableError` -> HTTP `503` (REST global handler in `apps/api/app/main.py`) or `ToolError` (MCP). Identity (`src == dst`) returns `1.0` without network calls.
- **Consequences**: Expenses never silently record fabricated exchange rates; callers (`ExpenseCreate` / `ExpenseUpdate` or UI modal) can supply an explicit manual `exchange_rate` when upstream FX is unavailable.

## ADR-03: Deterministic `Decimal` Ledger, Currency-Aware Split Quanta & `"Me"`-Only Travel Stats
- **Context**: Floating-point arithmetic introduces penny drift across multi-currency splits and travel totals, and companion expenses can double-count user spending on personal dashboards.
- **Decision**:
  - Monetary columns use `Numeric(12, 2)` and rates use `Numeric(12, 6)` (`Decimal` in Python).
  - `apps/api/app/services/split_math.py` rounds equal splits to `1` unit for zero-decimal currencies (`JPY`, `KRW`, `TWD`, `VND`, `IDR`, `HUF`, `CLP`, `ISK`) when the total has no fractional cents, and `0.01` otherwise; remainder units are distributed deterministically to leading participants, and `amount_home` splits use Hamilton's largest-remainder allocation so split rows always sum to `Expense.amount_home`.
  - `apps/api/app/services/stats_service.py` computes `total_spend` strictly from the user's `"Me"` (`is_default_self`) share (or personal non-companion expenses), never charging another companion's share to the user's annual/lifetime totals.
- **Consequences**: Ledger balances and expense totals reconcile to the exact cent/yen across backend, frontend, and stats aggregations.

## ADR-04: Pure Alembic Schema Evolution Across SQLite and Shared-Schema PostgreSQL
- **Context**: Local development and CI run SQLite (`aiosqlite`), whereas production targets Supabase PostgreSQL (often sharing an existing DB via `DB_SCHEMA` behind Transaction Pooler port `6543`).
- **Decision**:
  - Runtime startup (`apps/api/app/main.py`) never executes `Base.metadata.create_all`; all schema changes live exclusively in `apps/api/alembic/versions/`.
  - `apps/api/alembic/env.py` configures `render_as_batch=True` for SQLite, validates `DB_SCHEMA` with `[A-Za-z_][A-Za-z0-9_]*`, acquires PostgreSQL `pg_advisory_xact_lock(84729105)` to serialize Cloud Run startups, and sets `statement_cache_size=0` on `asyncpg` for PgBouncer compatibility.
  - `apps/api/app/core/database.py` enforces `PRAGMA foreign_keys=ON` on every SQLite connection, and multi-FK cascade tables (`RouteSegment`, `ExpenseSplit`, `TripSettlement`) set `__mapper_args__ = {"confirm_deleted_rows": False}` to tolerate cascade-order row deletion.
- **Consequences**: Local SQLite tests catch FK/cascade bugs before PostgreSQL deployment, and CI verifies `alembic upgrade head -> check -> downgrade base -> upgrade head` on every commit.

## ADR-05: Two-Layer Plan Alternatives (`DayOption` + `choice_group_id`)
- **Context**: Travelers need both whole-day contingency plans (e.g., Sunny vs. Rainy) and localized slot alternatives (e.g., 3 lunch options) without corrupting route distances or travel statistics.
- **Decision**:
  - Each `TripDay` holds `>= 1` `DayOption` (`Plan A`, `Plan B`, ...) with `TripDay.active_option_id` pointing to the active option (deleting the last remaining option is blocked).
  - Within a `DayOption`, multiple `ItineraryItem`s sharing a `choice_group_id` represent mutually exclusive candidates where exactly one carries `is_selected = True`.
  - Ground routing (`RouteSegment` / `cached_ground_distance_km`), flight route stats, and trip expense attribution evaluate only active `DayOption`s and selected (`is_selected = True`) items—except public shares when `visibility_policy.include_backup_options = True`.
- **Consequences**: Switching day plans or slot candidates updates map pins, road distances, and stats without duplicating trip records or double-counting flight distances.

## ADR-06: In-Process Stateless Streamable HTTP MCP (`/mcp`) & Schema-Pruned Custom GPT OpenAPI
- **Context**: Hosting a separate MCP sidecar increases deployment cost/drift, while ChatGPT Custom GPT Actions enforce a strict operation cap (`<= 30` operations) and reject oversized/admin schemas.
- **Decision**:
  - `POST /mcp` runs in-process inside FastAPI via `mcp.server.streamable_http_manager.StreamableHTTPSessionManager(..., json_response=True, stateless=True)` with `ContextVar`-bound `AuthContext`, `AsyncSession`, and `Settings`.
  - `GET /gpt-openapi.json` (`apps/api/app/api/v1/mcp/discovery.py`) filters `/api/v1/` routes by `_EXCLUDED_GPT_OPENAPI_PREFIXES` (omitting admin, account, public shares, members, settlements, and checklists), normalizes `operationId`s (`<= 64` chars), and recursively prunes unreferenced `#/components/schemas/*` models.
- **Consequences**: Zero-extra-container deployment on Cloud Run and direct compatibility with both MCP clients and Custom GPT Actions, at the cost of requiring manual sync between REST routes, MCP tools, `/llms.txt`, and `.agents/skills/tripilot/SKILL.md`.

## ADR-07: Zoneless Angular Signals + `@angular/cdk` Primitives with Scoped Material M3 Bridge
- **Context**: The PWA targets high-craft editorial typography, light/dark sibling themes (`DESIGN.md`), and low bundle overhead while retaining accessible date/time/select controls.
- **Decision**:
  - `apps/web` uses `provideZonelessChangeDetection()`, Signals, and `@ngrx/signals` `signalStore` slices with sequence-guarded async commits (`OfflineCacheService` SWR caching in `AuthStore` [`me`], `TripStore` [`trips`], `ItineraryStore` [`trip.<id>`], and `ExpenseStore` [`expenses.<id>`], `localStorage` pair cache in `FxRateResolverService`, and live-only state in `ChecklistStore`, `StatsStore`, and route-scoped `AdminStore`).
  - Modals, focus traps, drag-and-drop, and overlays are built directly on `@angular/cdk` (`AppModalComponent`, `LocalNameCardModalComponent`). `@angular/material` is restricted to `MatSelect`, `MatDatepicker`, and `MatTimepicker` styled via `--mat-sys-*` token bridging and official M3 mixins in `apps/web/src/styles/material-theme.scss` (zero `::ng-deep`, zero `!important`).
  - Pre-paint `public/theme-init.js` + `ThemeService` manage `light | dark | system` without FOUC, while `LocalNameCardModalComponent` intentionally locks to light `--color-showcard-*` paper tokens for outdoor legibility.
- **Consequences**: Predictable bundle size and unified visual tokens across custom editorial surfaces and Material form overlays.

## ADR-08: Local-First Optimistic Member Guard, Write-Only Wake Overlay & Tri-State Connectivity
- **Context**: Travelers frequently open Tripilot on high-latency roaming networks, subway tunnels, or captive airport Wi-Fi while Cloud Run instances may be cold-starting. Blocking `authGuard` on live `GET /api/v1/me` and covering the viewport with a full-screen wake overlay after `450ms` on every `GET` prevented instant viewing of locally cached itineraries and expenses.
- **Decision**:
  - `AuthStore` caches verified active member profiles (`is_active === true` and `role in {FRIEND, ADMIN, OWNER}`) in `OfflineCacheService` (`tripilot.swr.me`) bound to the active session identity (`sessionKey`). `authGuard` hydrates matching cached member profiles synchronously (`0ms`) and revalidates `GET /api/v1/me` in the background (revoking access on `401`, `403` suspended, or demotion to `USER`, while keeping cached views on network/timeout/`5xx` failures). `adminGuard` and `inviteGuard` still require live `/me` verification (`ensureProfileLoaded()`). `ChecklistStore` and `StatsStore` remain uncached (`skeleton` loading only).
  - HTTP interceptors run in order `authInterceptor -> 15,000ms client timeout -> backendWakeInterceptor`, excluding Firebase token refresh latency from backend timers and bounding blackhole connections at `15s`.
  - `GET`/`HEAD` requests never trigger the full-screen `AppBackendWakeOverlayComponent`; slow online reads (`>= 4,000ms`) surface only a non-blocking Zero-CLS floating `AppConnectivityPillComponent` (`slow-syncing`). Only write mutations (`POST | PUT | PATCH | DELETE`) in flight `>= 2,000ms` trigger the full-screen wake overlay (`650ms` minimum display).
  - Connectivity distinguishes `device-offline` (`!navigator.onLine`) from `server-unreachable` (`navigator.onLine` + transport error `status === 0`, `15s` `TimeoutError`, or non-application gateway `502..504`, where FastAPI application responses carrying both `X-Request-ID` and JSON `{ detail }`—such as `503 FxRateUnavailableError` or `places` `502`/`503`—do not trigger `server-unreachable` or `usingOfflineCache`). Both offline states lock workspace write controls across `Trips`, `Itinerary`, and `Expenses`, and `server-unreachable` exposes manual `[Retry]` plus automatic recovery on `document.visibilitychange === 'visible'`, `window 'online'`, and passive `true -> false` reachability recovery.
- **Consequences**: Cached trips, itineraries, and expenses render in `0ms` during cold starts or poor roaming signal without layout shifts or false full-screen overlays, while administrative routes, revoked accounts, and third-party FX manual-rate fallbacks preserve fail-closed behavior.

## ADR-09: Decoupled In-Process MCP OAuth 2.1 Authorization Server
- **Context**: Modern MCP clients (Claude, ChatGPT, Gemini Enterprise/Team, VS Code, MCP Inspector) standardize on OAuth 2.1 discovery (RFC 9728 Protected Resource Metadata, RFC 8414 Authorization Server Metadata) and Dynamic Client Registration (RFC 7591) for one-click connections. Running a separate OAuth server would add operational cost and drift, whereas Tripilot already runs a single FastAPI API (`apps/api`) behind Cloud Run and a Firebase-authenticated Angular SPA (`apps/web`) on Firebase Hosting with invite-only RBAC and strict human-vs-agent separation (`ADR-01`, `ADR-06`).
- **Decision**:
  - **Zero-Domain-Import Package Boundary**: Implement the OAuth 2.1 Authorization Server inside `apps/api/app/oauth/` (`config.py`, `models.py`, `schemas.py`, `service.py`, `router.py`, `__init__.py`) with zero imports from Tripilot business domains (`app.models`, `app.core.auth`, `app.core.config`, `app.core.rate_limit`, `app.services`, `app.repositories`, `app.api`), verified by a static test in `apps/api/tests/test_oauth.py`. Host integration lives solely in the thin adapter `apps/api/app/core/oauth_wiring.py` (`OAuthWiring` / `OAuthSettings` / `OAuthPrincipal`).
  - **Opaque Consent Ticket + Live-Verified Angular Consent UI**: `GET /oauth/authorize` validates the client, redirect URI (exact match + RFC 8252 §7.3 dynamic loopback port matching), PKCE (`S256` required for all public/DCR clients; RFC 9700 §2.1.1 downgrade rejection on static confidential clients), and RFC 8707 `resource` indicator, persists an opaque `10 min` single-use ticket (`oauth_auth_requests`), and `302`-redirects to `{FRONTEND_BASE_URL}/oauth/consent?request_id=...` (failing closed with `503` in `PROD` if no HTTPS frontend origin is configured). `/oauth/consent` is gated by `oauthConsentGuard`, which awaits live `GET /api/v1/me` (never trusting optimistic SWR cache or offline bypass), preserves `returnUrl` across `/login` and `/invite`, displays anti-phishing client metadata (`client_name`, `redirect_host`, dynamic vs pre-registered badge), lets the user trim scopes, and atomically consumes the ticket via `POST /api/v1/oauth/authorize/decision` (`UPDATE ... RETURNING id`), returning a callback URL carrying RFC 9207 `iss`.
  - **SHA-256 Token Hashing, Rotation & Replay Revocation**: Client secrets (`tp_ocs_*`), single-use `60 s` authorization codes (`tp_ocd_*`), `1 h` access tokens (`tp_oat_*`), and `30 d` refresh tokens (`tp_ort_*`) are stored solely as SHA-256 hashes. Authorization-code replay revokes the issued `OAuthGrant` and its tokens; refresh tokens rotate atomically (`UPDATE ... RETURNING id`) with cross-client verification prior to mutation, per-token downscoped `oauth_tokens.scopes` (preserving `oauth_grants.scopes` for later refreshes per RFC 6749 §6), and reuse detection that revokes the entire grant. `POST /oauth/revoke` implements client-scoped RFC 7009 revocation.
  - **Scoped Public CORS & Privilege Isolation**: `_PublicOAuthCorsMiddleware` runs outermost in `apps/api/app/main.py`, strictly scoped to `/.well-known/oauth-*`, `/oauth/{register,token,revoke}`, and `/mcp` (`Access-Control-Allow-Origin: *`, no `Access-Control-Allow-Credentials`, exposing `WWW-Authenticate`), while `/api/v1/*` retains strict `CORS_ORIGINS` + credentials and `/oauth/authorize` emits no CORS headers. `AuthMethod.OAUTH` slots into `PAT -> OAuth (tp_oat_*) -> DEV -> Firebase` (explicitly rejecting `tp_ort_*` as bearer) and is blocked from `require_human_auth` alongside `AuthMethod.PAT`, preventing AI clients from mutating account settings, PATs, OAuth grants, invites, or `/admin/*`.
- **Consequences**: Enables zero-sidecar, one-click MCP OAuth 2.1 (both DCR auto-connect and Admin static confidential clients) with a clean future extraction path for `app/oauth/`, while preserving `ADR-01` privilege isolation and requiring `PUBLIC_BASE_URL` + `FRONTEND_BASE_URL` in production for canonical `issuer`/`iss` discovery and consent redirects.

