import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  OnDestroy,
  OnInit,
  signal,
  untracked,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

import { ISO_CURRENCY_CODE_LENGTH } from '../../core/constants/app-limits';
import {
  buildQuickCurrencyOptions,
  QuickCurrencyOption,
} from '../../core/constants/travel-options';
import {
  FxRateResolverService,
  FxResolutionStatus,
} from '../../core/fx/fx-rate-resolver.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { ExpenseCategory, ExpenseItem, TripDay, TripMember } from '../../core/models/tripilot.models';
import { ConnectivityService } from '../../core/network/connectivity.service';
import { NetworkStatusService } from '../../core/network/network-status.service';
import { isIncompleteNumberInput, readInputValue } from '../../core/utils/form-events.utils';
import { extractApiErrorMessage } from '../../core/utils/http-error.utils';
import { handleTablistKeydown } from '../../core/utils/keyboard-nav.utils';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_COLORS,
  expenseCategoryKey,
  findTripDayIdForItem,
  formatCurrencyAmount,
  formatLocalIsoDate,
  roundFxRate,
} from '../../core/utils/travel-format.utils';
import {
  MobileExpenseTab,
  resolveInitialMobileExpenseTab,
} from '../../core/utils/trip-context.utils';
import { AppConfirmModalComponent } from '../../shared/confirm-modal.component';
import { AppSelectComponent, SelectOption } from '../../shared/select-input.component';
import { TripSubnavComponent } from '../../shared/trip-subnav.component';
import { AuthStore } from '../../state/auth.store';
import { ExpenseStore } from '../../state/expense.store';
import { ItineraryStore } from '../../state/itinerary.store';
import { ExpenseCompanionsCardComponent } from './expense-companions-card.component';
import { ExpenseEditModalComponent } from './expense-edit-modal.component';
import { ExpenseSplitDraft } from './expense-split-draft';
import { ExpenseSplitEditorComponent } from './expense-split-editor.component';
import {
  computeMemberLedgerStats,
  computeMinimumCashFlowTransfers,
  formatSettlementCopyText,
  SettlementTransfer,
} from './expense-split.utils';
import { TripMembersModalComponent } from './trip-members-modal.component';

