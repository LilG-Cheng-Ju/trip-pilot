# Tripilot System Overview Spec

- **Status**: `Approved`
- **Version Baseline**: `0.14.0-beta` (`apps/api/app/core/config.py`, `apps/web/package.json`)
- **Primary Sources**: `apps/api/app/main.py`, `apps/api/app/models/`, `apps/web/src/app/app.routes.ts`, `apps/web/src/app/workspace.routes.ts`

## 1. Purpose
Tripilot is a mobile-first, agent-native travel planning and expense-tracking platform pairing an editorial Angular 22 PWA (`apps/web`) with a FastAPI + async SQLAlchemy backend (`apps/api`) and an in-process Streamable HTTP Remote MCP server (`POST /mcp`). It supports multi-day itineraries with two-layer plan alternatives (`DayOption` and `choice_group_id`), split transit & stay basecamp routing, Google Places geocoding, pre-trip TODO/packing checklists with reusable saved lists, multi-currency expense splitting with live FX conversion, annual/lifetime travel stats, and privacy-filtered read-only share links.

## 2. System Boundaries
| Boundary | Surface / Protocol | Auth & Access Model | Key Constraints |
|---|---|---|---|
| **Web Client** | `apps/web` Angular 22 SPA/PWA (`/login`, `/invite`, `/s/:shareToken`, workspace `/trips*`, `/stats`, `/profile`, `/admin`) | Firebase Google Sign-In ID token (or `DEV` token in `DEV` mode); `authGuard`, `inviteGuard`, `adminGuard` | Zoneless Signals + SignalStores; local-first SWR cache (`OfflineCacheService`) + tri-state connectivity pill & write-only wake overlay; `DESIGN.md` dual Light/Dark tokens |
| **REST API** | `apps/api` under `/api/v1/*` (`67` operations across `11` routers) | Bearer token chain (`tp_pat_*` PAT -> `DEV` bypass -> Firebase ID token); invite-gated member roles & PAT scopes | `APP_ENV=PROD` fail-closed default; `Cache-Control: no-store` on private `/api/v1/*`; strict CORS (no wildcard `*`) |
| **Public Share API** | `GET /api/v1/public/trips/{share_token}` | Unauthenticated (`TripShare` token + revocation/expiry + `ShareVisibilityPolicy` projection) | Per-IP rate-limited (`RATE_LIMIT_PUBLIC_PER_MIN`, default `60/min` in PROD) |
| **AI / Remote MCP** | `POST /mcp` (`48` tools), `GET /llms.txt`, `GET /gpt-openapi.json` (`30` ops) | `/mcp` requires `require_member_auth` + per-tool PAT scopes; `/llms.txt` & `/gpt-openapi.json` are public rate-limited | Stateless Streamable HTTP JSON-RPC (`MCPServer`); `/gpt-openapi.json` prunes admin/account/checklist/member/share endpoints |
| **Ops Probes** | `GET /healthz`, `GET /readyz`, `DEV`-only `/api/v1/openapi.json` & `/api/v1/docs` | Unauthenticated | `/readyz` runs `SELECT 1` with 2s timeout (`503` on failure); Swagger/OpenAPI disabled when `APP_ENV=PROD` |
| **Persistence** | Async SQLAlchemy 2.x (`aiosqlite` dev/test, `asyncpg` PostgreSQL/Supabase) | Pure Alembic migrations (`alembic/versions/`) | Optional `DB_SCHEMA` isolation + PgBouncer `statement_cache_size=0`; SQLite `PRAGMA foreign_keys=ON` |
| **External Upstreams** | Firebase Admin, Google Places API (New), Google Maps short-link redirects, OSRM, `open.er-api.com`, Cloud link HTML `<title>` (Drive/Dropbox/OneDrive/iCloud/Notion) | Outbound `httpx` via `request_with_resilience` (`fastapi_core.resilience.http`) + DNS/IP SSRF validation (`fastapi_core.security.ssrf`) | Bounded timeouts/retries/circuit breakers; OSRM falls back to Haversine; FX & Places fail closed on unavailable upstream |

