import { InjectionToken } from '@angular/core';

import { ItineraryItem, TripDay, TripDetail } from '../models/tripilot.models';
import { formatLocalIsoDate, ItinerarySlot } from './travel-format.utils';

export type MobileExpenseTab = 'add' | 'ledger';
export type TodaySlotStatus = 'current' | 'next';

export interface TodaySlotHighlight {
  readonly slotKey: string;
  readonly itemId: string;
  readonly status: TodaySlotStatus;
}

export interface DestinationNow {
  readonly isoDate: string;
  readonly secondsOfDay: number;
  readonly timezone: string | null;
}

/** Injectable clock function for deterministic testing of time-sensitive itinerary views. */
export const CURRENT_TIME_PROVIDER = new InjectionToken<() => Date>(
  'TRIPILOT_CURRENT_TIME_PROVIDER',
  {
    providedIn: 'root',
    factory: () => () => new Date(),
  },
);

const START_ONLY_CURRENT_WINDOW_SECONDS = 30 * 60;
const SECONDS_PER_DAY = 24 * 60 * 60;
const TIME_RE = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/;

/** Single-timezone country defaults (multi-timezone countries like US/CA/AU/ID/MX/BR omitted). */
const COUNTRY_PRIMARY_TIMEZONES: Readonly<Record<string, string>> = {
  TW: 'Asia/Taipei',
  JP: 'Asia/Tokyo',
  KR: 'Asia/Seoul',
  HK: 'Asia/Hong_Kong',
  MO: 'Asia/Macau',
  CN: 'Asia/Shanghai',
  SG: 'Asia/Singapore',
  TH: 'Asia/Bangkok',
  VN: 'Asia/Ho_Chi_Minh',
  MY: 'Asia/Kuala_Lumpur',
  PH: 'Asia/Manila',
  KH: 'Asia/Phnom_Penh',
  IN: 'Asia/Kolkata',
  CZ: 'Europe/Prague',
  AT: 'Europe/Vienna',
  HU: 'Europe/Budapest',
  DE: 'Europe/Berlin',
  CH: 'Europe/Zurich',
  FR: 'Europe/Paris',
  IT: 'Europe/Rome',
  ES: 'Europe/Madrid',
  PT: 'Europe/Lisbon',
  GB: 'Europe/London',
  IE: 'Europe/Dublin',
  NL: 'Europe/Amsterdam',
  BE: 'Europe/Brussels',
  LU: 'Europe/Luxembourg',
  PL: 'Europe/Warsaw',
  SK: 'Europe/Bratislava',
  SI: 'Europe/Ljubljana',
  HR: 'Europe/Zagreb',
  GR: 'Europe/Athens',
  IS: 'Atlantic/Reykjavik',
  NO: 'Europe/Oslo',
  SE: 'Europe/Stockholm',
  DK: 'Europe/Copenhagen',
  FI: 'Europe/Helsinki',
  TR: 'Europe/Istanbul',
  AE: 'Asia/Dubai',
  EG: 'Africa/Cairo',
  MA: 'Africa/Casablanca',
  ZA: 'Africa/Johannesburg',
  PE: 'America/Lima',
  AR: 'America/Argentina/Buenos_Aires',
  CL: 'America/Santiago',
  NZ: 'Pacific/Auckland',
};

const TRIP_ROUTE_RE = /^\/trips\/([^/]+)(?:\/|$)/;

