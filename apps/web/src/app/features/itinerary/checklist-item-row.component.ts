import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { ChecklistItem } from '../../core/models/tripilot.models';
import {
  classifyDueUrgency,
  diffDaysFromToday,
  DueUrgency,
  formatDueShort,
} from '../../core/utils/checklist.utils';
import { isImeComposing, readInputValue } from '../../core/utils/form-events.utils';
import { AppDateInputComponent } from '../../shared/date-input.component';
import { ItineraryCardMenuComponent } from './itinerary-card-menu.component';

export interface UpdateChecklistItemEvent {
  itemId: string;
  title: string;
  due_date: string | null;
}

/** Pure presentational checklist row with toggle state, due badge, overflow menu, and inline edit mode. */
@Component({
  selector: 'app-checklist-item-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, AppDateInputComponent, ItineraryCardMenuComponent],
  template: `
    @let row = item();
    <div class="check-row" [class.done]="row.is_done">
      @if (editing()) {
        <div class="edit-block" (keydown.escape)="editCancelled.emit()">
          <input
            #editInput
            type="text"
            class="edit-input"
            maxlength="160"
            [attr.aria-label]="'common.edit' | t"
            [value]="editTitle()"
            (input)="editTitle.set(readInputValue($event))"
            (keydown.enter)="onEditEnter($event, row.id)"
          />
          <div class="edit-foot">
            @if (row.group === 'TODO' || row.due_date) {
              <app-date-input
                variant="trigger"
                [compact]="true"
                [value]="editDueDate()"
                [allowClear]="true"
                [ariaLabel]="'checklist.addDueToggle' | t"
                (valueChange)="editDueDate.set($event)"
              />
            }
            <div class="edit-actions">
              <button
                type="button"
                class="icon-btn edit-save-btn"
                [attr.aria-label]="'common.save' | t"
                [attr.title]="mutating() || !editTitle().trim() ? null : ('common.save' | t)"
                [disabled]="mutating() || !editTitle().trim()"
                (click)="saveEdit(row.id)"
              >
                <span class="ms-icon sm" aria-hidden="true">check</span>
              </button>
              <button
                type="button"
                class="icon-btn"
                [attr.aria-label]="'common.cancel' | t"
                [title]="'common.cancel' | t"
                (click)="editCancelled.emit()"
              >
                <span class="ms-icon sm" aria-hidden="true">close</span>
              </button>
            </div>
          </div>
        </div>
      } @else {
        @let urgency = rowUrgency(row);
        <button
          type="button"
          class="check-box row-toggle"
          [attr.aria-pressed]="row.is_done"
          (click)="toggled.emit(row)"
        >
          <span class="check-indicator" [class.checked]="row.is_done" aria-hidden="true">
            @if (row.is_done) {
              <span class="ms-icon sm">check</span>
            }
          </span>
          <span class="row-text">
            <span class="row-title">{{ row.title }}</span>
            @if (row.due_date; as due) {
              <span
                class="due-pill font-mono tabular-nums"
                [class.overdue]="urgency === 'overdue'"
                [class.today]="urgency === 'today'"
                [class.soon]="urgency === 'soon'"
              >
                {{ formatDueShort(due) }}
                @switch (urgency) {
                  @case ('overdue') {
                    · {{ 'checklist.overdue' | t }}
                  }
                  @case ('today') {
                    · {{ 'checklist.dueToday' | t }}
                  }
                  @case ('soon') {
                    · {{ 'checklist.dueDaysLeft' | t: { days: dueDaysLeft(due) ?? 1 } }}
                  }
                }
              </span>
            }
          </span>
        </button>

        <app-itinerary-card-menu
          variant="connector"
          (edited)="editStarted.emit(row)"
          (deleted)="deleted.emit(row.id)"
        />
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }

    .check-row {
      display: flex;
      align-items: center;
      gap: 4px;
      min-height: 44px;
      border-bottom: 1px solid var(--color-border-soft);
    }

    :host:last-child .check-row {
      border-bottom: none;
    }

    .row-toggle {
      flex: 1 1 auto;
      min-width: 0;
      min-height: 44px;
      padding: 6px 0;
      border: 0;
      border-radius: var(--radius-xs);
      background: transparent;
      color: inherit;
      font: inherit;
      text-align: left;
      display: flex;
      align-items: center;
      gap: 12px;
      cursor: pointer;
    }

    .row-toggle:focus-visible {
      outline: 2px solid var(--color-focus-ring);
      outline-offset: 2px;
    }

    .check-indicator {
      width: 20px;
      height: 20px;
      flex-shrink: 0;
      border-radius: var(--radius-xs);
      border: 1.5px solid var(--color-border-strong);
      background: var(--color-surface);
      color: var(--color-on-primary);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transition: background-color 140ms ease, border-color 140ms ease;
    }

    .check-indicator.checked {
      border-color: var(--color-primary);
      background: var(--color-primary);
    }

    .row-text {
      flex: 1 1 auto;
      min-width: 0;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px 8px;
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

    .due-pill.today {
      background: var(--color-accent-soft);
      color: var(--color-accent-ink);
      box-shadow: inset 0 0 0 1px var(--color-accent-border);
    }

    .due-pill.overdue {
      background: var(--color-danger-soft);
      color: var(--color-danger-ink);
    }

    .edit-block {
      flex: 1 1 auto;
      min-width: 0;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      padding: 8px 0;
    }

    .edit-input {
      flex: 1 1 100%;
      min-width: 0;
      height: 40px;
      padding: 0 12px;
      border: 1px solid var(--color-primary);
      border-radius: var(--radius-sm);
      background: var(--color-bg);
      color: var(--color-text-primary);
      font: inherit;
      font-size: 1rem;
    }

    .edit-input:focus {
      outline: none;
      box-shadow: 0 0 0 3px var(--color-primary-tint);
    }

    .edit-input:focus-visible {
      outline: 2px solid var(--color-focus-ring);
      outline-offset: 1px;
      box-shadow: 0 0 0 3px var(--color-primary-tint);
    }

    .edit-foot {
      flex: 1 1 100%;
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }

    .edit-actions {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      margin-left: auto;
    }

    .edit-save-btn:not(:disabled) {
      color: var(--color-heading);
    }

    @media (min-width: 480px) {
      .edit-block {
        flex-wrap: nowrap;
      }
      .edit-input {
        flex: 1 1 160px;
        height: 36px;
        font-size: 0.86rem;
      }
      .edit-foot {
        flex: 0 0 auto;
      }
    }
  `,
})
export class ChecklistItemRowComponent {
  readonly item = input.required<ChecklistItem>();
  readonly editing = input(false);
  readonly mutating = input(false);

