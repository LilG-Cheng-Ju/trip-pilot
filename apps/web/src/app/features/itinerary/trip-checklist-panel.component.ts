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
 * Pure presentational pre-trip checklist & packing ledger styled in Editorial Ink hairlines.
 */
@Component({
  selector: 'app-trip-checklist-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, AppDateInputComponent],
  template: `
    <section class="prep-shell">
      <div class="progress-bar-card">
        <div class="progress-head">
          <div class="progress-left">
            <span class="progress-kicker">{{ 'checklist.progressLabel' | t }}</span>
            <strong class="progress-fraction font-display tabular-nums">
              {{ doneCount() }}<span class="progress-total">/{{ totalCount() }}</span>
            </strong>
            @if (urgentCount() > 0) {
              <span class="urgent-chip font-mono tabular-nums">
                {{ 'checklist.urgentBadge' | t: { count: urgentCount() } }}
              </span>
            }
          </div>

          <div class="progress-actions">
            @if (totalCount() > 0) {
              <button
                type="button"
                class="pill-btn compact-pill"
                [disabled]="mutating()"
                (click)="saveCurrentRequested.emit()"
              >
                <span class="ms-icon sm" aria-hidden="true">bookmark_add</span>
                <span>{{ 'checklist.saveAsList' | t }}</span>
              </button>
            }
            <button
              type="button"
              class="btn-primary compact-btn"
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
      </div>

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
            <button
              type="button"
              class="pill-btn due-toggle-btn"
              [class.active-pill]="showDueInput() || !!draftDueDate()"
              [attr.aria-pressed]="showDueInput()"
              [title]="'checklist.addDueToggle' | t"
              (click)="toggleDueInput()"
            >
              <span class="ms-icon sm" aria-hidden="true">event</span>
              <span class="font-mono tabular-nums">
                {{ draftDueDate() ? formatDue(draftDueDate()) : ('checklist.addDueToggle' | t) }}
              </span>
            </button>
          }

          <button
            type="submit"
            class="btn-primary add-submit-btn"
            [disabled]="mutating() || !draftTitle().trim()"
          >
            {{ 'checklist.addButton' | t }}
          </button>
        </div>

        @if (draftGroup() === 'TODO' && showDueInput()) {
          <div class="due-picker-row">
            <app-date-input
              class="due-date-field"
              [value]="draftDueDate()"
              [allowClear]="true"
              [ariaLabel]="'checklist.addDueToggle' | t"
              (valueChange)="draftDueDate.set($event)"
            />
          </div>
        }
      </form>

      <div class="columns-grid">
        <section class="ledger-section">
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
                        class="edit-date"
                        [value]="editDueDate()"
                        [allowClear]="true"
                        [ariaLabel]="'checklist.addDueToggle' | t"
                        (valueChange)="editDueDate.set($event)"
                      />
                      <div class="edit-actions">
                        <button
                          type="button"
                          class="icon-btn"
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

                    <div class="row-actions">
                      <button
                        type="button"
                        class="icon-btn"
                        [attr.aria-label]="'common.edit' | t"
                        (click)="startEdit(item)"
                      >
                        <span class="ms-icon sm" aria-hidden="true">edit</span>
                      </button>
                      <button
                        type="button"
                        class="icon-btn icon-btn--danger"
                        [attr.aria-label]="'common.delete' | t"
                        (click)="itemDeleted.emit(item.id)"
                      >
                        <span class="ms-icon sm" aria-hidden="true">close</span>
                      </button>
                    </div>
                  }
                </div>
              }
            </div>
          }
        </section>

        <section class="ledger-section">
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
                    <div class="edit-block single-line">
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
                        class="icon-btn"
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

                    <div class="row-actions">
                      <button
                        type="button"
                        class="icon-btn"
                        [attr.aria-label]="'common.edit' | t"
                        (click)="startEdit(item)"
                      >
                        <span class="ms-icon sm" aria-hidden="true">edit</span>
                      </button>
                      <button
                        type="button"
                        class="icon-btn icon-btn--danger"
                        [attr.aria-label]="'common.delete' | t"
                        (click)="itemDeleted.emit(item.id)"
                      >
                        <span class="ms-icon sm" aria-hidden="true">close</span>
                      </button>
                    </div>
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
    .prep-shell {
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
    }

    .progress-bar-card,
    .quick-add-form,
    .ledger-section {
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-md);
      box-shadow: var(--shadow-card);
    }

    .progress-bar-card {
      padding: 14px var(--space-4);
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .progress-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }

    .progress-left {
      display: flex;
      align-items: baseline;
      flex-wrap: wrap;
      gap: 8px;
    }

    .progress-kicker {
      font-size: 0.78rem;
      font-weight: 600;
      color: var(--color-text-secondary);
    }

    .progress-fraction {
      font-size: 1.35rem;
      font-weight: 600;
      color: var(--color-primary);
    }

    .progress-total {
      font-size: 0.92rem;
      color: var(--color-text-muted);
    }

    .urgent-chip {
      font-size: 0.72rem;
      font-weight: 700;
      padding: 2px 8px;
      border-radius: var(--radius-xs);
      background: var(--color-accent-soft);
      color: var(--color-accent-ink);
    }

    .progress-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }

    .compact-pill,
    .compact-btn {
      height: 34px;
      padding: 0 12px;
      font-size: 0.8rem;
      white-space: nowrap;
    }

    .progress-track {
      height: 5px;
      border-radius: var(--radius-pill);
      background: var(--color-surface-muted);
      overflow: hidden;
    }

    .progress-fill {
      height: 100%;
      border-radius: var(--radius-pill);
      background: var(--color-accent);
      transition: width 220ms ease;
    }

    .quick-add-form {
      padding: 12px var(--space-4);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .group-toggle {
      display: inline-grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      align-self: flex-start;
      padding: 2px;
      gap: 2px;
      border-radius: var(--radius-sm);
      background: var(--color-surface-muted);
      border: 1px solid var(--color-border);
    }

    .toggle-chip {
      height: 28px;
      padding: 0 12px;
      border: 0;
      border-radius: var(--radius-xs);
      background: transparent;
      color: var(--color-text-secondary);
      font: inherit;
      font-size: 0.78rem;
      font-weight: 600;
      white-space: nowrap;
      cursor: pointer;
    }

    .toggle-chip.active {
      background: var(--color-surface);
      color: var(--color-primary);
      box-shadow: var(--shadow-card);
    }

    .input-submit-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }

    .quick-input {
      flex: 1 1 180px;
      min-width: 0;
      height: 38px;
      padding: 6px 11px;
      border: 1px solid var(--color-input-border);
      border-radius: var(--radius-sm);
      background: var(--color-bg);
      color: var(--color-text-primary);
      font: inherit;
      font-size: 0.86rem;
    }

    .quick-input:focus {
      outline: none;
      border-color: var(--color-primary);
      box-shadow: 0 0 0 3px var(--color-primary-tint);
    }

    .due-toggle-btn {
      height: 38px;
      padding: 0 10px;
      font-size: 0.76rem;
      white-space: nowrap;
    }

    .due-toggle-btn.active-pill {
      border-color: var(--color-accent-border);
      background: var(--color-accent-soft);
      color: var(--color-accent-ink);
      font-weight: 600;
    }

    .add-submit-btn {
      height: 38px;
      padding: 0 14px;
      white-space: nowrap;
      flex-shrink: 0;
    }

    .due-picker-row {
      max-width: 220px;
    }

    .columns-grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-3);
      align-items: start;
    }

    .ledger-section {
      padding: var(--space-4);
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
      color: var(--color-text-muted);
    }

    .alerts-strip {
      display: flex;
      flex-direction: column;
      border-bottom: 1px solid var(--color-border-soft);
      padding: 6px 0;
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

    .row-actions {
      display: flex;
      align-items: center;
      gap: 2px;
      flex-shrink: 0;
    }

    .edit-block {
      flex: 1 1 auto;
      min-width: 0;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }

    .edit-block.single-line {
      flex-wrap: nowrap;
    }

    .edit-input {
      flex: 1 1 140px;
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

    .edit-date {
      width: 150px;
    }

    .edit-actions {
      display: inline-flex;
      align-items: center;
      gap: 2px;
    }

    @media (min-width: 900px) {
      .columns-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: var(--space-4);
      }
      .quick-add-form {
        flex-direction: row;
        align-items: center;
        flex-wrap: wrap;
      }
      .input-submit-row {
        flex: 1 1 320px;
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
  protected readonly showDueInput = signal(false);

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
      this.showDueInput.set(false);
      this.draftDueDate.set('');
    }
  }

  protected toggleDueInput(): void {
    this.showDueInput.update((v) => !v);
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
    this.showDueInput.set(false);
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

  protected formatDue(due: string): string {
    return formatDueShort(due);
  }
}
