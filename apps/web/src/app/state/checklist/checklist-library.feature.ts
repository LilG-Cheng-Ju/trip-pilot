import { inject } from '@angular/core';
import { patchState, signalStoreFeature, type, withMethods } from '@ngrx/signals';

import { TripilotApiService } from '../../core/api/tripilot-api.service';
import { I18nService } from '../../core/i18n/i18n.service';
import {
  ChecklistSavedList,
  CreateSavedChecklistPayload,
  ImportChecklistPayload,
  ImportChecklistResponse,
  UpdateSavedChecklistPayload,
} from '../../core/models/tripilot.models';
import { extractApiErrorMessage } from '../../core/utils/http-error.utils';
import { ChecklistBaseFeature } from './checklist-base.feature';
import { beginChecklistMutation, endChecklistMutation } from './checklist.state';

/** Personal saved checklist library and preset import methods for ChecklistStore. */
export function withChecklistLibrary() {
  return signalStoreFeature(
    type<ChecklistBaseFeature>(),
    withMethods(
      (
        store,
        api = inject(TripilotApiService),
        i18n = inject(I18nService),
      ) => ({
        async loadLibrary(force = false): Promise<void> {
          const locale = i18n.locale();
          if (store.libraryLocale() === locale && !force) {
            return;
          }
          const epoch = store._runtime.sessionEpoch;
          const seq = ++store._runtime.librarySeq;
          patchState(store, { libraryLoading: true, error: null });
          try {
            const [presets, savedLists] = await Promise.all([
              api.listChecklistPresets(locale),
              api.listSavedChecklistLists(),
            ]);
            if (
              epoch !== store._runtime.sessionEpoch ||
              seq !== store._runtime.librarySeq
            ) {
              return;
            }
            patchState(store, {
              presets,
              savedLists,
              libraryLocale: locale,
              libraryLoading: false,
            });
          } catch (err) {
            if (
              epoch !== store._runtime.sessionEpoch ||
              seq !== store._runtime.librarySeq
            ) {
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
          const { epoch } = beginChecklistMutation(store, store._runtime);
          try {
            const res = await api.importChecklist(targetTripId, {
              ...payload,
              lang: payload.lang ?? i18n.locale(),
            });
            if (
              epoch !== store._runtime.sessionEpoch ||
              store.tripId() !== targetTripId
            ) {
              return null;
            }
            patchState(store, { items: [...store.items(), ...res.added_items] });
            return res;
          } catch (err) {
            if (
              epoch === store._runtime.sessionEpoch &&
              store.tripId() === targetTripId
            ) {
              patchState(store, {
                error: extractApiErrorMessage(err, 'Failed to import checklist'),
              });
            }
            return null;
          } finally {
            endChecklistMutation(store, store._runtime, epoch);
          }
        },

        async createSavedList(
          payload: CreateSavedChecklistPayload,
        ): Promise<ChecklistSavedList | null> {
          const { epoch } = beginChecklistMutation(store, store._runtime, {
            itemMutation: false,
          });
          try {
            const created = await api.createSavedChecklistList(payload);
            if (epoch !== store._runtime.sessionEpoch) {
              return null;
            }
            patchState(store, {
              savedLists: [created, ...store.savedLists()],
            });
            return created;
          } catch (err) {
            if (epoch === store._runtime.sessionEpoch) {
              patchState(store, {
                error: extractApiErrorMessage(err, 'Failed to save list'),
              });
            }
            return null;
          } finally {
            endChecklistMutation(store, store._runtime, epoch);
          }
        },

        async updateSavedList(
          listId: string,
          payload: UpdateSavedChecklistPayload,
        ): Promise<ChecklistSavedList | null> {
          const { epoch } = beginChecklistMutation(store, store._runtime, {
            itemMutation: false,
          });
          try {
            const updated = await api.updateSavedChecklistList(listId, payload);
            if (epoch !== store._runtime.sessionEpoch) {
              return null;
            }
            patchState(store, {
              savedLists: store
                .savedLists()
                .map((row) => (row.id === updated.id ? updated : row)),
            });
            return updated;
          } catch (err) {
            if (epoch === store._runtime.sessionEpoch) {
              patchState(store, {
                error: extractApiErrorMessage(err, 'Failed to update saved list'),
              });
            }
            return null;
          } finally {
            endChecklistMutation(store, store._runtime, epoch);
          }
        },

        async deleteSavedList(listId: string): Promise<boolean> {
          const { epoch } = beginChecklistMutation(store, store._runtime, {
            itemMutation: false,
          });
          try {
            await api.deleteSavedChecklistList(listId);
            if (epoch !== store._runtime.sessionEpoch) {
              return false;
            }
            patchState(store, {
              savedLists: store.savedLists().filter((row) => row.id !== listId),
            });
            return true;
          } catch (err) {
            if (epoch === store._runtime.sessionEpoch) {
              patchState(store, {
                error: extractApiErrorMessage(err, 'Failed to delete saved list'),
              });
            }
            return false;
          } finally {
            endChecklistMutation(store, store._runtime, epoch);
          }
        },
      }),
    ),
  );
}
