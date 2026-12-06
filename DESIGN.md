# Tripilot Design System (`DESIGN.md`)

**Surface Mode**: **Operate** (high-clarity trip planning, expense ledger, and travel logbook).
**Aesthetic Direction**: **Editorial Travel & Precision Aviation** — calm warm-alabaster paper canvas in Light Mode (`:root`), paired with a sibling **Night Aviation Logbook** Dark Mode (`:root[data-theme='dark']`), crisp `1px` hairline borders, always-dark matte ink-navy topbar and cockpit heroes with burnished champagne gold accents, and high-contrast editorial typography.

All visual tokens live in [`apps/web/src/styles/tokens.css`](apps/web/src/styles/tokens.css), reusable UI primitives live in [`apps/web/src/styles/components.css`](apps/web/src/styles/components.css), and the Angular Material M3 token bridge lives in [`apps/web/src/styles/material-theme.scss`](apps/web/src/styles/material-theme.scss).

---

## 1. Color Palette & Sibling Theme Scopes

Tripilot ships Light Mode (`:root`, `color-scheme: light`) and Night Aviation Logbook Dark Mode (`:root[data-theme='dark']`, `color-scheme: dark`) as a true sibling system—never via `filter: invert()` or pure `#000000` / `#ffffff` extremes in dark mode.

### Surfaces, Hairlines, Washes & Elevation

| Token | Light Mode (`:root`) | Dark Mode (`:root[data-theme='dark']`) | Role |
|---|---|---|---|
| `--color-bg` | `#f8f7f4` | `#121721` | Primary app canvas |
| `--color-surface` | `#ffffff` | `#1a2130` | Elevated cards, modals, panels (`+3–4%` lightness in dark) |
| `--color-surface-alt` | `#f3f1ec` | `#1f2839` | Secondary quiet card/empty-state wells & skeleton base |
| `--color-surface-muted` | `#eeece6` | `#242e42` | Segmented tracks, chip wells & skeleton pulse |
| `--color-surface-glass` | `rgba(248, 247, 244, 0.94)` | `rgba(18, 23, 33, 0.92)` | Frosted floating bars, mobile nav & map controls |
| `--color-border-soft` | `rgba(20, 24, 31, 0.06)` | `rgba(248, 247, 244, 0.07)` | Softest hairline separators |
| `--color-border` | `rgba(20, 24, 31, 0.09)` | `rgba(248, 247, 244, 0.12)` | `1px` hairline dividers & card outlines |
| `--color-input-border` | `rgba(20, 24, 31, 0.12)` | `rgba(248, 247, 244, 0.2)` | Default form field border |
| `--color-border-strong` | `rgba(20, 24, 31, 0.18)` | `rgba(248, 247, 244, 0.3)` | Emphasized hairline borders & hover outlines |
| `--color-input-border-hover` | `rgba(20, 24, 31, 0.24)` | `rgba(248, 247, 244, 0.38)` | Hover form field border |
| `--color-hover-wash` | `rgba(20, 24, 31, 0.055)` | `rgba(248, 247, 244, 0.07)` | Interactive hover/focus row & icon washes |
| `--color-chip-idle` | `rgba(20, 24, 31, 0.04)` | `rgba(248, 247, 244, 0.05)` | Idle day/filter chip background |
| `--color-chip-hover` | `rgba(20, 24, 31, 0.08)` | `rgba(248, 247, 244, 0.1)` | Hover day/filter chip background |
| `--color-backdrop` | `rgba(20, 29, 46, 0.5)` | `rgba(8, 12, 20, 0.68)` | Modal dialog backdrop scrim |
| `--color-pin-fg` | `#ffffff` | `#121721` | Map pin & badge foreground icon/numeral |
| `--color-pin-border` | `#ffffff` | `#121721` | Map pin outer crisp ring |
| `--shadow-card` | `0 1px 2px rgba(20, 24, 31, 0.04)` | `0 1px 2px rgba(4, 7, 13, 0.36)` | Subtle card hairline shadow |
| `--shadow-float` | `0 12px 32px rgba(20, 24, 31, 0.12)` | `0 16px 38px rgba(4, 7, 13, 0.56)` | Popover, dropdown, sheet & modal elevation |
| `--shadow-thumb` | `0 1px 3px rgba(15, 23, 42, 0.08)` | `0 1px 3px rgba(4, 7, 13, 0.42)` | Active segmented control thumb |

