import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';

import { ISO_CURRENCY_CODE_LENGTH } from '../../core/constants/app-limits';
import {
  COMMON_CURRENCIES,
  QuickCurrencyOption,
} from '../../core/constants/travel-options';
import {
  FxRateResolverService,
  FxResolutionStatus,
} from '../../core/fx/fx-rate-resolver.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import {
  ExpenseCategory,
  ExpenseSplitType,
  ItineraryItem,
  TripMember,
} from '../../core/models/tripilot.models';
import { isIncompleteNumberInput, readInputValue } from '../../core/utils/form-events.utils';
import { extractApiErrorMessage } from '../../core/utils/http-error.utils';
import {
  EXPENSE_CATEGORIES,
  expenseCategoryKey,
  formatCurrencyAmount,
  mapItemTypeToExpenseCategory,
  roundFxRate,
} from '../../core/utils/travel-format.utils';
import { AppModalComponent } from '../../shared/modal.component';
import { AppSelectComponent, SelectOption } from '../../shared/select-input.component';
import { ExpenseStore } from '../../state/expense.store';
import { ExpenseSplitDraft } from './expense-split-draft';
import { ExpenseSplitEditorComponent } from './expense-split-editor.component';
import { TripMembersModalComponent } from './trip-members-modal.component';

interface QuickExpenseSnapshot {
  title: string;
  amountText: string;
  currency: string;
  exchangeRateText: string;
  category: ExpenseCategory;
  paymentMethod: string;
  notes: string;
  splitType: ExpenseSplitType;
  paidByMemberId: string | null;
  selectedMemberIds: string[];
  exactAmounts: [string, number][];
}

