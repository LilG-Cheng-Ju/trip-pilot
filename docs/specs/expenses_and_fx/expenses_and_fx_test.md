# `expenses_and_fx` Test Specification

- **Domain**: `expenses_and_fx`
- **Status**: `Approved`
- **Parent Spec**: [expenses_and_fx_spec.md](./expenses_and_fx_spec.md)
- **Primary Test Suites**:
  - Backend: [test_fx.py](../../../apps/api/tests/test_fx.py), [test_expense_splits.py](../../../apps/api/tests/test_expense_splits.py), [test_routing_expenses_stats.py](../../../apps/api/tests/test_routing_expenses_stats.py), [test_trips.py](../../../apps/api/tests/test_trips.py), [test_mcp_and_llms.py](../../../apps/api/tests/test_mcp_and_llms.py), [test_auth.py](../../../apps/api/tests/test_auth.py)
  - Frontend: [fx-rate-resolver.service.spec.ts](../../../apps/web/src/app/core/fx/fx-rate-resolver.service.spec.ts), [expenses-page.component.spec.ts](../../../apps/web/src/app/features/expenses/expenses-page.component.spec.ts), [expense-edit-modal.component.spec.ts](../../../apps/web/src/app/features/expenses/expense-edit-modal.component.spec.ts), [quick-expense-modal.component.spec.ts](../../../apps/web/src/app/features/expenses/quick-expense-modal.component.spec.ts), [expense-split-editor.component.spec.ts](../../../apps/web/src/app/features/expenses/expense-split-editor.component.spec.ts), [expense-split.utils.spec.ts](../../../apps/web/src/app/features/expenses/expense-split.utils.spec.ts), [stats-page.component.spec.ts](../../../apps/web/src/app/features/stats/stats-page.component.spec.ts), [hero-geo-plot.utils.spec.ts](../../../apps/web/src/app/features/stats/hero-geo-plot.utils.spec.ts), [stores-crud.spec.ts](../../../apps/web/src/app/state/stores-crud.spec.ts), [stores-guards.spec.ts](../../../apps/web/src/app/state/stores-guards.spec.ts), [travel-format.utils.spec.ts](../../../apps/web/src/app/core/utils/travel-format.utils.spec.ts), [trip-context.utils.spec.ts](../../../apps/web/src/app/core/utils/trip-context.utils.spec.ts)

---

## Coverage Summary

- **Total Scenarios**: `30` (`T-01`..`T-30`)
- **`[COVERED]`**: `30` (full)
- **`[MISSING TEST]`**: `0`
- **`[DEFERRED — Follow-Up Bug]`**: `0`

---

## 1. Happy Path

### `T-01`: Same-currency and live FX rate lookup with uppercasing
- **Linked Rules**: `R-01`, `R-02`
- **Status**: `[COVERED]` — `apps/api/tests/test_fx.py::test_fx_rate_requires_auth_and_returns_rate`; `apps/api/tests/test_fx.py::test_round_rate_preserves_precision_for_micro_currencies`; `apps/web/src/app/core/fx/fx-rate-resolver.service.spec.ts::it('returns rate 1 with status same when currencies match')`; `apps/web/src/app/core/fx/fx-rate-resolver.service.spec.ts::it('fetches live cross-currency rate, caches it with timestamp, and returns status live')`
- **Given**: An authenticated user and live `OpenErApiProvider` (or matching source/target currencies).
- **When**: `GET /api/v1/fx/rate?from=TWD&to=TWD` or `from=jpy&to=twd` is requested, and `FxRateResolverService.resolve` runs online.
- **Then**: Identity returns `rate=1.0`, `source="identity"`, `cached=True`; cross-currency normalizes codes to uppercase, rounds `>= 0.01` to 4 decimals and `< 0.01` to 4 significant digits, and caches the pair on client under `tripilot.fxRate.pairs` (cleared on sign-out).

### `T-02`: Singleflight concurrency deduplication and bounded 64-entry FX cache
- **Linked Rules**: `R-02`
- **Status**: `[COVERED]` — `apps/api/tests/test_fx.py::test_fx_provider_deduplicates_concurrent_lookups_and_bounds_cache`
- **Given**: An `OpenErApiProvider` configured with `max_cache_entries=2` and empty cache.
- **When**: 8 concurrent `get_rate("JPY", "TWD")` calls execute simultaneously, followed by `get_rate("EUR", "TWD")` and `get_rate("KRW", "TWD")`.
- **Then**: Only 1 upstream HTTP call occurs for the 8 concurrent `JPY` lookups, and adding `EUR` and `KRW` evicts the oldest `JPY` cache entry so cache size stays bounded at 2.

