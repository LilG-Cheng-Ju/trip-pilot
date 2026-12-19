# Public Sharing Test Specification (`public_sharing`)

- **Spec**: [public_sharing_spec.md](./public_sharing_spec.md)
- **Domain**: `public_sharing`
- **Status**: `Approved`

---

## Coverage Summary

- **Total Scenarios**: `23` (`T-01`..`T-23`)
- **`[COVERED]`**: `11` (full: `T-01`..`T-07`, `T-17`, `T-19`..`T-21`) + `1` (partial: `T-16`)
- **`[MISSING TEST]`**: `8` (`T-08`, `T-09`, `T-10`, `T-11`, `T-12`, `T-13`, `T-18`, `T-23`, plus partial gaps on `T-16`, `T-22`)
- **`[DEFERRED — Follow-Up Bug]`**: `3` (`T-14`, `T-15`, `T-22`)

---

## 1. Happy Path

### `T-01` Create strict default share link and inspect public projection with OSRM polylines omitted
- **Linked Rules**: `R-01`, `R-02`, `R-03`, `R-04`, `R-05`, `R-06`
- **Status**: `[COVERED]` — `apps/api/tests/test_trips.py::test_trip_days_plan_a_b_and_items_lifecycle`, `apps/api/tests/test_trips.py::test_public_share_enforces_visibility_policy`
- **Given**: An owned trip containing `FLIGHT`/`STAY` items with `booking_ref`, `notes`, slot-level choice alternatives, a backup `Plan B` `DayOption`, and computed `RouteSegment` polylines.
- **When**: The owner creates a share via `POST /api/v1/trips/{trip_id}/shares` with default `visibility_policy`, and an unauthenticated client calls `GET /api/v1/public/trips/{share_token}`.
- **Then**:
  - `POST` returns `201` with a URL-safe `token` and all four policy flags `false`.
  - `GET` returns `200` with only the active `DayOption` (`route_segments == []`) and selected items (`is_selected == true`), with `booking_ref`, `confirmation_code`, `attachments`, and `notes` stripped/nulled while non-sensitive fields (`origin_iata`, `local_name`) remain.

### `T-02` Create companion share link exposing booking refs, notes, and backup options
- **Linked Rules**: `R-02`, `R-03`, `R-04`, `R-05`
- **Status**: `[COVERED]` — `apps/api/tests/test_trips.py::test_public_share_enforces_visibility_policy`
- **Given**: An owned trip with `booking_ref`, `notes`, slot alternatives, and a `Plan B` option.
- **When**: The owner creates a share with `include_booking_refs=true`, `include_notes=true`, and `include_backup_options=true`, and fetches `GET /api/v1/public/trips/{share_token}`.
- **Then**: Both `DayOption`s and both choice-group items are returned, and `details.booking_ref` and `notes` are exposed verbatim.

### `T-03` List, create, and revoke trip shares via MCP tools
- **Linked Rules**: `R-01`, `R-07`, `R-08`
- **Status**: `[COVERED]` — `apps/api/tests/test_mcp_and_llms.py::test_remote_mcp_lifecycle_and_tool_calls`
- **Given**: An authenticated MCP session with `trips:read` and `trips:write` scopes and an owned trip.
- **When**: The client invokes `create_trip_share` (with `label`, `include_notes=true`, `expires_at="2027-01-01"`), `list_trip_shares`, and `revoke_trip_share`.
- **Then**: `create_trip_share` returns the created share, `list_trip_shares` returns 1 share, and `revoke_trip_share` returns `{"revoked": True, "share_id": ...}`.

### `T-04` Authenticated member clones strict and full-policy shared trips into isolated account
- **Linked Rules**: `R-09`, `R-10`
- **Status**: `[COVERED]` — `apps/api/tests/test_trips.py::test_clone_shared_trip_enforces_privacy_auth_and_isolation`
- **Given**: A trip with trip/item notes, `confirmation_code`, `attachments`, a 2-item choice group, a backup `Plan B`, and an expense; plus both a strict share and a `notes + backups` share.
- **When**: Another invited `FRIEND` calls `POST /api/v1/shares/{share_token}/clone` on each share.
- **Then**:
  - Strict clone returns `201` with new IDs, `notes: null`, `confirmation_code`/`attachments` removed, `Plan B` excluded, orphaned single-item `choice_group_id` cleared to `null`, zero expenses copied, and `404` when the original owner requests `GET /api/v1/trips/{cloned_id}`.
  - Full (`notes + backups`) clone preserves trip/item notes, clones both `DayOption`s with remapped `active_option_id`, and remaps the 2-item `choice_group_id` to a new shared UUID.

