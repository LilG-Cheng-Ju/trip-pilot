import {
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { ChecklistGroup } from '../../core/models/tripilot.models';
import { readInputValue } from '../../core/utils/form-events.utils';
import { AppDateInputComponent } from '../../shared/date-input.component';

export interface CreateChecklistItemEvent {
  title: string;
  group: ChecklistGroup;
  due_date: string | null;
}

/** Pure presentational quick-add bar for TODO and PACKING checklist items. */
@Component({
  selector: 'app-checklist-quick-add',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, AppDateInputComponent],
  template: `
    <form class="quick-add-form" (submit)="$event.preventDefault(); submitNew()">
      <div class="group-picker">
        <span class="group-label">{{ 'checklist.addTo' | t }}</span>
        <div class="group-toggle" role="group" [attr.aria-label]="'checklist.addTo' | t">
          <button
            type="button"
            class="toggle-chip"
            [class.active]="draftGroup() === 'TODO'"
            [attr.aria-pressed]="draftGroup() === 'TODO'"
            (click)="setDraftGroup('TODO')"
          >
            {{ 'checklist.groupTodo' | t }}
          </button>
          <button
            type="button"
            class="toggle-chip"
            [class.active]="draftGroup() === 'PACKING'"
            [attr.aria-pressed]="draftGroup() === 'PACKING'"
            (click)="setDraftGroup('PACKING')"
          >
            {{ 'checklist.groupPacking' | t }}
          </button>
        </div>
      </div>

      <div class="input-submit-row">
        <input
          #quickInput
          type="text"
          class="quick-input"
          maxlength="160"
          [placeholder]="'checklist.addPlaceholder' | t"
          [attr.aria-label]="'checklist.addPlaceholder' | t"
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
          [disabled]="mutating() || !draftTitle().trim()"
          (mousedown)="$event.preventDefault()"
        >
          {{ 'checklist.addButton' | t }}
        </button>
      </div>
    </form>
  `,
  styles: `
    .quick-add-form {
      padding: 12px 16px;
      background: var(--color-surface-alt);
      border-bottom: 1px solid var(--color-border);
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .group-picker {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .group-label {
      font-size: 0.74rem;
      font-weight: 600;
      color: var(--color-text-muted);
    }

    .group-toggle {
      display: inline-grid;
      grid-template-columns: repeat(2, auto);
      overflow: hidden;
      border: 1px solid var(--color-border);
      border-radius: var(--radius-sm);
      background: var(--color-surface-muted);
    }

    .toggle-chip {
      min-height: 34px;
      padding: 0 14px;
      border: 0;
      background: transparent;
      color: var(--color-text-secondary);
      font: inherit;
      font-size: 0.78rem;
      font-weight: 600;
      white-space: nowrap;
      cursor: pointer;
      transition: color 140ms ease, background-color 140ms ease;
    }

    .toggle-chip.active {
      background: var(--color-surface);
      color: var(--color-heading);
      box-shadow: var(--shadow-thumb);
    }

    .toggle-chip:focus-visible {
      outline: 2px solid var(--color-focus-ring);
      outline-offset: -2px;
    }

    .input-submit-row {
      --date-trigger-height: 40px;
      display: flex;
      flex-wrap: nowrap;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }

    .quick-input {
      flex: 1 1 0;
      min-width: 0;
      height: 40px;
      padding: 0 12px;
      border: 1px solid var(--color-input-border);
      border-radius: var(--radius-sm);
      background: var(--color-surface);
      color: var(--color-text-primary);
      font: inherit;
      font-size: 1rem;
    }

    .quick-input:focus {
      outline: none;
      border-color: var(--color-primary);
      box-shadow: 0 0 0 3px var(--color-primary-tint);
    }

    .quick-input:focus-visible {
      outline: 2px solid var(--color-focus-ring);
      outline-offset: 1px;
      border-color: var(--color-primary);
      box-shadow: 0 0 0 3px var(--color-primary-tint);
    }

    .add-submit-btn {
      flex-shrink: 0;
      min-width: 56px;
      height: 40px;
      padding: 0 16px;
      border: 1px solid var(--color-primary);
      font-size: 0.84rem;
      white-space: nowrap;
    }

    .add-submit-btn:disabled {
      background: transparent;
      border-color: var(--color-border-strong);
      color: var(--color-text-muted);
      opacity: 1;
    }

    @media (min-width: 640px) {
      .quick-add-form {
        flex-direction: row;
        align-items: center;
      }
      .group-label {
        display: none;
      }
      .input-submit-row {
        --date-trigger-height: 38px;
        flex: 1 1 auto;
      }
      .quick-input {
        height: 38px;
        padding: 0 11px;
        font-size: 0.86rem;
      }
      .add-submit-btn {
        height: 38px;
        padding: 0 18px;
        font-size: 0.8rem;
      }
    }
  `,
})
export class ChecklistQuickAddComponent {
  readonly mutating = input(false);
  /** Bumped by the parent after each successful add so the draft is only cleared on success. */
  readonly createSuccessSeq = input(0);

  readonly itemCreated = output<CreateChecklistItemEvent>();

  private readonly quickInput = viewChild<ElementRef<HTMLInputElement>>('quickInput');
  private lastCreateSeq: number | null = null;

  protected readonly readInputValue = readInputValue;
  protected readonly draftGroup = signal<ChecklistGroup>('TODO');
  protected readonly draftTitle = signal('');
  protected readonly draftDueDate = signal('');

  constructor() {
    effect(() => {
      const seq = this.createSuccessSeq();
      // The first run only seeds the baseline so re-mounting the tab never steals focus.
      if (this.lastCreateSeq === null) {
        this.lastCreateSeq = seq;
        return;
      }
      if (seq === this.lastCreateSeq) {
        return;
      }
      this.lastCreateSeq = seq;
      untracked(() => {
        this.draftTitle.set('');
        this.draftDueDate.set('');
        this.quickInput()?.nativeElement.focus();
      });
    });
  }

  protected setDraftGroup(group: ChecklistGroup): void {
    this.draftGroup.set(group);
    if (group === 'PACKING') {
      this.draftDueDate.set('');
    }
  }

  protected submitNew(): void {
    const title = this.draftTitle().trim();
    if (!title || this.mutating()) {
      return;
    }
    const group = this.draftGroup();
    const due = group === 'TODO' && this.draftDueDate() ? this.draftDueDate() : null;
    this.itemCreated.emit({ title, group, due_date: due });
  }
}