/** Low-friction modal for logging an expense directly from an itinerary card. */
@Component({
  selector: 'app-quick-expense-modal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AppModalComponent,
    AppSelectComponent,
    ExpenseSplitEditorComponent,
    TripMembersModalComponent,
    TranslatePipe,
  ],
  template: `
    <app-modal
      #modal
      [open]="open()"
      [title]="'expenses.quickModalTitle' | t"
      [dirty]="isDirty()"
      (closed)="closed.emit()"
    >
      @if (expenseStore.error(); as err) {
        <div class="error-banner" role="alert">
          <span>{{ err }}</span>
          <button
            type="button"
            class="error-dismiss"
            [attr.aria-label]="'common.close' | t"
            (click)="expenseStore.clearError()"
          >
            <span class="ms-icon sm" aria-hidden="true">close</span>
          </button>
        </div>
      }

      @if (item(); as stop) {
        <div class="linked-banner">
          <span class="ms-icon sm" aria-hidden="true">pin_drop</span>
          <span class="linked-label">{{ 'expenses.linkedItem' | t }}:</span>
          <strong class="linked-title">{{ stop.title }}</strong>
        </div>
      }

      <form class="form" (submit)="$event.preventDefault(); submit()">
        <label class="field">
          <span class="field-label">
            {{ 'expenses.field.title' | t }} <em class="req">*</em>
          </span>
          <input
            type="text"
            class="input-control"
            [value]="title()"
            (input)="title.set(readInputValue($event))"
            name="title"
            [placeholder]="'expenses.itemPlaceholder' | t"
            required
          />
        </label>

        <div class="amount-grid">
          <label class="field">
            <span class="field-label">
              {{ 'expenses.field.amount' | t }} <em class="req">*</em>
            </span>
            <input
              type="number"
              inputmode="decimal"
              step="any"
              min="0.01"
              class="input-control tabular-nums"
              [value]="amountText()"
              (input)="onAmountInput($event)"
              name="amount"
              placeholder="0"
              required
            />
          </label>

          <div class="field">
            <span class="field-label">
              {{ 'expenses.field.currency' | t }} <em class="req">*</em>
            </span>
            <app-select
              name="currency"
              [ariaLabel]="'expenses.field.currency' | t"
              [panelWidth]="null"
              [options]="currencySelectOptions()"
              [value]="currency()"
              (valueChange)="onCurrencyChange($event)"
            />
          </div>
        </div>

        @if (isForeignCurrency()) {
          @if (manualRateRequired()) {
            <div class="fx-warning-banner" role="alert">
              <span class="ms-icon sm" aria-hidden="true">warning</span>
              <span>{{ 'fx.unavailableHint' | t }}</span>
            </div>
          }

          <label class="field" [class.has-error]="rateError()">
            <span class="field-label">
              {{ 'expenses.rateLabel' | t }} (1 {{ currency() }} → {{ homeCurrency() }})
              @if (manualRateRequired()) {
                <em class="req">*</em>
              }
            </span>
            <div class="rate-box">
              <input
                type="number"
                inputmode="decimal"
                step="any"
                min="0.000001"
                class="tabular-nums"
                [value]="exchangeRateText()"
                (input)="onRateInput($event)"
                name="exchangeRate"
                placeholder="0"
              />
              <button
                type="button"
                class="fx-btn"
                [disabled]="fetchingRate()"
                [attr.aria-label]="'fx.refresh' | t"
                (click)="resolveRate()"
              >
                <span class="ms-icon sm" [class.spin]="fetchingRate()" aria-hidden="true">
                  sync
                </span>
              </button>
            </div>
            @if (fetchingRate()) {
              <small class="fx-hint">{{ 'fx.loading' | t }}</small>
            } @else if (fxStatus() === 'cached') {
              <small class="fx-hint cached">{{ 'fx.cachedHint' | t }}</small>
            } @else if (fxStatus() === 'live') {
              <small class="fx-hint">{{ 'fx.liveHint' | t }}</small>
            }
            @if (rateError()) {
              <small class="err-msg">{{ 'fx.errRateRequired' | t }}</small>
            }
          </label>
        }

        @if (previewHomeAmount() !== null && isForeignCurrency()) {
          <div class="preview-line tabular-nums">
            <span>≈ {{ homeCurrency() }} {{ previewHomeAmount() }}</span>
          </div>
        }

        <div class="field">
          <span class="field-label">{{ 'expenses.field.category' | t }}</span>
          <div class="cat-chips">
            @for (cat of categories; track cat) {
              <button
                type="button"
                class="cat-chip"
                [class.active]="category() === cat"
                (click)="category.set(cat)"
              >
                {{ categoryKey(cat) | t }}
              </button>
            }
          </div>
        </div>

        <div class="extra-row">
          <label class="field">
            <span class="field-label">{{ 'expenses.field.paymentMethod' | t }}</span>
            <input
              type="text"
              class="input-control"
              [value]="paymentMethod()"
              (input)="paymentMethod.set(readInputValue($event))"
              name="paymentMethod"
              [placeholder]="'expenses.field.paymentPlaceholder' | t"
            />
          </label>

          <label class="field">
            <span class="field-label">{{ 'expenses.field.notes' | t }}</span>
            <input
              type="text"
              class="input-control"
              [value]="notes()"
              (input)="notes.set(readInputValue($event))"
              name="notes"
              [placeholder]="'expenses.field.notesPlaceholder' | t"
            />
          </label>
        </div>

        <app-expense-split-editor
          [members]="members()"
          [totalOriginal]="amount()"
          [currency]="currency()"
          [splitType]="splitDraft.splitType()"
          [paidByMemberId]="splitDraft.paidByMemberId()"
          [selectedMemberIds]="splitDraft.selectedMemberIds()"
          [exactAmounts]="splitDraft.exactAmounts()"
          [lockedMemberIds]="splitDraft.lockedMemberIds()"
          [disabled]="submitting()"
          (splitTypeChange)="splitDraft.setSplitType($event, amount() ?? 0, currency(), members())"
          (paidByMemberIdChange)="splitDraft.paidByMemberId.set($event)"
          (participantToggled)="splitDraft.toggleParticipant($event, amount() ?? 0, currency())"
          (exactAmountChange)="
            splitDraft.updateExactAmount($event.memberId, $event.amount, amount() ?? 0, currency())
          "
          (lockToggled)="splitDraft.toggleLock($event, amount() ?? 0, currency())"
          (assignRemaining)="splitDraft.assignRemainingToMember($event, amount() ?? 0)"
          (updateTotalToExactSum)="applyTotalFromSplit($event)"
          (manageMembers)="openMembersModal()"
          (requestSharedSetup)="openMembersForShared()"
        />

        <div class="modal-actions">
          <button type="button" class="btn-ghost" (click)="modal.requestClose()">
            {{ 'common.cancel' | t }}
          </button>
          <button
            type="submit"
            class="btn-primary"
            [disabled]="
              submitting() ||
              fetchingRate() ||
              !splitDraft.isBalanced(amount() ?? 0) ||
              (isForeignCurrency() && exchangeRate() === null)
            "
          >
            + {{ 'common.add' | t }}
          </button>
        </div>
      </form>

      <app-trip-members-modal
        [open]="membersModalOpen()"
        [members]="members()"
        [busy]="memberBusy()"
        [error]="memberError()"
        (closed)="closeMembersModal()"
        (addMember)="handleAddMember($event)"
        (renameMember)="handleRenameMember($event)"
        (deleteMember)="handleDeleteMember($event)"
      />
    </app-modal>
  `,
  styles: `
    .linked-banner {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 8px 10px;
      margin-bottom: var(--space-3);
      border-radius: var(--radius-sm);
      background: var(--color-accent-soft);
      color: var(--color-heading);
      font-size: 0.8125rem;
    }
    .linked-label {
      color: var(--color-text-secondary);
      white-space: nowrap;
    }
    .linked-title {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .form {
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
    }
    .field {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .field-label {
      font-size: 0.72rem;
      font-weight: 600;
      color: var(--color-text-secondary);
    }
    .req {
      color: var(--color-danger);
      font-style: normal;
      font-weight: 600;
    }
    .input-control {
      width: 100%;
      height: 40px;
      padding: 9px 11px;
      border: 1px solid var(--color-border);
      border-radius: var(--radius-sm);
      background-color: var(--color-surface);
      color: var(--color-text-primary);
      font: inherit;
      /* Prevent iOS Safari auto-zoom on <16px inputs; desktop scales down at 640px. */
      font-size: 1rem;
    }
    .amount-grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 138px;
      gap: 10px;
    }
    .preview-line {
      margin-top: -4px;
      font-size: 0.78rem;
      font-weight: 600;
      color: var(--color-heading);
    }
    .fx-warning-banner {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 8px 10px;
      border-radius: var(--radius-sm);
      background: var(--color-danger-soft);
      border: 1px solid var(--color-danger);
      color: var(--color-danger);
      font-size: 0.78rem;
      font-weight: 600;
    }
    .rate-box {
      display: flex;
      align-items: center;
      gap: 4px;
      height: 40px;
      padding: 0 6px 0 11px;
      border: 1px solid var(--color-border);
      border-radius: var(--radius-sm);
      background-color: var(--color-surface);
    }
    .rate-box:focus-within {
      border-color: var(--color-primary);
      box-shadow: 0 0 0 3px var(--color-primary-tint);
    }
    .rate-box input,
    .field.has-error .rate-box input {
      width: 100%;
      height: 100%;
      min-width: 0;
      padding: 0;
      border: none;
      border-radius: 0;
      background: transparent;
      color: var(--color-text-primary);
      font: inherit;
      /* Prevent iOS Safari auto-zoom on <16px inputs; desktop scales down at 640px. */
      font-size: 1rem;
      outline: none;
      box-shadow: none;
      -moz-appearance: textfield;
      appearance: textfield;
    }
    .rate-box input:focus,
    .rate-box input:focus-visible {
      outline: none;
      box-shadow: none;
    }
    .rate-box input::-webkit-outer-spin-button,
    .rate-box input::-webkit-inner-spin-button {
      -webkit-appearance: none;
      margin: 0;
    }
    .field.has-error .rate-box {
      border-color: var(--color-danger);
    }
    .fx-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 26px;
      height: 26px;
      padding: 0;
      border: none;
      border-radius: var(--radius-sm);
      background: transparent;
      color: var(--color-heading);
      cursor: pointer;
      flex-shrink: 0;
    }
    .fx-hint {
      font-size: 0.74rem;
      color: var(--color-text-muted);
    }
    .fx-hint.cached {
      color: var(--color-accent-ink);
      font-weight: 500;
    }
    .cat-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .cat-chip {
      padding: 5px 11px;
      border: 1px solid var(--color-border);
      border-radius: var(--radius-sm);
      background: var(--color-bg);
      color: var(--color-text-secondary);
      font: inherit;
      font-size: 0.75rem;
      font-weight: 600;
      cursor: pointer;
    }
    .cat-chip.active {
      background: var(--color-primary);
      border-color: var(--color-primary);
      color: var(--color-on-primary);
    }
    .extra-row {
      display: grid;
      grid-template-columns: 1fr;
      gap: 10px;
    }
    @media (min-width: 480px) {
      .extra-row {
        grid-template-columns: 1fr 1fr;
      }
    }
    .modal-actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
      margin-top: 4px;
    }
    .fx-btn:focus-visible,
    .cat-chip:focus-visible {
      outline: 2px solid var(--color-focus-ring);
      outline-offset: 2px;
    }
    @media (min-width: 640px) {
      .input-control {
        font-size: 0.875rem;
      }
      .rate-box input {
        font-size: 0.8125rem;
      }
    }
  `,
})
export class QuickExpenseModalComponent {
  readonly open = input<boolean>(false);
  readonly tripId = input.required<string>();
  readonly tripDayId = input<string | null>(null);
  readonly item = input<ItineraryItem | null>(null);
  readonly defaultCurrency = input<string>('JPY');
  readonly homeCurrency = input<string>('TWD');