## 3. Core Entities
| Entity | Table | Parent / Owner | Core Invariant |
|---|---|---|---|
| `User` | `users` | Root (`firebase_uid`) | Holds RBAC `role` (`USER \| FRIEND \| ADMIN \| OWNER`), `is_active`, `home_country_code`, `home_currency` |
| `ApiToken` | `api_tokens` | `User` | SHA-256 `token_hash`, `tp_pat_` prefix, `scopes` JSON list, optional `expires_at` / `revoked_at` |
| `InviteCode` | `invite_codes` | `User` (creator/redeemer) | Single-use (`is_used`), optional `expires_at` / `revoked_at`; promotes `USER` -> `FRIEND` on redeem |
| `SystemAnnouncement` | `system_announcements` | Global singleton (`id="global"`) | Admin-managed broadcast banner (`INFO \| WARNING \| ERROR`) with `revision` for dismissal tracking |
| `Trip` | `trips` | `User` | `start_date <= end_date` (`(end_date - start_date).days <= 60`, max `61` calendar days), `country_codes` JSON, `default_currency`, `status` |
| `TripDay` | `trip_days` | `Trip` | Unique `(trip_id, day_index)`; points to `active_option_id`; every day keeps `>= 1` `DayOption` |
| `DayOption` | `day_options` | `TripDay` | Whole-day variant (`Plan A`, `Plan B`); caches `cached_ground_distance_km` & `cached_distance_is_approx` |
| `ItineraryItem` | `itinerary_items` | `DayOption` | Ordered slot (`FLIGHT \| RESERVED_TRANSIT \| LOCAL_TRANSIT \| STAY \| SPOT \| FOOD`), typed `details` JSON, optional `choice_group_id` + `is_selected` |
| `RouteSegment` | `route_segments` | `DayOption` | Cached ground routing leg between consecutive geolocated/selected items (`driving \| foot \| cycling \| rail_approx`) |
| `TripShare` | `trip_shares` | `Trip` | Unique `token`, `visibility_policy` JSON (4 privacy flags), optional `expires_at` / `revoked_at` |
| `TripChecklistItem` | `trip_checklist_items` | `Trip` | `group` (`TODO \| PACKING`), optional `due_date`, max `300` items per trip |
| `ChecklistList` | `checklist_lists` | `User` | Reusable user template (`items` JSON), max `50` lists per user & `100` items per list |
| `TripMember` | `trip_members` | `Trip` | Ledger participant for splits (`is_default_self` identifies the trip owner's `"Me"` share) |
| `Expense` | `expenses` | `Trip` (opt `TripDay`, `ItineraryItem`, `TripMember`) | `Numeric(12, 2)` original/home amounts + `Numeric(12, 6)` FX rate; `split_type` (`PERSONAL \| EQUAL \| EXACT`) |
| `ExpenseSplit` | `expense_splits` | `Expense` + `TripMember` | Unique `(expense_id, member_id)`; `amount_original` & `amount_home` sum strictly to parent `Expense` |
| `TripSettlement` | `trip_settlements` | `Trip` + 2 `TripMember`s | Directional debt repayment in `currency_home` (`from_member_id != to_member_id`) |

## 4. Global Non-Goals
- **No multi-user real-time collaborative editing**: Every `Trip` has a single owning `User`; `TripMember` tracks financial split participants only, and `TripShare` is strictly read-only (with optional authenticated clone-to-account).
- **No binary file storage**: Attachments on `ItineraryItem.details.attachments` store external URLs and labels only.
- **No payment processing**: `TripSettlement` records off-platform reimbursements; Tripilot never moves funds.
- **No runtime DDL or guessed FX rates**: Schema updates require Alembic migrations, and missing live FX rates return `503` (or MCP `ToolError`) rather than stale hardcoded guesses.
