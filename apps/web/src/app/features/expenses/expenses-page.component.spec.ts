import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MatSelect, MatSelectChange } from '@angular/material/select';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';

import { TripilotApiService } from '../../core/api/tripilot-api.service';
import { provideTripilotDateAdapter } from '../../core/config/material-date-formats';
import { I18nService } from '../../core/i18n/i18n.service';
import {
  ExpenseItem,
  FxRateResponse,
  TripDetail,
  TripExpensesSummary,
  TripMember,
  TripSettlement,
} from '../../core/models/tripilot.models';
import { ConnectivityService } from '../../core/network/connectivity.service';
import { NetworkStatusService } from '../../core/network/network-status.service';
import {
  addDaysToIsoDate,
  formatLocalIsoDate,
} from '../../core/utils/travel-format.utils';
import { ExpenseStore } from '../../state/expense.store';
import { ItineraryStore } from '../../state/itinerary.store';
import { ExpensesPageComponent } from './expenses-page.component';

function makeTripDetail(): TripDetail {
  return {
    id: 'trip-1',
    title: 'Tokyo Trip',
    destination_summary: 'Tokyo',
    country_codes: ['JP'],
    start_date: '2026-10-01',
    end_date: '2026-10-02',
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
        options: [],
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
    ],
  };
}

