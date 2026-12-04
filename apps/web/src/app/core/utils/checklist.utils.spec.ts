import { ChecklistItem, TripDetail } from '../models/tripilot.models';
import {
  buildSavedEntriesFromItems,
  classifyDueUrgency,
  extractTripDeadlineAlerts,
  formatDueShort,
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
  it('classifies due dates into overdue, soon, upcoming, and none', () => {
    const today = '2026-10-10';
    expect(classifyDueUrgency(null, today)).toBe('none');
    expect(classifyDueUrgency('2026-02-30', today)).toBe('none');
    expect(classifyDueUrgency('2026-10-09', today)).toBe('overdue');
    expect(classifyDueUrgency('2026-10-10', today)).toBe('overdue');
    expect(classifyDueUrgency('2026-10-15', today)).toBe('soon');
    expect(classifyDueUrgency('2026-10-25', today)).toBe('upcoming');
    expect(formatDueShort('2026-10-05')).toBe('10/05');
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
});
