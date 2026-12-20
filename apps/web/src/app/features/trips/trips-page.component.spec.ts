import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MatSelect, MatSelectChange } from '@angular/material/select';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';

import { TripilotApiService } from '../../core/api/tripilot-api.service';
import { provideTripilotDateAdapter } from '../../core/config/material-date-formats';
import { I18nService } from '../../core/i18n/i18n.service';
import { TripDetail } from '../../core/models/tripilot.models';
import { NetworkStatusService } from '../../core/network/network-status.service';
import { AuthStore } from '../../state/auth.store';
import { TripStore } from '../../state/trip.store';
import { TripsPageComponent } from './trips-page.component';

function makeTripDetail(overrides?: Partial<TripDetail>): TripDetail {
  return {
    id: 'trip-1',
    title: 'Tokyo Spring',
    destination_summary: 'Tokyo & Hakone',
    country_codes: ['JP'],
    start_date: '2026-04-01',
    end_date: '2026-04-05',
    default_currency: 'JPY',
    cover_image_url: null,
    status: 'PLANNING',
    created_at: '2026-03-01T00:00:00Z',
    updated_at: '2026-03-01T00:00:00Z',
    notes: 'Cherry blossom pass',
    days: [],
    ...overrides,
  };
}

describe('TripsPageComponent', () => {
  let updatePayloads: Array<{ tripId: string; payload: Record<string, unknown> }>;
  let deletedTripIds: string[];
  let shouldFailUpdateTrip: boolean;

  beforeEach(async () => {
    localStorage.clear();
    updatePayloads = [];
    deletedTripIds = [];
    shouldFailUpdateTrip = false;

    await TestBed.configureTestingModule({
      imports: [TripsPageComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideTripilotDateAdapter(),
        {
          provide: TripilotApiService,
          useValue: {
            getMe: async () => ({
              id: 'user-1',
              email: 'dev@tripilot.app',
              display_name: 'Traveler',
              home_country_code: 'TW',
              home_currency: 'TWD',
              created_at: '2026-01-01T00:00:00Z',
            }),
            updateMe: async (payload: Record<string, unknown>) => ({
              id: 'user-1',
              email: 'dev@tripilot.app',
              display_name: 'Traveler',
              home_country_code: String(payload['home_country_code'] ?? 'TW'),
              home_currency: String(payload['home_currency'] ?? 'TWD'),
              created_at: '2026-01-01T00:00:00Z',
            }),
            listTrips: async () => [makeTripDetail()],
            getTrip: async () => makeTripDetail(),
            updateTrip: async (tripId: string, payload: Record<string, unknown>) => {
              updatePayloads.push({ tripId, payload });
              if (shouldFailUpdateTrip) {
                throw new Error('Status toggle failed');
              }
              return makeTripDetail(payload as Partial<TripDetail>);
            },
            deleteTrip: async (tripId: string) => {
              deletedTripIds.push(tripId);
            },
          },
        },
      ],
    }).compileComponents();

    TestBed.inject(I18nService).setLocale('en');
    TestBed.inject(TripStore).reset();
    TestBed.inject(AuthStore).reset();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('uses localized placeholders, exposes all 17 currencies, edits trips, and confirms deletion', async () => {
    const fixture = TestBed.createComponent(TripsPageComponent);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;

    // Open Create Trip modal and verify localized EN placeholders + 17 currencies.
    const newTripBtn = host.querySelector('.page-header .btn-primary') as HTMLButtonElement;
    newTripBtn.click();
    fixture.detectChanges();
    await fixture.whenStable();

    const titleInput = host.querySelector('input[name="title"]') as HTMLInputElement;
    expect(titleInput.placeholder).toBe('e.g. 10 Days in Czechia & Austria');
    const currencySelect = fixture.debugElement.query(
      By.css('mat-select[name="currency"]'),
    ).componentInstance as MatSelect;
    expect(currencySelect.options.length).toBe(17);

    // Close Create modal and open Edit modal for existing trip.
    const cancelBtn = host.querySelector('app-modal .btn-ghost') as HTMLButtonElement;
    cancelBtn.click();
    fixture.detectChanges();

    const editBtn = host.querySelector('.card-icon-btn[aria-label="Edit Trip"]') as HTMLButtonElement;
    editBtn.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    expect((host.querySelector('input[name="title"]') as HTMLInputElement).value).toBe(
      'Tokyo Spring',
    );
    expect((host.querySelector('textarea[name="notes"]') as HTMLTextAreaElement).value).toBe(
      'Cherry blossom pass',
    );

    const editTitle = host.querySelector('input[name="title"]') as HTMLInputElement;
    editTitle.value = 'Tokyo & Kamakura';
    editTitle.dispatchEvent(new Event('input'));
    const editStart = host.querySelector('input[name="startDate"]') as HTMLInputElement;
    editStart.value = '2026-04-02';
    editStart.dispatchEvent(new Event('input'));
    const editStatus = fixture.debugElement.query(
      By.css('mat-select[name="status"]'),
    ).componentInstance as MatSelect;
    editStatus.selectionChange.emit(new MatSelectChange(editStatus, 'ACTIVE'));
    fixture.detectChanges();

    const saveBtn = host.querySelector('app-modal button[type="submit"]') as HTMLButtonElement;
    saveBtn.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(updatePayloads).toHaveLength(1);
    expect(updatePayloads[0]).toEqual({
      tripId: 'trip-1',
      payload: expect.objectContaining({
        title: 'Tokyo & Kamakura',
        start_date: '2026-04-02',
        status: 'ACTIVE',
        default_currency: 'JPY',
        notes: 'Cherry blossom pass',
      }),
    });

    // Trigger Delete Trip confirm modal.
    const deleteBtn = host.querySelector('.card-icon-btn[aria-label="Delete"]') as HTMLButtonElement;
    deleteBtn.click();
    fixture.detectChanges();
    await fixture.whenStable();

    const confirmBtn = host.querySelector('app-confirm-modal .btn-danger') as HTMLButtonElement;
    expect(confirmBtn).toBeTruthy();
    confirmBtn.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();

    expect(deletedTripIds).toEqual(['trip-1']);
  });

  it('renders de-boxed metadata, Brief/Expenses links without duplicate Itinerary pill, and opens trip on card click/Enter', async () => {
    const fixture = TestBed.createComponent(TripsPageComponent);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const card = host.querySelector('.trip-card') as HTMLElement;
    expect(card).toBeTruthy();
    expect(card.querySelector('.card-meta-line')?.textContent).toContain('Japan');
    expect(card.querySelector('.card-meta-line')?.textContent).toContain('5 days');
    expect(card.querySelector('.country-badge')).toBeNull();
    expect(card.querySelector('.days-badge')).toBeNull();

    const quickGroup = card.querySelector('.card-actions > .card-quick-actions') as HTMLElement;
    const utilGroup = card.querySelector('.card-actions > .card-util-actions') as HTMLElement;
    expect(quickGroup).toBeTruthy();
    expect(utilGroup).toBeTruthy();

    const ghostLinks = Array.from(quickGroup.querySelectorAll('a.card-ghost-action')).map(
      (el) => ({
        text: el.textContent?.trim(),
        href: el.getAttribute('href'),
      }),
    );
    expect(ghostLinks).toEqual([
      { text: expect.stringContaining('Brief'), href: '/trips/trip-1/brief' },
      { text: expect.stringContaining('Expenses'), href: '/trips/trip-1/expenses' },
    ]);
    const completeBtn = quickGroup.querySelector('button.card-ghost-action') as HTMLButtonElement;
    expect(completeBtn.textContent).toContain('Complete');
    expect(utilGroup.querySelectorAll('.card-icon-btn').length).toBe(2);

    const router = TestBed.inject(Router);
    const navCalls: unknown[] = [];
    const origNavigate = router.navigate.bind(router);
    router.navigate = (commands: unknown[]) => {
      navCalls.push(commands);
      return Promise.resolve(true);
    };

    try {
      card.click();
      card.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      expect(navCalls).toEqual([['/trips', 'trip-1'], ['/trips', 'trip-1']]);

      // Clicking action icon buttons inside the card must not bubble to card navigation.
      navCalls.length = 0;
      const editBtn = card.querySelector('.card-icon-btn[aria-label="Edit Trip"]') as HTMLButtonElement;
      editBtn.click();
      expect(navCalls).toEqual([]);
    } finally {
      router.navigate = origNavigate;
    }
  });

  it('disables write actions offline, avoids JP home-country conflict on create, and supports keyboard country picker', async () => {
    const network = TestBed.inject(NetworkStatusService);
    const authStore = TestBed.inject(AuthStore);
    const fixture = TestBed.createComponent(TripsPageComponent);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();

    // Simulate a resident of Japan and verify offline write guards first.
    await authStore.updateProfile({ home_country_code: 'JP', home_currency: 'JPY' });
    network.isOnline.set(false);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('h1.page-title')?.textContent?.trim()).toBe('My Trips');

    // Verify WAI-ARIA arrow-key navigation across Upcoming / Completed tabs.
    const tablist = host.querySelector('[role="tablist"]') as HTMLElement;
    const tabs = Array.from(tablist.querySelectorAll('[role="tab"]')) as HTMLButtonElement[];
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    tabs[0].focus();
    tablist.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges();
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');
    tablist.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    fixture.detectChanges();
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');

    const newTripBtn = host.querySelector('.page-header .btn-primary') as HTMLButtonElement;
    const editBtn = host.querySelector('.card-icon-btn[aria-label="Edit Trip"]') as HTMLButtonElement;
    expect(newTripBtn.disabled).toBe(true);
    expect(editBtn.disabled).toBe(true);
    expect(newTripBtn.hasAttribute('title')).toBe(false);
    expect(editBtn.hasAttribute('title')).toBe(false);
    expect(host.querySelector('.offline-notice[role="status"]')?.textContent).toContain('Offline');

    // Go back online: Create Trip defaults to TW + TWD instead of contradicting JP home country.
    network.isOnline.set(true);
    fixture.detectChanges();
    expect(newTripBtn.disabled).toBe(false);

    newTripBtn.click();
    fixture.detectChanges();
    await fixture.whenStable();

    const combobox = host.querySelector('app-country-picker [role="combobox"]') as HTMLElement;
    expect(combobox.textContent).toContain('Taiwan (TW)');
    const currencySelect = fixture.debugElement.query(
      By.css('mat-select[name="currency"]'),
    ).componentInstance as MatSelect;
    expect(currencySelect.value).toBe('TWD');

    // Verify keyboard combobox navigation on AppCountryPickerComponent.
    expect(combobox.getAttribute('aria-expanded')).toBe('false');
    combobox.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    fixture.detectChanges();
    expect(combobox.getAttribute('aria-expanded')).toBe('true');

    const searchInput = document.querySelector('.options-list')
      ? (document.querySelector('.search-box input') as HTMLInputElement)
      : (host.querySelector('app-country-picker .search-box input') as HTMLInputElement);
    searchInput.value = 'KR';
    searchInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    searchInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    fixture.detectChanges();

    expect(combobox.textContent).toContain('South Korea (KR)');
  });

  it('toggles Complete / Undo Complete status cleanly and surfaces API errors without unhandled rejections (TI-BUG-02)', async () => {
    const fixture = TestBed.createComponent(TripsPageComponent);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;

    // 1. Failing Complete button click surfaces error banner without unhandled rejection.
    shouldFailUpdateTrip = true;
    const completeBtn = host.querySelector(
      '.card-quick-actions button.card-ghost-action',
    ) as HTMLButtonElement;
    completeBtn.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(host.querySelector('.error-banner')?.textContent).toContain('Status toggle failed');

    // 2. Succeeding Complete button moves trip to Completed tab, and Undo Complete restores it.
    shouldFailUpdateTrip = false;
    completeBtn.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    const tabs = Array.from(host.querySelectorAll('[role="tab"]')) as HTMLButtonElement[];
    tabs[1].click();
    fixture.detectChanges();

    const undoBtn = host.querySelector(
      '.card-quick-actions button.card-ghost-action.alert',
    ) as HTMLButtonElement;
    expect(undoBtn?.textContent).toContain('Reopen');
    undoBtn.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(updatePayloads.map((p) => p.payload)).toEqual([
      { status: 'COMPLETED' },
      { status: 'COMPLETED' },
      { status: 'PLANNING' },
    ]);
  });
});
