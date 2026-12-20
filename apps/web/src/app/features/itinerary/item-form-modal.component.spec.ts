import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_FORM_FIELD_DEFAULT_OPTIONS } from '@angular/material/form-field';
import { MatSelect, MatSelectChange } from '@angular/material/select';
import { By } from '@angular/platform-browser';
import { vi } from 'vitest';

import { TripilotApiService } from '../../core/api/tripilot-api.service';
import { provideTripilotDateAdapter } from '../../core/config/material-date-formats';
import { I18nService } from '../../core/i18n/i18n.service';
import { ItineraryItem, PlaceCandidate } from '../../core/models/tripilot.models';
import { ItemFormModalComponent, ItemFormSubmitEvent } from './item-form-modal.component';

function getDialogHeadingText(host: HTMLElement): string | undefined {
  const labelledBy = host.querySelector('[role="dialog"]')?.getAttribute('aria-labelledby');
  if (!labelledBy) {
    return undefined;
  }
  return host.querySelector(`[id="${labelledBy}"]`)?.textContent?.trim();
}

describe('ItemFormModalComponent', () => {
  let resolvePlaceUrlSpy: ReturnType<typeof vi.fn>;
  let searchPlacesSpy: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    localStorage.clear();
    const resolvedCandidate: PlaceCandidate = {
      name: 'Senso-ji Temple',
      address: '2-3-1 Asakusa, Taito',
      latitude: 35.7148,
      longitude: 139.7967,
      google_maps_url: 'https://maps.google.com/?q=35.7148,139.7967',
      provider: 'url_resolve',
    };
    resolvePlaceUrlSpy = vi.fn(async () => resolvedCandidate);
    searchPlacesSpy = vi.fn(async () => [resolvedCandidate]);

    await TestBed.configureTestingModule({
      imports: [ItemFormModalComponent],
      providers: [
        provideTripilotDateAdapter(),
        {
          provide: MAT_FORM_FIELD_DEFAULT_OPTIONS,
          useValue: { appearance: 'outline', subscriptSizing: 'dynamic' },
        },
        {
          provide: TripilotApiService,
          useValue: {
            resolvePlaceUrl: resolvePlaceUrlSpy,
            searchPlaces: searchPlacesSpy,
            resolveLinkTitle: async () => ({ title: 'Ticket PDF' }),
          },
        },
      ],
    }).compileComponents();

    TestBed.inject(I18nService).setLocale('en');
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('displays typed modal title and allows switching type without losing draft title', () => {
    const fixture: ComponentFixture<ItemFormModalComponent> =
      TestBed.createComponent(ItemFormModalComponent);
    fixture.componentRef.setInput('open', true);
    fixture.componentRef.setInput('initialType', 'SPOT');
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(getDialogHeadingText(host)).toBe('Add Spot');

    const titleInput = host.querySelector<HTMLInputElement>('input[name="itemTitle"]')!;
    titleInput.value = 'Kawaguchiko Station';
    titleInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const switchBtn = host.querySelector<HTMLButtonElement>('.type-switch-btn')!;
    switchBtn.click();
    fixture.detectChanges();

    const matSelect = fixture.debugElement.query(By.directive(MatSelect))
      .componentInstance as MatSelect;
    matSelect.selectionChange.emit(new MatSelectChange(matSelect, 'STAY'));
    fixture.detectChanges();

    expect(getDialogHeadingText(host)).toBe('Add Stay');
    expect(host.querySelector<HTMLInputElement>('input[name="itemTitle"]')?.value).toBe(
      'Kawaguchiko Station',
    );
  });

  it('auto-resolves a pasted Google Maps short URL without clicking Resolve', async () => {
    const fixture = TestBed.createComponent(ItemFormModalComponent);
    fixture.componentRef.setInput('open', true);
    fixture.componentRef.setInput('initialType', 'FOOD');
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const placeInput = host.querySelector<HTMLInputElement>('input[name="placeQuery"]')!;
    placeInput.value = 'https://maps.app.goo.gl/abc123';
    placeInput.dispatchEvent(new Event('input'));

    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(resolvePlaceUrlSpy).toHaveBeenCalledWith('https://maps.app.goo.gl/abc123');
    expect(host.querySelector('.pinned-badge')?.textContent).toContain('Senso-ji Temple');
    expect(host.querySelector<HTMLInputElement>('input[name="itemTitle"]')?.value).toBe(
      'Senso-ji Temple',
    );
  });

  it('emits addAnother on Save & Add Another and resets form while carrying end time forward', () => {
    const fixture = TestBed.createComponent(ItemFormModalComponent);
    fixture.componentRef.setInput('open', true);
    fixture.componentRef.setInput('initialType', 'FOOD');
    fixture.detectChanges();

    const emitted: ItemFormSubmitEvent[] = [];
    fixture.componentInstance.saved.subscribe((ev) => emitted.push(ev));

    const host = fixture.nativeElement as HTMLElement;
    const titleInput = host.querySelector<HTMLInputElement>('input[name="itemTitle"]')!;
    titleInput.value = 'Ichiran Ramen';
    titleInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const addAnotherBtn = host.querySelector<HTMLButtonElement>('.add-another-btn')!;
    addAnotherBtn.click();
    fixture.detectChanges();

    expect(emitted).toHaveLength(1);
    expect(emitted[0].addAnother).toBe(true);
    expect(emitted[0].payload.type).toBe('FOOD');
    expect(emitted[0].payload.title).toBe('Ichiran Ramen');

    fixture.componentInstance.resetForNext('Ichiran Ramen', '13:30');
    fixture.detectChanges();

    expect(host.querySelector('.added-banner')?.textContent).toContain('Added "Ichiran Ramen"');
    expect(host.querySelector<HTMLInputElement>('input[name="itemTitle"]')?.value).toBe('');
    expect(getDialogHeadingText(host)).toBe('Add Food & Drink');
    const timeInputs = host.querySelectorAll<HTMLInputElement>('app-time-input input');
    expect(timeInputs[0]?.value).toBe('13:30');
    expect(timeInputs[1]?.value ?? '').toBe('');
  });

  it('guards unsaved edits with discard confirmation and clears dirty state on submit or resetForNext', () => {
    const fixture = TestBed.createComponent(ItemFormModalComponent);
    fixture.componentRef.setInput('open', true);
    fixture.componentRef.setInput('initialType', 'SPOT');
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    let closedCount = 0;
    fixture.componentInstance.closed.subscribe(() => {
      closedCount += 1;
    });

    // Closing cleanly never prompts discard.
    (host.querySelector('.actions .pill-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(host.querySelector('.dirty-guard-dialog')).toBeNull();
    expect(closedCount).toBe(1);

    // Editing title marks dirty and prompts discard on Cancel / close attempt.
    const titleInput = host.querySelector<HTMLInputElement>('input[name="itemTitle"]')!;
    titleInput.value = 'Meiji Shrine';
    titleInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    (host.querySelector('.actions .pill-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(host.querySelector('.dirty-guard-dialog')).toBeTruthy();
    expect(closedCount).toBe(1);

    // Clicking Keep Editing dismisses prompt; Save & Add Another + resetForNext clears dirty state.
    (host.querySelector('.dirty-keep-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(host.querySelector('.dirty-guard-dialog')).toBeNull();

    (host.querySelector('.add-another-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    fixture.componentInstance.resetForNext('Meiji Shrine', '10:00');
    fixture.detectChanges();

    (host.querySelector('.close-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(host.querySelector('.dirty-guard-dialog')).toBeNull();
    expect(closedCount).toBe(2);

    // Editing and submitting normally also clears dirty state so closing right after submit does not prompt.
    titleInput.value = 'Harajuku';
    titleInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    (host.querySelector('button[type="submit"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    (host.querySelector('.close-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(host.querySelector('.dirty-guard-dialog')).toBeNull();
    expect(closedCount).toBe(3);
  });

  it('preserves unexposed details keys on edit, nulls cleared exposed keys, and drops incompatible old-type keys (TI-BUG-01)', () => {
    const fixture = TestBed.createComponent(ItemFormModalComponent);
    const emitted: ItemFormSubmitEvent[] = [];
    fixture.componentInstance.saved.subscribe((ev) => emitted.push(ev));

    const transitItem: ItineraryItem = {
      id: 'item-transit',
      day_option_id: 'opt-1',
      type: 'RESERVED_TRANSIT',
      sort_order: 0,
      title: 'Odoriko 13',
      start_time: '09:00',
      end_time: '10:20',
      timezone: null,
      address: 'Tokyo Station',
      latitude: 35.6812,
      longitude: 139.7671,
      google_maps_url: 'https://maps.google.com/?q=35.6812,139.7671',
      notes: null,
      details: {
        operator: 'JR East',
        line_or_train_no: 'Odoriko 13',
        car_number: '5',
        seat: '4A',
        booking_ref: 'JR-7788',
        custom_mcp_field: 'window-side',
      },
      choice_group_id: null,
      is_selected: true,
    };

    fixture.componentRef.setInput('editingItem', transitItem);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const seatInput = host.querySelector<HTMLInputElement>('input[name="seat"]')!;
    seatInput.value = '6B';
    seatInput.dispatchEvent(new Event('input'));

    // Clear bookingRef so backend merge knows to delete booking_ref.
    const bookingInput = host.querySelector<HTMLInputElement>('input[name="bookingRef"]')!;
    bookingInput.value = '';
    bookingInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    (host.querySelector('button[type="submit"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(emitted).toHaveLength(1);
    expect(emitted[0].editingItemId).toBe('item-transit');
    expect(emitted[0].payload.details).toEqual({
      operator: 'JR East',
      line_or_train_no: 'Odoriko 13',
      car_number: '5',
      seat: '6B',
      booking_ref: null,
      custom_mcp_field: 'window-side',
    });

    // Also verify STAY check_in_time / check_out_time and FOOD reservation_required preservation.
    const stayItem: ItineraryItem = {
      ...transitItem,
      id: 'item-stay',
      type: 'STAY',
      title: 'Kai Atami',
      details: {
        check_in_time: '15:00',
        check_out_time: '11:00',
        confirmation_code: 'RYOKAN-1',
        reservation_code: 'RES-1',
      },
    };
    fixture.componentRef.setInput('open', false);
    fixture.detectChanges();
    fixture.componentRef.setInput('editingItem', stayItem);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();

    (host.querySelector('button[type="submit"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(emitted[1].payload.details).toEqual({
      check_in_time: '15:00',
      check_out_time: '11:00',
      confirmation_code: 'RYOKAN-1',
      reservation_code: 'RES-1',
    });

    const foodItem: ItineraryItem = {
      ...transitItem,
      id: 'item-food',
      type: 'FOOD',
      title: 'Sushi Saito',
      details: {
        reservation_required: true,
        local_name: '鮨 さいとう',
      },
    };
    fixture.componentRef.setInput('open', false);
    fixture.detectChanges();
    fixture.componentRef.setInput('editingItem', foodItem);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();

    (host.querySelector('button[type="submit"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(emitted[2].payload.details).toEqual({
      reservation_required: true,
      local_name: '鮨 さいとう',
    });
  });

  it('nulls stale flight coordinates on IATA change and clears pinnedPlace when switching to FLIGHT or LOCAL_TRANSIT (TI-BUG-01)', async () => {
    const fixture = TestBed.createComponent(ItemFormModalComponent);
    const emitted: ItemFormSubmitEvent[] = [];
    fixture.componentInstance.saved.subscribe((ev) => emitted.push(ev));

    const flightItem: ItineraryItem = {
      id: 'item-flight',
      day_option_id: 'opt-1',
      type: 'FLIGHT',
      sort_order: 0,
      title: 'NH852 TSA -> HND',
      start_time: '13:30',
      end_time: '17:30',
      timezone: null,
      address: null,
      latitude: 35.5494,
      longitude: 139.7798,
      google_maps_url: null,
      notes: null,
      details: {
        flight_number: 'NH852',
        origin_iata: 'TSA',
        dest_iata: 'HND',
        origin_terminal: '1',
        dest_terminal: '3',
        seat: '12A',
        distance_km: 2095.4,
        airport_role: 'ARRIVAL',
      },
      choice_group_id: null,
      is_selected: true,
    };

    fixture.componentRef.setInput('editingItem', flightItem);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;

    // 1. Editing flight_number without changing IATA preserves existing airport coordinates.
    const flightNoInput = host.querySelector<HTMLInputElement>('input[name="flightNo"]')!;
    flightNoInput.value = 'NH854';
    flightNoInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    (host.querySelector('button[type="submit"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(emitted[0].payload.latitude).toBe(35.5494);
    expect(emitted[0].payload.longitude).toBe(139.7798);
    expect(emitted[0].payload.details).toEqual(
      expect.objectContaining({
        flight_number: 'NH854',
        origin_iata: 'TSA',
        dest_iata: 'HND',
        origin_terminal: '1',
        dest_terminal: '3',
        seat: '12A',
        distance_km: 2095.4,
      }),
    );

    // 2. Changing dest_iata clears stale coordinates & distance_km so backend re-geocodes KIX.
    const destInput = host.querySelector<HTMLInputElement>('#flight-dest-iata')!;
    destInput.value = 'KIX';
    destInput.dispatchEvent(new Event('input'));
    destInput.dispatchEvent(new Event('blur'));
    fixture.detectChanges();

    (host.querySelector('button[type="submit"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(emitted[1].payload.latitude).toBeNull();
    expect(emitted[1].payload.longitude).toBeNull();
    expect(emitted[1].payload.details).toEqual({
      flight_number: 'NH854',
      origin_iata: 'TSA',
      dest_iata: 'KIX',
      origin_terminal: '1',
      dest_terminal: '3',
      seat: '12A',
    });

    // 3. Switching a geolocated SPOT to LOCAL_TRANSIT clears pinnedPlace, address, and maps URL.
    fixture.componentRef.setInput('open', false);
    fixture.detectChanges();
    fixture.componentRef.setInput('editingItem', null);
    fixture.componentRef.setInput('initialType', 'SPOT');
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();

    const placeInput = host.querySelector<HTMLInputElement>('input[name="placeQuery"]')!;
    placeInput.value = 'https://maps.app.goo.gl/abc123';
    placeInput.dispatchEvent(new Event('input'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(host.querySelector('.pinned-badge')).toBeTruthy();

    (host.querySelector('.type-switch-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    const matSelect = fixture.debugElement.query(By.directive(MatSelect))
      .componentInstance as MatSelect;
    matSelect.selectionChange.emit(new MatSelectChange(matSelect, 'LOCAL_TRANSIT'));
    fixture.detectChanges();

    (host.querySelector('button[type="submit"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(emitted[2].payload.type).toBe('LOCAL_TRANSIT');
    expect(emitted[2].payload.latitude).toBeNull();
    expect(emitted[2].payload.longitude).toBeNull();
    expect(emitted[2].payload.address).toBeNull();
    expect(emitted[2].payload.google_maps_url).toBeNull();
  });
});
