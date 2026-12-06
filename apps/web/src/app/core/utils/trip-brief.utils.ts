import { MS_PER_DAY } from '../constants/app-limits';
import {
  ItemAttachment,
  ItineraryItem,
  TripDetail,
} from '../models/tripilot.models';
import { extractItemAttachments, getSelectedDayItems } from './travel-format.utils';

export interface StaySpan {
  item: ItineraryItem;
  checkInDate: string;
  checkOutDate: string;
  startDayIndex: number;
  nights: number;
  isHotelChange: boolean;
}

export interface DayTaggedItem {
  dayIndex: number;
  date: string;
  item: ItineraryItem;
}

export interface TripAttachmentEntry {
  attachment: ItemAttachment;
  dayIndex: number;
  itemTitle: string;
}

function diffIsoDays(startIso: string, endIso: string): number {
  const start = Date.parse(`${startIso}T00:00:00Z`);
  const end = Date.parse(`${endIso}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end)) {
    return 1;
  }
  return Math.round((end - start) / MS_PER_DAY);
}

/** Derive check-in to check-out hotel spans across Day 1..N and flag hotel changes. */
export function deriveStaySpans(trip: TripDetail | null): StaySpan[] {
  if (!trip || trip.days.length === 0) {
    return [];
  }
  const sortedDays = [...trip.days].sort((a, b) => a.day_index - b.day_index);
  const spans: StaySpan[] = [];

  for (const day of sortedDays) {
    const stay = getSelectedDayItems(day).find((it) => it.type === 'STAY');
    if (!stay) {
      continue;
    }
    const prev = spans[spans.length - 1];
    // Merge consecutive days with the exact same hotel title into one continuous stay.
    if (prev && prev.item.title.trim().toLowerCase() === stay.title.trim().toLowerCase()) {
      continue;
    }
    if (prev) {
      prev.checkOutDate = day.date;
      prev.nights = Math.max(1, diffIsoDays(prev.checkInDate, day.date));
    }
    spans.push({
      item: stay,
      checkInDate: day.date,
      checkOutDate: trip.end_date,
      startDayIndex: day.day_index,
      nights: Math.max(1, diffIsoDays(day.date, trip.end_date)),
      isHotelChange: spans.length > 0,
    });
  }
  return spans;
}

/** Collect selected itinerary items of a given type ordered by day index. */
export function collectDayTaggedItems(
  trip: TripDetail | null,
  type: 'FLIGHT' | 'RESERVED_TRANSIT',
): DayTaggedItem[] {
  if (!trip) {
    return [];
  }
  const items: DayTaggedItem[] = [];
  const sortedDays = [...trip.days].sort((a, b) => a.day_index - b.day_index);
  for (const day of sortedDays) {
    for (const item of getSelectedDayItems(day)) {
      if (item.type === type) {
        items.push({ dayIndex: day.day_index, date: day.date, item });
      }
    }
  }
  return items;
}

/** Gather all cloud attachments across selected day items in chronological day order. */
export function collectTripAttachments(trip: TripDetail | null): TripAttachmentEntry[] {
  if (!trip) {
    return [];
  }
  const result: TripAttachmentEntry[] = [];
  const sortedDays = [...trip.days].sort((a, b) => a.day_index - b.day_index);
  for (const day of sortedDays) {
    for (const item of getSelectedDayItems(day)) {
      for (const attachment of extractItemAttachments(item.details)) {
        result.push({
          attachment,
          dayIndex: day.day_index,
          itemTitle: item.title,
        });
      }
    }
  }
  return result;
}
