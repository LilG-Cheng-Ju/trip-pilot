import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { TripilotApiService } from '../core/api/tripilot-api.service';
import { I18nService } from '../core/i18n/i18n.service';
import {
  ChecklistItem,
  ChecklistPreset,
  ChecklistSavedList,
  TripChecklistSummary,
} from '../core/models/tripilot.models';
import { ChecklistStore } from './checklist.store';

function makeChecklistItem(overrides: Partial<ChecklistItem>): ChecklistItem {
  return {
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
    ...overrides,
  };
}

describe('ChecklistStore', () => {
  let apiMock: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(() => {
    localStorage.clear();
    apiMock = {
      getTripChecklist: vi.fn(),
      createChecklistItem: vi.fn(),
      updateChecklistItem: vi.fn(),
      deleteChecklistItem: vi.fn(),
      listChecklistPresets: vi.fn(),
      listSavedChecklistLists: vi.fn(),
      importChecklist: vi.fn(),
      createSavedChecklistList: vi.fn(),
      updateSavedChecklistList: vi.fn(),
      deleteSavedChecklistList: vi.fn(),
    };

    TestBed.configureTestingModule({
      providers: [{ provide: TripilotApiService, useValue: apiMock }],
    });
    TestBed.inject(I18nService).setLocale('en');
    TestBed.inject(ChecklistStore).reset();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('caches loadLibrary per locale, reloads on locale switch or force=true, and drops in-flight loads on reset() (T-22)', async () => {
    const enPresets: ChecklistPreset[] = [
      { id: 'essentials', name: 'Essentials', description: 'Basics', items: [] },
    ];
    const zhPresets: ChecklistPreset[] = [
      { id: 'essentials', name: '必備清單', description: '基本物品', items: [] },
    ];
    const savedLists: ChecklistSavedList[] = [
      {
        id: 'list-1',
        name: 'Camera Kit',
        items: [{ title: 'SD Card', group: 'PACKING' }],
        created_at: '2026-11-01T00:00:00Z',
        updated_at: '2026-11-01T00:00:00Z',
      },
    ];

    apiMock['listChecklistPresets'].mockImplementation(async (lang: string) =>
      lang === 'en' ? enPresets : zhPresets,
    );
    apiMock['listSavedChecklistLists'].mockResolvedValue(savedLists);

    const i18n = TestBed.inject(I18nService);
    const store = TestBed.inject(ChecklistStore);

    await store.loadLibrary();
    expect(apiMock['listChecklistPresets']).toHaveBeenCalledTimes(1);
    expect(apiMock['listChecklistPresets']).toHaveBeenCalledWith('en');
    expect(store.libraryLocale()).toBe('en');
    expect(store.presets()[0].name).toBe('Essentials');

    // Same locale without force skips duplicate fetch.
    await store.loadLibrary();
    expect(apiMock['listChecklistPresets']).toHaveBeenCalledTimes(1);

    // Switching locale triggers a fresh fetch.
    i18n.setLocale('zh-TW');
    await store.loadLibrary();
    expect(apiMock['listChecklistPresets']).toHaveBeenCalledTimes(2);
    expect(apiMock['listChecklistPresets']).toHaveBeenLastCalledWith('zh-TW');
    expect(store.libraryLocale()).toBe('zh-TW');
    expect(store.presets()[0].name).toBe('必備清單');

    // force=true reloads even when locale has not changed.
    await store.loadLibrary(true);
    expect(apiMock['listChecklistPresets']).toHaveBeenCalledTimes(3);

    // reset() clears state and invalidates in-flight trip/library/create calls via sessionEpoch.
    let resolveTrip!: (summary: TripChecklistSummary) => void;
    let resolveCreate!: (item: ChecklistItem) => void;
    apiMock['getTripChecklist'].mockImplementationOnce(
      () => new Promise<TripChecklistSummary>((resolve) => (resolveTrip = resolve)),
    );
    apiMock['createChecklistItem'].mockImplementationOnce(
      () => new Promise<ChecklistItem>((resolve) => (resolveCreate = resolve)),
    );

    const pendingLoad = store.loadTripChecklist('trip-1');
    const pendingCreate = store.createItem({
      tripId: 'trip-1',
      title: 'Stale item',
      group: 'TODO',
    });

    store.reset();
    expect(store.tripId()).toBeNull();
    expect(store.items()).toEqual([]);
    expect(store.presets()).toEqual([]);
    expect(store.savedLists()).toEqual([]);
    expect(store.libraryLocale()).toBeNull();
    expect(store.mutating()).toBe(false);

    resolveTrip({
      trip_id: 'trip-1',
      total_count: 1,
      done_count: 0,
      items: [makeChecklistItem({ id: 'stale-load' })],
    });
    resolveCreate(makeChecklistItem({ id: 'stale-create' }));
    await pendingLoad;
    expect(await pendingCreate).toBeNull();
    expect(store.items()).toEqual([]);
    expect(store.mutating()).toBe(false);
  });

  it('recovers from createItem failure and restores failed deleteItem at its original index unless superseded by a newer item mutation (T-22 / CL-BUG-03 / T-33)', async () => {
    const itemA = makeChecklistItem({ id: 'ck-a', title: 'Item A', sort_order: 0 });
    const itemB = makeChecklistItem({ id: 'ck-b', title: 'Item B', sort_order: 1 });
    const itemC = makeChecklistItem({ id: 'ck-c', title: 'Item C', sort_order: 2 });

    apiMock['getTripChecklist'].mockResolvedValue({
      trip_id: 'trip-1',
      total_count: 3,
      done_count: 0,
      items: [itemA, itemB, itemC],
    });

    const store = TestBed.inject(ChecklistStore);
    await store.loadTripChecklist('trip-1');

    // createItem failure records store.error, keeps existing items, and clears mutating.
    apiMock['createChecklistItem'].mockRejectedValueOnce(new Error('Duplicate item'));
    const failedCreate = await store.createItem({
      tripId: 'trip-1',
      title: 'Item A',
      group: 'TODO',
    });
    expect(failedCreate).toBeNull();
    expect(store.error()).toBe('Duplicate item');
    expect(store.mutating()).toBe(false);
    expect(store.items().map((i) => i.id)).toEqual(['ck-a', 'ck-b', 'ck-c']);

    // Failed deleteItem on middle item restores ck-b at original index 1 (not appended at tail).
    apiMock['deleteChecklistItem'].mockRejectedValueOnce(new Error('Delete failed'));
    await store.deleteItem('ck-b');
    expect(store.error()).toBe('Delete failed');
    expect(store.items().map((i) => i.id)).toEqual(['ck-a', 'ck-b', 'ck-c']);

    // Unrelated saved-list mutation does NOT suppress a failed deleteItem rollback.
    let rejectDeleteWithSavedList!: (err: Error) => void;
    apiMock['deleteChecklistItem'].mockImplementationOnce(
      () => new Promise<void>((_res, rej) => (rejectDeleteWithSavedList = rej)),
    );
    apiMock['createSavedChecklistList'].mockResolvedValueOnce({
      id: 'list-new',
      name: 'Personal',
      items: [{ title: 'Item A', group: 'TODO' }],
      created_at: '2026-11-01T00:00:00Z',
      updated_at: '2026-11-01T00:00:00Z',
    });
    const pendingDelete1 = store.deleteItem('ck-b');
    await store.createSavedList({
      name: 'Personal',
      items: [{ title: 'Item A', group: 'TODO' }],
    });
    rejectDeleteWithSavedList(new Error('Transient failure'));
    await pendingDelete1;
    expect(store.items().map((i) => i.id)).toEqual(['ck-a', 'ck-b', 'ck-c']);

    // Newer item mutation (createItem) DOES supersede stale deleteItem rollback via mutationSeq.
    let rejectSupersededDelete!: (err: Error) => void;
    apiMock['deleteChecklistItem'].mockImplementationOnce(
      () => new Promise<void>((_res, rej) => (rejectSupersededDelete = rej)),
    );
    apiMock['createChecklistItem'].mockResolvedValueOnce(
      makeChecklistItem({ id: 'ck-d', title: 'Item D', sort_order: 3 }),
    );

    const pendingDelete2 = store.deleteItem('ck-b');
    expect(store.items().map((i) => i.id)).toEqual(['ck-a', 'ck-c']);

    await store.createItem({ tripId: 'trip-1', title: 'Item D', group: 'TODO' });
    expect(store.items().map((i) => i.id)).toEqual(['ck-a', 'ck-c', 'ck-d']);

    rejectSupersededDelete(new Error('Late delete failure'));
    await pendingDelete2;
    expect(store.items().map((i) => i.id)).toEqual(['ck-a', 'ck-c', 'ck-d']);
  });

  it('discards stale loadTripChecklist responses when an item mutation advances mutationSeq mid-flight (CL-BUG-03 / T-33)', async () => {
    const initial = makeChecklistItem({ id: 'ck-1', title: 'Visa', is_done: false });
    apiMock['getTripChecklist'].mockResolvedValueOnce({
      trip_id: 'trip-1',
      total_count: 1,
      done_count: 0,
      items: [initial],
    });

    const store = TestBed.inject(ChecklistStore);
    await store.loadTripChecklist('trip-1');

    let resolveReload!: (summary: TripChecklistSummary) => void;
    apiMock['getTripChecklist'].mockImplementationOnce(
      () => new Promise<TripChecklistSummary>((resolve) => (resolveReload = resolve)),
    );
    apiMock['updateChecklistItem'].mockResolvedValueOnce({
      ...initial,
      is_done: true,
      updated_at: '2026-11-01T00:05:00Z',
    });

    const pendingReload = store.loadTripChecklist('trip-1');
    expect(store.loading()).toBe(true);

    // User toggles ck-1 while the same-trip reload is still in flight.
    await store.toggleItem(initial);
    expect(store.items()[0].is_done).toBe(true);

    // Stale reload carrying is_done=false resolves afterwards: must not clobber is_done=true.
    resolveReload({
      trip_id: 'trip-1',
      total_count: 1,
      done_count: 0,
      items: [initial],
    });
    await pendingReload;
    expect(store.loading()).toBe(false);
    expect(store.items()[0].is_done).toBe(true);
  });

  it('preserves concurrent toggleItem is_done when updateItem edits title/due_date in either ordering (CL-BUG-03 / T-33)', async () => {
    const initial = makeChecklistItem({
      id: 'ck-1',
      title: 'Book hotel',
      due_date: null,
      is_done: false,
    });
    apiMock['getTripChecklist'].mockResolvedValueOnce({
      trip_id: 'trip-1',
      total_count: 1,
      done_count: 0,
      items: [initial],
    });

    const store = TestBed.inject(ChecklistStore);
    await store.loadTripChecklist('trip-1');

    // Ordering 1: updateItem starts first, toggleItem runs before updateItem resolves.
    let resolveEdit1!: (item: ChecklistItem) => void;
    let resolveToggle1!: (item: ChecklistItem) => void;
    apiMock['updateChecklistItem']
      .mockImplementationOnce(
        () => new Promise<ChecklistItem>((resolve) => (resolveEdit1 = resolve)),
      )
      .mockImplementationOnce(
        () => new Promise<ChecklistItem>((resolve) => (resolveToggle1 = resolve)),
      );

    const pEdit1 = store.updateItem('ck-1', {
      title: 'Book boutique hotel',
      due_date: '2026-10-20',
    });
    const pToggle1 = store.toggleItem(store.items()[0]);
    expect(store.items()[0].is_done).toBe(true);

    // Server returns stale is_done=false on the title edit response.
    resolveEdit1({
      ...initial,
      title: 'Book boutique hotel',
      due_date: '2026-10-20',
      is_done: false,
      updated_at: '2026-11-01T00:01:00Z',
    });
    const committed1 = await pEdit1;
    expect(committed1?.is_done).toBe(true);
    expect(store.items()[0].title).toBe('Book boutique hotel');
    expect(store.items()[0].is_done).toBe(true);

    resolveToggle1({
      ...initial,
      title: 'Book boutique hotel',
      due_date: '2026-10-20',
      is_done: true,
      updated_at: '2026-11-01T00:02:00Z',
    });
    await pToggle1;
    expect(store.items()[0].is_done).toBe(true);

    // Ordering 2: toggleItem starts first (unchecking true -> false) and stays in flight
    // while updateItem starts and resolves early with stale is_done=true.
    let resolveToggle2!: (item: ChecklistItem) => void;
    apiMock['updateChecklistItem']
      .mockImplementationOnce(
        () => new Promise<ChecklistItem>((resolve) => (resolveToggle2 = resolve)),
      )
      .mockResolvedValueOnce({
        ...store.items()[0],
        title: 'Book ryokan',
        is_done: true,
        updated_at: '2026-11-01T00:03:00Z',
      });

    const pToggle2 = store.toggleItem(store.items()[0]);
    expect(store.items()[0].is_done).toBe(false);

    const committed2 = await store.updateItem('ck-1', {
      title: 'Book ryokan',
      due_date: '2026-10-20',
    });
    expect(committed2?.is_done).toBe(false);
    expect(store.items()[0].title).toBe('Book ryokan');
    expect(store.items()[0].is_done).toBe(false);

    resolveToggle2({
      ...store.items()[0],
      is_done: false,
      updated_at: '2026-11-01T00:04:00Z',
    });
    await pToggle2;
    expect(store.items()[0].title).toBe('Book ryokan');
    expect(store.items()[0].is_done).toBe(false);
  });
});
