import { computed, signal } from '@angular/core';

import {
  ExpenseItem,
  ExpenseSplitInput,
  ExpenseSplitType,
  TripMember,
} from '../../core/models/tripilot.models';
import {
  computeEqualSplits,
  rebalanceLockedCustomSplits,
  roundMoney,
} from './expense-split.utils';

export interface SplitSubmissionPayload {
  paid_by_member_id: string | null;
  split_type: ExpenseSplitType;
  splits: ExpenseSplitInput[];
}

/** Reactive draft state for an expense's payer, split mode, and participant allocations. */
export class ExpenseSplitDraft {
  readonly splitType = signal<ExpenseSplitType>('PERSONAL');
  readonly paidByMemberId = signal<string | null>(null);
  readonly selectedMemberIds = signal<string[]>([]);
  readonly exactAmounts = signal<Record<string, number>>({});
  readonly lockedMemberIds = signal<Set<string>>(new Set());
  private knownMemberIds = new Set<string>();

  readonly exactSum = computed(() => {
    const selected = this.selectedMemberIds();
    const amounts = this.exactAmounts();
    let total = 0;
    for (const id of selected) {
      total = roundMoney(total + Math.max(0, roundMoney(amounts[id] ?? 0)));
    }
    return total;
  });

  /** Initialize defaults whenever trip members load or change. */
  syncMembers(members: readonly TripMember[]): void {
    const validIds = new Set(members.map((m) => m.id));
    const newlyAddedIds = members
      .filter((m) => !this.knownMemberIds.has(m.id))
      .map((m) => m.id);
    this.knownMemberIds = new Set(validIds);

    const selfId =
      members.find((m) => m.is_default_self)?.id ?? members[0]?.id ?? null;

    if (!this.paidByMemberId() || !validIds.has(this.paidByMemberId()!)) {
      this.paidByMemberId.set(selfId);
    }
    const currentSelected = this.selectedMemberIds().filter((id) => validIds.has(id));
    if (currentSelected.length === 0 && members.length > 0) {
      this.selectedMemberIds.set(members.map((m) => m.id));
    } else if (newlyAddedIds.length > 0 && this.splitType() !== 'EXACT') {
      const merged = new Set([...currentSelected, ...newlyAddedIds]);
      this.selectedMemberIds.set(members.filter((m) => merged.has(m.id)).map((m) => m.id));
    } else {
      this.selectedMemberIds.set(currentSelected);
    }
  }

  /** Populate draft state from an existing expense when opening edit mode. */
  loadFromExpense(expense: ExpenseItem, members: readonly TripMember[]): void {
    this.knownMemberIds = new Set(members.map((m) => m.id));
    const selfId =
      members.find((m) => m.is_default_self)?.id ?? members[0]?.id ?? null;
    this.paidByMemberId.set(expense.paid_by_member_id ?? selfId);

    const type: ExpenseSplitType = expense.split_type ?? 'PERSONAL';
    this.splitType.set(type);
    const totalOrig = Number(expense.amount_original) || 0;
    const splits = expense.splits ?? [];

    if (splits.length > 0 && type !== 'PERSONAL') {
      const ids = splits.map((s) => s.member_id);
      const amounts: Record<string, number> = {};
      for (const s of splits) {
        amounts[s.member_id] = roundMoney(Number(s.amount_original) || 0);
      }
      this.selectedMemberIds.set(ids);
      this.exactAmounts.set(amounts);
      this.lockedMemberIds.set(type === 'EXACT' ? new Set(ids) : new Set());
      return;
    }

    const allIds = members.map((m) => m.id);
    this.selectedMemberIds.set(allIds);
    this.exactAmounts.set(
      computeEqualSplits(totalOrig, allIds, expense.currency_original),
    );
    this.lockedMemberIds.set(new Set());
  }

  /** Reset split mode back to personal defaults after quick-add submission. */
  reset(members: readonly TripMember[], totalOriginal = 0, currency = 'TWD'): void {
    this.splitType.set('PERSONAL');
    this.knownMemberIds = new Set(members.map((m) => m.id));
    const selfId =
      members.find((m) => m.is_default_self)?.id ?? members[0]?.id ?? null;
    this.paidByMemberId.set(selfId);
    const allIds = members.map((m) => m.id);
    this.selectedMemberIds.set(allIds);
    this.lockedMemberIds.set(new Set());
    this.exactAmounts.set(computeEqualSplits(totalOriginal, allIds, currency));
  }

  setSplitType(
    nextType: ExpenseSplitType,
    totalOriginal: number,
    currency: string,
    members: readonly TripMember[],
  ): void {
    const prevType = this.splitType();
    this.splitType.set(nextType);
    if (nextType === 'PERSONAL') {
      const selfId =
        members.find((m) => m.is_default_self)?.id ?? members[0]?.id ?? null;
      this.paidByMemberId.set(selfId);
      return;
    }
    const allIds = members.map((m) => m.id);
    const selected = this.selectedMemberIds();
    const participants =
      prevType === 'PERSONAL' || selected.length === 0 ? allIds : selected;
    this.selectedMemberIds.set(participants);
    this.lockedMemberIds.set(new Set());
    this.exactAmounts.set(computeEqualSplits(totalOriginal, participants, currency));
  }