  readonly closed = output<void>();
  readonly saved = output<void>();

  private readonly fxResolver = inject(FxRateResolverService);
  protected readonly expenseStore = inject(ExpenseStore);
  protected readonly i18n = inject(I18nService);

  protected readonly categories = EXPENSE_CATEGORIES;
  protected readonly categoryKey = expenseCategoryKey;
  protected readonly readInputValue = readInputValue;
  protected readonly submitting = signal(false);
  protected readonly fetchingRate = signal(false);
  protected readonly fxStatus = signal<FxResolutionStatus>('same');
  protected readonly manualRateRequired = signal(false);
  protected readonly rateError = signal(false);
  private rateSeq = 0;
  private rateEditedByUser = false;
  private readonly baseline = signal<QuickExpenseSnapshot | null>(null);

  protected readonly currencyOptions = computed<QuickCurrencyOption[]>(() => {
    const list: QuickCurrencyOption[] = [...COMMON_CURRENCIES];
    for (const code of [this.defaultCurrency(), this.homeCurrency()]) {
      const upper = code?.trim().toUpperCase();
      if (
        upper &&
        upper.length === ISO_CURRENCY_CODE_LENGTH &&
        !list.some((c) => c.code === upper)
      ) {
        list.unshift({ code: upper, labelEn: upper, labelZh: upper });
      }
    }
    return list;
  });

