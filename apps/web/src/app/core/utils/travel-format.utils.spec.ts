import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { OfflineCacheService } from '../cache/offline-cache.service';
import { ItineraryItem } from '../models/tripilot.models';
import {
  addDaysToIsoDate,
  appendCreatedItem,
  buildDayMapPins,
  buildDayMapRoutes,
  buildGoogleMapsUrl,
  buildLocalNameCardData,
  buildMapRoutePath,
  buildNaverMapNavigation,
  buildPinOrderMap,
  decodePolyline,
  extractItemAttachments,
  formatCurrencyAmount,
  formatDateWithWeekday,
  formatDayNumber,
  formatMoney,
  groupItemsIntoSlots,
  isKoreaNavigationTarget,
  isMobileNavigationContext,
  openNaverMapNavigation,
  OpenNaverMapOptions,
  removeItemWithChoicePromotion,
  roundFxRate,
  ZERO_DECIMAL_CURRENCIES,
} from './travel-format.utils';

function makeItem(overrides: Partial<ItineraryItem>): ItineraryItem {
  return {
    id: 'item-1',
    day_option_id: 'opt-1',
    type: 'SPOT',
    sort_order: 0,
    title: 'Test Spot',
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

describe('travel-format.utils', () => {
  it('computes calendar end dates in local time without UTC drift', () => {
    expect(addDaysToIsoDate('2026-12-05', 3)).toBe('2026-12-08');
    expect(addDaysToIsoDate('2026-12-30', 2)).toBe('2027-01-01');
  });

  it('filters out non-HTTP(S) URLs from attachments and maps links', () => {
    const attachments = extractItemAttachments({
      attachments: [
        { name: 'Valid', url: 'https://drive.google.com/file/d/123/view' },
        { name: 'XSS', url: 'javascript:alert(1)' },
        { name: 'Data', url: 'data:text/html,<script>' },
      ],
    });
    expect(attachments).toEqual([
      { name: 'Valid', url: 'https://drive.google.com/file/d/123/view' },
    ]);

    const fallbackUrl = buildGoogleMapsUrl(
      makeItem({
        google_maps_url: 'javascript:alert(1)',
        latitude: 35.6812,
        longitude: 139.7671,
      }),
    );
    expect(fallbackUrl).toBe('https://www.google.com/maps/search/?api=1&query=35.6812,139.7671');
  });

  it('groups choice-group items in a single pass while preserving order', () => {
    const items: ItineraryItem[] = [
      makeItem({ id: 'a1', title: 'Morning Shrine', sort_order: 0 }),
      makeItem({
        id: 'l1',
        title: 'Lunch A',
        sort_order: 1,
        choice_group_id: 'g-lunch',
        is_selected: false,
      }),
      makeItem({
        id: 'l2',
        title: 'Lunch B',
        sort_order: 1,
        choice_group_id: 'g-lunch',
        is_selected: true,
      }),
      makeItem({ id: 'd1', title: 'Dinner', sort_order: 2 }),
    ];

    const slots = groupItemsIntoSlots(items);
    expect(slots).toHaveLength(3);
    expect(slots[1].key).toBe('g-lunch');
    expect(slots[1].activeItem.id).toBe('l2');
    expect(slots[1].choices.map((c) => c.id)).toEqual(['l1', 'l2']);
  });

  it('propagates choice_group_id onto the anchor item when adding a slot alternative', () => {
    const anchor = makeItem({ id: 'anchor-1', title: 'Ramen A', choice_group_id: null });
    const alt = makeItem({
      id: 'alt-1',
      title: 'Ramen B',
      choice_group_id: 'group-ramen',
      is_selected: false,
    });

    const patched = appendCreatedItem([anchor], alt, 'anchor-1');
    const slots = groupItemsIntoSlots(patched);

    expect(slots).toHaveLength(1);
    expect(slots[0].key).toBe('group-ramen');
    expect(slots[0].activeItem.id).toBe('anchor-1');
    expect(slots[0].choices.map((c) => c.id)).toEqual(['anchor-1', 'alt-1']);
  });

  it('inserts server-placed primary items at sort_order and shifts subsequent items without mutation', () => {
    const morning = makeItem({ id: 'm', title: 'Shrine', start_time: '09:00', sort_order: 0 });
    const dinner = makeItem({ id: 'd', title: 'Dinner', start_time: '18:00', sort_order: 1 });
    const lunch = makeItem({ id: 'l', title: 'Lunch', start_time: '12:00', sort_order: 1 });

    const result = appendCreatedItem([morning, dinner], lunch);
    expect(result.map((it) => ({ id: it.id, sort_order: it.sort_order }))).toEqual([
      { id: 'm', sort_order: 0 },
      { id: 'l', sort_order: 1 },
      { id: 'd', sort_order: 2 },
    ]);
    // Input items must remain unmutated.
    expect(dinner.sort_order).toBe(1);
  });

  it('computes chronological slots (first_later, last_timed + 1, append) when optimistic/unsorted', () => {
    const morning = makeItem({ id: 'm', start_time: '09:00', sort_order: 0 });
    const afternoon = makeItem({ id: 'a', start_time: '15:00', sort_order: 1 });
    const untimed = makeItem({ id: 'u', start_time: null, sort_order: 2 });

    // Before first_later_idx (15:00 > 12:00)
    const noon = makeItem({ id: 'noon', start_time: '12:00', sort_order: -1 });
    const withNoon = appendCreatedItem([morning, afternoon, untimed], noon);
    expect(withNoon.map((it) => ({ id: it.id, sort_order: it.sort_order }))).toEqual([
      { id: 'm', sort_order: 0 },
      { id: 'noon', sort_order: 1 },
      { id: 'a', sort_order: 2 },
      { id: 'u', sort_order: 3 },
    ]);

    // Tie preserves existing order and inserts before later timed item (15:00)
    const sameMorning = makeItem({ id: 'm2', start_time: '09:00', sort_order: 99 });
    const withTie = appendCreatedItem([morning, afternoon, untimed], sameMorning);
    expect(withTie.map((it) => it.id)).toEqual(['m', 'm2', 'a', 'u']);

    // After last_timed_idx + 1 (before trailing untimed items)
    const evening = makeItem({ id: 'e', start_time: '19:30', sort_order: -1 });
    const withEvening = appendCreatedItem([morning, afternoon, untimed], evening);
    expect(withEvening.map((it) => ({ id: it.id, sort_order: it.sort_order }))).toEqual([
      { id: 'm', sort_order: 0 },
      { id: 'a', sort_order: 1 },
      { id: 'e', sort_order: 2 },
      { id: 'u', sort_order: 3 },
    ]);

    // Appends at primaryCount when item is untimed or no timed items exist
    const untimedNew = makeItem({ id: 'u2', start_time: null, sort_order: -1 });
    const withUntimed = appendCreatedItem([morning, afternoon, untimed], untimedNew);
    expect(withUntimed.map((it) => ({ id: it.id, sort_order: it.sort_order }))).toEqual([
      { id: 'm', sort_order: 0 },
      { id: 'a', sort_order: 1 },
      { id: 'u', sort_order: 2 },
      { id: 'u2', sort_order: 3 },
    ]);

    const singleUntimed = makeItem({ id: 'u', start_time: null, sort_order: 0 });
    const timedOnUntimedDay = makeItem({ id: 't1', start_time: '10:00', sort_order: -1 });
    const withOnlyUntimed = appendCreatedItem([singleUntimed], timedOnUntimedDay);
    expect(withOnlyUntimed.map((it) => ({ id: it.id, sort_order: it.sort_order }))).toEqual([
      { id: 'u', sort_order: 0 },
      { id: 't1', sort_order: 1 },
    ]);
  });

  it('keeps slot alternatives attached safely without shifting primary order', () => {
    const morning = makeItem({ id: 'm', start_time: '09:00', sort_order: 0 });
    const lunchA = makeItem({
      id: 'l1',
      start_time: '12:00',
      sort_order: 1,
      choice_group_id: 'g-lunch',
      is_selected: true,
    });
    const lunchB = makeItem({
      id: 'l2',
      start_time: '12:30',
      sort_order: 1,
      choice_group_id: 'g-lunch',
      is_selected: false,
    });
    const dinner = makeItem({ id: 'd', start_time: '19:00', sort_order: 2 });

    // Adding a third alternative to g-lunch keeps primary order [0, 1, 2] intact.
    const lunchC = makeItem({
      id: 'l3',
      start_time: '12:15',
      sort_order: 1,
      choice_group_id: 'g-lunch',
      is_selected: false,
    });
    const withAlt = appendCreatedItem([morning, lunchA, lunchB, dinner], lunchC, 'l1');
    expect(withAlt.map((it) => ({ id: it.id, sort_order: it.sort_order }))).toEqual([
      { id: 'm', sort_order: 0 },
      { id: 'l1', sort_order: 1 },
      { id: 'l2', sort_order: 1 },
      { id: 'l3', sort_order: 1 },
      { id: 'd', sort_order: 2 },
    ]);

    // Inserting a primary item before g-lunch shifts g-lunch and dinner cleanly.
    const cafe = makeItem({ id: 'c', start_time: '10:30', sort_order: -1 });
    const withPrimary = appendCreatedItem([morning, lunchA, lunchB, dinner], cafe);
    expect(withPrimary.map((it) => ({ id: it.id, sort_order: it.sort_order }))).toEqual([
      { id: 'm', sort_order: 0 },
      { id: 'c', sort_order: 1 },
      { id: 'l1', sort_order: 2 },
      { id: 'l2', sort_order: 2 },
      { id: 'd', sort_order: 3 },
    ]);
  });

  it('promotes the first remaining sibling when deleting the selected choice item', () => {
    const firstAlt = makeItem({
      id: 'alt-1',
      title: 'Ramen A',
      choice_group_id: 'group-ramen',
      is_selected: true,
    });
    const secondAlt = makeItem({
      id: 'alt-2',
      title: 'Ramen B',
      choice_group_id: 'group-ramen',
      is_selected: false,
    });

    const remaining = removeItemWithChoicePromotion([firstAlt, secondAlt], 'alt-1');

    expect(remaining).toHaveLength(1);
    expect(remaining[0].id).toBe('alt-2');
    expect(remaining[0].is_selected).toBe(true);
  });

  it('rounds FX rates to 4 decimals while preserving precision for micro-currencies', () => {
    expect(roundFxRate(0.215432)).toBe(0.2154);
    expect(roundFxRate(0.00003937)).toBe(0.00003937);
    expect(roundFxRate(0)).toBe(1);
    expect(roundFxRate(Number.NaN)).toBe(1);
  });

  it('formats all canonical ZERO_DECIMAL_CURRENCIES without fractional cents', () => {
    expect(Array.from(ZERO_DECIMAL_CURRENCIES).sort()).toEqual([
      'CLP',
      'HUF',
      'IDR',
      'ISK',
      'JPY',
      'KRW',
      'TWD',
      'VND',
    ]);
    for (const code of ZERO_DECIMAL_CURRENCIES) {
      expect(formatCurrencyAmount('333.33', code)).toBe('333');
    }
    expect(formatCurrencyAmount('333.33', 'USD')).toBe('333.33');
  });

  it('builds ordered map pins and pinOrder map skipping STAY items', () => {
    const items: ItineraryItem[] = [
      makeItem({ id: 'flt-1', type: 'FLIGHT', title: 'CI130', latitude: 43.0, longitude: 141.3 }),
      makeItem({ id: 'stay-1', type: 'STAY', title: 'Hotel A', latitude: 43.06, longitude: 141.35 }),
      makeItem({ id: 'spot-1', type: 'SPOT', title: 'Park', latitude: 43.07, longitude: 141.34 }),
      makeItem({ id: 'food-1', type: 'FOOD', title: 'Soup Curry', latitude: 43.05, longitude: 141.36 }),
    ];

    const pins = buildDayMapPins(items, 'stay-1');
    expect(pins.map((p) => ({ id: p.id, order: p.order }))).toEqual([
      { id: 'flt-1', order: 0 },
      { id: 'spot-1', order: 1 },
      { id: 'food-1', order: 2 },
    ]);

    const orderMap = buildPinOrderMap(pins);
    expect(orderMap.get('flt-1')).toBeUndefined();
    expect(orderMap.get('spot-1')).toBe(1);
    expect(orderMap.get('food-1')).toBe(2);
  });

  it('clears SWR cache and FX rate keys on sign-out cleanup', () => {
    localStorage.setItem('tripilot.swr.trips', '[]');
    localStorage.setItem('tripilot.fxRate.JPY', '0.215');
    localStorage.setItem('tripilot.locale', 'zh-TW');

    const cache = TestBed.inject(OfflineCacheService);
    cache.clearAll();

    expect(localStorage.getItem('tripilot.swr.trips')).toBeNull();
    expect(localStorage.getItem('tripilot.fxRate.JPY')).toBeNull();
    expect(localStorage.getItem('tripilot.locale')).toBe('zh-TW');
  });

  it('decodes Google encoded polylines into [lng, lat] coordinates', () => {
    const coords = decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
    expect(coords).toHaveLength(3);
    expect(coords[0][0]).toBeCloseTo(-120.2, 5);
    expect(coords[0][1]).toBeCloseTo(38.5, 5);
    expect(coords[2][0]).toBeCloseTo(-126.453, 3);
    expect(coords[2][1]).toBeCloseTo(43.252, 3);
    expect(decodePolyline('')).toEqual([]);
  });

  it('builds map route path using cached OSRM polylines and excludes flights', () => {
    const items: ItineraryItem[] = [
      makeItem({ id: 'flt-1', type: 'FLIGHT', latitude: 35.5494, longitude: 139.7798 }),
      makeItem({ id: 'spot-1', type: 'SPOT', latitude: 38.5, longitude: -120.2 }),
      makeItem({ id: 'food-1', type: 'FOOD', latitude: 43.252, longitude: -126.453 }),
      makeItem({ id: 'spot-2', type: 'SPOT', latitude: 44.0, longitude: -127.0 }),
    ];
    const segments = [
      {
        id: 'seg-1',
        from_item_id: 'spot-1',
        to_item_id: 'food-1',
        profile: 'DRIVING',
        distance_km: 12.4,
        duration_min: 20,
        geometry_polyline: '_p~iF~ps|U_ulLnnqC_mqNvxq`@',
        is_approx: false,
      },
    ];

    const roadPath = buildMapRoutePath(items, segments, 'road');
    // Uses 3 decoded points from seg-1 (excluding flight), then deduplicates join point before spot-2.
    expect(roadPath).toHaveLength(4);
    expect(roadPath[0][0]).toBeCloseTo(-120.2, 5);
    expect(roadPath[1][0]).toBeCloseTo(-120.95, 5);
    expect(roadPath[2][0]).toBeCloseTo(-126.453, 3);
    expect(roadPath[3]).toEqual([-127.0, 44.0]);

    const schematicPath = buildMapRoutePath(items, segments);
    // Default schematic mode draws smooth editorial Bezier curves independent of OSRM polylines.
    expect(schematicPath.length).toBeGreaterThan(20);
    expect(schematicPath[0]).toEqual([-120.2, 38.5]);
    expect(schematicPath[schematicPath.length - 1]).toEqual([-127.0, 44.0]);
    const mid = schematicPath[12];
    expect(mid[1]).not.toBeCloseTo((38.5 + 43.252) / 2, 2);
  });

  it('connects airport transfers and curved/road basecamp stay legs including single-stop days', () => {
    const arrivalFlight = makeItem({
      id: 'flt-arr',
      type: 'FLIGHT',
      sort_order: 0,
      latitude: 35.772,
      longitude: 140.3929,
      details: { origin_iata: 'TPE', dest_iata: 'NRT', airport_role: 'ARRIVAL' },
    });
    const stay = makeItem({
      id: 'stay-1',
      type: 'STAY',
      sort_order: 1,
      latitude: 35.6909,
      longitude: 139.7003,
    });
    const dinner = makeItem({
      id: 'food-dinner',
      type: 'FOOD',
      sort_order: 2,
      latitude: 35.6938,
      longitude: 139.7034,
    });
    const day1Overview = buildDayMapRoutes(
      [arrivalFlight, stay, dinner],
      [],
      'schematic',
      null,
      stay,
    );
    // Flight -> Hotel -> Dinner follows chronological order in mainLegs, then returns to Hotel in stayLegs.
    expect(day1Overview.mainLegs).toHaveLength(1);
    expect(day1Overview.mainLegs[0].length).toBeGreaterThan(40);
    expect(day1Overview.stayLegs).toHaveLength(1);
    expect(day1Overview.expectedPairs).toEqual([
      'flt-arr->stay-1',
      'stay-1->food-dinner',
      'food-dinner->stay-1',
    ]);

    const fuji = makeItem({
      id: 'spot-fuji',
      type: 'SPOT',
      sort_order: 0,
      latitude: 35.3606,
      longitude: 138.7274,
    });
    const singleOverview = buildDayMapRoutes([fuji], [], 'schematic', stay, stay);
    expect(singleOverview.mainLegs).toHaveLength(0);
    expect(singleOverview.stayLegs).toHaveLength(2);
    expect(singleOverview.expectedPairs).toEqual(['stay-1->spot-fuji', 'spot-fuji->stay-1']);
    // Outbound and return Bezier curves should bow to opposite sides of the chord.
    expect(singleOverview.stayLegs[0][12][1]).not.toBeCloseTo(
      singleOverview.stayLegs[1][12][1],
      3,
    );

    const singleRoad = buildDayMapRoutes(
      [fuji],
      [
        {
          id: 'seg-a',
          from_item_id: 'stay-1',
          to_item_id: 'spot-fuji',
          profile: 'DRIVING',
          distance_km: 110,
          duration_min: 100,
          geometry_polyline: '_p~iF~ps|U_ulLnnqC_mqNvxq`@',
          is_approx: false,
        },
      ],
      'road',
      stay,
      stay,
    );
    expect(singleRoad.stayLegs[0]).toHaveLength(3);
    expect(singleRoad.stayLegs[1]).toHaveLength(2);

    const depFlight = makeItem({
      id: 'flt-dep',
      type: 'FLIGHT',
      sort_order: 1,
      latitude: 35.772,
      longitude: 140.3929,
      details: { origin_iata: 'NRT', dest_iata: 'TPE', airport_role: 'DEPARTURE' },
    });
    const ueno = makeItem({
      id: 'spot-ueno',
      type: 'SPOT',
      sort_order: 0,
      latitude: 35.7148,
      longitude: 139.7745,
    });
    const lastDay = buildDayMapRoutes([ueno, depFlight], [], 'schematic', stay, stay);
    expect(lastDay.stayLegs).toHaveLength(1);
    expect(lastDay.mainLegs).toHaveLength(1);
    expect(lastDay.expectedPairs).toEqual(['stay-1->spot-ueno', 'spot-ueno->flt-dep']);
  });

  it('formats single and double digit day numbers cleanly', () => {
    expect(formatDayNumber(1)).toBe('01');
    expect(formatDayNumber(9)).toBe('09');
    expect(formatDayNumber(12)).toBe('12');
  });

  it('formats currency amounts with thousand separators, currency-aware decimals, and explicit locale', () => {
    expect(formatCurrencyAmount('60360.72', 'TWD')).toBe('60,361');
    expect(formatCurrencyAmount('210540', 'JPY')).toBe('210,540');
    expect(formatCurrencyAmount('1234.5', 'USD')).toBe('1,234.50');
    expect(formatCurrencyAmount('10.00', 'USD')).toBe('10');
    expect(formatCurrencyAmount('1234.5', 'USD', 'zh-TW')).toBe('1,234.50');
    expect(formatCurrencyAmount('1234.5', 'USD', 'de-DE')).toBe('1.234,50');
    expect(formatMoney(4250, 0, 'en')).toBe('4,250');
    expect(formatMoney(4250.75, 1, 'de-DE')).toBe('4.250,8');
  });

  it('formats YYYY-MM-DD dates with localized weekdays without timezone drift', () => {
    expect(formatDateWithWeekday('2026-11-27', 'zh-TW')).toBe('2026.11.27 週五');
    expect(formatDateWithWeekday('2026-11-27', 'en')).toBe('2026.11.27 Fri');
    expect(formatDateWithWeekday('2024-02-29', 'zh-TW')).toBe('2024.02.29 週四');
    expect(formatDateWithWeekday('2026-11-29', 'en')).toBe('2026.11.29 Sun');
    expect(formatDateWithWeekday('invalid', 'en')).toBe('invalid');
  });

  describe('isKoreaNavigationTarget', () => {
    it('returns true when trip country codes include KR (trimmed & case-insensitive)', () => {
      expect(isKoreaNavigationTarget(['KR'], null)).toBe(true);
      expect(isKoreaNavigationTarget([' kr '], makeItem({ latitude: null, longitude: null }))).toBe(
        true,
      );
      expect(isKoreaNavigationTarget(['JP', 'KR'], makeItem({ latitude: 35.68, longitude: 139.76 }))).toBe(
        true,
      );
    });

    it('returns false immediately when non-KR country codes are explicitly provided', () => {
      // Fukuoka coordinates lie near Korea, so explicit ['JP'] must never fall back to bbox guessing.
      expect(isKoreaNavigationTarget(['JP'], makeItem({ latitude: 33.59, longitude: 130.4 }))).toBe(
        false,
      );
      expect(
        isKoreaNavigationTarget(['JP'], makeItem({ latitude: 37.5665, longitude: 126.978 })),
      ).toBe(false);
    });

    it('detects South Korea coordinates when tripCountryCodes is empty or absent', () => {
      expect(
        isKoreaNavigationTarget([], makeItem({ latitude: 37.5665, longitude: 126.978 })),
      ).toBe(true); // Seoul
      expect(
        isKoreaNavigationTarget(null, makeItem({ latitude: 35.18, longitude: 129.07 })),
      ).toBe(true); // Busan
      expect(
        isKoreaNavigationTarget(undefined, makeItem({ latitude: 34.88, longitude: 128.62 })),
      ).toBe(true); // Geoje
      expect(
        isKoreaNavigationTarget(['  '], makeItem({ latitude: 33.49, longitude: 126.53 })),
      ).toBe(true); // Jeju
      expect(
        isKoreaNavigationTarget([], makeItem({ latitude: 37.5, longitude: 130.86 })),
      ).toBe(true); // Ulleungdo

      // Inclusive refined bbox boundaries
      expect(isKoreaNavigationTarget([], makeItem({ latitude: 33.0, longitude: 124.5 }))).toBe(true);
      expect(isKoreaNavigationTarget([], makeItem({ latitude: 38.7, longitude: 131.0 }))).toBe(true);
      expect(isKoreaNavigationTarget([], makeItem({ latitude: 34.999, longitude: 129.2 }))).toBe(
        true,
      );
    });

    it('excludes Kyushu/Tsushima and out-of-bounds coordinates when country codes are absent', () => {
      for (const codes of [[], null] as const) {
        expect(isKoreaNavigationTarget(codes, makeItem({ latitude: 33.59, longitude: 130.4 }))).toBe(
          false,
        ); // Fukuoka
        expect(isKoreaNavigationTarget(codes, makeItem({ latitude: 33.26, longitude: 130.3 }))).toBe(
          false,
        ); // Saga
        expect(
          isKoreaNavigationTarget(codes, makeItem({ latitude: 33.95, longitude: 130.94 })),
        ).toBe(false); // Shimonoseki
        expect(isKoreaNavigationTarget(codes, makeItem({ latitude: 34.2, longitude: 129.3 }))).toBe(
          false,
        ); // Tsushima
      }

      expect(
        isKoreaNavigationTarget([], makeItem({ latitude: 35.6762, longitude: 139.6503 })),
      ).toBe(false); // Tokyo
      expect(
        isKoreaNavigationTarget([], makeItem({ latitude: 25.033, longitude: 121.5654 })),
      ).toBe(false); // Taipei
      expect(isKoreaNavigationTarget([], makeItem({ latitude: 32.999, longitude: 126.5 }))).toBe(
        false,
      );
      expect(isKoreaNavigationTarget([], makeItem({ latitude: 38.701, longitude: 126.5 }))).toBe(
        false,
      );
      expect(isKoreaNavigationTarget([], makeItem({ latitude: 36.0, longitude: 124.499 }))).toBe(
        false,
      );
      expect(isKoreaNavigationTarget([], makeItem({ latitude: 36.0, longitude: 131.001 }))).toBe(
        false,
      );
      expect(isKoreaNavigationTarget([], makeItem({ latitude: null, longitude: null }))).toBe(
        false,
      );
      expect(isKoreaNavigationTarget([], makeItem({ latitude: Number.NaN, longitude: 127.0 }))).toBe(
        false,
      );
    });
  });

  describe('buildNaverMapNavigation', () => {
    it('builds route deep link and web search using coordinates and local_name when present', () => {
      const nav = buildNaverMapNavigation(
        makeItem({
          title: 'Sota Suite Seomyeon',
          address: 'Busan Busanjin-gu',
          latitude: 35.1578,
          longitude: 129.06,
          details: { local_name: '소타스위트 서면' },
        }),
      );

      expect(nav).toEqual({
        appUrl:
          'nmap://route/public?dlat=35.1578&dlng=129.06&dname=%EC%86%8C%ED%83%80%EC%8A%A4%EC%9C%84%ED%8A%B8%20%EC%84%9C%EB%A9%B4&appname=tripilot',
        webUrl:
          'https://map.naver.com/p/search/%EC%86%8C%ED%83%80%EC%8A%A4%EC%9C%84%ED%8A%B8%20%EC%84%9C%EB%A9%B4',
      });
    });

    it('falls back to title and address when coordinates are present without local_name', () => {
      const nav = buildNaverMapNavigation(
        makeItem({
          title: 'Gyeongbokgung Palace',
          address: '161 Sajik-ro, Jongno-gu',
          latitude: 37.5796,
          longitude: 126.977,
          details: {},
        }),
      );

      expect(nav).toEqual({
        appUrl:
          'nmap://route/public?dlat=37.5796&dlng=126.977&dname=Gyeongbokgung%20Palace&appname=tripilot',
        webUrl: 'https://map.naver.com/p/search/161%20Sajik-ro%2C%20Jongno-gu',
      });

      const coordsOnly = buildNaverMapNavigation(
        makeItem({
          title: '   ',
          address: null,
          latitude: 37.5,
          longitude: 127.0,
          details: {},
        }),
      );
      expect(coordsOnly).toEqual({
        appUrl: 'nmap://route/public?dlat=37.5&dlng=127&dname=&appname=tripilot',
        webUrl: 'https://map.naver.com/p/search/37.5%2C127',
      });
    });

    it('builds search deep link when coordinates are missing but local_name or address exists', () => {
      const withLocalName = buildNaverMapNavigation(
        makeItem({
          title: 'Seomyeon Pork Soup',
          address: 'Busan',
          latitude: null,
          longitude: null,
          details: { local_name: '송정3대국밥' },
        }),
      );
      expect(withLocalName).toEqual({
        appUrl: 'nmap://search?query=%EC%86%A1%EC%A0%953%EB%8C%80%EA%B5%AD%EB%B0%A5&appname=tripilot',
        webUrl: 'https://map.naver.com/p/search/%EC%86%A1%EC%A0%953%EB%8C%80%EA%B5%AD%EB%B0%A5',
      });

      const withAddressOnly = buildNaverMapNavigation(
        makeItem({
          title: 'Hotel',
          address: '부산진구 서면로 12',
          latitude: null,
          longitude: null,
          details: {},
        }),
      );
      expect(withAddressOnly).toEqual({
        appUrl:
          'nmap://search?query=%EB%B6%80%EC%82%B0%EC%A7%84%EA%B5%AC%20%EC%84%9C%EB%A9%B4%EB%A1%9C%2012&appname=tripilot',
        webUrl:
          'https://map.naver.com/p/search/%EB%B6%80%EC%82%B0%EC%A7%84%EA%B5%AC%20%EC%84%9C%EB%A9%B4%EB%A1%9C%2012',
      });
    });

    it('returns null when coordinates, local_name, and address are all missing', () => {
      expect(
        buildNaverMapNavigation(
          makeItem({
            title: 'Free afternoon',
            address: '   ',
            latitude: null,
            longitude: null,
            details: { local_name: '  ' },
          }),
        ),
      ).toBeNull();
    });
  });

  describe('isMobileNavigationContext', () => {
    it('prefers matchMedia coarse pointer check when available', () => {
      expect(
        isMobileNavigationContext({
          matchMedia: (q) => ({ matches: q === '(pointer: coarse)' }),
          navigator: { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' },
        }),
      ).toBe(true);
      expect(
        isMobileNavigationContext({
          matchMedia: () => ({ matches: false }),
          navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
        }),
      ).toBe(false);
    });

    it('falls back to mobile userAgent detection when matchMedia is unavailable', () => {
      expect(
        isMobileNavigationContext({
          navigator: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' },
        }),
      ).toBe(true);
      expect(
        isMobileNavigationContext({
          navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8)' },
        }),
      ).toBe(true);
      expect(
        isMobileNavigationContext({
          navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
        }),
      ).toBe(false);
      expect(isMobileNavigationContext({})).toBe(false);
    });
  });

  describe('openNaverMapNavigation', () => {
    function createFakeDomEnv(overrides?: {
      withAssign?: boolean;
      matchMedia?: (query: string) => { matches: boolean };
      userAgent?: string;
    }) {
      const winListeners = new Map<string, Set<EventListenerOrEventListenerObject>>();
      const docListeners = new Map<string, Set<EventListenerOrEventListenerObject>>();

      const addWinListener = vi.fn(
        (type: string, listener: EventListenerOrEventListenerObject) => {
          const set = winListeners.get(type) ?? new Set();
          set.add(listener);
          winListeners.set(type, set);
        },
      );
      const removeWinListener = vi.fn(
        (type: string, listener: EventListenerOrEventListenerObject) => {
          winListeners.get(type)?.delete(listener);
        },
      );
      const addDocListener = vi.fn(
        (type: string, listener: EventListenerOrEventListenerObject) => {
          const set = docListeners.get(type) ?? new Set();
          set.add(listener);
          docListeners.set(type, set);
        },
      );
      const removeDocListener = vi.fn(
        (type: string, listener: EventListenerOrEventListenerObject) => {
          docListeners.get(type)?.delete(listener);
        },
      );

      const openMock = vi.fn<Window['open']>(() => null);
      const assignMock = vi.fn<(url: string) => void>();
      const setTimeoutMock = vi.fn((cb: TimerHandler, ms?: number) =>
        window.setTimeout(cb, ms),
      );
      const clearTimeoutMock = vi.fn((id?: number) => window.clearTimeout(id));

      const win: NonNullable<OpenNaverMapOptions['win']> = {
        location:
          overrides?.withAssign === false ? { href: '' } : { href: '', assign: assignMock },
        open: openMock,
        addEventListener: addWinListener as unknown as Window['addEventListener'],
        removeEventListener: removeWinListener as unknown as Window['removeEventListener'],
        setTimeout: setTimeoutMock as unknown as Window['setTimeout'],
        clearTimeout: clearTimeoutMock as unknown as Window['clearTimeout'],
        ...(overrides?.matchMedia ? { matchMedia: overrides.matchMedia } : {}),
        ...(overrides?.userAgent !== undefined
          ? { navigator: { userAgent: overrides.userAgent } }
          : {}),
      };

      const doc: {
        hidden: boolean;
        addEventListener: NonNullable<OpenNaverMapOptions['doc']>['addEventListener'];
        removeEventListener: NonNullable<OpenNaverMapOptions['doc']>['removeEventListener'];
      } = {
        hidden: false,
        addEventListener: addDocListener as unknown as Document['addEventListener'],
        removeEventListener: removeDocListener as unknown as Document['removeEventListener'],
      };

      const dispatchDoc = (type: string): void => {
        for (const listener of [...(docListeners.get(type) ?? [])]) {
          if (typeof listener === 'function') {
            listener(new Event(type));
          }
        }
      };

      const dispatchWin = (type: string): void => {
        for (const listener of [...(winListeners.get(type) ?? [])]) {
          if (typeof listener === 'function') {
            listener(new Event(type));
          }
        }
      };

      return {
        win,
        doc,
        openMock,
        assignMock,
        setTimeoutMock,
        clearTimeoutMock,
        removeDocListener,
        removeWinListener,
        dispatchDoc,
        dispatchWin,
      };
    }

    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('opens web URL synchronously in a new tab on desktop without calling openApp or timer', () => {
      const { win, doc, openMock, assignMock, setTimeoutMock } = createFakeDomEnv({
        matchMedia: () => ({ matches: false }),
      });
      const openApp = vi.fn();
      const openWebFallback = vi.fn();
      const nav = {
        appUrl: 'nmap://search?query=Seoul&appname=tripilot',
        webUrl: 'https://map.naver.com/p/search/Seoul',
      };

      const cancel = openNaverMapNavigation(nav, {
        win,
        doc,
        isMobile: false,
        openApp,
        openWebFallback,
      });
      cancel();

      expect(openMock).toHaveBeenCalledTimes(1);
      expect(openMock).toHaveBeenCalledWith(nav.webUrl, '_blank', 'noopener,noreferrer');
      expect(openApp).not.toHaveBeenCalled();
      expect(openWebFallback).not.toHaveBeenCalled();
      expect(assignMock).not.toHaveBeenCalled();
      expect(setTimeoutMock).not.toHaveBeenCalled();
    });

    it('invokes app URL immediately and opens same-tab web fallback after 1200ms on mobile', () => {
      const { win, doc, openMock, assignMock, removeDocListener, removeWinListener } =
        createFakeDomEnv();
      const openApp = vi.fn();
      const openWebFallback = vi.fn();
      const nav = {
        appUrl: 'nmap://search?query=Seoul&appname=tripilot',
        webUrl: 'https://map.naver.com/p/search/Seoul',
      };

      openNaverMapNavigation(nav, { win, doc, isMobile: true, openApp, openWebFallback });

      expect(openApp).toHaveBeenCalledTimes(1);
      expect(openApp).toHaveBeenCalledWith(nav.appUrl);
      expect(openWebFallback).not.toHaveBeenCalled();

      vi.advanceTimersByTime(1199);
      expect(openWebFallback).not.toHaveBeenCalled();

      vi.advanceTimersByTime(1);
      expect(openWebFallback).toHaveBeenCalledTimes(1);
      expect(openWebFallback).toHaveBeenCalledWith(nav.webUrl);
      expect(openMock).not.toHaveBeenCalled();
      expect(assignMock).not.toHaveBeenCalled();
      expect(removeDocListener).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
      expect(removeWinListener).toHaveBeenCalledWith('pagehide', expect.any(Function));
    });

    it('uses win.location.assign by default for mobile web fallback after delayMs', () => {
      const { win, doc, assignMock, openMock } = createFakeDomEnv();
      const openApp = vi.fn();
      const nav = {
        appUrl: 'nmap://search?query=Busan&appname=tripilot',
        webUrl: 'https://map.naver.com/p/search/Busan',
      };

      openNaverMapNavigation(nav, { win, doc, isMobile: true, delayMs: 500, openApp });

      vi.advanceTimersByTime(500);
      expect(assignMock).toHaveBeenCalledTimes(1);
      expect(assignMock).toHaveBeenCalledWith(nav.webUrl);
      expect(openMock).not.toHaveBeenCalled();
    });

    it('cancels web fallback when visibilitychange fires with doc.hidden === true on mobile', () => {
      const {
        win,
        doc,
        assignMock,
        openMock,
        clearTimeoutMock,
        removeDocListener,
        removeWinListener,
        dispatchDoc,
      } = createFakeDomEnv();
      const nav = {
        appUrl: 'nmap://search?query=Busan&appname=tripilot',
        webUrl: 'https://map.naver.com/p/search/Busan',
      };

      openNaverMapNavigation(nav, { win, doc, isMobile: true });
      expect(win.location.href).toBe(nav.appUrl);

      doc.hidden = true;
      dispatchDoc('visibilitychange');

      vi.advanceTimersByTime(2000);
      expect(assignMock).not.toHaveBeenCalled();
      expect(openMock).not.toHaveBeenCalled();
      expect(clearTimeoutMock).toHaveBeenCalledTimes(1);
      expect(removeDocListener).toHaveBeenCalled();
      expect(removeWinListener).toHaveBeenCalled();
    });

    it('does not cancel web fallback when visibilitychange fires with doc.hidden === false on mobile', () => {
      const { win, doc, dispatchDoc } = createFakeDomEnv();
      const openApp = vi.fn();
      const openWebFallback = vi.fn();
      const nav = {
        appUrl: 'nmap://search?query=Jeju&appname=tripilot',
        webUrl: 'https://map.naver.com/p/search/Jeju',
      };

      openNaverMapNavigation(nav, { win, doc, isMobile: true, openApp, openWebFallback });

      doc.hidden = false;
      dispatchDoc('visibilitychange');

      vi.advanceTimersByTime(1200);
      expect(openWebFallback).toHaveBeenCalledTimes(1);
      expect(openWebFallback).toHaveBeenCalledWith(nav.webUrl);
    });

    it('cancels web fallback when pagehide fires on mobile', () => {
      const { win, doc, clearTimeoutMock, dispatchWin } = createFakeDomEnv();
      const openApp = vi.fn();
      const openWebFallback = vi.fn();
      const nav = {
        appUrl: 'nmap://search?query=Incheon&appname=tripilot',
        webUrl: 'https://map.naver.com/p/search/Incheon',
      };

      openNaverMapNavigation(nav, { win, doc, isMobile: true, openApp, openWebFallback });
      dispatchWin('pagehide');

      vi.advanceTimersByTime(2000);
      expect(openWebFallback).not.toHaveBeenCalled();
      expect(clearTimeoutMock).toHaveBeenCalledTimes(1);
    });

    it('rejects invalid appUrl or webUrl schemes', () => {
      const { win, doc, openMock, assignMock, setTimeoutMock } = createFakeDomEnv();
      const openApp = vi.fn();

      const cancelBadApp = openNaverMapNavigation(
        { appUrl: 'javascript:alert(1)', webUrl: 'https://map.naver.com/p/search/Seoul' },
        { win, doc, isMobile: true, openApp },
      );
      const cancelBadWeb = openNaverMapNavigation(
        { appUrl: 'nmap://search?query=Seoul', webUrl: 'javascript:alert(1)' },
        { win, doc, isMobile: true, openApp },
      );

      cancelBadApp();
      cancelBadWeb();
      vi.advanceTimersByTime(2000);

      expect(openApp).not.toHaveBeenCalled();
      expect(setTimeoutMock).not.toHaveBeenCalled();
      expect(openMock).not.toHaveBeenCalled();
      expect(assignMock).not.toHaveBeenCalled();
    });
  });

  describe('buildLocalNameCardData', () => {
    it('returns null when local_name is missing or blank', () => {
      expect(buildLocalNameCardData(makeItem({ details: {} }))).toBeNull();
      expect(buildLocalNameCardData(makeItem({ details: { local_name: '   ' } }))).toBeNull();
    });

    it('prefers confirmation_code over booking_ref and formats card data', () => {
      const card = buildLocalNameCardData(
        makeItem({
          title: '  Sota Suite Seomyeon  ',
          address: '  Busanjin-gu, Busan  ',
          latitude: 35.1578,
          longitude: 129.06,
          details: {
            local_name: ' 소타스위트 서면 ',
            confirmation_code: ' CONF-9988 ',
            booking_ref: 'REF-1122',
          },
        }),
      );

      expect(card).toEqual({
        localName: '소타스위트 서면',
        title: 'Sota Suite Seomyeon',
        address: 'Busanjin-gu, Busan',
        confirmationCode: 'CONF-9988',
        confirmationKind: 'confirmation',
        googleMapsUrl: 'https://www.google.com/maps/search/?api=1&query=35.1578,129.06',
        naverNavigation: {
          appUrl: `nmap://route/public?dlat=35.1578&dlng=129.06&dname=${encodeURIComponent('소타스위트 서면')}&appname=tripilot`,
          webUrl: `https://map.naver.com/p/search/${encodeURIComponent('소타스위트 서면')}`,
        },
      });
    });

    it('falls back to booking_ref when confirmation_code is absent and resolves map links by country', () => {
      const baseItem = makeItem({
        title: 'KTX Seoul -> Busan',
        address: null,
        google_maps_url: 'https://maps.google.com/?q=Busan+Station',
        details: {
          local_name: '부산역',
          booking_ref: 'KTX-7741',
        },
      });

      expect(buildLocalNameCardData(baseItem)).toEqual({
        localName: '부산역',
        title: 'KTX Seoul -> Busan',
        address: null,
        confirmationCode: 'KTX-7741',
        confirmationKind: 'bookingRef',
        googleMapsUrl: 'https://maps.google.com/?q=Busan+Station',
        naverNavigation: null,
      });

      expect(buildLocalNameCardData(baseItem, ['KR'])).toEqual({
        localName: '부산역',
        title: 'KTX Seoul -> Busan',
        address: null,
        confirmationCode: 'KTX-7741',
        confirmationKind: 'bookingRef',
        googleMapsUrl: 'https://maps.google.com/?q=Busan+Station',
        naverNavigation: {
          appUrl: `nmap://search?query=${encodeURIComponent('부산역')}&appname=tripilot`,
          webUrl: `https://map.naver.com/p/search/${encodeURIComponent('부산역')}`,
        },
      });
    });
  });
});
