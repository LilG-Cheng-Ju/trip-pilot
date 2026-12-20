import { describe, expect, it } from 'vitest';

import { ExpenseItem, TripMember, TripSettlement } from '../../core/models/tripilot.models';
import { formatCurrencyAmount, ZERO_DECIMAL_CURRENCIES } from '../../core/utils/travel-format.utils';
import { ExpenseSplitDraft } from './expense-split-draft';
import {
  computeEqualSplits,
  computeMemberLedgerStats,
  computeMinimumCashFlowTransfers,
  formatSettlementCopyText,
  rebalanceLockedCustomSplits,
} from './expense-split.utils';

const MEMBERS: TripMember[] = [
  {
    id: 'me',
    trip_id: 't1',
    name: '我',
    is_default_self: true,
    avatar_color: '#0d9488',
    sort_order: 0,
    created_at: '2026-10-01T00:00:00Z',
  },
  {
    id: 'alice',
    trip_id: 't1',
    name: '小明',
    is_default_self: false,
    avatar_color: '#2563eb',
    sort_order: 1,
    created_at: '2026-10-01T00:00:00Z',
  },
  {
    id: 'bob',
    trip_id: 't1',
    name: '小華',
    is_default_self: false,
    avatar_color: '#d97706',
    sort_order: 2,
    created_at: '2026-10-01T00:00:00Z',
  },
];