### `T-03`: Expense creation, auto-FX conversion, summary aggregation, and category breakdown
- **Linked Rules**: `R-05`, `R-08`, `R-16`
- **Status**: `[COVERED]` — `apps/api/tests/test_routing_expenses_stats.py::test_ground_routing_cache_expenses_and_annual_stats`; `apps/api/tests/test_mcp_and_llms.py::test_mcp_auto_fx_expense_flat_patches_and_schema_parity`; `apps/api/tests/test_mcp_and_llms.py::test_remote_mcp_full_parity_tools`; `apps/web/src/app/features/expenses/quick-expense-modal.component.spec.ts::it('sends trip_day_id and live exchange rate when creating an expense')`
- **Given**: A trip owned by a user with `home_currency="TWD"`.
- **When**: An expense is created in `JPY` either with explicit `exchange_rate="0.215"` or omitting `exchange_rate` (triggering live FX via REST or MCP `add_expense`).
- **Then**: `amount_home` is quantized to `0.01`, `currency_home="TWD"`, and `GET /api/v1/trips/{trip_id}/expenses` returns updated `total_home_amount`, `my_home_amount`, and `by_category`.

### `T-04`: Expense partial update, day attribution, and home currency normalization
- **Linked Rules**: `R-06`, `R-07`, `R-08`
- **Status**: `[COVERED]` — `apps/api/tests/test_routing_expenses_stats.py::test_patch_expense_updates_and_clears_trip_day_attribution`; `apps/api/tests/test_routing_expenses_stats.py::test_flight_uses_user_home_country_and_expenses_normalize_home_currency`; `apps/api/tests/test_routing_expenses_stats.py::test_expense_fx_fail_closed_and_patch_amount_home_integrity`; `apps/web/src/app/state/stores-crud.spec.ts::it('ExpenseStore recalculates summary totals and categories immediately on updateExpense')`
- **Given**: An existing expense and a user whose `home_currency` may later switch from `TWD` to `JPY`.
- **When**: `PATCH /api/v1/expenses/{id}` updates `trip_day_id`, clears `trip_day_id=null`, updates `amount_original` with `amount_home=null`, overrides `amount_home="433.336"`, or user fetches summary/stats after changing `User.home_currency`.
- **Then**: Unrelated patches preserve `trip_day_id`, `amount_home` override quantizes to `433.34` and derives `exchange_rate="0.216670"`, and summaries normalize `1000 JPY` back to `"1000.00"` JPY.

### `T-05`: Companion member seeding, rename, equal/exact split math, and delete guards
- **Linked Rules**: `R-09`, `R-10`
- **Status**: `[COVERED]` — `apps/api/tests/test_expense_splits.py::test_split_math_whole_unit_and_home_remainder`; `apps/api/tests/test_expense_splits.py::test_member_lifecycle_and_delete_guards`; `apps/api/tests/test_expense_splits.py::test_equal_exact_splits_validation_and_updates`; `apps/web/src/app/features/expenses/expense-split.utils.spec.ts::it('distributes JPY remainders in whole units cleanly')`; `apps/web/src/app/features/expenses/expense-split.utils.spec.ts::it('distributes USD remainders to 2 decimals cleanly')`
- **Given**: A trip with no members yet.
- **When**: First companion is added, renamed, unused companion is deleted, and `EQUAL` (`1000 JPY` across 3 members; `10.00 USD` across 3 members) and `EXACT` splits are created and updated.
- **Then**: Default self member `"我"` (`is_default_self=True`) auto-seeds at `sort_order=0`, `JPY` splits allocate `[334.00, 333.00, 333.00]`, `USD` splits allocate `[3.34, 3.33, 3.33]`, `allocate_proportional_home` sums strictly to `amount_home`, updating `amount_original` recalculates `EQUAL` splits without PK conflicts, and switching to `PERSONAL` clears splits.

### `T-06`: Strict `"Me"` isolation across expenses, stats, and settlements lifecycle
- **Linked Rules**: `R-11`, `R-12`, `R-14`
- **Status**: `[COVERED]` — `apps/api/tests/test_expense_splits.py::test_stats_strict_me_only_isolation_and_settlements_cascade`; `apps/web/src/app/features/expenses/expense-split.utils.spec.ts::it('computes net balances, settlements, and greedy minimum cash flow transfers')`; `apps/web/src/app/features/expenses/expenses-page.component.spec.ts::it('supports adding companions, companion-paid custom auto-balanced splits, and marking settlements')`
- **Given**: A trip with `"Me"` and companion(s) containing a solo `PERSONAL` expense (`1000`), a companion-paid `EXACT` expense (`Me=400, Friend=800`), and a companion-only `PERSONAL` expense (`3000`).
- **When**: Trip expense summary, `/api/v1/stats`, and settlement transfers are computed and a settlement (`Me -> Friend: 400`) is recorded and later deleted/cascaded.
- **Then**: Trip summary reports `total_home_amount="5200.00"` and `my_home_amount="1400.00"`; `/api/v1/stats` reports `total_spend_home="1400.00"` (`TRANSIT: 1000.00, FOOD: 400.00`); greedy transfers reduce debt to 0 after recording the settlement.

