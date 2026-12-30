# Auth & Admin Test Spec (`auth_and_admin`)

- **Domain**: `auth_and_admin`
- **Status**: `Approved`
- **Parent Spec**: [auth_and_admin_spec.md](./auth_and_admin_spec.md)
- **Primary Test Sources**:
  - Backend: `apps/api/tests/test_auth.py`, `apps/api/tests/test_oauth.py`, `apps/api/tests/test_admin_and_invites.py`, `apps/api/tests/test_ops_security.py`, `apps/api/tests/test_mcp_and_llms.py`, `apps/api/tests/test_models.py`
  - Frontend: `apps/web/src/app/core/api/auth.interceptor.spec.ts`, `apps/web/src/app/core/network/backend-wake.service.spec.ts`, `apps/web/src/app/core/network/connectivity.service.spec.ts`, `apps/web/src/app/core/auth/auth.guard.spec.ts`, `apps/web/src/app/core/auth/auth-session.service.spec.ts`, `apps/web/src/app/core/auth/return-url.utils.spec.ts`, `apps/web/src/app/core/utils/system-banner-dismissal.utils.spec.ts`, `apps/web/src/app/features/auth/login-page.component.spec.ts`, `apps/web/src/app/features/auth/invite-page.component.spec.ts`, `apps/web/src/app/features/oauth/oauth-consent-page.component.spec.ts`, `apps/web/src/app/features/oauth/oauth-redirect.utils.spec.ts`, `apps/web/src/app/features/profile/profile-page.component.spec.ts`, `apps/web/src/app/features/profile/profile-api-tokens-panel.component.spec.ts`, `apps/web/src/app/features/profile/profile-oauth-grants-panel.component.spec.ts`, `apps/web/src/app/features/admin/admin-page.component.spec.ts`, `apps/web/src/app/shared/backend-wake-overlay.component.spec.ts`, `apps/web/src/app/shared/connectivity-pill.component.spec.ts`, `apps/web/src/app/app.spec.ts`, `apps/web/src/app/state/stores-crud.spec.ts`, `apps/web/src/app/state/stores-guards.spec.ts`

---

## Coverage Summary

- **Total Scenarios**: `54` (`T-01`..`T-54`)
- **`[COVERED]`**: `44` (full) + `5` (partial: `T-26`, `T-37`, `T-38`, `T-39`, `T-44`)
- **`[MISSING TEST]`**: `5` (`T-15`, `T-16`, `T-17`, `T-20`, `T-29`, plus partial gaps noted above)
- **`[DEFERRED — Follow-Up Bug]`**: `0`

---

## 1. Happy Path

### `T-01` — DEV bypass login, default preferences, and profile update
- **Linked Rules**: `R-02, R-03, R-04, R-08, R-09`
- **Status**: `[COVERED]` (`apps/api/tests/test_auth.py` :: `test_dev_auth_profile_and_update`)
- **Given** `APP_ENV="DEV"` and `DEV_USER_ID="dev-test-user"`
- **When** the caller sends `GET /api/v1/me` with `Authorization: Bearer dev-test-user` and then `PATCH /api/v1/me` with `{"display_name": "Clement", "home_country_code": "tw"}`
- **Then** the user auto-provisions with `TW` / `TWD`, and `PATCH /api/v1/me` persists `"Clement"` and uppercases `home_country_code` to `"TW"`.

### `T-02` — Firebase bootstrap role assignment (`OWNER`, `FRIEND`, `USER`)
- **Linked Rules**: `R-03, R-08`
- **Status**: `[COVERED]` (`apps/api/tests/test_admin_and_invites.py` :: `test_invite_only_gate_redemption_and_reuse_protection`, `test_rbac_hierarchy_suspension_pat_revocation_and_owner_delete`)
- **Given** `APP_ENV="PROD"` with `ADMIN_EMAILS="billlcj104@gmail.com"` and `ALLOWED_EMAILS="friend@example.test"`
- **When** callers with emails in `ADMIN_EMAILS`, `ALLOWED_EMAILS`, and unlisted emails call `GET /api/v1/me`
- **Then** they provision with roles `OWNER`, `FRIEND`, and `USER` respectively and receive HTTP `200` on `/api/v1/me`.

### `T-03` — PAT minting, authentication, listing, and owner revocation
- **Linked Rules**: `R-10, R-11, R-12`
- **Status**: `[COVERED]` (`apps/api/tests/test_auth.py` :: `test_pat_lifecycle_and_restrictions`, `test_pat_listing_order_validation_and_idempotent_delete`)
- **Given** an authenticated human member (`DEV` or Firebase)
- **When** the caller creates a PAT via `POST /api/v1/tokens`, lists tokens via `GET /api/v1/tokens`, calls `GET /api/v1/me` using `Bearer tp_pat_...`, and revokes via `DELETE /api/v1/tokens/{token_id}`
- **Then** creation returns `201` with `plaintext_token` starting with `tp_pat_`, listing returns `200` ordered `created_at DESC` without `token_hash`, `/api/v1/me` succeeds with `200`, revocation returns `204`, and subsequent calls with that PAT return `401`.

### `T-04` — PAT scope enforcement across REST utilities and Remote MCP
- **Linked Rules**: `R-06, R-11`
- **Status**: `[COVERED]` (`apps/api/tests/test_auth.py` :: `test_auxiliary_endpoints_enforce_pat_scopes`; `apps/api/tests/test_mcp_and_llms.py` :: `test_mcp_places_tools_serialize_dataclasses_and_enforce_pat_scopes`)
- **Given** a PAT minted with only `["trips:read"]`
- **When** it calls `trips:read` REST/MCP endpoints vs `trips:write`, `expenses:read`, `expenses:write`, or `stats:read` endpoints/tools
- **Then** `trips:read` operations pass scope checks, restricted REST endpoints return HTTP `403`, and restricted MCP tools return JSON-RPC error `-32003`.

### `T-05` — Invite code generation and redemption unlocks member access
- **Linked Rules**: `R-13, R-14, R-15`
- **Status**: `[COVERED]` (`apps/api/tests/test_admin_and_invites.py` :: `test_invite_only_gate_redemption_and_reuse_protection`)
- **Given** an `OWNER` generates an invite code via `POST /api/v1/admin/invites` (`TP-XXXX-YYYY`, `status: "available"`)
- **When** an uninvited `USER` calls `POST /api/v1/invites/redeem` with trimmed lowercase code
- **Then** the user promotes to `FRIEND`, `GET /api/v1/trips` succeeds (`200`), and `GET /api/v1/admin/invites` marks the code `status: "used"` with `used_by_email`.