### `T-05` Public share page renders itinerary, switches days via keyboard, opens local-name showcard, and launches Naver Map
- **Linked Rules**: `R-06`
- **Status**: `[COVERED]` — `apps/web/src/app/features/share/public-share-page.component.spec.ts::omits desktop map pane on mobile viewports so only one WebGL context can mount`, `navigates day tabs with ArrowRight/ArrowLeft and updates roving tabindex`, `supports Naver Map navigation and opens local-name-card-modal from Split Pill in readOnly share mode`, `opens local-name showcard and copies local name from MobileMapSheet Split Pill in share mode`
- **Given**: `PublicSharePageComponent` loaded with multi-day Korean/Japanese `PublicTrip` fixtures.
- **When**: Viewing across desktop/mobile viewports, pressing `ArrowRight`/`ArrowLeft` on `.day-strip`, clicking Split Pill buttons on cards or `MobileMapSheetComponent`, and clicking Naver navigation.
- **Then**: Only the active viewport's map pane mounts, day tab roving `tabindex` updates, Naver Map navigation triggers instead of an anchor link, and `LocalNameCardModalComponent` opens and copies `local_name`.

### `T-06` Authenticated viewer clones trip from public share header and unauthenticated viewer completes login return flow
- **Linked Rules**: `R-11`
- **Status**: `[COVERED]` — `apps/web/src/app/features/share/public-share-page.component.spec.ts::copies shared trip into authenticated account, redirects unauthenticated viewers to login, and surfaces clone errors`, `apps/web/src/app/features/auth/login-page.component.spec.ts::redirects to validated internal returnUrl after sign-in and blocks external URLs`
- **Given**: `PublicSharePageComponent` at `/s/share-tok-7` and `LoginPageComponent` with `returnUrl=/s/share-tok-9`.
- **When**: An authenticated user clicks `Copy to my trips`, or an unauthenticated Firebase user clicks `Sign in to copy` and completes sign-in.
- **Then**: Authenticated clicks invoke `cloneSharedTrip('share-tok-7')` and navigate to `['/trips', cloned.id]`; unauthenticated clicks navigate to `['/login']` with `returnUrl: '/s/share-tok-7'`; post-login navigation resolves to `/s/share-tok-9`.

### `T-07` Share management modal loads active links, toggles policies, copies URL, previews, and revokes on confirm
- **Linked Rules**: `R-08`, `R-13`
- **Status**: `[COVERED]` — `apps/web/src/app/features/itinerary/trip-share-modal.component.spec.ts::renders an inline empty state when no active links exist and creates links with toggled policies`, `shows policy badges, copies share URL, links preview tab, and revokes on confirmation`
- **Given**: `TripShareModalComponent` opened for `trip-1` with empty shares, then with one active and one revoked `TripShare`.
- **When**: Toggling `hideSecrets`, `includeNotes`, `includeBackups` and clicking Create; then viewing cards, clicking Copy, inspecting preview anchor, and confirming Revoke.
- **Then**: `createShare` is called with toggled policy (`include_expenses: false`), revoked shares are hidden from `.share-card` and `.count-badge`, clipboard receives `${origin}/s/tok-abc`, preview link targets `/s/tok-abc` with `target="_blank"`, and confirmation calls `revokeShare('trip-1', 'share-1')`.

---

## 2. Edge Cases

