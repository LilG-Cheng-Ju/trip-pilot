# Frontend Guide (`apps/web`)

Angular 22 PWA using `provideZonelessChangeDetection()`, standalone components, Signals, `@ngrx/signals`, MapLibre GL, and Vitest.

## Architecture (`apps/web/src/app/`)
- `app.routes.ts` & `workspace.routes.ts`: Public routes (`/login`, `/invite` + `inviteGuard`, `/s/:shareToken`) and lazy-loaded authenticated routes (`authGuard`, `adminGuard`) sharing Material date/form-field providers.
- `core/`: `api/` (`TripilotApiService`, `authInterceptor`, `backendWakeInterceptor`), `auth/` (`AuthSessionService`, guards, `SessionCleanupService`), `cache/offline-cache.service.ts`, `config/` (`runtime-config.ts`, generated release files), `fx/fx-rate-resolver.service.ts`, `i18n/` (`I18nService`, `messages.en.ts`, `messages.zh-tw.ts`), `network/`, `pwa/`, `services/` (`ThemeService`, `NavigationPreferenceService`), `utils/`.
- `state/`: 7 root SignalStores (`auth.store.ts`, `trip.store.ts`, `itinerary.store.ts`, `checklist.store.ts`, `expense.store.ts`, `stats.store.ts`, `announcement.store.ts`), route-scoped `admin.store.ts`, and feature slices (`state/itinerary/`, `state/checklist/`, `state/expense/`, `state/admin/`). Async loads/mutations guard stale responses with sequence counters (`loadTripSeq`, `mutationSeq`) and cache snapshots in `OfflineCacheService`.
- `features/`: `auth`, `trips`, `itinerary`, `expenses`, `stats`, `profile`, `admin`, `share`.
- `shared/`: `AppModalComponent`, `AppConfirmModalComponent`, `LocalNameCardModalComponent`, `AirportPickerComponent`, `CountryPickerComponent`, date/time/select inputs, banners, toasts.

## `DESIGN.md` & Quality Gates
- **Design System**: Read [../../DESIGN.md](../../DESIGN.md) before UI/CSS edits. Maintain Light (`:root`) and Night Aviation Logbook Dark (`:root[data-theme='dark']`) sibling tokens in [src/styles/tokens.css](src/styles/tokens.css), use `--color-heading` (never `--color-primary`) for neutral headings/KPIs, cap font-weight at `600`, apply `.tabular-nums` to dates/times/amounts, and lock `LocalNameCardModalComponent` to `--color-showcard-*`.
- **Hard Bans**: Zero `confirm()`/`alert()`, zero `::ng-deep`, zero `!important`, zero `transition: all`, zero TypeScript `any` (`eslint.config.mjs`), and Material Symbols Rounded (`.ms-icon`) icons only.
- **i18n & Releases**: Keep `messages.en.ts` and `messages.zh-tw.ts` key-synced (`messages.spec.ts`). Update root `releases.json` + `node ../../scripts/sync-releases.mjs` instead of editing `*.generated.ts`.
- **Specs**: Consult [../../docs/specs/INDEX.md](../../docs/specs/INDEX.md) before modifying feature/store flows.

## Verified Commands (run inside `apps/web/`)
```bash
npm ci --no-audit --no-fund
npx tsc -p tsconfig.app.json --noEmit && npx tsc -p tsconfig.spec.json --noEmit
npm run lint
npx ng test --watch=false
npm run build
```