### `T-06` — Admin user directory, role updates, bulk PAT revocation, and `OWNER` delete
- **Linked Rules**: `R-16, R-17, R-18, R-19`
- **Status**: `[COVERED]` (`apps/api/tests/test_admin_and_invites.py` :: `test_rbac_hierarchy_suspension_pat_revocation_and_owner_delete`)
- **Given** `OWNER`, `ADMIN`, `FRIEND` (with a trip and PAT), and `USER` accounts
- **When** `OWNER` promotes `ADMIN`, `ADMIN` approves `USER -> FRIEND`, `OWNER` filters `GET /api/v1/admin/users?q=friend`, revokes user PATs via `POST /revoke-tokens`, and deletes the user via `DELETE /api/v1/admin/users/{id}`
- **Then** `list_users` reports accurate `trip_count` and `active_token_count`, `revoke-tokens` returns `{"revoked_count": 1}` invalidating the PAT (`401`), and `OWNER` delete cascades trips/days/options cleanly (`204`).

### `T-07` — System broadcast announcement publish, rebroadcast, and turn-off
- **Linked Rules**: `R-20, R-21`
- **Status**: `[COVERED]` (`apps/api/tests/test_admin_and_invites.py` :: `test_admin_system_announcement_lifecycle_and_rbac`)
- **Given** an `OWNER` session and a `FRIEND` session
- **When** `OWNER` publishes `INFO`, sends `PUT` with identical text and `rebroadcast: true`, updates to `ERROR`, and turns `is_active: false`
- **Then** `revision` rotates on rebroadcast and level/message changes, `GET /api/v1/me` reflects active banners, and turning off returns `system_announcement: null` on `/me` while preserving the admin draft message.

### `T-08` — Frontend Firebase provider sign-in caches JWT
- **Linked Rules**: `R-22`
- **Status**: `[COVERED]` (`apps/web/src/app/core/auth/auth-session.service.spec.ts` :: `signs in via injected FIREBASE_AUTH_PROVIDER and stores bearer token`)
- **Given** Firebase config is active and initial `onIdTokenChanged` emits `null`
- **When** `AuthSessionService.signInWithGoogle()` completes
- **Then** `isAuthenticated()` becomes `true`, `userEmail()` updates, and `getBearerToken()` returns the user's ID token.

### `T-09` — Frontend `authInterceptor` attaches Bearer token to protected API URLs
- **Linked Rules**: `R-23`
- **Status**: `[COVERED]` (`apps/web/src/app/core/api/auth.interceptor.spec.ts` :: `attaches Bearer token for relative protected /api/v1/ requests and skips /api/v1/public/`, `attaches Bearer token for configured origin-only apiBaseUrl and skips its public endpoints`, `uses async getFreshBearerToken when Firebase is enabled and skips public or untrusted URLs`)
- **Given** DEV mode or Firebase mode (`getFreshBearerToken`) with relative or configured `apiBaseUrl`
- **When** `HttpClient` requests `/api/v1/trips` vs `/api/v1/public/trips/1`
- **Then** `Authorization: Bearer <token>` is added only to non-public `/api/v1/*` requests.

### `T-10` — Login page showcase, keyboard tablist, and safe `returnUrl` navigation
- **Linked Rules**: `R-25`
- **Status**: `[COVERED]` (`apps/web/src/app/features/auth/login-page.component.spec.ts` :: `shuffles curated multi-country slides without mutating source order`, `renders rotating multi-trip product artifacts without generic AI beacons or stock photos`, `supports arrow-key tablist navigation with roving tabindex on artifact switcher and auth mode tabs`, `redirects to validated internal returnUrl after sign-in and blocks external URLs`)
- **Given** `LoginPageComponent` with `?returnUrl=/s/share-tok-9`
- **When** the user navigates artifact/mode tabs via arrow keys and completes `loginGoogle()`
- **Then** roving `tabindex` / `aria-selected` update and router navigates to `/s/share-tok-9` (falling back to `/trips` for unsafe URLs).

### `T-11` — Invite page manual and pending-link auto-redemption
- **Linked Rules**: `R-25`
- **Status**: `[COVERED]` (`apps/web/src/app/features/auth/invite-page.component.spec.ts` :: `redeems an uppercase invite code and navigates to /trips`, `auto-redeems a pending invite code saved from an invite link`)
- **Given** a `USER` visits `/invite` manually or after `savePendingInviteCode('tp-link-9999')`
- **When** submitting the form or initializing `InvitePageComponent`
- **Then** the code is trimmed/uppercased, `redeemInviteCode` updates `AuthStore.isMember()` to `true`, and router navigates to `['/trips']`.

### `T-12` — Profile page preferences, AI Assistant snippets, and PAT creation panel
- **Linked Rules**: `R-28`
- **Status**: `[COVERED]` (`apps/web/src/app/features/profile/profile-page.component.spec.ts` :: `shows AI Assistant Setup before Access Tokens even with zero active tokens, and switches setup tabs cleanly`, `lists active tokens cleanly with created date instead of internal permission scopes`, `auto-saves travel preferences silently and rolls back with error banner on failure`; `apps/web/src/app/features/profile/profile-api-tokens-panel.component.spec.ts` :: `switches AI setup tabs and emits copy snippet intents with active token when available`, `validates token name, clears draft only on tokenCreatedSeq bump, and emits copy/revoke intents`)
- **Given** `ProfilePageComponent` and `ProfileApiTokensPanelComponent`
- **When** switching MCP/ChatGPT tabs, updating currency/country, validating token name, bumping `tokenCreatedSeq`, and clicking copy/revoke
- **Then** AI setup renders above tokens without leaking scopes, valid preferences auto-save (rolling back on error), and token draft clears only on `tokenCreatedSeq` increment.

### `T-13` — Admin console UI loads users, generates invite batches, and publishes banners
- **Linked Rules**: `R-29`
- **Status**: `[COVERED]` (`apps/web/src/app/features/admin/admin-page.component.spec.ts` :: `loads users and switches cleanly to Invite Codes tab to generate batches`, `switches to System Announcement tab, previews tone, and publishes banner`)
- **Given** an `OWNER` rendering `AdminPageComponent`
- **When** switching between `Users`, `Invite Codes`, and `Announcement` tabs to submit default batch generation (`count=3`) and publish an `ERROR` announcement
- **Then** `createAdminInvites` and `updateAdminAnnouncement` are invoked with trimmed payloads and `AppSystemBannerComponent` live preview reflects the selected tone.

