import { TestBed } from '@angular/core/testing';
import { MAT_FORM_FIELD_DEFAULT_OPTIONS } from '@angular/material/form-field';
import { vi } from 'vitest';

import { TripilotApiService } from '../../core/api/tripilot-api.service';
import { provideTripilotDateAdapter } from '../../core/config/material-date-formats';
import { I18nService } from '../../core/i18n/i18n.service';
import { ExpenseItem, TripExpensesSummary } from '../../core/models/tripilot.models';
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
});
