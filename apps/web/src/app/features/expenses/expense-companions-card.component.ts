import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnDestroy,
  output,
  signal,
} from '@angular/core';

import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { TripMember, TripSettlement } from '../../core/models/tripilot.models';
import { formatCurrencyAmount } from '../../core/utils/travel-format.utils';
import { MemberLedgerStat, SettlementTransfer } from './expense-split.utils';

/** Presentational companions accumulation bar chart & minimum cash-flow settlement card. */
@Component({
  selector: 'app-expense-companions-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    <section class="companions-card">
      <div class="card-head">
        <h2>{{ 'expenses.companions.title' | t }}</h2>
        <button
          type="button"
          class="manage-link"
          [disabled]="isOffline()"
          (click)="manageMembers.emit()"
        >
          {{ 'expenses.members.manage' | t }}
        </button>
      </div>

      <div class="member-bars">
        @for (row of stats(); track row.member.id) {
          @let active = selectedMemberId() === row.member.id;
          @let netState = netStatus(row.netBalanceHome);
          <button
            type="button"
            class="member-bar-row"
            [class.active]="active"
            (click)="memberFilterToggled.emit(row.member.id)"
          >
            <div class="bar-head">
              <span class="bar-label">
                <span class="dot" [style.background]="row.member.avatar_color" aria-hidden="true"></span>
                <span class="name">{{ row.member.name }}</span>
                @if (row.member.is_default_self) {
                  <span class="self-tag">{{ 'expenses.members.selfBadge' | t }}</span>
                }
              </span>
              <span class="share-amount tabular-nums">
                {{ homeCurrency() }} {{ formatAmt(row.fairShareHome) }}
              </span>
            </div>

            <div class="bar-track" aria-hidden="true">
              <div
                class="bar-fill"
                [style.width.%]="barPercent(row.fairShareHome)"
                [style.background]="row.member.avatar_color"
              ></div>
            </div>

            <div class="row-meta tabular-nums">
              <span>
                @if (row.paidHome > 0.01) {
                  {{
                    'expenses.companions.paidTotal'
                      | t: { currency: homeCurrency(), amount: formatAmt(row.paidHome) }
                  }}
                } @else {
                  {{ 'expenses.companions.paidZero' | t }}
                }
              </span>
              <span
                class="net-text"
                [class.receive]="netState === 'receive'"
                [class.owe]="netState === 'owe'"
              >
                @if (netState === 'receive') {
                  {{
                    'expenses.companions.netReceive'
                      | t
                        : {
                            currency: homeCurrency(),
                            amount: formatAmt(row.netBalanceHome),
                          }
                  }}
                } @else if (netState === 'owe') {
                  {{
                    'expenses.companions.netOwe'
                      | t
                        : {
                            currency: homeCurrency(),
                            amount: formatAmt(-row.netBalanceHome),
                          }
                  }}
                } @else {
                  {{ 'expenses.companions.netEven' | t }}
                }
              </span>
            </div>
          </button>
        }
      </div>

      <div class="settlement-section">
        <div class="settlement-head">
          <span class="settlement-title">{{ 'expenses.settlement.title' | t }}</span>
          <button type="button" class="copy-btn" (click)="triggerCopy()">
            <span class="ms-icon sm" aria-hidden="true">
              {{ copied() ? 'check' : 'content_copy' }}
            </span>
            {{
              copied()
                ? ('expenses.settlement.copied' | t)
                : ('expenses.settlement.copy' | t)
            }}
          </button>
        </div>

        @if (transfers().length === 0) {
          <p class="all-settled">✓ {{ 'expenses.settlement.allSettled' | t }}</p>
        } @else {
          <div class="transfer-list">
            @for (tr of transfers(); track tr.from.id + '-' + tr.to.id) {
              <div class="transfer-row">
                <div class="transfer-flow">
                  <span class="person">{{ tr.from.name }}</span>
                  <span class="arrow">→</span>
                  <span class="person">{{ tr.to.name }}</span>
                </div>
                <div class="transfer-actions">
                  <strong class="transfer-amt tabular-nums">
                    {{ homeCurrency() }} {{ formatAmt(tr.amountHome) }}
                  </strong>
                  <button
                    type="button"
                    class="settle-btn"
                    [disabled]="isOffline()"
                    (click)="markSettled.emit(tr)"
                  >
                    {{ 'expenses.settlement.markPaid' | t }}
                  </button>
                </div>
              </div>
            }
          </div>
        }

        @if (settlements().length > 0) {
          <div class="settled-history">
            <span class="history-label">{{ 'expenses.settlement.history' | t }}</span>
            @for (s of settlements(); track s.id) {
              <div class="history-row">
                <span class="history-text tabular-nums">
                  {{ memberName(s.from_member_id) }} → {{ memberName(s.to_member_id) }} ·
                  {{ s.currency_home }} {{ formatAmt(s.amount_home) }}
                </span>
                <button
                  type="button"
                  class="undo-btn"
                  [disabled]="isOffline()"
                  (click)="undoSettlement.emit(s.id)"
                >
                  {{ 'expenses.settlement.undo' | t }}
                </button>
              </div>
            }
          </div>
        }
      </div>
    </section>
  `,
  styles: `
    .companions-card {
      padding: var(--space-4);
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-md);
      box-shadow: var(--shadow-card);
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
    }
    .card-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .card-head h2 {
      margin: 0;
      font-size: 0.9375rem;
      font-weight: 600;
      color: var(--color-heading);
    }
    .manage-link,
    .copy-btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 4px 9px;
      border: none;
      border-radius: var(--radius-sm);
      background: var(--color-primary-tint);
      color: var(--color-heading);
      font: inherit;
      font-size: 0.74rem;
      font-weight: 600;
      cursor: pointer;
      transition: background-color 140ms ease;
    }
    .manage-link:hover:not(:disabled),
    .copy-btn:hover {
      background: var(--color-border);
      color: var(--color-heading);
    }
    .member-bars {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .member-bar-row {
      width: 100%;
      border: none;
      background: transparent;
      padding: 6px;
      border-radius: var(--radius-sm);
      text-align: left;
      font: inherit;
      cursor: pointer;
      transition: background-color 140ms ease;
    }
    .member-bar-row:hover {
      background: var(--color-surface-alt);
    }
    .member-bar-row.active {
      background: var(--color-accent-soft);
    }
    .bar-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 0.8125rem;
      font-weight: 600;
      color: var(--color-text-primary);
      margin-bottom: 5px;
    }
    .bar-label {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }
    .dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      flex-shrink: 0;
    }
    .self-tag {
      padding: 1px 6px;
      border-radius: var(--radius-xs);
      background: var(--color-accent-soft);
      color: var(--color-accent-ink);
      font-size: 0.68rem;
      font-weight: 600;
    }
    .share-amount {
      color: var(--color-text-primary);
    }
    .bar-track {
      height: 6px;
      border-radius: var(--radius-pill);
      background: var(--color-surface-muted);
      overflow: hidden;
    }
    .bar-fill {
      height: 100%;
      border-radius: var(--radius-pill);
      transition: width 180ms ease;
    }
    .row-meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-top: 4px;
      font-size: 0.72rem;
      color: var(--color-text-muted);
    }
    .net-text {
      font-weight: 600;
    }
    .net-text.receive {
      color: var(--category-activity-ink);
    }
    .net-text.owe {
      color: var(--color-accent-ink);
    }
    .settlement-section {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding-top: 10px;
      border-top: 1px solid var(--color-border-soft);
    }
    .settlement-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .settlement-title {
      font-size: 0.78rem;
      font-weight: 600;
      color: var(--color-text-secondary);
    }
    .all-settled {
      margin: 0;
      font-size: 0.79rem;
      font-weight: 600;
      color: var(--category-activity-ink);
    }
    .transfer-list {
      display: flex;
      flex-direction: column;
    }
    .transfer-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 6px 0;
      border-bottom: 1px solid var(--color-border-soft);
    }
    .transfer-row:last-child {
      border-bottom: none;
    }
    .transfer-flow {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 0.82rem;
      font-weight: 600;
      color: var(--color-text-primary);
    }
    .arrow {
      color: var(--color-text-muted);
    }
    .transfer-actions {
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }
    .transfer-amt {
      font-size: 0.8125rem;
      color: var(--color-heading);
    }
    .settle-btn {
      padding: 4px 10px;
      border: none;
      border-radius: var(--radius-sm);
      background: var(--color-primary-tint);
      color: var(--color-heading);
      font: inherit;
      font-size: 0.72rem;
      font-weight: 600;
      cursor: pointer;
    }
    .settle-btn:hover:not(:disabled) {
      background: var(--color-primary);
      color: var(--color-on-primary);
    }
    .settled-history {
      display: flex;
      flex-direction: column;
      gap: 4px;
      margin-top: 2px;
    }
    .history-label {
      font-size: 0.72rem;
      font-weight: 600;
      color: var(--color-text-muted);
    }
    .history-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 0.74rem;
      color: var(--color-text-muted);
    }
    .undo-btn {
      padding: 2px 6px;
      border: none;
      border-radius: var(--radius-xs);
      background: transparent;
      color: var(--color-text-secondary);
      font: inherit;
      font-size: 0.72rem;
      font-weight: 600;
      cursor: pointer;
    }
    .undo-btn:hover:not(:disabled) {
      background: var(--color-surface-alt);
      color: var(--color-danger);
    }
    .manage-link:focus-visible,
    .copy-btn:focus-visible,
    .member-bar-row:focus-visible,
    .settle-btn:focus-visible,
    .undo-btn:focus-visible {
      outline: 2px solid var(--color-focus-ring);
      outline-offset: 2px;
    }
  `,
})
export class ExpenseCompanionsCardComponent implements OnDestroy {
  readonly members = input<readonly TripMember[]>([]);
  readonly stats = input<readonly MemberLedgerStat[]>([]);
  readonly transfers = input<readonly SettlementTransfer[]>([]);
  readonly settlements = input<readonly TripSettlement[]>([]);
  readonly homeCurrency = input<string>('TWD');
  readonly locale = input<string>();
  readonly selectedMemberId = input<string | null>(null);
  readonly isOffline = input<boolean>(false);

  private readonly i18n = inject(I18nService);

  readonly memberFilterToggled = output<string>();
  readonly manageMembers = output<void>();
  readonly markSettled = output<SettlementTransfer>();
  readonly undoSettlement = output<string>();
  readonly copySummary = output<void>();

  protected readonly copied = signal(false);
  private copyTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly maxShare = computed(() => {
    let maxVal = 1;
    for (const row of this.stats()) {
      maxVal = Math.max(maxVal, row.fairShareHome);
    }
    return maxVal;
  });

  private readonly nameMap = computed(() => {
    const map = new Map<string, string>();
    for (const m of this.members()) {
      map.set(m.id, m.name);
    }
    return map;
  });

  ngOnDestroy(): void {
    if (this.copyTimer) {
      clearTimeout(this.copyTimer);
      this.copyTimer = null;
    }
  }

  protected formatAmt(value: number | string): string {
    return formatCurrencyAmount(value, this.homeCurrency(), this.locale() || this.i18n.locale());
  }

  protected barPercent(value: number): number {
    if (value <= 0) {
      return 0;
    }
    return Math.min(100, Math.max(4, Math.round((value / this.maxShare()) * 100)));
  }

  protected netStatus(net: number): 'receive' | 'owe' | 'settled' {
    if (net > 0.01) {
      return 'receive';
    }
    if (net < -0.01) {
      return 'owe';
    }
    return 'settled';
  }

  protected memberName(memberId: string): string {
    return this.nameMap().get(memberId) ?? '?';
  }

  protected triggerCopy(): void {
    this.copySummary.emit();
    this.copied.set(true);
    if (this.copyTimer) {
      clearTimeout(this.copyTimer);
    }
    this.copyTimer = setTimeout(() => {
      this.copied.set(false);
      this.copyTimer = null;
    }, 2200);
  }
}