### `T-14` — Shell avatar menu and tiered system banner dismissal persistence
- **Linked Rules**: `R-30`
- **Status**: `[COVERED]` (`apps/web/src/app/app.spec.ts` :: `should open the account avatar menu and show settings and app version`, `should persist dismissal only for INFO banners and keep WARNING/ERROR session-scoped`; `apps/web/src/app/core/utils/system-banner-dismissal.utils.spec.ts` :: `hides INFO banner only when permanent dismissed revision matches current revision`, `ignores localStorage for WARNING and ERROR so refresh/reopen always re-alerts`, `reads and writes permanent dismissal revision safely in localStorage`)
- **Given** `App` shell with `AnnouncementStore` synced
- **When** dismissing an `INFO` banner vs an `ERROR` / `WARNING` banner and simulating store reset/reload
- **Then** `INFO` stays hidden via `localStorage['tripilot:banner_dismissed_info_rev']` until `revision` changes, whereas `WARNING` / `ERROR` reappear after reload.

### `T-45` — Optimistic `authGuard` `0ms` activation from matching `tripilot.swr.me` and background `/me` live verification
- **Linked Rules**: `R-24, R-27`
- **Status**: `[COVERED]` (`apps/web/src/app/core/auth/auth.guard.spec.ts` :: `activates authGuard in 0ms from matching tripilot.swr.me and updates live status & announcement in background (T-45)`)
- **Given** an authenticated session (`DEV` token or Firebase `uid`/`email`) with a matching `localStorage['tripilot.swr.me']` active member snapshot (`FRIEND | ADMIN | OWNER`, `is_active: true`) and an in-flight `GET /api/v1/me`
- **When** `authGuard` evaluates `/trips` or `/trips/:tripId`
- **Then** `authGuard` hydrates `AuthStore.profile` synchronously (`isProfileLiveVerified === false`), returns `true` immediately (`0ms`) without awaiting `GET /api/v1/me`, and updates `isProfileLiveVerified === true`, refreshes `tripilot.swr.me`, and syncs `AnnouncementStore` once background `/api/v1/me` resolves (`200`).

---

## 2. Edge Cases

### `T-15` — Upward-only bootstrap promotion and concurrent first-login `IntegrityError` recovery
- **Linked Rules**: `R-03, R-04`
- **Status**: `[MISSING TEST]`
- **Given** an existing `USER` row later added to `ALLOWED_EMAILS` / `ADMIN_EMAILS`, or two parallel requests arriving for an unprovisioned `firebase_uid`
- **When** user provisioning/sync executes
- **Then** the existing `USER` promotes upward (`FRIEND` or `OWNER`), and the concurrent insert handles `IntegrityError` by rolling back and returning the committed row.

### `T-16` — Removing an email from `ADMIN_EMAILS` leaves DB `OWNER` permanent
- **Linked Rules**: `R-03, R-17`
- **Status**: `[MISSING TEST]`
- **Given** a user previously bootstrapped as `OWNER` via `ADMIN_EMAILS` whose email is subsequently removed from `ADMIN_EMAILS`
- **When** the user logs in again or another `OWNER` attempts `PATCH /api/v1/admin/users/{id}` to demote them
- **Then** the user retains `role="OWNER"` on re-login and the Admin API rejects demotion with `403` (`"Cannot modify an OWNER account"`) (Known Limitation).

### `T-17` — Login and PAT usage timestamp write throttling
- **Linked Rules**: `R-04, R-11`
- **Status**: `[MISSING TEST]`
- **Given** an authenticated user with `last_login_at` within `900s` and a PAT with `last_used_at` within `300s`
- **When** repeated authenticated requests arrive before vs after each interval elapses
- **Then** DB commits are skipped inside the throttle window and updated once the window expires.

### `T-18` — `PATCH /api/v1/me` explicit `null` handling and ISO code validation
- **Linked Rules**: `R-09`
- **Status**: `[COVERED]` (`apps/api/tests/test_auth.py` :: `test_profile_update_null_rejection_iso_validation_and_display_name_strip`)
- **Given** an authenticated `FRIEND`
- **When** `PATCH /api/v1/me` sends `{"display_name": "  Clement Lin  "}`, `{"display_name": null}`, `{"display_name": "   "}`, `{"home_country_code": null}`, `{"home_currency": null}`, or non-alpha ISO codes
- **Then** non-null `display_name` is stripped, `{"display_name": null}` clears to `None` (`200`), and whitespace-only `display_name`, explicit `null` on non-nullable fields, and non-alpha ISO codes fail validation with `422`.

### `T-19` — PAT creation with custom expiry/subset scopes, whitespace name rejection, and idempotent delete
- **Linked Rules**: `R-10, R-12`
- **Status**: `[COVERED]` (`apps/api/tests/test_auth.py` :: `test_pat_listing_order_validation_and_idempotent_delete`)
- **Given** an authenticated human member
- **When** `POST /api/v1/tokens` receives `name: "   "` or padded `name` with duplicate `scopes` and `expires_at`, and `DELETE /api/v1/tokens/{id}` is called twice
- **Then** whitespace-only `name` is rejected with `422`, valid names are stripped, duplicate scopes deduplicate preserving order, and repeated `DELETE` returns `204` idempotently while updating `revoked_at` (Known Limitation).

### `T-20` — Invite batch bounds, revoking expired invites, and member re-redemption
- **Linked Rules**: `R-14, R-15`
- **Status**: `[MISSING TEST]`
- **Given** `OWNER` and `FRIEND` sessions
- **When** `POST /api/v1/admin/invites` requests `count=20` vs `count=21` (`422`) and `expires_in_days=366` (`422`), `DELETE /admin/invites/{expired_id}` runs on an expired invite, and `FRIEND` calls `POST /invites/redeem`
- **Then** boundary validation enforces `1..20` and `1..365`, expired invite becomes `revoked` (`204`, Intentional As-Is), and `FRIEND` receives `400` (`"Account already has member access"`).

### `T-21` — Admin user directory sorting, role filter, pagination, and expired PAT count
- **Linked Rules**: `R-16, R-28`
- **Status**: `[COVERED]` (`apps/api/tests/test_admin_and_invites.py` :: `test_admin_user_directory_sort_filter_page_and_expired_pat_exclusion`; `apps/web/src/app/features/profile/profile-page.component.spec.ts` :: `excludes expired and revoked PATs from activeTokens while keeping permanent and future-expiring tokens`)
- **Given** multiple users across all 4 roles and a user owning permanent, future-expiring, expired, and revoked PATs
- **When** `GET /api/v1/admin/users` filters by `role`, sorts by `role`/`last_login_at`, and paginates with `skip`/`limit` (and `/profile` computes `activeTokens`)
- **Then** `sort_by=role&order=asc` orders `OWNER -> ADMIN -> FRIEND -> USER`, `skip`/`limit` slice results, and both backend `active_token_count` and frontend `activeTokens` exclude expired and revoked PATs.

