import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { TripilotApiService } from '../core/api/tripilot-api.service';
import { OfflineCacheService } from '../core/cache/offline-cache.service';
import { I18nService } from '../core/i18n/i18n.service';
import {
  AdminUserItem,
  ChecklistItem,
  DayOption,
  ExpenseItem,
  ItineraryItem,
  TripDay,
  TripDetail,
  TripExpensesSummary,
  TripShare,
} from '../core/models/tripilot.models';
import {
  addDaysToIsoDate,
} from '../core/utils/travel-format.utils';
import {
  getDestinationNow,
  resolveTripTimezone,
} from '../core/utils/trip-context.utils';
import { AdminStore } from './admin.store';
import { ChecklistStore } from './checklist.store';
import { ExpenseStore } from './expense.store';
import { ItineraryStore } from './itinerary.store';
import { TripStore } from './trip.store';

function makeItem(overrides: Partial<ItineraryItem>): ItineraryItem {
  return {
    id: 'item-1',
    day_option_id: 'opt-d1',
    type: 'SPOT',
    sort_order: 0,
    title: 'Spot',
    start_time: null,
    end_time: null,
    timezone: null,
    address: null,
    latitude: null,
    longitude: null,
    google_maps_url: null,
    notes: null,
    details: {},
    choice_group_id: null,
    is_selected: true,
    ...overrides,
  };
}

function makeDay(id: string, dayIndex: number, date: string): TripDay {
  return {
    id,
    trip_id: 'trip-1',
    day_index: dayIndex,
    date,
    title: null,
    active_option_id: `opt-${id}`,
    notes: null,
    options: [
      {
        id: `opt-${id}`,
        trip_day_id: id,
        label: 'Plan A',
        sort_order: 0,
        summary_notes: null,
        cached_ground_distance_km: 0,
        cached_distance_is_approx: false,
        items: [],
        route_segments: [],
      },
    ],
  };
}

function makeTripDetail(overrides?: Partial<TripDetail>): TripDetail {
  return {
    id: 'trip-1',
    title: 'Kyoto Autumn',
    destination_summary: 'Kyoto',
    country_codes: ['JP'],
    start_date: '2026-11-01',
    end_date: '2026-11-03',
    default_currency: 'JPY',
    cover_image_url: null,
    status: 'PLANNING',
    created_at: '2026-10-01T00:00:00Z',
    updated_at: '2026-10-01T00:00:00Z',
    notes: 'Bring rail pass',
    days: [
      makeDay('d1', 1, '2026-11-01'),
      makeDay('d2', 2, '2026-11-02'),
      makeDay('d3', 3, '2026-11-03'),
    ],
    ...overrides,
  };
}