  toggleParticipant(
    memberId: string,
    totalOriginal: number,
    currency: string,
  ): void {
    const current = this.selectedMemberIds();
    const exists = current.includes(memberId);
    if (exists && current.length <= 1) {
      return;
    }
    const nextIds = exists
      ? current.filter((id) => id !== memberId)
      : [...current, memberId];
    this.selectedMemberIds.set(nextIds);

    const nextLocked = new Set(this.lockedMemberIds());
    if (exists) {
      nextLocked.delete(memberId);
    }
    this.lockedMemberIds.set(nextLocked);

    if (this.splitType() === 'EXACT') {
      const rebalanced = rebalanceLockedCustomSplits(
        totalOriginal,
        nextIds,
        this.exactAmounts(),
        nextLocked,
        currency,
      );
      this.exactAmounts.set(rebalanced.amounts);
    } else if (this.splitType() === 'EQUAL') {
      this.exactAmounts.set(computeEqualSplits(totalOriginal, nextIds, currency));
    }
  }

  updateExactAmount(
    memberId: string,
    rawAmount: number,
    totalOriginal: number,
    currency: string,
  ): void {
    const sanitized = Math.max(0, roundMoney(rawAmount));
    const current = { ...this.exactAmounts(), [memberId]: sanitized };
    const nextLocked = new Set(this.lockedMemberIds());
    nextLocked.add(memberId);
    this.lockedMemberIds.set(nextLocked);

    const rebalanced = rebalanceLockedCustomSplits(
      totalOriginal,
      this.selectedMemberIds(),
      current,
      nextLocked,
      currency,
    );
    this.exactAmounts.set(rebalanced.amounts);
  }

  toggleLock(
    memberId: string,
    totalOriginal: number,
    currency: string,
  ): void {
    const nextLocked = new Set(this.lockedMemberIds());
    if (nextLocked.has(memberId)) {
      nextLocked.delete(memberId);
    } else {
      nextLocked.add(memberId);
    }
    this.lockedMemberIds.set(nextLocked);
    if (this.splitType() === 'EXACT') {
      const rebalanced = rebalanceLockedCustomSplits(
        totalOriginal,
        this.selectedMemberIds(),
        this.exactAmounts(),
        nextLocked,
        currency,
      );
      this.exactAmounts.set(rebalanced.amounts);
    }
  }

  assignRemainingToMember(memberId: string, totalOriginal: number): void {
    const diff = this.remaining(totalOriginal);
    if (diff <= 0) {
      return;
    }
    const next = {
      ...this.exactAmounts(),
      [memberId]: roundMoney((this.exactAmounts()[memberId] ?? 0) + diff),
    };
    const nextLocked = new Set(this.lockedMemberIds());
    nextLocked.add(memberId);
    this.lockedMemberIds.set(nextLocked);
    this.exactAmounts.set(next);
  }

  onTotalOrCurrencyChange(totalOriginal: number, currency: string): void {
    const type = this.splitType();
    const participants = this.selectedMemberIds();
    if (type === 'EQUAL') {
      this.exactAmounts.set(computeEqualSplits(totalOriginal, participants, currency));
    } else if (type === 'EXACT') {
      const rebalanced = rebalanceLockedCustomSplits(
        totalOriginal,
        participants,
        this.exactAmounts(),
        this.lockedMemberIds(),
        currency,
      );
      this.exactAmounts.set(rebalanced.amounts);
    }
  }

  remaining(totalOriginal: number): number {
    return roundMoney(Math.max(0, roundMoney(totalOriginal)) - this.exactSum());
  }

  isBalanced(totalOriginal: number): boolean {
    if (this.splitType() !== 'EXACT') {
      return true;
    }
    return Math.abs(this.remaining(totalOriginal)) <= 0.005;
  }

  buildPayload(
    totalOriginal: number,
    currency: string,
    hasCompanions: boolean,
  ): SplitSubmissionPayload {
    const type = this.splitType();
    if (!hasCompanions || type === 'PERSONAL') {
      return {
        paid_by_member_id: null,
        split_type: 'PERSONAL',
        splits: [],
      };
    }
    const participants = this.selectedMemberIds();
    if (type === 'EQUAL') {
      const equalMap = computeEqualSplits(totalOriginal, participants, currency);
      return {
        paid_by_member_id: this.paidByMemberId(),
        split_type: 'EQUAL',
        splits: participants.map((memberId) => ({
          member_id: memberId,
          amount_original: equalMap[memberId] ?? 0,
        })),
      };
    }
    const amounts = this.exactAmounts();
    return {
      paid_by_member_id: this.paidByMemberId(),
      split_type: 'EXACT',
      splits: participants.map((memberId) => ({
        member_id: memberId,
        amount_original: roundMoney(amounts[memberId] ?? 0),
      })),
    };
  }
}