### Ink, Primary, Cockpit Hero, Accent & Alert Tokens

| Token | Light Mode (`:root`) | Dark Mode (`:root[data-theme='dark']`) | Role |
|---|---|---|---|
| `--color-primary` | `#162136` | `#d9ac67` | Primary CTA fill, active focus ring & accent indicator |
| `--color-primary-soft` | `#253552` | `#e6be7e` | Primary CTA hover fill |
| `--color-primary-tint` | `#eef3fa` | `rgba(217, 172, 103, 0.15)` | Quiet active/selected well & focus halo |
| `--color-heading` | `#162136` | `#f2efe9` | Neutral headings, titles, KPI values & active tab ink |
| `--color-text-primary` | `#14181f` | `rgba(248, 247, 244, 0.92)` | Primary body & card copy |
| `--color-text-secondary` | `#525b6b` | `#a9b4c6` | Secondary copy, labels, icons |
| `--color-text-muted` | `#8b93a1` | `#8896ac` | Muted metadata & placeholders |
| `--color-text-on-primary` | `#ffffff` | `#121721` | High-contrast ink on `--color-primary` fills |
| `--color-topbar-bg` | `rgba(20, 29, 46, 0.94)` | `rgba(14, 19, 29, 0.92)` | Matte translucent deep-navy top navigation bar |
| `--color-topbar-text` | `#f8fafc` | `#f2efe9` | High-contrast text/icons on topbar |
| `--color-topbar-border` | `rgba(200, 155, 91, 0.24)` | `rgba(217, 172, 103, 0.24)` | Champagne gold hairline under topbar |
| `--color-hero-bg` | `#162136` | `#172235` | Always-dark cockpit-navy hero (Stats, Admin, Boarding Pass, Login Showcase) |
| `--color-hero-border` | `#253552` | `rgba(217, 172, 103, 0.24)` | Cockpit hero hairline edge |
| `--color-on-hero` | `#f8fafc` | `#f2efe9` | High-contrast foreground on cockpit hero surfaces |
| `--color-accent` | `#c4924c` | `#d9ac67` | Burnished champagne gold for highlights, bars & focus rings |
| `--color-accent-ink` | `#8b652d` | `#e8c78e` | Contrast-safe gold text on surface/soft backgrounds |
| `--color-accent-light` | `#f3d7a4` | `#f3d7a4` | Soft gold accent on dark cockpit surfaces |
| `--color-accent-soft` | `#faf3e8` | `rgba(217, 172, 103, 0.16)` | Subtle warm gold surface fill |
| `--color-accent-tint` | `rgba(196, 146, 76, 0.12)` | `rgba(217, 172, 103, 0.14)` | Translucent champagne gold tint |
| `--color-accent-border` | `rgba(196, 146, 76, 0.34)` | `rgba(217, 172, 103, 0.36)` | Gold-tinted border for badges & banners |
| `--color-alert` | `#c84b3b` | `#f07163` | Destructive actions, required asterisks, free-cancel warnings |
| `--color-alert-light` | `#fecaca` | `#fecaca` | Light alert border/highlight |
| `--color-alert-soft` | `#fdf2f0` | `rgba(240, 113, 99, 0.16)` | Alert banner/button soft background |
| `--color-alert-ink` | `#8a2c20` | `#fca5a5` | High-contrast alert ink on `--color-alert-soft` |
| `--color-on-alert` | `#ffffff` | `#121721` | High-contrast ink on solid `--color-alert` fills |
| `--select-chevron` | Stroke `#525b6b` SVG | Stroke `#a9b4c6` SVG | Native `<select>` dropdown chevron icon |

