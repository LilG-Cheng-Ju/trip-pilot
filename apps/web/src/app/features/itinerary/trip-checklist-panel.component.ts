import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';

import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { ChecklistItem } from '../../core/models/tripilot.models';
import {
  formatDueShort,
  TripDeadlineAlert,
} from '../../core/utils/checklist.utils';
import {
  ChecklistItemRowComponent,
  UpdateChecklistItemEvent,
} from './checklist-item-row.component';
import {
  ChecklistQuickAddComponent,
  CreateChecklistItemEvent,
} from './checklist-quick-add.component';

export type { CreateChecklistItemEvent, UpdateChecklistItemEvent };

/**
 * Pure presentational pre-trip checklist & packing ledger unified into a single
 * Editorial Ink surface (Deep Ink-Navy hero + inline quick-add + two hairline columns).
 */
@Component({
  selector: 'app-trip-checklist-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    ChecklistQuickAddComponent,
    ChecklistItemRowComponent,
  ],
  template: `
    <section class="prep-ledger">
      @if (totalCount() > 0) {
        <header class="ledger-hero">
          <div class="hero-top">
            <div class="hero-metrics">
              <span class="hero-kicker">{{ 'checklist.progressLabel' | t }}</span>
              <div class="hero-score-row">
                <strong class="hero-fraction font-display tabular-nums">
                  {{ doneCount() }}<span class="hero-total"> / {{ totalCount() }}</span>
                </strong>
                @if (urgentCount() > 0) {
                  <span class="urgent-chip font-mono tabular-nums">
                    {{ 'checklist.urgentBadge' | t: { count: urgentCount() } }}
                  </span>
                }
              </div>
            </div>

            <div class="hero-actions">
              <button
                type="button"
                class="hero-btn ghost hero-save-btn"
                [attr.aria-label]="'checklist.saveAsList' | t"
                [attr.title]="mutating() ? null : ('checklist.saveAsList' | t)"
                [disabled]="mutating()"
                (click)="saveCurrentRequested.emit()"
              >
                <span class="ms-icon sm hero-save-icon" aria-hidden="true">bookmark_add</span>
                <span class="hero-save-label">{{ 'checklist.saveAsList' | t }}</span>
              </button>
              <button
                type="button"
                class="hero-btn accent hero-load-btn"
                [disabled]="mutating()"
                (click)="openLibraryRequested.emit()"
              >
                {{ 'checklist.loadLists' | t }}
              </button>
            </div>
          </div>

          <div
            class="progress-track"
            role="progressbar"
            [attr.aria-label]="'checklist.progressLabel' | t"
            [attr.aria-valuenow]="progressPercent()"
            aria-valuemin="0"
            aria-valuemax="100"
          >
            <div class="progress-fill" [style.width.%]="progressPercent()"></div>
          </div>
        </header>
      }

      <app-checklist-quick-add
        [mutating]="mutating()"
        [createSuccessSeq]="createSuccessSeq()"
        (itemCreated)="itemCreated.emit($event)"
      />

      @if (loading() && totalCount() === 0) {
        <div class="ledger-skeleton" role="status" aria-busy="true">
          <span class="sr-only">{{ 'common.loading' | t }}</span>
          <div class="ledger-body" aria-hidden="true">
            @for (col of [1, 2]; track col) {
              <div class="ledger-col" [class.packing-col]="col === 2">
                <div class="section-head">
                  <span class="skeleton-line w-head"></span>
                  <span class="skeleton-line w-count"></span>
                </div>
                <div class="skeleton-rows">
                  @for (row of [1, 2, 3]; track row) {
                    <div class="skeleton-row">
                      <span class="skeleton-block skeleton-box"></span>
                      <span class="skeleton-line w-row"></span>
                    </div>
                  }
                </div>
              </div>
            }
          </div>
        </div>
      } @else if (totalCount() === 0) {
        @if (deadlineAlerts().length > 0) {
          <div class="alerts-strip alerts-strip--empty">
            @for (alert of deadlineAlerts(); track alert.id + '-' + alert.deadline) {
              <div class="alert-row">
                <div class="alert-body">
                  <span class="alert-title">
                    {{ 'checklist.stayCancelReminder' | t: { title: alert.stayTitle } }}
                  </span>
                </div>
                <span
                  class="due-pill font-mono tabular-nums"
                  [class.overdue]="alert.urgency === 'overdue'"
                  [class.today]="alert.urgency === 'today'"
                  [class.soon]="alert.urgency === 'soon'"
                >
                  {{ formatDueShort(alert.deadline) }}
                  @if (alert.daysLeft !== null && alert.daysLeft < 0) {
                    · {{ 'checklist.overdue' | t }}
                  } @else if (alert.daysLeft === 0) {
                    · {{ 'checklist.dueToday' | t }}
                  } @else if (alert.daysLeft !== null && alert.daysLeft <= 7) {
                    · {{ 'checklist.dueDaysLeft' | t: { days: alert.daysLeft } }}
                  }
                </span>
              </div>
            }
          </div>
        }
        <div class="empty-state empty-state--inline first-run">
          <p class="first-run-hint">{{ 'checklist.firstRunHint' | t }}</p>
          <button type="button" class="text-link" (click)="openLibraryRequested.emit()">
            {{ 'checklist.firstRunCta' | t }}
          </button>
        </div>
      } @else {
        <div class="ledger-body">
          <section class="ledger-col">
            <div class="section-head">
              <h3 class="font-display">{{ 'checklist.groupTodo' | t }}</h3>
              <span class="section-count font-mono tabular-nums">
                {{ todoDoneCount() }}/{{ todoItems().length }}
              </span>
            </div>

            @if (deadlineAlerts().length > 0) {
              <div class="alerts-strip">
                @for (alert of deadlineAlerts(); track alert.id + '-' + alert.deadline) {
                  <div class="alert-row">
                    <div class="alert-body">
                      <span class="alert-title">
                        {{ 'checklist.stayCancelReminder' | t: { title: alert.stayTitle } }}
                      </span>
                    </div>
                    <span
                      class="due-pill font-mono tabular-nums"
                      [class.overdue]="alert.urgency === 'overdue'"
                      [class.today]="alert.urgency === 'today'"
                      [class.soon]="alert.urgency === 'soon'"
                    >
                      {{ formatDueShort(alert.deadline) }}
                      @if (alert.daysLeft !== null && alert.daysLeft < 0) {
                        · {{ 'checklist.overdue' | t }}
                      } @else if (alert.daysLeft === 0) {
                        · {{ 'checklist.dueToday' | t }}
                      } @else if (alert.daysLeft !== null && alert.daysLeft <= 7) {
                        · {{ 'checklist.dueDaysLeft' | t: { days: alert.daysLeft } }}
                      }
                    </span>
                  </div>
                }
              </div>
            }

            @if (todoItems().length === 0) {
              <div class="empty-state empty-state--inline">
                <p>{{ 'checklist.todoEmpty' | t }}</p>
              </div>
            } @else {
              <div class="check-list">
                @for (item of todoItems(); track item.id) {
                  <app-checklist-item-row
                    [item]="item"
                    [editing]="editingId() === item.id"
                    [mutating]="mutating()"
                    (toggled)="itemToggled.emit($event)"
                    (editStarted)="startEditing($event.id)"
                    (editSaved)="handleEditSaved($event)"
                    (editCancelled)="cancelEditing()"
                    (deleted)="itemDeleted.emit($event)"
                  />
                }
              </div>
            }
          </section>

          <section class="ledger-col packing-col">
            <div class="section-head">
              <h3 class="font-display">{{ 'checklist.groupPacking' | t }}</h3>
              <span class="section-count font-mono tabular-nums">
                {{ packingDoneCount() }}/{{ packingItems().length }}
              </span>
            </div>

            @if (packingItems().length === 0) {
              <div class="empty-state empty-state--inline">
                <p>{{ 'checklist.packingEmpty' | t }}</p>
              </div>
            } @else {
              <div class="check-list">
                @for (item of packingItems(); track item.id) {
                  <app-checklist-item-row
                    [item]="item"
                    [editing]="editingId() === item.id"
                    [mutating]="mutating()"
                    (toggled)="itemToggled.emit($event)"
                    (editStarted)="startEditing($event.id)"
                    (editSaved)="handleEditSaved($event)"
                    (editCancelled)="cancelEditing()"
                    (deleted)="itemDeleted.emit($event)"
                  />
                }
              </div>
            }
          </section>
        </div>
      }
    </section>
  `,
  styles: `
    .prep-ledger {
      border-radius: var(--radius-md);
      overflow: hidden;
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      box-shadow: var(--shadow-card);
    }

    .ledger-hero {
      padding: 14px 16px 0;
      background: var(--color-hero-bg);
      color: var(--color-on-hero);
      border-bottom: 1px solid var(--color-hero-border);
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .hero-top {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px 12px;
    }

    .hero-metrics {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }

    .hero-kicker {
      font-size: 0.72rem;
      font-weight: 600;
      color: var(--color-on-hero);
      opacity: 0.72;
    }

    .hero-score-row {
      display: flex;
      align-items: baseline;
      flex-wrap: wrap;
      gap: 8px;
    }

    .hero-fraction {
      font-size: 1.55rem;
      font-weight: 600;
      line-height: 1.1;
      color: var(--color-on-hero);
    }

    .hero-total {
      font-size: 0.96rem;
      color: var(--color-on-hero);
      opacity: 0.65;
    }

    .urgent-chip {
      font-size: 0.71rem;
      font-weight: 600;
      padding: 2px 8px;
      border-radius: var(--radius-xs);
      border: 1px solid var(--color-accent-border);
      background: var(--color-accent-tint);
      color: var(--color-accent-light);
    }

    .hero-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }

    .hero-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      height: 30px;
      padding: 0 12px;
      border-radius: var(--radius-sm);
      font: inherit;
      font-size: 0.76rem;
      font-weight: 600;
      white-space: nowrap;
      cursor: pointer;
      transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
    }

    .hero-btn:focus-visible {
      outline: 2px solid var(--color-focus-ring-on-dark);
      outline-offset: 2px;
    }

    .hero-btn.ghost {
      border: 1px solid color-mix(in srgb, var(--color-on-hero) 24%, transparent);
      background: transparent;
      color: color-mix(in srgb, var(--color-on-hero) 88%, transparent);
    }

    @media (hover: hover) {
      .hero-btn.ghost:hover:not(:disabled) {
        background: color-mix(in srgb, var(--color-on-hero) 14%, transparent);
        border-color: color-mix(in srgb, var(--color-on-hero) 42%, transparent);
        color: var(--color-on-hero);
      }
    }

    .hero-save-btn {
      width: 30px;
      padding: 0;
    }

    .hero-save-label {
      display: none;
    }

    .hero-btn.accent {
      border: 1px solid var(--color-accent-border);
      background: transparent;
      color: var(--color-accent-light);
    }

    @media (hover: hover) {
      .hero-btn.accent:hover:not(:disabled) {
        background: var(--color-accent-tint);
        border-color: var(--color-accent-light);
        color: var(--color-on-hero);
      }
    }

    .hero-btn:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    .progress-track {
      height: 3px;
      margin: 0 -16px;
      background: color-mix(in srgb, var(--color-on-hero) 14%, transparent);
      overflow: hidden;
    }

    .progress-fill {
      height: 100%;
      background: var(--color-accent);
      transition: width 220ms ease;
    }

    .first-run {
      border: 0;
      background: transparent;
      padding: 28px 24px 30px;
    }

    .first-run-hint {
      margin: 0;
      max-width: 32ch;
      font-size: 0.88rem;
      line-height: 1.65;
      color: var(--color-text-secondary);
    }

    .text-link {
      margin-top: 6px;
      height: 34px;
      padding: 0 14px;
      border: 1px solid var(--color-accent-border);
      border-radius: var(--radius-sm);
      background: var(--color-accent-soft);
      color: var(--color-accent-ink);
      font: inherit;
      font-size: 0.84rem;
      font-weight: 600;
      cursor: pointer;
      transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
    }

    .text-link:hover {
      border-color: var(--color-accent);
      background: var(--color-accent-tint);
      color: var(--color-heading);
    }

    .text-link:focus-visible {
      outline: 2px solid var(--color-focus-ring);
      outline-offset: 2px;
    }

    .ledger-body {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
    }

    .ledger-col {
      padding: 14px 16px 16px;
      min-width: 0;
    }

    .packing-col {
      border-top: 1px solid var(--color-border);
    }

    .section-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--space-2);
      padding-bottom: 10px;
      border-bottom: 1px solid var(--color-border);
    }

    .section-head h3 {
      margin: 0;
      font-size: 1.05rem;
      font-weight: 600;
      color: var(--color-heading);
    }

    .section-count {
      font-size: 0.8rem;
      font-weight: 600;
      color: var(--color-accent-ink);
    }

    .alerts-strip {
      display: flex;
      flex-direction: column;
    }

    .alerts-strip--empty {
      padding: var(--space-2) var(--space-4) 0;
    }

    .alert-row {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 9px 0 9px 10px;
      border-left: 2px solid var(--color-accent);
      border-bottom: 1px solid var(--color-border-soft);
    }

    .alert-body {
      flex: 1 1 auto;
      min-width: 0;
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 2px 8px;
    }

    .alert-title {
      font-size: 0.82rem;
      font-weight: 600;
      color: var(--color-text-primary);
    }

    .due-pill {
      font-size: 0.71rem;
      font-weight: 600;
      padding: 2px 7px;
      border-radius: var(--radius-xs);
      background: var(--color-surface-alt);
      color: var(--color-text-secondary);
      white-space: nowrap;
      flex-shrink: 0;
    }

    .due-pill.soon,
    .due-pill.today {
      background: var(--color-accent-soft);
      color: var(--color-accent-ink);
    }

    .due-pill.today {
      box-shadow: inset 0 0 0 1px var(--color-accent-border);
    }

    .due-pill.overdue {
      background: var(--color-danger-soft);
      color: var(--color-danger-ink);
    }

    .check-list {
      display: flex;
      flex-direction: column;
    }

    .skeleton-rows {
      display: flex;
      flex-direction: column;
      gap: 12px;
      margin-top: 12px;
    }

    .skeleton-row {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .skeleton-box {
      width: 20px;
      height: 20px;
      flex-shrink: 0;
    }

    .skeleton-line.w-head {
      width: 88px;
      height: 16px;
    }

    .skeleton-line.w-count {
      width: 34px;
    }

    .skeleton-line.w-row {
      width: 65%;
    }

    @media (min-width: 640px) {
      .hero-btn {
        height: 32px;
        padding: 0 14px;
        font-size: 0.78rem;
      }
      .hero-save-btn {
        width: auto;
        padding: 0 14px;
      }
      .hero-save-icon {
        display: none;
      }
      .hero-save-label {
        display: inline;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .progress-fill {
        transition: none;
      }
    }

    @media (min-width: 900px) {
      .alerts-strip--empty {
        padding: var(--space-2) 20px 0;
      }
      .ledger-body {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .ledger-col {
        padding: 16px 20px 18px;
      }
      .packing-col {
        border-top: 0;
        border-left: 1px solid var(--color-border);
      }
    }
  `,
})
export class TripChecklistPanelComponent {
  readonly todoItems = input.required<readonly ChecklistItem[]>();
  readonly packingItems = input.required<readonly ChecklistItem[]>();
  readonly deadlineAlerts = input<readonly TripDeadlineAlert[]>([]);
  readonly totalCount = input.required<number>();
  readonly doneCount = input.required<number>();
  readonly progressPercent = input.required<number>();
  readonly urgentCount = input<number>(0);
  readonly loading = input<boolean>(false);
  readonly mutating = input<boolean>(false);
  /** Bumped by the parent after each successful add so the draft is only cleared on success. */
  readonly createSuccessSeq = input<number>(0);
  /** Bumped by the parent after each successful inline edit so edit mode stays open on API errors. */
  readonly updateSuccessSeq = input<number>(0);

