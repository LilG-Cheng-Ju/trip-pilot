# Public Sharing Specification (`public_sharing`)

- **Domain**: `public_sharing`
- **Status**: `Draft (Reverse-Engineered As-Is)`
- **Primary Sources**:
  - Backend: [public.py](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/api/app/api/v1/public.py), [trips.py](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/api/app/api/v1/trips.py), [shares.py](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/api/app/services/trip_service/shares.py), [trip.py](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/api/app/models/trip.py), [trip.py (schemas)](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/api/app/schemas/trip.py), [trip_repository.py](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/api/app/repositories/trip_repository.py), [rate_limit.py](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/api/app/core/rate_limit.py), [main.py](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/api/app/main.py), [tools_trips.py](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/api/app/api/v1/mcp/tools_trips.py), [discovery.py](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/api/app/api/v1/mcp/discovery.py)
  - Frontend: [app.routes.ts](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/web/src/app/app.routes.ts), [auth.interceptor.ts](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/web/src/app/core/api/auth.interceptor.ts), [return-url.utils.ts](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/web/src/app/core/auth/return-url.utils.ts), [tripilot-api.service.ts](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/web/src/app/core/api/tripilot-api.service.ts), [tripilot.models.ts](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/web/src/app/core/models/tripilot.models.ts), [public-share-page.component.ts](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/web/src/app/features/share/public-share-page.component.ts), [trip-share-modal.component.ts](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/web/src/app/features/itinerary/trip-share-modal.component.ts), [itinerary-shares.feature.ts](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/web/src/app/state/itinerary/itinerary-shares.feature.ts), [login-page.component.ts](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/web/src/app/features/auth/login-page.component.ts)
- **Related Specs**: [overview_spec.md](../overview_spec.md), [decisions.md](../decisions.md), [trips_and_itinerary_spec.md](../trips_and_itinerary/trips_and_itinerary_spec.md), [auth_and_admin_spec.md](../auth_and_admin/auth_and_admin_spec.md), [mcp_and_openapi_spec.md](../mcp_and_openapi/mcp_and_openapi_spec.md)

---

## 1. Goal, Scope & Non-Goals

### Goal
Provide privacy-filtered, read-only public itinerary sharing via unguessable bearer-less share URLs (`/s/:shareToken`), owner-controlled visibility policies (`ShareVisibilityPolicy`), soft revocation and optional expiration, and one-click authenticated cloning of the sanitized itinerary into another member's Tripilot account.

### In Scope
- `TripShare` persistence (`trip_shares` table) and repository queries.
- Owner CRUD endpoints for listing, creating, and revoking share links (`/api/v1/trips/{trip_id}/shares*`), plus MCP tool parity (`list_trip_shares`, `create_trip_share`, `revoke_trip_share`).
- Unauthenticated public projection endpoint (`GET /api/v1/public/trips/{share_token}`) with IP rate limiting, privacy sanitization (`sanitize_item_for_share`), and OSRM route-polyline stripping.
- Authenticated clone endpoint (`POST /api/v1/shares/{share_token}/clone`) deep-cloning strictly from the sanitized public projection.
- Frontend share management modal (`TripShareModalComponent` + `ItinerarySharesFeature`), public read-only viewer (`PublicSharePageComponent` at `/s/:shareToken`), `authInterceptor` public bypass and traversal protection, and `resolveSafeReturnUrl` login redirect validation.

### Non-Goals
- **Collaborative editing or live multi-user trip ownership**: Shared links are strictly read-only; cloning creates an isolated `Trip` owned by the cloner (`overview_spec.md` Section 4).
- **Public expense/settlement/checklist sharing**: Expenses, split ledgers, settlements, and checklists are never returned by `GET /api/v1/public/trips/{share_token}` or copied by `POST /api/v1/shares/{share_token}/clone`.
- **Custom GPT Actions exposure**: All `/api/v1/public*`, `/api/v1/shares*`, and `/api/v1/trips/{trip_id}/shares*` routes are excluded from `/gpt-openapi.json` (`ADR-06`).

