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
import { ChecklistGroup, ChecklistListEntry } from '../../core/models/tripilot.models';
import { isImeComposing, readInputValue } from '../../core/utils/form-events.utils';

export interface SaveListSubmitEvent {
  listId: string | null;
  name: string;
  items: ChecklistListEntry[];
}

function snapshotEditor(
  name: string,
  entries: readonly ChecklistListEntry[],
  pendingTitle: string,
): string {
  return JSON.stringify([name, entries, pendingTitle.trim()]);
}

/** Pure presentational form editor for creating or editing a saved checklist template. */
@Component({
  selector: 'app-saved-checklist-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    <form class="modal-form" (submit)="$event.preventDefault(); submit()">
      <label class="field">
        <span>{{ 'checklist.listNameLabel' | t }}</span>
        <input
          type="text"
          maxlength="80"
          [placeholder]="'checklist.listNamePlaceholder' | t"
          [value]="name()"
          (input)="name.set(readInputValue($event))"
        />
      </label>

      <div class="editor-add">
        <div class="type-toggle" role="group" [attr.aria-label]="'checklist.addTo' | t">
          <button
            type="button"
            class="type-chip"
            [class.active]="entryGroup() === 'TODO'"
            [attr.aria-pressed]="entryGroup() === 'TODO'"
            (click)="entryGroup.set('TODO')"
          >
            {{ 'checklist.groupTodo' | t }}
          </button>
          <button
            type="button"
            class="type-chip"
            [class.active]="entryGroup() === 'PACKING'"
            [attr.aria-pressed]="entryGroup() === 'PACKING'"
            (click)="entryGroup.set('PACKING')"
          >
            {{ 'checklist.groupPacking' | t }}
          </button>
        </div>
        <div class="editor-input-row">
          <input
            type="text"
            class="editor-entry-input"
            maxlength="160"
            [placeholder]="'checklist.listItemPlaceholder' | t"
            [attr.aria-label]="'checklist.listItemPlaceholder' | t"
            [value]="entryTitle()"
            (input)="entryTitle.set(readInputValue($event))"
            (keydown.enter)="onEntryEnter($event)"
          />
          <button
            type="button"
            class="pill-btn editor-add-btn"
            [disabled]="!entryTitle().trim() || entries().length >= maxEntries()"
            (click)="addEntry()"
          >
            {{ 'checklist.addButton' | t }}
          </button>
        </div>
      </div>

      <div class="editor-items-list">
        @for (entry of entries(); track $index) {
          <div class="editor-entry-row">
            <span class="entry-group-tag font-mono">
              {{
                entry.group === 'TODO' ? ('checklist.groupTodo' | t) : ('checklist.groupPacking' | t)
              }}
            </span>
            <span class="entry-title">{{ entry.title }}</span>
            <button
              type="button"
              class="icon-btn icon-btn--danger"
              [attr.aria-label]="'common.delete' | t"
              [title]="'common.delete' | t"
              (click)="removeEntry($index)"
            >
              <span class="ms-icon sm" aria-hidden="true">close</span>
            </button>
          </div>
        }
      </div>

      <p class="hint-copy">
        @if (entries().length === 0) {
          {{ 'checklist.editorEmptyHint' | t }}
        } @else if (entries().length >= maxEntries()) {
          {{ 'checklist.listCapReached' | t }}
        } @else {
          {{ 'checklist.listItemsCount' | t: { count: entries().length } }}
        }
      </p>

      <div class="modal-actions">
        <button type="button" class="btn-ghost" [disabled]="busy()" (click)="cancelled.emit()">
          {{ 'common.cancel' | t }}
        </button>
        <button
          type="submit"
          class="btn-primary"
          [disabled]="busy() || !name().trim() || entries().length === 0"
        >
          {{ busy() ? ('checklist.savingList' | t) : ('checklist.saveListBtn' | t) }}
        </button>
      </div>
    </form>
  `,
  styles: `
    .field input:not([type='checkbox']):not([type='radio']) {
      font-size: 1rem;
    }

    .modal-actions {
      position: sticky;
      bottom: 0;
      z-index: 1;
      margin: var(--space-2) calc(-1 * var(--space-5)) calc(-1 * var(--space-5));
      padding: 10px var(--space-5) calc(var(--space-4) + env(safe-area-inset-bottom, 0px));
      background: var(--color-surface);
      border-top: 1px solid var(--color-border-soft);
    }

    .hint-copy {
      margin: 4px 0;
      font-size: 0.8rem;
      color: var(--color-text-muted);
    }

    .editor-add {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .type-toggle {
      display: inline-grid;
      grid-template-columns: repeat(2, auto);
      align-self: flex-start;
      overflow: hidden;
      border: 1px solid var(--color-border);
      border-radius: var(--radius-sm);
      background: var(--color-surface-muted);
    }

    .type-chip {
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
    }

    .type-chip.active {
      background: var(--color-surface);
      color: var(--color-heading);
      box-shadow: var(--shadow-thumb);
    }

    .type-chip:focus-visible {
      outline: 2px solid var(--color-focus-ring);
      outline-offset: -2px;
    }

    .editor-input-row {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .editor-entry-input {
      flex: 1 1 0;
      min-width: 0;
      height: 40px;
      padding: 0 12px;
      border: 1px solid var(--color-input-border);
      border-radius: var(--radius-sm);
      background: var(--color-bg);
      color: var(--color-text-primary);
      font: inherit;
      font-size: 1rem;
    }

    .editor-entry-input:focus {
      outline: none;
      border-color: var(--color-primary);
      box-shadow: 0 0 0 3px var(--color-primary-tint);
    }

    .editor-entry-input:focus-visible {
      outline: 2px solid var(--color-focus-ring);
      outline-offset: 1px;
      border-color: var(--color-primary);
      box-shadow: 0 0 0 3px var(--color-primary-tint);
    }

    .editor-add-btn {
      height: 40px;
      padding: 0 16px;
    }

    .editor-items-list {
      border-top: 1px solid var(--color-border-soft);
    }

    .editor-entry-row {
      display: flex;
      align-items: center;
      gap: 10px;
      min-height: 44px;
      border-bottom: 1px solid var(--color-border-soft);
    }

    .entry-group-tag {
      flex: 0 0 3.6em;
      font-size: 0.7rem;
      color: var(--color-text-muted);
      white-space: nowrap;
    }

    .entry-title {
      flex: 1 1 auto;
      min-width: 0;
      font-size: 0.86rem;
      color: var(--color-text-primary);
      word-break: break-word;
    }

    @media (min-width: 640px) {
      .editor-entry-input {
        height: 38px;
        font-size: 0.86rem;
      }
      .editor-add-btn {
        height: 38px;
      }
      .field input:not([type='checkbox']):not([type='radio']) {
        font-size: inherit;
      }
    }
  `,
})
export class SavedChecklistEditorComponent {
  readonly listId = input<string | null>(null);
  readonly initialName = input<string>('');
  readonly initialEntries = input<readonly ChecklistListEntry[]>([]);
  readonly busy = input<boolean>(false);
  readonly maxEntries = input<number>(100);

  readonly dirtyChange = output<boolean>();
  readonly submitted = output<SaveListSubmitEvent>();
  readonly cancelled = output<void>();

  protected readonly readInputValue = readInputValue;
  protected readonly name = signal('');
  protected readonly entries = signal<ChecklistListEntry[]>([]);
  protected readonly entryGroup = signal<ChecklistGroup>('PACKING');
  protected readonly entryTitle = signal('');
  private readonly baseline = signal('');

  protected readonly dirty = computed(
    () => snapshotEditor(this.name(), this.entries(), this.entryTitle()) !== this.baseline(),
  );

  constructor() {
    effect(() => {
      this.listId();
      const name = this.initialName();
      const entries = this.initialEntries().map((item) => ({ ...item }));
      untracked(() => {
        this.name.set(name);
        this.entries.set(entries);
        this.entryTitle.set('');
        this.baseline.set(snapshotEditor(name, entries, ''));
      });
    });

    effect(() => {
      this.dirtyChange.emit(this.dirty());
    });
  }

  protected onEntryEnter(event: Event): void {
    if (isImeComposing(event)) {
      return;
    }
    event.preventDefault();
    this.addEntry();
  }

  protected addEntry(): void {
    const title = this.entryTitle().trim();
    if (!title || this.entries().length >= this.maxEntries()) {
      return;
    }
    this.entries.update((prev) => [...prev, { title, group: this.entryGroup() }]);
    this.entryTitle.set('');
  }

  protected removeEntry(index: number): void {
    this.entries.update((prev) => prev.filter((_, i) => i !== index));
  }

  protected submit(): void {
    const name = this.name().trim();
    const items = this.entries();
    if (!name || items.length === 0) {
      return;
    }
    this.submitted.emit({
      listId: this.listId(),
      name,
      items,
    });
  }
}
