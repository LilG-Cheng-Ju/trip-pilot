import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { vi } from 'vitest';

import { TripilotApiService } from '../../core/api/tripilot-api.service';
import { provideTripilotDateAdapter } from '../../core/config/material-date-formats';
import { I18nService } from '../../core/i18n/i18n.service';
import { ChecklistItem, TripDetail } from '../../core/models/tripilot.models';
import { NAVER_MAP_OPENER, NaverMapOpener } from '../../core/services/navigation-preference.service';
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

function isoDayOffset(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

describe('TripBriefPageComponent', () => {
  let apiMock: Record<string, ReturnType<typeof vi.fn>>;
  let openNaverMock: ReturnType<typeof vi.fn<NaverMapOpener>>;
  let checklistFixture: ChecklistItem[];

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
    openNaverMock = vi.fn<NaverMapOpener>(() => () => {});
    checklistFixture = [initialTodo];

    apiMock = {
      getTrip: vi.fn().mockResolvedValue(makeBriefTrip()),
      listTrips: vi.fn().mockResolvedValue([]),
      getTripChecklist: vi.fn().mockImplementation(async () => ({
        trip_id: 'trip-brief-1',
        total_count: checklistFixture.length,
        done_count: 0,
        items: checklistFixture,
      })),
      deleteSavedChecklistList: vi.fn().mockResolvedValue(undefined),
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
        {
          provide: NAVER_MAP_OPENER,
          useValue: openNaverMock,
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

  async function openChecklistTab(): Promise<{
    fixture: ReturnType<typeof TestBed.createComponent<TripBriefPageComponent>>;
    host: HTMLElement;
  }> {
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
    return { fixture, host };
  }

  async function openLibraryModal(
    fixture: ReturnType<typeof TestBed.createComponent<TripBriefPageComponent>>,
    host: HTMLElement,
  ): Promise<void> {
    (host.querySelector('.hero-actions button.hero-load-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('keeps the quick-add submit and hero actions text-only without decorative icons', async () => {
    const { host } = await openChecklistTab();

    const addBtn = host.querySelector('button.add-submit-btn') as HTMLButtonElement;
    expect(addBtn.textContent?.trim()).toBe('Add');
    expect(addBtn.querySelector('.ms-icon')).toBeNull();

    const loadBtn = host.querySelector('button.hero-load-btn') as HTMLButtonElement;
    expect(loadBtn.textContent?.trim()).toBe('Import Lists');
    expect(loadBtn.querySelector('.ms-icon')).toBeNull();
    expect(host.querySelector('.ledger-hero')).not.toBeNull();
  });

  it('shows a single first-run prompt instead of the hero when the checklist is empty and surfaces STAY deadline alerts + Prep tab urgency dot (CL-BUG-02 / T-20)', async () => {
    checklistFixture = [];
    const urgentTrip = makeBriefTrip();
    urgentTrip.days[0].options[0].items[1].details = {
      confirmation_code: 'CONF778',
      free_cancellation_deadline: isoDayOffset(2),
    };
    apiMock['getTrip'].mockResolvedValueOnce(urgentTrip);

    const { host } = await openChecklistTab();

    expect(host.querySelector('.ledger-hero')).toBeNull();
    expect(host.querySelector('.ledger-body')).toBeNull();
    expect(host.querySelectorAll('.first-run').length).toBe(1);
    expect(host.querySelector('.first-run .text-link')).not.toBeNull();
    // Urgent STAY cancellation deadline renders above first-run and lights the Prep tab dot.
    expect(host.querySelector('.alerts-strip.alerts-strip--empty')?.textContent).toContain(
      'Asakusa View Hotel',
    );
    expect(host.querySelector('.brief-view-tabs .tab-urgent-dot')).not.toBeNull();
  });

  it('keeps the inline row editor open with the user draft intact when PATCH fails with 409 Conflict (CL-BUG-03 / T-33)', async () => {
    checklistFixture = [
      initialTodo,
      { ...initialTodo, id: 'ck-2', title: 'Reserve Pocket Wi-Fi', sort_order: 1 },
    ];
    apiMock['updateChecklistItem']
      .mockRejectedValueOnce(new Error('An item with the same title already exists in this group.'))
      .mockImplementationOnce(async (id: string, payload: Record<string, unknown>) => ({
        ...initialTodo,
        id,
        ...payload,
      }));

    const { fixture, host } = await openChecklistTab();

    const menuTrigger = host.querySelector('app-itinerary-card-menu button.icon-btn') as HTMLButtonElement;
    menuTrigger.click();
    fixture.detectChanges();
    const editMenuItems = document.querySelectorAll('.action-menu button[role="menuitem"]');
    (editMenuItems[0] as HTMLButtonElement).click();
    fixture.detectChanges();

    const editInput = host.querySelector('input.edit-input') as HTMLInputElement;
    expect(editInput).not.toBeNull();
    editInput.value = 'Reserve Pocket Wi-Fi';
    editInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    (host.querySelector('button.edit-save-btn') as HTMLButtonElement).click();
    await fixture.whenStable();
    fixture.detectChanges();

    // Editor remains open with draft intact and top error banner visible.
    const stillOpenInput = host.querySelector('input.edit-input') as HTMLInputElement;
    expect(stillOpenInput).not.toBeNull();
    expect(stillOpenInput.value).toBe('Reserve Pocket Wi-Fi');
    expect(host.querySelector('.error-banner')?.textContent).toContain('same title');

    // Fixing the title and saving again closes the editor cleanly.
    stillOpenInput.value = 'Buy Keisei Skyliner round-trip';
    stillOpenInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    (host.querySelector('button.edit-save-btn') as HTMLButtonElement).click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(host.querySelector('input.edit-input')).toBeNull();
    expect(host.textContent).toContain('Buy Keisei Skyliner round-trip');
  });

  it('distinguishes due-today (amber) from overdue (red) badges', async () => {
    checklistFixture = [
      { ...initialTodo, id: 'ck-late', title: 'Renew passport', due_date: isoDayOffset(-2) },
      { ...initialTodo, id: 'ck-now', title: 'Print visa', due_date: isoDayOffset(0) },
    ];
    const { host } = await openChecklistTab();

    const rows = Array.from(host.querySelectorAll('.check-row'));
    const lateRow = rows.find((row) => row.textContent?.includes('Renew passport'));
    const todayRow = rows.find((row) => row.textContent?.includes('Print visa'));

    const latePill = lateRow?.querySelector('.due-pill') as HTMLElement;
    expect(latePill.classList.contains('overdue')).toBe(true);
    expect(latePill.textContent).toContain('Overdue');

    const todayPill = todayRow?.querySelector('.due-pill') as HTMLElement;
    expect(todayPill.classList.contains('today')).toBe(true);
    expect(todayPill.classList.contains('overdue')).toBe(false);
    expect(todayPill.textContent).toContain('Due today');
  });

  it('shows the selected count on the sticky import action', async () => {
    const { fixture, host } = await openChecklistTab();
    await openLibraryModal(fixture, host);

    const importBtn = host.querySelector(
      'app-checklist-library-modal .modal-actions button.btn-primary',
    ) as HTMLButtonElement;
    expect(importBtn.textContent?.trim()).toBe('Import');
    expect(importBtn.disabled).toBe(true);

    const checkboxes = host.querySelectorAll('app-checklist-library-modal input[type="checkbox"]');
    (checkboxes[0] as HTMLInputElement).click();
    (checkboxes[1] as HTMLInputElement).click();
    fixture.detectChanges();

    expect(importBtn.textContent?.trim()).toBe('Import (2)');
    expect(importBtn.disabled).toBe(false);
  });

  it('requires an inline confirmation before deleting a saved list', async () => {
    const { fixture, host } = await openChecklistTab();
    await openLibraryModal(fixture, host);

    const menuTrigger = host.querySelector(
      'app-checklist-library-modal app-itinerary-card-menu button.icon-btn',
    ) as HTMLButtonElement;
    menuTrigger.click();
    fixture.detectChanges();
    const menuItems = document.querySelectorAll('.action-menu button[role="menuitem"]');
    expect(menuItems.length).toBe(2);
    (menuItems[1] as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(apiMock['deleteSavedChecklistList']).not.toHaveBeenCalled();
    expect(host.querySelector('.confirm-text')?.textContent).toContain('Camera Gear');

    // Cancel restores the row without deleting anything.
    (host.querySelector('.confirm-actions .inline-btn:not(.danger)') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(host.querySelector('.confirm-text')).toBeNull();
    expect(apiMock['deleteSavedChecklistList']).not.toHaveBeenCalled();

    (host.querySelector('app-checklist-library-modal app-itinerary-card-menu button.icon-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    (document.querySelectorAll('.action-menu button[role="menuitem"]')[1] as HTMLButtonElement).click();
    fixture.detectChanges();
    (host.querySelector('.confirm-actions .inline-btn.danger') as HTMLButtonElement).click();
    await fixture.whenStable();

    expect(apiMock['deleteSavedChecklistList']).toHaveBeenCalledWith('list-1');
  });

  it('clears the quick-add draft only after the item is created', async () => {
    const { fixture, host } = await openChecklistTab();

    const quickInput = host.querySelector('input.quick-input') as HTMLInputElement;
    quickInput.value = 'Pick up JR Pass';
    quickInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    (host.querySelector('form.quick-add-form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(apiMock['createChecklistItem']).toHaveBeenCalled();
    expect(quickInput.value).toBe('');
  });

  it('keeps the quick-add draft when creating the item fails', async () => {
    apiMock['createChecklistItem'].mockRejectedValueOnce(new Error('boom'));
    const { fixture, host } = await openChecklistTab();

    const quickInput = host.querySelector('input.quick-input') as HTMLInputElement;
    quickInput.value = 'Pick up JR Pass';
    quickInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    (host.querySelector('form.quick-add-form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(quickInput.value).toBe('Pick up JR Pass');
  });

  it('navigates Summary/Prep tabs with ArrowRight/ArrowLeft and updates roving tabindex', async () => {
    const fixture = TestBed.createComponent(TripBriefPageComponent);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const tablist = host.querySelector('.brief-view-tabs[role="tablist"]') as HTMLElement;
    const tabs = () => Array.from(tablist.querySelectorAll<HTMLButtonElement>('[role="tab"]'));

    expect(tabs().map((t) => t.getAttribute('tabindex'))).toEqual(['0', '-1']);
    tabs()[0].focus();
    tablist.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges();

    expect(tabs()[1].getAttribute('aria-selected')).toBe('true');
    expect(tabs().map((t) => t.getAttribute('tabindex'))).toEqual(['-1', '0']);

    tablist.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    fixture.detectChanges();
    expect(tabs()[0].getAttribute('aria-selected')).toBe('true');
  });

  it('renders Split Pill and Naver Map button for Korea stays and opens the showcard modal', async () => {
    const krTrip = makeBriefTrip();
    krTrip.country_codes = ['KR'];
    krTrip.days[0].options[0].items = [
      {
        id: 'stay-kr',
        day_option_id: 'opt-1',
        sort_order: 0,
        choice_group_id: null,
        is_selected: true,
        type: 'STAY',
        title: 'Sota Suite Seomyeon',
        address: 'Busan, Korea',
        latitude: 35.1578,
        longitude: 129.0591,
        google_maps_url: null,
        start_time: '15:00',
        end_time: null,
        timezone: null,
        notes: null,
        details: {
          local_name: '소타스위트 서면',
          confirmation_code: 'KR-5512',
        },
      },
    ];
    apiMock['getTrip'].mockResolvedValueOnce(krTrip);

    const fixture = TestBed.createComponent(TripBriefPageComponent);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const navBtn = host.querySelector('button.dossier-action') as HTMLButtonElement;
    expect(navBtn).toBeTruthy();
    expect(navBtn.getAttribute('aria-label')).toBe('Navigate with Naver Map');
    expect(host.querySelector('a.dossier-action')).toBeNull();

    navBtn.click();
    expect(openNaverMock).toHaveBeenCalledTimes(1);

    const pillMain = host.querySelector('.local-name-pill .local-pill-main') as HTMLButtonElement;
    expect(pillMain).toBeTruthy();
    pillMain.click();
    fixture.detectChanges();
    await fixture.whenStable();

    const dialog = host.querySelector('app-local-name-card-modal [role="dialog"]') as HTMLElement;
    expect(dialog).toBeTruthy();
    expect(dialog.textContent).toContain('소타스위트 서면');
    expect(dialog.textContent).toContain('KR-5512');

    const closeBtn = dialog.querySelector('button.showcard-close-btn') as HTMLButtonElement;
    closeBtn.click();
    fixture.detectChanges();
    expect(host.querySelector('app-local-name-card-modal [role="dialog"]')).toBeNull();
  });
});