### `T-07`: Annual/lifetime travel stats, scope filtering, flight routes & Hero SVG map
- **Linked Rules**: `R-13`, `R-14`, `R-15`
- **Status**: `[COVERED]` — `apps/api/tests/test_routing_expenses_stats.py::test_ground_routing_cache_expenses_and_annual_stats`; `apps/api/tests/test_routing_expenses_stats.py::test_stats_flight_routes_aggregate_round_trip_and_ignore_non_flown_countries`; `apps/web/src/app/features/stats/stats-page.component.spec.ts::it('defaults to All Time via MatSelect year dropdown and renders unified logbook ledger')`; `apps/web/src/app/features/stats/stats-page.component.spec.ts::it('draws only real flight routes without fabricating arcs for overland countries')`; `apps/web/src/app/features/stats/stats-page.component.spec.ts::it('adapts Domestic scope to ground-first total distance, longest trip, and 12-month cadence')`; `apps/web/src/app/features/stats/hero-geo-plot.utils.spec.ts::it('unwraps Pacific crossings cleanly for global multi-hemisphere networks including California and New Zealand')`; `apps/web/src/app/features/stats/hero-geo-plot.utils.spec.ts::it('renders domestic graduated ruler and empty regional land context cleanly')`
- **Given**: International and domestic non-archived trips with active vs. backup `DayOption`s, round-trip flights, and ground segments.
- **When**: `/api/v1/stats` is queried across `all`, `international`, and `domestic` scopes and rendered by `StatsPageComponent` + `StatsHeroMapComponent`.
- **Then**: Plan B backup flights are excluded, round-trip legs `TPE -> PRG` + `PRG -> TPE` merge into `count=2`, overland countries without flights never generate fabricated arcs, Pacific routes unwrap cleanly around home anchor, and domestic scope displays ground-first metrics, longest trip, 12-month cadence, and ruler.

### `T-08`: Expenses UI quick-add, edit modal, dirty guard, locked splits, and mobile tab UX
- **Linked Rules**: `R-04`, `R-16`, `R-17`
- **Status**: `[COVERED]` — `apps/web/src/app/features/expenses/expenses-page.component.spec.ts::it('loads trip days on direct reload, displays Day N pill, supports day attribution and editing')`; `apps/web/src/app/features/expenses/expenses-page.component.spec.ts::it('defaults mobile tab to Quick Add on active trips, pre-selects today, preserves input across tab switches, and surfaces feedback')`; `apps/web/src/app/features/expenses/expense-edit-modal.component.spec.ts::it('guards unsaved edits with discard confirmation and closes cleanly on save')`; `apps/web/src/app/features/expenses/expense-edit-modal.component.spec.ts::it('shows saved rate hint on existing foreign expense and only shows cached hint on offline currency fallback')`; `apps/web/src/app/features/expenses/quick-expense-modal.component.spec.ts::it('does not mark dirty from initial auto-FX lookup, guards manual edits, and closes cleanly after submit')`; `apps/web/src/app/features/expenses/expense-split-editor.component.spec.ts::it('renders exact split number inputs with inputmode="decimal" and emits exactAmountChange')`; `apps/web/src/app/features/expenses/expense-split.utils.spec.ts::it('locks manually edited participant and auto-balances unlocked participants')`
- **Given**: `ExpensesPageComponent`, `ExpenseEditModalComponent`, `QuickExpenseModalComponent`, and `ExpenseSplitEditorComponent`.
- **When**: User opens active trip expenses, enters data across mobile tab switches, opens a saved foreign-currency expense in `ExpenseEditModalComponent` and switches currencies offline, tests Cancel dirty confirmation, and locks an exact split row.
- **Then**: Today's `TripDay` is pre-selected, initial auto-FX does not dirty the form, `ExpenseEditModalComponent` renders `'Saved rate'` (`fx.savedHint`) on open and `'Cached rate'` (`fx.cachedHint`) only on offline cache fallback, Cancel prompts discard only after user edits, locked exact splits auto-balance unlocked rows, and saving updates the ledger and closes cleanly.

---

## 2. Edge Cases

### `T-09`: `has_flight_landed` timezone conversion, red-eye rollover, and untimed flights
- **Linked Rules**: `R-14`
- **Status**: `[COVERED]` — `apps/api/tests/test_routing_expenses_stats.py::test_has_flight_landed_timezones_redeye_and_untimed`; `apps/api/tests/test_routing_expenses_stats.py::test_stats_excludes_unlanded_future_flights_from_flight_routes`
- **Given**: Daytime `TPE -> NRT`, overnight red-eye `23:30 TPE -> 06:30 NRT`, trans-Pacific eastbound `23:55 TPE -> 19:30 SFO`, untimed flights, and a future `2099-05-01` flight.
- **When**: `has_flight_landed` and `GET /api/v1/stats?year=2099` evaluate landing timestamps.
- **Then**: Eastbound same-UTC-day arrival is not shifted +1 day, overnight red-eyes roll arrival to `day_date + 1`, untimed flights land at `day_date + 1 00:00` in destination timezone, and future unlanded flights are included in `flight_count` / `total_flight_distance_km` while excluded from `flight_routes`.