describe('ExpensesPageComponent', () => {
  let getTripCalls: string[];
  let createCalls: Array<{ tripId: string; payload: Record<string, unknown> }>;
  let updateCalls: Array<{ expenseId: string; payload: Record<string, unknown> }>;
  let deleteCalls: string[];
  let memberCalls: Array<{ tripId: string; name: string }>;
  let settlementCalls: Array<{ tripId: string; payload: Record<string, unknown> }>;
  let settlementError: unknown;
  let fxImpl: (from: string, to: string) => Promise<FxRateResponse>;
  let tripOverride: Partial<TripDetail> | null;
  let routeQueryParams: Record<string, string>;
  let summaryState: TripExpensesSummary;

  beforeEach(async () => {
    localStorage.clear();
    getTripCalls = [];
    createCalls = [];
    updateCalls = [];
    deleteCalls = [];
    memberCalls = [];
    settlementCalls = [];
    settlementError = null;
    tripOverride = null;
    routeQueryParams = {};
    fxImpl = async (from, to) => ({
      from_currency: from,
      to_currency: to,
      rate: from === 'USD' ? 32.1 : 0.215,
      source: 'open_er_api',
      cached: false,
    });

    const initialExpense: ExpenseItem = {
      id: 'exp-1',
      trip_id: 'trip-1',
      trip_day_id: 'day-1',
      itinerary_item_id: null,
      title: 'Airport Express',
      category: 'TRANSIT',
      amount_original: '3000',
      currency_original: 'JPY',
      exchange_rate: '0.215',
      amount_home: '645.00',
      currency_home: 'TWD',
      paid_at: '2026-10-01T09:00:00Z',
      payment_method: 'IC Card',
      notes: null,
    };

    summaryState = {
      trip_id: 'trip-1',
      home_currency: 'TWD',
      total_home_amount: '645.00',
      my_home_amount: '645.00',
      by_category: { TRANSIT: '645.00' },
      items: [initialExpense],
      members: [],
      settlements: [],
    };

    await TestBed.configureTestingModule({
      imports: [ExpensesPageComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideTripilotDateAdapter(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({ tripId: 'trip-1' }),
              get queryParamMap() {
                return convertToParamMap(routeQueryParams);
              },
            },
          },
        },
        {
          provide: TripilotApiService,
          useValue: {
            getTrip: async (tripId: string) => {
              getTripCalls.push(tripId);
              return { ...makeTripDetail(), ...tripOverride };
            },
            listExpenses: async () => summaryState,
            getExchangeRate: (from: string, to: string) => fxImpl(from, to),
            createExpense: async (tripId: string, payload: Record<string, unknown>) => {
              createCalls.push({ tripId, payload });
              const rawSplits =
                (payload['splits'] as Array<{ member_id: string; amount_original?: number }>) ?? [];
              const totalOrig = Number(payload['amount_original']);
              const rate = Number(payload['exchange_rate']);
              const totalHome = totalOrig * rate;
              const builtSplits = rawSplits.map((s, idx) => {
                const orig = Number(s.amount_original ?? 0);
                const home = totalOrig > 0 ? (totalHome * (orig / totalOrig)).toFixed(2) : '0.00';
                return {
                  id: `split-${idx}`,
                  member_id: s.member_id,
                  amount_original: orig.toFixed(2),
                  amount_home: home,
                  is_settled: false,
                };
              });
              return {
                ...initialExpense,
                id: 'exp-2',
                trip_day_id: (payload['trip_day_id'] as string | null) ?? null,
                itinerary_item_id: (payload['itinerary_item_id'] as string | null) ?? null,
                title: String(payload['title']),
                category: payload['category'] as ExpenseItem['category'],
                amount_original: String(payload['amount_original']),
                currency_original: String(payload['currency_original']),
                exchange_rate: String(payload['exchange_rate']),
                amount_home: totalHome.toFixed(2),
                paid_at: '2026-10-02T12:00:00Z',
                paid_by_member_id: (payload['paid_by_member_id'] as string | null) ?? null,
                split_type: (payload['split_type'] as ExpenseItem['split_type']) ?? 'PERSONAL',
                splits: builtSplits,
              };
            },
            updateExpense: async (expenseId: string, payload: Record<string, unknown>) => {
              updateCalls.push({ expenseId, payload });
              return {
                ...initialExpense,
                id: expenseId,
                trip_day_id:
                  'trip_day_id' in payload
                    ? (payload['trip_day_id'] as string | null)
                    : initialExpense.trip_day_id,
                title: String(payload['title'] ?? initialExpense.title),
                category:
                  (payload['category'] as ExpenseItem['category']) ?? initialExpense.category,
                amount_original: String(
                  payload['amount_original'] ?? initialExpense.amount_original,
                ),
                currency_original: String(
                  payload['currency_original'] ?? initialExpense.currency_original,
                ),
                exchange_rate: String(payload['exchange_rate'] ?? initialExpense.exchange_rate),
                amount_home: (
                  Number(payload['amount_original'] ?? initialExpense.amount_original) *
                  Number(payload['exchange_rate'] ?? initialExpense.exchange_rate)
                ).toFixed(2),
                paid_at: String(payload['paid_at'] ?? initialExpense.paid_at),
                notes: (payload['notes'] as string | null) ?? null,
              };
            },
            deleteExpense: async (expenseId: string) => {
              deleteCalls.push(expenseId);
            },
            createTripMember: async (tripId: string, payload: { name: string }) => {
              memberCalls.push({ tripId, name: payload.name });
              const selfMember: TripMember = {
                id: 'mem-me',
                trip_id: tripId,
                name: 'Me',
                is_default_self: true,
                avatar_color: '#0d9488',
                sort_order: 0,
                created_at: '2026-10-01T00:00:00Z',
              };
              const companion: TripMember = {
                id: `mem-${(summaryState.members?.length ?? 0) + 1}`,
                trip_id: tripId,
                name: payload.name,
                is_default_self: false,
                avatar_color: '#2563eb',
                sort_order: (summaryState.members?.length ?? 0) + 1,
                created_at: '2026-10-01T00:00:00Z',
              };
              const base = (summaryState.members?.length ?? 0) === 0 ? [selfMember] : summaryState.members!;
              summaryState = { ...summaryState, members: [...base, companion] };
              return companion;
            },
            updateTripMember: async (memberId: string, payload: { name?: string }) => {
              const existing = summaryState.members?.find((m) => m.id === memberId);
              return { ...existing!, name: payload.name ?? existing!.name };
            },
            deleteTripMember: async () => undefined,
            createTripSettlement: async (
              tripId: string,
              payload: Record<string, unknown>,
            ): Promise<TripSettlement> => {
              settlementCalls.push({ tripId, payload });
              if (settlementError) {
                throw settlementError;
              }
              const created: TripSettlement = {
                id: 'settle-1',
                trip_id: tripId,
                from_member_id: String(payload['from_member_id']),
                to_member_id: String(payload['to_member_id']),
                amount_home: Number(payload['amount_home']).toFixed(2),
                currency_home: 'TWD',
                settled_at: '2026-10-02T15:00:00Z',
                notes: null,
              };
              summaryState = {
                ...summaryState,
                settlements: [created, ...(summaryState.settlements ?? [])],
              };
              return created;
            },
            deleteTripSettlement: async () => undefined,
          },
        },
      ],
    }).compileComponents();

    TestBed.inject(I18nService).setLocale('en');
    TestBed.inject(NetworkStatusService).isOnline.set(true);
    TestBed.inject(ItineraryStore).reset();
    TestBed.inject(ExpenseStore).reset();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('loads trip days on direct reload, displays Day N pill, supports day attribution and editing', async () => {
    const fixture = TestBed.createComponent(ExpensesPageComponent);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(getTripCalls).toEqual(['trip-1']);
    const host = fixture.nativeElement as HTMLElement;

    // Day attribution dropdown contains Unassigned + Day 1 + Day 2.
    const daySelect = fixture.debugElement.query(
      By.css('mat-select[name="tripDayId"]'),
    ).componentInstance as MatSelect;
    expect(daySelect.options.map((o) => o.viewValue.trim())).toEqual([
      'Unassigned',
      'Day 1 · 10-01',
      'Day 2 · 10-02',
    ]);

    // Existing row shows Day 1 pill, category badge, and currency-aware formatted amounts.
    expect(host.querySelector('.exp-day-pill')?.textContent?.trim()).toBe('Day 1');
    expect(host.querySelector('.exp-cat[data-category="TRANSIT"]')).toBeTruthy();
    expect(host.querySelector('.hero-amount > span:last-child')?.textContent?.trim()).toBe('645');
    expect(host.querySelector('.exp-home')?.textContent?.trim()).toBe('TWD 645');
    expect(host.querySelector('.exp-orig')?.textContent?.trim()).toBe('JPY 3,000');

    // Quick-add expense attributed to Day 2.
    const titleInput = host.querySelector('input[name="title"]') as HTMLInputElement;
    titleInput.value = 'Sushi Lunch';
    titleInput.dispatchEvent(new Event('input'));
    const amountInput = host.querySelector('input[name="amount"]') as HTMLInputElement;
    expect(amountInput.getAttribute('inputmode')).toBe('decimal');
    const rateInput = host.querySelector('input[name="exchangeRate"]') as HTMLInputElement;
    expect(rateInput.getAttribute('inputmode')).toBe('decimal');
    amountInput.value = '2000';
    amountInput.dispatchEvent(new Event('input'));
    daySelect.selectionChange.emit(new MatSelectChange(daySelect, 'day-2'));
    fixture.detectChanges();

    const submitBtn = host.querySelector('.quick-card button[type="submit"]') as HTMLButtonElement;
    submitBtn.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(createCalls).toHaveLength(1);
    expect(createCalls[0].payload).toEqual(
      expect.objectContaining({
        title: 'Sushi Lunch',
        trip_day_id: 'day-2',
      }),
    );

    // Edit the second row (Airport Express, originally 2026-10-01) and change currency to USD.
    const editButtons = host.querySelectorAll('.row-icon-btn[aria-label="Edit"]');
    (editButtons[1] as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();

    const editCurrencySelect = fixture.debugElement.query(
      By.css('mat-select[name="editCurrency"]'),
    ).componentInstance as MatSelect;
    editCurrencySelect.selectionChange.emit(new MatSelectChange(editCurrencySelect, 'USD'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    const editRateInput = host.querySelector(
      'input[name="editExchangeRate"]',
    ) as HTMLInputElement;
    expect(editRateInput.value).toBe('32.1');

    const editTitleInput = host.querySelector('input[name="editTitle"]') as HTMLInputElement;
    editTitleInput.value = 'Updated Pass';
    editTitleInput.dispatchEvent(new Event('input'));
    const editAmountInput = host.querySelector('input[name="editAmount"]') as HTMLInputElement;
    editAmountInput.value = '10';
    editAmountInput.dispatchEvent(new Event('input'));
    const editDaySelect = fixture.debugElement.query(
      By.css('mat-select[name="editDayId"]'),
    ).componentInstance as MatSelect;
    editDaySelect.selectionChange.emit(new MatSelectChange(editDaySelect, 'day-2'));
    const editDateInput = host.querySelector('input[name="editPaidAt"]') as HTMLInputElement;
    editDateInput.value = '2026-10-03';
    editDateInput.dispatchEvent(new Event('input'));
    const editNotesInput = host.querySelector('input[name="editNotes"]') as HTMLInputElement;
    editNotesInput.value = 'Airport kiosk';
    editNotesInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const editSaveBtn = host.querySelector(
      'app-modal button[type="submit"]',
    ) as HTMLButtonElement;
    editSaveBtn.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(updateCalls).toHaveLength(1);
    expect(updateCalls[0].payload).toEqual(
      expect.objectContaining({
        title: 'Updated Pass',
        amount_original: 10,
        currency_original: 'USD',
        exchange_rate: 32.1,
        trip_day_id: 'day-2',
        paid_at: '2026-10-03T00:00:00Z',
        notes: 'Airport kiosk',
      }),
    );
    expect(host.querySelector('.exp-notes')?.textContent?.trim()).toBe('Airport kiosk');

    // Delete confirmation opens AppConfirmModalComponent and deletes on confirm.
    const deleteBtn = host.querySelector(
      '.row-icon-btn[aria-label="Delete"]',
    ) as HTMLButtonElement;
    deleteBtn.click();
    fixture.detectChanges();
    await fixture.whenStable();

    const confirmDeleteBtn = host.querySelector(
      'app-confirm-modal .btn-danger',
    ) as HTMLButtonElement;
    expect(confirmDeleteBtn).toBeTruthy();
    confirmDeleteBtn.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();

    expect(deleteCalls).toHaveLength(1);
  });

  it('defaults mobile tab to Quick Add on active trips, pre-selects today, preserves input across tab switches, and surfaces feedback', async () => {
    const today = formatLocalIsoDate();
    const tomorrow = addDaysToIsoDate(today, 1);
    tripOverride = {
      status: 'ACTIVE',
      start_date: today,
      end_date: tomorrow,
      days: [
        {
          id: 'day-today',
          trip_id: 'trip-1',
          day_index: 1,
          date: today,
          title: null,
          active_option_id: 'opt-1',
          notes: null,
          options: [],
        },
        {
          id: 'day-next',
          trip_id: 'trip-1',
          day_index: 2,
          date: tomorrow,
          title: null,
          active_option_id: 'opt-2',
          notes: null,
          options: [],
        },
      ],
    };

    const fixture = TestBed.createComponent(ExpensesPageComponent);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const tabs = Array.from(
      host.querySelectorAll('.mobile-expense-tabs .expense-tab-btn'),
    ) as HTMLButtonElement[];
    const quickCard = host.querySelector('.quick-card') as HTMLElement;
    const breakdownCard = host.querySelector('.breakdown-card') as HTMLElement;
    const ledgerCol = host.querySelector('.ledger-col') as HTMLElement;
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(quickCard.classList.contains('mobile-panel-hidden')).toBe(false);
    expect(breakdownCard.classList.contains('mobile-panel-hidden')).toBe(true);
    expect(ledgerCol.classList.contains('mobile-panel-hidden')).toBe(true);

    const daySelect = fixture.debugElement.query(
      By.css('mat-select[name="tripDayId"]'),
    ).componentInstance as MatSelect;
    expect(daySelect.value).toBe('day-today');

    // Half-typed form input survives switching to Ledger and back.
    const titleInput = host.querySelector('input[name="title"]') as HTMLInputElement;
    titleInput.value = 'Matcha Latte';
    titleInput.dispatchEvent(new Event('input'));
    const amountInput = host.querySelector('input[name="amount"]') as HTMLInputElement;
    amountInput.value = '650';
    amountInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    tabs[1].click();
    fixture.detectChanges();
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');
    expect(quickCard.classList.contains('mobile-panel-hidden')).toBe(true);
    expect(breakdownCard.classList.contains('mobile-panel-hidden')).toBe(false);
    expect(ledgerCol.classList.contains('mobile-panel-hidden')).toBe(false);

    tabs[0].click();
    fixture.detectChanges();
    expect((host.querySelector('input[name="title"]') as HTMLInputElement).value).toBe(
      'Matcha Latte',
    );

    const submitBtn = host.querySelector('.quick-card button[type="submit"]') as HTMLButtonElement;
    submitBtn.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    const feedbackBtn = host.querySelector('.added-toast-btn') as HTMLButtonElement;
    expect(feedbackBtn).toBeTruthy();
    feedbackBtn.click();
    fixture.detectChanges();
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');
  });

  it('defaults mobile tab to Ledger when filtering by itemId even on active trips', async () => {
    const today = formatLocalIsoDate();
    tripOverride = {
      status: 'ACTIVE',
      start_date: today,
      end_date: addDaysToIsoDate(today, 2),
    };
    routeQueryParams = { itemId: 'item-1' };

    const fixture = TestBed.createComponent(ExpensesPageComponent);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const tabs = Array.from(
      host.querySelectorAll('.mobile-expense-tabs .expense-tab-btn'),
    ) as HTMLButtonElement[];
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');
  });

  it('supports adding companions, companion-paid custom auto-balanced splits, and marking settlements', async () => {
    const fixture = TestBed.createComponent(ExpensesPageComponent);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('app-expense-companions-card')).toBeNull();

    // Clicking "Split w/ Group" with 0 companions opens TripMembersModalComponent.
    const splitTab = host.querySelectorAll('.mode-switch .mode-btn')[1] as HTMLButtonElement;
    splitTab.click();
    fixture.detectChanges();

    const memberInput = host.querySelector(
      'app-trip-members-modal input[type="text"]',
    ) as HTMLInputElement;
    expect(memberInput).toBeTruthy();
    memberInput.value = 'Alex';
    memberInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    const addMemberBtn = host.querySelector(
      'app-trip-members-modal button[type="submit"]',
    ) as HTMLButtonElement;
    addMemberBtn.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(memberCalls).toEqual([{ tripId: 'trip-1', name: 'Alex' }]);
    expect(host.querySelector('app-expense-companions-card')).toBeTruthy();
    expect(host.querySelector('.hero-my-share')?.textContent).toContain('My Share: TWD 645');

    // Bottom thumb-friendly CTA displays participant count and closes directly into active split mode.
    const doneBtn = host.querySelector('.members-done-btn') as HTMLButtonElement;
    expect(doneBtn?.textContent).toContain('Done (2 people)');
    doneBtn.click();
    fixture.detectChanges();

    // Form is already in Split w/ Group mode with payer chips visible (no second tap required).
    const payerChips = Array.from(
      host.querySelectorAll('.payer-row .member-chip'),
    ) as HTMLButtonElement[];
    expect(payerChips.length).toBe(2);

    const currencySelect = fixture.debugElement.query(
      By.css('mat-select[name="currency"]'),
    ).componentInstance as MatSelect;
    currencySelect.selectionChange.emit(new MatSelectChange(currencySelect, 'TWD'));
    const titleInput = host.querySelector('input[name="title"]') as HTMLInputElement;
    titleInput.value = 'Group Dinner';
    titleInput.dispatchEvent(new Event('input'));
    const amountInput = host.querySelector('input[name="amount"]') as HTMLInputElement;
    amountInput.value = '1000';
    amountInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    // Both Me and Alex are auto-selected in Split equally mode with read-only rows (500 each).
    const equalRows = Array.from(
      host.querySelectorAll('.equal-readonly'),
    ) as HTMLElement[];
    expect(equalRows.map((el) => el.textContent?.trim())).toEqual(['TWD 500', 'TWD 500']);

    // Select Alex as payer, then switch to Custom amounts and lock Me = 400 (Alex auto-balances to 600).
    payerChips[1].click();
    (host.querySelectorAll('.method-switch .method-btn')[1] as HTMLButtonElement).click();
    fixture.detectChanges();

    const exactInputs = Array.from(
      host.querySelectorAll('.exact-input'),
    ) as HTMLInputElement[];
    exactInputs[0].value = '400';
    exactInputs[0].dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(exactInputs[1].value).toBe('600');
    expect(host.querySelector('.balance-bar')?.textContent).toContain('Exact match');

    const submitBtn = host.querySelector('.quick-card button[type="submit"]') as HTMLButtonElement;
    submitBtn.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(createCalls).toHaveLength(1);
    expect(createCalls[0].payload).toEqual(
      expect.objectContaining({
        title: 'Group Dinner',
        paid_by_member_id: 'mem-1',
        split_type: 'EXACT',
        splits: [
          { member_id: 'mem-me', amount_original: 400 },
          { member_id: 'mem-1', amount_original: 600 },
        ],
      }),
    );

    // Hero shows Me share = 645 + 400 = 1,045; Settlement card shows Me -> Alex TWD 400.
    expect(host.querySelector('.hero-my-share')?.textContent).toContain('My Share: TWD 1,045');
    expect(host.querySelector('.transfer-flow')?.textContent).toContain('Me');
    expect(host.querySelector('.transfer-flow')?.textContent).toContain('Alex');
    expect(host.querySelector('.transfer-amt')?.textContent).toContain('TWD 400');

    const settleBtn = host.querySelector('.settle-btn') as HTMLButtonElement;
    settleBtn.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(settlementCalls).toHaveLength(1);
    expect(host.querySelector('.all-settled')?.textContent).toContain('Everyone is settled up');
  });

  it('resets splitType to PERSONAL after quick-add submit and surfaces settlement errors without unhandled rejection', async () => {
    summaryState = {
      ...summaryState,
      members: [
        {
          id: 'mem-me',
          trip_id: 'trip-1',
          name: 'Me',
          is_default_self: true,
          avatar_color: '#0d9488',
          sort_order: 0,
          created_at: '2026-10-01T00:00:00Z',
        },
        {
          id: 'mem-1',
          trip_id: 'trip-1',
          name: 'Alex',
          is_default_self: false,
          avatar_color: '#2563eb',
          sort_order: 1,
          created_at: '2026-10-01T00:00:00Z',
        },
      ],
    };

    const fixture = TestBed.createComponent(ExpensesPageComponent);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const modeBtns = Array.from(
      host.querySelectorAll('.mode-switch .mode-btn'),
    ) as HTMLButtonElement[];
    modeBtns[1].click();
    fixture.detectChanges();

    const payerChips = Array.from(
      host.querySelectorAll('.payer-row .member-chip'),
    ) as HTMLButtonElement[];
    payerChips[1].click();

    const titleInput = host.querySelector('input[name="title"]') as HTMLInputElement;
    titleInput.value = 'Shared Taxi';
    titleInput.dispatchEvent(new Event('input'));
    const amountInput = host.querySelector('input[name="amount"]') as HTMLInputElement;
    amountInput.value = '2000';
    amountInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const submitBtn = host.querySelector('.quick-card button[type="submit"]') as HTMLButtonElement;
    submitBtn.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(createCalls[0].payload['split_type']).toBe('EQUAL');
    // After quick-add submit, split mode must reset back to Personal (EFX-BUG-07 / T-20).
    expect(modeBtns[0].classList.contains('active')).toBe(true);
    expect(modeBtns[1].classList.contains('active')).toBe(false);

    // Failed settlement creation is caught cleanly and surfaced via ExpenseStore.error() banner (EFX-BUG-08).
    settlementError = new HttpErrorResponse({
      status: 500,
      statusText: 'Internal Server Error',
      url: '/api/v1/trips/trip-1/settlements',
      error: { detail: 'Settlement service unavailable' },
    });

    const settleBtn = host.querySelector('.settle-btn') as HTMLButtonElement;
    settleBtn.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(settlementCalls).toHaveLength(1);
    expect(host.querySelector('.error-banner[role="alert"]')?.textContent).toContain(
      'Settlement service unavailable',
    );
  });

  it('unlinks filtered itinerary_item_id in Quick Add when user picks a different day', async () => {
    routeQueryParams = { itemId: 'item-day1' };
    const baseTrip = makeTripDetail();
    tripOverride = {
      days: [
        {
          ...baseTrip.days[0],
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
                  id: 'item-day1',
                  day_option_id: 'opt-1',
                  type: 'SPOT',
                  sort_order: 0,
                  title: 'Senso-ji',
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
        baseTrip.days[1],
      ],
    };

    const fixture = TestBed.createComponent(ExpensesPageComponent);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const daySelect = fixture.debugElement.query(
      By.css('mat-select[name="tripDayId"]'),
    ).componentInstance as MatSelect;
    expect(daySelect.value).toBe('day-1');

    daySelect.selectionChange.emit(new MatSelectChange(daySelect, 'day-2'));
    const titleInput = host.querySelector('input[name="title"]') as HTMLInputElement;
    titleInput.value = 'Day 2 Souvenir';
    titleInput.dispatchEvent(new Event('input'));
    const amountInput = host.querySelector('input[name="amount"]') as HTMLInputElement;
    amountInput.value = '1500';
    amountInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    (host.querySelector('.quick-card button[type="submit"]') as HTMLButtonElement).click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();

    expect(createCalls).toHaveLength(1);
    expect(createCalls[0].payload).toEqual(
      expect.objectContaining({
        trip_day_id: 'day-2',
        itinerary_item_id: null,
      }),
    );
  });

  it('locks mutating controls across offline and server-unreachable modes without duplicate in-page banner or disabled-button tooltips (T-24, T-30)', async () => {
    const fixture = TestBed.createComponent(ExpensesPageComponent);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const network = TestBed.inject(NetworkStatusService);
    const connectivity = TestBed.inject(ConnectivityService);
    network.isOnline.set(false);
    fixture.detectChanges();

    expect(host.querySelector('.offline-notice')).toBeNull();
    const submitBtn = host.querySelector('.quick-card button[type="submit"]') as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);
    expect(submitBtn.hasAttribute('title')).toBe(false);

    // Online again, but server-unreachable also locks mutations until recovery
    network.isOnline.set(true);
    const timeoutErr = new Error('Timed out');
    timeoutErr.name = 'TimeoutError';
    connectivity.recordApiFailure(timeoutErr);
    fixture.detectChanges();
    expect(submitBtn.disabled).toBe(true);

    connectivity.reset();
    fixture.detectChanges();

    const tablist = host.querySelector('.mobile-expense-tabs[role="tablist"]') as HTMLElement;
    const tabs = Array.from(tablist.querySelectorAll('[role="tab"]')) as HTMLButtonElement[];
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');
    tablist.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    fixture.detectChanges();
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    tablist.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges();
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');
  });
});