> **Neutral vs. Primary Rule**: Never use `--color-primary` for neutral page headings, KPI numerals, or active card titles; always use `--color-heading` (because `--color-primary` flips from ink-navy in Light Mode to champagne gold in Dark Mode for primary CTAs). Always-dark cockpit surfaces (topbar, logbook hero, admin hero, flight boarding pass, login showcase) use `--color-hero-bg` + `--color-on-hero` + `--color-hero-border` (and `--color-topbar-*` for the topbar) so they never invert into light cards or lose text contrast.

### 7 Semantic Item & Map Colors (1:1 Card Dot ↔ Map Pin Sync)

| Token | Light Mode | Dark Mode | Paired Ink / Tint Tokens (Light / Dark) | Item / Category |
|---|---|---|---|---|
| `--item-flight` | `#162136` | `#7aa7f7` | `--color-air-track`: `#93b4ec` / `#93b4ec` | `FLIGHT` / air-route track |
| `--item-reserved` | `#2f5fb3` | `#5fa0f5` | `--category-transit-ink`: `#244b8f` / `#8cbaf9`<br>`--category-transit-tint`: `rgba(47, 95, 179, 0.11)` / `rgba(95, 160, 245, 0.16)` | `RESERVED_TRANSIT` / `TRANSIT` |
| `--item-stay` | `#c4924c` | `#d9ac67` | `--category-lodging-ink`: `#8b652d` / `#e8c78e`<br>`--category-lodging-tint`: `rgba(196, 146, 76, 0.12)` / `rgba(217, 172, 103, 0.16)` | `STAY` / `LODGING` |
| `--item-food` | `#d45d42` | `#ee8468` | `--category-food-ink`: `#b3442c` / `#f7ab96`<br>`--category-food-tint`: `rgba(212, 93, 66, 0.11)` / `rgba(238, 132, 104, 0.16)` | `FOOD` |
| `--item-spot` | `#2e7d62` | `#4ec29a` | `--category-activity-ink`: `#22634d` / `#7ee0bc`<br>`--category-activity-tint`: `rgba(46, 125, 98, 0.11)` / `rgba(78, 194, 154, 0.16)` | `SPOT` / `ACTIVITY` |
| `--category-shopping` | `#7c5cbf` | `#a98eda` | `--category-shopping-ink`: `#5f429c` / `#cbb8f0`<br>`--category-shopping-tint`: `rgba(124, 92, 191, 0.12)` / `rgba(169, 142, 218, 0.16)` | `SHOPPING` |
| `--category-other` | `#8b93a1` | `#9aa6ba` | `--category-other-ink`: `#525b6b` / `#c1cad8` | `OTHER` |

### Restraint Rule
- **85–90% neutral canvas + elevated surfaces + crisp ink.**
- Never use thick colored left stripes on cards or toasts — pair a quiet `7px` semantic dot on each card with the matching colored pin on the interactive map.

---

## 2. Theme Runtime & Map Style Synchronization

### `ThemeService` (`apps/web/src/app/core/services/theme.service.ts`)
- **Preferences & Persistence**: Supports `'light' | 'dark' | 'system'` (defaults to `'system'`), persisted in `localStorage` under `tripilot.theme` (`THEME_STORAGE_KEY`).
- **Pre-Render Initialization**: Registered via `provideAppInitializer(() => inject(ThemeService).init())` in `app.config.ts` so `data-theme` is applied synchronously before first render and live-tracks OS `(prefers-color-scheme: dark)` changes when set to `'system'`.
- **DOM & PWA Chrome Sync**: Sets `document.documentElement.dataset['theme']` (`'light'` or `'dark'`) and updates `<meta name="theme-color">` (`#F8F7F4` in Light Mode, `#121721` in Dark Mode).
- **Flash-Free Toggling**: Adds `html.theme-switching` for two animation frames (with an `80ms` fallback) in `styles.scss` to suppress `transition-duration` during theme switches without `!important`.
- **Switcher Entry Points**: Exposed in both the topbar account menu (`App` component) and Profile Preferences (`ProfilePageComponent`) as an accessible 3-way `aria-pressed` segmented control (`Light` / `Dark` / `System`).

