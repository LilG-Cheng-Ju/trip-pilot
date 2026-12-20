import { inject } from '@angular/core';
import { patchState, signalStoreFeature, type, withMethods } from '@ngrx/signals';

import { TripilotApiService } from '../../core/api/tripilot-api.service';
import {
  ChecklistItem,
  CreateChecklistItemPayload,
  UpdateChecklistItemPayload,
} from '../../core/models/tripilot.models';
import { extractApiErrorMessage } from '../../core/utils/http-error.utils';
import { ChecklistBaseFeature } from './checklist-base.feature';
import { beginChecklistMutation, endChecklistMutation } from './checklist.state';

/** Trip checklist item loading, creation, toggling, editing, and deletion methods. */
export function withChecklistItems() {
  return signalStoreFeature(
    type<ChecklistBaseFeature>(),
    withMethods((store, api = inject(TripilotApiService)) => ({
      async loadTripChecklist(tripId: string): Promise<void> {
        const epoch = store._runtime.sessionEpoch;
        const seq = ++store._runtime.loadSeq;
        const switchedTrip = store.tripId() !== tripId;
        if (switchedTrip) {
          store._runtime.toggleSeqById.clear();
          store._runtime.inFlightTogglesById.clear();
        }
        const mutationSeqAtStart = store._runtime.mutationSeq;
        patchState(store, {
          tripId,
          items: switchedTrip ? [] : store.items(),
          loading: true,
          error: null,
        });
        try {
          const summary = await api.getTripChecklist(tripId);
          if (
            epoch !== store._runtime.sessionEpoch ||
            seq !== store._runtime.loadSeq ||
            store.tripId() !== tripId
          ) {
            return;
          }
          if (mutationSeqAtStart !== store._runtime.mutationSeq) {
            patchState(store, { loading: false });
            return;
          }
          patchState(store, { items: summary.items, loading: false });
        } catch (err) {
          if (
            epoch !== store._runtime.sessionEpoch ||
            seq !== store._runtime.loadSeq ||
            store.tripId() !== tripId
          ) {
            return;
          }
          if (mutationSeqAtStart !== store._runtime.mutationSeq) {
            patchState(store, { loading: false });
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
        const { epoch } = beginChecklistMutation(store, store._runtime);
        try {
          const requestPayload: CreateChecklistItemPayload = {
            title: payload.title,
            group: payload.group,
            due_date: payload.due_date ?? null,
            ...(payload.notes !== undefined ? { notes: payload.notes } : {}),
          };
          const created = await api.createChecklistItem(targetTripId, requestPayload);
          if (epoch !== store._runtime.sessionEpoch || store.tripId() !== targetTripId) {
            return null;
          }
          patchState(store, { items: [...store.items(), created] });
          return created;
        } catch (err) {
          if (epoch === store._runtime.sessionEpoch && store.tripId() === targetTripId) {
            patchState(store, {
              error: extractApiErrorMessage(err, 'Failed to add checklist item'),
            });
          }
          return null;
        } finally {
          endChecklistMutation(store, store._runtime, epoch);
        }
      },

      async toggleItem(item: ChecklistItem): Promise<void> {
        const epoch = store._runtime.sessionEpoch;
        const loadSeqAtStart = store._runtime.loadSeq;
        const targetTripId = store.tripId();
        const latest = store.items().find((row) => row.id === item.id) ?? item;
        const originalDone = latest.is_done;
        const nextDone = !originalDone;
        const toggleSeq = (store._runtime.toggleSeqById.get(item.id) ?? 0) + 1;
        store._runtime.toggleSeqById.set(item.id, toggleSeq);
        store._runtime.inFlightTogglesById.set(
          item.id,
          (store._runtime.inFlightTogglesById.get(item.id) ?? 0) + 1,
        );
        store._runtime.mutationSeq += 1;

        patchState(store, {
          items: store
            .items()
            .map((row) => (row.id === item.id ? { ...row, is_done: nextDone } : row)),
          error: null,
        });
        try {
          const updated = await api.updateChecklistItem(item.id, {
            is_done: nextDone,
          });
          if (
            epoch !== store._runtime.sessionEpoch ||
            loadSeqAtStart !== store._runtime.loadSeq ||
            store.tripId() !== targetTripId ||
            store._runtime.toggleSeqById.get(item.id) !== toggleSeq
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
            epoch !== store._runtime.sessionEpoch ||
            loadSeqAtStart !== store._runtime.loadSeq ||
            store.tripId() !== targetTripId ||
            store._runtime.toggleSeqById.get(item.id) !== toggleSeq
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
        } finally {
          if (epoch === store._runtime.sessionEpoch && store.tripId() === targetTripId) {
            const remaining = (store._runtime.inFlightTogglesById.get(item.id) ?? 0) - 1;
            if (remaining > 0) {
              store._runtime.inFlightTogglesById.set(item.id, remaining);
            } else {
              store._runtime.inFlightTogglesById.delete(item.id);
            }
          }
        }
      },

      async updateItem(
        itemId: string,
        payload: UpdateChecklistItemPayload,
      ): Promise<ChecklistItem | null> {
        const targetTripId = store.tripId();
        const loadSeqAtStart = store._runtime.loadSeq;
        if (payload.is_done !== undefined) {
          store._runtime.toggleSeqById.set(
            itemId,
            (store._runtime.toggleSeqById.get(itemId) ?? 0) + 1,
          );
        }
        const toggleSeqAtStart = store._runtime.toggleSeqById.get(itemId) ?? 0;
        const { epoch } = beginChecklistMutation(store, store._runtime);
        try {
          const updated = await api.updateChecklistItem(itemId, payload);
          if (
            epoch !== store._runtime.sessionEpoch ||
            loadSeqAtStart !== store._runtime.loadSeq ||
            store.tripId() !== targetTripId
          ) {
            return null;
          }
          // Preserve live is_done if a concurrent toggleItem started or remained in flight
          // while this title/due_date PATCH was awaiting the server.
          const preserveLiveDone =
            payload.is_done === undefined &&
            ((store._runtime.toggleSeqById.get(itemId) ?? 0) !== toggleSeqAtStart ||
              (store._runtime.inFlightTogglesById.get(itemId) ?? 0) > 0);
          let committed: ChecklistItem = updated;
          patchState(store, {
            items: store.items().map((row) => {
              if (row.id !== updated.id) {
                return row;
              }
              committed = preserveLiveDone ? { ...updated, is_done: row.is_done } : updated;
              return committed;
            }),
          });
          return committed;
        } catch (err) {
          if (
            epoch === store._runtime.sessionEpoch &&
            loadSeqAtStart === store._runtime.loadSeq &&
            store.tripId() === targetTripId
          ) {
            patchState(store, {
              error: extractApiErrorMessage(err, 'Failed to update checklist item'),
            });
          }
          return null;
        } finally {
          endChecklistMutation(store, store._runtime, epoch);
        }
      },

      async deleteItem(itemId: string): Promise<void> {
        const epoch = store._runtime.sessionEpoch;
        const loadSeqAtStart = store._runtime.loadSeq;
        const targetTripId = store.tripId();
        const snapshot = store.items();
        const originalIndex = snapshot.findIndex((row) => row.id === itemId);
        if (originalIndex === -1) {
          return;
        }
        const removed = snapshot[originalIndex];
        const seq = ++store._runtime.mutationSeq;
        patchState(store, {
          items: snapshot.filter((row) => row.id !== itemId),
          error: null,
        });
        try {
          await api.deleteChecklistItem(itemId);
        } catch (err) {
          if (
            epoch !== store._runtime.sessionEpoch ||
            loadSeqAtStart !== store._runtime.loadSeq ||
            seq !== store._runtime.mutationSeq ||
            store.tripId() !== targetTripId
          ) {
            return;
          }
          const current = store.items();
          let restored = current;
          if (!current.some((row) => row.id === removed.id)) {
            const insertAt = Math.min(Math.max(0, originalIndex), current.length);
            restored = [
              ...current.slice(0, insertAt),
              removed,
              ...current.slice(insertAt),
            ];
          }
          patchState(store, {
            items: restored,
            error: extractApiErrorMessage(err, 'Failed to delete checklist item'),
          });
        }
      },
    })),
  );
}
