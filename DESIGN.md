# Tripilot Design System (`DESIGN.md`)

## 1. Surface Mode & Aesthetic Thesis
- **Primary Mode**: **Operate** (high-clarity trip planning, route map workbench, expense ledger, and travel logbook).
- **Domain Thesis**: **Editorial Travel & Precision Aviation** — calm warm-alabaster paper canvas in Light Mode (`:root`), paired with a sibling **Night Aviation Logbook** Dark Mode (`:root[data-theme='dark']`), crisp `1px` hairline borders, always-dark matte ink-navy topbar and cockpit heroes with burnished champagne gold accents, and translucent frosted glass map/navigation chrome.

All visual tokens live in [`apps/web/src/styles/tokens.css`](apps/web/src/styles/tokens.css), shared UI primitives live in [`apps/web/src/styles/components.css`](apps/web/src/styles/components.css), global utilities and MapLibre glass controls live in [`apps/web/src/styles.scss`](apps/web/src/styles.scss), and the Angular Material M3 token bridge lives in [`apps/web/src/styles/material-theme.scss`](apps/web/src/styles/material-theme.scss).

---

## 2. Suite Spine vs. Domain Skin Architecture

### Suite Spine (Shared Across Product Family)
- **Canonical Semantic Tokens**: `--color-danger`, `--color-danger-light`, `--color-danger-soft`, `--color-danger-ink`, `--color-on-danger`, `--color-scrim`, `--radius-xs`..`--radius-pill`, `--space-1`..`--space-6`, `--control-height` (`40px`).
- **Shared Typography & Single Icon Font Core**: `--font-sans` (`Inter` + CJK system fallback), `--font-mono` (`JetBrains Mono`), and `--font-icon` (`Material Symbols Rounded` via `.ms-icon` only).
- **Mandatory 3-Way Theme Switcher (`light | dark | system`)**:
  - Two-layer zero-FOUC bootstrap: synchronous `<script src="theme-init.js"></script>` in `<head>` sets `document.documentElement.dataset.theme` and `<meta name="theme-color">` before first paint, paired with `provideAppInitializer(() => inject(ThemeService).init())` in [`app.config.ts`](apps/web/src/app/app.config.ts) (`localStorage` key `tripilot.theme`, default `'system'`).
  - Live OS `(prefers-color-scheme: dark)` tracking when `'system'` is active.
  - Synchronized `<meta name="theme-color">` (`#162136` Light / `#121721` Dark) and `document.documentElement.dataset['theme']`.
  - Transient `html.theme-switching` class (two `requestAnimationFrame`s / `80ms` fallback) in `styles.scss` to suppress transition flashes without `!important`.
  - Accessible `aria-pressed` 3-segment control in both the topbar account menu (`App`) and Settings (`ProfilePageComponent`).
- **Unified Suite Chrome & Concise Release Notes**: Consistent Account, Settings, AI-Connect (MCP Setup), and Release Notes (`AppModalComponent`) entry points; release notes grouped by outcome at 1–2 concise lines per bullet.
- **Loading Skeleton + Centered `.empty-state` Contract**:
  - Loading states use geometry-matched skeletons (`role="status" aria-busy="true"` with `.skeleton-line` / `.skeleton-block` and `prefers-reduced-motion` static fallback).
  - Empty states use centered `.empty-state` (or `.empty-state.empty-state--inline` inside cards/modals) with constrained `36ch` copy and one clear primary CTA where applicable.

