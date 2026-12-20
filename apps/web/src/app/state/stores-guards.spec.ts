import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { TripilotApiService } from '../core/api/tripilot-api.service';
import { OfflineCacheService } from '../core/cache/offline-cache.service';
import { ConnectivityService } from '../core/network/connectivity.service';
import {
  ApiTokenCreated,
  ApiTokenItem,
  DayOption,
  ExpenseItem,
  ItineraryItem,
  TripDay,
  TripDetail,
  TripExpensesSummary,
  TripMember,
  TripSettlement,
  UserProfile,
} from '../core/models/tripilot.models';
import { AnnouncementStore } from './announcement.store';
import { AuthStore } from './auth.store';
import { ExpenseStore } from './expense.store';
import { ItineraryStore } from './itinerary.store';
import { StatsStore } from './stats.store';
import { TripStore } from './trip.store';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeHttpError(detail: string, status = 400): HttpErrorResponse {
  return new HttpErrorResponse({
    status,
    statusText: 'Bad Request',
    url: '/api/v1/test',
    error: { detail },
  });
}

function makeProfile(overrides?: Partial<UserProfile>): UserProfile {
  return {
    id: 'u-1',
    email: 'traveler@example.com',
    display_name: 'Traveler',
    role: 'FRIEND',
    is_active: true,
    last_login_at: '2026-11-27T00:00:00Z',
    home_country_code: 'TW',
    home_currency: 'TWD',
    created_at: '2026-11-01T00:00:00Z',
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

function makeItem(overrides?: Partial<ItineraryItem>): ItineraryItem {
  return {
    id: 'item-1',
    day_option_id: 'opt-d1',
    type: 'SPOT',
    sort_order: 0,
    title: 'Kiyomizu-dera',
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

function makeTripDetail(overrides?: Partial<TripDetail>): TripDetail {
  return {
    id: 'trip-1',
    title: 'Kyoto Autumn',
    destination_summary: 'Kyoto',
    country_codes: ['JP'],
    start_date: '2026-11-01',
    end_date: '2026-11-02',
    default_currency: 'JPY',
    cover_image_url: null,
    status: 'PLANNING',
    created_at: '2026-10-01T00:00:00Z',
    updated_at: '2026-10-01T00:00:00Z',
    notes: null,
    days: [makeDay('d1', 1, '2026-11-01'), makeDay('d2', 2, '2026-11-02')],
    ...overrides,
  };
}

function makeExpenseSummary(overrides?: Partial<TripExpensesSummary>): TripExpensesSummary {
  return {
    trip_id: 'trip-1',
    home_currency: 'TWD',
    total_home_amount: '200.00',
    my_home_amount: '200.00',
    by_category: { FOOD: '200.00' },
    members: [
      {
        id: 'm-1',
        trip_id: 'trip-1',
        name: 'Me',
        is_default_self: true,
        avatar_color: '#6B8A7A',
        sort_order: 0,
        created_at: '2026-11-01T00:00:00Z',
      },
    ],
    settlements: [
      {
        id: 'set-1',
        trip_id: 'trip-1',
        from_member_id: 'm-1',
        to_member_id: 'm-2',
        amount_home: '50.00',
        currency_home: 'TWD',
        settled_at: '2026-11-01T00:00:00Z',
        notes: null,
      },
    ],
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
        exchange_rate: '0.2',
        amount_home: '200.00',
        currency_home: 'TWD',
        paid_at: '2026-11-01T12:00:00Z',
        payment_method: null,
        notes: null,
      },
    ],
    ...overrides,
  };
}

describe('SignalStore sequence guards and API error extraction', () => {
  let apiMock: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(() => {
    localStorage.clear();
    apiMock = {
      getMe: vi.fn(),
      updateMe: vi.fn(),
      redeemInviteCode: vi.fn(),
      listTokens: vi.fn(),
      createToken: vi.fn(),
      revokeToken: vi.fn(),
      listTrips: vi.fn(),
      createTrip: vi.fn(),
      updateTrip: vi.fn(),
      deleteTrip: vi.fn(),
      getTrip: vi.fn(),
      addItem: vi.fn(),
      updateItem: vi.fn(),
      moveItem: vi.fn(),
      deleteItem: vi.fn(),
      selectChoiceItem: vi.fn(),
      addDayOption: vi.fn(),
      cloneDayOption: vi.fn(),
      updateDayOption: vi.fn(),
      deleteDayOption: vi.fn(),
      appendDay: vi.fn(),
      deleteDay: vi.fn(),
      updateDay: vi.fn(),
      setActiveOption: vi.fn(),
      getStats: vi.fn(),
      listExpenses: vi.fn(),
      createExpense: vi.fn(),
      updateExpense: vi.fn(),
      deleteExpense: vi.fn(),
      createTripMember: vi.fn(),
      updateTripMember: vi.fn(),
      deleteTripMember: vi.fn(),
      createTripSettlement: vi.fn(),
      deleteTripSettlement: vi.fn(),
    };

    TestBed.configureTestingModule({
      providers: [{ provide: TripilotApiService, useValue: apiMock }],
    });
    TestBed.inject(AuthStore).reset();
    TestBed.inject(TripStore).reset();
    TestBed.inject(ItineraryStore).reset();
    TestBed.inject(StatsStore).reset();
    TestBed.inject(ExpenseStore).reset();
    TestBed.inject(AnnouncementStore).reset();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('AuthStore suppresses stale ensureProfileLoaded across reset() without clearing newer inflight request', async () => {
    const first = deferred<UserProfile>();
    const second = deferred<UserProfile>();
    apiMock['getMe']
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    const authStore = TestBed.inject(AuthStore);
    const p1 = authStore.ensureProfileLoaded();

    authStore.reset();

    const p2 = authStore.ensureProfileLoaded();
    const p2Coalesced = authStore.ensureProfileLoaded();

    const user2 = makeProfile({ id: 'u-2', email: 'new@example.com' });
    first.resolve(makeProfile({ id: 'u-1', email: 'old@example.com' }));
    expect(await p1).toBeNull();
    expect(authStore.profile()).toBeNull();

    // Resolving the old request must not have cleared inflightProfile for user2.
    second.resolve(user2);
    expect(await p2).toEqual(user2);
    expect(await p2Coalesced).toEqual(user2);
    expect(authStore.profile()?.id).toBe('u-2');
    expect(apiMock['getMe']).toHaveBeenCalledTimes(2);
  });

  it('AuthStore suppresses stale mutations after reset() and extracts API error detail in createToken', async () => {
    const authStore = TestBed.inject(AuthStore);

    const pendingLoad = deferred<UserProfile>();
    const pendingTokens = deferred<ApiTokenItem[]>();
    const pendingCreate = deferred<ApiTokenCreated>();
    apiMock['getMe'].mockReturnValueOnce(pendingLoad.promise);
    apiMock['listTokens'].mockReturnValueOnce(pendingTokens.promise);
    apiMock['createToken'].mockReturnValueOnce(pendingCreate.promise);

    const pLoad = authStore.loadProfile();
    const pTokens = authStore.loadTokens();
    const pCreate = authStore.createToken('CLI');

    authStore.reset();

    pendingLoad.resolve(makeProfile());
    pendingTokens.resolve([
      {
        id: 'tok-old',
        name: 'Old',
        token_prefix: 'tp_pat_old',
        scopes: [],
        last_used_at: null,
        expires_at: null,
        revoked_at: null,
        created_at: '2026-11-01T00:00:00Z',
      },
    ]);
    pendingCreate.resolve({
      id: 'tok-stale',
      name: 'CLI',
      token_prefix: 'tp_pat_stale',
      scopes: [],
      last_used_at: null,
      expires_at: null,
      revoked_at: null,
      created_at: '2026-11-01T00:00:00Z',
      plaintext_token: 'tp_pat_secret',
    });

    await Promise.all([pLoad, pTokens, pCreate]);
    expect(authStore.profile()).toBeNull();
    expect(authStore.tokens()).toEqual([]);
    expect(authStore.lastCreatedToken()).toBeNull();

    // Verify createToken error handling & finally cleanup.
    apiMock['createToken'].mockRejectedValueOnce(makeHttpError('Token limit reached', 422));
    await expect(authStore.createToken('Too Many')).rejects.toBeInstanceOf(HttpErrorResponse);
    expect(authStore.error()).toBe('Token limit reached');
    expect(authStore.loading()).toBe(false);

    // Stale updateProfile, redeemInviteCode, and revokeToken after reset() must not write state.
    const pendingUpdate = deferred<UserProfile>();
    const pendingRedeem = deferred<UserProfile>();
    const pendingRevoke = deferred<void>();
    apiMock['updateMe'].mockReturnValueOnce(pendingUpdate.promise);
    apiMock['redeemInviteCode'].mockReturnValueOnce(pendingRedeem.promise);
    apiMock['revokeToken'].mockReturnValueOnce(pendingRevoke.promise);

    const pUpdate = authStore.updateProfile({ display_name: 'Stale' });
    const pRedeem = authStore.redeemInviteCode('INV-1');
    const pRevoke = authStore.revokeToken('tok-1');

    authStore.reset();
    pendingUpdate.resolve(makeProfile({ display_name: 'Stale' }));
    pendingRedeem.resolve(makeProfile({ role: 'FRIEND' }));
    pendingRevoke.reject(makeHttpError('Revoke failed', 400));

    await pUpdate;
    await pRedeem;
    await expect(pRevoke).rejects.toBeInstanceOf(HttpErrorResponse);
    expect(authStore.profile()).toBeNull();
    expect(authStore.error()).toBeNull();
  });

  it('AuthStore detects 403 suspended consistently across ensureProfileLoaded() and loadProfile()', async () => {
    const authStore = TestBed.inject(AuthStore);

    apiMock['getMe'].mockRejectedValueOnce(makeHttpError('Account has been suspended', 403));
    const ensured = await authStore.ensureProfileLoaded();
    expect(ensured).toBeNull();
    expect(authStore.profile()).toBeNull();
    expect(authStore.suspended()).toBe(true);

    // Hydrate an active profile first, then verify loadProfile() clears profile and sets suspended on 403.
    authStore.reset();
    apiMock['getMe'].mockResolvedValueOnce(makeProfile({ role: 'FRIEND', is_active: true }));
    await authStore.loadProfile();
    expect(authStore.profile()?.role).toBe('FRIEND');
    expect(authStore.suspended()).toBe(false);

    apiMock['getMe'].mockRejectedValueOnce(makeHttpError('Account has been suspended', 403));
    await authStore.loadProfile();
    expect(authStore.profile()).toBeNull();
    expect(authStore.suspended()).toBe(true);
    expect(authStore.loading()).toBe(false);
    expect(authStore.error()).toBe('Account has been suspended');

    // Non-suspension 403 must not flip suspended to true.
    authStore.reset();
    apiMock['getMe'].mockRejectedValueOnce(makeHttpError('Invite code required', 403));
    await authStore.loadProfile();
    expect(authStore.suspended()).toBe(false);
    expect(authStore.error()).toBe('Invite code required');
  });

  it('TripStore suppresses stale mutations across reset() and concurrent updates, and extracts API detail', async () => {
    const tripStore = TestBed.inject(TripStore);
    const trip1 = makeTripDetail({ id: 'trip-1', title: 'Kyoto' });
    apiMock['listTrips'].mockResolvedValueOnce([trip1]);
    await tripStore.loadTrips();

    const firstUpdate = deferred<TripDetail>();
    const secondUpdate = deferred<TripDetail>();
    apiMock['updateTrip']
      .mockReturnValueOnce(firstUpdate.promise)
      .mockReturnValueOnce(secondUpdate.promise);

    const p1 = tripStore.updateTripStatus('trip-1', 'ACTIVE');
    const p2 = tripStore.updateTripStatus('trip-1', 'COMPLETED');

    secondUpdate.resolve(makeTripDetail({ id: 'trip-1', status: 'COMPLETED' }));
    await p2;
    firstUpdate.resolve(makeTripDetail({ id: 'trip-1', status: 'ACTIVE' }));
    await p1;
    expect(tripStore.trips()[0].status).toBe('COMPLETED');

    const pendingCreate = deferred<TripDetail>();
    apiMock['createTrip'].mockReturnValueOnce(pendingCreate.promise);
    const pCreate = tripStore.createTrip({
      title: 'Sapporo',
      destination_summary: 'Sapporo',
      country_codes: ['JP'],
      start_date: '2026-12-01',
      end_date: '2026-12-03',
      default_currency: 'JPY',
    });
    tripStore.reset();
    pendingCreate.resolve(makeTripDetail({ id: 'trip-new', title: 'Sapporo' }));
    await pCreate;
    expect(tripStore.trips()).toEqual([]);
    expect(tripStore.lastSelectedTripId()).toBeNull();

    apiMock['createTrip'].mockRejectedValueOnce(makeHttpError('Trip quota exceeded', 403));
    await expect(
      tripStore.createTrip({
        title: 'Fail',
        destination_summary: 'Fail',
        country_codes: ['JP'],
        start_date: '2026-12-01',
        end_date: '2026-12-03',
        default_currency: 'JPY',
      }),
    ).rejects.toBeInstanceOf(HttpErrorResponse);
    expect(tripStore.error()).toBe('Trip quota exceeded');

    // updateTripStatus extracts API error detail and rethrows, and suppresses stale error after reset().
    apiMock['updateTrip'].mockRejectedValueOnce(makeHttpError('Cannot archive locked trip', 409));
    await expect(tripStore.updateTripStatus('trip-1', 'ARCHIVED')).rejects.toBeInstanceOf(
      HttpErrorResponse,
    );
    expect(tripStore.error()).toBe('Cannot archive locked trip');

    const staleStatus = deferred<TripDetail>();
    apiMock['updateTrip'].mockReturnValueOnce(staleStatus.promise);
    const pStaleStatus = tripStore.updateTripStatus('trip-1', 'COMPLETED');
    tripStore.reset();
    staleStatus.reject(makeHttpError('Stale status failure', 500));
    await expect(pStaleStatus).rejects.toBeInstanceOf(HttpErrorResponse);
    expect(tripStore.error()).toBeNull();
  });

  it('ItineraryStore suppresses stale addItem, updateItem, moveItemToOption, and option/day mutations', async () => {
    const itineraryStore = TestBed.inject(ItineraryStore);
    const baseTrip = makeTripDetail({
      days: [
        {
          ...makeDay('d1', 1, '2026-11-01'),
          options: [
            {
              id: 'opt-d1',
              trip_day_id: 'd1',
              label: 'Plan A',
              sort_order: 0,
              summary_notes: null,
              cached_ground_distance_km: 0,
              cached_distance_is_approx: false,
              items: [makeItem({ id: 'item-1', title: 'Initial' })],
              route_segments: [],
            },
            {
              id: 'opt-d1-b',
              trip_day_id: 'd1',
              label: 'Plan B',
              sort_order: 1,
              summary_notes: null,
              cached_ground_distance_km: 0,
              cached_distance_is_approx: false,
              items: [],
              route_segments: [],
            },
          ],
        },
        makeDay('d2', 2, '2026-11-02'),
      ],
    });
    apiMock['getTrip'].mockResolvedValue(structuredClone(baseTrip));
    await itineraryStore.loadTrip('trip-1');

    // Concurrent addItem superseded by updateItem must not overwrite updateItem.
    const pendingAdd = deferred<ItineraryItem>();
    const pendingUpdate = deferred<ItineraryItem>();
    apiMock['addItem'].mockReturnValueOnce(pendingAdd.promise);
    apiMock['updateItem'].mockReturnValueOnce(pendingUpdate.promise);

    const pAdd = itineraryStore.addItem({ type: 'SPOT', title: 'Stale Add' });
    const pUpdate = itineraryStore.updateItem('item-1', { title: 'Updated Spot' });

    pendingUpdate.resolve(makeItem({ id: 'item-1', title: 'Updated Spot' }));
    await pUpdate;
    pendingAdd.resolve(makeItem({ id: 'item-2', title: 'Stale Add', sort_order: 1 }));
    await pAdd;

    expect(itineraryStore.selectedOption()!.items.map((i) => i.title)).toEqual(['Updated Spot']);

    // moveItemToOption superseded by reset() returns false and does not restore trip.
    const pendingMove = deferred<ItineraryItem>();
    apiMock['moveItem'].mockReturnValueOnce(pendingMove.promise);
    const pMove = itineraryStore.moveItemToOption('item-1', 'opt-d1-b');
    itineraryStore.reset();
    pendingMove.resolve(makeItem({ id: 'item-1', day_option_id: 'opt-d1-b' }));
    expect(await pMove).toBe(false);
    expect(itineraryStore.trip()).toBeNull();

    // Reload trip and verify option/day mutations ignore stale responses after loadTrip switch.
    await itineraryStore.loadTrip('trip-1');
    const pendingOption = deferred<DayOption>();
    const pendingRename = deferred<DayOption>();
    const pendingDayTitle = deferred<TripDay>();
    apiMock['addDayOption'].mockReturnValueOnce(pendingOption.promise);
    apiMock['updateDayOption'].mockReturnValueOnce(pendingRename.promise);
    apiMock['updateDay'].mockReturnValueOnce(pendingDayTitle.promise);

    const pBlank = itineraryStore.createBlankOption('Plan C');
    const pRename = itineraryStore.renameOption('opt-d1', 'Renamed Plan');
    const pTitle = itineraryStore.updateDayTitle('d1', 'Arrival');

    const otherTrip = makeTripDetail({ id: 'trip-2', title: 'Osaka' });
    apiMock['getTrip'].mockResolvedValueOnce(otherTrip);
    await itineraryStore.loadTrip('trip-2');

    pendingOption.resolve({
      id: 'opt-stale',
      trip_day_id: 'd1',
      label: 'Plan C',
      sort_order: 2,
      summary_notes: null,
      cached_ground_distance_km: 0,
      cached_distance_is_approx: false,
      items: [],
      route_segments: [],
    });
    pendingRename.resolve({
      id: 'opt-d1',
      trip_day_id: 'd1',
      label: 'Renamed Plan',
      sort_order: 0,
      summary_notes: null,
      cached_ground_distance_km: 0,
      cached_distance_is_approx: false,
      items: [],
      route_segments: [],
    });
    pendingDayTitle.resolve({ ...makeDay('d1', 1, '2026-11-01'), title: 'Arrival' });
    await Promise.all([pBlank, pRename, pTitle]);

    expect(itineraryStore.trip()?.id).toBe('trip-2');
    expect(itineraryStore.error()).toBeNull();

    // Remaining option/day mutations (clone, deleteOption, appendDay, deleteDay, setActiveOption)
    // suppress stale commits if reset() occurs mid-flight.
    apiMock['getTrip'].mockResolvedValue(structuredClone(baseTrip));
    await itineraryStore.loadTrip('trip-1');

    const pendingClone = deferred<DayOption>();
    const pendingDelOpt = deferred<TripDay>();
    const pendingAppendDay = deferred<TripDay>();
    const pendingDelDay = deferred<void>();
    const pendingSetActive = deferred<TripDay>();
    const pendingSelectChoice = deferred<DayOption>();
    apiMock['cloneDayOption'].mockReturnValueOnce(pendingClone.promise);
    apiMock['deleteDayOption'].mockReturnValueOnce(pendingDelOpt.promise);
    apiMock['appendDay'].mockReturnValueOnce(pendingAppendDay.promise);
    apiMock['deleteDay'].mockReturnValueOnce(pendingDelDay.promise);
    apiMock['setActiveOption'].mockReturnValueOnce(pendingSetActive.promise);
    apiMock['selectChoiceItem'].mockReturnValueOnce(pendingSelectChoice.promise);

    const pClone = itineraryStore.cloneCurrentOption('Plan A Copy');
    const pDelOpt = itineraryStore.deleteOption('d1', 'opt-d1-b');
    const pAppendDay = itineraryStore.appendDay();
    const pDelDay = itineraryStore.deleteDay('d2');
    const pSetActive = itineraryStore.setActiveOption('d1', 'opt-d1-b');
    const pSelectChoice = itineraryStore.selectChoiceItem('item-1');

    itineraryStore.reset();

    pendingClone.resolve({
      id: 'opt-clone',
      trip_day_id: 'd1',
      label: 'Plan A Copy',
      sort_order: 2,
      summary_notes: null,
      cached_ground_distance_km: 0,
      cached_distance_is_approx: false,
      items: [],
      route_segments: [],
    });
    pendingDelOpt.resolve(makeDay('d1', 1, '2026-11-01'));
    pendingAppendDay.resolve(makeDay('d3', 3, '2026-11-03'));
    pendingDelDay.resolve(undefined);
    pendingSetActive.resolve({ ...makeDay('d1', 1, '2026-11-01'), active_option_id: 'opt-d1-b' });
    pendingSelectChoice.reject(makeHttpError('Stale choice failure', 500));

    await Promise.all([pClone, pDelOpt, pAppendDay, pDelDay, pSetActive, pSelectChoice]);
    expect(itineraryStore.trip()).toBeNull();
    expect(itineraryStore.error()).toBeNull();
  });

  it('ItineraryStore, StatsStore, and ExpenseStore extract HttpErrorResponse detail messages', async () => {
    const itineraryStore = TestBed.inject(ItineraryStore);
    apiMock['getTrip'].mockRejectedValueOnce(makeHttpError('Itinerary locked', 409));
    await itineraryStore.loadTrip('trip-1');
    expect(itineraryStore.error()).toBe('Itinerary locked');

    const statsStore = TestBed.inject(StatsStore);
    apiMock['getStats'].mockRejectedValueOnce(makeHttpError('Stats unavailable', 503));
    await statsStore.loadStats();
    expect(statsStore.error()).toBe('Stats unavailable');

    const expenseStore = TestBed.inject(ExpenseStore);
    apiMock['listExpenses'].mockRejectedValueOnce(makeHttpError('Expense load blocked', 403));
    await expenseStore.loadExpenses('trip-1');
    expect(expenseStore.error()).toBe('Expense load blocked');

    apiMock['listExpenses'].mockResolvedValueOnce(makeExpenseSummary());
    await expenseStore.loadExpenses('trip-1');

    apiMock['createExpense'].mockRejectedValueOnce(makeHttpError('Expense invalid rate', 422));
    await expenseStore.addExpense('trip-1', {
      title: 'Coffee',
      category: 'FOOD',
      amount_original: 500,
      currency_original: 'JPY',
      exchange_rate: 0.2,
    });
    expect(expenseStore.error()).toBe('Expense invalid rate');

    apiMock['updateExpense'].mockRejectedValueOnce(makeHttpError('Expense update denied', 403));
    await expect(
      expenseStore.updateExpense('trip-1', 'exp-1', { title: 'Updated' }),
    ).rejects.toBeInstanceOf(HttpErrorResponse);
    expect(expenseStore.error()).toBe('Expense update denied');

    apiMock['deleteExpense'].mockRejectedValueOnce(makeHttpError('Expense delete denied', 403));
    await expenseStore.deleteExpense('trip-1', 'exp-1');
    expect(expenseStore.error()).toBe('Expense delete denied');

    apiMock['deleteTripSettlement'].mockRejectedValueOnce(
      makeHttpError('Settlement already locked', 409),
    );
    await expenseStore.deleteSettlement('trip-1', 'set-1');
    expect(expenseStore.error()).toBe('Settlement already locked');
  });

  it('ExpenseStore records extracted API error details on addMember, updateMember, deleteMember, and addSettlement', async () => {
    const expenseStore = TestBed.inject(ExpenseStore);
    apiMock['listExpenses'].mockResolvedValueOnce(makeExpenseSummary());
    await expenseStore.loadExpenses('trip-1');

    apiMock['createTripMember'].mockRejectedValueOnce(makeHttpError('Companion name invalid', 400));
    await expect(expenseStore.addMember('trip-1', { name: '' })).rejects.toBeInstanceOf(
      HttpErrorResponse,
    );
    expect(expenseStore.error()).toBe('Companion name invalid');

    apiMock['updateTripMember'].mockRejectedValueOnce(makeHttpError('Companion rename denied', 403));
    await expect(
      expenseStore.updateMember('trip-1', 'm-1', { name: 'Updated' }),
    ).rejects.toBeInstanceOf(HttpErrorResponse);
    expect(expenseStore.error()).toBe('Companion rename denied');

    apiMock['deleteTripMember'].mockRejectedValueOnce(
      makeHttpError('Cannot delete referenced companion', 409),
    );
    await expect(expenseStore.deleteMember('trip-1', 'm-1')).rejects.toBeInstanceOf(
      HttpErrorResponse,
    );
    expect(expenseStore.error()).toBe('Cannot delete referenced companion');

    apiMock['createTripSettlement'].mockRejectedValueOnce(
      makeHttpError('Settlement amount must exceed zero', 422),
    );
    await expect(
      expenseStore.addSettlement('trip-1', {
        from_member_id: 'm-1',
        to_member_id: 'm-2',
        amount_home: 0,
      }),
    ).rejects.toBeInstanceOf(HttpErrorResponse);
    expect(expenseStore.error()).toBe('Settlement amount must exceed zero');

    // Stale rejections after reset() must not write error state.
    const pendingAddMember = deferred<TripMember>();
    const pendingSettlement = deferred<TripSettlement>();
    apiMock['createTripMember'].mockReturnValueOnce(pendingAddMember.promise);
    apiMock['createTripSettlement'].mockReturnValueOnce(pendingSettlement.promise);

    const pMember = expenseStore.addMember('trip-1', { name: 'Alex' });
    const pSettle = expenseStore.addSettlement('trip-1', {
      from_member_id: 'm-1',
      to_member_id: 'm-2',
      amount_home: 100,
    });
    expenseStore.reset();

    pendingAddMember.reject(makeHttpError('Stale member error', 500));
    pendingSettlement.reject(makeHttpError('Stale settlement error', 500));
    await expect(pMember).rejects.toBeInstanceOf(HttpErrorResponse);
    await expect(pSettle).rejects.toBeInstanceOf(HttpErrorResponse);
    expect(expenseStore.error()).toBeNull();
  });

  it('ExpenseStore discards stale loadExpenses across trip switches and mid-flight reset()', async () => {
    const expenseStore = TestBed.inject(ExpenseStore);

    const pendingTrip1 = deferred<TripExpensesSummary>();
    const pendingTrip2 = deferred<TripExpensesSummary>();
    apiMock['listExpenses']
      .mockReturnValueOnce(pendingTrip1.promise)
      .mockReturnValueOnce(pendingTrip2.promise);

    const pLoad1 = expenseStore.loadExpenses('trip-1');
    const pLoad2 = expenseStore.loadExpenses('trip-2');

    pendingTrip2.resolve(makeExpenseSummary({ trip_id: 'trip-2', total_home_amount: '950.00' }));
    await pLoad2;
    expect(expenseStore.summary()?.trip_id).toBe('trip-2');

    // Resolving older trip-1 load afterwards must not overwrite trip-2 summary.
    pendingTrip1.resolve(makeExpenseSummary({ trip_id: 'trip-1', total_home_amount: '200.00' }));
    await pLoad1;
    expect(expenseStore.summary()?.trip_id).toBe('trip-2');
    expect(expenseStore.summary()?.total_home_amount).toBe('950.00');

    // Mid-flight reset() discards loadExpenses, addExpense, updateExpense, and deleteSettlement commits/rollbacks.
    const pendingLoad = deferred<TripExpensesSummary>();
    const pendingAdd = deferred<ExpenseItem>();
    const pendingUpdate = deferred<ExpenseItem>();
    const pendingDelSettlement = deferred<void>();
    apiMock['listExpenses'].mockReturnValueOnce(pendingLoad.promise);
    apiMock['createExpense'].mockReturnValueOnce(pendingAdd.promise);
    apiMock['updateExpense'].mockReturnValueOnce(pendingUpdate.promise);
    apiMock['deleteTripSettlement'].mockReturnValueOnce(pendingDelSettlement.promise);

    const pLoad = expenseStore.loadExpenses('trip-2');
    const pAdd = expenseStore.addExpense('trip-2', {
      title: 'Stale Coffee',
      category: 'FOOD',
      amount_original: 500,
      currency_original: 'JPY',
      exchange_rate: 0.2,
    });
    const pUpdate = expenseStore.updateExpense('trip-2', 'exp-1', { title: 'Stale Update' });
    const pDelSettle = expenseStore.deleteSettlement('trip-2', 'set-1');

    expenseStore.reset();

    pendingLoad.resolve(makeExpenseSummary({ trip_id: 'trip-2' }));
    pendingAdd.resolve(makeExpenseSummary().items[0]);
    pendingUpdate.resolve(makeExpenseSummary().items[0]);
    pendingDelSettlement.reject(makeHttpError('Stale delete settlement failed', 500));

    await pLoad;
    expect(await pAdd).toBe(false);
    await pUpdate;
    await pDelSettle;
    expect(expenseStore.summary()).toBeNull();
    expect(expenseStore.error()).toBeNull();
  });

  it('TripStore, ItineraryStore, and ExpenseStore distinguish connectivity/gateway SWR fallback from FastAPI application errors and auto-recover (T-30, T-37, T-39)', async () => {
    localStorage.clear();
    const tripStore = TestBed.inject(TripStore);
    const itineraryStore = TestBed.inject(ItineraryStore);
    const expenseStore = TestBed.inject(ExpenseStore);
    const cache = TestBed.inject(OfflineCacheService);
    const connectivity = TestBed.inject(ConnectivityService);
    tripStore.reset();
    itineraryStore.reset();
    expenseStore.reset();
    connectivity.reset();

    const cachedTrips = [makeTripDetail()];
    const cachedDetail = makeTripDetail({ title: 'Cached Seoul' });
    const cachedExpenses = makeExpenseSummary({ trip_id: 'trip-1', total_home_amount: '880.00' });
    cache.set('trips', cachedTrips);
    cache.set('trip.trip-1', cachedDetail);
    cache.set('expenses.trip-1', cachedExpenses);

    // 1. Connectivity / gateway failure (status 0 / gateway 503 without FastAPI X-Request-ID) -> 0ms cache + usingOfflineCache = true + error = null
    const networkDrop = new HttpErrorResponse({
      status: 0,
      statusText: 'Unknown Error',
      url: '/api/v1/trips',
    });
    const gateway503 = new HttpErrorResponse({
      status: 503,
      statusText: 'Service Unavailable',
      url: '/api/v1/trips/trip-1',
      error: 'upstream connect error',
    });

    apiMock['listTrips'].mockRejectedValueOnce(networkDrop);
    apiMock['getTrip'].mockRejectedValueOnce(gateway503);
    apiMock['listExpenses'].mockRejectedValueOnce(networkDrop);

    await Promise.all([
      tripStore.loadTrips(),
      itineraryStore.loadTrip('trip-1'),
      expenseStore.loadExpenses('trip-1'),
    ]);

    expect(tripStore.trips()).toHaveLength(1);
    expect(tripStore.usingOfflineCache()).toBe(true);
    expect(tripStore.error()).toBeNull();

    expect(itineraryStore.trip()?.title).toBe('Cached Seoul');
    expect(itineraryStore.usingOfflineCache()).toBe(true);
    expect(itineraryStore.error()).toBeNull();

    expect(expenseStore.summary()?.total_home_amount).toBe('880.00');
    expect(expenseStore.usingOfflineCache()).toBe(true);
    expect(expenseStore.error()).toBeNull();

    // 2. ConnectivityService recovery reloads all three stores and unlocks usingOfflineCache
    apiMock['listTrips'].mockResolvedValueOnce([makeTripDetail({ title: 'Live Seoul' })]);
    apiMock['getTrip'].mockResolvedValueOnce(makeTripDetail({ title: 'Live Seoul' }));
    apiMock['listExpenses'].mockResolvedValueOnce(
      makeExpenseSummary({ trip_id: 'trip-1', total_home_amount: '1250.00' }),
    );

    await connectivity.retryNow();

    expect(tripStore.usingOfflineCache()).toBe(false);
    expect(tripStore.trips()[0].title).toBe('Live Seoul');
    expect(itineraryStore.usingOfflineCache()).toBe(false);
    expect(itineraryStore.trip()?.title).toBe('Live Seoul');
    expect(expenseStore.usingOfflineCache()).toBe(false);
    expect(expenseStore.summary()?.total_home_amount).toBe('1250.00');

    // 3. FastAPI application error (carrying X-Request-ID + JSON { detail }) must NOT deadlock in usingOfflineCache
    const fastApi503 = new HttpErrorResponse({
      status: 503,
      statusText: 'Service Unavailable',
      url: '/api/v1/trips/trip-1/expenses',
      headers: new HttpHeaders({ 'X-Request-ID': 'req-app-503' }),
      error: { detail: 'Live FX normalization unavailable' },
    });
    apiMock['listTrips'].mockRejectedValueOnce(fastApi503);
    apiMock['getTrip'].mockRejectedValueOnce(fastApi503);
    apiMock['listExpenses'].mockRejectedValueOnce(fastApi503);

    await Promise.all([
      tripStore.loadTrips(),
      itineraryStore.loadTrip('trip-1'),
      expenseStore.loadExpenses('trip-1'),
    ]);

    expect(tripStore.usingOfflineCache()).toBe(false);
    expect(tripStore.error()).toBe('Live FX normalization unavailable');
    expect(itineraryStore.usingOfflineCache()).toBe(false);
    expect(itineraryStore.error()).toBe('Live FX normalization unavailable');
    expect(expenseStore.usingOfflineCache()).toBe(false);
    expect(expenseStore.error()).toBe('Live FX normalization unavailable');
  });
});