/** Low-friction per-trip expense ledger with instant currency conversion. */
@Component({
  selector: 'app-expenses-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    AppConfirmModalComponent,
    AppSelectComponent,
    ExpenseCompanionsCardComponent,
    ExpenseEditModalComponent,
    ExpenseSplitEditorComponent,
    TripMembersModalComponent,
    TripSubnavComponent,
  ],
  templateUrl: './expenses-page.component.html',
  styleUrl: './expenses-page.component.css',
})
export class ExpensesPageComponent implements OnInit, OnDestroy {
  protected readonly expenseStore = inject(ExpenseStore);
  protected readonly itineraryStore = inject(ItineraryStore);
  private readonly authStore = inject(AuthStore);
  protected readonly i18n = inject(I18nService);
  private readonly network = inject(NetworkStatusService);
  private readonly connectivity = inject(ConnectivityService);
  private readonly fxResolver = inject(FxRateResolverService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly isOfflineReadOnly = computed(
    () =>
      !this.network.isOnline() ||
      this.connectivity.isServerUnreachable() ||
      this.expenseStore.usingOfflineCache(),
  );

  protected readonly tripId = signal('');
  protected readonly showMore = signal(false);
  protected readonly mobileTab = signal<MobileExpenseTab>('add');
  private readonly mobileTabTouched = signal(false);
  protected readonly justAddedFeedback = signal(false);
  protected readonly submitting = signal(false);
  protected readonly fetchingRate = signal(false);
  protected readonly fxStatus = signal<FxResolutionStatus>('same');
  protected readonly manualRateRequired = signal(false);
  protected readonly quickRateError = signal(false);
  protected readonly pendingDeleteExpense = signal<{ id: string; title: string } | null>(null);
  protected readonly deletingExpense = signal(false);
  protected readonly editingExpense = signal<ExpenseItem | null>(null);
  protected readonly membersModalOpen = signal(false);
  protected readonly pendingSharedMode = signal(false);
  protected readonly memberBusy = signal(false);
  protected readonly memberError = signal<string | null>(null);
  protected readonly splitDraft = new ExpenseSplitDraft();
  protected readonly categories = EXPENSE_CATEGORIES;
  protected readonly categoryColors = EXPENSE_CATEGORY_COLORS;
  protected readonly categoryKey = expenseCategoryKey;
  protected readonly formatCurrencyAmount = formatCurrencyAmount;
  protected readonly readInputValue = readInputValue;

  private quickRateSeq = 0;
  private feedbackTimer: ReturnType<typeof setTimeout> | null = null;

  protected readonly title = signal('');
  protected readonly amountText = signal('');
  protected readonly amount = computed<number | null>(() => {
    const raw = this.amountText().trim();
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  });
  protected readonly currency = signal('JPY');
  protected readonly exchangeRateText = signal('1');
  protected readonly exchangeRate = computed<number | null>(() => {
    const raw = this.exchangeRateText().trim();
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : null;
  });
  protected readonly selectedDayId = signal('');
  protected readonly category = signal<ExpenseCategory>('FOOD');
  protected readonly paymentMethod = signal('');
  protected readonly notes = signal('');

  protected readonly homeCurrency = computed(() =>
    (
      this.expenseStore.summary()?.home_currency ||
      this.authStore.profile()?.home_currency ||
      'TWD'
    )
      .trim()
      .toUpperCase(),
  );

  protected readonly isQuickForeign = computed(
    () => (this.currency().trim() || 'JPY').toUpperCase() !== this.homeCurrency(),
  );

  protected readonly tripDays = computed<TripDay[]>(() => {
    const days = this.itineraryStore.trip()?.days ?? [];
    return [...days].sort((a, b) => a.day_index - b.day_index);
  });

  protected readonly dayIndexById = computed(() => {
    const map = new Map<string, number>();
    for (const day of this.tripDays()) {
      map.set(day.id, day.day_index);
    }
    return map;
  });

  protected readonly previewHomeAmount = computed<string | null>(() => {
    const amt = this.amount();
    const rate = this.isQuickForeign() ? this.exchangeRate() : 1;
    if (!amt || !rate) return null;
    return formatCurrencyAmount(amt * rate, this.homeCurrency(), this.i18n.locale());
  });

  protected readonly currencyOptions = computed<QuickCurrencyOption[]>(() =>
    buildQuickCurrencyOptions([
      this.itineraryStore.trip()?.default_currency,
      this.homeCurrency(),
      this.currency(),
    ]),
  );

  protected readonly currencySelectOptions = computed<readonly SelectOption[]>(() => {
    const isZh = this.i18n.locale() === 'zh-TW';
    return this.currencyOptions().map((opt) => ({
      value: opt.code,
      label: isZh ? opt.labelZh : opt.labelEn,
    }));
  });

  protected readonly daySelectOptions = computed<readonly SelectOption[]>(() => [
    { value: '', label: this.i18n.t('expenses.unassignedDay') },
    ...this.tripDays().map((day) => ({
      value: day.id,
      label: this.i18n.t('expenses.dayOption', {
        day: day.day_index,
        date: day.date.slice(5),
      }),
    })),
  ]);

  protected readonly members = computed<readonly TripMember[]>(
    () => this.expenseStore.summary()?.members ?? [],
  );

  protected readonly hasCompanions = computed(() => this.members().length > 1);

  protected readonly memberById = computed(() => {
    const map = new Map<string, TripMember>();
    for (const m of this.members()) {
      map.set(m.id, m);
    }
    return map;
  });

  protected readonly memberStats = computed(() => {
    const summary = this.expenseStore.summary();
    return computeMemberLedgerStats(
      this.members(),
      summary?.items ?? [],
      summary?.settlements ?? [],
    );
  });

  protected readonly settlementTransfers = computed(() =>
    computeMinimumCashFlowTransfers(this.memberStats()),
  );

  protected readonly filteredMemberName = computed(() => {
    const memberId = this.expenseStore.selectedMemberId();
    if (!memberId) return null;
    return this.memberById().get(memberId)?.name ?? null;
  });

  constructor() {
    effect(() => {
      const tripMembers = this.members();
      untracked(() => this.splitDraft.syncMembers(tripMembers));
    });
  }

  protected readonly originalCurrencyTotals = computed(() => {
    const summary = this.expenseStore.summary();
    if (!summary || summary.items.length === 0) {
      return [];
    }
    const totals = new Map<string, number>();
    for (const exp of summary.items) {
      const cur = exp.currency_original.toUpperCase();
      totals.set(cur, (totals.get(cur) ?? 0) + (Number(exp.amount_original) || 0));
    }
    // Only show breakdown when spending occurs in a foreign currency or multiple currencies.
    if (totals.size === 1 && totals.has(summary.home_currency.toUpperCase())) {
      return [];
    }
    return Array.from(totals.entries())
      .map(([currency, total]) => ({
        currency,
        total,
        totalFormatted: formatCurrencyAmount(total, currency, this.i18n.locale()),
      }))
      .sort((a, b) => b.total - a.total);
  });

  protected readonly filteredItemTitle = computed(() => {
    const itemId = this.expenseStore.selectedItemId();
    if (!itemId) {
      return null;
    }
    const trip = this.itineraryStore.trip();
    if (trip) {
      for (const day of trip.days) {
        for (const opt of day.options) {
          const found = opt.items.find((it) => it.id === itemId);
          if (found) {
            return found.title;
          }
        }
      }
    }
    return itemId;
  });

  protected readonly categoryEntries = computed(() => {
    const summary = this.expenseStore.summary();
    if (!summary) return [];
    const total = Math.max(0.01, Number(summary.total_home_amount));
    return Object.entries(summary.by_category)
      .map(([cat, amt]) => {
        const category = cat as ExpenseCategory;
        return {
          category,
          amount: amt,
          percent: Math.min(100, Math.round((Number(amt) / total) * 100)),
          color: EXPENSE_CATEGORY_COLORS[category] ?? 'var(--category-other)',
        };
      })
      .sort((a, b) => Number(b.amount) - Number(a.amount));
  });

  async ngOnInit(): Promise<void> {
    const id = this.route.snapshot.paramMap.get('tripId') ?? '';
    const itemId = this.route.snapshot.queryParamMap.get('itemId');
    this.tripId.set(id);
    this.expenseStore.setItemFilter(itemId);
    const cachedTrip = this.itineraryStore.trip()?.id === id ? this.itineraryStore.trip() : null;
    this.mobileTab.set(
      resolveInitialMobileExpenseTab({
        hasItemFilter: Boolean(itemId),
        isOfflineReadOnly: this.isOfflineReadOnly(),
        trip: cachedTrip,
      }),
    );
    if (!id) return;

    await Promise.all([
      this.expenseStore.loadExpenses(id),
      cachedTrip ? Promise.resolve() : this.itineraryStore.loadTrip(id),
    ]);

    if (!this.mobileTabTouched()) {
      this.mobileTab.set(
        resolveInitialMobileExpenseTab({
          hasItemFilter: Boolean(itemId),
          isOfflineReadOnly: this.isOfflineReadOnly(),
          trip: this.itineraryStore.trip(),
        }),
      );
    }

    if (itemId) {
      const matchedDayId = findTripDayIdForItem(this.tripDays(), itemId);
      if (matchedDayId) {
        this.selectedDayId.set(matchedDayId);
      }
    } else if (!this.selectedDayId()) {
      const todayIso = formatLocalIsoDate();
      const todayDay = this.tripDays().find((day) => day.date === todayIso);
      if (todayDay) {
        this.selectedDayId.set(todayDay.id);
      }
    }

    const tripCurrency = this.itineraryStore.trip()?.default_currency;
    if (tripCurrency) {
      this.currency.set(tripCurrency);
    }
    await this.resolveQuickRate(this.currency());
  }

  ngOnDestroy(): void {
    if (this.feedbackTimer) {
      clearTimeout(this.feedbackTimer);
      this.feedbackTimer = null;
    }
    this.expenseStore.setItemFilter(null);
    this.expenseStore.setMemberFilter(null);
  }

  protected setMobileTab(tab: MobileExpenseTab): void {
    this.mobileTabTouched.set(true);
    this.mobileTab.set(tab);
    if (tab === 'ledger') {
      this.justAddedFeedback.set(false);
    }
  }

  protected onTablistKeydown(event: KeyboardEvent): void {
    handleTablistKeydown(event, event.currentTarget as HTMLElement);
  }

  protected async executeDeleteExpense(): Promise<void> {
    const target = this.pendingDeleteExpense();
    if (!target) {
      return;
    }
    this.deletingExpense.set(true);
    try {
      await this.expenseStore.deleteExpense(this.tripId(), target.id);
      this.pendingDeleteExpense.set(null);
    } finally {
      this.deletingExpense.set(false);
    }
  }

  protected clearItemFilter(): void {
    this.expenseStore.setItemFilter(null);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { itemId: null },
      queryParamsHandling: 'merge',
    });
  }

  protected onAmountInput(event: Event): void {
    if (isIncompleteNumberInput(event)) {
      return;
    }
    const nextText = readInputValue(event);
    this.amountText.set(nextText);
    const num = Number(nextText);
    this.splitDraft.onTotalOrCurrencyChange(
      Number.isFinite(num) && num > 0 ? num : 0,
      this.currency(),
    );
  }

  protected onRateInput(event: Event): void {
    if (isIncompleteNumberInput(event)) {
      return;
    }
    this.quickRateError.set(false);
    this.exchangeRateText.set(readInputValue(event));
  }

  protected onCurrencyChange(code: string): void {
    this.currency.set(code);
    this.splitDraft.onTotalOrCurrencyChange(this.amount() ?? 0, code);
    const upper = code.trim().toUpperCase();
    if (upper.length === ISO_CURRENCY_CODE_LENGTH) {
      void this.resolveQuickRate(upper);
    }
  }

  protected applyTotalFromSplit(sum: number): void {
    const rounded = Math.round(sum * 100) / 100;
    this.amountText.set(String(rounded));
    this.splitDraft.onTotalOrCurrencyChange(rounded, this.currency());
  }

  protected openMembersModal(): void {
    this.pendingSharedMode.set(false);
    this.memberError.set(null);
    this.membersModalOpen.set(true);
  }

  protected openMembersForShared(): void {
    this.pendingSharedMode.set(true);
    this.memberError.set(null);
    this.membersModalOpen.set(true);
  }

  protected closeMembersModal(): void {
    this.pendingSharedMode.set(false);
    this.membersModalOpen.set(false);
  }

  protected async handleAddMember(name: string): Promise<void> {
    this.memberBusy.set(true);
    this.memberError.set(null);
    try {
      await this.expenseStore.addMember(this.tripId(), { name });
      if (this.pendingSharedMode() && this.members().length > 1) {
        this.splitDraft.setSplitType(
          'EQUAL',
          this.amount() ?? 0,
          this.currency(),
          this.members(),
        );
        this.pendingSharedMode.set(false);
      }
    } catch (err) {
      this.memberError.set(extractApiErrorMessage(err, 'Failed to add companion'));
    } finally {
      this.memberBusy.set(false);
    }
  }

  protected async handleRenameMember(ev: { memberId: string; name: string }): Promise<void> {
    this.memberBusy.set(true);
    this.memberError.set(null);
    try {
      await this.expenseStore.updateMember(this.tripId(), ev.memberId, { name: ev.name });
    } catch (err) {
      this.memberError.set(extractApiErrorMessage(err, 'Failed to rename companion'));
    } finally {
      this.memberBusy.set(false);
    }
  }

  protected async handleDeleteMember(memberId: string): Promise<void> {
    this.memberBusy.set(true);
    this.memberError.set(null);
    try {
      await this.expenseStore.deleteMember(this.tripId(), memberId);
    } catch (err) {
      this.memberError.set(extractApiErrorMessage(err, 'Failed to delete companion'));
    } finally {
      this.memberBusy.set(false);
    }
  }

  protected toggleMemberFilter(memberId: string): void {
    this.expenseStore.setMemberFilter(
      this.expenseStore.selectedMemberId() === memberId ? null : memberId,
    );
  }

  protected async handleMarkSettled(transfer: SettlementTransfer): Promise<void> {
    try {
      await this.expenseStore.addSettlement(this.tripId(), {
        from_member_id: transfer.from.id,
        to_member_id: transfer.to.id,
        amount_home: transfer.amountHome,
      });
    } catch {
      // Error is recorded on ExpenseStore and rendered in the page error banner.
    }
  }

  protected async handleUndoSettlement(settlementId: string): Promise<void> {
    await this.expenseStore.deleteSettlement(this.tripId(), settlementId);
  }

  protected copySettlementSummary(): void {
    const text = formatSettlementCopyText(
      this.itineraryStore.trip()?.title ?? '',
      this.homeCurrency(),
      this.settlementTransfers(),
      {
        heading: this.i18n.t('expenses.companions.title'),
        settledAll: this.i18n.t('expenses.settlement.allSettled'),
        arrowText: this.i18n.t('expenses.settlement.copyArrow'),
      },
      (amt, cur) => formatCurrencyAmount(amt, cur, this.i18n.locale()),
    );
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text);
    }
  }

  protected async resolveQuickRate(overrideCode?: string): Promise<void> {
    const src = (overrideCode || this.currency() || 'JPY').trim().toUpperCase();
    const dst = this.homeCurrency();
    const seq = ++this.quickRateSeq;
    if (src.length !== ISO_CURRENCY_CODE_LENGTH || dst.length !== ISO_CURRENCY_CODE_LENGTH) {
      return;
    }
    if (src === dst) {
      this.fxStatus.set('same');
      this.manualRateRequired.set(false);
      this.quickRateError.set(false);
      this.exchangeRateText.set('1');
      this.fetchingRate.set(false);
      return;
    }
    this.fetchingRate.set(true);
    this.quickRateError.set(false);
    try {
      const res = await this.fxResolver.resolve(src, dst);
      if (seq !== this.quickRateSeq) {
        return;
      }
      this.fxStatus.set(res.status);
      this.manualRateRequired.set(res.manualRequired);
      this.exchangeRateText.set(res.rate !== null ? String(roundFxRate(res.rate)) : '');
    } finally {
      if (seq === this.quickRateSeq) {
        this.fetchingRate.set(false);
      }
    }
  }

  protected toggleCategoryFilter(cat: ExpenseCategory): void {
    this.expenseStore.setCategoryFilter(
      this.expenseStore.selectedCategory() === cat ? 'ALL' : cat,
    );
  }

  protected async submitExpense(): Promise<void> {
    const title = this.title().trim();
    const amount = this.amount();
    const upperCurrency = (this.currency().trim() || 'JPY').toUpperCase();
    const home = this.homeCurrency();
    const rate = upperCurrency === home ? 1 : this.exchangeRate();
    if (!title || !amount || amount <= 0) {
      return;
    }
    if (!this.splitDraft.isBalanced(amount)) {
      return;
    }
    if (rate === null || rate <= 0) {
      this.quickRateError.set(true);
      return;
    }

    const chosenDayId = this.selectedDayId() || null;
    const filteredItemId = this.expenseStore.selectedItemId();
    // Avoid backend 400 when user assigns an expense to a day that differs from the filtered item.
    const itemDayId = filteredItemId ? findTripDayIdForItem(this.tripDays(), filteredItemId) : null;
    const linkedItemId =
      filteredItemId && (!chosenDayId || !itemDayId || chosenDayId === itemDayId)
        ? filteredItemId
        : null;
    const splitPayload = this.splitDraft.buildPayload(
      amount,
      upperCurrency,
      this.hasCompanions(),
    );

    this.submitting.set(true);
    try {
      const added = await this.expenseStore.addExpense(this.tripId(), {
        trip_day_id: chosenDayId,
        itinerary_item_id: linkedItemId,
        title,
        category: this.category(),
        amount_original: amount,
        currency_original: upperCurrency,
        exchange_rate: rate,
        payment_method: this.paymentMethod().trim() || null,
        notes: this.notes().trim() || null,
        ...splitPayload,
      });
      if (added !== false && !this.expenseStore.error()) {
        if (upperCurrency !== home) {
          this.fxResolver.cacheRate(upperCurrency, home, rate);
        }
        this.title.set('');
        this.amountText.set('');
        this.notes.set('');
        this.splitDraft.reset(this.members(), 0, upperCurrency);
        this.justAddedFeedback.set(true);
        if (this.feedbackTimer) {
          clearTimeout(this.feedbackTimer);
        }
        this.feedbackTimer = setTimeout(() => {
          this.justAddedFeedback.set(false);
          this.feedbackTimer = null;
        }, 3500);
      }
    } finally {
      this.submitting.set(false);
    }
  }
}
