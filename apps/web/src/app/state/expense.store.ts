import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';

import {
  CreateExpensePayload,
  CreateTripMemberPayload,
  CreateTripSettlementPayload,
  TripilotApiService,
  UpdateExpensePayload,
  UpdateTripMemberPayload,
} from '../core/api/tripilot-api.service';
import { OfflineCacheService } from '../core/cache/offline-cache.service';
import {
  ExpenseCategory,
  TripExpensesSummary,
  TripMember,
  TripSettlement,
} from '../core/models/tripilot.models';

export interface ItemExpenseSummary {
  count: number;
  totalHome: number;
  currencyHome: string;
}

interface ExpenseState {
  summary: TripExpensesSummary | null;
  selectedCategory: ExpenseCategory | 'ALL';
  selectedItemId: string | null;
  selectedMemberId: string | null;
  loading: boolean;
  error: string | null;
}

const initialState: ExpenseState = {
  summary: null,
  selectedCategory: 'ALL',
  selectedItemId: null,
  selectedMemberId: null,
  loading: false,
  error: null,
};

/** SignalStore managing low-friction per-trip expense tracking. */
export const ExpenseStore = signalStore(
  { providedIn: 'root' },
  withState(initialState),
  withComputed((store) => ({
    filteredItems: computed(() => {
      const summary = store.summary();
      if (!summary) {
        return [];
      }
      const cat = store.selectedCategory();
      const itemId = store.selectedItemId();
      const memberId = store.selectedMemberId();
      const selfId = summary.members?.find((m) => m.is_default_self)?.id ?? null;
      return summary.items.filter((item) => {
        if (cat !== 'ALL' && item.category !== cat) {
          return false;
        }
        if (itemId && item.itinerary_item_id !== itemId) {
          return false;
        }
        if (memberId) {
          const splits = item.splits ?? [];
          const inSplits = splits.some((s) => s.member_id === memberId);
          const isPayer = item.paid_by_member_id === memberId;
          const isUnattributedSelf =
            memberId === selfId && !item.paid_by_member_id && splits.length === 0;
          if (!inSplits && !isPayer && !isUnattributedSelf) {
            return false;
          }
        }
        return true;
      });
    }),
    expensesByItemId: computed(() => {
      const summary = store.summary();
      const map: Record<string, ItemExpenseSummary> = {};
      if (!summary) {
        return map;
      }
      for (const exp of summary.items) {
        if (!exp.itinerary_item_id) {
          continue;
        }
        const prev = map[exp.itinerary_item_id];
        const amt = Number(exp.amount_home) || 0;
        if (prev) {
          prev.count += 1;
          prev.totalHome += amt;
        } else {
          map[exp.itinerary_item_id] = {
            count: 1,
            totalHome: amt,
            currencyHome: exp.currency_home || summary.home_currency,
          };
        }
      }
      return map;
    }),
  })),
  withMethods(
    (
      store,
      api = inject(TripilotApiService),
      cache = inject(OfflineCacheService),
    ) => {
      let loadExpensesSeq = 0;

      const rebuildSummary = (
        base: TripExpensesSummary,
        items: TripExpensesSummary['items'],
        members: TripMember[] = base.members ?? [],
        settlements: TripSettlement[] = base.settlements ?? [],
      ): TripExpensesSummary => {
        const byCat: Record<string, number> = {};
        const selfId = members.find((m) => m.is_default_self)?.id ?? null;
        let total = 0;
        let myHome = 0;
        for (const item of items) {
          const amt = Number(item.amount_home) || 0;
          total += amt;
          byCat[item.category] = (byCat[item.category] ?? 0) + amt;

          const splits = item.splits ?? [];
          if (splits.length === 0) {
            if (!item.paid_by_member_id || item.paid_by_member_id === selfId) {
              myHome += amt;
            }
          } else if (selfId) {
            const mine = splits.find((s) => s.member_id === selfId);
            if (mine) {
              myHome += Number(mine.amount_home) || 0;
            }
          }
        }
        const byCategoryStr: Record<string, string> = {};
        for (const [k, v] of Object.entries(byCat)) {
          byCategoryStr[k] = v.toFixed(2);
        }
        return {
          ...base,
          total_home_amount: total.toFixed(2),
          my_home_amount: myHome.toFixed(2),
          by_category: byCategoryStr,
          items,
          members,
          settlements,
        };
      };

      return {
        clearError(): void {
          patchState(store, { error: null });
        },

        setCategoryFilter(selectedCategory: ExpenseCategory | 'ALL'): void {
          patchState(store, { selectedCategory });
        },

        setItemFilter(selectedItemId: string | null): void {
          patchState(store, { selectedItemId });
        },

        setMemberFilter(selectedMemberId: string | null): void {
          patchState(store, { selectedMemberId });
        },

        async loadExpenses(tripId: string): Promise<void> {
          const seq = ++loadExpensesSeq;
          const cached = cache.get<TripExpensesSummary>(`expenses.${tripId}`);
          if (cached && store.summary()?.trip_id !== tripId) {
            patchState(store, { summary: cached, loading: false, error: null });
          } else {
            patchState(store, { loading: store.summary()?.trip_id !== tripId, error: null });
          }
          try {
            const summary = await api.listExpenses(tripId);
            if (seq !== loadExpensesSeq) return;
            cache.set(`expenses.${tripId}`, summary);
            patchState(store, { summary, loading: false });
          } catch (err) {
            if (seq !== loadExpensesSeq) return;
            const hasData = store.summary()?.trip_id === tripId;
            patchState(store, {
              loading: false,
              error: hasData
                ? null
                : err instanceof Error
                  ? err.message
                  : 'Failed to load expenses',
            });
          }
        },

        async addExpense(tripId: string, payload: CreateExpensePayload): Promise<void> {
          try {
            const created = await api.createExpense(tripId, payload);
            const current = store.summary();
            if (current && current.trip_id === tripId) {
              const next = rebuildSummary(current, [created, ...current.items]);
              cache.set(`expenses.${tripId}`, next);
              patchState(store, { summary: next, error: null });
            } else {
              await this.loadExpenses(tripId);
            }
          } catch (err) {
            patchState(store, {
              error: err instanceof Error ? err.message : 'Failed to add expense',
            });
          }
        },

        async updateExpense(
          tripId: string,
          expenseId: string,
          payload: UpdateExpensePayload,
        ): Promise<void> {
          patchState(store, { error: null });
          try {
            const updated = await api.updateExpense(expenseId, payload);
            const current = store.summary();
            if (current && current.trip_id === tripId) {
              const nextItems = current.items
                .map((it) => (it.id === expenseId ? updated : it))
                .sort((a, b) => b.paid_at.localeCompare(a.paid_at));
              const next = rebuildSummary(current, nextItems);
              cache.set(`expenses.${tripId}`, next);
              patchState(store, { summary: next, error: null });
            } else {
              await this.loadExpenses(tripId);
            }
          } catch (err) {
            patchState(store, {
              error: err instanceof Error ? err.message : 'Failed to update expense',
            });
            throw err;
          }
        },

        async deleteExpense(tripId: string, expenseId: string): Promise<void> {
          const current = store.summary();
          const previous = current;
          if (current && current.trip_id === tripId) {
            const optimistic = rebuildSummary(
              current,
              current.items.filter((it) => it.id !== expenseId),
            );
            patchState(store, { summary: optimistic, error: null });
          }
          try {
            await api.deleteExpense(expenseId);
            const latest = store.summary();
            if (latest && latest.trip_id === tripId) {
              cache.set(`expenses.${tripId}`, latest);
            }
          } catch (err) {
            patchState(store, {
              summary: previous,
              error: err instanceof Error ? err.message : 'Failed to delete expense',
            });
          }
        },

        async addMember(tripId: string, payload: CreateTripMemberPayload): Promise<TripMember> {
          const created = await api.createTripMember(tripId, payload);
          const current = store.summary();
          const existingMembers = current?.members ?? [];
          if (current && current.trip_id === tripId && existingMembers.length > 0) {
            const next = rebuildSummary(current, current.items, [...existingMembers, created]);
            cache.set(`expenses.${tripId}`, next);
            patchState(store, { summary: next, error: null });
          } else {
            await this.loadExpenses(tripId);
          }
          return created;
        },

        async updateMember(
          tripId: string,
          memberId: string,
          payload: UpdateTripMemberPayload,
        ): Promise<TripMember> {
          const updated = await api.updateTripMember(memberId, payload);
          const current = store.summary();
          if (current && current.trip_id === tripId) {
            const nextMembers = (current.members ?? []).map((m) =>
              m.id === memberId ? updated : m,
            );
            const next = rebuildSummary(current, current.items, nextMembers);
            cache.set(`expenses.${tripId}`, next);
            patchState(store, { summary: next, error: null });
          }
          return updated;
        },

        async deleteMember(tripId: string, memberId: string): Promise<void> {
          await api.deleteTripMember(memberId);
          const current = store.summary();
          if (current && current.trip_id === tripId) {
            const nextMembers = (current.members ?? []).filter((m) => m.id !== memberId);
            const next = rebuildSummary(current, current.items, nextMembers);
            cache.set(`expenses.${tripId}`, next);
            patchState(store, {
              summary: next,
              selectedMemberId:
                store.selectedMemberId() === memberId ? null : store.selectedMemberId(),
              error: null,
            });
          }
        },

        async addSettlement(
          tripId: string,
          payload: CreateTripSettlementPayload,
        ): Promise<TripSettlement> {
          const created = await api.createTripSettlement(tripId, payload);
          const current = store.summary();
          if (current && current.trip_id === tripId) {
            const nextSettlements = [created, ...(current.settlements ?? [])];
            const next = rebuildSummary(
              current,
              current.items,
              current.members ?? [],
              nextSettlements,
            );
            cache.set(`expenses.${tripId}`, next);
            patchState(store, { summary: next, error: null });
          }
          return created;
        },

        async deleteSettlement(tripId: string, settlementId: string): Promise<void> {
          const current = store.summary();
          const previous = current;
          if (current && current.trip_id === tripId) {
            const nextSettlements = (current.settlements ?? []).filter(
              (s) => s.id !== settlementId,
            );
            const optimistic = rebuildSummary(
              current,
              current.items,
              current.members ?? [],
              nextSettlements,
            );
            patchState(store, { summary: optimistic, error: null });
          }
          try {
            await api.deleteTripSettlement(settlementId);
            const latest = store.summary();
            if (latest && latest.trip_id === tripId) {
              cache.set(`expenses.${tripId}`, latest);
            }
          } catch (err) {
            patchState(store, {
              summary: previous,
              error: err instanceof Error ? err.message : 'Failed to undo settlement',
            });
          }
        },

        reset(): void {
          loadExpensesSeq += 1;
          patchState(store, initialState);
        },
      };
    },
  ),
);