### `T-08` `sanitize_item_for_share` strips `reservation_code` and `get_public_trip` nulls trip/day/option notes when `include_notes=false`
- **Linked Rules**: `R-03`, `R-04`
- **Status**: `[MISSING TEST]`
- **Given**: A trip with `Trip.notes`, `TripDay.notes`, `DayOption.summary_notes`, and an item containing `details.reservation_code`.
- **When**: Fetching `GET /api/v1/public/trips/{share_token}` with `include_booking_refs=false` and `include_notes=false`.
- **Then**: `reservation_code` is absent from `details`, and `notes` / `summary_notes` are `null` at trip, day, option, and item levels.

### `T-09` Public share endpoint rejects revoked, expired, and unknown tokens with `404`
- **Linked Rules**: `R-07`
- **Status**: `[MISSING TEST]`
- **Given**: A non-existent token, a soft-revoked share (`revoked_at != null`), and an expired share (`expires_at <= now`, including naive UTC timestamp handling).
- **When**: An unauthenticated client calls `GET /api/v1/public/trips/{share_token}`.
- **Then**: Every request returns `404 Not Found` (`"Share link not found or revoked"` or `"Share link has expired"`).

### `T-10` Cloning a share whose day has empty `visible_options` scaffolds a default `"Plan A"` option
- **Linked Rules**: `R-05`, `R-09`
- **Status**: `[MISSING TEST]`
- **Given**: A `TripDay` whose `active_option_id` is `null` or does not match any `DayOption.id`, shared with `include_backup_options=false`.
- **When**: Fetching `GET /api/v1/public/trips/{share_token}` and calling `POST /api/v1/shares/{share_token}/clone`.
- **Then**: `GET` emits `options: []` for that day, while `clone` scaffolds a blank `"Plan A"` `DayOption` and assigns `new_day.active_option_id` to it (Known Limitation).

### `T-11` Cloning excludes `RouteSegment`, `TripChecklistItem`, `TripMember`, `TripSettlement`, and `TripShare` rows while retaining cached distance
- **Linked Rules**: `R-10`
- **Status**: `[MISSING TEST]`
- **Given**: A source trip with `RouteSegment`s, `cached_ground_distance_km > 0`, checklist items, companions, settlements, and share links.
- **When**: Cloning via `POST /api/v1/shares/{share_token}/clone`.
- **Then**: The cloned trip has zero checklists, companions, settlements, shares, and `route_segments`, while cloned `DayOption.cached_ground_distance_km` retains the source cached value (Known Limitation).

### `T-12` Repeating `DELETE /api/v1/trips/{trip_id}/shares/{share_id}` on an already-revoked share remains idempotent (`204`)
- **Linked Rules**: `R-07`
- **Status**: `[MISSING TEST]`
- **Given**: A `TripShare` already soft-revoked with `revoked_at` set.
- **When**: The owner calls `DELETE /api/v1/trips/{trip_id}/shares/{share_id}` a second time.
- **Then**: The backend updates `revoked_at` and returns `204 No Content`.

### `T-13` `PublicSharePageComponent` switches Plan A/B options, choice-group pills, and departure/arrival stay pins client-side
- **Linked Rules**: `R-05`, `R-06`
- **Status**: `[MISSING TEST]`
- **Given**: A multi-day `PublicTrip` with a Day 1 `STAY`, Day 2 `Plan A`/`Plan B` options, and a Day 2 multi-choice slot.
- **When**: Clicking a `Plan B` `.plan-pill` and an alternative `.choice-pill`.
- **Then**: `selectedOption`, `timelineSlots`, `stopCount`, `departureStayMapPin`, `stayMapPin`, and `schematicMapRoutes` update locally without network writes.

### `T-14` `TripShareModalComponent` retains unrevoked expired shares in `activeShares` and accepts `createShare` rejection
- **Linked Rules**: `R-08`, `R-13`
- **Status**: `[DEFERRED — PS-BUG-02]`
- **Given**: `ItineraryStore.shares()` contains an expired unrevoked `TripShare` (`expires_at` in the past, `revoked_at: null`), or `createShare` rejects.
- **When**: Rendering `TripShareModalComponent` or clicking Create on API error.
- **Then**: *Current As-Is*: the expired link still renders in `activeShares`, and `createShare` failure displays `.share-error` (`share.createErr`) while resetting `creating` to `false`. *Expected Post-Fix*: expired shares are filtered out or explicitly badged as expired.