### `T-10`: Itinerary item/day delete and cross-day move preserve and re-link expenses
- **Linked Rules**: `R-07`
- **Status**: `[COVERED]` — `apps/api/tests/test_routing_expenses_stats.py::test_stay_update_and_delete_recalculates_downstream_days_and_unlinks_expenses`; `apps/api/tests/test_trips.py::test_delete_day_reindexes_shifts_dates_and_unlinks_expenses`; `apps/api/tests/test_trips.py::test_move_item_across_days_syncs_order_choices_expenses_and_blocks_cross_trip`
- **Given**: Expenses linked to a `TripDay` and an `ItineraryItem`.
- **When**: The `ItineraryItem` is moved to another `TripDay`, or the `ItineraryItem` or `TripDay` is deleted.
- **Then**: Moving across days updates `Expense.trip_day_id` to the target day; deleting the item sets `itinerary_item_id=None` while keeping `trip_day_id`; deleting the day clears both `trip_day_id` and `itinerary_item_id` while preserving the expense row.

### `T-11`: Mobile expense tab defaults to Ledger when item-filtered, post-trip, or offline
- **Linked Rules**: `R-17`
- **Status**: `[COVERED]` — `apps/web/src/app/features/expenses/expenses-page.component.spec.ts::it('defaults mobile tab to Ledger when filtering by itemId even on active trips')`; `apps/web/src/app/core/utils/trip-context.utils.spec.ts::it('defaults to Ledger after the trip ends, when completed/archived, offline, or filtered')`
- **Given**: Active, completed, archived, or past-end-date trips, with or without `itemId` query param or offline status.
- **When**: `resolveInitialMobileExpenseTab` and `ExpensesPageComponent.ngOnInit` initialize the tab.
- **Then**: Active/planning trips open `'add'` by default, whereas `itemId` filter, offline mode, `COMPLETED`/`ARCHIVED` status, or `end_date < today` open `'ledger'`.

### `T-12`: Frontend FX resolver rejects untrusted fallback/error/stale sources and expires stale cache entries
- **Linked Rules**: `R-04`
- **Status**: `[COVERED]` — `apps/web/src/app/core/fx/fx-rate-resolver.service.spec.ts::it('falls back to cached rate on network error without overwriting with 1.0')`; `apps/web/src/app/core/fx/fx-rate-resolver.service.spec.ts::it('rejects non-1 fallback and error/stale/unknown sources without caching them when uncached')`; `apps/web/src/app/core/fx/fx-rate-resolver.service.spec.ts::it('returns prior cached entry without overwriting it when upstream returns fallback rate')`; `apps/web/src/app/core/fx/fx-rate-resolver.service.spec.ts::it('accepts identity source as live when rate is valid')`; `apps/web/src/app/core/fx/fx-rate-resolver.service.spec.ts::it('expires and prunes cached FX pairs older than FX_PAIR_CACHE_TTL_MS or missing positive updatedAt')`
- **Given**: Online or offline `FxRateResolverService` with fresh, expired (`> 6h`), or malformed cached rates.
- **When**: API returns `source` in `['fallback', 'error', 'stale', 'unknown', '']`, throws a network error, returns `source='identity'` (e.g. `USD -> PAB` at `rate=1`), or reads an entry older than `FX_PAIR_CACHE_TTL_MS` (`21_600_000` ms) / missing positive `updatedAt`.
- **Then**: Untrusted sources are never written to `localStorage`; fresh valid cache is returned as `'cached'`; expired or malformed entries are pruned and return `'manual_required'`; `'identity'` with positive finite rate is accepted as `'live'`.

### `T-13`: `ExpenseStore` stale async sequence guard on superseded optimistic delete
- **Linked Rules**: `R-16`
- **Status**: `[COVERED]` — `apps/web/src/app/state/stores-crud.spec.ts::it('ExpenseStore skips stale deleteExpense rollback when a newer mutation supersedes it')`
- **Given**: `ExpenseStore` with `exp-1` loaded.
- **When**: `deleteExpense('trip-1', 'exp-1')` fails after a newer `addExpense('trip-1', ...)` completes.
- **Then**: `seq !== mutationSeq` suppresses rollback so `exp-2` remains in state instead of restoring `exp-1`.

### `T-14`: Hero geo plot label placement, 10-route cap, and no-fabricated-arcs invariant
- **Linked Rules**: `R-15`
- **Status**: `[COVERED]` — `apps/web/src/app/features/stats/hero-geo-plot.utils.spec.ts::it('labels isolated long-haul hubs like SFO alongside Europe, Asia, and Oceania in 9-airport networks')`; `apps/web/src/app/features/stats/hero-geo-plot.utils.spec.ts::it('places the home label below the node away from northern Eurasia arcs')`; `apps/web/src/app/features/stats/hero-geo-plot.utils.spec.ts::it('never fabricates country-center flight arcs when flight_routes is empty')`
- **Given**: Multi-hub networks (up to 9+ airports), northern Eurasia arcs from `TPE`, or international trips with `flight_routes=[]`.
- **When**: `buildHeroGeoPlot` projects nodes and labels.
- **Then**: Home/frequent/distant hubs receive collision-free labels, `TPE` label avoids northern arcs, and empty `flight_routes` yields `mode='empty'` with zero arcs.

