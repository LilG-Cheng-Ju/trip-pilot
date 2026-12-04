import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  signal,
} from '@angular/core';

import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { ChecklistGroup, ChecklistItem } from '../../core/models/tripilot.models';
import {
  classifyDueUrgency,
  diffDaysFromToday,
  DueUrgency,
  formatDueShort,
  TripDeadlineAlert,
} from '../../core/utils/checklist.utils';
import { readInputValue } from '../../core/utils/form-events.utils';
import { AppDateInputComponent } from '../../shared/date-input.component';
import { ItineraryCardMenuComponent } from './itinerary-card-menu.component';

export interface CreateChecklistItemEvent {
  title: string;
  group: ChecklistGroup;
  due_date: string | null;
}

export interface UpdateChecklistItemEvent {
  itemId: string;
  title: string;
  due_date: string | null;
}

/**
 * Pure presentational pre-trip checklist & packing ledger unified into a single
 * Editorial Ink surface (Deep Ink-Navy hero + inline quick-add + two hairline columns).
 */
@Component({
  selector: 'app-trip-checklist-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, AppDateInputComponent, ItineraryCardMenuComponent],
  template: `
    <section class="prep-ledger">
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
            @if (totalCount() > 0) {
              <button
                type="button"
                class="hero-btn ghost hero-save-btn"
                [attr.aria-label]="'checklist.saveAsList' | t"
                [title]="'checklist.saveAsList' | t"
                [disabled]="mutating()"
                (click)="saveCurrentRequested.emit()"
              >
                <span class="ms-icon sm" aria-hidden="true">bookmark_add</span>
                <span class="hero-btn-label">{{ 'checklist.saveAsList' | t }}</span>
              </button>
            }
            <button
              type="button"
              class="hero-btn accent hero-load-btn"
              [disabled]="mutating()"
              (click)="openLibraryRequested.emit()"
            >
              <span class="ms-icon sm" aria-hidden="true">playlist_add</span>
              <span>{{ 'checklist.loadLists' | t }}</span>
            </button>
          </div>
        </div>

        <div
          class="progress-track"
          role="progressbar"
          [attr.aria-valuenow]="progressPercent()"
          aria-valuemin="0"
          aria-valuemax="100"
        >
          <div class="progress-fill" [style.width.%]="progressPercent()"></div>
        </div>
      </header>

      <form class="quick-add-form" (submit)="$event.preventDefault(); submitNew()">
        <div class="group-toggle" role="group" [attr.aria-label]="'checklist.tabPrep' | t">
          <button
            type="button"
            class="toggle-chip"
            [class.active]="draftGroup() === 'TODO'"
            (click)="setDraftGroup('TODO')"
          >
            {{ 'checklist.groupTodo' | t }}
          </button>
          <button
            type="button"
            class="toggle-chip"
            [class.active]="draftGroup() === 'PACKING'"
            (click)="setDraftGroup('PACKING')"
          >
            {{ 'checklist.groupPacking' | t }}
          </button>
        </div>

        <div class="input-submit-row">
          <input
            type="text"
            class="quick-input"
            maxlength="160"
            [placeholder]="'checklist.addPlaceholder' | t"
            [value]="draftTitle()"
            (input)="draftTitle.set(readInputValue($event))"
          />

          @if (draftGroup() === 'TODO') {
            <app-date-input
              variant="trigger"
              [value]="draftDueDate()"
              [allowClear]="true"
              [ariaLabel]="'checklist.addDueToggle' | t"
              (valueChange)="draftDueDate.set($event)"
            />
          }

          <button
            type="submit"
            class="btn-primary add-submit-btn"
            [attr.aria-label]="'checklist.addButton' | t"
            [title]="'checklist.addButton' | t"
            [disabled]="mutating() || !draftTitle().trim()"
          >
            <span class="ms-icon sm" aria-hidden="true">add</span>
            <span class="add-submit-label">{{ 'checklist.addButton' | t }}</span>
          </button>
        </div>
      </form>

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
                  <span class="ms-icon sm alert-ico" aria-hidden="true">event_upcoming</span>
                  <div class="alert-body">
                    <span class="alert-title">
                      {{ 'checklist.stayCancelReminder' | t: { title: alert.stayTitle } }}
                    </span>
                    <span class="alert-source">{{ 'checklist.fromItinerary' | t }}</span>
                  </div>
                  <span
                    class="due-pill font-mono tabular-nums"
                    [class.overdue]="alert.urgency === 'overdue'"
                    [class.soon]="alert.urgency === 'soon'"
                  >
                    {{ formatDueShort(alert.deadline) }}
                    @if (alert.daysLeft !== null && alert.daysLeft <= 0) {
                      · {{ 'checklist.dueTodayOrPast' | t }}
                    } @else if (alert.daysLeft !== null && alert.daysLeft <= 7) {
                      · {{ 'checklist.dueDaysLeft' | t: { days: alert.daysLeft } }}
                    }
                  </span>
                </div>
              }
            </div>
          }

          @if (todoItems().length === 0) {
            <p class="empty-hint">{{ 'checklist.todoEmpty' | t }}</p>
          } @else {
            <div class="check-list">
              @for (item of todoItems(); track item.id) {
                <div class="check-row" [class.done]="item.is_done">
                  <button
                    type="button"
                    class="check-box"
                    [class.checked]="item.is_done"
                    [attr.aria-pressed]="item.is_done"
                    [attr.aria-label]="item.title"
                    (click)="itemToggled.emit(item)"
                  >
                    @if (item.is_done) {
                      <span class="ms-icon sm" aria-hidden="true">check</span>
                    }
                  </button>

                  @if (editingId() === item.id) {
                    <div class="edit-block">
                      <input
                        type="text"
                        class="edit-input"
                        maxlength="160"
                        [value]="editTitle()"
                        (input)="editTitle.set(readInputValue($event))"
                        (keydown.enter)="$event.preventDefault(); saveEdit(item.id)"
                      />
                      <app-date-input
                        variant="trigger"
                        [compact]="true"
                        [value]="editDueDate()"
                        [allowClear]="true"
                        [ariaLabel]="'checklist.addDueToggle' | t"
                        (valueChange)="editDueDate.set($event)"
                      />
                      <div class="edit-actions">
                        <button
                          type="button"
                          class="icon-btn edit-save-btn"
                          [disabled]="!editTitle().trim()"
                          (click)="saveEdit(item.id)"
                        >
                          <span class="ms-icon sm" aria-hidden="true">check</span>
                        </button>
                        <button type="button" class="icon-btn" (click)="cancelEdit()">
                          <span class="ms-icon sm" aria-hidden="true">close</span>
                        </button>
                      </div>
                    </div>
                  } @else {
                    <button type="button" class="row-content" (click)="itemToggled.emit(item)">
                      <span class="row-title">{{ item.title }}</span>
                      @if (item.due_date; as due) {
                        <span
                          class="due-pill font-mono tabular-nums"
                          [class.overdue]="!item.is_done && dueUrgency(due) === 'overdue'"
                          [class.soon]="!item.is_done && dueUrgency(due) === 'soon'"
                        >
                          {{ formatDueShort(due) }}
                          @if (!item.is_done && dueUrgency(due) === 'overdue') {
                            · {{ 'checklist.dueTodayOrPast' | t }}
                          } @else if (!item.is_done && dueUrgency(due) === 'soon') {
                            · {{ 'checklist.dueDaysLeft' | t: { days: dueDaysLeft(due) ?? 1 } }}
                          }
                        </span>
                      }
                    </button>

                    <app-itinerary-card-menu
                      variant="connector"
                      (edited)="startEdit(item)"
                      (deleted)="itemDeleted.emit(item.id)"
                    />
                  }
                </div>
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
            <p class="empty-hint">{{ 'checklist.packingEmpty' | t }}</p>
          } @else {
            <div class="check-list">
              @for (item of packingItems(); track item.id) {
                <div class="check-row" [class.done]="item.is_done">
                  <button
                    type="button"
                    class="check-box"
                    [class.checked]="item.is_done"
                    [attr.aria-pressed]="item.is_done"
                    [attr.aria-label]="item.title"
                    (click)="itemToggled.emit(item)"
                  >
                    @if (item.is_done) {
                      <span class="ms-icon sm" aria-hidden="true">check</span>
                    }
                  </button>

                  @if (editingId() === item.id) {
                    <div class="edit-block">
                      <input
                        type="text"
                        class="edit-input"
                        maxlength="160"
                        [value]="editTitle()"
                        (input)="editTitle.set(readInputValue($event))"
                        (keydown.enter)="$event.preventDefault(); saveEdit(item.id)"
                      />
                      <button
                        type="button"
                        class="icon-btn edit-save-btn"
                        [disabled]="!editTitle().trim()"
                        (click)="saveEdit(item.id)"
                      >
                        <span class="ms-icon sm" aria-hidden="true">check</span>
                      </button>
                      <button type="button" class="icon-btn" (click)="cancelEdit()">
                        <span class="ms-icon sm" aria-hidden="true">close</span>
                      </button>
                    </div>
                  } @else {
                    <button type="button" class="row-content" (click)="itemToggled.emit(item)">
                      <span class="row-title">{{ item.title }}</span>
                      @if (item.due_date; as due) {
                        <span
                          class="due-pill font-mono tabular-nums"
                          [class.overdue]="!item.is_done && dueUrgency(due) === 'overdue'"
                          [class.soon]="!item.is_done && dueUrgency(due) === 'soon'"
                        >
                          {{ formatDueShort(due) }}
                        </span>
                      }
                    </button>

                    <app-itinerary-card-menu
                      variant="connector"
                      (edited)="startEdit(item)"
                      (deleted)="itemDeleted.emit(item.id)"
                    />
                  }
                </div>
              }
            </div>
          }
        </section>
      </div>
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
      padding: 15px 18px 14px;
      background:
        radial-gradient(circle at 100% 0%, rgba(196, 146, 76, 0.2), transparent 55%),
        var(--color-primary);
      color: var(--color-text-on-primary);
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
      color: rgba(248, 247, 244, 0.72);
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
      color: #f8f7f4;
    }

    .hero-total {
      font-size: 0.96rem;
      color: rgba(248, 247, 244, 0.6);
    }

    .urgent-chip {
      font-size: 0.71rem;
      font-weight: 600;
      padding: 2px 8px;
      border-radius: var(--radius-xs);
      border: 1px solid rgba(196, 146, 76, 0.45);
      background: rgba(196, 146, 76, 0.16);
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
      gap: 5px;
      height: 30px;
      padding: 0 11px;
      border-radius: var(--radius-pill);
      font: inherit;
      font-size: 0.76rem;
      font-weight: 600;
      white-space: nowrap;
      cursor: pointer;
      transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
    }

    .hero-btn.ghost {
      border: 1px solid rgba(248, 247, 244, 0.24);
      background: transparent;
      color: rgba(248, 247, 244, 0.88);
    }

    .hero-btn.ghost:hover:not(:disabled) {
      background: rgba(255, 255, 255, 0.14);
      border-color: rgba(248, 247, 244, 0.42);
      color: #ffffff;
    }

    .hero-save-btn {
      width: 30px;
      height: 30px;
      padding: 0;
      justify-content: center;
    }

    .hero-btn-label {
      display: none;
    }

    .hero-btn.accent {
      border: 1px solid rgba(217, 179, 124, 0.5);
      background: rgba(196, 146, 76, 0.14);
      color: var(--color-accent-light);
    }

    .hero-btn.accent:hover:not(:disabled) {
      background: rgba(196, 146, 76, 0.24);
      border-color: var(--color-accent-light);
      color: #ffffff;
    }

    .hero-btn:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    .progress-track {
      height: 4px;
      border-radius: var(--radius-pill);
      background: rgba(248, 247, 244, 0.16);
      overflow: hidden;
    }

    .progress-fill {
      height: 100%;
      border-radius: var(--radius-pill);
      background: var(--color-accent-light);
      transition: width 220ms ease;
    }

    .quick-add-form {
      padding: 12px 16px;
      background: var(--color-surface-alt);
      border-bottom: 1px solid var(--color-border);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .group-toggle {
      display: inline-flex;
      align-items: center;
      align-self: flex-start;
      gap: 14px;
      height: auto;
      padding: 0;
      border: 0;
      border-radius: 0;
      background: transparent;
      box-sizing: border-box;
    }

    .toggle-chip {
      height: auto;
      padding: 2px 0 4px;
      border: 0;
      border-bottom: 1.5px solid transparent;
      border-radius: 0;
      background: transparent;
      color: var(--color-text-muted);
      font: inherit;
      font-size: 0.76rem;
      font-weight: 600;
      white-space: nowrap;
      cursor: pointer;
      transition: color 140ms ease, border-color 140ms ease;
    }

    .toggle-chip.active {
      background: transparent;
      box-shadow: none;
      color: var(--color-primary);
      border-bottom-color: var(--color-accent);
    }

    .input-submit-row {
      --date-trigger-height: 36px;
      display: flex;
      flex-wrap: nowrap;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }

    .quick-input {
      flex: 1 1 0;
      min-width: 0;
      height: 36px;
      padding: 6px 10px;
      border: 1px solid var(--color-input-border);
      border-radius: var(--radius-sm);
      background: var(--color-surface);
      color: var(--color-text-primary);
      font: inherit;
      font-size: 0.84rem;
    }

    .quick-input:focus {
      outline: none;
      border-color: var(--color-primary);
      box-shadow: 0 0 0 3px var(--color-primary-tint);
    }

    .add-submit-btn {
      width: 36px;
      height: 36px;
      padding: 0;
      white-space: nowrap;
      flex-shrink: 0;
    }

    .add-submit-btn:disabled {
      background: var(--color-surface-muted);
      color: var(--color-text-muted);
      border: 1px solid var(--color-border);
      opacity: 1;
    }

    .add-submit-label {
      display: none;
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
      color: var(--color-primary);
    }

    .section-count {
      font-size: 0.8rem;
      font-weight: 600;
      color: var(--color-accent-ink);
    }

    .alerts-strip {
      display: flex;
      flex-direction: column;
      border-bottom: 1px solid var(--color-border-soft);
      padding: 8px 0;
      gap: 6px;
    }

    .alert-row {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 7px 10px;
      border-radius: var(--radius-sm);
      background: var(--color-accent-soft);
    }

    .alert-ico {
      color: var(--color-accent-ink);
      flex-shrink: 0;
    }

    .alert-body {
      flex: 1 1 auto;
      min-width: 0;
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 6px;
    }

    .alert-title {
      font-size: 0.82rem;
      font-weight: 600;
      color: var(--color-accent-ink);
    }

    .alert-source {
      font-size: 0.7rem;
      color: var(--color-text-secondary);
    }

    .empty-hint {
      margin: var(--space-3) 0 0;
      font-size: 0.82rem;
      color: var(--color-text-muted);
    }

    .check-list {
      display: flex;
      flex-direction: column;
    }

    .check-row {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 9px 0;
      border-bottom: 1px solid var(--color-border-soft);
    }

    .check-row:last-child {
      border-bottom: none;
      padding-bottom: 2px;
    }

    .check-box {
      width: 20px;
      height: 20px;
      flex-shrink: 0;
      padding: 0;
      border-radius: var(--radius-xs);
      border: 1.5px solid var(--color-border-strong);
      background: var(--color-surface);
      color: var(--color-text-on-primary);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: background-color 140ms ease, border-color 140ms ease;
    }

    .check-box.checked {
      border-color: var(--color-primary);
      background: var(--color-primary);
    }

    .row-content {
      flex: 1 1 auto;
      min-width: 0;
      padding: 0;
      border: 0;
      background: transparent;
      font: inherit;
      text-align: left;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px 8px;
      cursor: pointer;
    }

    .row-title {
      font-size: 0.88rem;
      font-weight: 500;
      color: var(--color-text-primary);
      word-break: break-word;
    }

    .check-row.done .row-title {
      text-decoration: line-through;
      color: var(--color-text-muted);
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

    .due-pill.soon {
      background: var(--color-accent-soft);
      color: var(--color-accent-ink);
    }

    .due-pill.overdue {
      background: var(--color-alert-soft);
      color: var(--color-alert-ink);
    }

    .edit-block {
      flex: 1 1 auto;
      min-width: 0;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }

    .edit-input {
      flex: 1 1 130px;
      min-width: 0;
      height: 34px;
      padding: 4px 9px;
      border: 1px solid var(--color-primary);
      border-radius: var(--radius-sm);
      background: var(--color-bg);
      color: var(--color-text-primary);
      font: inherit;
      font-size: 0.85rem;
    }

    .edit-actions {
      display: inline-flex;
      align-items: center;
      gap: 2px;
    }

    .edit-save-btn:not(:disabled) {
      color: var(--color-primary);
    }

    @media (min-width: 640px) {
      .hero-btn {
        height: 32px;
        padding: 0 12px;
        font-size: 0.78rem;
      }
      .hero-save-btn {
        width: auto;
        height: 32px;
        padding: 0 11px;
      }
      .hero-btn-label {
        display: inline;
      }
      .quick-add-form {
        flex-direction: row;
        align-items: center;
      }
      .group-toggle {
        display: inline-grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        height: 38px;
        padding: 3px;
        gap: 3px;
        border-radius: var(--radius-sm);
        background: var(--color-surface-muted);
        border: 1px solid var(--color-border);
      }
      .toggle-chip {
        height: 100%;
        padding: 0 11px;
        border-bottom: 0;
        border-radius: var(--radius-xs);
        color: var(--color-text-secondary);
        font-size: 0.78rem;
      }
      .toggle-chip.active {
        background: var(--color-surface);
        color: var(--color-primary);
        box-shadow: var(--shadow-card);
      }
      .input-submit-row {
        --date-trigger-height: 38px;
        flex: 1 1 auto;
      }
      .quick-input {
        height: 38px;
        padding: 7px 11px;
        font-size: 0.86rem;
      }
      .add-submit-btn {
        width: auto;
        height: 38px;
        padding: 0 12px;
        font-size: 0.8rem;
      }
      .add-submit-label {
        display: inline;
      }
    }

    @media (min-width: 900px) {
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
  readonly mutating = input<boolean>(false);

  readonly itemCreated = output<CreateChecklistItemEvent>();
  readonly itemToggled = output<ChecklistItem>();
  readonly itemUpdated = output<UpdateChecklistItemEvent>();
  readonly itemDeleted = output<string>();
  readonly openLibraryRequested = output<void>();
  readonly saveCurrentRequested = output<void>();

  protected readonly readInputValue = readInputValue;
  protected readonly draftGroup = signal<ChecklistGroup>('TODO');
  protected readonly draftTitle = signal('');
  protected readonly draftDueDate = signal('');

  protected readonly editingId = signal<string | null>(null);
  protected readonly editTitle = signal('');
  protected readonly editDueDate = signal('');

  protected readonly todoDoneCount = computed(
    () => this.todoItems().filter((i) => i.is_done).length,
  );
  protected readonly packingDoneCount = computed(
    () => this.packingItems().filter((i) => i.is_done).length,
  );

  protected setDraftGroup(group: ChecklistGroup): void {
    this.draftGroup.set(group);
    if (group === 'PACKING') {
      this.draftDueDate.set('');
    }
  }

  protected submitNew(): void {
    const title = this.draftTitle().trim();
    if (!title) {
      return;
    }
    const group = this.draftGroup();
    const due = group === 'TODO' && this.draftDueDate() ? this.draftDueDate() : null;
    this.itemCreated.emit({ title, group, due_date: due });
    this.draftTitle.set('');
    this.draftDueDate.set('');
  }

  protected startEdit(item: ChecklistItem): void {
    this.editingId.set(item.id);
    this.editTitle.set(item.title);
    this.editDueDate.set(item.due_date ?? '');
  }

  protected cancelEdit(): void {
    this.editingId.set(null);
  }

  protected saveEdit(itemId: string): void {
    const title = this.editTitle().trim();
    if (!title) {
      return;
    }
    this.itemUpdated.emit({
      itemId,
      title,
      due_date: this.editDueDate().trim() || null,
    });
    this.editingId.set(null);
  }

  protected dueUrgency(due: string): DueUrgency {
    return classifyDueUrgency(due);
  }

  protected dueDaysLeft(due: string): number | null {
    return diffDaysFromToday(due);
  }

  protected formatDueShort(due: string): string {
    return formatDueShort(due);
  }
}
