import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { vi } from 'vitest';

import { TripilotApiService } from '../../core/api/tripilot-api.service';
import { provideTripilotDateAdapter } from '../../core/config/material-date-formats';
import { I18nService } from '../../core/i18n/i18n.service';
import { ChecklistItem, TripDetail } from '../../core/models/tripilot.models';
import { ChecklistStore } from '../../state/checklist.store';
import { ItineraryStore } from '../../state/itinerary.store';
import { TripStore } from '../../state/trip.store';
import { TripBriefPageComponent } from './trip-brief-page.component';

function makeBriefTrip(): TripDetail {
  return {
    id: 'trip-brief-1',
    title: 'Tokyo Solo',
    destination_summary: 'Tokyo & Kawazu',
    country_codes: ['JP'],
    start_date: '2026-03-01',
    end_date: '2026-03-03',
    default_currency: 'JPY',
    cover_image_url: null,
    status: 'PLANNING',
    created_at: '2026-02-01T00:00:00Z',
    updated_at: '2026-02-01T00:00:00Z',
    notes: null,
    days: [
      {
        id: 'day-1',
        trip_id: 'trip-brief-1',
        day_index: 1,
        date: '2026-03-01',
        title: 'Arrival',
        notes: null,
        active_option_id: 'opt-1',
        options: [
          {
            id: 'opt-1',
            trip_day_id: 'day-1',
            label: 'Plan A',
            sort_order: 0,
            summary_notes: null,
            cached_ground_distance_km: 0,
            cached_distance_is_approx: false,
            route_segments: [],
            items: [
              {
                id: 'flt-1',
                day_option_id: 'opt-1',
                sort_order: 0,
                choice_group_id: null,
                is_selected: true,
                type: 'FLIGHT',
                title: 'JX802',
                address: null,
                latitude: null,
                longitude: null,
                google_maps_url: null,
                start_time: '08:30',
                end_time: '12:45',
                timezone: null,
                notes: null,
                details: {
                  origin_iata: 'TPE',
                  dest_iata: 'NRT',
                  flight_number: 'JX802',
                  booking_ref: 'BR9912',
                },
              },
              {
                id: 'stay-1',
                day_option_id: 'opt-1',
                sort_order: 1,
                choice_group_id: null,
                is_selected: true,
                type: 'STAY',
                title: 'Asakusa View Hotel',
                address: 'Tokyo',
                latitude: null,
                longitude: null,
                google_maps_url: null,
                start_time: '15:00',
                end_time: null,
                timezone: null,
                notes: null,
                details: {
                  confirmation_code: 'CONF778',
                  free_cancellation_deadline: '2026-02-26',
                },
              },
            ],
          },
        ],
      },
    ],
  };
}

