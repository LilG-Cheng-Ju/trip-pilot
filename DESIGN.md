# Tripilot Design System (`DESIGN.md`)

**Aesthetic Direction**: **Editorial Travel & Precision Aviation** (calm warm-alabaster paper canvas, crisp hairline borders, matte deep ink-navy topbar with burnished champagne gold accents, and high-contrast editorial typography).

All visual tokens live in [`apps/web/src/styles/tokens.css`](apps/web/src/styles/tokens.css), and reusable UI primitives live in [`apps/web/src/styles/components.css`](apps/web/src/styles/components.css).

---

## 1. Color Palette & Surface Hierarchy

| Token | Value | Role |
|---|---|---|
| `--color-bg` | `#f8f7f4` | Primary warm-alabaster app canvas |
| `--color-surface` | `#ffffff` | Elevated cards, modals, panels |
| `--color-surface-alt` | `#f3f1ec` | Secondary quiet card/empty-state wells |
| `--color-surface-muted` | `#eeece6` | Segmented control tracks, subtle chip wells |
| `--color-surface-glass` | `rgba(248, 247, 244, 0.94)` | Frosted light-glass floating surfaces |
| `--color-border-soft` | `rgba(20, 24, 31, 0.06)` | Softest hairline separators |
| `--color-border` | `rgba(20, 24, 31, 0.09)` | 1px hairline dividers & card outlines |
| `--color-input-border` | `rgba(20, 24, 31, 0.12)` | Default form field border |
| `--color-border-strong` | `rgba(20, 24, 31, 0.18)` | Emphasized hairline borders & hover outlines |
| `--color-input-border-hover` | `rgba(20, 24, 31, 0.24)` | Hover form field border |
| `--color-primary` | `#162136` | Deep ink-navy for primary CTAs, headings, flight boarding passes |
| `--color-primary-soft` | `#253552` | Primary hover fill & secondary navy surface |
| `--color-primary-tint` | `#eef3fa` | Quiet blue-tinted hover/active well & focus halo |
| `--color-topbar-bg` | `rgba(20, 29, 46, 0.94)` | Matte translucent deep-navy top navigation bar |
| `--color-topbar-text` | `#f8fafc` | High-contrast text/icons on topbar |
| `--color-topbar-border` | `rgba(200, 155, 91, 0.24)` | Champagne gold hairline under topbar |
| `--color-accent` | `#c4924c` | Burnished champagne gold for active highlights, focus rings & spend cues |
| `--color-accent-ink` | `#8b652d` | High-contrast gold ink on light surfaces |
| `--color-accent-light` | `#f3d7a4` | Soft gold accent on dark navy surfaces |
| `--color-accent-soft` | `#faf3e8` | Subtle warm gold surface fill |
| `--color-accent-tint` | `rgba(196, 146, 76, 0.12)` | Translucent champagne gold tint |
| `--color-accent-border` | `rgba(196, 146, 76, 0.34)` | Gold-tinted border for badges/banners |
| `--color-alert` | `#c84b3b` | Destructive actions, required asterisks, free-cancel warnings |
| `--color-alert-light` | `#fecaca` | Light alert border/highlight |
| `--color-alert-soft` | `#fdf2f0` | Alert banner/button soft background |
| `--color-alert-ink` | `#8a2c20` | High-contrast alert ink on `--color-alert-soft` |
| `--color-text-primary` | `#14181f` | Primary body & heading ink |
| `--color-text-secondary` | `#525b6b` | Secondary copy, labels, icons |
| `--color-text-muted` | `#8b93a1` | Muted metadata & placeholders |
| `--color-text-on-primary` | `#ffffff` | Ink on primary/alert fills |