/** Extract active tripId from workspace URLs (/trips/:tripId/*), or null on global routes. */
export function extractActiveTripIdFromUrl(url: string): string | null {
  const path = (url.split(/[?#]/)[0] ?? '').trim();
  const match = TRIP_ROUTE_RE.exec(path);
  if (!match?.[1]) {
    return null;
  }
  try {
    return decodeURIComponent(match[1]) || null;
  } catch {
    return match[1] || null;
  }
}

/** Pick today's itinerary day when opening an in-progress trip, otherwise default to Day 1. */
export function resolveInitialDayIndex(
  days: readonly TripDay[],
  todayIso: string = formatLocalIsoDate(),
): number {
  if (days.length === 0) {
    return 1;
  }
  const todayDay = days.find((day) => day.date === todayIso);
  return todayDay ? todayDay.day_index : days[0].day_index;
}

/** Choose Quick Add during upcoming/active trips, and Ledger post-trip, offline, or when filtered. */
export function resolveInitialMobileExpenseTab(params: {
  hasItemFilter: boolean;
  isOfflineReadOnly: boolean;
  trip: Pick<TripDetail, 'status' | 'end_date'> | null;
  todayIso?: string;
}): MobileExpenseTab {
  if (params.hasItemFilter || params.isOfflineReadOnly) {
    return 'ledger';
  }
  const trip = params.trip;
  if (!trip) {
    return 'add';
  }
  const today = params.todayIso ?? formatLocalIsoDate();
  if (
    trip.status === 'COMPLETED' ||
    trip.status === 'ARCHIVED' ||
    trip.end_date < today
  ) {
    return 'ledger';
  }
  return 'add';
}

/** Validate whether a string is a recognized IANA time zone identifier. */
export function isValidIanaTimeZone(tz: string | null | undefined): tz is string {
  const trimmed = tz?.trim();
  if (!trimmed) {
    return false;
  }
  try {
    new Intl.DateTimeFormat(undefined, { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

/** Resolve the best IANA timezone from trip settings, day items, or single-timezone countries. */
export function resolveTripTimezone(
  trip?: { timezone?: string | null; country_codes?: readonly string[] } | null,
  items?: readonly Pick<ItineraryItem, 'timezone'>[],
): string | null {
  if (isValidIanaTimeZone(trip?.timezone)) {
    return trip.timezone.trim();
  }
  if (items) {
    for (const item of items) {
      if (isValidIanaTimeZone(item.timezone)) {
        return item.timezone.trim();
      }
    }
  }
  for (const code of trip?.country_codes ?? []) {
    const mapped = COUNTRY_PRIMARY_TIMEZONES[code.trim().toUpperCase()];
    if (mapped) {
      return mapped;
    }
  }
  return null;
}

/** Compute the destination's current ISO date (YYYY-MM-DD) and seconds since midnight. */
export function getDestinationNow(
  timezone?: string | null,
  referenceDate: Date = new Date(),
): DestinationNow {
  const validTz = isValidIanaTimeZone(timezone) ? timezone.trim() : null;
  const formatter = new Intl.DateTimeFormat('en-CA', {
    ...(validTz ? { timeZone: validTz } : {}),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = formatter.formatToParts(referenceDate);
  const byType = new Map(parts.map((part) => [part.type, part.value]));
  const year = byType.get('year') ?? '1970';
  const month = byType.get('month') ?? '01';
  const day = byType.get('day') ?? '01';
  const rawHour = Number(byType.get('hour') ?? '0');
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(byType.get('minute') ?? '0');
  const second = Number(byType.get('second') ?? '0');

  return {
    isoDate: `${year}-${month}-${day}`,
    secondsOfDay: hour * 3600 + minute * 60 + second,
    timezone: validTz,
  };
}

/** Parse HH:MM or HH:MM:SS into seconds since midnight, returning null for invalid strings. */
export function parseTimeToSeconds(time: string | null | undefined): number | null {
  const trimmed = time?.trim();
  if (!trimmed) {
    return null;
  }
  const match = TIME_RE.exec(trimmed);
  if (!match) {
    return null;
  }
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = Number(match[3] ?? '0');
  if (hour === 24 && minute === 0 && second === 0) {
    return SECONDS_PER_DAY;
  }
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59 || second < 0 || second > 59) {
    return null;
  }
  return hour * 3600 + minute * 60 + second;
}

/** Highlight either the active slot ('current') or earliest upcoming slot ('next') on today's page. */
export function resolveTodaySlotHighlight(
  dayDate: string,
  slots: readonly Pick<ItinerarySlot, 'key' | 'activeItem'>[],
  nowLocalDate: string,
  nowSeconds: number,
): TodaySlotHighlight | null {
  if (dayDate !== nowLocalDate || slots.length === 0) {
    return null;
  }

  let nextHighlight: TodaySlotHighlight | null = null;
  let earliestNextStart = Number.POSITIVE_INFINITY;

  for (const slot of slots) {
    const start = parseTimeToSeconds(slot.activeItem.start_time);
    if (start === null) {
      continue;
    }

    const end = parseTimeToSeconds(slot.activeItem.end_time);
    const activeEnd =
      end !== null
        ? end > start
          ? end
          : SECONDS_PER_DAY
        : start + START_ONLY_CURRENT_WINDOW_SECONDS;

    if (start <= nowSeconds && nowSeconds < activeEnd) {
      return {
        slotKey: slot.key,
        itemId: slot.activeItem.id,
        status: 'current',
      };
    }

    if (start > nowSeconds && start < earliestNextStart) {
      earliestNextStart = start;
      nextHighlight = {
        slotKey: slot.key,
        itemId: slot.activeItem.id,
        status: 'next',
      };
    }
  }

  return nextHighlight;
}
