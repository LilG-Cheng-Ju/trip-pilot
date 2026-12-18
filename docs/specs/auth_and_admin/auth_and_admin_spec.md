# Auth & Admin Domain Spec (`auth_and_admin`)

- **Domain**: `auth_and_admin`
- **Status**: `Draft (Reverse-Engineered As-Is)`
- **Primary Sources**:
  - Backend: `apps/api/app/api/v1/me.py`, `apps/api/app/api/v1/admin.py`, `apps/api/app/core/auth.py`, `apps/api/app/core/config.py`, `apps/api/app/core/constants.py`, `apps/api/app/core/rate_limit.py`, `apps/api/app/models/user.py`, `apps/api/app/models/system.py`, `apps/api/app/models/enums.py`, `apps/api/app/schemas/auth.py`, `apps/api/app/schemas/admin.py`, `apps/api/app/services/admin_service.py`
  - Frontend: `apps/web/src/app/core/auth/{auth.guard,auth-session.service,firebase-sdk.token,pending-invite.utils,return-url.utils,session-cleanup.service}.ts`, `apps/web/src/app/core/api/{auth.interceptor,tripilot-api.service}.ts`, `apps/web/src/app/core/utils/system-banner-dismissal.utils.ts`, `apps/web/src/app/state/{auth.store,announcement.store,admin.store}.ts`, `apps/web/src/app/state/admin/{admin.state,admin-base.feature,admin-users.feature,admin-governance.feature}.ts`, `apps/web/src/app/features/auth/{login-page.component,login-artifact-showcase.component,login-preview-slides,invite-page.component}.ts`, `apps/web/src/app/features/profile/{profile-page.component,profile-api-tokens-panel.component}.ts`, `apps/web/src/app/features/admin/{admin-page.component,admin-users-panel.component,admin-invites-panel.component,admin-announcement-panel.component}.ts`, `apps/web/src/app/shared/system-banner.component.ts`, `apps/web/src/app/{app,app.routes,workspace.routes}.ts`
- **Related Specs**: [overview_spec.md](../overview_spec.md), [decisions.md](../decisions.md)

---

## 1. Goal, Scope & Non-Goals

### Goal
Provide fail-closed caller authentication across browser sessions, Personal API Tokens (PATs), and local `DEV` sessions; gate Tripilot workspace features behind invite-only RBAC roles; manage user travel preferences and PAT credentials; and enable `ADMIN` / `OWNER` user governance, single-use invite lifecycle management, and global system broadcast banners.

### Scope
- **Backend Authentication & Authorization**: Bearer strategy chain (`PAT -> DEV -> Firebase`), first-login user auto-provisioning, monotonic bootstrap role resolution, active-account enforcement, `require_member_auth` / `require_human_auth` / `require_member_human` / `require_admin_human` / `require_scope` dependencies, and rate-limit exemptions.
- **Account & PAT API**: `GET /api/v1/me`, `PATCH /api/v1/me`, `GET /api/v1/tokens`, `POST /api/v1/tokens`, `DELETE /api/v1/tokens/{token_id}`.
- **Invite & Admin Console API**: `POST /api/v1/invites/redeem` and `/api/v1/admin/{users,invites,announcement}` endpoints plus `AdminService`.
- **Frontend Auth, State & Surfaces**: `AuthSessionService` (Firebase Google/Email + `DEV` fallback + PWA offline read-only continuity), `authInterceptor`, `authGuard` / `inviteGuard` / `adminGuard`, `return-url.utils`, `pending-invite.utils`, `SessionCleanupService`, `AuthStore`, `AnnouncementStore`, `AdminStore`, `/login`, `/invite`, `/profile`, `/admin`, topbar account menu, and `AppSystemBannerComponent`.

### Non-Goals
- Multi-user shared trip ownership or collaborative trip ACLs (all trips belong to one owning `User`; financial split companions are `TripMember` rows owned by `expenses_and_fx`).
- Firebase Auth user lifecycle actions such as email verification enforcement, password reset flows, or deleting/disabling Firebase Auth accounts when an `OWNER` deletes a Tripilot DB user.
- Server-side syncing of UI locale, theme preference (`light | dark | system`), or regional navigation map preference (stored in browser `localStorage` only).
- Custom PAT scope selection or expiry picker in the Settings UI (backend supports scoped/expiring PATs; frontend mints default `ALL_SCOPES` tokens with `expires_at = null`).

---

## 2. Data & State Contracts

### 2.1 ORM Entities (`apps/api/app/models/user.py`, `system.py`, `enums.py`)

