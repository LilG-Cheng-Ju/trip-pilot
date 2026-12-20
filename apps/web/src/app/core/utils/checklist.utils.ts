import { MS_PER_DAY } from '../constants/app-limits';
import { ChecklistItem, ChecklistListEntry, TripDetail } from '../models/tripilot.models';
import { formatLocalIsoDate, getItemDetailString, getSelectedDayItems } from './travel-format.utils';

export type DueUrgency = 'overdue' | 'today' | 'soon' | 'normal';

export interface TripDeadlineAlert {
  id: string;
  stayTitle: string;
  deadline: string;
  urgency: DueUrgency;
  daysLeft: number | null;
}

function parseStrictIsoUtcMs(iso: string | null | undefined): number | null {
  if (!iso) {
    return null;
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim().slice(0, 10));
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day);
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return ms;
}

/** Return signed integer day difference (`dueDate - todayIso`), or null if unparseable. */
export function diffDaysFromToday(
  dueDateIso: string | null | undefined,
  todayIso: string = formatLocalIsoDate(),
): number | null {
  const dueMs = parseStrictIsoUtcMs(dueDateIso);
  const todayMs = parseStrictIsoUtcMs(todayIso);
  if (dueMs === null || todayMs === null) {
    return null;
  }
  return Math.round((dueMs - todayMs) / MS_PER_DAY);
}

/** Return whether a due urgency tier requires traveler attention (`overdue | today | soon`). */
export function isUrgentDue(urgency: DueUrgency): boolean {
  return urgency === 'overdue' || urgency === 'today' || urgency === 'soon';
}

/** Count urgent (`overdue | today | soon`) STAY free-cancellation deadline alerts. */
export function countUrgentDeadlineAlerts(alerts: readonly TripDeadlineAlert[]): number {
  let count = 0;
  for (const alert of alerts) {
    if (isUrgentDue(alert.urgency)) {
      count += 1;
    }
  }
  return count;
}

/** Classify a due date into urgency tiers for pill highlighting. */
export function classifyDueUrgency(
  dueDateIso: string | null | undefined,
  todayIso: string = formatLocalIsoDate(),
): DueUrgency {
  const days = diffDaysFromToday(dueDateIso, todayIso);
  if (days === null) {
    return 'normal';
  }
  if (days < 0) {
    return 'overdue';
  }
  if (days === 0) {
    return 'today';
  }
  if (days <= 7) {
    return 'soon';
  }
  return 'normal';
}

/** Format an ISO YYYY-MM-DD date concisely as MM/DD, keeping free-text dates intact. */
export function formatDueShort(isoDate: string): string {
  const trimmed = isoDate.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (!match) {
    return trimmed;
  }
  return `${match[2]}/${match[3]}`;
}

function compareLex(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Sort checklist items cleanly:
 * - Unchecked before checked
 * - Dated unchecked items first (earliest deadline first), then undated by sort_order
 */
export function sortChecklistItems(items: readonly ChecklistItem[]): ChecklistItem[] {
  return [...items].sort((a, b) => {
    if (a.is_done !== b.is_done) {
      return a.is_done ? 1 : -1;
    }
    if (!a.is_done) {
      if (a.due_date && b.due_date && a.due_date !== b.due_date) {
        return compareLex(a.due_date, b.due_date);
      }
      if (a.due_date && !b.due_date) {
        return -1;
      }
      if (!a.due_date && b.due_date) {
        return 1;
      }
    }
    if (a.sort_order !== b.sort_order) {
      return a.sort_order - b.sort_order;
    }
    return compareLex(a.created_at, b.created_at);
  });
}

/** Auto-extract unique STAY free_cancellation_deadline items from the trip itinerary. */
export function extractTripDeadlineAlerts(
  trip: TripDetail | null,
  todayIso: string = formatLocalIsoDate(),
): TripDeadlineAlert[] {
  if (!trip) {
    return [];
  }
  const seen = new Set<string>();
  const alerts: TripDeadlineAlert[] = [];
  const sortedDays = [...trip.days].sort((a, b) => a.day_index - b.day_index);

  for (const day of sortedDays) {
    for (const item of getSelectedDayItems(day)) {
      if (item.type !== 'STAY') {
        continue;
      }
      const rawDeadline = getItemDetailString(item.details, 'free_cancellation_deadline');
      const deadline = rawDeadline?.trim();
      if (!deadline) {
        continue;
      }
      const dedupKey = `${item.title.trim().toLowerCase()}|${deadline}`;
      if (seen.has(dedupKey)) {
        continue;
      }
      seen.add(dedupKey);
      const isoMatch = /^(\d{4}-\d{2}-\d{2})/.exec(deadline);
      const isoCandidate = isoMatch ? isoMatch[1] : null;
      alerts.push({
        id: item.id,
        stayTitle: item.title,
        deadline,
        urgency: classifyDueUrgency(isoCandidate, todayIso),
        daysLeft: diffDaysFromToday(isoCandidate, todayIso),
      });
    }
  }
  return alerts;
}

/** Convert a trip's checklist rows into deduplicated reusable saved-list entries. */
export function buildSavedEntriesFromItems(
  items: readonly ChecklistItem[],
): ChecklistListEntry[] {
  const seen = new Set<string>();
  const entries: ChecklistListEntry[] = [];
  for (const item of items) {
    const key = `${item.group}|${item.title.trim().toLowerCase()}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    entries.push({
      title: item.title.trim(),
      group: item.group,
      notes: item.notes,
    });
  }
  return entries;
}