### `T-15`: `ExpenseEditModalComponent` unlinks `itinerary_item_id` when `trip_day_id` moves to another day
- **Linked Rules**: `R-07`, `R-17`
- **Status**: `[COVERED]` — `apps/web/src/app/features/expenses/expense-edit-modal.component.spec.ts::it('unlinks itinerary_item_id when moving expense to another day while preserving link when day is cleared')`; `apps/web/src/app/features/expenses/expenses-page.component.spec.ts::it('unlinks filtered itinerary_item_id in Quick Add when user picks a different day')`
- **Given**: An expense linked to both `day-1` and `item-1` (on `day-1`).
- **When**: User changes `dayId` to `day-2` in `ExpenseEditModalComponent` (or in `ExpensesPageComponent` Quick Add while filtered by `item-1`) and submits.
- **Then**: Frontend submits `itinerary_item_id: null` so backend does not reject with `400 ("itinerary_item_id does not belong to trip_day_id")`, whereas clearing `dayId` to `""` (`null`) preserves `itinerary_item_id`.

### `T-16`: `ExpenseStore` concurrent `loadExpenses` across trips and `reset()` mid-flight
- **Linked Rules**: `R-16`
- **Status**: `[COVERED]` — `apps/web/src/app/state/stores-guards.spec.ts::it('ExpenseStore discards stale loadExpenses across trip switches and mid-flight reset()')`
- **Given**: In-flight `loadExpenses('trip-1')` or `deleteSettlement` / `addExpense` / `updateExpense`.
- **When**: `loadExpenses('trip-2')` or `ExpenseStore.reset()` executes before the first request resolves.
- **Then**: Stale `trip-1` response is discarded via `loadSeq` / `mutationSeq` without overwriting `trip-2` summary or cleared state.

### `T-17`: `StatsService` behavior with `ARCHIVED` trips, empty `country_codes`, and cross-year trips
- **Linked Rules**: `R-13`
- **Status**: `[COVERED]` — `apps/api/tests/test_routing_expenses_stats.py::test_stats_excludes_archived_trips_and_handles_empty_countries_and_cross_year`; `apps/web/src/app/features/stats/stats-page.component.spec.ts::it('clamps cross-year Dec-Jan trip days within the selected year in monthlyCadence')`
- **Given**: A user has an `ARCHIVED` trip, a trip with `country_codes=[]`, and a trip spanning `2025-12-29` to `2026-01-03`.
- **When**: `GET /api/v1/stats?year=2025` and `GET /api/v1/stats?year=2026` are called and rendered in `StatsPageComponent`.
- **Then**: `ARCHIVED` trip is excluded from `available_years` and metrics; `country_codes=[]` is counted as `domestic` (Known Limitation); the Dec–Jan trip is wholly counted under `2025` on backend while `monthlyCadence` clamps rendered calendar days inside `[2025-01-01, 2025-12-31]` (Intentional As-Is).

### `T-18`: `ExpenseService.update_expense` updates `Expense.currency_home` when `User.home_currency` changes
- **Linked Rules**: `R-06`, `R-08`
- **Status**: `[COVERED]` — `apps/api/tests/test_routing_expenses_stats.py::test_patch_expense_updates_currency_home_after_user_home_currency_change`
- **Given**: An expense created with `currency_home="TWD"` after which the user updates `User.home_currency` to `"USD"` and sends `PATCH /api/v1/expenses/{id}` changing monetary/FX fields (`amount_original`, `currency_original`, `exchange_rate`, or `amount_home`) or metadata-only fields (`title`).
- **When**: Summary and item details are inspected.
- **Then**: Monetary/FX edits recalculate against `user.home_currency` and update `Expense.currency_home` to `"USD"`, while metadata-only patches preserve historical `currency_home`/`amount_home` (mixed-currency frontend summary remains a Known Limitation).

### `T-19`: Canonical zero-decimal currencies (`JPY`, `KRW`, `TWD`, `VND`, `IDR`, `HUF`, `CLP`, `ISK`) across split math and UI formatter
- **Linked Rules**: `R-10`
- **Status**: `[COVERED]` — `apps/api/tests/test_expense_splits.py::test_zero_decimal_currencies_allocate_whole_units`; `apps/web/src/app/core/utils/travel-format.utils.spec.ts::it('formats all canonical ZERO_DECIMAL_CURRENCIES without fractional cents')`; `apps/web/src/app/features/expenses/expense-split.utils.spec.ts::it('shares canonical ZERO_DECIMAL_CURRENCIES across split math and formatCurrencyAmount for IDR, HUF, CLP, and ISK')`
- **Given**: An `EQUAL` split expense of `1000` in any of the 8 canonical zero-decimal currencies (`JPY`, `KRW`, `TWD`, `VND`, `IDR`, `HUF`, `CLP`, `ISK`) split 3 ways.
- **When**: Backend/frontend compute equal shares and `formatCurrencyAmount` renders them in UI.
- **Then**: Backend `split_math.py`, frontend `computeEqualSplits`, and `formatCurrencyAmount` all share the canonical 8-currency set, allocating `[334, 333, 333]` in whole units and rendering `'334'` / `'333'` without fractional drift.