### Domain Skin (Tripilot-Owned)
- **Palette**: Warm alabaster paper (`#f8f7f4`), matte ink-navy (`#162136`) cockpit heroes, burnished champagne gold (`#c4924c` / `#d9ac67`) accents, and Night Aviation Logbook dark mode (`#121721`).
- **Editorial Display Font**: `--font-display` (`'Newsreader', 'Noto Serif TC', 'Songti TC', Georgia, serif`) reserved for page titles, trip card titles, day chapter themes, and hero KPI numerals.
- **Glass / Blur Policy**: Permitted strictly on the translucent matte navy topbar (`rgba(20, 29, 46, 0.94)` + `backdrop-filter: blur(14px)`), `--color-surface-glass` sticky headers / `AppConnectivityPillComponent` floating status pill / mobile bottom navigation / MapLibre +/- zoom controls (`blur(8px–12px)`), and `--color-scrim` modal overlays (`blur(3px)`), with high-opacity fallback colors (`0.92–0.94`) for readability without blur support.
- **Layout Topology**: Split itinerary timeline + live MapLibre GL JS canvas on desktop (`>= 1024px`) with mobile bottom-sheet map toggle; hairline editorial dossier/ledger spreads for Trip Brief, Prep Checklist, Expenses, and Logbook.

---

## 3. Color Palette & Sibling Theme Scopes

Tripilot ships Light Mode (`:root`, `color-scheme: light`) and Night Aviation Logbook Dark Mode (`:root[data-theme='dark']`, `color-scheme: dark`) as a true sibling system—never via `filter: invert()`, `#000000`/`#ffffff` dark extremes, or JS-injected single-theme RGB tokens.

### Surfaces, Hairlines, Washes & Elevation

| Token | Light Mode (`:root`) | Dark Mode (`:root[data-theme='dark']`) | Role |
|---|---|---|---|
| `--color-bg` | `#f8f7f4` | `#121721` | Primary app canvas |
| `--color-surface` | `#ffffff` | `#1a2130` | Elevated cards, modals, panels (`+3–4%` lightness in dark) |
| `--color-surface-alt` | `#f3f1ec` | `#1f2839` | Secondary quiet card/empty-state wells |
| `--color-surface-muted` | `#eeece6` | `#242e42` | Segmented tracks, chip wells & skeleton bars |
| `--color-surface-glass` | `rgba(248, 247, 244, 0.94)` | `rgba(18, 23, 33, 0.92)` | Frosted floating bars, connectivity pill, mobile nav & map controls |
| `--color-border-soft` | `rgba(20, 24, 31, 0.06)` | `rgba(248, 247, 244, 0.07)` | Softest hairline separators |
| `--color-border` | `rgba(20, 24, 31, 0.09)` | `rgba(248, 247, 244, 0.12)` | `1px` hairline dividers & card outlines |
| `--color-input-border` | `rgba(20, 24, 31, 0.12)` | `rgba(248, 247, 244, 0.2)` | Default form field border |
| `--color-border-strong` | `rgba(20, 24, 31, 0.18)` | `rgba(248, 247, 244, 0.3)` | Emphasized hairline borders & hover outlines |
| `--color-input-border-hover` | `rgba(20, 24, 31, 0.24)` | `rgba(248, 247, 244, 0.38)` | Hover form field border |
| `--color-hover-wash` | `rgba(20, 24, 31, 0.055)` | `rgba(248, 247, 244, 0.07)` | Interactive hover/focus row & icon washes |
| `--color-chip-idle` | `rgba(20, 24, 31, 0.04)` | `rgba(248, 247, 244, 0.05)` | Idle day/filter chip background |
| `--color-chip-hover` | `rgba(20, 24, 31, 0.08)` | `rgba(248, 247, 244, 0.1)` | Hover day/filter chip background |
| `--color-scrim` | `rgba(20, 29, 46, 0.5)` | `rgba(8, 12, 20, 0.68)` | Modal dialog backdrop scrim |
| `--color-pin-fg` | `#ffffff` | `#121721` | Map pin & badge foreground icon/numeral |
| `--color-pin-border` | `#ffffff` | `#121721` | Map pin outer crisp ring |
| `--shadow-card` | `0 1px 2px rgba(20, 24, 31, 0.04)` | `0 1px 2px rgba(4, 7, 13, 0.36)` | Subtle card hairline shadow |
| `--shadow-float` | `0 12px 32px rgba(20, 24, 31, 0.12)` | `0 16px 38px rgba(4, 7, 13, 0.56)` | Popover, dropdown, sheet & modal elevation |
| `--shadow-thumb` | `0 1px 3px rgba(15, 23, 42, 0.08)` | `0 1px 3px rgba(4, 7, 13, 0.42)` | Active segmented control thumb |