describe('expense-split.utils', () => {
  it('distributes JPY remainders in whole units cleanly', () => {
    const shares = computeEqualSplits(1000, ['me', 'alice', 'bob'], 'JPY');
    expect(shares).toEqual({ me: 334, alice: 333, bob: 333 });
  });

  it('shares canonical ZERO_DECIMAL_CURRENCIES across split math and formatCurrencyAmount for IDR, HUF, CLP, and ISK', () => {
    for (const code of ZERO_DECIMAL_CURRENCIES) {
      const shares = computeEqualSplits(1000, ['me', 'alice', 'bob'], code);
      expect(shares).toEqual({ me: 334, alice: 333, bob: 333 });
      expect(formatCurrencyAmount(shares['me'], code)).toBe('334');
      expect(formatCurrencyAmount(shares['alice'], code)).toBe('333');
    }
    expect(computeEqualSplits(1000.5, ['me', 'alice'], 'IDR')).toEqual({
      me: 500.25,
      alice: 500.25,
    });
  });

  it('resets ExpenseSplitDraft splitType back to PERSONAL alongside payer, selection, and locks', () => {
    const draft = new ExpenseSplitDraft();
    draft.syncMembers(MEMBERS);
    draft.setSplitType('EXACT', 1000, 'TWD', MEMBERS);
    draft.paidByMemberId.set('alice');
    draft.updateExactAmount('me', 400, 1000, 'TWD');
    expect(draft.splitType()).toBe('EXACT');
    expect(draft.lockedMemberIds().has('me')).toBe(true);

    draft.reset(MEMBERS, 0, 'TWD');
    expect(draft.splitType()).toBe('PERSONAL');
    expect(draft.paidByMemberId()).toBe('me');
    expect(draft.selectedMemberIds()).toEqual(['me', 'alice', 'bob']);
    expect(draft.lockedMemberIds().size).toBe(0);
    expect(draft.buildPayload(500, 'TWD', true)).toEqual({
      paid_by_member_id: null,
      split_type: 'PERSONAL',
      splits: [],
    });
  });

  it('distributes USD remainders to 2 decimals cleanly', () => {
    const shares = computeEqualSplits(10, ['me', 'alice', 'bob'], 'USD');
    expect(shares).toEqual({ me: 3.34, alice: 3.33, bob: 3.33 });
  });

  it('locks manually edited participant and auto-balances unlocked participants', () => {
    const res = rebalanceLockedCustomSplits(
      1000,
      ['me', 'alice', 'bob'],
      { me: 500, alice: 250, bob: 250 },
      new Set(['me']),
      'TWD',
    );
    expect(res.remaining).toBe(0);
    expect(res.amounts).toEqual({ me: 500, alice: 250, bob: 250 });

    const updated = rebalanceLockedCustomSplits(
      1000,
      ['me', 'alice', 'bob'],
      { me: 400, alice: 0, bob: 0 },
      new Set(['me']),
      'TWD',
    );
    expect(updated.remaining).toBe(0);
    expect(updated.amounts).toEqual({ me: 400, alice: 300, bob: 300 });
  });

  it('reports remaining or overage accurately when all rows are locked', () => {
    const over = rebalanceLockedCustomSplits(
      1000,
      ['me', 'alice'],
      { me: 700, alice: 500 },
      new Set(['me', 'alice']),
      'TWD',
    );
    expect(over.remaining).toBe(-200);
  });

  it('computes net balances, settlements, and greedy minimum cash flow transfers', () => {
    const expenses: ExpenseItem[] = [
      {
        id: 'e1',
        trip_id: 't1',
        trip_day_id: null,
        itinerary_item_id: null,
        title: 'Dinner',
        category: 'FOOD',
        amount_original: '3000.00',
        currency_original: 'TWD',
        exchange_rate: '1.000000',
        amount_home: '3000.00',
        currency_home: 'TWD',
        paid_at: '2026-10-01T12:00:00Z',
        payment_method: null,
        notes: null,
        paid_by_member_id: 'me',
        split_type: 'EQUAL',
        splits: [
          { id: 's1', member_id: 'me', amount_original: '1000.00', amount_home: '1000.00', is_settled: false },
          { id: 's2', member_id: 'alice', amount_original: '1000.00', amount_home: '1000.00', is_settled: false },
          { id: 's3', member_id: 'bob', amount_original: '1000.00', amount_home: '1000.00', is_settled: false },
        ],
      },
      {
        id: 'e2',
        trip_id: 't1',
        trip_day_id: null,
        itinerary_item_id: null,
        title: 'Taxi',
        category: 'TRANSIT',
        amount_original: '600.00',
        currency_original: 'TWD',
        exchange_rate: '1.000000',
        amount_home: '600.00',
        currency_home: 'TWD',
        paid_at: '2026-10-01T15:00:00Z',
        payment_method: null,
        notes: null,
        paid_by_member_id: 'alice',
        split_type: 'EQUAL',
        splits: [
          { id: 's4', member_id: 'me', amount_original: '300.00', amount_home: '300.00', is_settled: false },
          { id: 's5', member_id: 'alice', amount_original: '300.00', amount_home: '300.00', is_settled: false },
        ],
      },
    ];

    const statsBefore = computeMemberLedgerStats(MEMBERS, expenses, []);
    // Me: paid 3000, fair 1300 -> +1700
    // Alice: paid 600, fair 1300 -> -700
    // Bob: paid 0, fair 1000 -> -1000
    expect(statsBefore.map((s) => s.netBalanceHome)).toEqual([1700, -700, -1000]);

    const transfers = computeMinimumCashFlowTransfers(statsBefore);
    expect(transfers).toEqual([
      { from: MEMBERS[2], to: MEMBERS[0], amountHome: 1000 },
      { from: MEMBERS[1], to: MEMBERS[0], amountHome: 700 },
    ]);

    const settlements: TripSettlement[] = [
      {
        id: 'st1',
        trip_id: 't1',
        from_member_id: 'bob',
        to_member_id: 'me',
        amount_home: '1000.00',
        currency_home: 'TWD',
        settled_at: '2026-10-02T00:00:00Z',
        notes: null,
      },
    ];
    const statsAfter = computeMemberLedgerStats(MEMBERS, expenses, settlements);
    expect(statsAfter.map((s) => s.netBalanceHome)).toEqual([700, -700, 0]);
    expect(computeMinimumCashFlowTransfers(statsAfter)).toEqual([
      { from: MEMBERS[1], to: MEMBERS[0], amountHome: 700 },
    ]);

    const text = formatSettlementCopyText(
      'Tokyo Trip',
      'TWD',
      transfers,
      { heading: 'Settlement Summary', settledAll: 'All settled', arrowText: 'pays' },
      (amt) => amt.toFixed(0),
    );
    expect(text).toContain('小華 pays 我：TWD 1000');
  });
});
