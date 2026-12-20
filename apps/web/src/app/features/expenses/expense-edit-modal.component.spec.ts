import { TestBed } from '@angular/core/testing';
import { MAT_FORM_FIELD_DEFAULT_OPTIONS } from '@angular/material/form-field';
import { MatSelect, MatSelectChange } from '@angular/material/select';
import { By } from '@angular/platform-browser';
import { vi } from 'vitest';

import { TripilotApiService } from '../../core/api/tripilot-api.service';
import { provideTripilotDateAdapter } from '../../core/config/material-date-formats';
import { FxRateResolverService } from '../../core/fx/fx-rate-resolver.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { ExpenseItem, TripDay, TripExpensesSummary } from '../../core/models/tripilot.models';
import { NetworkStatusService } from '../../core/network/network-status.service';
import { ExpenseStore } from '../../state/expense.store';
import { ExpenseEditModalComponent } from './expense-edit-modal.component';

function makeExpense(overrides?: Partial<ExpenseItem>): ExpenseItem {
  return {
    id: 'exp-1',
    trip_id: 'trip-1',
    trip_day_id: 'day-1',
    itinerary_item_id: null,
    title: 'Sushi Lunch',
    category: 'FOOD',
    amount_original: '2400',
    currency_original: 'JPY',
    exchange_rate: '0.215',
    amount_home: '516.00',
    currency_home: 'TWD',
    paid_at: '2026-10-01T12:00:00Z',
    payment_method: 'Card',
    notes: 'Tsukiji',
    ...overrides,
  };
}