### Ink, Primary, Cockpit Hero, Accent & Danger Tokens

| Token | Light Mode (`:root`) | Dark Mode (`:root[data-theme='dark']`) | Role |
|---|---|---|---|
| `--color-primary` | `#162136` | `#d9ac67` | Primary CTA fill & active indicator |
| `--color-primary-hover` | `#253552` | `#e6be7e` | Primary CTA hover fill |
| `--color-primary-tint` | `#eef3fa` | `rgba(217, 172, 103, 0.15)` | Quiet active/selected well & focus halo |
| `--color-heading` | `#162136` | `#f2efe9` | Neutral headings, titles, KPI values & active tab ink |
| `--color-text-primary` | `#14181f` | `rgba(248, 247, 244, 0.92)` | Primary body & card copy |
| `--color-text-secondary` | `#454e5d` | `#a9b4c6` | Secondary copy, labels, icons |
| `--color-text-muted` | `#5e6673` | `#8896ac` | Muted metadata & placeholders |
| `--color-on-primary` | `#ffffff` | `#121721` | High-contrast ink on `--color-primary` fills |
| `--color-topbar-bg` | `rgba(20, 29, 46, 0.94)` | `rgba(14, 19, 29, 0.92)` | Matte translucent deep-navy top navigation bar |
| `--color-topbar-text` | `#f8fafc` | `#f2efe9` | High-contrast text/icons on topbar |
| `--color-topbar-border` | `rgba(200, 155, 91, 0.24)` | `rgba(217, 172, 103, 0.24)` | Champagne gold hairline under topbar |
| `--color-hero-bg` | `#162136` | `#172235` | Always-dark cockpit-navy hero (Stats, Admin, Boarding Pass, Login Showcase) |
| `--color-hero-border` | `#253552` | `rgba(217, 172, 103, 0.24)` | Cockpit hero hairline edge |
| `--color-on-hero` | `#f8fafc` | `#f2efe9` | High-contrast foreground on cockpit hero surfaces |
| `--color-accent` | `#c4924c` | `#d9ac67` | Burnished champagne gold for highlights & bars |
| `--color-accent-ink` | `#8b652d` | `#e8c78e` | Contrast-safe gold text on surface/soft backgrounds |
| `--color-accent-light` | `#f3d7a4` | `#f3d7a4` | Soft gold accent on dark cockpit surfaces |
| `--color-accent-soft` | `#faf3e8` | `rgba(217, 172, 103, 0.16)` | Subtle warm gold surface fill |
| `--color-accent-tint` | `rgba(196, 146, 76, 0.12)` | `rgba(217, 172, 103, 0.14)` | Translucent champagne gold tint |
| `--color-accent-border` | `rgba(196, 146, 76, 0.34)` | `rgba(217, 172, 103, 0.36)` | Gold-tinted border for badges & banners |
| `--color-focus-ring` | `#8b652d` | `#d9ac67` | Accessible `>= 3:1` keyboard focus ring on surface/canvas |
| `--color-focus-ring-on-dark` | `#f3d7a4` | `#f3d7a4` | Accessible keyboard focus ring on dark topbar/hero surfaces |
| `--color-danger` | `#c84b3b` | `#f07163` | Destructive actions, required asterisks, free-cancel warnings |
| `--color-danger-light` | `#fecaca` | `#fecaca` | Light danger border/highlight |
| `--color-danger-soft` | `#fdf2f0` | `rgba(240, 113, 99, 0.16)` | Danger banner/button soft background |
| `--color-danger-ink` | `#8a2c20` | `#fca5a5` | High-contrast danger ink on `--color-danger-soft` |
| `--color-on-danger` | `#ffffff` | `#121721` | High-contrast ink on solid `--color-danger` fills |
| `--select-chevron` | Stroke `#454e5d` SVG | Stroke `#a9b4c6` SVG | Native `<select>` dropdown chevron icon |