  readonly itemCreated = output<CreateChecklistItemEvent>();
  readonly itemToggled = output<ChecklistItem>();
  readonly itemUpdated = output<UpdateChecklistItemEvent>();
  readonly itemDeleted = output<string>();
  readonly openLibraryRequested = output<void>();
  readonly saveCurrentRequested = output<void>();

  protected readonly editingId = signal<string | null>(null);
  private lastUpdateSeq: number | null = null;
  private savingItemId: string | null = null;

  protected readonly todoDoneCount = computed(
    () => this.todoItems().filter((i) => i.is_done).length,
  );
  protected readonly packingDoneCount = computed(
    () => this.packingItems().filter((i) => i.is_done).length,
  );

  constructor() {
    effect(() => {
      const seq = this.updateSuccessSeq();
      if (this.lastUpdateSeq === null) {
        this.lastUpdateSeq = seq;
        return;
      }
      if (seq === this.lastUpdateSeq) {
        return;
      }
      this.lastUpdateSeq = seq;
      untracked(() => {
        if (this.savingItemId === null || this.editingId() === this.savingItemId) {
          this.editingId.set(null);
        }
        this.savingItemId = null;
      });
    });
  }

  protected startEditing(itemId: string): void {
    this.savingItemId = null;
    this.editingId.set(itemId);
  }

  protected cancelEditing(): void {
    this.savingItemId = null;
    this.editingId.set(null);
  }

  protected handleEditSaved(event: UpdateChecklistItemEvent): void {
    this.savingItemId = event.itemId;
    this.itemUpdated.emit(event);
  }

  protected formatDueShort(due: string): string {
    return formatDueShort(due);
  }
}
