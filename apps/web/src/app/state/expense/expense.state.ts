import { Signal } from '@angular/core';
import { patchState, WritableStateSource } from '@ngrx/signals';

import { TripilotApiService } from '../../core/api/tripilot-api.service';
import { OfflineCacheService } from '../../core/cache/offline-cache.service';
import {
  ExpenseCategory,
  TripExpensesSummary,
  TripMember,
  TripSettlement,
} from '../../core/models/tripilot.models';
import {
  extractApiErrorMessage,
  isConnectivityOrGatewayFailure,
} from '../../core/utils/http-error.utils';

export interface ItemExpenseSummary {
  count: number;
  totalHome: number;
  currencyHome: string;
}

export interface ExpenseState {
  summary: TripExpensesSummary | null;
  selectedCategory: ExpenseCategory | 'ALL';
  selectedItemId: string | null;
  selectedMemberId: string | null;
  loading: boolean;
  usingOfflineCache: boolean;
  error: string | null;
}

export const initialExpenseState: ExpenseState = {
  summary: null,
  selectedCategory: 'ALL',
  selectedItemId: null,
  selectedMemberId: null,
  loading: false,
  usingOfflineCache: false,
  error: null,
};

export interface ExpenseRuntime {
  loadSeq: number;
  mutationSeq: number;
}

export function createExpenseRuntime(): ExpenseRuntime {
  return {
    loadSeq: 0,
    mutationSeq: 0,
  };
}

export function rebuildExpenseSummary(
  base: TripExpensesSummary,
  items: TripExpensesSummary['items'],
  members: TripMember[] = base.members ?? [],
  settlements: TripSettlement[] = base.settlements ?? [],
): TripExpensesSummary {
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
}

export function commitExpenseSummary(
  store: WritableStateSource<ExpenseState>,
  cache: OfflineCacheService,
  tripId: string,
  next: TripExpensesSummary,
): void {
  cache.set(`expenses.${tripId}`, next);
  patchState(store, { summary: next, usingOfflineCache: false, error: null });
}

export async function reloadTripExpenses(
  store: WritableStateSource<ExpenseState> & { summary: Signal<TripExpensesSummary | null> },
  api: TripilotApiService,
  cache: OfflineCacheService,
  runtime: ExpenseRuntime,
  tripId: string,
  isOnline = true,
): Promise<void> {
  const seq = ++runtime.loadSeq;
  const cached = cache.get<TripExpensesSummary>(`expenses.${tripId}`);
  if (cached && store.summary()?.trip_id !== tripId) {
    patchState(store, {
      summary: cached,
      loading: false,
      usingOfflineCache: false,
      error: null,
    });
  } else {
    patchState(store, {
      loading: store.summary()?.trip_id !== tripId,
      usingOfflineCache: false,
      error: null,
    });
  }
  try {
    const summary = await api.listExpenses(tripId);
    if (seq !== runtime.loadSeq) {
      return;
    }
    cache.set(`expenses.${tripId}`, summary);
    patchState(store, { summary, loading: false, usingOfflineCache: false });
  } catch (err) {
    if (seq !== runtime.loadSeq) {
      return;
    }
    const hasData = store.summary()?.trip_id === tripId;
    const useOfflineFallback = hasData && isConnectivityOrGatewayFailure(err, isOnline);
    patchState(store, {
      loading: false,
      usingOfflineCache: useOfflineFallback,
      error: useOfflineFallback
        ? null
        : extractApiErrorMessage(err, 'Failed to load expenses'),
    });
  }
}
