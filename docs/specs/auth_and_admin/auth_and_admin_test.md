# Auth & Admin Test Spec (`auth_and_admin`)

- **Domain**: `auth_and_admin`
- **Status**: `Approved`
- **Parent Spec**: [auth_and_admin_spec.md](./auth_and_admin_spec.md)
- **Primary Test Sources**:
  - Backend: `apps/api/tests/test_auth.py`, `apps/api/tests/test_admin_and_invites.py`, `apps/api/tests/test_ops_security.py`, `apps/api/tests/test_mcp_and_llms.py`, `apps/api/tests/test_models.py`
  - Frontend: `apps/web/src/app/core/api/auth.interceptor.spec.ts`, `apps/web/src/app/core/auth/auth-session.service.spec.ts`, `apps/web/src/app/core/auth/return-url.utils.spec.ts`, `apps/web/src/app/core/utils/system-banner-dismissal.utils.spec.ts`, `apps/web/src/app/features/auth/login-page.component.spec.ts`, `apps/web/src/app/features/auth/invite-page.component.spec.ts`, `apps/web/src/app/features/profile/profile-page.component.spec.ts`, `apps/web/src/app/features/profile/profile-api-tokens-panel.component.spec.ts`, `apps/web/src/app/features/admin/admin-page.component.spec.ts`, `apps/web/src/app/app.spec.ts`, `apps/web/src/app/state/stores-crud.spec.ts`, `apps/web/src/app/state/stores-guards.spec.ts`

---

## Coverage Summary

- **Total Scenarios**: `44` (`T-01`..`T-44`)
- **`[COVERED]`**: `22` (full) + `11` (partial: `T-03`, `T-26`, `T-27`, `T-31`, `T-33`, `T-34`, `T-37`, `T-38`, `T-39`, `T-43`, `T-44`)
- **`[MISSING TEST]`**: `7` (`T-15`, `T-16`, `T-17`, `T-20`, `T-28`, `T-29`, `T-32`, plus partial gaps noted above)
- **`[DEFERRED — Follow-Up Bug]`**: `4` (`T-18`, `T-19`, `T-21`, `T-25`, plus deferred bug notes on `T-27` and `T-43`)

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
- **Status**: `[COVERED]` (partial: `apps/api/tests/test_auth.py` :: `test_pat_lifecycle_and_restrictions` verifies minting, `/me`, and `DELETE`; human `GET /api/v1/tokens` `200` listing `created_at DESC` without `token_hash` is `[MISSING TEST]`)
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

### `T-18` — `PATCH /api/v1/me` explicit `null` handling and unvalidated ISO fields
- **Linked Rules**: `R-09`
- **Status**: `[DEFERRED — AA-BUG-02]`
- **Given** an authenticated `FRIEND`
- **When** `PATCH /api/v1/me` sends `{"display_name": null}` vs `{"home_country_code": null}`
- **Then** `display_name` clears to `None` (`200`); *Current As-Is*: explicit `null` on non-nullable `home_country_code` or `home_currency` triggers DB `IntegrityError` (`500`). *Expected Post-Fix*: reject explicit `null` on non-nullable fields with `422` (and validate ISO alpha format / strip `display_name`).

### `T-19` — PAT creation with custom expiry/subset scopes, whitespace name, and idempotent delete
- **Linked Rules**: `R-10, R-12`
- **Status**: `[DEFERRED — AA-BUG-02]`
- **Given** an authenticated human member
- **When** `POST /api/v1/tokens` receives `name: "   "` or duplicate `scopes` with `expires_at`, and `DELETE /api/v1/tokens/{id}` is called twice
- **Then** duplicate scopes deduplicate preserving order, repeated `DELETE` returns `204` while updating `revoked_at` (Known Limitation); *Current As-Is*: whitespace-only `name` is accepted. *Expected Post-Fix*: reject whitespace-only `name` with `422`.

### `T-20` — Invite batch bounds, revoking expired invites, and member re-redemption
- **Linked Rules**: `R-14, R-15`
- **Status**: `[MISSING TEST]`
- **Given** `OWNER` and `FRIEND` sessions
- **When** `POST /api/v1/admin/invites` requests `count=20` vs `count=21` (`422`) and `expires_in_days=366` (`422`), `DELETE /admin/invites/{expired_id}` runs on an expired invite, and `FRIEND` calls `POST /invites/redeem`
- **Then** boundary validation enforces `1..20` and `1..365`, expired invite becomes `revoked` (`204`, Intentional As-Is), and `FRIEND` receives `400` (`"Account already has member access"`).

### `T-21` — Admin user directory sorting, role filter, pagination, and expired PAT count
- **Linked Rules**: `R-16`
- **Status**: `[DEFERRED — AA-BUG-05]`
- **Given** multiple users across all 4 roles and a user owning both expired and active unrevoked PATs
- **When** `GET /api/v1/admin/users` filters by `role`, sorts by `role`/`last_login_at`, and paginates with `skip`/`limit`
- **Then** `sort_by=role&order=asc` orders `OWNER -> ADMIN -> FRIEND -> USER`, `skip`/`limit` slice results; *Current As-Is*: `active_token_count` includes expired non-revoked tokens. *Expected Post-Fix*: exclude expired PATs from `active_token_count`.