### `T-15` `ItinerarySharesFeature` unit coverage for `loadShares`, `createShare`, `revokeShare`, and trip-switch stale state
- **Linked Rules**: `R-13`
- **Status**: `[DEFERRED — PS-BUG-02]`
- **Given**: `ItineraryStore` with mocked `TripilotApiService`.
- **When**: Calling `loadShares`, `createShare`, `revokeShare` (both success and failure), or `loadTrip` for a second trip without `reset()`.
- **Then**: *Current As-Is*: `createShare` prepends and rethrows errors; `loadShares`/`revokeShare` record errors into `store.error()` without rethrowing; `loadTrip` leaves prior `shares()` intact until reloaded. *Expected Post-Fix*: `revokeShare` surfaces errors without closing the modal silently, and `loadTrip` clears prior `shares()` on trip switch.

---

## 3. Failure & Security

### `T-16` Unauthenticated and uninvited users cannot clone or manage share links
- **Linked Rules**: `R-09`
- **Status**: `[COVERED]` — `apps/api/tests/test_trips.py::test_clone_shared_trip_enforces_privacy_auth_and_isolation` (partial: clone `401`/`403` and owner anti-IDOR on cloned trip; share management CRUD `401`/`403`/`404` anti-IDOR and PAT scope enforcement are `[MISSING TEST]`)
- **Given**: A valid share token and another user's trip.
- **When**: Unauthenticated (`401`), uninvited `USER` (`403`), or missing-scope PAT (`403`) calls `POST /api/v1/shares/{share_token}/clone` or `/api/v1/trips/{trip_id}/shares*`, or an authenticated member calls share CRUD on a non-owned `trip_id`.
- **Then**: Auth/scope checks fail closed (`401`/`403`), and cross-user share management returns `404`.

### `T-17` Revoking a share immediately blocks subsequent `clone` calls
- **Linked Rules**: `R-07`, `R-09`
- **Status**: `[COVERED]` — `apps/api/tests/test_trips.py::test_clone_shared_trip_enforces_privacy_auth_and_isolation`
- **Given**: An active share link owned by user A.
- **When**: User A calls `DELETE /api/v1/trips/{trip_id}/shares/{share_id}`, and user B calls `POST /api/v1/shares/{share_token}/clone`.
- **Then**: `DELETE` returns `204` and subsequent `clone` returns `404`.

### `T-18` Public endpoint IP rate limiting returns `429` with `Retry-After` and omits `Cache-Control: no-store`
- **Linked Rules**: `R-12`
- **Status**: `[MISSING TEST]` (partially exercised on sibling `"public"` bucket and `/api/v1/airports/search` in `apps/api/tests/test_ops_security.py::test_rate_limit_and_admin_exemption_across_firebase_and_pat` and `test_api_edge_security_headers_and_cors_allowlist`; direct test on `GET /api/v1/public/trips/{share_token}` is missing; `Cache-Control` tracked by `PS-BUG-01`)
- **Given**: `APP_ENV=PROD`, `rate_limit_enabled=True`, `rate_limit_public_per_min=2`.
- **When**: A single client IP sends 3 requests to `GET /api/v1/public/trips/{share_token}` within 60 seconds.
- **Then**: First 2 requests return `200` (with security headers; *Current As-Is*: no `Cache-Control` header — *Expected Post-Fix (`PS-BUG-01`)*: explicit `Cache-Control: no-store` or `private, no-cache`), and the 3rd returns `429` with `Retry-After >= 1`.

### `T-19` `/gpt-openapi.json` excludes all public-share and trip-share endpoints and schemas
- **Linked Rules**: `Section 1 Non-Goals`, `Section 3.2`
- **Status**: `[COVERED]` — `apps/api/tests/test_mcp_and_llms.py::test_gpt_openapi_schema_is_public_curated_and_within_chatgpt_limits`
- **Given**: FastAPI app in `DEV` or `PROD` mode.
- **When**: Requesting `GET /gpt-openapi.json`.
- **Then**: No path starts with `/api/v1/public` or contains `/shares`.

