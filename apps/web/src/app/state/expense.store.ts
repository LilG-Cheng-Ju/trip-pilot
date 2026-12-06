import { patchState, signalStore, withMethods } from '@ngrx/signals';

import { ExpenseCategory } from '../core/models/tripilot.models';
import { withExpenseBase } from './expense/expense-base.feature';
import { withExpenseItems } from './expense/expense-items.feature';
import { withExpenseMembers } from './expense/expense-members.feature';
import { initialExpenseState, ItemExpenseSummary } from './expense/expense.state';

export type { ItemExpenseSummary };

/** SignalStore managing low-friction per-trip expense tracking, splits, and settlements. */
export const ExpenseStore = signalStore(
  { providedIn: 'root' },
  withExpenseBase(),
  withMethods((store) => ({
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

    reset(): void {
      store._runtime.loadSeq += 1;
      store._runtime.mutationSeq += 1;
      patchState(store, initialExpenseState);
    },
  })),
  withExpenseItems(),
  withExpenseMembers(),
);