### `T-22` — Suspending a user preserves PATs across reactivation
- **Linked Rules**: `R-18`
- **Status**: `[COVERED]` (`apps/api/tests/test_admin_and_invites.py` :: `test_rbac_hierarchy_suspension_pat_revocation_and_owner_delete`)
- **Given** a `FRIEND` with an active PAT
- **When** an `ADMIN` sets `is_active: false` and later `is_active: true`
- **Then** the PAT fails with `403` while suspended and succeeds (`200`) again upon reactivation until explicitly revoked.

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

### `T-25` — `AuthStore` suspension detection divergence between `ensureProfileLoaded()` and `loadProfile()`
- **Linked Rules**: `R-27`
- **Status**: `[DEFERRED — AA-BUG-03]`
- **Given** `GET /api/v1/me` rejects with HTTP `403` `{"detail": "Account has been suspended"}`
- **When** `ensureProfileLoaded()` vs `loadProfile()` runs
- **Then** *Current As-Is*: `ensureProfileLoaded()` sets `profile: null, suspended: true`, whereas `loadProfile()` sets `error` without flipping `suspended`. *Expected Post-Fix*: both methods set `suspended: true` on `403 suspended`.

### `T-26` — `AdminStore` sequence guards, `pendingMutations` counter, and invite filter
- **Linked Rules**: `R-29`
- **Status**: `[COVERED]` (search sequence guard only: `apps/web/src/app/state/stores-crud.spec.ts` :: `AdminStore discards stale out-of-order search responses via _runtime.usersSeq`; `pendingMutations`, `filteredInvites`, and `deleteUser` dual refresh `[MISSING TEST]`)
- **Given** `AdminStore` with overlapping search queries or overlapping mutations (`updateUserRole` + `revokeInvite`) and mixed-status invites
- **When** responses arrive out of order or `setInviteFilter('expired')` is applied
- **Then** stale queries are discarded, `mutating()` stays `true` until `pendingMutations === 0`, and `filteredInvites()` emits matching items.

### `T-27` — Profile theme switcher, regional maps modal, and PAT revocation confirm execution
- **Linked Rules**: `R-28`
- **Status**: `[COVERED]` (theme & regional maps: `apps/web/src/app/features/profile/profile-page.component.spec.ts` :: `switches appearance theme via the 3-segment control with aria-pressed and arrow navigation`, `switches navigation map preference via segmented control and opens supported regions modal`; revoke confirmation flow `[MISSING TEST]`)
- **Given** `ProfilePageComponent` displaying active tokens
- **When** the user clicks `Revoke`, confirms in `AppConfirmModalComponent`, or switches theme / regional map preferences
- **Then** `authStore.revokeToken` executes, `localStorage` preferences persist, and `lastCreatedToken` remains in memory across route changes *(Follow-Up Bug `AA-BUG-04`: should clear on leaving `/profile`)*.

### `T-28` — `SessionCleanupService` clears cache, resets 7 root stores, and navigates to `/login`
- **Linked Rules**: `R-26`
- **Status**: `[MISSING TEST]`
- **Given** populated `OfflineCacheService` entries and hydrated `AnnouncementStore`, `AuthStore`, `ChecklistStore`, `TripStore`, `ItineraryStore`, `ExpenseStore`, and `StatsStore`
- **When** `SessionCleanupService.signOutAndRedirect()` runs
- **Then** `AuthSessionService.signOut()` completes, `tripilot.swr.*` and `tripilot.fxRate.*` keys are cleared (while `tripilot:banner_dismissed_info_rev` persists as a Known Limitation), all 7 stores reset, and router navigates to `/login`.

### `T-29` — `LoginPageComponent` email auth, error code mapping, and `<4`-char invite fallback
- **Linked Rules**: `R-25`
- **Status**: `[MISSING TEST]`
- **Given** `LoginPageComponent` in Firebase mode
- **When** submitting invalid/short passwords, encountering `auth/invalid-credential` / `auth/email-already-in-use` / `auth/weak-password` / `auth/popup-closed-by-user`, or opening `/login?invite=ab` with a prior pending invite in `sessionStorage`
- **Then** short passwords do not submit, Firebase error codes map to localized i18n copy, and `<4`-char `?invite` falls back to `readPendingInviteCode()` (Known Limitation).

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
- **Status**: `[COVERED]` (missing token: `apps/api/tests/test_auth.py` :: `test_missing_token_returns_401`; `DEV` token rejected in `PROD` `[MISSING TEST]`)
- **Given** an unauthenticated request or a request carrying `DEV_USER_ID` while `APP_ENV="PROD"`
- **When** calling `GET /api/v1/me`
- **Then** missing header returns `401` (`"Missing bearer token"`) and `DEV` token falls through to Firebase verification and returns `401` (`"Invalid authentication token"`).