describe('ExpenseEditModalComponent', () => {
  let updateExpenseSpy: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    localStorage.clear();
    updateExpenseSpy = vi.fn(async (_id: string, payload: Record<string, unknown>) =>
      makeExpense(payload as Partial<ExpenseItem>),
    );

    const summary: TripExpensesSummary = {
      trip_id: 'trip-1',
      home_currency: 'TWD',
      total_home_amount: '516.00',
      by_category: { FOOD: '516.00' },
      items: [makeExpense()],
      members: [],
      settlements: [],
    };

    await TestBed.configureTestingModule({
      imports: [ExpenseEditModalComponent],
      providers: [
        provideTripilotDateAdapter(),
        {
          provide: MAT_FORM_FIELD_DEFAULT_OPTIONS,
          useValue: { appearance: 'outline', subscriptSizing: 'dynamic' },
        },
        {
          provide: TripilotApiService,
          useValue: {
            listExpenses: async () => summary,
            updateExpense: updateExpenseSpy,
          },
        },
      ],
    }).compileComponents();

    TestBed.inject(I18nService).setLocale('en');
    const store = TestBed.inject(ExpenseStore);
    store.reset();
    await store.loadExpenses('trip-1');
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('guards unsaved edits with discard confirmation and closes cleanly on save', async () => {
    const fixture = TestBed.createComponent(ExpenseEditModalComponent);
    fixture.componentRef.setInput('tripId', 'trip-1');
    fixture.componentRef.setInput('homeCurrency', 'TWD');
    fixture.componentRef.setInput('defaultCurrency', 'JPY');
    fixture.componentRef.setInput('expense', makeExpense());
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    const editAmountInput = host.querySelector<HTMLInputElement>('input[name="editAmount"]')!;
    const editRateInput = host.querySelector<HTMLInputElement>('input[name="editExchangeRate"]')!;
    expect(editAmountInput.getAttribute('inputmode')).toBe('decimal');
    expect(editRateInput.getAttribute('inputmode')).toBe('decimal');

    let closedCount = 0;
    fixture.componentInstance.closed.subscribe(() => {
      closedCount += 1;
    });

    // Clean close without changes never prompts discard.
    (host.querySelector('.modal-actions .btn-ghost') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(host.querySelector('.dirty-guard-dialog')).toBeNull();
    expect(closedCount).toBe(1);

    // Editing title marks dirty and opens discard confirm modal on Cancel button.
    const titleInput = host.querySelector<HTMLInputElement>('input[name="editTitle"]')!;
    titleInput.value = 'Omakase Dinner';
    titleInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    (host.querySelector('.modal-actions .btn-ghost') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(host.querySelector('.dirty-guard-dialog')).toBeTruthy();
    expect(closedCount).toBe(1);

    (host.querySelector('.dirty-keep-btn') as HTMLButtonElement).click();
    fixture.detectChanges();

    // Successful submit saves, clears dirty state, and closes without prompt.
    (host.querySelector('button[type="submit"]') as HTMLButtonElement).click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(updateExpenseSpy).toHaveBeenCalledTimes(1);
    expect(host.querySelector('.dirty-guard-dialog')).toBeNull();
    expect(closedCount).toBe(2);
  });

  it('shows saved rate hint on existing foreign expense and only shows cached hint on offline currency fallback', async () => {
    const fxResolver = TestBed.inject(FxRateResolverService);
    const network = TestBed.inject(NetworkStatusService);
    fxResolver.cacheRate('USD', 'TWD', 32.15);
    network.isOnline.set(false);

    const fixture = TestBed.createComponent(ExpenseEditModalComponent);
    fixture.componentRef.setInput('tripId', 'trip-1');
    fixture.componentRef.setInput('homeCurrency', 'TWD');
    fixture.componentRef.setInput('defaultCurrency', 'JPY');
    fixture.componentRef.setInput('expense', makeExpense());
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    const initialHint = host.querySelector('.fx-hint') as HTMLElement;
    expect(initialHint?.textContent?.trim()).toBe('Saved rate');
    expect(initialHint?.classList.contains('cached')).toBe(false);

    const currencySelect = fixture.debugElement.query(
      By.css('mat-select[name="editCurrency"]'),
    ).componentInstance as MatSelect;
    currencySelect.selectionChange.emit(new MatSelectChange(currencySelect, 'USD'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    const cachedHint = host.querySelector('.fx-hint') as HTMLElement;
    expect(cachedHint?.textContent?.trim()).toBe('Cached rate');
    expect(cachedHint?.classList.contains('cached')).toBe(true);
    expect(
      (host.querySelector('input[name="editExchangeRate"]') as HTMLInputElement).value,
    ).toBe('32.15');
  });

  it('unlinks itinerary_item_id when moving expense to another day while preserving link when day is cleared', async () => {
    const tripDays: TripDay[] = [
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
            label: 'Plan A',
            sort_order: 0,
            summary_notes: null,
            cached_ground_distance_km: 0,
            cached_distance_is_approx: false,
            items: [
              {
                id: 'item-1',
                day_option_id: 'opt-1',
                type: 'FOOD',
                sort_order: 0,
                title: 'Tsukiji Sushi',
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
              },
            ],
            route_segments: [],
          },
        ],
      },
      {
        id: 'day-2',
        trip_id: 'trip-1',
        day_index: 2,
        date: '2026-10-02',
        title: null,
        active_option_id: 'opt-2',
        notes: null,
        options: [],
      },
    ];

    const fixture = TestBed.createComponent(ExpenseEditModalComponent);
    fixture.componentRef.setInput('tripId', 'trip-1');
    fixture.componentRef.setInput('homeCurrency', 'TWD');
    fixture.componentRef.setInput('tripDays', tripDays);
    fixture.componentRef.setInput(
      'expense',
      makeExpense({ trip_day_id: 'day-1', itinerary_item_id: 'item-1' }),
    );
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    const daySelect = fixture.debugElement.query(
      By.css('mat-select[name="editDayId"]'),
    ).componentInstance as MatSelect;

    // Moving to day-2 explicitly clears itinerary_item_id to null.
    daySelect.selectionChange.emit(new MatSelectChange(daySelect, 'day-2'));
    fixture.detectChanges();
    (host.querySelector('button[type="submit"]') as HTMLButtonElement).click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();

    expect(updateExpenseSpy).toHaveBeenCalledTimes(1);
    expect(updateExpenseSpy.mock.calls[0][1]).toEqual(
      expect.objectContaining({
        trip_day_id: 'day-2',
        itinerary_item_id: null,
      }),
    );

    // Clearing dayId to unassigned ('') preserves the existing itinerary_item_id link.
    fixture.componentRef.setInput(
      'expense',
      makeExpense({ id: 'exp-2', trip_day_id: 'day-1', itinerary_item_id: 'item-1' }),
    );
    fixture.detectChanges();
    await fixture.whenStable();

    daySelect.selectionChange.emit(new MatSelectChange(daySelect, ''));
    fixture.detectChanges();
    (host.querySelector('button[type="submit"]') as HTMLButtonElement).click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();

    expect(updateExpenseSpy).toHaveBeenCalledTimes(2);
    const clearedDayPayload = updateExpenseSpy.mock.calls[1][1] as Record<string, unknown>;
    expect(clearedDayPayload['trip_day_id']).toBeNull();
    expect('itinerary_item_id' in clearedDayPayload).toBe(false);
  });
});
