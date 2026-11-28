import {
  ExpenseItem,
  TripMember,
  TripSettlement,
} from '../../core/models/tripilot.models';

const ZERO_DECIMAL_CURRENCIES = new Set(['JPY', 'KRW', 'TWD', 'VND', 'HUF', 'CLP', 'ISK']);

export interface RebalanceResult {
  amounts: Record<string, number>;
  remaining: number;
}

export interface MemberLedgerStat {
  member: TripMember;
  paidHome: number;
  fairShareHome: number;
  settledSentHome: number;
  settledReceivedHome: number;
  netBalanceHome: number;
}

export interface SettlementTransfer {
  from: TripMember;
  to: TripMember;
  amountHome: number;
}

/** Round to 2 decimal places without binary float tail noise. */
export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Choose whole integer units for zero-decimal currencies unless decimals exist. */
export function splitStep(currency: string, totalAmount?: number): number {
  const upper = currency.trim().toUpperCase();
  if (ZERO_DECIMAL_CURRENCIES.has(upper)) {
    if (totalAmount === undefined || Math.abs(totalAmount - Math.round(totalAmount)) < 0.005) {
      return 1;
    }
  }
  return 0.01;
}

/** Divide totalOriginal equally across memberIds with deterministic remainder distribution. */
export function computeEqualSplits(
  totalOriginal: number,
  memberIds: readonly string[],
  currency: string,
): Record<string, number> {
  if (memberIds.length === 0) {
    return {};
  }
  const safeTotal = Math.max(0, roundMoney(totalOriginal));
  const step = splitStep(currency, safeTotal);
  const totalUnits = Math.round(safeTotal / step);
  const baseUnits = Math.floor(totalUnits / memberIds.length);
  const remainder = totalUnits % memberIds.length;

  const result: Record<string, number> = {};
  memberIds.forEach((id, idx) => {
    const units = baseUnits + (idx < remainder ? 1 : 0);
    result[id] = roundMoney(units * step);
  });
  return result;
}

/** Keep manually locked amounts fixed and auto-distribute the remaining balance to unlocked rows. */
export function rebalanceLockedCustomSplits(
  totalOriginal: number,
  participantIds: readonly string[],
  currentAmounts: Readonly<Record<string, number>>,
  lockedIds: ReadonlySet<string>,
  currency: string,
): RebalanceResult {
  const safeTotal = Math.max(0, roundMoney(totalOriginal));
  let lockedSum = 0;
  const unlockedIds: string[] = [];
  const nextAmounts: Record<string, number> = {};

  for (const id of participantIds) {
    if (lockedIds.has(id)) {
      const val = Math.max(0, roundMoney(currentAmounts[id] ?? 0));
      nextAmounts[id] = val;
      lockedSum = roundMoney(lockedSum + val);
    } else {
      unlockedIds.push(id);
    }
  }

  const remainingBeforeAuto = roundMoney(safeTotal - lockedSum);
  if (unlockedIds.length === 0) {
    return { amounts: nextAmounts, remaining: remainingBeforeAuto };
  }

  if (remainingBeforeAuto <= 0) {
    for (const id of unlockedIds) {
      nextAmounts[id] = 0;
    }
    return { amounts: nextAmounts, remaining: remainingBeforeAuto };
  }

  const distributed = computeEqualSplits(remainingBeforeAuto, unlockedIds, currency);
  let distributedSum = 0;
  for (const id of unlockedIds) {
    const share = distributed[id] ?? 0;
    nextAmounts[id] = share;
    distributedSum = roundMoney(distributedSum + share);
  }
  return {
    amounts: nextAmounts,
    remaining: roundMoney(safeTotal - lockedSum - distributedSum),
  };
}