### Semantic Item & Map Colors (1:1 Card Dot ↔ Map Pin Sync)
| Token | Value | Ink / Tint Tokens | Item / Category |
|---|---|---|---|
| `--item-flight` | `#162136` | `--color-air-track` (`#93b4ec`) | `FLIGHT` / air-route track |
| `--item-reserved` | `#2f5fb3` | `--category-transit-ink` (`#244b8f`), `--category-transit-tint` (`rgba(47, 95, 179, 0.11)`) | `RESERVED_TRANSIT` / `TRANSIT` |
| `--item-stay` | `#c4924c` | `--category-lodging-ink` (`#8b652d`), `--category-lodging-tint` (`rgba(196, 146, 76, 0.12)`) | `STAY` / `LODGING` |
| `--item-food` | `#d45d42` | `--category-food-ink` (`#b3442c`), `--category-food-tint` (`rgba(212, 93, 66, 0.11)`) | `FOOD` |
| `--item-spot` | `#2e7d62` | `--category-activity-ink` (`#22634d`), `--category-activity-tint` (`rgba(46, 125, 98, 0.11)`) | `SPOT` / `ACTIVITY` |
| `--category-shopping` | `#7c5cbf` | `--category-shopping-ink` (`#5f429c`), `--category-shopping-tint` (`rgba(124, 92, 191, 0.12)`) | `SHOPPING` |
| `--category-other` | `#8b93a1` | `--category-other-ink` (`#525b6b`) | `OTHER` |

### Restraint Rule
- **90% warm neutral canvas + white surfaces + deep ink.**
- Never use thick colored left stripes on cards or toasts — pair a quiet 7px semantic dot on each card with the matching colored pin on the interactive map.

---

## 2. Typography & Type Scale

- **Display / Editorial Serif (`--font-display`)**: `'Newsreader', 'Noto Serif TC', 'Songti TC', Georgia, serif` — page titles, trip card titles, dashboard hero KPI numerals, expenses hero total.
- **UI Sans (`--font-sans`)**: `'Inter', 'PingFang TC', 'Microsoft JhengHei', 'Noto Sans CJK TC', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif` — body copy, controls, itinerary items.
- **Monospace (`--font-mono`)**: `'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace` — IATA codes, versions, API tokens.

### Centralized Card Type Scale
- `--text-card-hero: 1.3rem` (Trip card serif title)
- `--text-card-title: 0.98rem` (Itinerary card title)
- `--text-card-body: 0.84rem` (Notes & body copy, `line-height: 1.55`)
- `--text-card-meta: 0.78rem` (Unified size for destinations, dates, addresses)
- `--text-badge: 0.71rem` (Compact category, country, day, and countdown pills)

### Weight Discipline
- Prefer `600` for headings, card titles, primary CTAs, and active tabs (avoid heavy `700`/`800` walls of bold text).
- Use `500` for secondary buttons, form labels, and metadata chips; `400` for body/addresses.
- Always apply `.tabular-nums` to dates, times, distances, counts, and currency amounts.

---

## 3. Geometry, Spacing & Chrome

- **Unified Radii Grammar**: `--radius-xs: 5px`, `--radius-sm: 7px`, `--radius-md: 12px`, `--radius-lg: 16px`, `--radius-pill: 9999px`
  - **Containers (`--radius-md` / `--radius-lg`)**: Cards, panels, modals, dropdown menus.
  - **Controls & Chips (`--radius-sm`)**: All rectangular buttons, segmented control tracks, form inputs, day ticks, and selectable chips.
  - **Thumbs & Badges (`--radius-xs`)**: Active thumbs inside segmented controls and compact inline metadata badges.
  - **Circles & Floating Map Chrome (`--radius-pill` / `50%`)**: Map pins/overlays, circular avatars/icon buttons, status dots, and progress bars.
- **Spacing Scale**: `--space-1: 4px`, `--space-2: 8px`, `--space-3: 12px`, `--space-4: 16px`, `--space-5: 20px`, `--space-6: 24px`.
- **Shell Chrome Heights**: `--topbar-height: 48px` (`54px` at `>= 768px`), `--nav-bottom-height: 54px` (`60px` at `>= 768px`).
- **Elevation**: Crisp `1px solid var(--color-border)` + ultra-light shadow (`--shadow-card: 0 1px 2px rgba(20, 24, 31, 0.04)`, `--shadow-float: 0 12px 32px rgba(20, 24, 31, 0.12)`) over heavy drop shadows.
- **Chrome**: Translucent frosted glass (`backdrop-filter: blur(14px)`) for the matte navy topbar and mobile bottom navigation.

---

## 4. Microcopy & Voice Rules

1. **Cut filler in half**: Write `尚未新增住宿`, never multi-sentence instructional walls.
2. **No tutorial parentheses in placeholders**: Keep placeholders concise and natural.
3. **Confident, quiet empty states**: 3–8 words maximum.
4. **No technical jargon in user-facing labels**: Use `設定`, `儀表板`, `Personal API Tokens`.