### `T-22` — Suspending a user atomically revokes active PATs and OAuth grants/tokens without resurrecting them on reactivation
- **Linked Rules**: `R-18`
- **Status**: `[COVERED]` (`apps/api/tests/test_admin_and_invites.py` :: `test_rbac_hierarchy_suspension_pat_revocation_and_owner_delete`; `apps/api/tests/test_oauth.py` :: `test_suspend_user_revokes_oauth_and_pat_and_reactivation_does_not_resurrect`, `test_consent_deny_user_grants_and_admin_revoke_and_delete_user`)
- **Given** a `FRIEND` with an active PAT (`tp_pat_*`) and an active OAuth grant/access token (`tp_oat_*`)
- **When** an `ADMIN` / `OWNER` sets `is_active: false` and later `is_active: true`
- **Then** suspension atomically revokes all active PATs and OAuth grants/tokens in the same transaction (prior PAT and OAuth tokens fail with `401`, while Firebase login fails with `403` while suspended); upon reactivation (`is_active: true`), Firebase login succeeds again while previously revoked PATs and OAuth tokens remain `401` (not resurrected), and newly minted PATs can still be explicitly revoked via `POST /revoke-tokens`.

### `T-23` — Offline PWA read-only continuity, online JWT recovery, and offline sign-out
- **Linked Rules**: `R-22`
- **Status**: `[COVERED]` (`apps/web/src/app/core/auth/auth-session.service.spec.ts` :: `keeps persisted user authenticated in offline read-only mode when Firebase provider connect fails and allows authGuard`, `recovers real Firebase ID token on online event and clears offline session when signed out`, `preserves offline session when onIdTokenChanged user.getIdToken rejects while offline`, `clears persisted offline session when signing out offline without Firebase auth handle`)
- **Given** `navigator.onLine === false` with a persisted `tripilot.offlineSession` snapshot or failing `getIdToken()`
- **When** Firebase initializes offline, later receives `'online'` + `onIdTokenChanged(user)`, receives `onIdTokenChanged(null)`, or `signOut()` runs offline
- **Then** `isOfflineSession()` enables `authGuard` read-only access while offline, upgrades to live JWT on recovery, and purges `tripilot.offlineSession` on sign-out or revocation.

### `T-24` — `AuthStore` request coalescing and epoch/sequence guards across `reset()`
- **Linked Rules**: `R-27`
- **Status**: `[COVERED]` (`apps/web/src/app/state/stores-guards.spec.ts` :: `AuthStore suppresses stale ensureProfileLoaded across reset() without clearing newer inflight request`, `AuthStore suppresses stale mutations after reset() and extracts API error detail in createToken`)
- **Given** in-flight `ensureProfileLoaded()`, `loadProfile()`, `loadTokens()`, `createToken()`, `updateProfile()`, `redeemInviteCode()`, and `revokeToken()` promises
- **When** `AuthStore.reset()` executes mid-flight and a new session starts
- **Then** stale resolutions/rejections are ignored, concurrent `ensureProfileLoaded()` calls in the new session coalesce, and API `detail` errors surface cleanly.

### `T-25` — `AuthStore` suspension detection parity across `ensureProfileLoaded()` and `loadProfile()`
- **Linked Rules**: `R-27`
- **Status**: `[COVERED]` (`apps/web/src/app/state/stores-guards.spec.ts` :: `AuthStore detects 403 suspended consistently across ensureProfileLoaded() and loadProfile()`)
- **Given** `GET /api/v1/me` rejects with HTTP `403` `{"detail": "Account has been suspended"}`
- **When** `ensureProfileLoaded()` vs `loadProfile()` runs
- **Then** both methods clear `profile` to `null` and set `suspended: true` (while non-suspension `403` responses leave `suspended` as `false`).

### `T-26` — `AdminStore` sequence guards, `pendingMutations` counter, and invite filter
- **Linked Rules**: `R-29`
- **Status**: `[COVERED]` (search sequence guard only: `apps/web/src/app/state/stores-crud.spec.ts` :: `AdminStore discards stale out-of-order search responses via _runtime.usersSeq`; `pendingMutations`, `filteredInvites`, and `deleteUser` dual refresh `[MISSING TEST]`)
- **Given** `AdminStore` with overlapping search queries or overlapping mutations (`updateUserRole` + `revokeInvite`) and mixed-status invites
- **When** responses arrive out of order or `setInviteFilter('expired')` is applied
- **Then** stale queries are discarded, `mutating()` stays `true` until `pendingMutations === 0`, and `filteredInvites()` emits matching items.

### `T-27` — Profile theme switcher, regional maps modal, one-time PAT clear on leave, and revocation confirm execution
- **Linked Rules**: `R-28`
- **Status**: `[COVERED]` (`apps/web/src/app/features/profile/profile-page.component.spec.ts` :: `switches appearance theme via the 3-segment control with aria-pressed and arrow navigation`, `switches navigation map preference via segmented control and opens supported regions modal`, `clears one-time lastCreatedToken on destroy when leaving /profile and executes PAT revocation via confirm modal`)
- **Given** `ProfilePageComponent` displaying active tokens and a newly minted one-time token
- **When** the user clicks `Revoke` and confirms in `AppConfirmModalComponent`, switches theme / regional map preferences, and navigates away from `/profile` (destroying `ProfilePageComponent`)
- **Then** `authStore.revokeToken` executes, `localStorage` preferences persist, and `authStore.clearLastCreatedToken()` clears `lastCreatedToken` on component destroy so the one-time secret never lingers across SPA route changes.

### `T-28` — `SessionCleanupService` clears cache, resets connectivity/wake services and 7 root stores, and navigates to `/login`
- **Linked Rules**: `R-26`
- **Status**: `[COVERED]` (`apps/web/src/app/core/auth/auth.guard.spec.ts` :: `SessionCleanupService clears SWR/FX cache, resets connectivity/wake and all 7 root stores, and navigates to /login (T-28)`)
- **Given** populated `OfflineCacheService` entries (including `tripilot.swr.me`), active `ConnectivityService` / `BackendWakeService` state, and hydrated `AnnouncementStore`, `AuthStore`, `ChecklistStore`, `TripStore`, `ItineraryStore`, `ExpenseStore`, and `StatsStore`
- **When** `SessionCleanupService.signOutAndRedirect()` runs
- **Then** `AuthSessionService.signOut()` completes, `tripilot.swr.*` and `tripilot.fxRate.*` keys are cleared (while `tripilot:banner_dismissed_info_rev` persists as a Known Limitation), `ConnectivityService` and `BackendWakeService` reset, all 7 stores reset, and router navigates to `/login`.

### `T-29` — `LoginPageComponent` email auth, error code mapping, and `<4`-char invite fallback
- **Linked Rules**: `R-25`
- **Status**: `[MISSING TEST]`
- **Given** `LoginPageComponent` in Firebase mode
- **When** submitting invalid/short passwords, encountering `auth/invalid-credential` / `auth/email-already-in-use` / `auth/weak-password` / `auth/popup-closed-by-user`, or opening `/login?invite=ab` with a prior pending invite in `sessionStorage`
- **Then** short passwords do not submit, Firebase error codes map to localized i18n copy, and `<4`-char `?invite` falls back to `readPendingInviteCode()` (Known Limitation).