  protected readonly currencySelectOptions = computed<readonly SelectOption[]>(() => {
    const isZh = this.i18n.locale() === 'zh-TW';
    return this.currencyOptions().map((opt) => ({
      value: opt.code,
      label: isZh ? opt.labelZh : opt.labelEn,
    }));
  });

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
  protected readonly isForeignCurrency = computed(() => {
    const src = (this.currency().trim() || 'JPY').toUpperCase();
    const dst = (this.homeCurrency().trim() || 'TWD').toUpperCase();
    return src !== dst;
  });
  protected readonly category = signal<ExpenseCategory>('FOOD');
  protected readonly paymentMethod = signal('');
  protected readonly notes = signal('');
  protected readonly splitDraft = new ExpenseSplitDraft();
  protected readonly membersModalOpen = signal(false);
  protected readonly pendingSharedMode = signal(false);
  protected readonly memberBusy = signal(false);
  protected readonly memberError = signal<string | null>(null);

  protected readonly members = computed<readonly TripMember[]>(() => {
    const summary = this.expenseStore.summary();
    return summary?.trip_id === this.tripId() ? (summary.members ?? []) : [];
  });
  protected readonly hasCompanions = computed(() => this.members().length > 1);

  protected readonly previewHomeAmount = computed<string | null>(() => {
    const amt = this.amount();
    const rate = this.exchangeRate();
    if (!amt || !rate) {
      return null;
    }
    return formatCurrencyAmount(amt * rate, this.homeCurrency(), this.i18n.locale());
  });

  protected readonly isDirty = computed(() => {
    if (!this.open()) {
      return false;
    }
    const base = this.baseline();
    if (!base) {
      return false;
    }
    return JSON.stringify(this.currentSnapshot()) !== JSON.stringify(base);
  });

  constructor() {
    effect(() => {
      const tripMembers = this.members();
      untracked(() => this.splitDraft.syncMembers(tripMembers));
    });
    effect(() => {
      if (!this.open()) {
        this.rateSeq += 1;
        return;
      }
      const stop = this.item();
      const id = this.tripId();
      untracked(() => {
        this.expenseStore.clearError();
        if (id && this.expenseStore.summary()?.trip_id !== id) {
          void this.expenseStore.loadExpenses(id);
        }
        const upperCurrency = (this.defaultCurrency() || 'JPY').toUpperCase();
        const upperHome = (this.homeCurrency() || 'TWD').toUpperCase();
        this.rateEditedByUser = false;
        this.title.set(stop ? stop.title : '');
        this.amountText.set('');
        this.currency.set(upperCurrency);
        this.exchangeRateText.set(upperCurrency === upperHome ? '1' : '');
        this.category.set(stop ? mapItemTypeToExpenseCategory(stop.type) : 'FOOD');
        this.paymentMethod.set('');
        this.notes.set('');
        this.rateError.set(false);
        this.splitDraft.reset(this.members(), 0, upperCurrency);
        this.baseline.set(this.currentSnapshot());
        void this.resolveRate(undefined, true);
      });
    });
  }