### `T-32` — Invalid/expired Firebase JWT and missing `uid` claim rejection
- **Linked Rules**: `R-02`
- **Status**: `[MISSING TEST]`
- **Given** `APP_ENV="PROD"` with `verify_id_token` raising an exception or returning `{}` without `uid`
- **When** calling `GET /api/v1/me`
- **Then** invalid JWT returns `401` (`"Invalid authentication token"`) and missing `uid` returns `401` (`"Malformed Firebase token"`).

### `T-33` — Revoked, expired, unknown, and orphan PAT rejection
- **Linked Rules**: `R-02, R-11`
- **Status**: `[COVERED]` (revoked PAT: `apps/api/tests/test_auth.py` :: `test_pat_lifecycle_and_restrictions`; expired `expires_at <= now`, unknown hash, and missing owner `[MISSING TEST]`)
- **Given** a `tp_pat_*` token that is revoked, past `expires_at`, unknown, or orphaned
- **When** calling any protected endpoint
- **Then** expired PATs return `401` (`"API token has expired"`) and revoked/unknown/orphan PATs return `401`.

### `T-34` — PAT blocked on human-only endpoints, invalid/empty scopes (`422`), and cross-user revoke (`404`)
- **Linked Rules**: `R-06, R-10, R-12`
- **Status**: `[COVERED]` (PAT blocked on `/me`, `/tokens`, `/admin`: `apps/api/tests/test_auth.py` :: `test_pat_lifecycle_and_restrictions`, `apps/api/tests/test_admin_and_invites.py` :: `test_rbac_hierarchy_suspension_pat_revocation_and_owner_delete`; PAT on `/invites/redeem`, invalid/empty `scopes`, and cross-user `DELETE /tokens/{id}` `[MISSING TEST]`)
- **Given** a valid PAT session and a second member user
- **When** the PAT calls `PATCH /me`, `/tokens*`, `/invites/redeem`, or `/admin/*`; or a human posts `scopes: []` / `["admin:all"]` or deletes another user's `token_id`
- **Then** PAT human-only calls return `403`, invalid/empty scopes return `422`, and unowned token deletion returns `404`.

### `T-35` — Uninvited `USER` blocked on member/MCP/Admin endpoints and suspended user blocked across Firebase & PAT
- **Linked Rules**: `R-05, R-06`
- **Status**: `[COVERED]` (`apps/api/tests/test_admin_and_invites.py` :: `test_invite_only_gate_redemption_and_reuse_protection`, `test_rbac_hierarchy_suspension_pat_revocation_and_owner_delete`; `apps/api/tests/test_ops_security.py` :: `test_rate_limit_and_admin_exemption_across_firebase_and_pat`)
- **Given** an uninvited `USER` and a suspended `FRIEND` (`is_active=False`) holding a PAT
- **When** they call `/trips`, `/tokens`, `/places/search`, `/mcp`, `/admin/*`, or `/me`
- **Then** `USER` receives `403` everywhere except `/me` (`200`) and `/invites/redeem`, while the suspended user receives `403` on `/me` and `/trips` via both Firebase and PAT.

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
- **Then** private/MCP responses include `Cache-Control: no-store` and CSP/frame headers, and `/gpt-openapi.json` omits `/api/v1/{admin,invites,me,tokens}` paths and their schemas.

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
- **Status**: `[COVERED]` (offline unauth redirect only: `apps/web/src/app/core/auth/auth-session.service.spec.ts` :: `redirects to /login when offline cold-start has no persisted offline session`; `USER`/suspended `authGuard`, `inviteGuard`, `adminGuard`, and online non-403 fallback `[MISSING TEST]`)
- **Given** unauthenticated, `USER`, suspended, `FRIEND`, and `ADMIN`/`OWNER` sessions
- **When** activating `/trips`, `/invite`, and `/admin` routes
- **Then** unauthenticated redirects to `/login`, `USER`/suspended redirect to `/invite` on `/trips` & `/admin`, `FRIEND` redirects to `/trips` on `/invite` & `/admin`, and online non-403 `/me` errors currently allow `/trips` *(Follow-Up Bug `AA-BUG-03`: should forward safe `returnUrl` and restrict fallback to offline mode)*.

### `T-44` — `AdminUsersPanelComponent` RBAC action visibility and confirmation modals
- **Linked Rules**: `R-29`
- **Status**: `[COVERED]` (self-OWNER select hiding only: `apps/web/src/app/features/admin/admin-page.component.spec.ts` :: `loads users and switches cleanly to Invite Codes tab to generate batches`; `ADMIN` vs `OWNER` row actions and suspend/reactivate/revokeTokens/deleteUser/revokeInvite modals `[MISSING TEST]`)
- **Given** `AdminPageComponent` rendered as an `ADMIN` vs `OWNER`
- **When** viewing `self`, `OWNER`, `ADMIN`, `FRIEND`, and `USER` rows and clicking `Suspend`, `Revoke Tokens`, `Delete`, or `Revoke Invite`
- **Then** controls hide for `self`, `OWNER`, and `ADMIN` (when actor is `ADMIN`), `Delete` renders only for `OWNER`, and destructive actions require `AppConfirmModalComponent` confirmation.