### `T-46` — Pre-timer `authInterceptor` ordering, `15s` client timeout, `>= 4s` read `slow-syncing` pill vs `>= 2s` write-only wake overlay
- **Linked Rules**: `R-23, R-32`
- **Status**: `[COVERED]` (`apps/web/src/app/core/network/connectivity.service.spec.ts` :: `excludes Firebase token refresh latency from read slow-sync and write wake timers (T-46)`, `routes >= 2,000ms writes to BackendWakeService and aborts hung requests at 15,000ms with server-unreachable (T-46)`; `apps/web/src/app/core/network/backend-wake.service.spec.ts` :: `never shows the wake overlay for write mutations finishing under 2,000ms (T-46)`, `shows the wake overlay at 2,000ms on slow writes (even right after a warm response) and holds for 650ms (T-46)`, `does not trigger while offline (T-46)`)
- **Given** `withInterceptors([authInterceptor, backendWakeInterceptor])` and online Tripilot `/api/v1/*` requests
- **When** (a) Firebase `getFreshBearerToken()` takes `3,000 ms` before a fast `GET` completes; (b) an online `GET` stays in flight `>= 4,000 ms`; (c) an online write (`POST`/`PUT`/`PATCH`/`DELETE`) stays in flight `>= 2,000 ms` (regardless of time since last response); or (d) any `/api/v1/*` request hangs past `15,000 ms`
- **Then** (a) token refresh latency does not count toward API timeout or wake timers; (b) `GET`/`HEAD` never activates `BackendWakeService.isWaking` (`AppBackendWakeOverlayComponent`) and sets `ConnectivityService.isSlowSyncing === true` at `4,000 ms` until settled; (c) write mutations activate `BackendWakeService.isWaking === true` at `2,000 ms` with `650 ms` minimum display; and (d) hung `/api/v1/*` requests abort at `15,000 ms` with `TimeoutError`.

### `T-47` — Tri-state `AppConnectivityPillComponent` priority, Zero-CLS shell visibility, and manual/foreground/online/passive recovery
- **Linked Rules**: `R-30, R-32`
- **Status**: `[COVERED]` (`apps/web/src/app/core/network/connectivity.service.spec.ts` :: `distinguishes FastAPI application 503 (FX outage) from gateway 503 / transport status 0 (T-47, T-30)`, `enforces pillState priority and runs coalesced recovery on manual retry, visibilitychange cooldown, online, and passive recovery (T-47)`; `apps/web/src/app/shared/connectivity-pill.component.spec.ts` :: `renders nothing when healthy and switches across offline, server-unreachable, and slow-syncing states (T-47)`; `apps/web/src/app/app.spec.ts` :: `should render Zero-CLS floating connectivity pill across offline, server-unreachable, and slow-syncing states without legacy .offline-bar (T-47)`)
- **Given** `App` workspace shell (`!hideAppChrome()`, legacy `.offline-bar` removed) vs hidden-chrome routes (`/login`, `/invite`, `/s/:token`), and `ConnectivityService`
- **When** `device-offline`, `server-unreachable` (`status === 0`, `TimeoutError`, or non-application gateway `502..504`), and `slow-syncing` overlap, or when `[Retry]`, `document.visibilitychange === 'visible'` (respecting `1,000 ms` cooldown and in-flight coalescing), `window 'online'`, or a passive `2xx`/`4xx`/FastAPI-application response occurs
- **Then** `AppConnectivityPillComponent` renders fixed Zero-CLS status (`role="status"`, `aria-live="polite"`) strictly in priority `device-offline > server-unreachable (with Retry CTA) > slow-syncing > healthy (hidden)` on workspace routes only, FastAPI application `502`/`503` responses carrying `X-Request-ID` + JSON `{ detail }` do not trigger `server-unreachable`, and recovery dispatches `AuthStore` `/me` liveness probe + cached store reloads to clear `isServerUnreachable`.

---

## 3. Failure & Security

### `T-30` — Fail-closed `Settings`, wildcard CORS rejection, and `SecretStr` masking
- **Linked Rules**: `R-01`
- **Status**: `[COVERED]` (`apps/api/tests/test_ops_security.py` :: `test_settings_fail_closed_cors_app_env_and_secret_masking`, `test_blank_rate_limit_enabled_env_defaults_cleanly`)
- **Given** missing/blank `APP_ENV`, wildcard `CORS_ORIGINS="*"` or `"https://a.test, *"`, or populated `GOOGLE_PLACES_API_KEY`
- **When** `Settings` initializes
- **Then** `app_env` defaults to `"PROD"`, wildcard CORS raises `ValidationError`, blank `RATE_LIMIT_ENABLED` yields `None`, and secrets do not appear in `repr(settings)`.

### `T-31` — Missing Bearer token (`401`) and `DEV` bypass rejection in `PROD`
- **Linked Rules**: `R-02`
- **Status**: `[COVERED]` (`apps/api/tests/test_auth.py` :: `test_missing_token_returns_401`, `test_prod_rejects_dev_bypass_bad_jwt_and_invalid_pats`)
- **Given** an unauthenticated request or a request carrying `DEV_USER_ID` while `APP_ENV="PROD"`
- **When** calling `GET /api/v1/me`
- **Then** missing header returns `401` (`"Missing bearer token"`) and `DEV` token falls through to Firebase verification and returns `401` (`"Invalid authentication token"`).

### `T-32` — Invalid/expired Firebase JWT and missing `uid` claim rejection
- **Linked Rules**: `R-02`
- **Status**: `[COVERED]` (`apps/api/tests/test_auth.py` :: `test_prod_rejects_dev_bypass_bad_jwt_and_invalid_pats`)
- **Given** `APP_ENV="PROD"` with `verify_id_token` raising an exception or returning `{}` without `uid`
- **When** calling `GET /api/v1/me`
- **Then** invalid JWT returns `401` (`"Invalid authentication token"`) and missing `uid` returns `401` (`"Malformed Firebase token"`).

### `T-33` — Revoked, expired, unknown, and orphan PAT rejection
- **Linked Rules**: `R-02, R-11`
- **Status**: `[COVERED]` (`apps/api/tests/test_auth.py` :: `test_pat_lifecycle_and_restrictions`, `test_prod_rejects_dev_bypass_bad_jwt_and_invalid_pats`)
- **Given** a `tp_pat_*` token that is revoked, past `expires_at`, unknown, or orphaned
- **When** calling any protected endpoint
- **Then** expired PATs return `401` (`"API token has expired"`), revoked/unknown PATs return `401` (`"Invalid or revoked API token"`), and orphan PATs return `401` (`"Token owner not found"`).

