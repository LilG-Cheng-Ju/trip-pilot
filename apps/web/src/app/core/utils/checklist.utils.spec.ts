import { ChecklistItem, TripDetail } from '../models/tripilot.models';
import {
  buildSavedEntriesFromItems,
  classifyDueUrgency,
  countUrgentDeadlineAlerts,
  extractTripDeadlineAlerts,
  formatDueShort,
  isUrgentDue,
  sortChecklistItems,
} from './checklist.utils';

function makeItem(overrides: Partial<ChecklistItem>): ChecklistItem {
  return {
    id: 'ck-1',
    trip_id: 'trip-1',
    group: 'TODO',
    title: 'Sample',
    due_date: null,
    is_done: false,
    notes: null,
    sort_order: 0,
    created_at: '2026-10-01T00:00:00Z',
    updated_at: '2026-10-01T00:00:00Z',
    ...overrides,
  };
}

describe('checklist.utils', () => {
  it('classifies due dates into overdue, today, soon, and normal', () => {
    const today = '2026-10-10';
    expect(classifyDueUrgency(null, today)).toBe('normal');
    expect(classifyDueUrgency('2026-02-30', today)).toBe('normal');
    expect(classifyDueUrgency('2026-10-09', today)).toBe('overdue');
    expect(classifyDueUrgency('2026-10-10', today)).toBe('today');
    expect(classifyDueUrgency('2026-10-11', today)).toBe('soon');
    expect(classifyDueUrgency('2026-10-17', today)).toBe('soon');
    expect(classifyDueUrgency('2026-10-18', today)).toBe('normal');
  });

  it('formats ISO dates as MM/DD and leaves free-text deadlines untruncated', () => {
    expect(formatDueShort('2026-10-05')).toBe('10/05');
    expect(formatDueShort('  2026-10-05T14:30:00Z  ')).toBe('10/05');
    expect(formatDueShort('Oct 7, 2026')).toBe('Oct 7, 2026');
    expect(formatDueShort('  24h before check-in  ')).toBe('24h before check-in');
  });

  it('sorts unchecked dated items before undated items and completed items last', () => {
    const sorted = sortChecklistItems([
      makeItem({ id: 'done-early', is_done: true, due_date: '2026-10-01', sort_order: 0 }),
      makeItem({ id: 'undated', is_done: false, due_date: null, sort_order: 1 }),
      makeItem({ id: 'later', is_done: false, due_date: '2026-10-12', sort_order: 2 }),
      makeItem({ id: 'soonest', is_done: false, due_date: '2026-10-03', sort_order: 5 }),
    ]);

    expect(sorted.map((i) => i.id)).toEqual(['soonest', 'later', 'undated', 'done-early']);
  });

  it('extracts unique STAY free cancellation deadlines from trip days', () => {
    const trip: TripDetail = {
      id: 't1',
      title: 'Prague',
      destination_summary: 'Prague',
      country_codes: ['CZ'],
      start_date: '2026-10-10',
      end_date: '2026-10-12',
      default_currency: 'EUR',
      cover_image_url: null,
      status: 'PLANNING',
      created_at: '2026-09-01T00:00:00Z',
      updated_at: '2026-09-01T00:00:00Z',
      notes: null,
      days: [
        {
          id: 'd1',
          trip_id: 't1',
          day_index: 1,
          date: '2026-10-10',
          title: null,
          notes: null,
          active_option_id: 'o1',
          options: [
            {
              id: 'o1',
              trip_day_id: 'd1',
              label: 'Plan A',
              sort_order: 0,
              summary_notes: null,
              cached_ground_distance_km: 0,
              cached_distance_is_approx: false,
              route_segments: [],
              items: [
                {
                  id: 's1',
                  day_option_id: 'o1',
                  sort_order: 0,
                  choice_group_id: null,
                  is_selected: true,
                  type: 'STAY',
                  title: 'Grand Hotel',
                  address: null,
                  latitude: null,
                  longitude: null,
                  google_maps_url: null,
                  start_time: null,
                  end_time: null,
                  timezone: null,
                  notes: null,
                  details: { free_cancellation_deadline: '2026-10-07' },
                },
              ],
            },
          ],
        },
        {
          id: 'd2',
          trip_id: 't1',
          day_index: 2,
          date: '2026-10-11',
          title: null,
          notes: null,
          active_option_id: 'o2',
          options: [
            {
              id: 'o2',
              trip_day_id: 'd2',
              label: 'Plan A',
              sort_order: 0,
              summary_notes: null,
              cached_ground_distance_km: 0,
              cached_distance_is_approx: false,
              route_segments: [],
              items: [
                {
                  id: 's2',
                  day_option_id: 'o2',
                  sort_order: 0,
                  choice_group_id: null,
                  is_selected: true,
                  type: 'STAY',
                  title: 'Grand Hotel',
                  address: null,
                  latitude: null,
                  longitude: null,
                  google_maps_url: null,
                  start_time: null,
                  end_time: null,
                  timezone: null,
                  notes: null,
                  details: { free_cancellation_deadline: '2026-10-07' },
                },
              ],
            },
          ],
        },
      ],
    };

    const alerts = extractTripDeadlineAlerts(trip, '2026-10-04');
    expect(alerts).toHaveLength(1);
    expect(alerts[0].stayTitle).toBe('Grand Hotel');
    expect(alerts[0].urgency).toBe('soon');
    expect(alerts[0].daysLeft).toBe(3);

    const savedEntries = buildSavedEntriesFromItems([
      makeItem({ id: '1', title: 'Adapter', group: 'PACKING' }),
      makeItem({ id: '2', title: 'adapter', group: 'PACKING' }),
    ]);
    expect(savedEntries).toHaveLength(1);
  });

  it('counts urgent STAY deadline alerts across overdue, today, and soon tiers', () => {
    expect(isUrgentDue('overdue')).toBe(true);
    expect(isUrgentDue('today')).toBe(true);
    expect(isUrgentDue('soon')).toBe(true);
    expect(isUrgentDue('normal')).toBe(false);

    expect(
      countUrgentDeadlineAlerts([
        { id: '1', stayTitle: 'A', deadline: '2026-10-01', urgency: 'overdue', daysLeft: -3 },
        { id: '2', stayTitle: 'B', deadline: '2026-10-04', urgency: 'today', daysLeft: 0 },
        { id: '3', stayTitle: 'C', deadline: '2026-10-09', urgency: 'soon', daysLeft: 5 },
        { id: '4', stayTitle: 'D', deadline: '2026-10-25', urgency: 'normal', daysLeft: 21 },
      ]),
    ).toBe(3);
  });
});
