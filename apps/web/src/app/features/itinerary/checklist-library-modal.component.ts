import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import { TranslatePipe } from '../../core/i18n/translate.pipe';
import {
  ChecklistGroup,
  ChecklistListEntry,
  ChecklistPreset,
  ChecklistSavedList,
  TripSummary,
} from '../../core/models/tripilot.models';
import { isImeComposing, readInputValue } from '../../core/utils/form-events.utils';
import { handleTablistKeydown } from '../../core/utils/keyboard-nav.utils';
import { AppModalComponent } from '../../shared/modal.component';
import { ItineraryCardMenuComponent } from './itinerary-card-menu.component';

export interface ImportChecklistConfirmEvent {
  presetIds: string[];
  savedListIds: string[];
  sourceTripId: string | null;
}

export interface SaveListSubmitEvent {
  listId: string | null;
  name: string;
  items: ChecklistListEntry[];
}

const MAX_LIST_ENTRIES = 100;

/**
 * Pure presentational sheet for importing built-in templates, personal lists and
 * other trips' checklists, and for creating/editing personal reusable lists.
 */
@Component({
  selector: 'app-checklist-library-modal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppModalComponent, ItineraryCardMenuComponent, TranslatePipe],
  template: `
    <app-modal
      [open]="open()"
      [title]="modalTitleKey() | t"
      [dirty]="editorDirty()"
      (closed)="closed.emit()"
    >
      @if (error(); as err) {
        <div class="modal-error" role="alert">{{ err }}</div>
      }

      @if (mode() === 'save-current') {
        <form class="modal-form" (submit)="$event.preventDefault(); submitSaveCurrent()">
          <label class="field">
            <span>{{ 'checklist.listNameLabel' | t }}</span>
            <input
              type="text"
              maxlength="80"
              [placeholder]="'checklist.listNamePlaceholder' | t"
              [value]="saveCurrentName()"
              (input)="saveCurrentName.set(readInputValue($event))"
            />
          </label>
          <p class="hint-copy">
            {{
              'checklist.saveBreakdown'
                | t: { todo: saveBreakdown().todo, packing: saveBreakdown().packing }
            }}
          </p>
          @if (currentTripEntries().length > maxEntries) {
            <p class="hint-copy">
              {{ 'checklist.saveCapped' | t: { total: currentTripEntries().length } }}
            </p>
          }
          <div class="modal-actions">
            <button type="button" class="btn-ghost" (click)="closed.emit()">
              {{ 'common.cancel' | t }}
            </button>
            <button
              type="submit"
              class="btn-primary"
              [disabled]="busy() || !saveCurrentName().trim() || cappedCurrentEntries().length === 0"
            >
              {{ busy() ? ('checklist.savingList' | t) : ('checklist.saveListBtn' | t) }}
            </button>
          </div>
        </form>
      } @else if (editingListView()) {
        <form class="modal-form" (submit)="$event.preventDefault(); submitListEditor()">
          <label class="field">
            <span>{{ 'checklist.listNameLabel' | t }}</span>
            <input
              type="text"
              maxlength="80"
              [placeholder]="'checklist.listNamePlaceholder' | t"
              [value]="editorName()"
              (input)="editorName.set(readInputValue($event))"
            />
          </label>

          <div class="editor-add">
            <div class="type-toggle" role="group" [attr.aria-label]="'checklist.addTo' | t">
              <button
                type="button"
                class="type-chip"
                [class.active]="editorEntryGroup() === 'TODO'"
                [attr.aria-pressed]="editorEntryGroup() === 'TODO'"
                (click)="editorEntryGroup.set('TODO')"
              >
                {{ 'checklist.groupTodo' | t }}
              </button>
              <button
                type="button"
                class="type-chip"
                [class.active]="editorEntryGroup() === 'PACKING'"
                [attr.aria-pressed]="editorEntryGroup() === 'PACKING'"
                (click)="editorEntryGroup.set('PACKING')"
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
                [value]="editorEntryTitle()"
                (input)="editorEntryTitle.set(readInputValue($event))"
                (keydown.enter)="onEditorEntryEnter($event)"
              />
              <button
                type="button"
                class="pill-btn editor-add-btn"
                [disabled]="!editorEntryTitle().trim() || editorEntries().length >= maxEntries"
                (click)="addEditorEntry()"
              >
                {{ 'checklist.addButton' | t }}
              </button>
            </div>
          </div>

          <div class="editor-items-list">
            @for (entry of editorEntries(); track $index) {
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
                  (click)="removeEditorEntry($index)"
                >
                  <span class="ms-icon sm" aria-hidden="true">close</span>
                </button>
              </div>
            }
          </div>

          <p class="hint-copy">
            @if (editorEntries().length === 0) {
              {{ 'checklist.editorEmptyHint' | t }}
            } @else if (editorEntries().length >= maxEntries) {
              {{ 'checklist.listCapReached' | t }}
            } @else {
              {{ 'checklist.listItemsCount' | t: { count: editorEntries().length } }}
            }
          </p>

          <div class="modal-actions">
            <button type="button" class="btn-ghost" [disabled]="busy()" (click)="cancelListEditor()">
              {{ 'common.cancel' | t }}
            </button>
            <button
              type="submit"
              class="btn-primary"
              [disabled]="busy() || !editorName().trim() || editorEntries().length === 0"
            >
              {{ busy() ? ('checklist.savingList' | t) : ('checklist.saveListBtn' | t) }}
            </button>
          </div>
        </form>
      } @else {
        <div class="library-body">
          <div
            #libraryTablist
            class="seg-row library-tabs"
            role="tablist"
            [attr.aria-label]="'checklist.libraryTitle' | t"
            (keydown)="onTablistKeydown($event)"
          >
            <button
              type="button"
              role="tab"
              class="seg-btn"
              [class.active]="activeTab() === 'saved'"
              [attr.aria-selected]="activeTab() === 'saved'"
              [attr.tabindex]="activeTab() === 'saved' ? 0 : -1"
              (click)="switchTab('saved')"
            >
              {{ 'checklist.tabSaved' | t }}
            </button>
            <button
              type="button"
              role="tab"
              class="seg-btn"
              [class.active]="activeTab() === 'trips'"
              [attr.aria-selected]="activeTab() === 'trips'"
              [attr.tabindex]="activeTab() === 'trips' ? 0 : -1"
              (click)="switchTab('trips')"
            >
              {{ 'checklist.tabPastTrips' | t }}
            </button>
          </div>

          @if (activeTab() === 'saved') {
            @if (loading()) {
              <div class="library-skeleton" role="status" aria-busy="true">
                <span class="sr-only">{{ 'common.loading' | t }}</span>
                @for (row of [1, 2, 3]; track row) {
                  <div class="library-skeleton-row" aria-hidden="true">
                    <span class="skeleton-line w-name"></span>
                    <span class="skeleton-line w-meta"></span>
                  </div>
                }
              </div>
            } @else {
              <div class="sub-block">
                <div class="sub-head">
                  <span class="sub-title">{{ 'checklist.myListsHeading' | t }}</span>
                  <button type="button" class="pill-btn compact-pill" (click)="openNewListEditor()">
                    {{ 'checklist.newListBtn' | t }}
                  </button>
                </div>

                @if (savedLists().length === 0) {
                  <div class="empty-state empty-state--inline">
                    <p>{{ 'checklist.myListsEmpty' | t }}</p>
                  </div>
                } @else {
                  <div class="option-list">
                    @for (list of savedLists(); track list.id) {
                      <div class="option-row">
                        @if (confirmDeleteId() === list.id) {
                          <span class="confirm-text">
                            {{ 'checklist.deleteListConfirm' | t: { name: list.name } }}
                          </span>
                          <div class="confirm-actions">
                            <button type="button" class="inline-btn" (click)="cancelDeleteSavedList()">
                              {{ 'common.cancel' | t }}
                            </button>
                            <button
                              type="button"
                              class="inline-btn danger"
                              [disabled]="busy()"
                              (click)="confirmDeleteSavedList(list.id)"
                            >
                              {{ 'checklist.deleteListConfirmBtn' | t }}
                            </button>
                          </div>
                        } @else {
                          <label class="option-select">
                            <input
                              type="checkbox"
                              [checked]="isSavedSelected(list.id)"
                              (change)="toggleSavedList(list.id)"
                            />
                            <div class="option-text">
                              <span class="option-head">
                                <span class="option-name">{{ list.name }}</span>
                                <span class="option-meta font-mono tabular-nums">
                                  {{ 'checklist.listItemsCount' | t: { count: list.items.length } }}
                                </span>
                              </span>
                            </div>
                          </label>
                          <app-itinerary-card-menu
                            variant="connector"
                            (edited)="openEditListEditor(list)"
                            (deleted)="askDeleteSavedList(list.id)"
                          />
                        }
                      </div>
                    }
                  </div>
                }
              </div>

              <div class="sub-block">
                <div class="sub-head">
                  <span class="sub-title">{{ 'checklist.presetsHeading' | t }}</span>
                </div>
                <div class="option-list">
                  @for (preset of presets(); track preset.id) {
                    <div class="option-row">
                      <label class="option-select">
                        <input
                          type="checkbox"
                          [checked]="isPresetSelected(preset.id)"
                          (change)="togglePreset(preset.id)"
                        />
                        <div class="option-text">
                          <span class="option-head">
                            <span class="option-name">{{ preset.name }}</span>
                            <span class="option-meta font-mono tabular-nums">
                              {{ 'checklist.listItemsCount' | t: { count: preset.items.length } }}
                            </span>
                          </span>
                          <span class="option-desc">{{ preset.description }}</span>
                        </div>
                      </label>
                    </div>
                  }
                </div>
              </div>
            }
          } @else {
            @if (otherTrips().length === 0) {
              <div class="empty-state empty-state--inline">
                <p>{{ 'checklist.pastTripsEmpty' | t }}</p>
              </div>
            } @else {
              <div class="option-list" role="radiogroup" [attr.aria-label]="'checklist.tabPastTrips' | t">
                @for (trip of otherTrips(); track trip.id) {
                  <div class="option-row">
                    <label class="option-select">
                      <input
                        type="radio"
                        name="sourceTripId"
                        [checked]="selectedSourceTripId() === trip.id"
                        (change)="selectedSourceTripId.set(trip.id)"
                      />
                      <div class="option-text">
                        <span class="option-name">{{ trip.title }}</span>
                        <span class="option-desc font-mono tabular-nums">
                          {{ trip.start_date }} → {{ trip.end_date }}
                        </span>
                      </div>
                    </label>
                  </div>
                }
              </div>
            }
          }

          <div class="modal-actions">
            <button type="button" class="btn-ghost" (click)="closed.emit()">
              {{ 'common.cancel' | t }}
            </button>
            <button
              type="button"
              class="btn-primary"
              [disabled]="busy() || !hasImportSelection()"
              (click)="submitImport()"
            >
              @if (busy()) {
                {{ 'checklist.importing' | t }}
              } @else if (activeTab() === 'saved' && selectedCount() > 0) {
                {{ 'checklist.selectedImportCount' | t: { count: selectedCount() } }}
              } @else {
                {{ 'checklist.selectedImportBtn' | t }}
              }
            </button>
          </div>
        </div>
      }
    </app-modal>
  `,
  styles: `
    .modal-error {
      margin-bottom: var(--space-3);
      padding: 8px 11px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--color-danger);
      background: var(--color-danger-soft);
      color: var(--color-danger-ink);
      font-size: 0.8rem;
      font-weight: 600;
    }

    .field input:not([type='checkbox']):not([type='radio']) {
      font-size: 1rem;
    }

    .library-body {
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
    }

    .library-tabs {
      max-width: 320px;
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

    .sub-block {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .sub-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .sub-title {
      font-size: 0.78rem;
      font-weight: 600;
      color: var(--color-text-secondary);
    }

    .compact-pill {
      min-height: 34px;
      padding: 0 12px;
      font-size: 0.78rem;
    }

    .option-list {
      display: flex;
      flex-direction: column;
      border-top: 1px solid var(--color-border-soft);
    }

    .option-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-height: 52px;
      border-bottom: 1px solid var(--color-border-soft);
    }

    .option-select {
      flex: 1 1 auto;
      min-width: 0;
      min-height: 44px;
      padding: 8px 0;
      display: flex;
      align-items: flex-start;
      gap: 12px;
      cursor: pointer;
    }

    .option-select input {
      appearance: none;
      -webkit-appearance: none;
      flex-shrink: 0;
      width: 20px;
      height: 20px;
      margin: 0;
      padding: 0;
      border: 1.5px solid var(--color-border-strong);
      background: var(--color-surface);
      cursor: pointer;
      transition: background-color 140ms ease, border-color 140ms ease;
    }

    .option-select input[type='checkbox'] {
      position: relative;
      border-radius: var(--radius-xs);
    }

    .option-select input[type='radio'] {
      border-radius: 50%;
    }

    .option-select input[type='checkbox']:checked {
      border-color: var(--color-primary);
      background: var(--color-primary);
    }

    .option-select input[type='checkbox']:checked::after {
      content: '';
      position: absolute;
      left: 5px;
      top: 2px;
      width: 5px;
      height: 9px;
      border: solid var(--color-on-primary);
      border-width: 0 2px 2px 0;
      transform: rotate(45deg);
    }

    .option-select input[type='radio']:checked {
      border-color: var(--color-primary);
      background: var(--color-primary);
      box-shadow: inset 0 0 0 4px var(--color-surface);
    }

    .option-select input:focus-visible {
      outline: 2px solid var(--color-focus-ring);
      outline-offset: 2px;
    }

    .option-text {
      flex: 1 1 auto;
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }

    .option-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
    }

    .option-name {
      font-size: 0.86rem;
      font-weight: 600;
      color: var(--color-heading);
      word-break: break-word;
    }

    .option-meta {
      flex-shrink: 0;
      font-size: 0.74rem;
      color: var(--color-text-muted);
    }

    .option-desc {
      font-size: 0.76rem;
      color: var(--color-text-secondary);
      line-height: 1.4;
    }

    .confirm-text {
      flex: 1 1 auto;
      min-width: 0;
      font-size: 0.84rem;
      font-weight: 600;
      color: var(--color-text-primary);
      word-break: break-word;
    }

    .confirm-actions {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }

    .inline-btn {
      min-height: 40px;
      padding: 0 12px;
      border: 0;
      border-radius: var(--radius-sm);
      background: transparent;
      color: var(--color-text-secondary);
      font: inherit;
      font-size: 0.82rem;
      font-weight: 600;
      cursor: pointer;
    }

    .inline-btn.danger {
      color: var(--color-danger);
    }

    .inline-btn:hover:not(:disabled) {
      background: var(--color-hover-wash);
    }

    .inline-btn.danger:hover:not(:disabled) {
      background: var(--color-danger-soft);
    }

    .inline-btn:focus-visible {
      outline: 2px solid var(--color-focus-ring);
      outline-offset: 2px;
    }

    .inline-btn:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    .hint-copy {
      margin: 4px 0;
      font-size: 0.8rem;
      color: var(--color-text-muted);
    }

    .library-skeleton {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
    }

    .library-skeleton-row {
      padding: 10px 12px;
      border: 1px solid var(--color-border-soft);
      border-radius: var(--radius-sm);
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .library-skeleton-row .w-name {
      width: 55%;
    }

    .library-skeleton-row .w-meta {
      width: 30%;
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
export class ChecklistLibraryModalComponent {
  readonly open = input.required<boolean>();
  readonly mode = input<'import' | 'save-current'>('import');
  readonly presets = input<readonly ChecklistPreset[]>([]);
  readonly savedLists = input<readonly ChecklistSavedList[]>([]);
  readonly trips = input<readonly TripSummary[]>([]);
  readonly currentTripId = input.required<string>();
  readonly currentTripEntries = input<readonly ChecklistListEntry[]>([]);
  readonly busy = input<boolean>(false);
  readonly loading = input<boolean>(false);
  readonly error = input<string | null>(null);
  /** Pre-filled name for the save-current form. */
  readonly defaultListName = input<string>('');
  /** Bumped by the parent after a list-editor save succeeds so the sheet returns to the list view. */
  readonly saveCompletedSeq = input<number>(0);

  readonly closed = output<void>();
  readonly importConfirmed = output<ImportChecklistConfirmEvent>();
  readonly savedListSubmitted = output<SaveListSubmitEvent>();
  readonly savedListDeleted = output<string>();

  private readonly libraryTablist = viewChild<ElementRef<HTMLElement>>('libraryTablist');
  protected readonly maxEntries = MAX_LIST_ENTRIES;
  protected readonly readInputValue = readInputValue;
  protected readonly activeTab = signal<'saved' | 'trips'>('saved');
  protected readonly selectedPresetIds = signal<string[]>([]);
  protected readonly selectedSavedIds = signal<string[]>([]);
  protected readonly selectedSourceTripId = signal<string | null>(null);
  protected readonly saveCurrentName = signal('');
  protected readonly confirmDeleteId = signal<string | null>(null);

  protected readonly editingListView = signal(false);
  protected readonly editingListId = signal<string | null>(null);
  protected readonly editorName = signal('');
  protected readonly editorEntries = signal<ChecklistListEntry[]>([]);
  protected readonly editorEntryGroup = signal<ChecklistGroup>('PACKING');
  protected readonly editorEntryTitle = signal('');
  private readonly editorBaseline = signal('');

  protected readonly otherTrips = computed(() =>
    this.trips().filter((t) => t.id !== this.currentTripId()),
  );

  protected readonly cappedCurrentEntries = computed(() =>
    this.currentTripEntries().slice(0, MAX_LIST_ENTRIES),
  );

  protected readonly saveBreakdown = computed(() => {
    const entries = this.cappedCurrentEntries();
    const todo = entries.filter((e) => e.group === 'TODO').length;
    return { todo, packing: entries.length - todo };
  });

  protected readonly selectedCount = computed(
    () => this.selectedPresetIds().length + this.selectedSavedIds().length,
  );

  protected readonly hasImportSelection = computed(() =>
    this.activeTab() === 'trips'
      ? this.selectedSourceTripId() !== null
      : this.selectedCount() > 0,
  );

  protected readonly editorDirty = computed(
    () =>
      this.editingListView() &&
      this.snapshotEditor(
        this.editorName(),
        this.editorEntries(),
        this.editorEntryTitle(),
      ) !== this.editorBaseline(),
  );

  protected readonly modalTitleKey = computed<
    | 'checklist.saveCurrentTitle'
    | 'checklist.editListTitle'
    | 'checklist.createListTitle'
    | 'checklist.libraryTitle'
  >(() => {
    if (this.mode() === 'save-current') {
      return 'checklist.saveCurrentTitle';
    }
    if (this.editingListView()) {
      return this.editingListId() ? 'checklist.editListTitle' : 'checklist.createListTitle';
    }
    return 'checklist.libraryTitle';
  });

  private lastSaveCompletedSeq: number | null = null;

  constructor() {
    effect(() => {
      if (!this.open()) {
        return;
      }
      const defaultName = this.defaultListName();
      untracked(() => {
        this.activeTab.set('saved');
        this.selectedPresetIds.set([]);
        this.selectedSavedIds.set([]);
        this.selectedSourceTripId.set(null);
        this.saveCurrentName.set(defaultName);
        this.confirmDeleteId.set(null);
        this.editingListView.set(false);
      });
    });

    effect(() => {
      const seq = this.saveCompletedSeq();
      // The first run only seeds the baseline so a freshly opened sheet never jumps views.
      if (this.lastSaveCompletedSeq === null) {
        this.lastSaveCompletedSeq = seq;
        return;
      }
      if (seq === this.lastSaveCompletedSeq) {
        return;
      }
      this.lastSaveCompletedSeq = seq;
      untracked(() => this.editingListView.set(false));
    });
  }

  protected onTablistKeydown(event: KeyboardEvent): void {
    handleTablistKeydown(event, this.libraryTablist()?.nativeElement ?? null);
  }

  protected switchTab(tab: 'saved' | 'trips'): void {
    this.activeTab.set(tab);
    this.confirmDeleteId.set(null);
    if (tab === 'saved') {
      this.selectedSourceTripId.set(null);
    } else {
      this.selectedPresetIds.set([]);
      this.selectedSavedIds.set([]);
    }
  }

  protected isPresetSelected(id: string): boolean {
    return this.selectedPresetIds().includes(id);
  }

  protected togglePreset(id: string): void {
    this.selectedPresetIds.update((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  protected isSavedSelected(id: string): boolean {
    return this.selectedSavedIds().includes(id);
  }

  protected toggleSavedList(id: string): void {
    this.selectedSavedIds.update((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  protected askDeleteSavedList(listId: string): void {
    this.confirmDeleteId.set(listId);
  }

  protected cancelDeleteSavedList(): void {
    this.confirmDeleteId.set(null);
  }

  protected confirmDeleteSavedList(listId: string): void {
    this.confirmDeleteId.set(null);
    this.selectedSavedIds.update((prev) => prev.filter((id) => id !== listId));
    this.savedListDeleted.emit(listId);
  }

  protected submitImport(): void {
    if (!this.hasImportSelection()) {
      return;
    }
    const validSavedSet = new Set(this.savedLists().map((row) => row.id));
    const onSavedTab = this.activeTab() === 'saved';
    this.importConfirmed.emit({
      presetIds: onSavedTab ? this.selectedPresetIds() : [],
      savedListIds: onSavedTab
        ? this.selectedSavedIds().filter((id) => validSavedSet.has(id))
        : [],
      sourceTripId: onSavedTab ? null : this.selectedSourceTripId(),
    });
  }

  protected submitSaveCurrent(): void {
    const name = this.saveCurrentName().trim();
    const items = [...this.cappedCurrentEntries()];
    if (!name || items.length === 0) {
      return;
    }
    this.savedListSubmitted.emit({ listId: null, name, items });
  }

  protected openNewListEditor(): void {
    this.openEditor(null, '', []);
  }

  protected openEditListEditor(list: ChecklistSavedList): void {
    this.openEditor(
      list.id,
      list.name,
      list.items.map((item) => ({ ...item })),
    );
  }

  protected cancelListEditor(): void {
    this.editingListView.set(false);
  }

  protected onEditorEntryEnter(event: Event): void {
    if (isImeComposing(event)) {
      return;
    }
    event.preventDefault();
    this.addEditorEntry();
  }

  protected addEditorEntry(): void {
    const title = this.editorEntryTitle().trim();
    if (!title || this.editorEntries().length >= MAX_LIST_ENTRIES) {
      return;
    }
    this.editorEntries.update((prev) => [...prev, { title, group: this.editorEntryGroup() }]);
    this.editorEntryTitle.set('');
  }

  protected removeEditorEntry(index: number): void {
    this.editorEntries.update((prev) => prev.filter((_, i) => i !== index));
  }

  protected submitListEditor(): void {
    const name = this.editorName().trim();
    const items = this.editorEntries();
    if (!name || items.length === 0) {
      return;
    }
    this.savedListSubmitted.emit({
      listId: this.editingListId(),
      name,
      items,
    });
  }

  private openEditor(
    listId: string | null,
    name: string,
    entries: ChecklistListEntry[],
  ): void {
    this.editingListId.set(listId);
    this.editorName.set(name);
    this.editorEntries.set(entries);
    this.editorEntryTitle.set('');
    this.editorBaseline.set(this.snapshotEditor(name, entries, ''));
    this.editingListView.set(true);
  }

  private snapshotEditor(
    name: string,
    entries: readonly ChecklistListEntry[],
    pendingTitle: string,
  ): string {
    return JSON.stringify([name, entries, pendingTitle.trim()]);
  }
}
