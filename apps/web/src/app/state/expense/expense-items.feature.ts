import { inject } from '@angular/core';
import { patchState, signalStoreFeature, type, withMethods } from '@ngrx/signals';

import {
  CreateExpensePayload,
  TripilotApiService,
  UpdateExpensePayload,
} from '../../core/api/tripilot-api.service';
import { OfflineCacheService } from '../../core/cache/offline-cache.service';
import { extractApiErrorMessage } from '../../core/utils/http-error.utils';
import { ExpenseBaseFeature } from './expense-base.feature';
import {
  commitExpenseSummary,
  rebuildExpenseSummary,
  reloadTripExpenses,
} from './expense.state';

/** Expense loading and CRUD methods with monotonic sequence guards. */
export function withExpenseItems() {
  return signalStoreFeature(
    type<ExpenseBaseFeature>(),
    withMethods(
      (
        store,
        api = inject(TripilotApiService),
        cache = inject(OfflineCacheService),
      ) => ({
        async loadExpenses(tripId: string): Promise<void> {
          await reloadTripExpenses(store, api, cache, store._runtime, tripId);
        },

        async addExpense(tripId: string, payload: CreateExpensePayload): Promise<boolean> {
          const seq = ++store._runtime.mutationSeq;
          patchState(store, { error: null });
          try {
            const created = await api.createExpense(tripId, payload);
            if (seq !== store._runtime.mutationSeq) {
              return false;
            }
            const current = store.summary();
            if (current && current.trip_id === tripId) {
              const next = rebuildExpenseSummary(current, [created, ...current.items]);
              commitExpenseSummary(store, cache, tripId, next);
            } else {
              await reloadTripExpenses(store, api, cache, store._runtime, tripId);
            }
            return !store.error();
          } catch (err) {
            if (seq === store._runtime.mutationSeq) {
              patchState(store, {
                error: extractApiErrorMessage(err, 'Failed to add expense'),
              });
            }
            return false;
          }
        },

        async updateExpense(
          tripId: string,
          expenseId: string,
          payload: UpdateExpensePayload,
        ): Promise<void> {
          const seq = ++store._runtime.mutationSeq;
          patchState(store, { error: null });
          try {
            const updated = await api.updateExpense(expenseId, payload);
            if (seq !== store._runtime.mutationSeq) {
              return;
            }
            const current = store.summary();
            if (current && current.trip_id === tripId) {
              const nextItems = current.items
                .map((it) => (it.id === expenseId ? updated : it))
                .sort((a, b) => b.paid_at.localeCompare(a.paid_at));
              const next = rebuildExpenseSummary(current, nextItems);
              commitExpenseSummary(store, cache, tripId, next);
            } else {
              await reloadTripExpenses(store, api, cache, store._runtime, tripId);
            }
          } catch (err) {
            if (seq === store._runtime.mutationSeq) {
              patchState(store, {
                error: extractApiErrorMessage(err, 'Failed to update expense'),
              });
            }
            throw err;
          }
        },

        async deleteExpense(tripId: string, expenseId: string): Promise<void> {
          const seq = ++store._runtime.mutationSeq;
          const loadSeqAtStart = store._runtime.loadSeq;
          const current = store.summary();
          const previous = current;
          if (current && current.trip_id === tripId) {
            const optimistic = rebuildExpenseSummary(
              current,
              current.items.filter((it) => it.id !== expenseId),
            );
            patchState(store, { summary: optimistic, error: null });
          }
          try {
            await api.deleteExpense(expenseId);
            if (
              seq !== store._runtime.mutationSeq ||
              loadSeqAtStart !== store._runtime.loadSeq
            ) {
              return;
            }
            const latest = store.summary();
            if (latest && latest.trip_id === tripId) {
              cache.set(`expenses.${tripId}`, latest);
            }
          } catch (err) {
            // Skip rollback if a newer mutation or trip reload superseded this delete.
            if (
              seq === store._runtime.mutationSeq &&
              loadSeqAtStart === store._runtime.loadSeq
            ) {
              patchState(store, {
                summary: previous,
                error: extractApiErrorMessage(err, 'Failed to delete expense'),
              });
            }
          }
        },
      }),
    ),
  );
}