describe('TripBriefPageComponent', () => {
  let apiMock: Record<string, ReturnType<typeof vi.fn>>;

  const initialTodo: ChecklistItem = {
    id: 'ck-1',
    trip_id: 'trip-brief-1',
    group: 'TODO',
    title: 'Buy Skyliner ticket',
    due_date: '2026-02-25',
    is_done: false,
    notes: null,
    sort_order: 0,
    created_at: '2026-02-01T00:00:00Z',
    updated_at: '2026-02-01T00:00:00Z',
  };

  beforeEach(async () => {
    localStorage.clear();

    apiMock = {
      getTrip: vi.fn().mockResolvedValue(makeBriefTrip()),
      listTrips: vi.fn().mockResolvedValue([]),
      getTripChecklist: vi.fn().mockResolvedValue({
        trip_id: 'trip-brief-1',
        total_count: 1,
        done_count: 0,
        items: [initialTodo],
      }),
      createChecklistItem: vi.fn().mockImplementation(async (_tripId, payload) => ({
        id: 'ck-2',
        trip_id: 'trip-brief-1',
        group: payload.group,
        title: payload.title,
        due_date: payload.due_date ?? null,
        is_done: false,
        notes: null,
        sort_order: 1,
        created_at: '2026-02-01T00:01:00Z',
        updated_at: '2026-02-01T00:01:00Z',
      })),
      updateChecklistItem: vi.fn().mockImplementation(async (id, payload) => ({
        ...initialTodo,
        id,
        ...payload,
      })),
      deleteChecklistItem: vi.fn().mockResolvedValue(undefined),
      listChecklistPresets: vi.fn().mockResolvedValue([
        {
          id: 'essentials',
          name: 'Travel Essentials',
          description: 'Chargers and basics',
          items: [{ title: 'Power bank', group: 'PACKING' }],
        },
      ]),
      listSavedChecklistLists: vi.fn().mockResolvedValue([
        {
          id: 'list-1',
          name: 'Camera Gear',
          items: [{ title: 'SD Cards', group: 'PACKING' }],
          created_at: '2026-02-01T00:00:00Z',
          updated_at: '2026-02-01T00:00:00Z',
        },
      ]),
      importChecklist: vi.fn().mockResolvedValue({
        added_count: 2,
        skipped_duplicates: 0,
        added_items: [
          {
            id: 'ck-imp-1',
            trip_id: 'trip-brief-1',
            group: 'PACKING',
            title: 'Power bank',
            due_date: null,
            is_done: false,
            notes: null,
            sort_order: 2,
            created_at: '2026-02-01T00:02:00Z',
            updated_at: '2026-02-01T00:02:00Z',
          },
        ],
      }),
    };

    await TestBed.configureTestingModule({
      imports: [TripBriefPageComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideTripilotDateAdapter(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: convertToParamMap({ tripId: 'trip-brief-1' }) },
          },
        },
        {
          provide: TripilotApiService,
          useValue: apiMock,
        },
      ],
    }).compileComponents();

    TestBed.inject(I18nService).setLocale('en');
    TestBed.inject(ItineraryStore).reset();
    TestBed.inject(ChecklistStore).reset();
    TestBed.inject(TripStore).reset();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('renders editorial hairline dossier sections without icon boxes or nested brief cards', async () => {
    const fixture = TestBed.createComponent(TripBriefPageComponent);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelectorAll('.brief-section').length).toBe(4);
    expect(host.querySelector('.section-ico')).toBeNull();
    expect(host.querySelector('.count-badge')).toBeNull();
    expect(host.querySelector('.brief-card')).toBeNull();
    expect(host.querySelector('.dossier-row')).not.toBeNull();
    expect(host.textContent).toContain('Asakusa View Hotel');
    expect(host.textContent).toContain('CONF778');
    expect(host.textContent).toContain('BR9912');
  });

  it('switches to Prep Checklist tab, creates and toggles items, and imports saved lists', async () => {
    const fixture = TestBed.createComponent(TripBriefPageComponent);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const tabBtns = host.querySelectorAll('.brief-view-tabs button.seg-btn');
    expect(tabBtns.length).toBe(2);
    (tabBtns[1] as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();

    // Hotel free cancellation deadline is surfaced automatically alongside checklist tasks.
    expect(host.textContent).toContain('Asakusa View Hotel');
    expect(host.textContent).toContain('Buy Skyliner ticket');

    // Toggle item done optimistically.
    const checkbox = host.querySelector('button.check-box') as HTMLButtonElement;
    checkbox.click();
    await fixture.whenStable();
    expect(apiMock['updateChecklistItem']).toHaveBeenCalledWith('ck-1', { is_done: true });

    // Quick-add a new item.
    const quickInput = host.querySelector('input.quick-input') as HTMLInputElement;
    quickInput.value = 'Pick up JR Pass';
    quickInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    const form = host.querySelector('form.quick-add-form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(apiMock['createChecklistItem']).toHaveBeenCalledWith('trip-brief-1', {
      title: 'Pick up JR Pass',
      group: 'TODO',
      due_date: null,
    });

    // Open Load Lists modal and import selected preset + personal saved list.
    const loadBtn = host.querySelector('.hero-actions button.hero-load-btn') as HTMLButtonElement;
    loadBtn.click();
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await fixture.whenStable();
    fixture.detectChanges();

    const checkboxes = host.querySelectorAll('app-checklist-library-modal input[type="checkbox"]');
    expect(checkboxes.length).toBe(2);
    (checkboxes[0] as HTMLInputElement).click();
    (checkboxes[1] as HTMLInputElement).click();
    fixture.detectChanges();

    const importBtn = host.querySelector(
      'app-checklist-library-modal .modal-actions button.btn-primary',
    ) as HTMLButtonElement;
    importBtn.click();
    await fixture.whenStable();

    expect(apiMock['importChecklist']).toHaveBeenCalledWith('trip-brief-1', {
      preset_ids: ['essentials'],
      saved_list_ids: ['list-1'],
      source_trip_id: null,
      lang: 'en',
    });
  });

  it('edits and deletes checklist items via the 3-dot row menu', async () => {
    const fixture = TestBed.createComponent(TripBriefPageComponent);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const tabBtns = host.querySelectorAll('.brief-view-tabs button.seg-btn');
    (tabBtns[1] as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(host.querySelector('.row-actions')).toBeNull();
    const menuTrigger = host.querySelector('app-itinerary-card-menu button.icon-btn') as HTMLButtonElement;
    expect(menuTrigger).not.toBeNull();

    // Open 3-dot overflow menu and choose Edit.
    menuTrigger.click();
    fixture.detectChanges();
    const editMenuItems = document.querySelectorAll('.action-menu button[role="menuitem"]');
    expect(editMenuItems.length).toBe(2);
    (editMenuItems[0] as HTMLButtonElement).click();
    fixture.detectChanges();

    const editInput = host.querySelector('input.edit-input') as HTMLInputElement;
    expect(editInput).not.toBeNull();
    editInput.value = 'Reserve Narita Express';
    editInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const saveBtn = host.querySelector('button.edit-save-btn') as HTMLButtonElement;
    saveBtn.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(apiMock['updateChecklistItem']).toHaveBeenCalledWith('ck-1', {
      title: 'Reserve Narita Express',
      due_date: '2026-02-25',
    });

    // Re-open 3-dot menu and choose Delete.
    const nextTrigger = host.querySelector('app-itinerary-card-menu button.icon-btn') as HTMLButtonElement;
    nextTrigger.click();
    fixture.detectChanges();
    const deleteMenuItems = document.querySelectorAll('.action-menu button[role="menuitem"]');
    expect(deleteMenuItems.length).toBe(2);
    (deleteMenuItems[1] as HTMLButtonElement).click();
    await fixture.whenStable();

    expect(apiMock['deleteChecklistItem']).toHaveBeenCalledWith('ck-1');
  });
});
