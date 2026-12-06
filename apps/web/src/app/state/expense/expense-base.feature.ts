import { computed } from '@angular/core';
import {
  signalStoreFeature,
  SignalStoreFeatureType,
  withComputed,
  withProps,
  withState,
} from '@ngrx/signals';

import {
  createExpenseRuntime,
  initialExpenseState,
  ItemExpenseSummary,
} from './expense.state';

/** Base state, sequence runtime, and selectors shared across ExpenseStore features. */
export function withExpenseBase() {
  return signalStoreFeature(
    withState(initialExpenseState),
    withProps(() => ({
      _runtime: createExpenseRuntime(),
    })),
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
  );
}

export type ExpenseBaseFeature = SignalStoreFeatureType<typeof withExpenseBase>;
