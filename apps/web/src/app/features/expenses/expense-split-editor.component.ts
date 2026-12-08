import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { ExpenseSplitType, TripMember } from '../../core/models/tripilot.models';
import { isIncompleteNumberInput, readInputValue } from '../../core/utils/form-events.utils';
import { handleTablistKeydown } from '../../core/utils/keyboard-nav.utils';
import { formatCurrencyAmount } from '../../core/utils/travel-format.utils';
import { computeEqualSplits, roundMoney } from './expense-split.utils';

/** Presentational payer & participant split editor shared by quick-add and edit forms. */
@Component({
  selector: 'app-expense-split-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    <div class="split-shell">
      <div class="split-top-row">
        <div
          class="mode-switch"
          role="tablist"
          [attr.aria-label]="'expenses.split.modeAria' | t"
          (keydown)="onTablistKeydown($event)"
        >
          <button
            type="button"
            role="tab"
            class="mode-btn"
            [class.active]="splitType() === 'PERSONAL'"
            [attr.aria-selected]="splitType() === 'PERSONAL'"
            [attr.tabindex]="splitType() === 'PERSONAL' ? 0 : -1"
            [disabled]="disabled()"
            (click)="selectPersonal()"
          >
            {{ 'expenses.split.personal' | t }}
          </button>
          <button
            type="button"
            role="tab"
            class="mode-btn"
            [class.active]="splitType() !== 'PERSONAL'"
            [attr.aria-selected]="splitType() !== 'PERSONAL'"
            [attr.tabindex]="splitType() !== 'PERSONAL' ? 0 : -1"
            [disabled]="disabled()"
            (click)="selectShared()"
          >
            {{ 'expenses.split.shared' | t }}
          </button>
        </div>

        <button
          type="button"
          class="manage-btn"
          [disabled]="disabled()"
          (click)="manageMembers.emit()"
        >
          <span class="ms-icon sm" aria-hidden="true">group_add</span>
          {{
            hasCompanions()
              ? ('expenses.members.manage' | t)
              : ('expenses.members.addFirst' | t)
          }}
        </button>
      </div>

      @if (splitType() !== 'PERSONAL' && hasCompanions()) {
        <div class="split-body">
          <div class="payer-row">
            <span class="sub-label">{{ 'expenses.split.paidBy' | t }}</span>
            <div class="member-chips">
              @for (m of members(); track m.id) {
                <button
                  type="button"
                  class="member-chip"
                  [class.active]="paidByMemberId() === m.id"
                  [disabled]="disabled()"
                  (click)="paidByMemberIdChange.emit(m.id)"
                >
                  <span class="dot" [style.background]="m.avatar_color"></span>
                  <span>{{ m.name }}</span>
                </button>
              }
            </div>
          </div>

          <div class="method-bar">
            <span class="sub-label">{{ 'expenses.split.participants' | t }}</span>
            <div class="method-switch">
              <button
                type="button"
                class="method-btn"
                [class.active]="splitType() === 'EQUAL'"
                [disabled]="disabled()"
                (click)="splitTypeChange.emit('EQUAL')"
              >
                {{ 'expenses.split.equal' | t }}
              </button>
              <button
                type="button"
                class="method-btn"
                [class.active]="splitType() === 'EXACT'"
                [disabled]="disabled()"
                (click)="splitTypeChange.emit('EXACT')"
              >
                {{ 'expenses.split.exact' | t }}
              </button>
            </div>
          </div>

          <div class="exact-list">
            @for (m of members(); track m.id) {
              @let included = selectedSet().has(m.id);
              @let isLocked = lockedMemberIds().has(m.id);
              <div class="exact-row" [class.excluded]="!included">
                <button
                  type="button"
                  class="exact-check"
                  [class.active]="included"
                  [disabled]="disabled()"
                  [attr.aria-pressed]="included"
                  (click)="participantToggled.emit(m.id)"
                >
                  <span class="ms-icon sm" aria-hidden="true">
                    {{ included ? 'check_box' : 'check_box_outline_blank' }}
                  </span>
                  <span class="dot" [style.background]="m.avatar_color"></span>
                  <span class="exact-name">{{ m.name }}</span>
                </button>

                @if (splitType() === 'EQUAL') {
                  <span class="equal-readonly tabular-nums">
                    @if (included && equalPreview()[m.id] !== undefined) {
                      {{ currency() }} {{ formatAmt(equalPreview()[m.id]) }}
                    } @else {
                      —
                    }
                  </span>
                } @else if (included) {
                  <div class="exact-controls">
                    <input
                      type="number"
                      inputmode="decimal"
                      step="any"
                      min="0"
                      class="exact-input tabular-nums"
                      [value]="exactAmounts()[m.id] ?? 0"
                      [disabled]="disabled()"
                      [attr.aria-label]="m.name"
                      (input)="onExactInput(m.id, $event)"
                    />
                    <button
                      type="button"
                      class="lock-btn"
                      [class.locked]="isLocked"
                      [disabled]="disabled()"
                      [attr.aria-label]="
                        isLocked
                          ? ('expenses.split.unlockHint' | t)
                          : ('expenses.split.lockHint' | t)
                      "
                      (click)="lockToggled.emit(m.id)"
                    >
                      <span class="ms-icon sm" aria-hidden="true">
                        {{ isLocked ? 'lock' : 'lock_open' }}
                      </span>
                    </button>
                    @if (remaining() > 0.005) {
                      <button
                        type="button"
                        class="quick-fill-btn tabular-nums"
                        [disabled]="disabled()"
                        (click)="assignRemaining.emit(m.id)"
                      >
                        +{{ formatAmt(remaining()) }}
                      </button>
                    }
                  </div>
                } @else {
                  <span class="equal-readonly tabular-nums">—</span>
                }
              </div>
            }
          </div>

          @if (splitType() === 'EXACT') {
            <div
              class="balance-bar tabular-nums"
              [class.balanced]="isBalanced()"
              [class.short]="remaining() > 0.005"
              [class.over]="remaining() < -0.005"
            >
              @if (isBalanced()) {
                <span>✓ {{ 'expenses.split.balanced' | t }}</span>
              } @else if (remaining() > 0.005) {
                <span>
                  {{
                    'expenses.split.remaining'
                      | t: { currency: currency(), amount: formatAmt(remaining()) }
                  }}
                </span>
              } @else {
                <span>
                  {{
                    'expenses.split.over'
                      | t: { currency: currency(), amount: formatAmt(absRemaining()) }
                  }}
                </span>
                <button
                  type="button"
                  class="update-total-btn"
                  [disabled]="disabled()"
                  (click)="updateTotalToExactSum.emit(exactSum())"
                >
                  {{
                    'expenses.split.updateTotal'
                      | t: { currency: currency(), amount: formatAmt(exactSum()) }
                  }}
                </button>
              }
            </div>
          }
        </div>
      }
    </div>
  `,
  styles: `
    .split-shell {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding-top: 4px;
    }
    .split-top-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .mode-switch,
    .method-switch {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 3px;
      padding: 3px;
      border: none;
      background: var(--color-surface-muted);
      border-radius: var(--radius-sm);
    }
    .mode-switch {
      flex: 1 1 200px;
    }
    .mode-btn,
    .method-btn {
      padding: 6px 10px;
      border: none;
      border-radius: var(--radius-xs);
      background: transparent;
      color: var(--color-text-secondary);
      font: inherit;
      font-size: 0.78rem;
      font-weight: 600;
      cursor: pointer;
      transition: background-color 140ms ease, color 140ms ease;
    }
    .mode-btn.active,
    .method-btn.active {
      background: var(--color-surface);
      color: var(--color-heading);
      box-shadow: var(--shadow-card);
    }
    .manage-btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 6px 10px;
      border: none;
      border-radius: var(--radius-sm);
      background: var(--color-primary-tint);
      color: var(--color-heading);
      font: inherit;
      font-size: 0.76rem;
      font-weight: 600;
      cursor: pointer;
      transition: background-color 140ms ease;
    }
    .manage-btn:hover:not(:disabled) {
      background: var(--color-border);
      color: var(--color-heading);
    }
    .payer-row {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .sub-label {
      font-size: 0.72rem;
      font-weight: 600;
      color: var(--color-text-muted);
    }
    .member-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .member-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 10px;
      border: none;
      border-radius: var(--radius-pill);
      background: var(--color-surface-alt);
      color: var(--color-text-secondary);
      font: inherit;
      font-size: 0.78rem;
      font-weight: 500;
      cursor: pointer;
      transition: background-color 140ms ease, color 140ms ease;
    }
    .member-chip.active {
      background: var(--color-primary);
      color: var(--color-on-primary);
      font-weight: 600;
    }
    .member-chip.active .dot {
      box-shadow: 0 0 0 1.5px var(--color-surface);
    }
    .dot {
      width: 7px;
      height: 7px;
      border-radius: 999px;
      flex-shrink: 0;
    }
    .split-body {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding-top: 8px;
      border-top: 1px solid var(--color-border-soft);
    }
    .method-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .method-switch {
      display: inline-grid;
    }
    .method-btn {
      padding: 4px 9px;
      font-size: 0.72rem;
    }
    .equal-readonly {
      font-size: 0.82rem;
      font-weight: 600;
      color: var(--color-text-secondary);
      padding: 3px 2px;
    }
    .exact-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .exact-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .exact-row.excluded {
      opacity: 0.55;
    }
    .exact-check {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      border: none;
      padding: 2px 0;
      background: transparent;
      color: var(--color-text-primary);
      font: inherit;
      font-size: 0.82rem;
      font-weight: 500;
      cursor: pointer;
    }
    .exact-controls {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
    .exact-input {
      width: 92px;
      padding: 4px 8px;
      border: 1px solid var(--color-input-border);
      border-radius: var(--radius-sm);
      background: var(--color-surface);
      color: var(--color-text-primary);
      font: inherit;
      font-size: 0.82rem;
      text-align: right;
    }
    .lock-btn,
    .quick-fill-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 4px 6px;
      border: none;
      border-radius: var(--radius-sm);
      background: transparent;
      color: var(--color-text-muted);
      font: inherit;
      font-size: 0.72rem;
      cursor: pointer;
    }
    .lock-btn.locked {
      color: var(--color-heading);
      background: var(--color-primary-tint);
    }
    .quick-fill-btn {
      background: var(--color-accent-soft);
      color: var(--color-accent-ink);
      font-weight: 600;
    }
    .balance-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 6px 10px;
      border-radius: var(--radius-sm);
      font-size: 0.76rem;
      font-weight: 600;
    }
    .balance-bar.balanced {
      background: var(--category-activity-tint);
      color: var(--category-activity-ink);
    }
    .balance-bar.short {
      background: var(--color-accent-soft);
      color: var(--color-accent-ink);
    }
    .balance-bar.over {
      background: var(--color-danger-soft);
      color: var(--color-danger);
    }
    .update-total-btn {
      padding: 3px 8px;
      border: none;
      border-radius: var(--radius-sm);
      background: var(--color-surface);
      color: inherit;
      font: inherit;
      font-size: 0.72rem;
      font-weight: 600;
      cursor: pointer;
    }
    .mode-btn:focus-visible,
    .method-btn:focus-visible,
    .manage-btn:focus-visible,
    .member-chip:focus-visible,
    .exact-check:focus-visible,
    .lock-btn:focus-visible,
    .quick-fill-btn:focus-visible,
    .update-total-btn:focus-visible {
      outline: 2px solid var(--color-focus-ring);
      outline-offset: 2px;
    }
  `,
})
export class ExpenseSplitEditorComponent {
  readonly members = input<readonly TripMember[]>([]);
  readonly totalOriginal = input<number | null>(null);
  readonly currency = input<string>('TWD');
  readonly splitType = input<ExpenseSplitType>('PERSONAL');
  readonly paidByMemberId = input<string | null>(null);
  readonly selectedMemberIds = input<readonly string[]>([]);
  readonly exactAmounts = input<Readonly<Record<string, number>>>({});
  readonly lockedMemberIds = input<ReadonlySet<string>>(new Set());
  readonly disabled = input<boolean>(false);
  readonly locale = input<string>();

  private readonly i18n = inject(I18nService);

  readonly splitTypeChange = output<ExpenseSplitType>();
  readonly paidByMemberIdChange = output<string>();
  readonly participantToggled = output<string>();
  readonly exactAmountChange = output<{ memberId: string; amount: number }>();
  readonly lockToggled = output<string>();
  readonly assignRemaining = output<string>();
  readonly updateTotalToExactSum = output<number>();
  readonly manageMembers = output<void>();
  readonly requestSharedSetup = output<void>();

  protected readonly hasCompanions = computed(() => this.members().length > 1);
  protected readonly selectedSet = computed(() => new Set(this.selectedMemberIds()));

  protected readonly equalPreview = computed(() =>
    computeEqualSplits(
      this.totalOriginal() ?? 0,
      this.selectedMemberIds(),
      this.currency(),
    ),
  );

  protected readonly exactSum = computed(() => {
    const amounts = this.exactAmounts();
    let sum = 0;
    for (const id of this.selectedMemberIds()) {
      sum = roundMoney(sum + Math.max(0, roundMoney(amounts[id] ?? 0)));
    }
    return sum;
  });

  protected readonly remaining = computed(() =>
    roundMoney(Math.max(0, roundMoney(this.totalOriginal() ?? 0)) - this.exactSum()),
  );
  protected readonly absRemaining = computed(() => Math.abs(this.remaining()));
  protected readonly isBalanced = computed(() => Math.abs(this.remaining()) <= 0.005);

  protected formatAmt(value: number): string {
    return formatCurrencyAmount(value, this.currency(), this.locale() || this.i18n.locale());
  }

  protected onTablistKeydown(event: KeyboardEvent): void {
    handleTablistKeydown(event, event.currentTarget as HTMLElement);
  }

  protected selectPersonal(): void {
    this.splitTypeChange.emit('PERSONAL');
  }

  protected selectShared(): void {
    if (!this.hasCompanions()) {
      this.requestSharedSetup.emit();
      return;
    }
    if (this.splitType() === 'PERSONAL') {
      this.splitTypeChange.emit('EQUAL');
    }
  }

  protected onExactInput(memberId: string, event: Event): void {
    if (isIncompleteNumberInput(event)) {
      return;
    }
    const raw = Number(readInputValue(event));
    if (!Number.isFinite(raw) || raw < 0) {
      return;
    }
    this.exactAmountChange.emit({ memberId, amount: raw });
  }
}
