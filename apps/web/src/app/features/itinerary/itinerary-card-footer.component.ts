import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { ItemAttachment, ItineraryItem } from '../../core/models/tripilot.models';
import {
  extractItemAttachments,
  formatMoney,
  getItemDetailString,
} from '../../core/utils/travel-format.utils';
import { ItemExpenseSummary } from '../../state/expense.store';

/** Shared itinerary card footer displaying metadata, attachments, expense link, and ordering controls. */
@Component({
  selector: 'app-itinerary-card-footer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe],
  template: `
    @if (!readOnly() || hasFooterPills()) {
      <div class="card-footer" [class.dark]="dark()" (click)="$event.stopPropagation()">
        <div
          class="footer-pills"
          [class.dark]="dark()"
          (wheel)="onFooterWheel($event)"
        >
          @if (hasDetailChips()) {
            <div class="footer-meta tabular-nums" [class.dark]="dark()">
              @if (showTransitMeta()) {
                @if (detail('line_or_train_no'); as trainNo) {
                  <span class="meta-item">{{ trainNo }}</span>
                }
                @if (detail('seat'); as seat) {
                  <span class="meta-item">{{ seat }}</span>
                }
              }
              @if (detail('booking_ref'); as ref) {
                <span class="meta-item">
                  {{ 'detail.bookingRef' | t }} <span class="font-mono">{{ ref }}</span>
                </span>
              }
              @if (detail('confirmation_code'); as conf) {
                <span class="meta-item">
                  {{ 'detail.confirmation' | t }} <span class="font-mono">{{ conf }}</span>
                </span>
              }
              @if (detail('free_cancellation_deadline'); as cancel) {
                <span class="meta-item alert">{{ 'detail.freeCancelBy' | t }} {{ cancel }}</span>
              }
            </div>
          }
          @for (att of attachments(); track $index) {
            <a
              class="attachment-chip"
              [class.dark]="dark()"
              [href]="att.url"
              target="_blank"
              rel="noopener noreferrer"
              [title]="att.name"
            >
              <span class="ms-icon sm" aria-hidden="true">attach_file</span>
              <span class="chip-truncate">{{ att.name }}</span>
            </a>
          }
          @if (expenseSummary(); as exp) {
            @if (tripId()) {
              <a
                class="head-expense-pill tabular-nums"
                [class.dark]="dark()"
                [routerLink]="['/trips', tripId(), 'expenses']"
                [queryParams]="{ itemId: item().id }"
                [title]="
                  'expenses.itemSummary'
                    | t: { count: exp.count, currency: exp.currencyHome, total: formatAmount(exp.totalHome) }
                "
              >
                <span class="ms-icon sm expense-ico" aria-hidden="true">payments</span>
                <span>{{ exp.currencyHome }} {{ formatAmount(exp.totalHome) }}</span>
              </a>
            }
          }
        </div>

        @if (!readOnly()) {
          <div class="order-controls">
            <button
              type="button"
              class="icon-btn order-btn"
              [class.icon-btn--dark]="dark()"
              [disabled]="!canMoveUp()"
              (click)="moveUp.emit(item())"
              [attr.aria-label]="'item.moveUp' | t"
            >
              <span class="ms-icon sm" aria-hidden="true">keyboard_arrow_up</span>
            </button>
            <button
              type="button"
              class="icon-btn order-btn"
              [class.icon-btn--dark]="dark()"
              [disabled]="!canMoveDown()"
              (click)="moveDown.emit(item())"
              [attr.aria-label]="'item.moveDown' | t"
            >
              <span class="ms-icon sm" aria-hidden="true">keyboard_arrow_down</span>
            </button>
          </div>
        }
      </div>
    }
  `,
  styles: `
    .card-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: nowrap;
      gap: 8px;
      margin-top: 10px;
      padding-top: 8px;
      border-top: 1px solid var(--color-border-soft);
    }
    .card-footer.dark {
      border-top-color: var(--color-hero-border);
    }
    .footer-pills {
      display: flex;
      align-items: center;
      flex-wrap: nowrap;
      flex: 1;
      min-width: 0;
      overflow-x: auto;
      -webkit-overflow-scrolling: touch;
      scrollbar-width: thin;
      scrollbar-color: var(--color-border-strong) transparent;
      padding-bottom: 2px;
      gap: 10px;
    }
    .footer-pills::-webkit-scrollbar {
      height: 4px;
    }
    .footer-pills::-webkit-scrollbar-thumb {
      background: var(--color-border);
      border-radius: var(--radius-pill);
    }
    .footer-pills:hover::-webkit-scrollbar-thumb {
      background: var(--color-border-strong);
    }
    .footer-pills.dark {
      scrollbar-color: color-mix(in srgb, var(--color-on-hero) 28%, transparent) transparent;
    }
    .footer-pills.dark::-webkit-scrollbar-thumb {
      background: color-mix(in srgb, var(--color-on-hero) 26%, transparent);
    }
    .footer-meta {
      display: inline-flex;
      align-items: center;
      flex-wrap: nowrap;
      flex-shrink: 0;
      font-size: 0.74rem;
      font-weight: 500;
      color: var(--color-text-secondary);
      white-space: nowrap;
    }
    .footer-meta.dark {
      color: color-mix(in srgb, var(--color-on-hero) 82%, transparent);
    }
    .meta-item + .meta-item::before {
      content: '·';
      margin: 0 6px;
      color: var(--color-text-muted);
    }
    .footer-meta.dark .meta-item + .meta-item::before {
      color: color-mix(in srgb, var(--color-on-hero) 45%, transparent);
    }
    .meta-item.alert {
      color: var(--color-danger);
    }
    .footer-meta.dark .meta-item.alert {
      color: var(--color-danger-light);
    }
    .attachment-chip,
    .head-expense-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 8px;
      border-radius: var(--radius-xs);
      border: 1px solid var(--color-border);
      background: var(--color-surface-alt);
      color: var(--color-heading);
      text-decoration: none;
      font-size: 0.74rem;
      font-weight: 500;
      white-space: nowrap;
      flex-shrink: 0;
      transition: border-color 140ms ease, background-color 140ms ease;
    }
    .attachment-chip:hover,
    .head-expense-pill:hover {
      border-color: var(--color-border-strong);
      background: var(--color-hover-wash);
    }
    .attachment-chip.dark,
    .head-expense-pill.dark {
      border-color: color-mix(in srgb, var(--color-on-hero) 18%, transparent);
      background: color-mix(in srgb, var(--color-on-hero) 10%, transparent);
      color: var(--color-on-hero);
    }
    .attachment-chip.dark:hover,
    .head-expense-pill.dark:hover {
      border-color: color-mix(in srgb, var(--color-on-hero) 30%, transparent);
      background: color-mix(in srgb, var(--color-on-hero) 18%, transparent);
    }
    .chip-truncate {
      max-width: 180px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .head-expense-pill {
      font-family: var(--font-mono);
      font-size: 0.72rem;
      font-weight: 600;
    }
    .expense-ico {
      color: var(--color-accent-ink);
    }
    .head-expense-pill.dark .expense-ico {
      color: var(--color-accent-light);
    }
    .order-controls {
      display: flex;
      align-items: center;
      gap: 2px;
      margin-left: auto;
    }
    .order-btn {
      color: var(--color-text-muted);
    }
    .icon-btn--dark {
      color: var(--color-on-hero);
      opacity: 0.82;
    }
    .icon-btn--dark:hover:not(:disabled),
    .icon-btn--dark:focus-visible:not(:disabled) {
      background: color-mix(in srgb, var(--color-on-hero) 14%, transparent);
      color: var(--color-on-hero);
      opacity: 1;
    }
    .icon-btn--dark:focus-visible:not(:disabled) {
      outline-color: var(--color-focus-ring-on-dark);
    }
  `,
})
export class ItineraryCardFooterComponent {
  readonly item = input.required<ItineraryItem>();
  readonly tripId = input('');
  readonly readOnly = input(false);
  readonly canMoveUp = input(true);
  readonly canMoveDown = input(true);
  readonly expenseSummary = input<ItemExpenseSummary | null>(null);
  readonly dark = input(false);
  readonly showTransitMeta = input(true);
  readonly locale = input<string>();