### MapLibre GL JS Basemap Sync (`ItineraryMapComponent`)
- **Paired Vector Styles**:
  - Light Mode: `https://tiles.openfreemap.org/styles/positron`
  - Dark Mode: `https://tiles.openfreemap.org/styles/fiord`
- **Camera-Preserving Style Switch**: When `ThemeService.resolvedTheme()` changes, `ItineraryMapComponent` calls `map.setStyle(nextStyleUrl)` only if the style URL actually changed, waits for `style.load`, and re-attaches route GeoJSON sources/layers (`day-route-source`, `stay-leg-source`) with freshly resolved theme tokens—preserving the user's current camera center and zoom without resetting bounds.

---

## 3. Typography & Type Scale

- **Display / Editorial Serif (`--font-display`)**: `'Newsreader', 'Noto Serif TC', 'Songti TC', Georgia, serif` — page titles, trip card titles, dashboard hero KPI numerals, expenses hero total.
- **UI Sans (`--font-sans`)**: `'Inter', 'PingFang TC', 'Microsoft JhengHei', 'Noto Sans CJK TC', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif` — body copy, controls, itinerary items.
- **Monospace (`--font-mono`)**: `'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace` — IATA codes, versions, API tokens, invite codes.

### Centralized Card Type Scale
- `--text-card-hero: 1.3rem` (Trip card serif title)
- `--text-card-title: 0.98rem` (Itinerary card title)
- `--text-card-body: 0.84rem` (Notes & body copy, `line-height: 1.55`)
- `--text-card-meta: 0.78rem` (Unified size for destinations, dates, addresses)
- `--text-badge: 0.71rem` (Compact category, country, day, and countdown pills)

### Weight Discipline
- Cap weights at `600` for headings, card titles, primary CTAs, and active tabs (ban `700`/`800`).
- Use `500` for secondary buttons, form labels, and metadata chips; `400` for body/addresses.
- Always apply `.tabular-nums` to dates, times, distances, counts, and currency amounts.

---

## 4. Geometry, Spacing & Chrome

- **Unified Radii Grammar**: `--radius-xs: 5px`, `--radius-sm: 7px`, `--radius-md: 12px`, `--radius-lg: 16px`, `--radius-pill: 9999px`
  - **Containers (`--radius-md` / `--radius-lg`)**: Cards, panels, modals, dropdown menus.
  - **Controls & Chips (`--radius-sm`)**: All rectangular buttons, segmented control tracks, form inputs, day ticks, and selectable chips.
  - **Thumbs & Badges (`--radius-xs`)**: Active thumbs inside segmented controls and compact inline metadata badges.
  - **Circles & Floating Map Chrome (`--radius-pill` / `50%`)**: Map pins/overlays, circular avatars/icon buttons, status dots, and progress bars.
- **Spacing Scale**: `--space-1: 4px`, `--space-2: 8px`, `--space-3: 12px`, `--space-4: 16px`, `--space-5: 20px`, `--space-6: 24px`.
- **Shell Chrome Heights**: `--topbar-height: 48px` (`54px` at `>= 768px`), `--nav-bottom-height: 54px` (`60px` at `>= 768px`).
- **Elevation & Borders**: Crisp `1px solid var(--color-border)` + light elevation (`--shadow-card`, `--shadow-float`) in Light Mode, and stepped surface lightness (`#121721 -> #1a2130 -> #1f2839 -> #242e42`) with translucent off-white hairlines (`rgba(248, 247, 244, 0.07–0.30)`) in Dark Mode.
- **Chrome**: Translucent frosted glass (`backdrop-filter: blur(14px)`) for the matte navy topbar and `--color-surface-glass` mobile bottom navigation / map controls.
- **CSS Craft Floor**: Zero `::ng-deep`, zero `!important`, zero `transition: all`.

---

## 5. Microcopy & Voice Rules

1. **Cut filler in half**: Write `尚未新增住宿`, never multi-sentence instructional walls.
2. **No tutorial parentheses in placeholders**: Keep placeholders concise and natural.
3. **Confident, quiet empty states**: 3–8 words maximum.
4. **No technical jargon in user-facing labels**: Use `設定`, `儀表板`, `Personal API Tokens`.
