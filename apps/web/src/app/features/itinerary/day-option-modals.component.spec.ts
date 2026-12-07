import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { TripilotApiService } from '../../core/api/tripilot-api.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TripDetail } from '../../core/models/tripilot.models';
import { ItineraryStore } from '../../state/itinerary.store';
import { DayOptionModalsComponent } from './day-option-modals.component';

function makeTripDetail(): TripDetail {
  return {
    id: 'trip-1',
    title: 'Tokyo Trip',
    destination_summary: 'Tokyo',
    country_codes: ['JP'],
    start_date: '2026-10-01',
    end_date: '2026-10-01',
    default_currency: 'JPY',
    cover_image_url: null,
    status: 'PLANNING',
    created_at: '2026-09-01T00:00:00Z',
    updated_at: '2026-09-01T00:00:00Z',
    notes: null,
    days: [
      {
        id: 'day-1',
        trip_id: 'trip-1',
        day_index: 1,
        date: '2026-10-01',
        title: null,
        active_option_id: 'opt-1',
        notes: null,
        options: [
          {
            id: 'opt-1',
            trip_day_id: 'day-1',
            sort_order: 0,
            label: 'Plan A',
            summary_notes: null,
            cached_ground_distance_km: 0,
            cached_distance_is_approx: false,
            items: [],
            route_segments: [],
          },
        ],
      },
    ],
  };
}

describe('DayOptionModalsComponent', () => {
  let addDayOptionSpy: ReturnType<typeof vi.fn>;
  let updateDayOptionSpy: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    localStorage.clear();
    addDayOptionSpy = vi.fn(async (_dayId: string, label: string) => ({
      id: 'opt-2',
      trip_day_id: 'day-1',
      sort_order: 1,
      label,
      summary_notes: null,
      cached_ground_distance_km: 0,
      cached_distance_is_approx: false,
      items: [],
      route_segments: [],
    }));
    updateDayOptionSpy = vi.fn(async (optionId: string, label: string) => ({
      id: optionId,
      trip_day_id: 'day-1',
      sort_order: 0,
      label,
      summary_notes: null,
      cached_ground_distance_km: 0,
      cached_distance_is_approx: false,
      items: [],
      route_segments: [],
    }));

    await TestBed.configureTestingModule({
      imports: [DayOptionModalsComponent],
      providers: [
        {
          provide: TripilotApiService,
          useValue: {
            getTrip: async () => makeTripDetail(),
            addDayOption: addDayOptionSpy,
            updateDayOption: updateDayOptionSpy,
          },
        },
      ],
    }).compileComponents();

    TestBed.inject(I18nService).setLocale('en');
    const store = TestBed.inject(ItineraryStore);
    store.reset();
    await store.loadTrip('trip-1');
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('guards unsaved edits on both Create and Rename modals and closes cleanly on submit', async () => {
    const fixture = TestBed.createComponent(DayOptionModalsComponent);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;

    // 1) Create modal: untouched closes immediately on Cancel.
    fixture.componentInstance.openClone();
    fixture.detectChanges();
    (host.querySelector('.add-actions .pill-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(host.querySelector('.dirty-guard-dialog')).toBeNull();
    expect(host.querySelector('.modal-backdrop')).toBeNull();

    // Create modal: editing label triggers dirty guard on Cancel, Keep Editing dismisses, and submit closes cleanly.
    fixture.componentInstance.openClone();
    fixture.detectChanges();
    const cloneInput = host.querySelector<HTMLInputElement>('input[name="cloneLabel"]')!;
    cloneInput.value = 'Plan B · Rainy';
    cloneInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    (host.querySelector('.add-actions .pill-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(host.querySelector('.dirty-guard-dialog')).toBeTruthy();

    (host.querySelector('.dirty-keep-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(host.querySelector('.dirty-guard-dialog')).toBeNull();

    (host.querySelector('button[type="submit"]') as HTMLButtonElement).click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(addDayOptionSpy).toHaveBeenCalledWith('day-1', 'Plan B · Rainy');
    expect(host.querySelector('.modal-backdrop')).toBeNull();

    // 2) Rename modal: untouched closes immediately; edited triggers dirty guard on Cancel; submit closes cleanly.
    fixture.componentInstance.openRename('opt-1', 'Plan A');
    fixture.detectChanges();
    (host.querySelector('.add-actions .pill-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(host.querySelector('.dirty-guard-dialog')).toBeNull();
    expect(host.querySelector('.modal-backdrop')).toBeNull();

    fixture.componentInstance.openRename('opt-1', 'Plan A');
    fixture.detectChanges();
    const renameInput = host.querySelector<HTMLInputElement>('input[name="renameLabel"]')!;
    renameInput.value = 'Plan A · Sunny';
    renameInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    (host.querySelector('.add-actions .pill-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(host.querySelector('.dirty-guard-dialog')).toBeTruthy();

    (host.querySelector('.dirty-keep-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    (host.querySelector('button[type="submit"]') as HTMLButtonElement).click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(updateDayOptionSpy).toHaveBeenCalledWith('opt-1', 'Plan A · Sunny');
    expect(host.querySelector('.modal-backdrop')).toBeNull();
  });
});