| Table | Entity | Columns & Constraints | Relationships / Cascades |
|---|---|---|---|
| `users` | `User` | `id` (`String(36)` PK, UUIDv4), `firebase_uid` (`String(128)`, unique, indexed, not null), `email` (`String(255)`, nullable, **no unique constraint**), `display_name` (`String(120)`, nullable), `role` (`String(16)`, not null, default/server_default `"USER"`, indexed), `is_active` (`Boolean`, not null, default/server_default `True`), `last_login_at` (`DateTime(tz)`, nullable), `home_country_code` (`String(2)`, not null, default `"TW"`), `home_currency` (`String(3)`, not null, default `"TWD"`), `created_at` / `updated_at` (`DateTime(tz)`, not null) | `api_tokens` (`all, delete-orphan`), `trips` (`all, delete-orphan`), `checklist_lists` (`all, delete-orphan`, `passive_deletes=True`) |
| `api_tokens` | `ApiToken` | `id` (`String(36)` PK), `user_id` (`String(36)` FK -> `users.id`, `ondelete="CASCADE"`, indexed, not null), `name` (`String(100)`, not null), `token_prefix` (`String(16)`, not null; stores first 14 chars), `token_hash` (`String(64)`, unique, indexed, not null; SHA-256 hex), `scopes` (`JSON list[str]`, not null), `last_used_at` / `expires_at` / `revoked_at` (`DateTime(tz)`, nullable), `created_at` (`DateTime(tz)`, not null) | `user` (`User`) |
| `invite_codes` | `InviteCode` | `id` (`String(36)` PK), `code` (`String(32)`, unique, indexed, not null; `TP-XXXX-YYYY`), `note` (`String(160)`, nullable), `created_by_user_id` (`String(36)` FK -> `users.id`, `ondelete="SET NULL"`, indexed, nullable), `is_used` (`Boolean`, not null, default/server_default `False`), `used_by_user_id` (`String(36)` FK -> `users.id`, `ondelete="SET NULL"`, indexed, nullable), `used_at` / `expires_at` / `revoked_at` (`DateTime(tz)`, nullable), `created_at` (`DateTime(tz)`, not null) | `created_by_user`, `used_by_user` |
| `system_announcements` | `SystemAnnouncement` | `id` (`String(32)` PK, singleton `"global"`), `is_active` (`Boolean`, not null, default/server_default `False`), `level` (`String(16)`, not null, default/server_default `"INFO"`), `message` (`String(500)`, not null, default/server_default `""`), `revision` (`String(36)`, not null, UUIDv4), `updated_by_user_id` (`String(36)` FK -> `users.id`, `ondelete="SET NULL"`, nullable), `updated_at` (`DateTime(tz)`, not null) | None (FK `SET NULL` on user delete) |

### 2.2 Domain Enumerations & Runtime Context
- `UserRole`: `"OWNER" | "ADMIN" | "FRIEND" | "USER"` (`_ROLE_RANK`: `USER=0 < FRIEND=1 < ADMIN=2 < OWNER=3`).
- `AnnouncementLevel`: `"INFO" | "WARNING" | "ERROR"`.
- `InviteStatus`: `"available" | "used" | "expired" | "revoked"`.
- `AuthMethod`: `"FIREBASE" | "PAT" | "DEV"`.
- `ALL_SCOPES`: `("trips:read", "trips:write", "expenses:read", "expenses:write", "stats:read")`.
- `AuthContext` (frozen dataclass): `user: User`, `method: AuthMethod`, `scopes: frozenset[str]`:
  - `has_member_access`: `user.role in {"OWNER", "ADMIN", "FRIEND"}`.
  - `is_admin(settings)`: `True` when `method == DEV`, or `user.role in {"OWNER", "ADMIN"}`, or `user.email.strip().lower() in settings.admin_email_set`.

### 2.3 API DTO Schemas (`apps/api/app/schemas/{auth,admin}.py`)
- **`UserProfileResponse`**: `id`, `email`, `display_name`, `role: UserRole`, `is_active`, `last_login_at`, `home_country_code`, `home_currency`, `created_at`, `system_announcement: SystemAnnouncementPublic | None = None`.
- **`UserProfileUpdate`**: `display_name` (`max_length=120`), `home_country_code` (`min=2, max=2`, uppercased), `home_currency` (`min=3, max=3`, uppercased). All optional; `exclude_unset=True` applied on update.
- **`ApiTokenCreate`**: `name` (`min_length=1, max_length=100`), `scopes` (default `list(ALL_SCOPES)`, validated non-empty, deduplicated, subset of `ALL_SCOPES`), `expires_at: datetime | None = None`.
- **`ApiTokenResponse` / `ApiTokenCreatedResponse`**: `id`, `name`, `token_prefix`, `scopes`, `last_used_at`, `expires_at`, `revoked_at`, `created_at`; `ApiTokenCreatedResponse` appends `plaintext_token` once.
- **`InviteRedeemRequest`**: `code` (`min=4, max=32`, stripped and uppercased; rejects stripped length `< 4`).
- **`InviteCodeBatchCreate`**: `count` (`1..20`, default `1`), `note` (`max_length=160`), `expires_in_days` (`1..365`).
- **`InviteCodeResponse`**: `id`, `code`, `note`, `is_used`, `used_by_user_id`, `used_by_email`, `used_at`, `expires_at`, `revoked_at`, `created_at`, `status: InviteStatus`.
- **`AdminUserItem` / `AdminUserListResponse`**: item holds `id`, `email`, `display_name`, `role`, `is_active`, `trip_count`, `active_token_count`, `last_login_at`, `created_at`; list envelope holds `total`, `active_friends_count`, `available_invites_count`, `items`.
- **`AdminUserUpdate`**: `role: UserRole | None = None`, `is_active: bool | None = None`.
- **`SystemAnnouncementPublic` / `AdminAnnouncementResponse` / `AdminAnnouncementUpdate`**:
  - Public: `level`, `message`, `revision`, `updated_at`.
  - Admin response: `is_active`, `level`, `message`, `revision`, `updated_at: datetime | None = None`.
  - Admin update: `is_active: bool`, `level: AnnouncementLevel = INFO`, `message` (`max_length=280`, stripped), `rebroadcast: bool = False`; rejects `is_active == True` when stripped `message == ""`.

### 2.4 Frontend State & Browser Storage Contracts
- **`AuthSessionService`** (root service):
  - Signals: `isFirebaseEnabled`, `isReady`, `isOfflineSession`, `userEmail`, `userDisplayName`, `userPhotoUrl`, `isAuthenticated` (`idToken !== null || offlineSessionActive` in Firebase mode; `true` in `DEV` mode).
  - Storage keys: `localStorage['tripilot.authToken']` (`DEV` override, default `'dev-local-user'`); `localStorage['tripilot.offlineSession']` (`{ email, displayName, photoUrl }`).
