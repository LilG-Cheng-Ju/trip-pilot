import { computed, inject } from '@angular/core';
import {
  patchState,
  signalStore,
  withComputed,
  withMethods,
  withState,
} from '@ngrx/signals';

import { TripilotApiService } from '../core/api/tripilot-api.service';
import { I18nService } from '../core/i18n/i18n.service';
import {
  ChecklistGroup,
  ChecklistItem,
  ChecklistListEntry,
  ChecklistPreset,
  ChecklistSavedList,
  ImportChecklistPayload,
} from '../core/models/tripilot.models';
import {
  classifyDueUrgency,
  sortChecklistItems,
} from '../core/utils/checklist.utils';
import { extractApiErrorMessage } from '../core/utils/http-error.utils';

interface ChecklistState {
  tripId: string | null;
  items: ChecklistItem[];
  presets: ChecklistPreset[];
  savedLists: ChecklistSavedList[];
  libraryLocale: string | null;
  loading: boolean;
  mutating: boolean;
  error: string | null;
}

const initialState: ChecklistState = {
  tripId: null,
  items: [],
  presets: [],
  savedLists: [],
  libraryLocale: null,
  loading: false,
  mutating: false,
  error: null,
};

/** Global SignalStore managing pre-trip checklist items and personal saved lists. */
export const ChecklistStore = signalStore(
  { providedIn: 'root' },
  withState(initialState),
  withComputed((store) => ({
    todoItems: computed(() =>
      sortChecklistItems(store.items().filter((item) => item.group === 'TODO')),
    ),
    packingItems: computed(() =>
      sortChecklistItems(store.items().filter((item) => item.group === 'PACKING')),
    ),
    totalCount: computed(() => store.items().length),
    doneCount: computed(() => store.items().filter((item) => item.is_done).length),
    progressPercent: computed(() => {
      const total = store.items().length;
      if (total === 0) {
        return 0;
      }
      const done = store.items().filter((item) => item.is_done).length;
      return Math.round((done / total) * 100);
    }),
    urgentCount: computed(
      () =>
        store
          .items()
          .filter(
            (item) =>
              !item.is_done &&
              (classifyDueUrgency(item.due_date) === 'overdue' ||
                classifyDueUrgency(item.due_date) === 'soon'),
          ).length,
    ),
  })),
  withMethods(
    (
      store,
      api = inject(TripilotApiService),
      i18n = inject(I18nService),
    ) => {
      let loadSeq = 0;
      const toggleSeqById = new Map<string, number>();

      return {
        clearError(): void {
          patchState(store, { error: null });
        },

        async loadTripChecklist(tripId: string): Promise<void> {
          if (typeof api.getTripChecklist !== 'function') {
            return;
          }
          const seq = ++loadSeq;
          const switchedTrip = store.tripId() !== tripId;
          patchState(store, {
            tripId,
            items: switchedTrip ? [] : store.items(),
            loading: true,
            error: null,
          });
          try {
            const summary = await api.getTripChecklist(tripId);
            if (seq !== loadSeq || store.tripId() !== tripId) {
              return;
            }
            patchState(store, { items: summary.items, loading: false });
          } catch (err) {
            if (seq !== loadSeq || store.tripId() !== tripId) {
              return;
            }
            patchState(store, {
              loading: false,
              error: extractApiErrorMessage(err, 'Failed to load checklist'),
            });
          }
        },

        async createItem(payload: {
          tripId: string;
          title: string;
          group: ChecklistGroup;
          due_date?: string | null;
        }): Promise<void> {
          patchState(store, { mutating: true, error: null });
          try {
            const created = await api.createChecklistItem(payload.tripId, {
              title: payload.title,
              group: payload.group,
              due_date: payload.due_date ?? null,
            });
            patchState(store, { items: [...store.items(), created] });
          } catch (err) {
            patchState(store, {
              error: extractApiErrorMessage(err, 'Failed to add checklist item'),
            });
          } finally {
            patchState(store, { mutating: false });
          }
        },

        async toggleItem(item: ChecklistItem): Promise<void> {
          const originalDone = item.is_done;
          const nextDone = !originalDone;
          const toggleSeq = (toggleSeqById.get(item.id) ?? 0) + 1;
          toggleSeqById.set(item.id, toggleSeq);

          patchState(store, {
            items: store
              .items()
              .map((row) =>
                row.id === item.id ? { ...row, is_done: nextDone } : row,
              ),
            error: null,
          });
          try {
            const updated = await api.updateChecklistItem(item.id, {
              is_done: nextDone,
            });
            if (toggleSeqById.get(item.id) !== toggleSeq) {
              return;
            }
            patchState(store, {
              items: store
                .items()
                .map((row) => (row.id === updated.id ? updated : row)),
            });
          } catch (err) {
            if (toggleSeqById.get(item.id) !== toggleSeq) {
              return;
            }
            // Revert only the target item so concurrent edits on sibling items stay intact.
            patchState(store, {
              items: store
                .items()
                .map((row) =>
                  row.id === item.id ? { ...row, is_done: originalDone } : row,
                ),
              error: extractApiErrorMessage(err, 'Failed to update checklist item'),
            });
          }
        },

        async updateItem(
          itemId: string,
          payload: Partial<{
            title: string;
            group: ChecklistGroup;
            due_date: string | null;
            notes: string | null;
          }>,
        ): Promise<void> {
          patchState(store, { mutating: true, error: null });
          try {
            const updated = await api.updateChecklistItem(itemId, payload);
            patchState(store, {
              items: store
                .items()
                .map((row) => (row.id === updated.id ? updated : row)),
            });
          } catch (err) {
            patchState(store, {
              error: extractApiErrorMessage(err, 'Failed to update checklist item'),
            });
          } finally {
            patchState(store, { mutating: false });
          }
        },

        async deleteItem(itemId: string): Promise<void> {
          const removed = store.items().find((row) => row.id === itemId);
          if (!removed) {
            return;
          }
          patchState(store, {
            items: store.items().filter((row) => row.id !== itemId),
            error: null,
          });
          try {
            await api.deleteChecklistItem(itemId);
          } catch (err) {
            const current = store.items();
            const restored = current.some((row) => row.id === removed.id)
              ? current
              : [...current, removed];
            patchState(store, {
              items: restored,
              error: extractApiErrorMessage(err, 'Failed to delete checklist item'),
            });
          }
        },

        async loadLibrary(force = false): Promise<void> {
          const locale = i18n.locale();
          if (store.libraryLocale() === locale && !force) {
            return;
          }
          if (
            typeof api.listChecklistPresets !== 'function' ||
            typeof api.listSavedChecklistLists !== 'function'
          ) {
            return;
          }
          try {
            const [presets, savedLists] = await Promise.all([
              api.listChecklistPresets(locale),
              api.listSavedChecklistLists(),
            ]);
            patchState(store, { presets, savedLists, libraryLocale: locale });
          } catch (err) {
            patchState(store, {
              error: extractApiErrorMessage(err, 'Failed to load saved lists'),
            });
          }
        },

        async importIntoTrip(
          tripId: string,
          payload: ImportChecklistPayload,
        ): Promise<number> {
          patchState(store, { mutating: true, error: null });
          try {
            const res = await api.importChecklist(tripId, {
              ...payload,
              lang: payload.lang ?? i18n.locale(),
            });
            patchState(store, { items: [...store.items(), ...res.added_items] });
            return res.added_count;
          } catch (err) {
            patchState(store, {
              error: extractApiErrorMessage(err, 'Failed to import checklist'),
            });
            throw err;
          } finally {
            patchState(store, { mutating: false });
          }
        },

        async createSavedList(payload: {
          name: string;
          items: ChecklistListEntry[];
        }): Promise<ChecklistSavedList> {
          patchState(store, { mutating: true, error: null });
          try {
            const created = await api.createSavedChecklistList(payload);
            patchState(store, {
              savedLists: [created, ...store.savedLists()],
            });
            return created;
          } catch (err) {
            patchState(store, {
              error: extractApiErrorMessage(err, 'Failed to save list'),
            });
            throw err;
          } finally {
            patchState(store, { mutating: false });
          }
        },

        async updateSavedList(
          listId: string,
          payload: { name?: string; items?: ChecklistListEntry[] },
        ): Promise<void> {
          patchState(store, { mutating: true, error: null });
          try {
            const updated = await api.updateSavedChecklistList(listId, payload);
            patchState(store, {
              savedLists: store
                .savedLists()
                .map((row) => (row.id === updated.id ? updated : row)),
            });
          } catch (err) {
            patchState(store, {
              error: extractApiErrorMessage(err, 'Failed to update saved list'),
            });
            throw err;
          } finally {
            patchState(store, { mutating: false });
          }
        },

        async deleteSavedList(listId: string): Promise<void> {
          patchState(store, { mutating: true, error: null });
          try {
            await api.deleteSavedChecklistList(listId);
            patchState(store, {
              savedLists: store.savedLists().filter((row) => row.id !== listId),
            });
          } catch (err) {
            patchState(store, {
              error: extractApiErrorMessage(err, 'Failed to delete saved list'),
            });
            throw err;
          } finally {
            patchState(store, { mutating: false });
          }
        },

        reset(): void {
          loadSeq += 1;
          toggleSeqById.clear();
          patchState(store, initialState);
        },
      };
    },
  ),
);