### `T-20`: `ExpenseSplitDraft.reset()` resets `splitType` back to `'PERSONAL'` after quick-add submit
- **Linked Rules**: `R-16`
- **Status**: `[COVERED]` — `apps/web/src/app/features/expenses/expense-split.utils.spec.ts::it('resets ExpenseSplitDraft splitType back to PERSONAL alongside payer, selection, and locks')`; `apps/web/src/app/features/expenses/expenses-page.component.spec.ts::it('resets splitType to PERSONAL after quick-add submit and surfaces settlement errors without unhandled rejection')`
- **Given**: User submits a shared (`EQUAL` or `EXACT`) expense in `ExpensesPageComponent` (or resets `ExpenseSplitDraft`).
- **When**: `splitDraft.reset()` runs after submission.
- **Then**: `splitType` reverts to `'PERSONAL'` alongside `paidByMemberId`, `selectedMemberIds`, and `lockedMemberIds`.

### `T-31`: `StatsService` dynamically falls back to `haversine_km` when `details.distance_km` is missing/non-positive and includes `UKB` Kobe Airport
- **Linked Rules**: `R-14` (and `trips_and_itinerary` `R-18`)
- **Status**: `[COVERED]` — `apps/api/tests/test_routing_expenses_stats.py::test_stats_flight_distance_fallback_and_ukb_airport`
- **Given**: Selected active-option `FLIGHT` items including: (a) a legacy `TPE -> PRG` flight whose `details` omits `distance_km`; (b) a `PRG -> TPE` flight with `details.distance_km = 0` or `None` or boolean `True`; (c) a `TPE -> UKB` (Kobe Airport) flight with omitted `distance_km`; (d) a `TPE -> NRT` flight with a positive stored `details.distance_km`; and (e) a flight with an unknown IATA code (`TPE -> ZZZ`) or identical `TPE -> TPE`.
- **When**: `GET /api/v1/stats` aggregates `total_flight_distance_km` and `flight_routes`.
- **Then**: (a), (b), and (c) dynamically compute Great-Circle distance via `haversine_km` (ignoring boolean `True`) and add it to `total_flight_distance_km`; (c) resolves `UKB` in `airports.json` and appears in landed `flight_routes`; (d) preserves its positive stored `details.distance_km`; and (e) contributes `0` km without erroring or emitting a route.

---

## 3. Failure & Security

### `T-21`: Authentication (`401`), invite-gate RBAC (`403`), and PAT scope enforcement (`403`)
- **Linked Rules**: `R-18`
- **Status**: `[COVERED]` — `apps/api/tests/test_fx.py::test_fx_rate_requires_auth_and_returns_rate`; `apps/api/tests/test_auth.py::test_auxiliary_endpoints_enforce_pat_scopes`; `apps/api/tests/test_mcp_and_llms.py::test_mcp_places_tools_serialize_dataclasses_and_enforce_pat_scopes`
- **Given**: Unauthenticated request, `UserRole.USER` account, or a PAT scoped only to `trips:read`.
- **When**: Calling `GET /api/v1/fx/rate`, expense endpoints, `/api/v1/stats`, or MCP `add_expense` / `get_travel_stats`.
- **Then**: Missing token returns `401`; `USER` role or PAT lacking `expenses:read` / `expenses:write` / `stats:read` returns `403` (or MCP `isError: true`).

### `T-22`: Cross-user isolation across expenses, members, settlements, and stats
- **Linked Rules**: `R-18`
- **Status**: `[COVERED]` — `apps/api/tests/test_expense_splits.py::test_cross_user_anti_idor_across_expenses_members_settlements_and_stats`
- **Given**: User A owns `trip-A`, `exp-A`, `member-A`, and `settlement-A`; User B is an authenticated `FRIEND`.
- **When**: User B calls `/trips/{trip-A}/expenses`, `/trips/{trip-A}/members`, `/members/{member-A}`, `/expenses/{exp-A}`, `/trips/{trip-A}/settlements`, `/settlements/{settlement-A}`, or `/stats`.
- **Then**: All trip/resource mutations and reads return `404` for User B, and User B's `/stats` excludes User A's trips.

### `T-23`: Backend FX fail-closed `503` on upstream outage, invalid payloads, and MCP `ToolError`
- **Linked Rules**: `R-03`
- **Status**: `[COVERED]` — `apps/api/tests/test_fx.py::test_fx_provider_fails_closed_on_upstream_errors_and_invalid_rates`; `apps/api/tests/test_fx.py::test_fx_rate_endpoint_returns_503_when_upstream_unavailable`; `apps/api/tests/test_routing_expenses_stats.py::test_expense_fx_fail_closed_and_patch_amount_home_integrity`; `apps/api/tests/test_mcp_and_llms.py::test_remote_mcp_full_parity_tools`
- **Given**: FX upstream raises `ConnectError`, returns HTTP `503`, invalid JSON, non-dict `rates`, boolean `True`, `0`, negative, `NaN`, `Infinity`, or omits target currency.
- **When**: `GET /api/v1/fx/rate`, `POST /trips/{id}/expenses` (without `exchange_rate`), or MCP `get_fx_rate` is invoked.
- **Then**: REST returns HTTP `503` with `"{src}->{dst}"` detail and `"Please provide exchange_rate manually"`; MCP returns HTTP `200` with `Cache-Control: no-store` and `result.isError=True`; manual `exchange_rate` allows offline creation.