- **`AuthStore`** (root SignalStore):
  - State: `profile: UserProfile | null`, `tokens: ApiTokenItem[]`, `lastCreatedToken: ApiTokenCreated | null`, `suspended: boolean`, `loading: boolean`, `error: string | null`.
  - Computed: `role`, `isOwner`, `isAdmin`, `isMember`.
  - Async guards: `sessionEpoch`, `profileSeq`, `tokenLoadSeq`, `tokenMutationSeq`, `inflightProfile`.
- **`AnnouncementStore`** (root SignalStore):
  - State: `active: SystemAnnouncementPublic | null`, `permDismissedRev: string | null`, `sessionDismissedRev: string | null`.
  - Storage key: `localStorage['tripilot:banner_dismissed_info_rev']`.
  - Computed: `visibleAnnouncement` (filtered via `shouldHideSystemBanner`).
- **`AdminStore`** (component-scoped on `AdminPageComponent`, NOT root):
  - State: `users`, `totalUsers`, `activeMembers`, `availableInvites`, `invites`, `lastGeneratedCodes`, `announcement`, `announcementSaved`, `searchQuery`, `roleFilter`, `sortBy`, `inviteFilter`, `loading`, `mutating`, `error`.
  - Computed: `filteredInvites`.
  - Runtime counters: `loadAllSeq`, `usersSeq`, `invitesSeq`, `announcementSeq`, `mutationSeq`, `pendingMutations`.
- **`pending-invite.utils.ts`**: `sessionStorage['tripilot:pending_invite_code']`.

---

## 3. API & UI Contracts