/** Aggregate per-member paid, fair share, settled transfers, and net balance in home currency cents. */
export function computeMemberLedgerStats(
  members: readonly TripMember[],
  expenses: readonly ExpenseItem[],
  settlements: readonly TripSettlement[],
): MemberLedgerStat[] {
  if (members.length === 0) {
    return [];
  }
  const selfMember = members.find((m) => m.is_default_self) ?? members[0];
  const memberIds = new Set(members.map((m) => m.id));
  const paidCents = new Map<string, number>();
  const shareCents = new Map<string, number>();
  const sentCents = new Map<string, number>();
  const receivedCents = new Map<string, number>();

  for (const m of members) {
    paidCents.set(m.id, 0);
    shareCents.set(m.id, 0);
    sentCents.set(m.id, 0);
    receivedCents.set(m.id, 0);
  }

  for (const exp of expenses) {
    const expHomeCents = Math.round((Number(exp.amount_home) || 0) * 100);
    const payerId =
      exp.paid_by_member_id && memberIds.has(exp.paid_by_member_id)
        ? exp.paid_by_member_id
        : selfMember.id;
    paidCents.set(payerId, (paidCents.get(payerId) ?? 0) + expHomeCents);

    const splits = exp.splits ?? [];
    if (splits.length > 0) {
      for (const s of splits) {
        if (!memberIds.has(s.member_id)) {
          continue;
        }
        const splitCents = Math.round((Number(s.amount_home) || 0) * 100);
        shareCents.set(s.member_id, (shareCents.get(s.member_id) ?? 0) + splitCents);
      }
    } else {
      shareCents.set(payerId, (shareCents.get(payerId) ?? 0) + expHomeCents);
    }
  }

  for (const settlement of settlements) {
    const cents = Math.round((Number(settlement.amount_home) || 0) * 100);
    if (memberIds.has(settlement.from_member_id)) {
      sentCents.set(
        settlement.from_member_id,
        (sentCents.get(settlement.from_member_id) ?? 0) + cents,
      );
    }
    if (memberIds.has(settlement.to_member_id)) {
      receivedCents.set(
        settlement.to_member_id,
        (receivedCents.get(settlement.to_member_id) ?? 0) + cents,
      );
    }
  }

  return members.map((member) => {
    const paid = paidCents.get(member.id) ?? 0;
    const share = shareCents.get(member.id) ?? 0;
    const sent = sentCents.get(member.id) ?? 0;
    const received = receivedCents.get(member.id) ?? 0;
    const net = paid - share + sent - received;
    return {
      member,
      paidHome: paid / 100,
      fairShareHome: share / 100,
      settledSentHome: sent / 100,
      settledReceivedHome: received / 100,
      netBalanceHome: net / 100,
    };
  });
}

/** Match net debtors and creditors greedily into minimum settlement transfers. */
export function computeMinimumCashFlowTransfers(
  stats: readonly MemberLedgerStat[],
): SettlementTransfer[] {
  const debtors: Array<{ member: TripMember; cents: number }> = [];
  const creditors: Array<{ member: TripMember; cents: number }> = [];

  for (const row of stats) {
    const netCents = Math.round(row.netBalanceHome * 100);
    if (netCents < -1) {
      debtors.push({ member: row.member, cents: -netCents });
    } else if (netCents > 1) {
      creditors.push({ member: row.member, cents: netCents });
    }
  }

  debtors.sort((a, b) => b.cents - a.cents);
  creditors.sort((a, b) => b.cents - a.cents);

  const transfers: SettlementTransfer[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];
    const amountCents = Math.min(debtor.cents, creditor.cents);
    if (amountCents > 0) {
      transfers.push({
        from: debtor.member,
        to: creditor.member,
        amountHome: amountCents / 100,
      });
    }
    debtor.cents -= amountCents;
    creditor.cents -= amountCents;
    if (debtor.cents <= 1) {
      i += 1;
    }
    if (creditor.cents <= 1) {
      j += 1;
    }
  }
  return transfers;
}

/** Build a compact plaintext summary suitable for copying to chat apps. */
export function formatSettlementCopyText(
  tripTitle: string,
  homeCurrency: string,
  transfers: readonly SettlementTransfer[],
  labels: { heading: string; settledAll: string; arrowText: string },
  formatAmount: (amount: number, currency: string) => string,
): string {
  const titleLine = `${tripTitle ? `${tripTitle} · ` : ''}${labels.heading}`;
  if (transfers.length === 0) {
    return `${titleLine}\n${labels.settledAll}`;
  }
  const lines = transfers.map(
    (t) =>
      `• ${t.from.name} ${labels.arrowText} ${t.to.name}：${homeCurrency} ${formatAmount(t.amountHome, homeCurrency)}`,
  );
  return `${titleLine}\n${lines.join('\n')}`;
}