### `T-24`: Frontend offline FX detection blocks silent `1.0` submission and read-only mode locks mutations without duplicate in-page banner
- **Linked Rules**: `R-04`, `R-17`
- **Status**: `[COVERED]` — `apps/web/src/app/core/fx/fx-rate-resolver.service.spec.ts::it('requires manual entry instead of returning 1.0 when offline or response is invalid without cache')`; `apps/web/src/app/core/fx/fx-rate-resolver.service.spec.ts::it('handles HTTP 503 failures by returning cached rate if present or manual_required if uncached')`; `apps/web/src/app/features/expenses/quick-expense-modal.component.spec.ts::it('shows fxUnavailableHint and blocks silent 1.0 submission when offline without cache')`; `apps/web/src/app/features/expenses/expenses-page.component.spec.ts::it('locks mutating controls across offline and server-unreachable modes without duplicate in-page banner or disabled-button tooltips (T-24, T-30)')`
- **Given**: Network offline or `GET /fx/rate` returning `503` with no `localStorage` FX cache.
- **When**: Opening `QuickExpenseModalComponent` or `ExpensesPageComponent` for a foreign currency.
- **Then**: Warning banner `fx.unavailableHint` renders, rate input stays blank (never `1`), submit stays disabled until a positive rate is manually entered, and offline `ExpensesPageComponent` omits duplicate in-page `.offline-notice` (relying on shell `AppConnectivityPillComponent`) while disabling mutating controls without `title` tooltips.

### `T-25`: Rejection of cross-trip links, invalid split sums, duplicate members, self-settlements, and member deletion conflicts
- **Linked Rules**: `R-07`, `R-09`, `R-10`, `R-12`
- **Status**: `[COVERED]` — `apps/api/tests/test_routing_expenses_stats.py::test_expense_rejects_cross_trip_day_or_item_links`; `apps/api/tests/test_expense_splits.py::test_equal_exact_splits_validation_and_updates`; `apps/api/tests/test_expense_splits.py::test_member_lifecycle_and_delete_guards`; `apps/api/tests/test_expense_splits.py::test_stats_strict_me_only_isolation_and_settlements_cascade`; `apps/api/tests/test_expense_splits.py::test_cross_trip_members_duplicate_splits_and_empty_split_rejections`
- **Given**: Invalid relational or split inputs.
- **When**: Linking cross-trip `trip_day_id` / `itinerary_item_id`, mismatched `trip_day_id != item_day_id`, cross-trip member/settlement IDs, `EXACT` splits not summing to `amount_original`, duplicate `member_id` in splits, empty splits on `POST` `EQUAL`/`EXACT`, deleting default self (`400`), deleting referenced member (`409`), or settling `from_member_id == to_member_id` (`400`).
- **Then**: Backend rejects with `400` or `409` without mutating DB state.

### `T-26`: Non-positive `exchange_rate` derived from tiny `amount_home` override is rejected
- **Linked Rules**: `R-05`, `R-06`
- **Status**: `[COVERED]` — `apps/api/tests/test_routing_expenses_stats.py::test_expense_fx_fail_closed_and_patch_amount_home_integrity`
- **Given**: An expense of `2000 JPY`.
- **When**: `PATCH /api/v1/expenses/{id}` sends `{"amount_home": "0.001"}` (which quantizes `derived_rate` to `0.000000`).
- **Then**: Backend returns HTTP `400` (`"amount_home produces a non-positive exchange_rate"`).

### `T-27`: Post-commit missing reload error handling & SignalStore HTTP error detail extraction
- **Linked Rules**: `R-16`
- **Status**: `[COVERED]` — `apps/api/tests/test_expense_splits.py::test_expense_service_raises_domain_http_error_when_reload_missing`; `apps/web/src/app/state/stores-guards.spec.ts::it('ItineraryStore, StatsStore, and ExpenseStore extract HttpErrorResponse detail messages')`; `apps/web/src/app/state/stores-guards.spec.ts::it('ExpenseStore records extracted API error details on addMember, updateMember, deleteMember, and addSettlement')`
- **Given**: Post-commit reload returning `None` in `ExpenseService` or `HttpErrorResponse` returned to `ExpenseStore` / `StatsStore`.
- **When**: Creating/updating an expense or loading stats/expenses/mutating expenses, companions, or settlements.
- **Then**: Backend raises `HTTPException(500)` cleanly; frontend stores extract `error.detail` into `store.error()`.