### 3.1 REST Endpoints (`apps/api/app/api/v1/me.py`, `admin.py`)
All routes below are mounted under `/api/v1`, return `Cache-Control: no-store` and edge security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`), and are excluded from `GET /gpt-openapi.json`.

| Method & Path | Auth Dependency | Request / Query Contract | Response Contract | Error Codes |
|---|---|---|---|---|
| `GET /api/v1/me` | `get_auth_context` (active user of any role/method) | — | `200 UserProfileResponse` (embeds active `system_announcement` or `null`) | `401` (missing/bad/expired/revoked token), `403` (suspended) |
| `PATCH /api/v1/me` | `require_member_human` (human + `FRIEND\|ADMIN\|OWNER`) | `UserProfileUpdate` (`display_name?`, `home_country_code?`, `home_currency?`) | `200 UserProfileResponse` | `401`, `403` (PAT, `USER`, suspended), `422` |
| `GET /api/v1/tokens` | `require_member_human` | — | `200 list[ApiTokenResponse]` ordered `created_at DESC` | `401`, `403` (PAT, `USER`, suspended) |
| `POST /api/v1/tokens` | `require_member_human` | `ApiTokenCreate` (`name`, optional `scopes`, optional `expires_at`) | `201 ApiTokenCreatedResponse` (includes `plaintext_token`) | `401`, `403`, `422` (invalid/empty scopes, bad name) |
| `DELETE /api/v1/tokens/{token_id}` | `require_member_human` | Path `token_id` | `204 No Content` | `401`, `403`, `404` (missing or unowned) |
| `POST /api/v1/invites/redeem` | `require_human_auth` + `invite_redeem` rate limit (`10/min` non-admin) | `InviteRedeemRequest` (`code`) | `200 UserProfileResponse` (`role: "FRIEND"`, includes `system_announcement`) | `400` (already member; used/revoked/expired code), `401`, `403` (PAT, suspended), `404` (unknown code), `422`, `429` (`Retry-After`) |
| `GET /api/v1/admin/users` | `require_admin_human` | Query `q?` (`<=120`), `role?`, `sort_by` (`created_at\|last_login_at\|role`), `order` (`asc\|desc`), `skip` (`>=0`, def `0`), `limit` (`1..200`, def `50`) | `200 AdminUserListResponse` | `401`, `403` (PAT or role `< ADMIN`), `422` |
| `PATCH /api/v1/admin/users/{user_id}` | `require_admin_human` | Path `user_id`; `AdminUserUpdate` (`role?`, `is_active?`) | `200 AdminUserItem` | `400` (self-edit; `role=OWNER`), `401`, `403` (non-admin; target `OWNER`; `ADMIN` modifying/granting `ADMIN`), `404` |
| `POST /api/v1/admin/users/{user_id}/revoke-tokens` | `require_admin_human` | Path `user_id` | `200 {"revoked_count": int}` | `400` (self), `401`, `403` (hierarchy), `404` |
| `DELETE /api/v1/admin/users/{user_id}` | `require_admin_human` + `OWNER` role check | Path `user_id` | `204 No Content` | `400` (self), `401`, `403` (non-`OWNER` or target `OWNER`), `404` |
| `GET /api/v1/admin/invites` | `require_admin_human` | — | `200 list[InviteCodeResponse]` newest-first | `401`, `403` |
| `POST /api/v1/admin/invites` | `require_admin_human` | `InviteCodeBatchCreate` (`count: 1..20`, `note?`, `expires_in_days?: 1..365`) | `201 list[InviteCodeResponse]` | `401`, `403`, `422`, `500` (code collision after 5 attempts) |
| `DELETE /api/v1/admin/invites/{invite_id}` | `require_admin_human` | Path `invite_id` | `204 No Content` | `400` (already used), `401`, `403`, `404` |
| `GET /api/v1/admin/announcement` | `require_admin_human` | — | `200 AdminAnnouncementResponse` | `401`, `403` |
| `PUT /api/v1/admin/announcement` | `require_admin_human` | `AdminAnnouncementUpdate` (`is_active`, `level`, `message`, `rebroadcast`) | `200 AdminAnnouncementResponse` | `401`, `403`, `422` (active with blank message; `message > 280`) |

### 3.2 Frontend Routes, Guards & UI Contracts
- **Routes & Guards**:
  - `/login`: unguarded (`LoginPageComponent`).
  - `/invite`: `inviteGuard` (`InvitePageComponent`). Allows unapproved (`USER`) or suspended accounts; redirects unauthenticated to `/login` and active members (`FRIEND | ADMIN | OWNER`) to `/trips`.
  - `/trips`, `/trips/:tripId*`, `/stats`, `/profile`: `authGuard`. Redirects unauthenticated to `/login`, and `suspended || profile?.role === 'USER'` to `/invite`.
  - `/admin`: `adminGuard` (`AdminPageComponent` with component-scoped `AdminStore`). Allows `isAdmin()`; redirects unauthenticated to `/login`, `suspended || USER` to `/invite`, and non-admin `FRIEND` to `/trips`.
- **`authInterceptor`**: Registered after `backendWakeInterceptor`; attaches `Authorization: Bearer <token>` only to validated same-origin or `apiBaseUrl` `/api/v1/*` requests (excluding `/api/v1/public/*`).
- **`LoginPageComponent`**: Renders bilingual cartographic split layout with `LoginArtifactShowcaseComponent` (Fisher-Yates shuffled preview cards with `prefers-reduced-motion` guard). In Firebase mode shows Email/Password Sign-In/Sign-Up tabs (`minlength=6`) + Google Sign-In; in `DEV` mode shows a notice and direct `postLoginUrl` button.
- **`InvitePageComponent`**: Displays suspended-account notice (`authStore.suspended()`) or invite-code redemption form with uppercase normalization, auto-redeeming pending `?invite` / `?code` or `sessionStorage` codes on init.
- **`ProfilePageComponent` & `ProfileApiTokensPanelComponent`**: Auto-saves `home_country_code` and `home_currency` via `PATCH /api/v1/me` (rolling back on error), manages client-only locale, theme (`light | dark | system`), and regional nav map preference, shows AI Assistant Setup (`MCP` JSON/prompt + `ChatGPT Custom GPT` OpenAPI/instructions) above PAT minting/listing/revocation, and gates Sign Out on `isFirebaseEnabled()`.
- **`AdminPageComponent` & Panels**: Renders `OWNER CONSOLE` vs `ADMIN CONSOLE` stamp, KPI strip (`totalUsers`, `activeMembers`, `availableInvites`), and 3 tabs (`Users` search/role/sort/role-change/suspend/reactivate/revoke-tokens/delete; `Invite Codes` batch generator `1|3|5|10`, expiry `Never|7|30|90`, copy code/link, status filter pills, revoke; `Announcement` tone selector, 280-char draft, live `AppSystemBannerComponent` preview, publish/republish/save-draft/turn-off).
- **`App` Shell & `AppSystemBannerComponent`**: Hides topbar, bottom nav, and system banner when URL starts with `/s/`, `/login`, `/invite`, or when signed-out in Firebase mode. Topbar avatar menu conditionally displays `Admin Console` (`authStore.isAdmin()`) and `Sign Out` (`auth.isFirebaseEnabled()`).

---

## 4. Business Rules

- **R-01 (Fail-Closed Settings & CORS)**: `Settings.app_env` trims/uppercases input and defaults to `"PROD"` when unset or blank; `CORS_ORIGINS` rejects wildcard `"*"` via `ValueError`; blank env values for `db_schema`, `dev_user_id`, `google_places_api_key`, `firebase_credentials_path`, and `rate_limit_enabled` normalize to `None` so `is_rate_limit_enabled` defaults to `True` in `PROD` and `False` in `DEV`.
- **R-02 (Bearer Strategy Chain Order)**: `get_auth_context` requires a non-empty Bearer token (`401 "Missing bearer token"`) and evaluates in order: (1) prefix `"tp_pat_"` -> SHA-256 `ApiToken` lookup (`AuthMethod.PAT`); (2) `APP_ENV == "DEV"` and non-empty `dev_user_id` matching raw token via `secrets.compare_digest` -> `"dev@local.host"` (`AuthMethod.DEV`, `ALL_SCOPES`); (3) Firebase Admin `verify_id_token` (`AuthMethod.FIREBASE`, `ALL_SCOPES`). Malformed Firebase payloads without `uid` raise `401 "Malformed Firebase token"`; verification errors raise `401 "Invalid authentication token"`.
- **R-03 (Bootstrap Role & Monotonic Promotion)** `[TBD]`: Bootstrap role resolution grants `OWNER` for DEV bypass or trimmed lowercased email in `admin_email_set`, `FRIEND` for email in `allowed_email_set`, and `USER` otherwise. On subsequent logins matched by `firebase_uid`, `user.role` promotes only if the newly computed bootstrap role outranks the existing DB role (`USER < FRIEND < ADMIN < OWNER`) and never demotes when removed from `ADMIN_EMAILS` / `ALLOWED_EMAILS`. Contrary to the comment in `apps/api/app/core/config.py`, unlisted Firebase users when `ALLOWED_EMAILS` is non-empty do **not** receive `403` at sign-in; they provision as `USER` and receive `200` on `/api/v1/me` `[TBD]`.
- **R-04 (User Auto-Provisioning & Login Write Throttling)** `[TBD]`: Unknown `firebase_uid` creates a `User` row with `display_name = email.split("@")[0]` (or `"Traveler"` when `email` is null), `home_country_code = "TW"`, `home_currency = "TWD"`, `is_active = True`, and `last_login_at = now`, recovering from concurrent `IntegrityError` by re-selecting `firebase_uid`. Existing rows update `email` if changed and commit `last_login_at` at most once every `USER_LAST_LOGIN_MIN_INTERVAL_SEC` (`900` s). Because `User.email` lacks a unique constraint, distinct `firebase_uid` values sharing an email create separate `User` rows `[TBD]`.
- **R-05 (Active Account Enforcement & Pre-Check Commit Order)** `[TBD]`: Active-account enforcement raises HTTP `403` (`"Account has been suspended"`) whenever `user.is_active` is `False` (both PAT and Firebase/DEV). On Firebase/DEV authentication, user provisioning/sync executes and commits `email`, role promotion, and `last_login_at` **before** checking `user.is_active`, so suspended users still update login metadata on attempted sign-in `[TBD]`.
- **R-06 (Two-Tier Access & Human-vs-PAT Separation)**:
  - `require_member_auth` blocks `USER` accounts with `403 "Invite code required"`.
  - `require_human_auth` blocks `AuthMethod.PAT` with `403 "Personal API Tokens cannot manage account or token settings"`.
  - `require_member_human` chains `require_human_auth` + member role check.
  - `require_admin_human` chains `require_human_auth` + `user.role in {ADMIN, OWNER}` (`403 "Admin privileges required"`).
  - `require_scope(scope)` chains `require_member_auth` + `scope in auth_ctx.scopes` (`403 "Missing required scope: <scope>"`); MCP tools emit JSON-RPC `-32003` via `MCPError`.
- **R-07 (Admin Rate-Limit Exemption)** `[TBD]`: `AuthContext.is_admin(settings)` returns `True` for `AuthMethod.DEV`, `user.role in {ADMIN, OWNER}`, or `user.email` in `admin_email_set`, exempting matching callers (including PATs owned by admins) from `invite_redeem` and `places`/`fx`/`links`/`mcp` per-user rate limits. However, `require_admin_human` inspects DB `user.role` only rather than `is_admin(settings)` `[TBD]`.
- **R-08 (Self-Profile Read)**: `GET /api/v1/me` requires only `get_auth_context` (allowing `USER` accounts to read their role and route to `/invite`) and attaches `get_active_system_announcement(db)`.
- **R-09 (Profile Preferences Update)** `[TBD]`: `PATCH /api/v1/me` (`require_member_human`) updates only provided fields (`exclude_unset=True`), uppercasing `home_country_code` (len 2) and `home_currency` (len 3) and bounding `display_name <= 120`. The schema does not restrict ISO codes to valid registries, strip `display_name`, or reject explicit `null` values on non-nullable `home_country_code` / `home_currency` columns (which would trigger DB `IntegrityError` -> `500`) `[TBD]`.
- **R-10 (PAT Creation, Hashing & Scope Validation)** `[TBD]`: `POST /api/v1/tokens` (`require_member_human`) mints `tp_pat_<secrets.token_urlsafe(32)>`, stores `token_prefix` (first `14` chars per `API_TOKEN_PREFIX_LENGTH`) and SHA-256 `token_hash`, validates `name` (`1..100` chars, **unstripped** `[TBD]`), requires `scopes` to be non-empty subset of `ALL_SCOPES` (deduplicated, preserving order; defaults to all 5 scopes), allows optional `expires_at`, enforces **no per-user token quota** `[TBD]`, and returns `plaintext_token` once (`201`).
- **R-11 (PAT Verification & Usage Throttling)**: PAT verification hashes the bearer token with SHA-256, rejects unknown or revoked (`revoked_at is not None`) tokens with `401 "Invalid or revoked API token"`, rejects expired tokens (`expires_at <= now`) with `401 "API token has expired"`, rejects missing owner with `401 "Token owner not found"`, enforces active-user status (`403` if suspended), and updates `last_used_at` at most once per `PAT_LAST_USED_MIN_INTERVAL_SEC` (`300` s).
- **R-12 (PAT Listing & Idempotent Revocation)** `[TBD]`: `GET /api/v1/tokens` returns all caller-owned tokens (including revoked and expired) sorted by `created_at DESC`. `DELETE /api/v1/tokens/{token_id}` queries by `(id, user_id)` (`404` otherwise) and sets `revoked_at = now` idempotently (`204`), overwriting any previous `revoked_at` on repeated deletes `[TBD]`.
- **R-13 (Invite Code Format & Status Evaluation)**: Generated codes match `TP-XXXX-YYYY` using the 32-character alphabet `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (excluding `0/O` and `1/I`). Status evaluates strictly in order: `used` (`is_used`) -> `revoked` (`revoked_at != None`) -> `expired` (`expires_at <= now`) -> `available`.
- **R-14 (Atomic Invite Redemption & Abuse Limiting)**: `POST /api/v1/invites/redeem` (`require_human_auth`) limits non-admin callers (`not auth_ctx.is_admin(settings)`) to `INVITE_REDEEM_MAX_PER_MIN` (`10`) calls/minute keyed by `invite_redeem:{user.id}`. Callers with `role != USER` fail with `400 "Account already has member access"`. Redemption strips/uppercases `code` (`len >= 4`), executes a single conditional `UPDATE ... WHERE code == code AND is_used IS FALSE AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > now) RETURNING id` to prevent concurrent double-use, and promotes `user.role = FRIEND`. Failures inspect existing rows to return `404` (unknown) or `400` (`used`/`revoked`/`expired`).
- **R-15 (Admin Invite Batch Generation & Revocation)** `[TBD]`: `POST /api/v1/admin/invites` (`require_admin_human`) creates `1..20` (`INVITE_BATCH_MAX_COUNT`) invites inside nested savepoints retrying collisions up to `5` times (`500` on exhaustion), trimming blank `note` to `None`, and computing `expires_at = now + timedelta(days=expires_in_days)` (`1..365`). `DELETE /api/v1/admin/invites/{invite_id}` raises `404` if missing, `400` if `is_used`, and sets `revoked_at = now` (`204`) even if the invite is already `expired` `[TBD]`.
- **R-16 (User Directory Search, Filter, Sort & Metric Counts)** `[TBD]`: `GET /api/v1/admin/users` (`require_admin_human`) filters `q` (`email` or `display_name` case-insensitive substring) and `role`, sorts by `created_at`, `last_login_at`, or `role` (`OWNER=1..USER=4`) with secondary tie-break `created_at DESC`, and paginates via `skip` (`>=0`) and `limit` (`1..200`, default `50`). `total` reflects filtered count, while `active_friends_count` (active `OWNER|ADMIN|FRIEND`) and `available_invites_count` are global. `active_token_count` counts `ApiToken.revoked_at IS NULL` without filtering expired tokens `[TBD]`.
- **R-17 (Admin RBAC Hierarchy & Un-Demotable `OWNER`)** `[TBD]`: `PATCH /api/v1/admin/users/{user_id}` (`require_admin_human`) enforces admin hierarchy bounds: rejects self (`400`), rejects `OWNER` target (`403`), and rejects `ADMIN` actor targeting `ADMIN` (`403`). Assigning `role=OWNER` returns `400`; only `OWNER` may assign `role=ADMIN` (`403` for `ADMIN`). Consequently, once a user becomes `OWNER` (e.g., via `ADMIN_EMAILS`), removing their email from `ADMIN_EMAILS` does not allow even another `OWNER` to demote or delete them via API `[TBD]`.
- **R-18 (Suspension vs Explicit PAT Revocation)**: Suspending a user (`is_active=False`) immediately blocks Firebase and PAT requests (`403`) without deleting or revoking `ApiToken` records; reactivating (`is_active=True`) restores prior valid PATs. `POST /api/v1/admin/users/{user_id}/revoke-tokens` enforces the same admin hierarchy check, bulk-updates `revoked_at = now` on non-revoked user tokens, and returns `{"revoked_count": int}`.
- **R-19 (OWNER-Only Cascade User Deletion & Firebase Re-Provisioning)** `[TBD]`: `DELETE /api/v1/admin/users/{user_id}` requires `actor.role == OWNER` (`403` otherwise) and target-hierarchy validation. It clears `TripDay.active_option_id = None` for the user's trips (breaking the circular FK with `day_options`), nulls `InviteCode.{created_by_user_id, used_by_user_id}`, deletes `Trip` (cascading child trip entities), `ChecklistList`, `ApiToken`, and `User`, relying on DB `ON DELETE SET NULL` for `SystemAnnouncement.updated_by_user_id`. Because Firebase Auth is external and untouched, a deleted user who signs back in via Firebase automatically provisions a fresh `User` row `[TBD]`.
- **R-20 (Singleton Announcement Constraints)** `[TBD]`: Announcements persist in singleton row `id="global"`. `GET /api/v1/admin/announcement` synthesizes `{is_active: false, level: "INFO", message: "", revision: "", updated_at: null}` when absent. `PUT /api/v1/admin/announcement` trims `message` (`<= 280` chars in DTO despite `String(500)` DB column `[TBD]`) and rejects `is_active=True` with empty `message` (`422`).
- **R-21 (Announcement Revision Rotation & Public Projection)**: First `PUT` creates row `"global"` with UUIDv4 `revision`. Subsequent updates rotate `revision` only when `rebroadcast=True`, `is_active` transitions `False -> True`, `message` changes, or `level` changes. Turning `is_active=False` retains `message`, `level`, and `revision` in admin draft state while `get_active_system_announcement` returns `None` on `/api/v1/me` whenever `!is_active` or `message.strip() == ""`.
- **R-22 (Frontend Session Modes & Offline PWA Continuity)**: `AuthSessionService` enters Firebase mode when `window.__TRIPILOT_CONFIG__.firebase` is present and `DEV` mode otherwise (`localStorage['tripilot.authToken'] || 'dev-local-user'`). `waitUntilReady()` resolves on the first `onIdTokenChanged` callback or `connect()` failure. When `connect()` or `getIdToken()` fails while `!navigator.onLine`, a stored `localStorage['tripilot.offlineSession']` snapshot sustains `isAuthenticated() === true` and `isOfflineSession() === true` for offline PWA viewing, auto-recovers on window `'online'`, and clears on `signOut()` or null Firebase user callback.
- **R-23 (Strict Bearer Attachment Rules)**: `authInterceptor` attaches `Authorization: Bearer` exclusively to same-origin `/api/v1/*` or configured `apiBaseUrl` + `/api/v1/*` URLs, excluding `/api/v1/public/*`, non-HTTP(S) protocols, URLs containing credentials (`user:pass@`), backslashes, unnormalized `.` / `..` segments, and percent-encoded `%2e` / `%2E` traversal sequences.
- **R-24 (Frontend Guard Routing & Non-403 Fallback)** `[TBD]`:
  - `authGuard`: unauthenticated -> `/login`; `suspended || role === 'USER'` -> `/invite`. When `getMe()` fails with a non-403 error (including offline network failure or online 5xx/401), `profile` stays `null` and `suspended` stays `false`, allowing navigation to proceed (`[TBD]` for online non-403 failures).
  - `inviteGuard`: unauthenticated -> `/login`; `!suspended && isMember()` -> `/trips`.
  - `adminGuard`: unauthenticated -> `/login`; `isAdmin()` -> `true`; `suspended || role === 'USER'` -> `/invite`; otherwise -> `/trips`.
  - None of the guards pass `?returnUrl=` when redirecting to `/login` `[TBD]`.
- **R-25 (Safe Return URL & Pending Invite Consumption)** `[TBD]`: `resolveSafeReturnUrl` accepts only relative `/...` targets (rejecting `//`, `\`, `://`, ASCII control chars `<= 0x1F` / `0x7F`, and `/login` prefixes) and falls back to `/trips`. `LoginPageComponent` captures `?invite` or `?code` (`trimmed.length >= 4`, uppercased) into `sessionStorage['tripilot:pending_invite_code']` (falling back to any prior stored code if query param is invalid `< 4` chars `[TBD]`). `InvitePageComponent` reads and clears query/stored codes on init to auto-redeem unless `suspended` or already `isMember()`.
- **R-26 (Sign-Out Cleanup)**: `SessionCleanupService.signOutAndRedirect()` signs out `AuthSessionService`, clears `OfflineCacheService` (`tripilot.swr.*`, `tripilot.fxRate.*`), resets all 7 root SignalStores (`AnnouncementStore`, `AuthStore`, `ChecklistStore`, `TripStore`, `ItineraryStore`, `ExpenseStore`, `StatsStore`), and routes to `/login`.
- **R-27 (AuthStore Concurrency & Suspension Detection)** `[TBD]`: `AuthStore` coalesces concurrent `ensureProfileLoaded()` requests via `inflightProfile`, guards state writes via `sessionEpoch` and per-operation sequence counters (`profileSeq`, `tokenLoadSeq`, `tokenMutationSeq`), syncs `AnnouncementStore` whenever `'system_announcement' in profile`, and marks `suspended: true` on `403` containing `"suspend"` inside `ensureProfileLoaded()`—whereas `loadProfile()` records `error` without flipping `suspended` `[TBD]`.
- **R-28 (Profile & PAT UI Contracts)** `[TBD]`: `ProfilePageComponent` edits only `home_country_code` and `home_currency` server-side (no UI for `display_name`), auto-saving on change with rollback on error; displays AI Assistant Setup (`/mcp`, `/llms.txt`, `/gpt-openapi.json`) ahead of active PATs (`!revoked_at`, including expired ones `[TBD]`), omits scopes from token rows, retains `lastCreatedToken` (plaintext + MCP JSON snippet) across route changes until reload/sign-out (`clearLastCreatedToken()` is never called `[TBD]`), and hides Sign Out in DEV mode.
- **R-29 (Admin Console UI Contracts & Pagination Gap)** `[TBD]`: `AdminPageComponent` provides route-scoped `AdminStore` (sequence guards + `pendingMutations` counter), shows `OWNER CONSOLE` vs `ADMIN CONSOLE`, triggers `updateUserRole` immediately on select change (without confirmation or rollback on API error `[TBD]`), confirms `suspend`, `revokeTokens`, `deleteUser` (OWNER-only), and `revokeInvite` via `AppConfirmModalComponent`, refreshes both users and invites on `deleteUser`, copies invite links as `${origin}/login?invite=<code>`, clears `inviteNote` before awaiting API response `[TBD]`, and passes no `skip`/`limit` pagination parameters (silently truncating directories above 50 users `[TBD]`).
- **R-30 (System Banner Visibility & Dismissal Persistence)** `[TBD]`: `App` suppresses topbar, bottom nav, and `AppSystemBannerComponent` on `/s/*`, `/login`, `/invite`, and signed-out Firebase states (uninvited `USER` accounts on `/invite` never see system banners `[TBD]`). `AnnouncementStore` persists `INFO` dismissals in browser-global `localStorage['tripilot:banner_dismissed_info_rev']` (surviving `AnnouncementStore.reset()` and account switches until `revision` changes `[TBD]`), while `WARNING` and `ERROR` dismissals remain session-scoped (`sessionDismissedRev`) and reappear on reload.
- **R-31 (Private Edge Security & GPT OpenAPI Pruning)**: All `/api/v1/{me,tokens,invites,admin}*` and `/mcp` responses attach `Cache-Control: no-store` and edge security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`). `GET /gpt-openapi.json` strips `/api/v1/{admin,invites,me,tokens}*` paths and recursively prunes unreferenced `#/components/schemas/*` definitions.

---

## 5. Failure, Edge & Security Invariants

1. **No Secret or Token Recovery**: PAT plaintext is returned solely in the `201` `ApiTokenCreatedResponse` and never stored; DB persists only `token_prefix` (14 chars) and SHA-256 `token_hash`.
2. **Production Fails Closed**: Missing/empty `APP_ENV` defaults to `"PROD"`, disabling `DEV_USER_ID` bearer bypass and `/api/v1/{docs,openapi.json}` while enabling rate limiting by default.
3. **Zero Nested Privilege Escalation**: PATs (`AuthMethod.PAT`) cannot read/write `/api/v1/me` (write), `/api/v1/tokens*`, `/api/v1/invites/redeem`, or `/api/v1/admin/*`; `ADMIN` cannot modify `OWNER`, other `ADMIN`s, grant `ADMIN`/`OWNER`, or delete accounts.
4. **Atomic Single-Use Invite Enforcement**: Conditional `UPDATE ... WHERE is_used IS FALSE ... RETURNING id` prevents race conditions from allowing two concurrent `USER` accounts to redeem the same `InviteCode`.
5. **Cross-Origin Token Leakage Prevention**: `authInterceptor` performs raw-path traversal checks (`\`, `.`, `..`, `%2e`) and strict origin + base-path prefix validation before attaching `Authorization: Bearer`, and never attaches tokens to `/api/v1/public/*` or external URLs.
6. **Clean Cross-Session Store Isolation**: `SessionCleanupService` wipes `OfflineCacheService` and resets all 7 root SignalStores (`AuthStore` increments `sessionEpoch` and sequence counters so in-flight responses from a signed-out session never hydrate a new session).
7. **Deterministic `OWNER` Account Deletion**: Cascade deletion explicitly clears circular `TripDay.active_option_id` FKs before deleting `Trip`s under SQLite `PRAGMA foreign_keys=ON` and PostgreSQL.

---

## 6. Ambiguities & Suspicious Behavior (`[TBD]`)

| Ref | Component / File | Observed As-Is Behavior & Ambiguity |
|---|---|---|
| `[TBD-01]` (`R-03`) | `apps/api/app/core/config.py`, `auth.py` | Comment in `config.py` claims non-empty `ALLOWED_EMAILS` causes unlisted Firebase users to receive `403`, whereas `auth.py` provisions them as `USER` (`200` on `/me`) and gates them at `require_member_auth` (`403`). |
| `[TBD-02]` (`R-03, R-07, R-17`) | `apps/api/app/core/auth.py`, `admin_service.py` | Bootstrap role promotion is strictly upward (`USER < FRIEND < ADMIN < OWNER`) and `update_user` forbids touching `OWNER`. Removing an email from `ADMIN_EMAILS` leaves DB `role="OWNER"` permanent and un-demotable via API. Also `AuthContext.is_admin(settings)` checks `admin_email_set`, whereas `require_admin_human` checks DB `user.role` only. |
| `[TBD-03]` (`R-04`) | `apps/api/app/models/user.py`, `core/auth.py` | `User.email` has no unique constraint; identity lookup is solely by `firebase_uid`, allowing duplicate `User` rows for the same email across distinct Firebase UIDs. |
| `[TBD-04]` (`R-05`) | `apps/api/app/core/auth.py` | User provisioning/sync commits `email`, upward role promotion, and `last_login_at` before active-status verification raises `403` for suspended accounts. |
| `[TBD-05]` (`R-09`) | `apps/api/app/schemas/auth.py`, `api/v1/me.py` | `UserProfileUpdate` permits explicit `null` for non-nullable `home_country_code` / `home_currency` (causing DB `IntegrityError` -> `500`), does not strip `display_name`, and does not validate ISO code format/membership. |
| `[TBD-06]` (`R-10, R-12`) | `apps/api/app/schemas/auth.py`, `api/v1/me.py` | `ApiTokenCreate.name` accepts whitespace-only strings (`min_length=1` without strip); no per-user active PAT cap exists (even though `stores-guards.spec.ts` mocks `'Token limit reached'`); `DELETE /tokens/{id}` overwrites `revoked_at` idempotently (`204`). |
| `[TBD-07]` (`R-15`) | `apps/api/app/services/admin_service.py` | `revoke_invite_code` allows revoking already-`expired` invites (`204`), overwriting status from `"expired"` to `"revoked"`. |
| `[TBD-08]` (`R-16, R-28, R-29`) | `apps/api/app/services/admin_service.py`, `profile-page.component.ts`, `admin-page.component.ts` | `active_token_count` (Admin Console) and `ProfilePageComponent.activeTokens` include expired PATs (`revoked_at IS NULL` only). Additionally, `AdminStore` / `AdminPageComponent` never pass `skip`/`limit` to `GET /admin/users`, silently truncating results beyond 50 users. |
| `[TBD-09]` (`R-19`) | `apps/api/app/services/admin_service.py` | `DELETE /admin/users/{id}` deletes DB records only; Firebase Auth user remains active and will re-provision a new `User` row upon next sign-in. |
| `[TBD-10]` (`R-20`) | `apps/api/app/models/system.py`, `schemas/admin.py` | ORM `SystemAnnouncement.message` is `String(500)`, while `AdminAnnouncementUpdate.message` and UI `<textarea>` cap at `280` chars. |
| `[TBD-11]` (`R-24`) | `apps/web/src/app/core/auth/auth.guard.ts`, `state/auth.store.ts` | `authGuard`, `inviteGuard`, and `adminGuard` drop deep-link `returnUrl` when redirecting to `/login`; `authGuard` also allows navigation if `getMe()` fails online with non-403 status (intended for offline PWA viewing, but applies on online 5xx/401); `AuthStore.loadProfile()` does not detect `403 suspended`. |
| `[TBD-12]` (`R-25`) | `apps/web/src/app/features/auth/login-page.component.ts` | Passing an invalid `< 4` char `?invite=` query param falls back to `readPendingInviteCode()`, potentially surfacing an unrelated older invite from `sessionStorage`; also `pending_invite_code` is not cleared when a `FRIEND` signs in without visiting `/invite`. |
| `[TBD-13]` (`R-28`) | `apps/web/src/app/features/profile/profile-page.component.ts`, `state/auth.store.ts` | `AuthStore.clearLastCreatedToken()` is never invoked, leaving the one-time `plaintext_token` banner and MCP snippet populated across SPA route navigation until full reload or sign-out. |
| `[TBD-14]` (`R-29`) | `apps/web/src/app/features/admin/{admin-users-panel,admin-invites-panel}.component.ts` | Role changes trigger `updateUserRole` without confirmation or UI rollback on API failure; `AdminInvitesPanelComponent` clears `inviteNote` synchronously before `createInvites` resolves/fails. |
| `[TBD-15]` (`R-30`) | `apps/web/src/app/app.ts`, `state/announcement.store.ts` | `App` hides `AppSystemBannerComponent` on `/invite` (so uninvited `USER`s never see system announcements even though `/me` returns them), and `INFO` dismissal `localStorage` key is browser-global rather than user-scoped, surviving sign-out and account switching. |