### `T-20` `authInterceptor` withholds Bearer tokens from public share routes, untrusted hosts, and path-traversal URLs
- **Linked Rules**: `R-14`
- **Status**: `[COVERED]` — `apps/web/src/app/core/api/auth.interceptor.spec.ts::attaches Bearer token for relative protected /api/v1/ requests and skips /api/v1/public/`, `attaches Bearer token for configured origin-only apiBaseUrl and skips its public endpoints`, `supports configured apiBaseUrl with a base path and rejects paths outside that prefix`, `never attaches Bearer token to lookalike, external, or protocol-relative hosts`, `never attaches Bearer token to path-traversal or percent-encoded dot-segment URLs`, `uses async getFreshBearerToken when Firebase is enabled and skips public or untrusted URLs`
- **Given**: Active DEV or Firebase Bearer token and `authInterceptor` configured.
- **When**: Issuing HTTP requests to `/api/v1/public/trips/*`, configured `apiBaseUrl` public endpoints, lookalike domains, `/api/v1/public/../me`, `/api/v1/public/%2E%2E/me`, and `/api/v1/shares/{token}/clone`.
- **Then**: `Authorization` header is attached to protected `/api/v1/` and `/shares/{token}/clone` requests on trusted origins, and omitted on all `/api/v1/public/`, untrusted, and traversal URLs.

### `T-21` `resolveSafeReturnUrl` blocks open redirects, CRLF/control characters, and `/login` redirect loops
- **Linked Rules**: `R-11`
- **Status**: `[COVERED]` — `apps/web/src/app/core/auth/return-url.utils.spec.ts::allows valid internal paths including query strings and fragments`, `rejects external URLs, protocol-relative paths, backslashes, and control chars`, `falls back for empty values or /login loop targets`
- **Given**: Valid (`/s/abc123`) and malicious (`https://evil.example/phish`, `//evil.example/phish`, `/\evil.example`, `javascript:alert(1)`, `/s/abc\r\nSet-Cookie:x=1`, `/login?returnUrl=/s/abc`, `null`) `returnUrl` values.
- **When**: Passing each value to `resolveSafeReturnUrl`.
- **Then**: Safe internal paths are preserved and all unsafe or loop inputs fall back to `/trips`.

### `T-22` `PublicSharePageComponent` handles empty token, load failure, `401` re-auth, `403` invite redirect, and `500`/`429` clone errors
- **Linked Rules**: `R-11`
- **Status**: `[DEFERRED — PS-BUG-03]` (partially covered for `404` clone error in `apps/web/src/app/features/share/public-share-page.component.spec.ts::copies shared trip into authenticated account, redirects unauthenticated viewers to login, and surfaces clone errors`)
- **Given**: `PublicSharePageComponent` initialized with missing `shareToken`, rejected `getPublicTrip`, or `cloneSharedTrip` failing with `401`, `403`, or `500`/`429`.
- **When**: Component initializes or authenticated user clicks `Copy to my trips`.
- **Then**: Empty token sets `share.errInvalid`; *Current As-Is*: any failed `getPublicTrip` sets `share.errNotFound` (*Expected Post-Fix*: reserve `share.errNotFound` for `404` and show a retryable transient error for `429`/`5xx`/network failures); `401` navigates to `/login?returnUrl=/s/<token>`; `403` navigates to `/invite`; `500`/`429` clone errors set `share.cloneErrGeneric`.

### `T-23` `TripShareCreate` rejects `label` exceeding `80` characters and non-HTTP `attachments`/`google_maps_url` cannot leak through shared items
- **Linked Rules**: `Section 2.2`, `Section 5`
- **Status**: `[MISSING TEST]` (input URL validation covered on item creation in `apps/api/tests/test_trips.py::test_item_rejects_non_http_urls_in_maps_and_attachments`; `TripShareCreate` `label > 80` validation is missing)
- **Given**: A `POST /api/v1/trips/{trip_id}/shares` payload with an 81-character `label`.
- **When**: Submitting the share creation request.
- **Then**: FastAPI returns `422 Unprocessable Entity`.