---

## 2. Data & State Contracts

### 2.1 Persistence Model (`trip_shares`)
Defined by [`TripShare`](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/api/app/models/trip.py#L124-L160) and Alembic DDL in [0001_initial_initial_schema.py](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/api/alembic/versions/0001_initial_initial_schema.py#L138-L162):

| Column | Type | Constraints / Default | Notes |
|---|---|---|---|
| `id` | `String(36)` | PK, UUID4 string | Share record identifier |
| `trip_id` | `String(36)` | FK -> `trips.id` (`ON DELETE CASCADE`), indexed, not null | Parent trip (`Trip.shares` cascade `all, delete-orphan`) |
| `token` | `String(64)` | Unique, indexed, not null | Generated via `secrets.token_urlsafe(24)` (32 URL-safe chars) |
| `label` | `String(80)` | Nullable | Human label (e.g., `"Shared Link"`, `"Travel Companion"`) |
| `visibility_policy` | `JSON` (`dict[str, bool]`) | Not null; defaults all 4 keys to `False` | Privacy filter configuration |
| `expires_at` | `DateTime(timezone=True)` | Nullable | Optional expiration timestamp |
| `revoked_at` | `DateTime(timezone=True)` | Nullable | Soft-revocation timestamp (`None` while active) |
| `created_at` | `DateTime(timezone=True)` | Not null, `utcnow` | Creation timestamp |

### 2.2 Backend Schemas & Sanitization Contracts
Defined in [apps/api/app/schemas/trip.py](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/api/app/schemas/trip.py):

- **`SENSITIVE_DETAIL_KEYS`**: `frozenset({"booking_ref", "confirmation_code", "reservation_code", "attachments"})`.
- **`ShareVisibilityPolicy`**:
  - `include_booking_refs: bool = False` — Controls whether `SENSITIVE_DETAIL_KEYS` remain in `ItineraryItemResponse.details`.
  - `include_notes: bool = False` — Controls visibility of `Trip.notes`, `TripDay.notes`, `DayOption.summary_notes`, and `ItineraryItem.notes`.
  - `include_expenses: bool = False` — Persisted and echoed in responses; currently inert (`[TBD]`, see `R-02`).
  - `include_backup_options: bool = False` — Controls whether non-active `DayOption`s and unselected (`is_selected == False`) choice-group items are included.
- **`TripShareCreate`**:
  - `label: str | None = Field(default=None, max_length=80)`
  - `visibility_policy: ShareVisibilityPolicy = Field(default_factory=ShareVisibilityPolicy)`
  - `expires_at: datetime | None = None` (no future-time validation, `[TBD]`).
- **`TripShareResponse`** (`from_attributes=True`): `id`, `trip_id`, `token`, `label`, `visibility_policy`, `expires_at`, `revoked_at`, `created_at`.
- **`PublicTripResponse`**:
  - Top-level fields: `title`, `destination_summary`, `country_codes`, `start_date`, `end_date`, `default_currency`, `cover_image_url`, `notes` (`None` unless `include_notes=True`), `visibility_policy`, `days: list[TripDayResponse]`.
  - Differs from `TripDetailResponse`: omits `id`, `status`, `created_at`, `updated_at`; nested `TripDayResponse` / `DayOptionResponse` / `ItineraryItemResponse` retain database UUIDs (`trip_id`, `id`, `day_option_id`, `active_option_id`, `choice_group_id`) while forcing `DayOptionResponse.route_segments = []`.
- **`sanitize_item_for_share(item, policy)`**: Copies `item.details` shallowly; if `not policy.include_booking_refs`, deletes each key in `SENSITIVE_DETAIL_KEYS`; returns `item.model_copy` with `notes` set to `None` when `not policy.include_notes`.

### 2.3 Frontend Models & Signal State
- **Models** ([tripilot.models.ts](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/web/src/app/core/models/tripilot.models.ts#L187-L216)): `ShareVisibilityPolicy`, `TripShare`, `PublicTrip` mirror backend JSON shapes 1:1.
- **`ItineraryStore` share slice** ([itinerary.state.ts](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/web/src/app/state/itinerary/itinerary.state.ts), [itinerary-shares.feature.ts](file:///home/antigravity/LilG-Cheng-Ju/trip-pilot/apps/web/src/app/state/itinerary/itinerary-shares.feature.ts)):
  - `shares: TripShare[]` (initial `[]`).
  - `loadShares(tripId)` replaces `shares` from `GET /api/v1/trips/{tripId}/shares`; on failure records error in `store.error`.
  - `createShare(tripId, label, policy)` prepends the newly created `TripShare` to `store.shares()` and rethrows errors to caller.
  - `revokeShare(tripId, shareId)` calls `DELETE /api/v1/trips/{tripId}/shares/{shareId}`, removes `shareId` from `store.shares()` on success, and catches failures into `store.error` without rethrowing (`[TBD]`).
- **`TripShareModalComponent` local signals**: `hideSecrets` (`true`), `includeNotes` (`false`), `includeBackups` (`false`), `creating` (`false`), `errorKey` (`'share.createErr' | null`), `copiedToken` (`string | null`), `pendingRevokeShareId` (`string | null`), `revokingShare` (`false`), `activeShares` (`computed` filtering `store.shares()` by `!share.revoked_at`).
- **`PublicSharePageComponent` local signals**: `shareToken`, `cloning`, `cloneErrorKey`, `trip: PublicTrip | null`, `selectedDayIndex`, `previewOptionByDay: Record<string, string>`, `previewChoiceByGroup: Record<string, string>`, `selectedItemId`, `mobileMapOpen`, `errorKey`, `localNameCardItem`.

---

## 3. API & UI Contracts

### 3.1 REST Endpoints

| Method & Path | Auth / Role / Scope | Rate Limit & Cache Headers | Request / Path Params | Response & Status Codes |
|---|---|---|---|---|
| `GET /api/v1/trips/{trip_id}/shares` | `require_scope("trips:read")` (active `FRIEND\|ADMIN\|OWNER` + `trips:read` scope) | No public limiter; `Cache-Control: no-store` | `trip_id` path param | `200`: `list[TripShareResponse]` ordered by `created_at DESC`; `401` missing/bad auth; `403` uninvited `USER`/suspended/missing scope; `404` trip missing or owned by another user |
| `POST /api/v1/trips/{trip_id}/shares` | `require_scope("trips:write")` | No public limiter; `Cache-Control: no-store` | `trip_id` + `TripShareCreate` JSON | `201`: `TripShareResponse`; `401` / `403` as above; `404` trip missing or not owned; `422` validation failure (e.g., `label > 80` chars) |
| `DELETE /api/v1/trips/{trip_id}/shares/{share_id}` | `require_scope("trips:write")` | No public limiter; `Cache-Control: no-store` | `trip_id`, `share_id` | `204 No Content`; `401` / `403` as above; `404` trip or share not found for owner |
| `GET /api/v1/public/trips/{share_token}` | Unauthenticated | `limit_public_endpoint("public")` (`ip:{client_ip}:public`, default `60/min` in `PROD`); **no `Cache-Control` header** (`[TBD]`) | `share_token` path param | `200`: `PublicTripResponse`; `404` unknown/revoked/expired token; `429` + `Retry-After` when public IP quota exceeded |
| `POST /api/v1/shares/{share_token}/clone` | `require_scope("trips:write")` | No public limiter; `Cache-Control: no-store` | `share_token` path param, empty body | `201`: `TripDetailResponse` (owned by caller); `401` unauthenticated; `403` uninvited `USER`/suspended/missing `trips:write`; `404` unknown/revoked/expired token |

All HTTP responses from `apps/api/app/main.py` additionally receive `X-Request-ID`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`.

### 3.2 MCP & OpenAPI Parity
- **Remote MCP (`POST /mcp`)**: Exposes `list_trip_shares` (`trips:read`), `create_trip_share` (`trips:write`, accepts `label`, 4 boolean policy flags, and `expires_at` parsed via `parse_iso_datetime` where `YYYY-MM-DD` becomes midnight UTC), and `revoke_trip_share` (`trips:write`). Does not expose public-read or clone tools.
- **Custom GPT OpenAPI (`GET /gpt-openapi.json`)**: Excludes `/api/v1/public`, `/api/v1/shares`, and `/api/v1/trips/{trip_id}/shares` via `_EXCLUDED_GPT_OPENAPI_PREFIXES` and prunes orphaned share schemas (`TripShare*`, `PublicTripResponse`).

### 3.3 Frontend Routes, Auth Bypass & UI Flows
- **Routing (`apps/web/src/app/app.routes.ts`)**: `path: 's/:shareToken'` loads `PublicSharePageComponent` directly with **no route guard** (accessible anonymously and by uninvited `USER` accounts).
- **HTTP Interceptor (`apps/web/src/app/core/api/auth.interceptor.ts`)**: Attaches `Authorization: Bearer <token>` to `/api/v1/trips/{id}/shares*` and `/api/v1/shares/{token}/clone`, while skipping `/api/v1/public/trips/{token}` (both relative and `apiBaseUrl`-prefixed), untrusted origins, and traversal/dot-segment URLs.
- **Share Management Modal (`TripShareModalComponent`)**:
  - Triggered from `ItineraryPageComponent` subnav share button (disabled when `isOfflineReadOnly()` is true).
  - Opening (`open() === true` with non-empty `tripId`) clears `errorKey` and dispatches `ItineraryStore.loadShares(tripId)`.
  - Displays 3 switches: `hideSecrets` (default `true`, maps to `include_booking_refs = !hideSecrets`), `includeNotes` (`false`), and `includeBackups` (`false`). Does not expose controls for `label`, `expires_at`, or `include_expenses`.
  - Lists `activeShares` (`!share.revoked_at`) with policy badges (`Refs hidden`/`Refs visible`, optional `Notes`, optional `Plan B`), `YYYY-MM-DD` creation date, full `${window.location.origin}/s/${token}` URL, copy button (`1800ms` feedback via `SHARE_COPY_FEEDBACK_DURATION_MS`), preview `<a target="_blank" rel="noopener noreferrer">`, and revoke trigger guarded by `AppConfirmModalComponent`.
- **Public Viewer (`PublicSharePageComponent`)**:
  - Reads `shareToken` snapshot param on `ngOnInit`; if empty shows `share.errInvalid`, else fetches `GET /api/v1/public/trips/{token}` (errors show `share.errNotFound`).
  - Renders sticky editorial header (trip title, Copy/Sign-in action, `EN`/`繁中` toggle, `Read-only` badge, `start_date — end_date`), horizontal day strip (`role="tablist"` with wheel scroll and `ArrowLeft`/`ArrowRight` roving `tabindex`), day chapter (`Day N`, localized weekday date, optional `day.title`), Plan A/B switcher (when `day.options.length > 1`), stop count + `cached_ground_distance_km` summary, and read-only `ItineraryCardComponent` timeline with client-side slot choice preview pills (`slot.choices.length > 1`).
  - Map rendering: Desktop renders `ItineraryMapComponent` inside `@defer (when viewport.isDesktop())`; mobile renders FAB + `MobileMapSheetComponent` inside `@if (!viewport.isDesktop()) @defer (when mobileMapOpen())` (`[hasBottomNav]="false"`), ensuring at most one WebGL map mounts. Uses client-side `schematic` Bezier curves (`buildDayMapRoutes(..., [], 'schematic', ...)`) with no road-mode toggle, plus inherited `departureStay` / `arrivalStay` pins and `LocalNameCardModalComponent` showcard support (with Naver Map deep-link/web navigation for `KR` targets).
  - Copy-to-my-trips action (`copyToMyTrips()`): Waits for `session.waitUntilReady()`. If `!session.isAuthenticated() || session.isOfflineSession()`, redirects to `/login?returnUrl=/s/${token}`. Otherwise invokes `POST /api/v1/shares/${token}/clone` and navigates to `/trips/${cloned.id}` on `201`.
- **Post-Login Return Guard (`resolveSafeReturnUrl` + `LoginPageComponent`)**: Validates `returnUrl` before calling `router.navigateByUrl(...)` after sign-in, rejecting empty values, non-`/` prefixes, `//`, `\`, `://`, ASCII control chars (`<= 0x1f`, `0x7f`), and `/login*` paths (falling back to `/trips`).

---

## 4. Business Rules

- **`R-01` Cryptographic Share Token & Unbounded Per-Trip Links** `[TBD]`:
  `TripSharesMixin.create_share` verifies trip ownership via `get_trip_detail`, then inserts a `TripShare` with `token = secrets.token_urlsafe(24)` (32 URL-safe Base64 characters) and `revoked_at = None`. There is no cap on active or total share links per trip or per user (`[TBD]` whether a per-trip or per-user share-link limit is intended).
- **`R-02` Default-Deny `ShareVisibilityPolicy` & Inert `include_expenses` Flag** `[TBD]`:
  `ShareVisibilityPolicy` defaults `include_booking_refs`, `include_notes`, `include_expenses`, and `include_backup_options` to `False`. `include_expenses` is stored in `trip_shares.visibility_policy` and returned in `TripShareResponse` and `PublicTripResponse.visibility_policy`, but neither `get_public_trip` nor `clone_public_trip` includes or copies expenses (`[TBD]` whether `include_expenses` should be removed or implemented as a read-only expense summary).
- **`R-03` Sensitive Detail Sanitization (`include_booking_refs`)** `[TBD]`:
  In `get_public_trip`, each visible item is validated into `ItineraryItemResponse` (which also infers `details.airport_role` on `FLIGHT` items when absent) and passed to `sanitize_item_for_share`. When `policy.include_booking_refs` is `False`, `booking_ref`, `confirmation_code`, `reservation_code`, and `attachments` are removed from `details`; all other detail keys (including `local_name`, `flight_number`, `origin_iata`, `dest_iata`, `line_or_train_no`, `seat`, `operator`, `check_in_time`, `check_out_time`, and `free_cancellation_deadline`) remain visible (`[TBD]` whether `seat` or `free_cancellation_deadline` should also be governed by `include_booking_refs`).
- **`R-04` Notes Visibility & Partial Public UI Rendering (`include_notes`)** `[TBD]`:
  When `policy.include_notes` is `False`, `get_public_trip` sets `PublicTripResponse.notes`, `TripDayResponse.notes`, `DayOptionResponse.summary_notes`, and `ItineraryItemResponse.notes` to `None`. When `True`, all four note fields are returned in JSON and preserved in clones; however, `PublicSharePageComponent` only renders item-level `notes` on venue cards and omits `trip.notes`, `day.notes`, and `option.summary_notes` from the public UI (`[TBD]`).
- **`R-05` Plan A/B & Choice-Group Filtering (`include_backup_options`)** `[TBD]`:
  When `policy.include_backup_options` is `False`, `get_public_trip` emits only the `DayOption` matching `day.active_option_id` (yielding `[]` if `active_option_id` is null or unmatched, `[TBD]`) and only items where `item.is_selected` is `True`. `PublicSharePageComponent` mirrors `is_selected` filtering client-side. Surviving selected items keep their original `choice_group_id` in `GET /api/v1/public/trips/{share_token}` even when sibling alternatives were stripped (`[TBD]`). When `True`, all `DayOption`s and all choice-group items are included for interactive preview (`previewOptionByDay` / `previewChoiceByGroup`).
- **`R-06` Route Polyline Omission & Client-Side Map Rendering**:
  `get_public_trip` preserves `DayOption.cached_ground_distance_km` and `cached_distance_is_approx` but always returns `route_segments = []`. `PublicSharePageComponent` renders client-side schematic Bezier curves (`buildDayMapRoutes(..., [], 'schematic', departureStay, arrivalStay)`) and computes `departureStay` from prior days' `active_option_id` (falling back to `day.options[0]`) selected `STAY` items with coordinates.
- **`R-07` Soft Revocation & Expiration Semantics** `[TBD]`:
  `revoke_share` soft-revokes by setting `revoked_at = datetime.now(UTC)` and returning `204` (idempotent on repeated `DELETE` calls, updating `revoked_at`). `get_public_trip` (and transitively `clone_public_trip`) rejects missing tokens, non-null `revoked_at`, or `expires_at <= datetime.now(UTC)` (normalizing naive `expires_at` values as UTC) with `404`. `TripShareCreate` accepts past or naive `expires_at` timestamps without validation error (`[TBD]`).
- **`R-08` Owner Share Listing & Modal Controls** `[TBD]`:
  `list_shares` returns all `TripShare` rows for the trip (active, expired, and revoked) ordered by `created_at DESC`. `TripShareModalComponent` filters `activeShares` solely by `!share.revoked_at`, so unrevoked expired shares still render as active links, and the modal provides no `label` input, no `expires_at` picker, and no expired status badge (`[TBD]`). Creating a share from the modal always sends `label = "Shared Link"` and `include_expenses = false`.
- **`R-09` Privacy-Bound Deep Cloning (`clone_public_trip`)**:
  `POST /api/v1/shares/{share_token}/clone` requires `require_scope("trips:write")` and calls `get_public_trip(share_token)` first, guaranteeing that fields hidden by `visibility_policy` never enter the cloned trip. It creates a new `Trip` owned by `auth_ctx.user.id` with `status = TripStatus.PLANNING.value`, clones days sorted by `day_index`, clones visible `DayOption`s with contiguous `sort_order = 0..k-1`, remaps `active_option_id` (falling back to the first cloned option, or scaffolding a blank `"Plan A"` if `src_day.options` is empty), and inserts deep-copied `ItineraryItem`s with new UUIDs.
- **`R-10` Orphan Choice-Group Cleanup & Excluded Child Aggregates on Clone** `[TBD]`:
  During `clone_public_trip`, `choice_group_id` values occurring more than once in a cloned `DayOption` are remapped to a fresh UUID shared by those alternatives, whereas single-item `choice_group_id`s left behind by share filtering are cleared to `None`. Clones never copy `RouteSegment`, `Expense`, `TripMember`, `TripSettlement`, `TripChecklistItem`, or `TripShare` rows; cloned `DayOption`s retain `cached_ground_distance_km` and `cached_distance_is_approx` despite starting with zero `RouteSegment` rows until recalculated (`[TBD]`).
- **`R-11` Public Viewer Clone Auth Handoff & Post-Login Redirect** `[TBD]`:
  On `/s/:shareToken`, `isSignInPrompt` is true only when `session.isFirebaseEnabled()` and `(!session.isAuthenticated() || session.isOfflineSession())`. Clicking the copy button while unauthenticated/offline redirects to `/login?returnUrl=/s/<token>`; after authentication `LoginPageComponent` navigates back to `/s/<token>` via `resolveSafeReturnUrl` without auto-triggering the clone. If `cloneSharedTrip` fails with `401`, the viewer redirects to `/login?returnUrl=/s/<token>`; if `403`, it redirects to `/invite` without preserving `returnUrl` (`[TBD]`).
- **`R-12` Public IP Rate Limiting & `Cache-Control` Policy** `[TBD]`:
  `GET /api/v1/public/trips/{share_token}` enforces `limit_public_endpoint("public")` keyed by `ip:{request.client.host}:{bucket}` (shared across `/api/v1/public/trips/*`, `/api/v1/airports/search`, `/gpt-openapi.json`, and `/llms.txt`), defaulting to `60` req/min in `PROD` (`APP_ENV=DEV` disables rate limiting by default) and returning `429` + `Retry-After` on overflow. `request.client.host` is read directly without `X-Forwarded-For` proxy resolution (`[TBD]`). Authenticated share/clone endpoints receive `Cache-Control: no-store`, whereas `/api/v1/public/trips/{share_token}` omits `Cache-Control` completely (`[TBD]`).
- **`R-13` Share Store Error Propagation & Trip-Switch Staleness** `[TBD]`:
  `ItinerarySharesFeature.createShare` rethrows API errors so `TripShareModalComponent` shows `share.createErr`, whereas `loadShares` and `revokeShare` swallow errors into `ItineraryStore.error`; consequently `TripShareModalComponent.executeRevokeShare` closes the confirmation modal silently if revocation fails (`[TBD]`). Furthermore, `ItineraryStore.loadTrip` does not reset `store.shares()` when switching trips (`[TBD]`).
- **`R-14` Token-Bearing Request Isolation (`authInterceptor`)**:
  `authInterceptor` attaches `Authorization: Bearer ...` only for `http:`/`https:` requests without embedded userinfo whose path starts with `/api/v1/` (same-origin) or `<apiBaseUrlPath>/api/v1/` (configured `apiBaseUrl` origin), while explicitly excluding `/api/v1/public/` and rejecting any URL containing backslashes (`\`), unnormalized dot-segments (`/./`, `/../`), or percent-encoded dots (`%2e`).

---

## 5. Failure, Edge & Security Invariants

1. **Anti-IDOR Ownership Isolation**:
   - `list_shares`, `create_share`, and `revoke_share` verify `Trip.user_id == auth_ctx.user.id` (via `get_trip_detail` or `TripRepository.list_shares`), returning `404` for another user's trip or share ID.
   - Cloned trips are created under the cloner's `user_id`; the original trip owner receives `404` if querying `/api/v1/trips/{cloned_id}`.
2. **Backend-Enforced Privacy Boundary**:
   - Sanitization runs server-side before returning `PublicTripResponse` and before cloning (`clone_public_trip` clones from `get_public_trip`, never raw ORM entities). Even if an attacker clones a share token directly via API, stripped secrets, notes, backup options, and expenses are absent.
   - Backend `ItineraryItem` URL validation (`_validate_http_url`) and frontend `extractItemAttachments` / `buildGoogleMapsUrl` / `parseNoteSegments` block `javascript:` and non-HTTP(S) URLs when rendering shared cards.
3. **Bearer Token Non-Leakage & Open-Redirect Prevention**:
   - `authInterceptor` never attaches `Authorization` headers to `/api/v1/public/*`, lookalike domains (`api.tripilot.test.evil.com`), protocol-relative URLs (`//evil.example`), or path-traversal variants (`/api/v1/public/../me`, `/api/v1/public/%2E%2E/me`).
   - `resolveSafeReturnUrl` blocks `https://...`, `//...`, `/\...`, `javascript:...`, CRLF/control-character injection, and `/login` redirect loops.
4. **Public Viewer Resilience & Single-WebGL-Context Invariant**:
   - Empty `shareToken` short-circuits before network calls (`share.errInvalid`); any `getPublicTrip` HTTP failure renders `share.errNotFound` (`[TBD]` `429`/network errors render as not-found).
   - `PublicSharePageComponent` conditionally mounts desktop `ItineraryMapComponent` only when `viewport.isDesktop()` is true and mobile `MobileMapSheetComponent` only when `!viewport.isDesktop()` and `mobileMapOpen()` is true, preventing concurrent WebGL map instances.
   - Choice-group previews (`previewChoiceByGroup`) and plan previews (`previewOptionByDay`) remain strictly ephemeral component signals and never attempt backend writes.
5. **Edge Security Headers**:
   - Every response (including `GET /api/v1/public/trips/{share_token}`, `404`, `429`, and `500`) receives `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`, and sanitized `X-Request-ID`.

---

## 6. Ambiguities & Suspicious Behavior ([TBD])

1. **Inert `ShareVisibilityPolicy.include_expenses` flag (`R-02`)**: Accepted, persisted, and echoed by API and MCP (`create_trip_share`), yet ignored by `get_public_trip`, `PublicTripResponse`, `clone_public_trip`, and `TripShareModalComponent`.
2. **Omitting `Cache-Control` on `/api/v1/public/trips/{share_token}` (`R-12`)**: `main.py` excludes `/api/v1/public/` from `Cache-Control: no-store` without setting an explicit cache directive (`no-cache` or short `max-age`), which may allow intermediary caching after a share is revoked or when `include_booking_refs=True`.
3. **`load_shares` / `TripShareModalComponent` handling of expired & non-customizable shares (`R-01`, `R-07`, `R-08`)**:
   - `TripShareCreate.expires_at` permits past or naive datetimes without validation.
   - `list_shares` returns revoked and expired links; `TripShareModalComponent` hides `revoked_at != null` but continues displaying unrevoked expired links as active, has no UI for custom `label` or `expires_at`, and imposes no share count limit.
4. **Inconsistent choice-group & fallback option behavior in `get_public_trip` (`R-05`)**:
   - When `include_backup_options=False` and `day.active_option_id` is null or stale, `get_public_trip` yields `options=[]` (unlike `TripServiceBase` / frontend `options[0]` fallback), and `clone_public_trip` synthesizes a blank `"Plan A"`.
   - Selected items in a choice group retain their `choice_group_id` on `GET /api/v1/public/trips/{share_token}` even when sibling alternatives are filtered out.
5. **Unrendered `notes` levels & visible `seat`/`free_cancellation_deadline` (`R-03`, `R-04`)**:
   - `PublicSharePageComponent` does not display `PublicTrip.notes`, `TripDay.notes`, or `DayOption.summary_notes` even when `include_notes=True`.
   - `SENSITIVE_DETAIL_KEYS` strips `booking_ref`, `confirmation_code`, `reservation_code`, and `attachments`, leaving `seat` and `free_cancellation_deadline` visible.
6. **Cloned `DayOption.cached_ground_distance_km` without `RouteSegment` rows (`R-10`)**:
   `clone_public_trip` copies `cached_ground_distance_km` and `cached_distance_is_approx` onto cloned options with empty `route_segments`, requiring road-mode backfill (`recalculate-route`) if the cloner later switches map route mode to `road`.
7. **Silent revoke failure & stale `shares` across trip switches (`R-13`)**:
   `ItinerarySharesFeature.revokeShare` catches errors without rethrowing, causing `TripShareModalComponent.executeRevokeShare` to close the confirmation modal silently on failure; `ItineraryStore.loadTrip` does not clear prior trip `shares`.
8. **Missing `returnUrl` on `403 -> /invite` & non-404 load errors (`R-11`, `R-12`)**:
   - Uninvited viewers attempting to clone redirect to `/invite`, which navigates to `/trips` after invite redemption instead of returning to `/s/:shareToken`.
   - `PublicSharePageComponent.ngOnInit` collapses `429`/`500`/network errors into `share.errNotFound`.
   - `limit_public_endpoint("public")` hashes `request.client.host` without trusted proxy header handling (e.g., behind Cloud Run / reverse proxies).