### `T-34` — PAT blocked on human-only endpoints, invalid/empty scopes (`422`), and cross-user revoke (`404`)
- **Linked Rules**: `R-06, R-10, R-12`
- **Status**: `[COVERED]` (`apps/api/tests/test_auth.py` :: `test_pat_lifecycle_and_restrictions`, `test_pat_listing_order_validation_and_idempotent_delete`; `apps/api/tests/test_admin_and_invites.py` :: `test_rbac_hierarchy_suspension_pat_revocation_and_owner_delete`)
- **Given** a valid PAT session and a second member user
- **When** the PAT calls `PATCH /me`, `/tokens*`, `/invites/redeem`, or `/admin/*`; or a human posts `scopes: []` / `["admin:all"]` or deletes another user's `token_id`
- **Then** PAT human-only calls return `403`, invalid/empty scopes return `422`, and unowned token deletion returns `404`.

### `T-35` — Uninvited `USER` blocked on member/MCP/Admin endpoints and suspended user blocked across Firebase & PAT without DB mutation
- **Linked Rules**: `R-05, R-06`
- **Status**: `[COVERED]` (`apps/api/tests/test_auth.py` :: `test_prod_rejects_dev_bypass_bad_jwt_and_invalid_pats`; `apps/api/tests/test_admin_and_invites.py` :: `test_invite_only_gate_redemption_and_reuse_protection`, `test_rbac_hierarchy_suspension_pat_revocation_and_owner_delete`; `apps/api/tests/test_ops_security.py` :: `test_rate_limit_and_admin_exemption_across_firebase_and_pat`)
- **Given** an uninvited `USER` and a suspended account (`is_active=False`) holding a PAT or signing in via Firebase
- **When** they call `/trips`, `/tokens`, `/places/search`, `/mcp`, `/admin/*`, or `/me`
- **Then** `USER` receives `403` everywhere except `/me` (`200`) and `/invites/redeem`, while the suspended user receives `403` on `/me` and `/trips` via both Firebase and PAT without persisting any `email`, `role`, or `last_login_at` updates.

### `T-36` — Rate limiting on `/invites/redeem` and `ADMIN_EMAILS` exemption across Firebase & PAT
- **Linked Rules**: `R-07, R-14`
- **Status**: `[COVERED]` (`apps/api/tests/test_admin_and_invites.py` :: `test_expired_revoked_and_rate_limited_invite_redemption`; `apps/api/tests/test_ops_security.py` :: `test_rate_limit_and_admin_exemption_across_firebase_and_pat`)
- **Given** `rate_limit_enabled=True` in `PROD`
- **When** a `USER` exceeds `10/min` on `POST /api/v1/invites/redeem` or a `FRIEND` exceeds `rate_limit_places_per_min`, while an `ADMIN_EMAILS` user calls via Firebase and PAT
- **Then** non-admin users receive `429` with `Retry-After >= 1`, whereas `ADMIN_EMAILS` Firebase and PAT callers remain exempt.

### `T-37` — Invalid, reused, revoked, and expired invite rejection
- **Linked Rules**: `R-14, R-15`
- **Status**: `[COVERED]` (redeem errors: `apps/api/tests/test_admin_and_invites.py` :: `test_invite_only_gate_redemption_and_reuse_protection`, `test_expired_revoked_and_rate_limited_invite_redemption`; revoking used `400` or missing `404` invite `[MISSING TEST]`)
- **Given** unknown, used, revoked, and expired invite codes
- **When** a `USER` attempts redemption or an admin attempts `DELETE /admin/invites/{id}` on a used or non-existent invite
- **Then** unknown invite returns `404`, used/revoked/expired redeem returns `400`, and revoking used (`400`) or missing (`404`) invite fails cleanly.

### `T-38` — Admin RBAC hierarchy boundary rejections
- **Linked Rules**: `R-17, R-18, R-19`
- **Status**: `[COVERED]` (partial: `apps/api/tests/test_admin_and_invites.py` :: `test_rbac_hierarchy_suspension_pat_revocation_and_owner_delete`; self-modification `400`, `role="OWNER"` `400`, `ADMIN` modifying/revoking another `ADMIN` `403` `[MISSING TEST]`)
- **Given** `OWNER` and `ADMIN` actors
- **When** an admin attempts self-update/revoke/delete, assigns `role="OWNER"`, `ADMIN` modifies/grants `ADMIN` or modifies `OWNER`, or `ADMIN` calls `DELETE /admin/users/{id}`
- **Then** self and `role="OWNER"` return `400` while privilege violations return `403`.

### `T-39` — Announcement validation rejects active blank message and `> 280` chars
- **Linked Rules**: `R-20`
- **Status**: `[COVERED]` (blank message: `apps/api/tests/test_admin_and_invites.py` :: `test_admin_system_announcement_lifecycle_and_rbac`; `> 280` chars `[MISSING TEST]`)
- **Given** an `OWNER` calling `PUT /api/v1/admin/announcement`
- **When** `is_active: true` with whitespace-only `message` or `len(message.strip()) > 280`
- **Then** Pydantic validation rejects both with HTTP `422`.

### `T-40` — Private endpoint `Cache-Control: no-store` and `/gpt-openapi.json` exclusion
- **Linked Rules**: `R-31`
- **Status**: `[COVERED]` (`apps/api/tests/test_ops_security.py` :: `test_api_edge_security_headers_and_cors_allowlist`; `apps/api/tests/test_mcp_and_llms.py` :: `test_remote_mcp_lifecycle_and_tool_calls`, `test_gpt_openapi_schema_is_public_curated_and_within_chatgpt_limits`)
- **Given** requests to `/api/v1/*` (non-public), `/mcp`, and `GET /gpt-openapi.json`
- **When** responses are returned
- **Then** private/MCP responses include `Cache-Control: no-store`, `Permissions-Policy: geolocation=(), microphone=(), camera=()`, and CSP/frame headers, and `/gpt-openapi.json` omits `/api/v1/{admin,invites,me,tokens}` paths and their schemas.

### `T-41` — `authInterceptor` blocks untrusted origins, credentials, and path traversal
- **Linked Rules**: `R-23`
- **Status**: `[COVERED]` (`apps/web/src/app/core/api/auth.interceptor.spec.ts` :: `supports configured apiBaseUrl with a base path and rejects paths outside that prefix`, `never attaches Bearer token to lookalike, external, or protocol-relative hosts`, `never attaches Bearer token to path-traversal or percent-encoded dot-segment URLs`)
- **Given** `window.__TRIPILOT_CONFIG__.apiBaseUrl` configured
- **When** requests target lookalike hosts, external origins, wrong base paths, `//evil.example`, `/api/v1/public/../me`, or `/api/v1/%2e%2e/me`
- **Then** `authInterceptor` never attaches an `Authorization` header.

