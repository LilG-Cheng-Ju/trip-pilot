import { ItineraryItem, TripDetail } from '../models/tripilot.models';
import {
  collectDayTaggedItems,
  collectTripAttachments,
  deriveStaySpans,
} from './trip-brief.utils';

function makeBriefItem(overrides: Partial<ItineraryItem>): ItineraryItem {
  return {
    id: 'item-1',
    day_option_id: 'opt-1',
    sort_order: 0,
    choice_group_id: null,
    is_selected: true,
    type: 'SPOT',
    title: 'Sample',
    address: null,
    latitude: null,
    longitude: null,
    google_maps_url: null,
    start_time: null,
    end_time: null,
    timezone: null,
    notes: null,
    details: {},
    ...overrides,
  };
}

function makeTrip(): TripDetail {
  return {
    id: 'trip-1',
    title: 'Kyoto & Osaka',
    destination_summary: 'Kansai',
    country_codes: ['JP'],
    start_date: '2026-10-01',
    end_date: '2026-10-04',
    default_currency: 'JPY',
    cover_image_url: null,
    status: 'PLANNING',
    created_at: '2026-09-01T00:00:00Z',
    updated_at: '2026-09-01T00:00:00Z',
    notes: null,
    days: [
      {
        id: 'd1',
        trip_id: 'trip-1',
        day_index: 1,
        date: '2026-10-01',
        title: null,
        notes: null,
        active_option_id: 'opt-1',
        options: [
          {
            id: 'opt-1',
            trip_day_id: 'd1',
            label: 'Plan A',
            sort_order: 0,
            summary_notes: null,
            cached_ground_distance_km: 0,
            cached_distance_is_approx: false,
            route_segments: [],
            items: [
              makeBriefItem({
                id: 'flt-1',
                type: 'FLIGHT',
                title: 'JX820',
                details: {
                  attachments: [{ name: 'Boarding Pass', url: 'https://example.com/bp.pdf' }],
                },
              }),
              makeBriefItem({ id: 'stay-1', type: 'STAY', title: 'Kyoto Granbell' }),
            ],
          },
        ],
      },
      {
        id: 'd2',
        trip_id: 'trip-1',
        day_index: 2,
        date: '2026-10-02',
        title: null,
        notes: null,
        active_option_id: 'opt-2',
        options: [
          {
            id: 'opt-2',
            trip_day_id: 'd2',
            label: 'Plan A',
            sort_order: 0,
            summary_notes: null,
            cached_ground_distance_km: 0,
            cached_distance_is_approx: false,
            route_segments: [],
            items: [makeBriefItem({ id: 'stay-2', type: 'STAY', title: ' kyoto granbell ' })],
          },
        ],
      },
      {
        id: 'd3',
        trip_id: 'trip-1',
        day_index: 3,
        date: '2026-10-03',
        title: null,
        notes: null,
        active_option_id: 'opt-3',
        options: [
          {
            id: 'opt-3',
            trip_day_id: 'd3',
            label: 'Plan A',
            sort_order: 0,
            summary_notes: null,
            cached_ground_distance_km: 0,
            cached_distance_is_approx: false,
            route_segments: [],
            items: [
              makeBriefItem({ id: 'stay-3', type: 'STAY', title: 'Cross Hotel Osaka' }),
              makeBriefItem({ id: 'tr-1', type: 'RESERVED_TRANSIT', title: 'Haruka Express' }),
            ],
          },
        ],
      },
    ],
  };
}

describe('trip-brief.utils', () => {
  it('merges consecutive identical stays and flags hotel changes with accurate night counts', () => {
    const spans = deriveStaySpans(makeTrip());
    expect(spans).toHaveLength(2);
    expect(spans[0].item.title).toBe('Kyoto Granbell');
    expect(spans[0].checkInDate).toBe('2026-10-01');
    expect(spans[0].checkOutDate).toBe('2026-10-03');
    expect(spans[0].nights).toBe(2);
    expect(spans[0].isHotelChange).toBe(false);

    expect(spans[1].item.title).toBe('Cross Hotel Osaka');
    expect(spans[1].checkInDate).toBe('2026-10-03');
    expect(spans[1].checkOutDate).toBe('2026-10-04');
    expect(spans[1].nights).toBe(1);
    expect(spans[1].isHotelChange).toBe(true);
  });

  it('collects day-tagged flights, reserved transits, and attachments in day order', () => {
    const trip = makeTrip();
    expect(collectDayTaggedItems(trip, 'FLIGHT').map((e) => e.item.id)).toEqual(['flt-1']);
    expect(collectDayTaggedItems(trip, 'RESERVED_TRANSIT').map((e) => e.item.id)).toEqual(['tr-1']);

    const attachments = collectTripAttachments(trip);
    expect(attachments).toHaveLength(1);
    expect(attachments[0].dayIndex).toBe(1);
    expect(attachments[0].attachment.name).toBe('Boarding Pass');
  });
});