### `T-28`: Rate limiting on FX lookup entry points in `PROD` (`places` bucket) & `Cache-Control: no-store`
- **Linked Rules**: `R-18`
- **Status**: `[COVERED]` — `apps/api/tests/test_fx.py::test_prod_fx_rate_limits_admin_exemption_and_no_store_headers`
- **Given**: `APP_ENV=PROD` with `rate_limit_enabled=True` and non-admin vs. admin user.
- **When**: Exceeding `rate_limit_places_per_min` calls across `GET /api/v1/fx/rate`, MCP `get_fx_rate`, or cross-currency live-FX `POST /api/v1/trips/{id}/expenses`, or inspecting response headers on `/api/v1/fx/rate`, `/api/v1/trips/{id}/expenses`, `/api/v1/stats`.
- **Then**: Rate-limited FX entry points return `429` with `Retry-After` header (or MCP `ToolError`), exempting `admin_emails` and domestic/manual-rate expenses; all endpoints include `Cache-Control: no-store`.

### `T-29`: Rejection of invalid split patches, sub-cent settlements, non-alpha FX codes, and frontend mutation/refresh failure handling
- **Linked Rules**: `R-03`, `R-04`, `R-10`, `R-12`, `R-16`, `R-18`
- **Status**: `[COVERED]` — `apps/api/tests/test_expense_splits.py::test_patch_personal_to_split_without_splits_and_quantized_zero_settlement`; `apps/api/tests/test_fx.py::test_fx_rejects_non_alpha_currency_codes_in_provider_and_endpoints`; `apps/web/src/app/core/fx/fx-rate-resolver.service.spec.ts::it('rejects non-alphabetic 3-character currency codes in resolve, getCachedRate, and cacheRate')`; `apps/web/src/app/features/expenses/quick-expense-modal.component.spec.ts::it('keeps modal open, does not cache manual FX rate, and renders store error when addExpense fails')`; `apps/web/src/app/features/expenses/expenses-page.component.spec.ts::it('resets splitType to PERSONAL after quick-add submit and surfaces settlement errors without unhandled rejection')`; `apps/web/src/app/features/stats/stats-page.component.spec.ts::it('renders error banner with retry action on refresh failure while keeping prior loaded stats visible')`
- **Given**: Edge inputs and failed API mutations across backend and frontend.
- **When**: (a) `PATCH /expenses/{id}` switches `PERSONAL` to `EQUAL`/`EXACT` without `splits`; (b) `POST /settlements` passes `amount_home=0.001`; (c) non-`^[A-Za-z]{3}$` codes (`"   "`, `"a/b"`, `"123"`) are passed to `/fx/rate`, `ExpenseCreate`/`ExpenseUpdate`, `OpenErApiProvider.get_rate`, or `FxRateResolverService`; (d) `addExpense` fails in `QuickExpenseModalComponent`, `addSettlement` fails in `ExpensesPageComponent`, or `loadStats` refresh fails in `StatsPageComponent` when prior stats are loaded.
- **Then**: Backend rejects with `400` on (a) and `422` (`ValueError` in provider) on (b) and (c); frontend rejects non-alpha codes as `manual_required`/`null` on (c), keeps `QuickExpenseModalComponent` open with `.error-banner` without caching rate on failed `addExpense`, catches `handleMarkSettled` errors into `ExpenseStore.error()`, and displays the `StatsPageComponent` error banner alongside prior loaded stats on (d).

### `T-30`: `ExpenseStore.usingOfflineCache` read-only parity, auto-recovery unlock, and FastAPI `503` FX outage isolation
- **Linked Rules**: `R-16`, `R-17`
- **Status**: `[COVERED]` — `apps/web/src/app/state/stores-guards.spec.ts::it('TripStore, ItineraryStore, and ExpenseStore distinguish connectivity/gateway SWR fallback from FastAPI application errors and auto-recover (T-30, T-37, T-39)')`; `apps/web/src/app/core/network/connectivity.service.spec.ts::it('distinguishes FastAPI application 503 (FX outage) from gateway 503 / transport status 0 (T-47, T-30)')`; `apps/web/src/app/features/expenses/expenses-page.component.spec.ts::it('locks mutating controls across offline and server-unreachable modes without duplicate in-page banner or disabled-button tooltips (T-24, T-30)')`
- **Given**: Warm `tripilot.swr.expenses.<tripId>` cache in `ExpenseStore` and `ExpensesPageComponent`.
- **When**: (a) `listExpenses` fails with `isConnectivityOrGatewayFailure` (`status === 0`, `TimeoutError`, or non-application gateway `502..504`) vs a FastAPI application error (`X-Request-ID` + JSON `{ detail }`); (b) `GET /api/v1/fx/rate` returns FastAPI `503 FxRateUnavailableError` (`X-Request-ID` + `{ detail }`); and (c) `ConnectivityService` triggers active or passive recovery after (a).
- **Then**: (a) connectivity/gateway failures keep cached summary visible with `usingOfflineCache === true`, `error === null`, mobile tab defaulting to `'ledger'`, and all create/edit/delete/member/settlement buttons disabled, whereas FastAPI application errors keep `usingOfflineCache === false` and surface `store.error`; (b) FastAPI `503` on `/api/v1/fx/rate` does **not** set `isServerUnreachable` or lock expense mutations, preserving manual `exchange_rate` submission (`ADR-02`); and (c) recovery reloads `listExpenses`, clears `usingOfflineCache === false`, and unlocks expense mutations.