### `T-42` — `resolveSafeReturnUrl` blocks open redirects and `/login` loops
- **Linked Rules**: `R-25`
- **Status**: `[COVERED]` (`apps/web/src/app/core/auth/return-url.utils.spec.ts` :: `rejects external URLs, protocol-relative paths, backslashes, and control chars`, `falls back for empty values or /login loop targets`)
- **Given** untrusted `returnUrl` values (`https://`, `//`, `/\`, `javascript:`, `\r\n`, `/login?returnUrl=...`)
- **When** `resolveSafeReturnUrl` evaluates them
- **Then** all unsafe or looping targets resolve to `'/trips'`.

### `T-43` — Frontend `authGuard`, `inviteGuard`, and `adminGuard` access matrix
- **Linked Rules**: `R-24`
- **Status**: `[COVERED]` (`apps/web/src/app/core/auth/auth.guard.spec.ts` :: `redirects unauthenticated callers to /login and preserves safe non-default returnUrl`, `fails closed to /login on online non-403 getMe() failures and restricts fallback to offline mode`, `routes USER and 403-suspended accounts to /invite on member/admin routes and allows /invite`, `enforces FRIEND, ADMIN, and OWNER RBAC across authGuard, inviteGuard, and adminGuard`; `apps/web/src/app/core/auth/auth-session.service.spec.ts` :: `redirects to /login when offline cold-start has no persisted offline session`)
- **Given** unauthenticated, online failed `/me` (`401`/`500`), offline failed `/me`, `USER`, suspended, `FRIEND`, and `ADMIN`/`OWNER` sessions
- **When** activating `/trips`, `/trips/:tripId`, `/invite`, and `/admin` routes
- **Then** unauthenticated and online non-403 `/me` failures fail closed to `/login` (forwarding safe `?returnUrl=` on non-default paths), offline `/me` failures preserve PWA read-only continuity on `authGuard`, `USER`/suspended redirect to `/invite` on `/trips` & `/admin` and pass `/invite`, `FRIEND` redirects to `/trips` on `/invite` & `/admin`, and `ADMIN`/`OWNER` pass `/admin`.

### `T-44` — `AdminUsersPanelComponent` RBAC action visibility and confirmation modals
- **Linked Rules**: `R-29`
- **Status**: `[COVERED]` (self-OWNER select hiding only: `apps/web/src/app/features/admin/admin-page.component.spec.ts` :: `loads users and switches cleanly to Invite Codes tab to generate batches`; `ADMIN` vs `OWNER` row actions and suspend/reactivate/revokeTokens/deleteUser/revokeInvite modals `[MISSING TEST]`)
- **Given** `AdminPageComponent` rendered as an `ADMIN` vs `OWNER`
- **When** viewing `self`, `OWNER`, `ADMIN`, `FRIEND`, and `USER` rows and clicking `Suspend`, `Revoke Tokens`, `Delete`, or `Revoke Invite`
- **Then** controls hide for `self`, `OWNER`, and `ADMIN` (when actor is `ADMIN`), `Delete` renders only for `OWNER`, and destructive actions require `AppConfirmModalComponent` confirmation.

### `T-48` — UID-first `tripilot.swr.me` isolation, strict `adminGuard`/`inviteGuard` live verification, and background/recovery `401`/`403`/demotion revocation
- **Linked Rules**: `R-22, R-24, R-27, R-32`
- **Status**: `[COVERED]` (`apps/web/src/app/core/auth/auth.guard.spec.ts` :: `routes USER and 403-suspended accounts to /invite on member/admin routes without caching them (T-48)`, `isolates tripilot.swr.me by sessionIdentityKey, keeps adminGuard/inviteGuard strict, and revokes on background 401/403/USER while tolerating network/503 outages (T-48)`; `apps/web/src/app/core/auth/auth-session.service.spec.ts` :: `prefers firebase-uid:<uid> over non-unique email in sessionIdentityKey and persists uid in offline session (T-48)`)
- **Given** a cached `localStorage['tripilot.swr.me']` active member entry
- **When** (a) a different Firebase `uid` (even sharing the same email) or different `DEV` token signs in; (b) `adminGuard` or `inviteGuard` runs while only unverified optimistic `tripilot.swr.me` is hydrated; or (c) background or `ConnectivityService` recovery `GET /api/v1/me` on a workspace route returns `401`, `403` suspended, or `200` (`role === 'USER' || !is_active`) vs `status === 0` / `TimeoutError` / `503`
- **Then** (a) mismatched `sessionIdentityKey` ignores `tripilot.swr.me` and never caches `USER` or suspended profiles; (b) `adminGuard` and `inviteGuard` await live `ensureProfileLoaded()` rather than trusting unverified cache (clearing `profile: null, isProfileLiveVerified: false` on `401`); and (c) workspace background/recovery `401` evicts `tripilot.swr.me`, clears `AuthStore.profile`, and redirects to `/login` (preserving safe `?returnUrl=`), `403` suspended or `USER`/`!is_active` evicts `tripilot.swr.me` and redirects to `/invite`, while transport/timeout/`5xx` failures retain cached workspace UI without navigating away.

### `T-49` — OAuth bearer verification (`tp_oat_*`), `tp_ort_*` bearer rejection, scope enforcement, and `require_human_auth` isolation
- **Linked Rules**: `R-02, R-05, R-06, R-33`
- **Status**: `[COVERED]` (`apps/api/tests/test_oauth.py` :: `test_end_to_end_pkce_mcp_scopes_and_privilege_isolation`, `test_expired_auth_request_code_access_token_and_content_type`)
- **Given** a valid OAuth access token (`tp_oat_*`) with narrowed scopes, an expired `tp_oat_*`, and a refresh token (`tp_ort_*`)
- **When** callers invoke permitted/disallowed MCP/REST scopes, human-only routes (`PATCH /api/v1/me`, `/api/v1/tokens`, `/api/v1/oauth/grants`, `/api/v1/invites/redeem`, `/api/v1/admin/*`), or pass `tp_ort_*` as `Authorization: Bearer`
- **Then** valid `tp_oat_*` authorizes permitted scopes and enforces missing scopes (`403` / JSON-RPC `-32003`), every `require_human_auth` / admin route rejects `AuthMethod.OAUTH` with `403`, and both expired `tp_oat_*` and bearer `tp_ort_*` fail with `401`.

### `T-50` — Interactive OAuth consent preview/decision, deny callback, single-use `410`, and user grant management
- **Linked Rules**: `R-34`
- **Status**: `[COVERED]` (`apps/api/tests/test_oauth.py` :: `test_consent_deny_user_grants_and_admin_revoke_and_delete_user`, `test_expired_auth_request_code_access_token_and_content_type`)
- **Given** pending `oauth_auth_requests` tickets and an authenticated human member
- **When** the user previews (`GET /api/v1/oauth/authorize/preview`), approves trimmed scopes or denies (`POST /api/v1/oauth/authorize/decision`), replays a consumed/expired ticket, lists grants (`GET /api/v1/oauth/grants`), and revokes an owned vs unowned grant (`DELETE /api/v1/oauth/grants/{id}`)
- **Then** deny returns `error=access_denied` with `iss` + `state`, consumed or expired tickets return `410`, user grant listing returns newest-first grants with `client_name`, owner revocation returns `204` invalidating tokens (`401`), and cross-user revocation returns `404`.

### `T-51` — Admin static OAuth client CRUD, deactivation revocation, and `revoke-tokens` / `OWNER` delete OAuth cleanup
- **Linked Rules**: `R-18, R-19, R-34`
- **Status**: `[COVERED]` (`apps/api/tests/test_oauth.py` :: `test_static_confidential_client_basic_auth_pkce_downgrade_and_revoke`, `test_consent_deny_user_grants_and_admin_revoke_and_delete_user`)
- **Given** an `OWNER` / `ADMIN` session and a `FRIEND` user holding PATs and active OAuth grants/tokens
- **When** admin lists/creates/deactivates clients via `/api/v1/admin/oauth/clients`, invokes `POST /api/v1/admin/users/{id}/revoke-tokens`, or `OWNER` deletes the user via `DELETE /api/v1/admin/users/{id}`
- **Then** static creation returns one-time `tp_ocs_*` secret (`201`), client deactivation (`204`) revokes all client grants/tokens, `revoke-tokens` revokes both PATs and OAuth grants, and `OWNER` user deletion cleans up `OAuthToken`, `OAuthAuthorizationCode`, `OAuthGrant`, and nulls `OAuthClient.created_by_user_id` cleanly.

### `T-52` — `oauthConsentGuard` strict live enforcement, `/invite` `returnUrl` resumption, and `/oauth/*` chrome hiding
- **Linked Rules**: `R-24, R-25, R-30`
- **Status**: `[COVERED]` (`apps/web/src/app/core/auth/auth.guard.spec.ts` :: `oauthConsentGuard strictly requires live-verified active member, rejects cache/offline bypass, and preserves returnUrl across /login and /invite`; `apps/web/src/app/core/auth/return-url.utils.spec.ts` :: `allows valid internal paths including query strings, fragments, and OAuth consent requests`, `identifies public share, auth/invite gate, and /oauth/* consent routes in isPublicOrAuthGateUrl`, `builds /invite redirect trees preserving safe non-default returnUrl without /invite loops`; `apps/web/src/app/features/auth/invite-page.component.spec.ts` :: `resumes safe /oauth/consent returnUrl after redeeming an invite code`)
- **Given** `/oauth/consent?request_id=req-1` across unauthenticated, offline, cached-only SWR, `USER`, suspended, and live-verified `FRIEND` sessions
- **When** `oauthConsentGuard`, `inviteGuard`, `InvitePageComponent`, and `isPublicOrAuthGateUrl` evaluate navigation
- **Then** `oauthConsentGuard` rejects optimistic SWR cache and offline bypass, forwards safe `?returnUrl=` to `/login` and `/invite` (preventing `/invite` loops), `InvitePageComponent` resumes `/oauth/consent?request_id=req-1` after redemption, and `App` hides workspace chrome on `/oauth/*`.

### `T-53` — `OAuthConsentPageComponent` anti-phishing UI, scope trimming, error states, and `isSafeOAuthRedirectUrl` validation
- **Linked Rules**: `R-35`
- **Status**: `[COVERED]` (`apps/web/src/app/features/oauth/oauth-consent-page.component.spec.ts` :: `renders client metadata safely as text, shows dynamic/verified badges, and lets user trim scopes before approving`, `submits deny decision with empty approved_scopes and redirects safely for verified clients`, `blocks unsafe or mismatched redirect_to URLs without navigating away`, `shows distinct error screens for missing request_id, 410 expired, 404 not found, 401 unauthorized, and 403 forbidden`, `transitions to expired state when decision POST returns 410 Gone`; `apps/web/src/app/features/oauth/oauth-redirect.utils.spec.ts` :: `allows https and loopback http redirect URLs matching expected redirect_uri`, `allows private-use desktop app schemes when matching expected redirect_uri`, `rejects host, port, path, scheme, or static query mismatches against expected redirect_uri`, `blocks dangerous schemes, non-loopback http, lookalike localhost hosts, userinfo, fragments, and control chars`)
- **Given** `OAuthConsentPageComponent` and `isSafeOAuthRedirectUrl`
- **When** rendering untrusted `client_name`, trimming scopes to 0 vs subset, approving/denying, receiving `401`/`403`/`404`/`410`, or receiving tampered `redirect_to` values (`javascript:`, non-loopback `http://`, mismatched host/port/path/query, fragments, userinfo)
- **Then** `client_name` renders strictly as plain text, Approve disables at 0 scopes and locks permanently after success, error states render distinct actions, and unsafe/mismatched redirects are blocked without navigating.

### `T-54` — `ProfileOAuthGrantsPanelComponent` (`Active Connections`) & `ProfileApiTokensPanelComponent` two-tab MCP/Tokens IA
- **Linked Rules**: `R-28`
- **Status**: `[COVERED]` (`apps/web/src/app/features/profile/profile-oauth-grants-panel.component.spec.ts`; `apps/web/src/app/features/profile/profile-page.component.spec.ts`)
- **Given** `ProfilePageComponent` mounted on `/profile`
- **When** the user inspects the shared `/mcp` URL header and default `MCP Server` tab, switches between `Gemini`, `ChatGPT`, `Claude`, and `CLI / Desktop` platform sub-tabs, switches to the `Access Tokens` tab to mint/revoke PATs or expand token usage / OpenAPI `/gpt-openapi.json` disclosures, and manages OAuth grants in the embedded `ProfileOAuthGrantsPanelComponent`
- **Then** the `MCP Server` tab shows official brand icons, inline `noopener noreferrer` setup links (`gemini.google.com/customize/connectors`, `chatgpt.com/plugins`, `claude.ai/plugins`), pure-OAuth CLI config JSON (omitting `Authorization` headers), and zero PAT form clutter; the `Access Tokens` tab cleanly isolates PAT management and token/OpenAPI disclosures; and `ProfileOAuthGrantsPanelComponent` renders a hairline-divided list with matched brand icons, collapsed single-line scope summaries (zero scope pills or redundant dynamic-registration badges), `.empty-state.empty-state--inline` when empty, and revokes via `AppConfirmModalComponent`.

