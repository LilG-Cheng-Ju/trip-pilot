import { inject } from '@angular/core';
import { patchState, signalStoreFeature, type, withMethods } from '@ngrx/signals';

import {
  CreateTripMemberPayload,
  CreateTripSettlementPayload,
  TripilotApiService,
  UpdateTripMemberPayload,
} from '../../core/api/tripilot-api.service';
import { OfflineCacheService } from '../../core/cache/offline-cache.service';
import { TripMember, TripSettlement } from '../../core/models/tripilot.models';
import { NetworkStatusService } from '../../core/network/network-status.service';
import { extractApiErrorMessage } from '../../core/utils/http-error.utils';
import { ExpenseBaseFeature } from './expense-base.feature';
import {
  commitExpenseSummary,
  rebuildExpenseSummary,
  reloadTripExpenses,
} from './expense.state';

/** Companion member and settlement management methods for ExpenseStore. */
export function withExpenseMembers() {
  return signalStoreFeature(
    type<ExpenseBaseFeature>(),
    withMethods(
      (
        store,
        api = inject(TripilotApiService),
        cache = inject(OfflineCacheService),
        network = inject(NetworkStatusService),
      ) => ({
        async addMember(tripId: string, payload: CreateTripMemberPayload): Promise<TripMember> {
          const seq = ++store._runtime.mutationSeq;
          patchState(store, { error: null });
          try {
            const created = await api.createTripMember(tripId, payload);
            if (seq !== store._runtime.mutationSeq) {
              return created;
            }
            const current = store.summary();
            const existingMembers = current?.members ?? [];
            if (current && current.trip_id === tripId && existingMembers.length > 0) {
              const next = rebuildExpenseSummary(current, current.items, [
                ...existingMembers,
                created,
              ]);
              commitExpenseSummary(store, cache, tripId, next);
            } else {
              await reloadTripExpenses(
                store,
                api,
                cache,
                store._runtime,
                tripId,
                network.isOnline(),
              );
            }
            return created;
          } catch (err) {
            if (seq === store._runtime.mutationSeq) {
              patchState(store, {
                error: extractApiErrorMessage(err, 'Failed to add companion'),
              });
            }
            throw err;
          }
        },

        async updateMember(
          tripId: string,
          memberId: string,
          payload: UpdateTripMemberPayload,
        ): Promise<TripMember> {
          const seq = ++store._runtime.mutationSeq;
          patchState(store, { error: null });
          try {
            const updated = await api.updateTripMember(memberId, payload);
            if (seq !== store._runtime.mutationSeq) {
              return updated;
            }
            const current = store.summary();
            if (current && current.trip_id === tripId) {
              const nextMembers = (current.members ?? []).map((m) =>
                m.id === memberId ? updated : m,
              );
              const next = rebuildExpenseSummary(current, current.items, nextMembers);
              commitExpenseSummary(store, cache, tripId, next);
            }
            return updated;
          } catch (err) {
            if (seq === store._runtime.mutationSeq) {
              patchState(store, {
                error: extractApiErrorMessage(err, 'Failed to update companion'),
              });
            }
            throw err;
          }
        },

        async deleteMember(tripId: string, memberId: string): Promise<void> {
          const seq = ++store._runtime.mutationSeq;
          patchState(store, { error: null });
          try {
            await api.deleteTripMember(memberId);
            if (seq !== store._runtime.mutationSeq) {
              return;
            }
            const current = store.summary();
            if (current && current.trip_id === tripId) {
              const nextMembers = (current.members ?? []).filter((m) => m.id !== memberId);
              const next = rebuildExpenseSummary(current, current.items, nextMembers);
              cache.set(`expenses.${tripId}`, next);
              patchState(store, {
                summary: next,
                selectedMemberId:
                  store.selectedMemberId() === memberId ? null : store.selectedMemberId(),
                usingOfflineCache: false,
                error: null,
              });
            }
          } catch (err) {
            if (seq === store._runtime.mutationSeq) {
              patchState(store, {
                error: extractApiErrorMessage(err, 'Failed to delete companion'),
              });
            }
            throw err;
          }
        },

        async addSettlement(
          tripId: string,
          payload: CreateTripSettlementPayload,
        ): Promise<TripSettlement> {
          const seq = ++store._runtime.mutationSeq;
          patchState(store, { error: null });
          try {
            const created = await api.createTripSettlement(tripId, payload);
            if (seq !== store._runtime.mutationSeq) {
              return created;
            }
            const current = store.summary();
            if (current && current.trip_id === tripId) {
              const nextSettlements = [created, ...(current.settlements ?? [])];
              const next = rebuildExpenseSummary(
                current,
                current.items,
                current.members ?? [],
                nextSettlements,
              );
              commitExpenseSummary(store, cache, tripId, next);
            }
            return created;
          } catch (err) {
            if (seq === store._runtime.mutationSeq) {
              patchState(store, {
                error: extractApiErrorMessage(err, 'Failed to record settlement'),
              });
            }
            throw err;
          }
        },

        async deleteSettlement(tripId: string, settlementId: string): Promise<void> {
          const seq = ++store._runtime.mutationSeq;
          const loadSeqAtStart = store._runtime.loadSeq;
          const current = store.summary();
          const previous = current;
          if (current && current.trip_id === tripId) {
            const nextSettlements = (current.settlements ?? []).filter(
              (s) => s.id !== settlementId,
            );
            const optimistic = rebuildExpenseSummary(
              current,
              current.items,
              current.members ?? [],
              nextSettlements,
            );
            patchState(store, { summary: optimistic, error: null });
          }
          try {
            await api.deleteTripSettlement(settlementId);
            if (
              seq !== store._runtime.mutationSeq ||
              loadSeqAtStart !== store._runtime.loadSeq
            ) {
              return;
            }
            const latest = store.summary();
            if (latest && latest.trip_id === tripId) {
              cache.set(`expenses.${tripId}`, latest);
              patchState(store, { usingOfflineCache: false });
            }
          } catch (err) {
            // Skip rollback if a newer mutation or trip reload superseded this delete.
            if (
              seq === store._runtime.mutationSeq &&
              loadSeqAtStart === store._runtime.loadSeq
            ) {
              patchState(store, {
                summary: previous,
                error: extractApiErrorMessage(err, 'Failed to undo settlement'),
              });
            }
          }
        },
      }),
    ),
  );
}