  private readonly i18n = inject(I18nService);

  readonly moveUp = output<ItineraryItem>();
  readonly moveDown = output<ItineraryItem>();

  protected readonly attachments = computed<ItemAttachment[]>(() =>
    extractItemAttachments(this.item().details),
  );

  protected detail(key: string): string | null {
    return getItemDetailString(this.item().details, key);
  }

  protected hasDetailChips(): boolean {
    const hasTransit =
      this.showTransitMeta() &&
      Boolean(this.detail('line_or_train_no') || this.detail('seat'));
    return (
      hasTransit ||
      Boolean(
        this.detail('booking_ref') ||
          this.detail('confirmation_code') ||
          this.detail('free_cancellation_deadline'),
      )
    );
  }

  protected hasFooterPills(): boolean {
    return (
      this.hasDetailChips() ||
      this.attachments().length > 0 ||
      Boolean(this.expenseSummary() && this.tripId())
    );
  }

  protected formatAmount(value: number): string {
    return formatMoney(Math.round(value), 0, this.locale() || this.i18n.locale());
  }

  protected onFooterWheel(event: WheelEvent): void {
    const el = event.currentTarget as HTMLElement | null;
    if (!el || el.scrollWidth <= el.clientWidth) {
      return;
    }
    if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
      event.preventDefault();
      el.scrollLeft += event.deltaY;
    }
  }
}