  private currentSnapshot(): QuickExpenseSnapshot {
    const splitType = this.splitDraft.splitType();
    const exactEntries =
      splitType === 'EXACT'
        ? Object.entries(this.splitDraft.exactAmounts()).sort(([a], [b]) => a.localeCompare(b))
        : [];
    return {
      title: this.title(),
      amountText: this.amountText(),
      currency: this.currency(),
      exchangeRateText: this.exchangeRateText(),
      category: this.category(),
      paymentMethod: this.paymentMethod(),
      notes: this.notes(),
      splitType,
      paidByMemberId: splitType === 'PERSONAL' ? null : this.splitDraft.paidByMemberId(),
      selectedMemberIds: splitType === 'PERSONAL' ? [] : [...this.splitDraft.selectedMemberIds()],
      exactAmounts: exactEntries,
    };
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
    this.rateEditedByUser = true;
    this.rateError.set(false);
    this.exchangeRateText.set(readInputValue(event));
  }

  protected onCurrencyChange(code: string): void {
    this.currency.set(code);
    this.splitDraft.onTotalOrCurrencyChange(this.amount() ?? 0, code);
    const upper = code.trim().toUpperCase();
    if (upper.length === ISO_CURRENCY_CODE_LENGTH) {
      void this.resolveRate(upper);
    }
  }

  protected async resolveRate(overrideCode?: string, isInitialLookup = false): Promise<void> {
    const src = (overrideCode || this.currency() || 'JPY').trim().toUpperCase();
    const dst = (this.homeCurrency() || 'TWD').trim().toUpperCase();
    const seq = ++this.rateSeq;
    if (
      src.length !== ISO_CURRENCY_CODE_LENGTH ||
      dst.length !== ISO_CURRENCY_CODE_LENGTH
    ) {
      return;
    }
    if (src === dst) {
      if (isInitialLookup && this.rateEditedByUser) {
        this.fetchingRate.set(false);
        return;
      }
      this.fxStatus.set('same');
      this.manualRateRequired.set(false);
      this.rateError.set(false);
      this.exchangeRateText.set('1');
      this.fetchingRate.set(false);
      if (isInitialLookup && !this.rateEditedByUser) {
        this.baseline.update((prev) => (prev ? { ...prev, exchangeRateText: '1' } : prev));
      }
      return;
    }
    this.fetchingRate.set(true);
    this.rateError.set(false);
    try {
      const res = await this.fxResolver.resolve(src, dst);
      if (seq !== this.rateSeq || !this.open()) {
        return;
      }
      if (isInitialLookup && this.rateEditedByUser) {
        return;
      }
      const nextRateText = res.rate !== null ? String(roundFxRate(res.rate)) : '';
      this.fxStatus.set(res.status);
      this.manualRateRequired.set(res.manualRequired);
      this.exchangeRateText.set(nextRateText);
      if (isInitialLookup && !this.rateEditedByUser) {
        this.baseline.update((prev) =>
          prev ? { ...prev, exchangeRateText: nextRateText } : prev,
        );
      }
    } finally {
      if (seq === this.rateSeq) {
        this.fetchingRate.set(false);
      }
    }
  }

  protected async submit(): Promise<void> {
    const title = this.title().trim();
    const amount = this.amount();
    const upperCurrency = (this.currency().trim() || 'JPY').toUpperCase();
    const home = (this.homeCurrency().trim() || 'TWD').toUpperCase();
    const rate = upperCurrency === home ? 1 : this.exchangeRate();
    if (!title || !amount || amount <= 0) {
      return;
    }
    if (!this.splitDraft.isBalanced(amount)) {
      return;
    }
    if (rate === null || rate <= 0) {
      this.rateError.set(true);
      return;
    }
    const splitPayload = this.splitDraft.buildPayload(
      amount,
      upperCurrency,
      this.hasCompanions(),
    );
    this.submitting.set(true);
    try {
      const added = await this.expenseStore.addExpense(this.tripId(), {
        trip_day_id: this.tripDayId(),
        itinerary_item_id: this.item()?.id ?? null,
        title,
        category: this.category(),
        amount_original: amount,
        currency_original: upperCurrency,
        exchange_rate: rate,
        payment_method: this.paymentMethod().trim() || null,
        notes: this.notes().trim() || null,
        ...splitPayload,
      });
      if (added === false || this.expenseStore.error()) {
        return;
      }
      if (upperCurrency !== home) {
        this.fxResolver.cacheRate(upperCurrency, home, rate);
      }
      this.baseline.set(this.currentSnapshot());
      this.saved.emit();
      this.closed.emit();
    } finally {
      this.submitting.set(false);
    }
  }
}