> **Neutral vs. Primary Rule**: Never use `--color-primary` for neutral page headings, KPI numerals, or active card titles; always use `--color-heading` (because `--color-primary` flips from ink-navy in Light Mode to champagne gold in Dark Mode for primary CTAs). Always-dark cockpit surfaces use `--color-hero-bg` + `--color-on-hero` + `--color-hero-border` (and `--color-topbar-*` for the topbar) so they never invert into light cards.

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

### Dedicated Map Tokens

| Token | Light Mode (`:root`) | Dark Mode (`:root[data-theme='dark']`) | Role |
|---|---|---|---|
| `--color-map-route` | `#162136` | `#8cbaf9` | Primary itinerary route line |
| `--color-map-stay-leg` | `#8b652d` | `#d9ac67` | Lodging / stay transfer leg |
| `--color-map-pin-selected` | `#8b652d` | `#f2efe9` | Selected itinerary pin ring/accent |
| `--color-map-stay-selected` | `#162136` | `#e0f2fe` | Selected stay marker accent |
| `--color-map-flight-border` | `#c4924c` | `#f2efe9` | Flight marker border |
| `--color-map-departure-border` | `#162136` | `#8cbaf9` | Departure marker border |

### Outdoor High-Contrast Showcard (`--color-showcard-*`)

`LocalNameCardModalComponent` intentionally locks to Tripilot light paper (`#ffffff` / `#f8f7f4`) and ink-navy (`#162136`) via `color-scheme: light` even when Dark Mode is active, ensuring maximum outdoor daylight legibility when handing a phone to drivers or venue staff.

| Token | Value (Light & Dark Locked) | Role |
|---|---|---|
| `--color-showcard-bg` | `#ffffff` | Primary showcard paper surface |
| `--color-showcard-surface` | `#f8f7f4` | Showcard footer & close button surface |
| `--color-showcard-ink` | `#162136` | Primary local-name & code ink |
| `--color-showcard-ink-secondary` | `#454e5d` | Original title & address ink |
| `--color-showcard-ink-muted` | `#5e6673` | Confirmation/ref label ink |
| `--color-showcard-border` | `rgba(20, 24, 31, 0.11)` | Subtle showcard hairlines |
| `--color-showcard-border-strong` | `rgba(20, 24, 31, 0.22)` | Quiet action outline & drag handle |
| `--color-showcard-hover` | `rgba(20, 24, 31, 0.055)` | Quiet action & close button hover wash |
| `--color-showcard-btn-bg` | `#162136` | Primary showcard CTA background |
| `--color-showcard-btn-hover` | `#253552` | Primary showcard CTA hover background |
| `--color-showcard-btn-fg` | `#ffffff` | Primary showcard CTA ink |
| `--color-showcard-accent-bg` | `#faf3e8` | Copied feedback soft gold wash |
| `--color-showcard-accent-ink` | `#8b652d` | Copied feedback ink & border |
| `--color-showcard-focus` | `#8b652d` | Keyboard focus ring inside light showcard |

---

