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
  ChecklistItem,
  ChecklistPreset,
  ChecklistSavedList,
  CreateChecklistItemPayload,
  CreateSavedChecklistPayload,
  ImportChecklistPayload,
  ImportChecklistResponse,
  UpdateChecklistItemPayload,
  UpdateSavedChecklistPayload,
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
  libraryLoading: boolean;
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
  libraryLoading: false,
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
    urgentCount: computed(() => {
      let count = 0;
      for (const item of store.items()) {
        if (item.is_done) {
          continue;
        }
        const urgency = classifyDueUrgency(item.due_date);
        if (urgency === 'overdue' || urgency === 'today' || urgency === 'soon') {
          count += 1;
        }
      }
      return count;
    }),
  })),
  withMethods(
    (
      store,
      api = inject(TripilotApiService),
      i18n = inject(I18nService),
    ) => {
      let sessionEpoch = 0;
      let loadSeq = 0;
      let librarySeq = 0;
      let pendingMutations = 0;
      const toggleSeqById = new Map<string, number>();

      const beginMutation = (): number => {
        const epoch = sessionEpoch;
        pendingMutations += 1;
        patchState(store, { mutating: true, error: null });
        return epoch;
      };

      const endMutation = (epoch: number): void => {
        if (epoch !== sessionEpoch) {
          return;
        }
        pendingMutations = Math.max(0, pendingMutations - 1);
        if (pendingMutations === 0) {
          patchState(store, { mutating: false });
        }
      };

      return {
        clearError(): void {
          patchState(store, { error: null });
        },

        async loadTripChecklist(tripId: string): Promise<void> {
          const epoch = sessionEpoch;
          const seq = ++loadSeq;
          const switchedTrip = store.tripId() !== tripId;
          if (switchedTrip) {
            toggleSeqById.clear();
          }
          patchState(store, {
            tripId,
            items: switchedTrip ? [] : store.items(),
            loading: true,
            error: null,
          });
          try {
            const summary = await api.getTripChecklist(tripId);
            if (epoch !== sessionEpoch || seq !== loadSeq || store.tripId() !== tripId) {
              return;
            }
            patchState(store, { items: summary.items, loading: false });
          } catch (err) {
            if (epoch !== sessionEpoch || seq !== loadSeq || store.tripId() !== tripId) {
              return;
            }
            patchState(store, {
              loading: false,
              error: extractApiErrorMessage(err, 'Failed to load checklist'),
            });
          }
        },

        async createItem(
          payload: CreateChecklistItemPayload & { tripId: string },
        ): Promise<ChecklistItem | null> {
          const targetTripId = payload.tripId;
          const epoch = beginMutation();
          try {
            const requestPayload: CreateChecklistItemPayload = {
              title: payload.title,
              group: payload.group,
              due_date: payload.due_date ?? null,
              ...(payload.notes !== undefined ? { notes: payload.notes } : {}),
            };
            const created = await api.createChecklistItem(targetTripId, requestPayload);
            if (epoch !== sessionEpoch || store.tripId() !== targetTripId) {
              return null;
            }
            patchState(store, { items: [...store.items(), created] });
            return created;
          } catch (err) {
            if (epoch === sessionEpoch && store.tripId() === targetTripId) {
              patchState(store, {
                error: extractApiErrorMessage(err, 'Failed to add checklist item'),
              });
            }
            return null;
          } finally {
            endMutation(epoch);
          }
        },

        async toggleItem(item: ChecklistItem): Promise<void> {
          const epoch = sessionEpoch;
          const targetTripId = store.tripId();
          const latest = store.items().find((row) => row.id === item.id) ?? item;
          const originalDone = latest.is_done;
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
            if (
              epoch !== sessionEpoch ||
              store.tripId() !== targetTripId ||
              toggleSeqById.get(item.id) !== toggleSeq
            ) {
              return;
            }
            // Patch only toggle-owned fields so concurrent title/due_date edits stay intact.
            patchState(store, {
              items: store
                .items()
                .map((row) =>
                  row.id === updated.id
                    ? { ...row, is_done: updated.is_done, updated_at: updated.updated_at }
                    : row,
                ),
            });
          } catch (err) {
            if (
              epoch !== sessionEpoch ||
              store.tripId() !== targetTripId ||
              toggleSeqById.get(item.id) !== toggleSeq
            ) {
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
          payload: UpdateChecklistItemPayload,
        ): Promise<ChecklistItem | null> {
          const targetTripId = store.tripId();
          const epoch = beginMutation();
          try {
            const updated = await api.updateChecklistItem(itemId, payload);
            if (epoch !== sessionEpoch || store.tripId() !== targetTripId) {
              return null;
            }
            patchState(store, {
              items: store
                .items()
                .map((row) => (row.id === updated.id ? updated : row)),
            });
            return updated;
          } catch (err) {
            if (epoch === sessionEpoch && store.tripId() === targetTripId) {
              patchState(store, {
                error: extractApiErrorMessage(err, 'Failed to update checklist item'),
              });
            }
            return null;
          } finally {
            endMutation(epoch);
          }
        },

        async deleteItem(itemId: string): Promise<void> {
          const epoch = sessionEpoch;
          const targetTripId = store.tripId();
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
            if (epoch !== sessionEpoch || store.tripId() !== targetTripId) {
              return;
            }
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
          const epoch = sessionEpoch;
          const seq = ++librarySeq;
          patchState(store, { libraryLoading: true, error: null });
          try {
            const [presets, savedLists] = await Promise.all([
              api.listChecklistPresets(locale),
              api.listSavedChecklistLists(),
            ]);
            if (epoch !== sessionEpoch || seq !== librarySeq) {
              return;
            }
            patchState(store, {
              presets,
              savedLists,
              libraryLocale: locale,
              libraryLoading: false,
            });
          } catch (err) {
            if (epoch !== sessionEpoch || seq !== librarySeq) {
              return;
            }
            patchState(store, {
              libraryLoading: false,
              error: extractApiErrorMessage(err, 'Failed to load saved lists'),
            });
          }
        },

        async importIntoTrip(
          tripId: string,
          payload: ImportChecklistPayload,
        ): Promise<ImportChecklistResponse | null> {
          const targetTripId = tripId;
          const epoch = beginMutation();
          try {
            const res = await api.importChecklist(targetTripId, {
              ...payload,
              lang: payload.lang ?? i18n.locale(),
            });
            if (epoch !== sessionEpoch || store.tripId() !== targetTripId) {
              return null;
            }
            patchState(store, { items: [...store.items(), ...res.added_items] });
            return res;
          } catch (err) {
            if (epoch === sessionEpoch && store.tripId() === targetTripId) {
              patchState(store, {
                error: extractApiErrorMessage(err, 'Failed to import checklist'),
              });
            }
            return null;
          } finally {
            endMutation(epoch);
          }
        },

        async createSavedList(
          payload: CreateSavedChecklistPayload,
        ): Promise<ChecklistSavedList | null> {
          const epoch = beginMutation();
          try {
            const created = await api.createSavedChecklistList(payload);
            if (epoch !== sessionEpoch) {
              return null;
            }
            patchState(store, {
              savedLists: [created, ...store.savedLists()],
            });
            return created;
          } catch (err) {
            if (epoch === sessionEpoch) {
              patchState(store, {
                error: extractApiErrorMessage(err, 'Failed to save list'),
              });
            }
            return null;
          } finally {
            endMutation(epoch);
          }
        },

        async updateSavedList(
          listId: string,
          payload: UpdateSavedChecklistPayload,
        ): Promise<ChecklistSavedList | null> {
          const epoch = beginMutation();
          try {
            const updated = await api.updateSavedChecklistList(listId, payload);
            if (epoch !== sessionEpoch) {
              return null;
            }
            patchState(store, {
              savedLists: store
                .savedLists()
                .map((row) => (row.id === updated.id ? updated : row)),
            });
            return updated;
          } catch (err) {
            if (epoch === sessionEpoch) {
              patchState(store, {
                error: extractApiErrorMessage(err, 'Failed to update saved list'),
              });
            }
            return null;
          } finally {
            endMutation(epoch);
          }
        },

        async deleteSavedList(listId: string): Promise<boolean> {
          const epoch = beginMutation();
          try {
            await api.deleteSavedChecklistList(listId);
            if (epoch !== sessionEpoch) {
              return false;
            }
            patchState(store, {
              savedLists: store.savedLists().filter((row) => row.id !== listId),
            });
            return true;
          } catch (err) {
            if (epoch === sessionEpoch) {
              patchState(store, {
                error: extractApiErrorMessage(err, 'Failed to delete saved list'),
              });
            }
            return false;
          } finally {
            endMutation(epoch);
          }
        },

        reset(): void {
          sessionEpoch += 1;
          loadSeq += 1;
          librarySeq += 1;
          pendingMutations = 0;
          toggleSeqById.clear();
          patchState(store, initialState);
        },
      };
    },
  ),
);
