import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';

import { TripilotApiService } from '../../core/api/tripilot-api.service';
import { FxRateResolverService } from '../../core/fx/fx-rate-resolver.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { ExpenseItem, FxRateResponse } from '../../core/models/tripilot.models';
import { NetworkStatusService } from '../../core/network/network-status.service';
import { ExpenseStore } from '../../state/expense.store';
import { QuickExpenseModalComponent } from './quick-expense-modal.component';

describe('QuickExpenseModalComponent', () => {
  let getExchangeRateImpl: (from: string, to: string) => Promise<FxRateResponse>;
  let createExpenseImpl: (tripId: string, payload: unknown) => Promise<ExpenseItem>;
  let createExpensePayloads: Array<{ tripId: string; payload: unknown }>;

  beforeEach(async () => {
    localStorage.clear();
    createExpensePayloads = [];
    getExchangeRateImpl = async () => ({
      from_currency: 'JPY',
      to_currency: 'TWD',
      rate: 0.215,
      source: 'open_er_api',
      cached: false,
    });
    createExpenseImpl = async (tripId: string, payload: unknown): Promise<ExpenseItem> => {
      createExpensePayloads.push({ tripId, payload });
      return {
        id: 'exp-1',
        trip_id: tripId,
        trip_day_id: 'day-2',
        itinerary_item_id: null,
        title: 'Ramen',
        category: 'FOOD',
        amount_original: '1000',
        currency_original: 'JPY',
        exchange_rate: '0.215',
        amount_home: '215.00',
        currency_home: 'TWD',
        paid_at: '2026-10-02T12:00:00Z',
        payment_method: null,
        notes: null,
      };
    };

    await TestBed.configureTestingModule({
      imports: [QuickExpenseModalComponent],
      providers: [
        {
          provide: TripilotApiService,
          useValue: {
            getExchangeRate: (from: string, to: string) => getExchangeRateImpl(from, to),
            listExpenses: async () => ({
              trip_id: 'trip-1',
              home_currency: 'TWD',
              total_home_amount: '0.00',
              by_category: {},
              items: [],
            }),
            createExpense: (tripId: string, payload: unknown) =>
              createExpenseImpl(tripId, payload),
          },
        },
      ],
    }).compileComponents();

    TestBed.inject(I18nService).setLocale('en');
    TestBed.inject(NetworkStatusService).isOnline.set(true);
    TestBed.inject(ExpenseStore).reset();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('sends trip_day_id and live exchange rate when creating an expense', async () => {
    const fixture = TestBed.createComponent(QuickExpenseModalComponent);
    fixture.componentRef.setInput('tripId', 'trip-1');
    fixture.componentRef.setInput('tripDayId', 'day-2');
    fixture.componentRef.setInput('defaultCurrency', 'JPY');
    fixture.componentRef.setInput('homeCurrency', 'TWD');
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('.fx-warning-banner')).toBeNull();

    const titleInput = host.querySelector('input[name="title"]') as HTMLInputElement;
    titleInput.value = 'Ichiran Ramen';
    titleInput.dispatchEvent(new Event('input'));

    const amountInput = host.querySelector('input[name="amount"]') as HTMLInputElement;
    expect(amountInput.getAttribute('inputmode')).toBe('decimal');
    const rateInput = host.querySelector('input[name="exchangeRate"]') as HTMLInputElement;
    expect(rateInput.getAttribute('inputmode')).toBe('decimal');
    amountInput.value = '1000';
    amountInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const submitBtn = host.querySelector('button[type="submit"]') as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(false);
    submitBtn.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();

    expect(createExpensePayloads).toHaveLength(1);
    expect(createExpensePayloads[0]).toEqual({
      tripId: 'trip-1',
      payload: expect.objectContaining({
        trip_day_id: 'day-2',
        title: 'Ichiran Ramen',
        amount_original: 1000,
        currency_original: 'JPY',
        exchange_rate: 0.215,
      }),
    });
  });

  it('shows fxUnavailableHint and blocks silent 1.0 submission when offline without cache', async () => {
    TestBed.inject(NetworkStatusService).isOnline.set(false);

    const fixture = TestBed.createComponent(QuickExpenseModalComponent);
    fixture.componentRef.setInput('tripId', 'trip-1');
    fixture.componentRef.setInput('tripDayId', 'day-1');
    fixture.componentRef.setInput('defaultCurrency', 'JPY');
    fixture.componentRef.setInput('homeCurrency', 'TWD');
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const warning = host.querySelector('.fx-warning-banner');
    expect(warning).toBeTruthy();
    expect(warning?.textContent).toContain('enter the exchange rate manually');

    const titleInput = host.querySelector('input[name="title"]') as HTMLInputElement;
    titleInput.value = 'Sushi';
    titleInput.dispatchEvent(new Event('input'));

    const amountInput = host.querySelector('input[name="amount"]') as HTMLInputElement;
    amountInput.value = '10000';
    amountInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const rateInput = host.querySelector('input[name="exchangeRate"]') as HTMLInputElement;
    expect(rateInput.value).toBe('');

    const submitBtn = host.querySelector('button[type="submit"]') as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);

    const form = host.querySelector('form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(createExpensePayloads).toHaveLength(0);

    // Once user enters an explicit FX rate, submission succeeds with that rate.
    rateInput.value = '0.22';
    rateInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(submitBtn.disabled).toBe(false);
    submitBtn.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();

    expect(createExpensePayloads).toHaveLength(1);
    expect(createExpensePayloads[0].payload).toEqual(
      expect.objectContaining({
        amount_original: 10000,
        currency_original: 'JPY',
        exchange_rate: 0.22,
      }),
    );
  });

  it('does not mark dirty from initial auto-FX lookup, guards manual edits, and closes cleanly after submit', async () => {
    const fixture = TestBed.createComponent(QuickExpenseModalComponent);
    fixture.componentRef.setInput('tripId', 'trip-1');
    fixture.componentRef.setInput('tripDayId', 'day-2');
    fixture.componentRef.setInput('defaultCurrency', 'JPY');
    fixture.componentRef.setInput('homeCurrency', 'TWD');
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    let closedCount = 0;
    fixture.componentInstance.closed.subscribe(() => {
      closedCount += 1;
    });

    // Auto-FX resolved 0.215 on open without user input: closing must not prompt discard.
    expect((host.querySelector('input[name="exchangeRate"]') as HTMLInputElement).value).toBe('0.215');
    (host.querySelector('.modal-actions .btn-ghost') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(host.querySelector('.dirty-guard-dialog')).toBeNull();
    expect(closedCount).toBe(1);

    // User typing in rate or title marks dirty and triggers confirm discard dialog on Cancel.
    const rateInput = host.querySelector('input[name="exchangeRate"]') as HTMLInputElement;
    rateInput.value = '0.23';
    rateInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    (host.querySelector('.modal-actions .btn-ghost') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(host.querySelector('.dirty-guard-dialog')).toBeTruthy();
    expect(closedCount).toBe(1);

    (host.querySelector('.dirty-keep-btn') as HTMLButtonElement).click();
    fixture.detectChanges();

    const titleInput = host.querySelector('input[name="title"]') as HTMLInputElement;
    titleInput.value = 'Matcha';
    titleInput.dispatchEvent(new Event('input'));
    const amountInput = host.querySelector('input[name="amount"]') as HTMLInputElement;
    amountInput.value = '500';
    amountInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    (host.querySelector('button[type="submit"]') as HTMLButtonElement).click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(host.querySelector('.dirty-guard-dialog')).toBeNull();
    expect(closedCount).toBe(2);
  });

  it('keeps modal open, does not cache manual FX rate, and renders store error when addExpense fails', async () => {
    TestBed.inject(NetworkStatusService).isOnline.set(false);
    createExpenseImpl = async (tripId: string, payload: unknown) => {
      createExpensePayloads.push({ tripId, payload });
      throw new HttpErrorResponse({
        status: 500,
        statusText: 'Internal Server Error',
        url: '/api/v1/trips/trip-1/expenses',
        error: { detail: 'Database write failed' },
      });
    };

    const fixture = TestBed.createComponent(QuickExpenseModalComponent);
    fixture.componentRef.setInput('tripId', 'trip-1');
    fixture.componentRef.setInput('tripDayId', 'day-1');
    fixture.componentRef.setInput('defaultCurrency', 'JPY');
    fixture.componentRef.setInput('homeCurrency', 'TWD');
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    let savedCount = 0;
    let closedCount = 0;
    fixture.componentInstance.saved.subscribe(() => {
      savedCount += 1;
    });
    fixture.componentInstance.closed.subscribe(() => {
      closedCount += 1;
    });

    const titleInput = host.querySelector('input[name="title"]') as HTMLInputElement;
    titleInput.value = 'Failed Dinner';
    titleInput.dispatchEvent(new Event('input'));
    const amountInput = host.querySelector('input[name="amount"]') as HTMLInputElement;
    amountInput.value = '4000';
    amountInput.dispatchEvent(new Event('input'));
    const rateInput = host.querySelector('input[name="exchangeRate"]') as HTMLInputElement;
    rateInput.value = '0.225';
    rateInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    (host.querySelector('button[type="submit"]') as HTMLButtonElement).click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(createExpensePayloads).toHaveLength(1);
    expect(savedCount).toBe(0);
    expect(closedCount).toBe(0);
    expect(TestBed.inject(FxRateResolverService).getCachedRate('JPY', 'TWD')).toBeNull();
    expect(host.querySelector('.error-banner[role="alert"]')?.textContent).toContain(
      'Database write failed',
    );
    expect((host.querySelector('input[name="title"]') as HTMLInputElement).value).toBe(
      'Failed Dinner',
    );
  });
});