## 4. Component & Accessibility Stack (Synchronized with Implementation)
- **Angular Material M3 (`@angular/material`)**: Used for `MatSelect`, `MatDatepicker`, and `MatTimepicker` via `--mat-sys-*` token bridging and official `mat.form-field-overrides` / `mat.datepicker-overrides` / `mat.timepicker-overrides` / `mat.select-overrides` / `mat.option-overrides` / `mat.icon-button-overrides` in `material-theme.scss` (zero `::ng-deep`, zero `!important`).
- **Angular CDK (`@angular/cdk`)**: Powers `CdkTrapFocus` inside `AppModalComponent` and `LocalNameCardModalComponent`, `@angular/cdk/overlay` (`CdkOverlayOrigin` / `CdkConnectedOverlay`) for overflow menus and pickers, `@angular/cdk/a11y` keyboard navigation (`handleTablistKeydown`, `handleMenuKeydown`), and `@angular/cdk/drag-drop` for itinerary slot reordering (paired with single-pointer up/down button alternatives).
- **`AppModalComponent` (`apps/web/src/app/shared/modal.component.ts`)**: Centered modal on desktop (`>= 640px`), bottom sheet on mobile (`max-height: 90dvh`, `overscroll-behavior: contain`, safe-area padding), focus capture/restoration, `Escape` dismissal, and built-in non-native inline `[dirty]` close-guard bar (`modal.unsavedChangesPrompt`).
- **`LocalNameCardModalComponent` (`apps/web/src/app/shared/local-name-card-modal.component.ts` + `.css`)**: Editorial light-paper showcard (`2px` `--color-accent` top hairline, `--color-showcard-*` tokens) with mobile swipe-to-dismiss bottom sheet (`< 640px`), desktop centered modal (`>= 640px`), `CdkTrapFocus`, `Escape`/backdrop dismissal, compositor-only `showcard-enter` animation (`prefers-reduced-motion: reduce` safe), contextual inline address-copy button, and a balanced 2-action footer (50/50 grid on mobile, right-aligned on desktop).
- **Itinerary Micro-Signifiers (`components.css` & Itinerary Cards)**:
  - `.local-name-pill`: `--radius-sm` split chip pairing the local venue name (opens `LocalNameCardModalComponent`) with a one-tap copy button.
  - Today Progress markers: `today-current` (warm champagne hairline + subtle wash on the active stop), `today-next` (calm emphasized border on the upcoming stop), and `day-chip.is-today` (gold pip indicator on today's day selector).
- **MapLibre GL JS (`ItineraryMapComponent`)**: Paired Positron (Light) and Fiord (Dark) vector styles with camera-preserving style switch on `ThemeService.resolvedTheme()`, visible attribution, `role="region"` + `aria-label`, and `prefers-reduced-motion` instant camera fallback.

---

## 5. Typography, Geometry & Spacing

- **Display / Editorial Serif (`--font-display`)**: `'Newsreader', 'Noto Serif TC', 'Songti TC', Georgia, serif`
- **UI Sans (`--font-sans`)**: `'Inter', 'PingFang TC', 'Microsoft JhengHei', 'Noto Sans CJK TC', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`
- **Monospace (`--font-mono`)**: `'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace`
- **Icon Font (`--font-icon`)**: `'Material Symbols Rounded'`
- **Card Type Scale**: `--text-card-hero: 1.3rem`, `--text-card-title: 0.98rem`, `--text-card-body: 0.84rem`, `--text-card-meta: 0.78rem`, `--text-badge: 0.71rem`
- **Weight Discipline**: Cap weights at `600` (ban `700`/`800`); apply `.tabular-nums` to dates, times, distances, counts, and currency amounts.
- **Radii**: `--radius-xs: 5px`, `--radius-sm: 7px`, `--radius-md: 12px`, `--radius-lg: 16px`, `--radius-pill: 9999px`
- **Spacing & Shell Chrome**: `--space-1: 4px`, `--space-2: 8px`, `--space-3: 12px`, `--space-4: 16px`, `--space-5: 24px`, `--space-6: 32px`, `--control-height: 40px`, `--topbar-height: 48px` (`54px` at `>= 768px`), `--nav-bottom-height: 54px` (`60px` at `>= 768px`).

---

## 6. Domain Rules & Non-Goals
- **85–90% neutral canvas + elevated surfaces + crisp ink**; zero thick colored left stripes on cards or toasts (use `7px` semantic dots + matching map pins, plus subtle `2px` `--color-accent` top hairline on the showcard and `today-current` / `today-next` / `day-chip.is-today` Today Progress micro-signifiers).
- **Zero native browser popups**: Ban `confirm()` / `alert()`; use Undo or `AppConfirmModalComponent` / `AppModalComponent` dirty-close guard.
- **Zero AI-slop clichés**: No purple-cyan gradients, no neon glassmorphism, no emoji UI icons, no marketing heroes inside app workspaces, no `::ng-deep`, no `!important`, and no `transition: all`.
- **Microcopy**: Concise, confident copy (`尚未新增住宿`, 3–8 word empty states, zero tutorial parentheses in placeholders).