describe('CRUD SignalStores', () => {
  let apiMock: Record<string, unknown>;

  beforeEach(() => {
    localStorage.clear();
    apiMock = {
      listTrips: async () => [makeTripDetail()],
      updateTrip: async (_id: string, payload: Record<string, unknown>) =>
        makeTripDetail(payload as Partial<TripDetail>),
      deleteTrip: async () => undefined,
      getTrip: async () => makeTripDetail(),
      deleteDay: async () => undefined,
      listExpenses: async (): Promise<TripExpensesSummary> => ({
        trip_id: 'trip-1',
        home_currency: 'TWD',
        total_home_amount: '215.00',
        by_category: { FOOD: '215.00' },
        items: [
          {
            id: 'exp-1',
            trip_id: 'trip-1',
            trip_day_id: 'd1',
            itinerary_item_id: null,
            title: 'Ramen',
            category: 'FOOD',
            amount_original: '1000',
            currency_original: 'JPY',
            exchange_rate: '0.215',
            amount_home: '215.00',
            currency_home: 'TWD',
            paid_at: '2026-11-01T12:00:00Z',
            payment_method: null,
            notes: null,
          },
        ],
      }),
      updateExpense: async (
        id: string,
        payload: Record<string, unknown>,
      ): Promise<ExpenseItem> => ({
        id,
        trip_id: 'trip-1',
        trip_day_id: (payload['trip_day_id'] as string | null) ?? null,
        itinerary_item_id: null,
        title: (payload['title'] as string) ?? 'Matcha',
        category: (payload['category'] as ExpenseItem['category']) ?? 'SHOPPING',
        amount_original: String(payload['amount_original'] ?? 2000),
        currency_original: String(payload['currency_original'] ?? 'JPY'),
        exchange_rate: String(payload['exchange_rate'] ?? 0.22),
        amount_home: '440.00',
        currency_home: 'TWD',
        paid_at: (payload['paid_at'] as string) ?? '2026-11-02T00:00:00Z',
        payment_method: null,
        notes: (payload['notes'] as string | null) ?? null,
      }),
    };

    TestBed.configureTestingModule({
      providers: [{ provide: TripilotApiService, useValue: apiMock }],
    });
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('TripStore updates trip metadata and deletes trips cleanly', async () => {
    const tripStore = TestBed.inject(TripStore);
    await tripStore.loadTrips();
    expect(tripStore.trips()).toHaveLength(1);

    const updated = await tripStore.updateTrip('trip-1', {
      title: 'Kyoto & Uji',
      start_date: '2026-11-05',
      notes: 'Updated note',
    });
    expect(updated.title).toBe('Kyoto & Uji');
    expect(tripStore.trips()[0].title).toBe('Kyoto & Uji');

    await tripStore.deleteTrip('trip-1');
    expect(tripStore.trips()).toEqual([]);
    expect(tripStore.lastSelectedTripId()).toBeNull();
  });

  it('ItineraryStore deletes a day, reindexes dates, clamps selectedDayIndex, and protects last day', async () => {
    const itineraryStore = TestBed.inject(ItineraryStore);
    await itineraryStore.loadTrip('trip-1');
    itineraryStore.selectDay(3);

    await itineraryStore.deleteDay('d2');
    const trip = itineraryStore.trip()!;
    expect(trip.days.map((d) => ({ id: d.id, index: d.day_index, date: d.date }))).toEqual([
      { id: 'd1', index: 1, date: '2026-11-01' },
      { id: 'd3', index: 2, date: '2026-11-02' },
    ]);
    expect(trip.end_date).toBe('2026-11-02');
    expect(itineraryStore.selectedDayIndex()).toBe(2);

    await itineraryStore.deleteDay('d3');
    expect(itineraryStore.trip()!.days).toHaveLength(1);
    expect(itineraryStore.selectedDayIndex()).toBe(1);

    // Last remaining day must not be deleted.
    await itineraryStore.deleteDay('d1');
    expect(itineraryStore.trip()!.days).toHaveLength(1);
  });

  it('ExpenseStore recalculates summary totals and categories immediately on updateExpense', async () => {
    const expenseStore = TestBed.inject(ExpenseStore);
    await expenseStore.loadExpenses('trip-1');
    expect(expenseStore.summary()?.total_home_amount).toBe('215.00');

    await expenseStore.updateExpense('trip-1', 'exp-1', {
      title: 'Matcha Gift',
      category: 'SHOPPING',
      amount_original: 2000,
      exchange_rate: 0.22,
      trip_day_id: 'd2',
    });

    const summary = expenseStore.summary()!;
    expect(summary.total_home_amount).toBe('440.00');
    expect(summary.by_category).toEqual({ SHOPPING: '440.00' });
    expect(summary.items[0].title).toBe('Matcha Gift');
    expect(summary.items[0].trip_day_id).toBe('d2');
  });

  it('ItineraryStore.reorderSlotIndex reorders slots optimistically, normalizes sort_order, and rolls back on error', async () => {
    const itemA = makeItem({ id: 'a', title: 'Shrine', sort_order: 0 });
    const itemB1 = makeItem({
      id: 'b1',
      title: 'Ramen A',
      sort_order: 1,
      choice_group_id: 'g-lunch',
      is_selected: true,
    });
    const itemB2 = makeItem({
      id: 'b2',
      title: 'Ramen B',
      sort_order: 2,
      choice_group_id: 'g-lunch',
      is_selected: false,
    });
    const itemC = makeItem({ id: 'c', title: 'Tower', sort_order: 3 });

    const baseTrip = makeTripDetail();
    baseTrip.days[0].options[0].items = [itemA, itemB1, itemB2, itemC];

    let shouldFail = false;
    const reorderCalls: { optionId: string; itemIds: string[] }[] = [];
    apiMock['getTrip'] = async () => structuredClone(baseTrip);
    apiMock['reorderItems'] = async (
      optionId: string,
      itemIds: string[],
    ): Promise<DayOption> => {
      reorderCalls.push({ optionId, itemIds });
      if (shouldFail) {
        throw new Error('Network unavailable');
      }
      const byId = new Map([itemA, itemB1, itemB2, itemC].map((it) => [it.id, it]));
      return {
        ...baseTrip.days[0].options[0],
        items: itemIds.map((id, idx) => ({ ...byId.get(id)!, sort_order: idx })),
      };
    };

    const itineraryStore = TestBed.inject(ItineraryStore);
    await itineraryStore.loadTrip('trip-1');

    // Drag slot 0 (Shrine) after slot 2 (Tower) -> [g-lunch(b1,b2), c, a]
    await itineraryStore.reorderSlotIndex(0, 2);
    expect(reorderCalls).toEqual([{ optionId: 'opt-d1', itemIds: ['b1', 'b2', 'c', 'a'] }]);
    expect(
      itineraryStore
        .selectedOption()!
        .items.map((it) => ({ id: it.id, sort_order: it.sort_order })),
    ).toEqual([
      { id: 'b1', sort_order: 0 },
      { id: 'b2', sort_order: 1 },
      { id: 'c', sort_order: 2 },
      { id: 'a', sort_order: 3 },
    ]);

    // No-op / out-of-bounds does not call API
    await itineraryStore.reorderSlotIndex(1, 1);
    await itineraryStore.reorderSlotIndex(-1, 2);
    await itineraryStore.reorderSlotIndex(0, 9);
    expect(reorderCalls).toHaveLength(1);

    // Error triggers rollback and sets store error
    shouldFail = true;
    await itineraryStore.reorderSlotIndex(2, 0);
    expect(itineraryStore.error()).toBe('Network unavailable');
    expect(itineraryStore.selectedOption()!.items.map((it) => it.id)).toEqual([
      'b1',
      'b2',
      'c',
      'a',
    ]);
  });

  it('ItineraryStore.moveItem delegates directly to reorderSlotIndex', async () => {
    const itemA = makeItem({ id: 'a', sort_order: 0 });
    const itemB = makeItem({ id: 'b', sort_order: 1 });
    const itemC = makeItem({ id: 'c', sort_order: 2 });

    const baseTrip = makeTripDetail();
    baseTrip.days[0].options[0].items = [itemA, itemB, itemC];
    apiMock['getTrip'] = async () => structuredClone(baseTrip);
    apiMock['reorderItems'] = async (
      _optionId: string,
      itemIds: string[],
    ): Promise<DayOption> => {
      const byId = new Map([itemA, itemB, itemC].map((it) => [it.id, it]));
      return {
        ...baseTrip.days[0].options[0],
        items: itemIds.map((id, idx) => ({ ...byId.get(id)!, sort_order: idx })),
      };
    };

    const itineraryStore = TestBed.inject(ItineraryStore);
    await itineraryStore.loadTrip('trip-1');

    const spy = vi.spyOn(itineraryStore, 'reorderSlotIndex');
    await itineraryStore.moveItem(itemB, -1);
    expect(spy).toHaveBeenCalledWith(1, 0);

    await itineraryStore.moveItem('c', -1);
    expect(spy).toHaveBeenCalledWith(2, 1);
  });

  it('ItineraryStore auto-selects today when loading an in-progress trip and resets when switching trips', async () => {
    const today = getDestinationNow(resolveTripTimezone({ country_codes: ['JP'] })).isoDate;
    const yesterday = addDaysToIsoDate(today, -1);
    const tomorrow = addDaysToIsoDate(today, 1);

    const activeTrip = makeTripDetail({
      id: 'trip-active',
      country_codes: ['JP'],
      status: 'ACTIVE',
      start_date: yesterday,
      end_date: tomorrow,
      days: [
        makeDay('ad-1', 1, yesterday),
        makeDay('ad-2', 2, today),
        makeDay('ad-3', 3, tomorrow),
      ],
    });
    const futureTrip = makeTripDetail({
      id: 'trip-future',
      status: 'PLANNING',
      start_date: '2027-03-01',
      end_date: '2027-03-03',
      days: [
        makeDay('fd-1', 1, '2027-03-01'),
        makeDay('fd-2', 2, '2027-03-02'),
        makeDay('fd-3', 3, '2027-03-03'),
      ],
    });

    apiMock['getTrip'] = async (tripId: string) =>
      structuredClone(tripId === 'trip-active' ? activeTrip : futureTrip);

    const itineraryStore = TestBed.inject(ItineraryStore);
    await itineraryStore.loadTrip('trip-active');
    expect(itineraryStore.selectedDayIndex()).toBe(2);

    // Reloading the same trip keeps manual day selection; switching trips resets to that trip's default.
    itineraryStore.selectDay(3);
    await itineraryStore.loadTrip('trip-active');
    expect(itineraryStore.selectedDayIndex()).toBe(3);

    await itineraryStore.loadTrip('trip-future');
    expect(itineraryStore.selectedDayIndex()).toBe(1);
  });

  it('AdminStore discards stale out-of-order search responses via _runtime.usersSeq', async () => {
    const firstUser: AdminUserItem = {
      id: 'u-first',
      email: 'first@example.test',
      display_name: 'First',
      role: 'USER',
      is_active: true,
      trip_count: 0,
      active_token_count: 0,
      last_login_at: null,
      created_at: '2026-11-01T00:00:00Z',
    };
    const secondUser: AdminUserItem = { ...firstUser, id: 'u-second', display_name: 'Second' };

    let resolveFirst!: (val: unknown) => void;
    let resolveSecond!: (val: unknown) => void;
    apiMock['listAdminUsers'] = vi
      .fn()
      .mockImplementationOnce(() => new Promise((r) => (resolveFirst = r)))
      .mockImplementationOnce(() => new Promise((r) => (resolveSecond = r)));

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [AdminStore, { provide: TripilotApiService, useValue: apiMock }],
    });
    const adminStore = TestBed.inject(AdminStore);

    const p1 = adminStore.setSearchQuery('first');
    const p2 = adminStore.setSearchQuery('second');

    resolveSecond({
      total: 1,
      active_friends_count: 0,
      available_invites_count: 0,
      items: [secondUser],
    });
    await p2;
    expect(adminStore.users().map((u) => u.id)).toEqual(['u-second']);

    // Resolving the older request afterwards must not overwrite the newer list.
    resolveFirst({
      total: 1,
      active_friends_count: 0,
      available_invites_count: 0,
      items: [firstUser],
    });
    await p1;
    expect(adminStore.users().map((u) => u.id)).toEqual(['u-second']);
  });

  it('ExpenseStore skips stale deleteExpense rollback when a newer mutation supersedes it', async () => {
    let rejectDelete!: (err: Error) => void;
    apiMock['deleteExpense'] = vi.fn().mockImplementation(
      () => new Promise((_res, rej) => (rejectDelete = rej)),
    );
    apiMock['createExpense'] = vi.fn().mockResolvedValue({
      id: 'exp-2',
      trip_id: 'trip-1',
      trip_day_id: 'd1',
      itinerary_item_id: null,
      title: 'Coffee',
      category: 'FOOD',
      amount_original: '500',
      currency_original: 'JPY',
      exchange_rate: '0.2',
      amount_home: '100.00',
      currency_home: 'TWD',
      paid_at: '2026-11-01T14:00:00Z',
      payment_method: null,
      notes: null,
    });

    const expenseStore = TestBed.inject(ExpenseStore);
    await expenseStore.loadExpenses('trip-1');

    const pendingDelete = expenseStore.deleteExpense('trip-1', 'exp-1');
    await expenseStore.addExpense('trip-1', {
      title: 'Coffee',
      category: 'FOOD',
      amount_original: 500,
      currency_original: 'JPY',
      exchange_rate: 0.2,
    });
    expect(expenseStore.summary()?.items.map((i) => i.id)).toEqual(['exp-2']);

    rejectDelete(new Error('Delete failed'));
    await pendingDelete;
    // Newer addExpense must remain intact instead of rolling back to exp-1.
    expect(expenseStore.summary()?.items.map((i) => i.id)).toEqual(['exp-2']);
  });

  it('ChecklistStore discards stale trip load and out-of-order toggle responses', async () => {
    const itemA: ChecklistItem = {
      id: 'ck-1',
      trip_id: 'trip-1',
      group: 'TODO',
      title: 'Passport',
      due_date: null,
      is_done: false,
      notes: null,
      sort_order: 0,
      created_at: '2026-11-01T00:00:00Z',
      updated_at: '2026-11-01T00:00:00Z',
    };
    const itemB: ChecklistItem = { ...itemA, id: 'ck-2', trip_id: 'trip-2', title: 'JR Pass' };

    let resolveTrip1!: (val: unknown) => void;
    apiMock['getTripChecklist'] = vi
      .fn()
      .mockImplementationOnce(() => new Promise((r) => (resolveTrip1 = r)))
      .mockResolvedValueOnce({
        trip_id: 'trip-2',
        total_count: 1,
        done_count: 0,
        items: [itemB],
      });

    let resolveFirstToggle!: (val: unknown) => void;
    apiMock['updateChecklistItem'] = vi
      .fn()
      .mockImplementationOnce(() => new Promise((r) => (resolveFirstToggle = r)))
      .mockResolvedValueOnce({ ...itemB, is_done: false, updated_at: '2026-11-01T00:02:00Z' });

    TestBed.inject(I18nService).setLocale('en');
    const checklistStore = TestBed.inject(ChecklistStore);

    const pTrip1 = checklistStore.loadTripChecklist('trip-1');
    await checklistStore.loadTripChecklist('trip-2');
    expect(checklistStore.items().map((i) => i.id)).toEqual(['ck-2']);

    resolveTrip1({ trip_id: 'trip-1', total_count: 1, done_count: 0, items: [itemA] });
    await pTrip1;
    expect(checklistStore.items().map((i) => i.id)).toEqual(['ck-2']);

    // Rapid double toggle on itemB: first resolves true, second resolves false; final state must stay false.
    const t1 = checklistStore.toggleItem(itemB);
    const t2 = checklistStore.toggleItem({ ...itemB, is_done: true });
    await t2;
    resolveFirstToggle({ ...itemB, is_done: true, updated_at: '2026-11-01T00:01:00Z' });
    await t1;
    expect(checklistStore.items()[0].is_done).toBe(false);
  });

  it('ItineraryStore manages shares, propagates create/revoke errors, and clears shares on trip switch (PS-BUG-02 / T-15)', async () => {
    const policy = {
      include_booking_refs: false,
      include_notes: true,
      include_expenses: false,
      include_backup_options: false,
    };
    const shareA: TripShare = {
      id: 'share-a',
      trip_id: 'trip-1',
      token: 'tok-a',
      label: 'Shared Link',
      visibility_policy: policy,
      expires_at: null,
      revoked_at: null,
      created_at: '2026-11-01T00:00:00Z',
    };
    const shareB: TripShare = {
      ...shareA,
      id: 'share-b',
      token: 'tok-b',
      created_at: '2026-11-02T00:00:00Z',
    };

    const trip1 = makeTripDetail({ id: 'trip-1', title: 'Trip One' });
    const trip2 = makeTripDetail({ id: 'trip-2', title: 'Trip Two' });
    apiMock['getTrip'] = vi.fn(async (id: string) =>
      structuredClone(id === 'trip-1' ? trip1 : trip2),
    );
    apiMock['listShares'] = vi
      .fn()
      .mockResolvedValueOnce([shareA])
      .mockRejectedValueOnce(new Error('List shares failed'));
    apiMock['createShare'] = vi
      .fn()
      .mockResolvedValueOnce(shareB)
      .mockRejectedValueOnce(new Error('Create share failed'));
    apiMock['revokeShare'] = vi
      .fn()
      .mockRejectedValueOnce(new Error('Revoke share failed'))
      .mockResolvedValueOnce(undefined);

    const itineraryStore = TestBed.inject(ItineraryStore);
    await itineraryStore.loadTrip('trip-1');

    // loadShares populates shares on success and records store.error on failure without throwing.
    await itineraryStore.loadShares('trip-1');
    expect(itineraryStore.shares().map((s) => s.id)).toEqual(['share-a']);

    await itineraryStore.loadShares('trip-1');
    expect(itineraryStore.error()).toBe('List shares failed');
    expect(itineraryStore.shares().map((s) => s.id)).toEqual(['share-a']);

    // createShare prepends on success; records store.error and rethrows on failure.
    const created = await itineraryStore.createShare('trip-1', 'Shared Link', policy);
    expect(created.id).toBe('share-b');
    expect(itineraryStore.shares().map((s) => s.id)).toEqual(['share-b', 'share-a']);

    await expect(itineraryStore.createShare('trip-1', 'Shared Link', policy)).rejects.toThrow(
      'Create share failed',
    );
    expect(itineraryStore.error()).toBe('Create share failed');

    // revokeShare records store.error, preserves shares, and rethrows on failure; removes on success.
    await expect(itineraryStore.revokeShare('trip-1', 'share-b')).rejects.toThrow(
      'Revoke share failed',
    );
    expect(itineraryStore.error()).toBe('Revoke share failed');
    expect(itineraryStore.shares().map((s) => s.id)).toEqual(['share-b', 'share-a']);

    await itineraryStore.revokeShare('trip-1', 'share-b');
    expect(itineraryStore.shares().map((s) => s.id)).toEqual(['share-a']);

    // Reloading the same trip preserves current shares; switching trips clears shares immediately
    // and discards stale in-flight loadShares responses from the previous trip.
    await itineraryStore.loadTrip('trip-1');
    expect(itineraryStore.shares().map((s) => s.id)).toEqual(['share-a']);

    let resolveStaleShares!: (shares: TripShare[]) => void;
    apiMock['listShares'] = vi.fn(
      () => new Promise<TripShare[]>((resolve) => (resolveStaleShares = resolve)),
    );
    const staleLoad = itineraryStore.loadShares('trip-1');

    await itineraryStore.loadTrip('trip-2');
    expect(itineraryStore.trip()?.id).toBe('trip-2');
    expect(itineraryStore.shares()).toEqual([]);

    resolveStaleShares([shareA]);
    await staleLoad;
    expect(itineraryStore.shares()).toEqual([]);
  });

  it('ItineraryStore refreshes downstream STAY routes on deleteDay, setActiveOption, selectChoiceItem, and promoted-sibling deleteItem (TI-BUG-02 / T-23)', async () => {
    const stayA = makeItem({
      id: 'stay-a',
      day_option_id: 'opt-d1',
      type: 'STAY',
      title: 'Hakata Hotel',
      latitude: 33.5902,
      longitude: 130.4207,
    });
    const stayB = makeItem({
      id: 'stay-b',
      day_option_id: 'opt-d1-b',
      type: 'STAY',
      title: 'Tenjin Hotel',
      latitude: 33.5914,
      longitude: 130.3989,
    });
    const spotD2 = makeItem({
      id: 'spot-d2',
      day_option_id: 'opt-d2',
      type: 'SPOT',
      title: 'Dazaifu',
      latitude: 33.5215,
      longitude: 130.5349,
    });

    const initialTrip = makeTripDetail({
      days: [
        {
          ...makeDay('d1', 1, '2026-11-01'),
          options: [
            {
              ...makeDay('d1', 1, '2026-11-01').options[0],
              items: [stayA],
            },
            {
              id: 'opt-d1-b',
              trip_day_id: 'd1',
              label: 'Plan B',
              sort_order: 1,
              summary_notes: null,
              cached_ground_distance_km: 0,
              cached_distance_is_approx: false,
              items: [stayB],
              route_segments: [],
            },
          ],
        },
        {
          ...makeDay('d2', 2, '2026-11-02'),
          options: [
            {
              ...makeDay('d2', 2, '2026-11-02').options[0],
              items: [spotD2],
              route_segments: [
                {
                  id: 'seg-old',
                  from_item_id: 'stay-a',
                  to_item_id: 'spot-d2',
                  profile: 'driving',
                  distance_km: 15.2,
                  duration_min: 28,
                  geometry_polyline: 'old_poly',
                  is_approx: false,
                },
              ],
            },
          ],
        },
      ],
    });

    let serverTrip = structuredClone(initialTrip);
    const getTripSpy = vi.fn(async () => structuredClone(serverTrip));
    apiMock['getTrip'] = getTripSpy;
    apiMock['setActiveOption'] = vi.fn(async (_dayId: string, optionId: string) => {
      serverTrip = {
        ...serverTrip,
        days: serverTrip.days.map((d, idx) =>
          idx === 0
            ? { ...d, active_option_id: optionId }
            : {
                ...d,
                options: d.options.map((opt) => ({
                  ...opt,
                  route_segments: [
                    {
                      id: 'seg-switched',
                      from_item_id: 'stay-b',
                      to_item_id: 'spot-d2',
                      profile: 'driving',
                      distance_km: 16.4,
                      duration_min: 31,
                      geometry_polyline: 'new_poly',
                      is_approx: false,
                    },
                  ],
                })),
              },
        ),
      };
      return structuredClone(serverTrip.days[0]);
    });

    const itineraryStore = TestBed.inject(ItineraryStore);
    await itineraryStore.loadTrip('trip-1');
    expect(getTripSpy).toHaveBeenCalledTimes(1);

    // 1. setActiveOption on a day with STAY refreshes downstream route_segments silently.
    await itineraryStore.setActiveOption('d1', 'opt-d1-b');
    await Promise.resolve();
    expect(getTripSpy).toHaveBeenCalledTimes(2);
    expect(itineraryStore.trip()?.days[1].options[0].route_segments[0].from_item_id).toBe(
      'stay-b',
    );

    // 2. deleteDay on Day 1 (which contains STAYs) refreshes downstream route_segments silently.
    apiMock['deleteDay'] = vi.fn(async () => {
      serverTrip = {
        ...serverTrip,
        end_date: '2026-11-01',
        days: [
          {
            ...serverTrip.days[1],
            day_index: 1,
            date: '2026-11-01',
            options: serverTrip.days[1].options.map((opt) => ({
              ...opt,
              route_segments: [],
            })),
          },
        ],
      };
    });
    await itineraryStore.deleteDay('d1');
    await Promise.resolve();
    expect(getTripSpy).toHaveBeenCalledTimes(3);
    expect(itineraryStore.trip()?.days[0].options[0].route_segments).toEqual([]);

    // 3. selectChoiceItem refreshes routes on STAY/geolocated choice switch, and records store.error on failure.
    const unpinnedChoice = makeItem({
      id: 'choice-unpinned',
      day_option_id: 'opt-d2',
      title: 'Walkable Cafe',
      choice_group_id: 'grp-1',
      is_selected: true,
      latitude: null,
      longitude: null,
    });
    const geolocatedSibling = makeItem({
      id: 'choice-geo',
      day_option_id: 'opt-d2',
      title: 'Canal City Ramen',
      choice_group_id: 'grp-1',
      is_selected: false,
      latitude: 33.5898,
      longitude: 130.4108,
    });
    serverTrip.days[0].options[0].items = [unpinnedChoice, geolocatedSibling];
    await itineraryStore.loadTrip('trip-1');
    const callsAfterReload = getTripSpy.mock.calls.length;

    apiMock['selectChoiceItem'] = vi
      .fn()
      .mockRejectedValueOnce(new Error('Choice switch conflict'))
      .mockImplementationOnce(async () => {
        serverTrip.days[0].options[0].items = [
          { ...unpinnedChoice, is_selected: false },
          { ...geolocatedSibling, is_selected: true },
        ];
        return structuredClone(serverTrip.days[0].options[0]);
      });

    // Failure rolls back optimistic selection AND records store.error.
    await itineraryStore.selectChoiceItem('choice-geo');
    expect(itineraryStore.error()).toBe('Choice switch conflict');
    expect(
      itineraryStore.selectedOption()?.items.find((it) => it.id === 'choice-unpinned')
        ?.is_selected,
    ).toBe(true);

    // Success clears error and triggers refreshTripSilently for geolocated choice.
    await itineraryStore.selectChoiceItem('choice-geo');
    await Promise.resolve();
    expect(itineraryStore.error()).toBeNull();
    expect(getTripSpy.mock.calls.length).toBe(callsAfterReload + 1);

    // 4. deleteItem on a non-geolocated selected choice that promotes a geolocated sibling triggers refreshTripSilently.
    serverTrip.days[0].options[0].items = [unpinnedChoice, geolocatedSibling];
    await itineraryStore.loadTrip('trip-1');
    const callsBeforeDelete = getTripSpy.mock.calls.length;
    apiMock['deleteItem'] = vi.fn(async () => {
      serverTrip.days[0].options[0].items = [{ ...geolocatedSibling, is_selected: true }];
    });

    await itineraryStore.deleteItem('choice-unpinned');
    await Promise.resolve();
    expect(getTripSpy.mock.calls.length).toBe(callsBeforeDelete + 1);
  });

  it('TripStore.updateTripStatus syncs OfflineCacheService and ItineraryStore, records error, and rethrows (TI-BUG-02 / T-23)', async () => {
    const tripStore = TestBed.inject(TripStore);
    const itineraryStore = TestBed.inject(ItineraryStore);
    const cache = TestBed.inject(OfflineCacheService);

    await tripStore.loadTrips();
    await itineraryStore.loadTrip('trip-1');
    expect(cache.get<TripDetail>('trip.trip-1')?.status).toBe('PLANNING');
    expect(itineraryStore.trip()?.status).toBe('PLANNING');

    apiMock['updateTrip'] = vi
      .fn()
      .mockResolvedValueOnce(makeTripDetail({ id: 'trip-1', status: 'COMPLETED', days: [] }))
      .mockRejectedValueOnce(new Error('Status update blocked'));

    await tripStore.updateTripStatus('trip-1', 'COMPLETED');
    expect(tripStore.trips()[0].status).toBe('COMPLETED');
    expect(cache.get<TripDetail>('trip.trip-1')?.status).toBe('COMPLETED');
    // Existing cached days are preserved even if update response had empty days.
    expect(cache.get<TripDetail>('trip.trip-1')?.days).toHaveLength(3);
    expect(itineraryStore.trip()?.status).toBe('COMPLETED');
    expect(itineraryStore.trip()?.days).toHaveLength(3);

    await expect(tripStore.updateTripStatus('trip-1', 'PLANNING')).rejects.toThrow(
      'Status update blocked',
    );
    expect(tripStore.error()).toBe('Status update blocked');
  });
});
