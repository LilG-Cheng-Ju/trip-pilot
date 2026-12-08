import { ItineraryItem, TripDay } from '../models/tripilot.models';
import {
  extractActiveTripIdFromUrl,
  getDestinationNow,
  isValidIanaTimeZone,
  parseTimeToSeconds,
  resolveInitialDayIndex,
  resolveInitialMobileExpenseTab,
  resolveTodaySlotHighlight,
  resolveTripTimezone,
} from './trip-context.utils';

function makeSlotItem(overrides: Partial<ItineraryItem>): ItineraryItem {
  return {
    id: 'item-1',
    day_option_id: 'opt-1',
    type: 'SPOT',
    sort_order: 0,
    title: 'Sample Spot',
    start_time: null,
    end_time: null,
    timezone: null,
    address: null,
    latitude: null,
    longitude: null,
    google_maps_url: null,
    notes: null,
    details: {},
    choice_group_id: null,
    is_selected: true,
    ...overrides,
  };
}

function makeDay(dayIndex: number, date: string): TripDay {
  return {
    id: `day-${dayIndex}`,
    trip_id: 'trip-1',
    day_index: dayIndex,
    date,
    title: null,
    active_option_id: `opt-${dayIndex}`,
    notes: null,
    options: [],
  };
}

describe('trip-context.utils', () => {
  describe('extractActiveTripIdFromUrl', () => {
    it('returns null for global routes and share links', () => {
      expect(extractActiveTripIdFromUrl('/')).toBeNull();
      expect(extractActiveTripIdFromUrl('/trips')).toBeNull();
      expect(extractActiveTripIdFromUrl('/trips/')).toBeNull();
      expect(extractActiveTripIdFromUrl('/stats')).toBeNull();
      expect(extractActiveTripIdFromUrl('/profile')).toBeNull();
      expect(extractActiveTripIdFromUrl('/s/share-token')).toBeNull();
    });

    it('extracts decoded tripId from itinerary, brief, and expenses routes with query params', () => {
      expect(extractActiveTripIdFromUrl('/trips/trip-42')).toBe('trip-42');
      expect(extractActiveTripIdFromUrl('/trips/trip-42/brief')).toBe('trip-42');
      expect(extractActiveTripIdFromUrl('/trips/trip-42/expenses?itemId=it-1#top')).toBe(
        'trip-42',
      );
      expect(extractActiveTripIdFromUrl('/trips/trip%2099/expenses')).toBe('trip 99');
    });
  });

  describe('resolveInitialDayIndex', () => {
    const days = [
      makeDay(1, '2026-11-25'),
      makeDay(2, '2026-11-26'),
      makeDay(3, '2026-11-27'),
      makeDay(4, '2026-11-28'),
    ];

    it('picks the day matching today when the trip is in progress', () => {
      expect(resolveInitialDayIndex(days, '2026-11-27')).toBe(3);
    });

    it('falls back to the first day before or after the trip or when days are empty', () => {
      expect(resolveInitialDayIndex(days, '2026-11-20')).toBe(1);
      expect(resolveInitialDayIndex(days, '2026-12-05')).toBe(1);
      expect(resolveInitialDayIndex([], '2026-11-27')).toBe(1);
    });
  });

  describe('resolveInitialMobileExpenseTab', () => {
    it('defaults to Quick Add while upcoming or during an active trip', () => {
      expect(
        resolveInitialMobileExpenseTab({
          hasItemFilter: false,
          isOfflineReadOnly: false,
          trip: { status: 'PLANNING', end_date: '2026-12-01' },
          todayIso: '2026-11-27',
        }),
      ).toBe('add');

      expect(
        resolveInitialMobileExpenseTab({
          hasItemFilter: false,
          isOfflineReadOnly: false,
          trip: { status: 'ACTIVE', end_date: '2026-11-27' },
          todayIso: '2026-11-27',
        }),
      ).toBe('add');
    });

    it('defaults to Ledger after the trip ends, when completed/archived, offline, or filtered', () => {
      expect(
        resolveInitialMobileExpenseTab({
          hasItemFilter: false,
          isOfflineReadOnly: false,
          trip: { status: 'COMPLETED', end_date: '2026-12-10' },
          todayIso: '2026-11-27',
        }),
      ).toBe('ledger');

      expect(
        resolveInitialMobileExpenseTab({
          hasItemFilter: false,
          isOfflineReadOnly: false,
          trip: { status: 'ACTIVE', end_date: '2026-11-26' },
          todayIso: '2026-11-27',
        }),
      ).toBe('ledger');

      expect(
        resolveInitialMobileExpenseTab({
          hasItemFilter: true,
          isOfflineReadOnly: false,
          trip: { status: 'ACTIVE', end_date: '2026-12-01' },
          todayIso: '2026-11-27',
        }),
      ).toBe('ledger');

      expect(
        resolveInitialMobileExpenseTab({
          hasItemFilter: false,
          isOfflineReadOnly: true,
          trip: { status: 'PLANNING', end_date: '2026-12-01' },
          todayIso: '2026-11-27',
        }),
      ).toBe('ledger');
    });
  });

  describe('timezone and destination clock helpers', () => {
    it('validates IANA timezones safely', () => {
      expect(isValidIanaTimeZone('Asia/Seoul')).toBe(true);
      expect(isValidIanaTimeZone(' Asia/Tokyo ')).toBe(true);
      expect(isValidIanaTimeZone('Mars/Olympus')).toBe(false);
      expect(isValidIanaTimeZone('')).toBe(false);
      expect(isValidIanaTimeZone(null)).toBe(false);
    });

    it('resolves timezone from trip, then valid item timezone, then single-timezone country, else null', () => {
      expect(
        resolveTripTimezone(
          { timezone: 'Asia/Seoul', country_codes: ['TW'] },
          [{ timezone: 'Asia/Tokyo' }],
        ),
      ).toBe('Asia/Seoul');

      expect(
        resolveTripTimezone(
          { country_codes: ['KR'] },
          [{ timezone: 'Invalid/Zone' }, { timezone: 'Asia/Tokyo' }],
        ),
      ).toBe('Asia/Tokyo');

      expect(resolveTripTimezone({ country_codes: ['KR'] }, [{ timezone: null }])).toBe(
        'Asia/Seoul',
      );
      expect(resolveTripTimezone({ country_codes: ['JP'] })).toBe('Asia/Tokyo');
      expect(resolveTripTimezone({ country_codes: ['US'] })).toBeNull();
    });

    it('computes cross-midnight destination date and seconds for Asia/Seoul vs Asia/Taipei', () => {
      // 2026-12-08 15:15:30 UTC is 23:15:30 in Asia/Taipei (UTC+8) and 00:15:30 on 2026-12-09 in Asia/Seoul (UTC+9).
      const instant = new Date('2026-12-08T15:15:30Z');

      const taipei = getDestinationNow('Asia/Taipei', instant);
      expect(taipei).toEqual({
        isoDate: '2026-12-08',
        secondsOfDay: 23 * 3600 + 15 * 60 + 30,
        timezone: 'Asia/Taipei',
      });

      const seoul = getDestinationNow('Asia/Seoul', instant);
      expect(seoul).toEqual({
        isoDate: '2026-12-09',
        secondsOfDay: 15 * 60 + 30,
        timezone: 'Asia/Seoul',
      });
    });

    it('parses HH:MM and HH:MM:SS strings and rejects malformed values', () => {
      expect(parseTimeToSeconds('09:30')).toBe(9 * 3600 + 30 * 60);
      expect(parseTimeToSeconds('23:59:45')).toBe(23 * 3600 + 59 * 60 + 45);
      expect(parseTimeToSeconds('24:00')).toBe(24 * 3600);
      expect(parseTimeToSeconds('')).toBeNull();
      expect(parseTimeToSeconds('25:10')).toBeNull();
      expect(parseTimeToSeconds('abc')).toBeNull();
    });
  });

  describe('resolveTodaySlotHighlight', () => {
    const slots = [
      {
        key: 'slot-timeless',
        activeItem: makeSlotItem({ id: 'timeless', title: 'Checklist reminder' }),
      },
      {
        key: 'slot-morning',
        activeItem: makeSlotItem({
          id: 'morning',
          title: 'Gyeongbokgung',
          start_time: '09:00',
          end_time: '11:00',
        }),
      },
      {
        key: 'slot-lunch',
        activeItem: makeSlotItem({
          id: 'lunch',
          title: 'Tosokchon',
          start_time: '12:00',
          end_time: null,
        }),
      },
      {
        key: 'slot-night',
        activeItem: makeSlotItem({
          id: 'night',
          title: 'Hotel Check-in',
          start_time: '22:00',
          end_time: '01:00',
        }),
      },
    ];

    it('returns null when the active day is not today', () => {
      expect(
        resolveTodaySlotHighlight('2026-12-07', slots, '2026-12-08', 10 * 3600),
      ).toBeNull();
    });

    it('marks an active start-to-end slot as current', () => {
      expect(
        resolveTodaySlotHighlight('2026-12-08', slots, '2026-12-08', 10 * 3600),
      ).toEqual({
        slotKey: 'slot-morning',
        itemId: 'morning',
        status: 'current',
      });
    });

    it('marks start-only slots as current within 30 minutes after start and skips once elapsed', () => {
      // 11:30 -> upcoming lunch is next.
      expect(
        resolveTodaySlotHighlight('2026-12-08', slots, '2026-12-08', 11 * 3600 + 30 * 60),
      ).toEqual({
        slotKey: 'slot-lunch',
        itemId: 'lunch',
        status: 'next',
      });

      // 12:15 -> within 30 min after start -> current.
      expect(
        resolveTodaySlotHighlight('2026-12-08', slots, '2026-12-08', 12 * 3600 + 15 * 60),
      ).toEqual({
        slotKey: 'slot-lunch',
        itemId: 'lunch',
        status: 'current',
      });

      // 12:30 -> 30-min window ended -> advances to upcoming 22:00 slot.
      expect(
        resolveTodaySlotHighlight('2026-12-08', slots, '2026-12-08', 12 * 3600 + 30 * 60),
      ).toEqual({
        slotKey: 'slot-night',
        itemId: 'night',
        status: 'next',
      });
    });

    it('handles overnight end_time <= start_time as active until end of day', () => {
      expect(
        resolveTodaySlotHighlight('2026-12-08', slots, '2026-12-08', 23 * 3600 + 10 * 60),
      ).toEqual({
        slotKey: 'slot-night',
        itemId: 'night',
        status: 'current',
      });
    });

    it('returns null when all scheduled items have ended or have no times', () => {
      const finishedSlots = [
        {
          key: 'slot-timeless',
          activeItem: makeSlotItem({ id: 'timeless' }),
        },
        {
          key: 'slot-early',
          activeItem: makeSlotItem({ id: 'early', start_time: '08:00', end_time: '09:30' }),
        },
      ];
      expect(
        resolveTodaySlotHighlight('2026-12-08', finishedSlots, '2026-12-08', 15 * 3600),
      ).toBeNull();
    });
  });
});