  readonly toggled = output<ChecklistItem>();
  readonly editStarted = output<ChecklistItem>();
  readonly editSaved = output<UpdateChecklistItemEvent>();
  readonly editCancelled = output<void>();
  readonly deleted = output<string>();

  private readonly injector = inject(Injector);
  private readonly editInput = viewChild<ElementRef<HTMLInputElement>>('editInput');

  protected readonly readInputValue = readInputValue;
  protected readonly editTitle = signal('');
  protected readonly editDueDate = signal('');

  private wasEditing = false;
  private syncedTitle: string | null = null;
  private syncedDueDate: string | null = null;

  constructor() {
    effect(() => {
      const isEditing = this.editing();
      const row = this.item();
      untracked(() => {
        if (!isEditing) {
          this.wasEditing = false;
          this.syncedTitle = null;
          this.syncedDueDate = null;
          return;
        }
        const nextDue = row.due_date ?? '';
        if (!this.wasEditing) {
          this.wasEditing = true;
          this.syncedTitle = row.title;
          this.syncedDueDate = nextDue;
          this.editTitle.set(row.title);
          this.editDueDate.set(nextDue);
          afterNextRender(() => this.editInput()?.nativeElement.focus(), {
            injector: this.injector,
          });
          return;
        }
        if (row.title !== this.syncedTitle || nextDue !== this.syncedDueDate) {
          this.syncedTitle = row.title;
          this.syncedDueDate = nextDue;
          this.editTitle.set(row.title);
          this.editDueDate.set(nextDue);
        }
      });
    });
  }

  protected onEditEnter(event: Event, itemId: string): void {
    if (isImeComposing(event)) {
      return;
    }
    event.preventDefault();
    this.saveEdit(itemId);
  }

  protected saveEdit(itemId: string): void {
    const title = this.editTitle().trim();
    if (!title || this.mutating()) {
      return;
    }
    this.editSaved.emit({
      itemId,
      title,
      due_date: this.editDueDate().trim() || null,
    });
  }

  protected rowUrgency(item: ChecklistItem): DueUrgency {
    return item.is_done ? 'normal' : classifyDueUrgency(item.due_date);
  }

  protected dueDaysLeft(due: string): number | null {
    return diffDaysFromToday(due);
  }

  protected formatDueShort(due: string): string {
    return formatDueShort(due);
  }
}
