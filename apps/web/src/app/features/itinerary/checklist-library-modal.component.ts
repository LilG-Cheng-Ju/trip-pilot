import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  output,
  signal,
} from '@angular/core';

import { TranslatePipe } from '../../core/i18n/translate.pipe';
import {
  ChecklistGroup,
  ChecklistListEntry,
  ChecklistPreset,
  ChecklistSavedList,
  TripSummary,
} from '../../core/models/tripilot.models';
import { readInputValue } from '../../core/utils/form-events.utils';
import { AppModalComponent } from '../../shared/modal.component';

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

/**
 * Pure presentational modal for loading reusable saved/default/past-trip checklists
 * and creating/editing personal reusable lists.
 */
@Component({
  selector: 'app-checklist-library-modal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppModalComponent, TranslatePipe],
  template: `
    <app-modal [open]="open()" [title]="modalTitleKey() | t" (closed)="closed.emit()">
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
            {{ 'checklist.listItemsCount' | t: { count: cappedCurrentEntries().length } }}
          </p>
          <div class="modal-actions">
            <button type="button" class="btn-ghost" (click)="closed.emit()">
              {{ 'common.cancel' | t }}
            </button>
            <button
              type="submit"
              class="btn-primary"
              [disabled]="busy() || !saveCurrentName().trim() || cappedCurrentEntries().length === 0"
            >
              {{ 'checklist.saveListBtn' | t }}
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

          <div class="editor-add-row">
            <button
              type="button"
              class="pill-btn group-pill"
              (click)="toggleEditorEntryGroup()"
            >
              {{
                editorEntryGroup() === 'TODO'
                  ? ('checklist.groupTodo' | t)
                  : ('checklist.groupPacking' | t)
              }}
            </button>
            <input
              type="text"
              class="editor-entry-input"
              maxlength="160"
              [placeholder]="'checklist.listItemPlaceholder' | t"
              [value]="editorEntryTitle()"
              (input)="editorEntryTitle.set(readInputValue($event))"
              (keydown.enter)="$event.preventDefault(); addEditorEntry()"
            />
            <button
              type="button"
              class="pill-btn"
              [disabled]="!editorEntryTitle().trim() || editorEntries().length >= 100"
              (click)="addEditorEntry()"
            >
              {{ 'checklist.addButton' | t }}
            </button>
          </div>

          <div class="editor-items-list">
            @for (entry of editorEntries(); track $index) {
              <div class="editor-entry-row">
                <span class="entry-group-tag">
                  {{
                    entry.group === 'TODO'
                      ? ('checklist.groupTodo' | t)
                      : ('checklist.groupPacking' | t)
                  }}
                </span>
                <span class="entry-title">{{ entry.title }}</span>
                <button
                  type="button"
                  class="icon-btn icon-btn--danger"
                  [attr.aria-label]="'common.delete' | t"
                  (click)="removeEditorEntry($index)"
                >
                  <span class="ms-icon sm" aria-hidden="true">close</span>
                </button>
              </div>
            }
          </div>

          <div class="modal-actions">
            <button type="button" class="btn-ghost" [disabled]="busy()" (click)="cancelListEditor()">
              {{ 'common.cancel' | t }}
            </button>
            <button
              type="submit"
              class="btn-primary"
              [disabled]="busy() || !editorName().trim() || editorEntries().length === 0"
            >
              {{ 'checklist.saveListBtn' | t }}
            </button>
          </div>
        </form>
      } @else {
        <div class="library-body">
          <div class="seg-row library-tabs">
            <button
              type="button"
              class="seg-btn"
              [class.active]="activeTab() === 'saved'"
              (click)="switchTab('saved')"
            >
              {{ 'checklist.tabSaved' | t }}
            </button>
            <button
              type="button"
              class="seg-btn"
              [class.active]="activeTab() === 'trips'"
              (click)="switchTab('trips')"
            >
              {{ 'checklist.tabPastTrips' | t }}
            </button>
          </div>

          @if (activeTab() === 'saved') {
            <div class="sub-block">
              <div class="sub-head">
                <span class="sub-title">{{ 'checklist.myListsHeading' | t }}</span>
                <button type="button" class="pill-btn compact-pill" (click)="openNewListEditor()">
                  <span class="ms-icon sm" aria-hidden="true">add</span>
                  <span>{{ 'checklist.newListBtn' | t }}</span>
                </button>
              </div>

              @if (savedLists().length === 0) {
                <p class="empty-hint">{{ 'checklist.myListsEmpty' | t }}</p>
              } @else {
                <div class="option-list">
                  @for (list of savedLists(); track list.id) {
                    <div class="option-row">
                      <label class="option-select">
                        <input
                          type="checkbox"
                          [checked]="isSavedSelected(list.id)"
                          (change)="toggleSavedList(list.id)"
                        />
                        <div class="option-text">
                          <span class="option-name">{{ list.name }}</span>
                          <span class="option-meta font-mono tabular-nums">
                            {{ 'checklist.listItemsCount' | t: { count: list.items.length } }}
                          </span>
                        </div>
                      </label>
                      <div class="option-actions">
                        <button
                          type="button"
                          class="icon-btn"
                          [attr.aria-label]="'common.edit' | t"
                          (click)="openEditListEditor(list)"
                        >
                          <span class="ms-icon sm" aria-hidden="true">edit</span>
                        </button>
                        <button
                          type="button"
                          class="icon-btn icon-btn--danger"
                          [attr.aria-label]="'common.delete' | t"
                          (click)="deleteSavedList(list.id)"
                        >
                          <span class="ms-icon sm" aria-hidden="true">delete</span>
                        </button>
                      </div>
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
                        <span class="option-name">
                          {{ preset.name }}
                          <span class="option-count font-mono tabular-nums">
                            ({{ preset.items.length }})
                          </span>
                        </span>
                        <span class="option-desc">{{ preset.description }}</span>
                      </div>
                    </label>
                  </div>
                }
              </div>
            </div>
          } @else {
            @if (otherTrips().length === 0) {
              <p class="empty-hint">{{ 'checklist.pastTripsEmpty' | t }}</p>
            } @else {
              <div class="option-list">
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
                        <span class="option-desc tabular-nums">
                          {{ trip.start_date }} — {{ trip.end_date }}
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
              {{
                busy()
                  ? ('checklist.importing' | t)
                  : ('checklist.selectedImportBtn' | t)
              }}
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
      border: 1px solid rgba(200, 75, 59, 0.35);
      background: var(--color-alert-soft);
      color: var(--color-alert-ink);
      font-size: 0.8rem;
      font-weight: 600;
    }

    .library-body {
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
    }

    .library-tabs {
      max-width: 280px;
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
      font-weight: 700;
      color: var(--color-text-secondary);
    }

    .compact-pill {
      height: 28px;
      padding: 0 9px;
      font-size: 0.76rem;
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
      padding: 8px 0;
      border-bottom: 1px solid var(--color-border-soft);
    }

    .option-select {
      flex: 1 1 auto;
      min-width: 0;
      display: flex;
      align-items: flex-start;
      gap: 10px;
      cursor: pointer;
    }

    .option-select input {
      margin-top: 3px;
      accent-color: var(--color-primary);
      cursor: pointer;
    }

    .option-text {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }

    .option-name {
      font-size: 0.86rem;
      font-weight: 600;
      color: var(--color-primary);
    }

    .option-count,
    .option-meta {
      font-size: 0.74rem;
      color: var(--color-text-muted);
    }

    .option-desc {
      font-size: 0.76rem;
      color: var(--color-text-secondary);
      line-height: 1.4;
    }

    .option-actions {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      flex-shrink: 0;
    }

    .empty-hint,
    .hint-copy {
      margin: 4px 0;
      font-size: 0.8rem;
      color: var(--color-text-muted);
    }

    .editor-add-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }

    .group-pill {
      height: 36px;
      padding: 0 10px;
      font-size: 0.76rem;
      white-space: nowrap;
    }

    .editor-entry-input {
      flex: 1 1 150px;
      min-width: 0;
      height: 36px;
      padding: 5px 10px;
      border: 1px solid var(--color-input-border);
      border-radius: var(--radius-sm);
      background: var(--color-bg);
      color: var(--color-text-primary);
      font: inherit;
      font-size: 0.85rem;
    }

    .editor-items-list {
      max-height: 220px;
      overflow-y: auto;
      border-top: 1px solid var(--color-border-soft);
    }

    .editor-entry-row {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 6px 0;
      border-bottom: 1px solid var(--color-border-soft);
    }

    .entry-group-tag {
      font-size: 0.68rem;
      font-weight: 700;
      padding: 2px 6px;
      border-radius: var(--radius-xs);
      background: var(--color-surface-alt);
      color: var(--color-text-secondary);
      white-space: nowrap;
    }

    .entry-title {
      flex: 1 1 auto;
      min-width: 0;
      font-size: 0.84rem;
      color: var(--color-text-primary);
      word-break: break-word;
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
  readonly error = input<string | null>(null);

  readonly closed = output<void>();
  readonly importConfirmed = output<ImportChecklistConfirmEvent>();
  readonly savedListSubmitted = output<SaveListSubmitEvent>();
  readonly savedListDeleted = output<string>();

  protected readonly readInputValue = readInputValue;
  protected readonly activeTab = signal<'saved' | 'trips'>('saved');
  protected readonly selectedPresetIds = signal<string[]>([]);
  protected readonly selectedSavedIds = signal<string[]>([]);
  protected readonly selectedSourceTripId = signal<string | null>(null);
  protected readonly saveCurrentName = signal('');

  protected readonly editingListView = signal(false);
  protected readonly awaitingEditorSave = signal(false);
  protected readonly editingListId = signal<string | null>(null);
  protected readonly editorName = signal('');
  protected readonly editorEntries = signal<ChecklistListEntry[]>([]);
  protected readonly editorEntryGroup = signal<ChecklistGroup>('PACKING');
  protected readonly editorEntryTitle = signal('');

  protected readonly otherTrips = computed(() =>
    this.trips().filter((t) => t.id !== this.currentTripId()),
  );

  protected readonly cappedCurrentEntries = computed(() =>
    this.currentTripEntries().slice(0, 100),
  );

  protected readonly hasImportSelection = computed(() => {
    if (this.activeTab() === 'trips') {
      return this.selectedSourceTripId() !== null;
    }
    return (
      this.selectedPresetIds().length > 0 || this.selectedSavedIds().length > 0
    );
  });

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
      return this.editingListId()
        ? 'checklist.editListTitle'
        : 'checklist.createListTitle';
    }
    return 'checklist.libraryTitle';
  });

  private wasBusyWhileSaving = false;

  constructor() {
    effect(() => {
      if (this.open()) {
        this.selectedPresetIds.set([]);
        this.selectedSavedIds.set([]);
        this.selectedSourceTripId.set(null);
        this.saveCurrentName.set('');
        this.editingListView.set(false);
        this.awaitingEditorSave.set(false);
        this.wasBusyWhileSaving = false;
      }
    });

    // Return to the Saved Lists view only once the awaited save settles without errors.
    effect(() => {
      const busyNow = this.busy();
      if (this.awaitingEditorSave() && busyNow) {
        this.wasBusyWhileSaving = true;
      } else if (this.awaitingEditorSave() && !busyNow && this.wasBusyWhileSaving) {
        this.awaitingEditorSave.set(false);
        this.wasBusyWhileSaving = false;
        if (!this.error()) {
          this.editingListView.set(false);
        }
      }
    });
  }

  protected switchTab(tab: 'saved' | 'trips'): void {
    this.activeTab.set(tab);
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

  protected deleteSavedList(listId: string): void {
    this.selectedSavedIds.update((prev) => prev.filter((id) => id !== listId));
    this.savedListDeleted.emit(listId);
  }

  protected submitImport(): void {
    if (!this.hasImportSelection()) {
      return;
    }
    const validSavedSet = new Set(this.savedLists().map((row) => row.id));
    this.importConfirmed.emit({
      presetIds: this.activeTab() === 'saved' ? this.selectedPresetIds() : [],
      savedListIds:
        this.activeTab() === 'saved'
          ? this.selectedSavedIds().filter((id) => validSavedSet.has(id))
          : [],
      sourceTripId:
        this.activeTab() === 'trips' ? this.selectedSourceTripId() : null,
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
    this.editingListId.set(null);
    this.editorName.set('');
    this.editorEntries.set([]);
    this.editorEntryTitle.set('');
    this.editingListView.set(true);
  }

  protected openEditListEditor(list: ChecklistSavedList): void {
    this.editingListId.set(list.id);
    this.editorName.set(list.name);
    this.editorEntries.set(list.items.map((item) => ({ ...item })));
    this.editorEntryTitle.set('');
    this.editingListView.set(true);
  }

  protected cancelListEditor(): void {
    this.awaitingEditorSave.set(false);
    this.wasBusyWhileSaving = false;
    this.editingListView.set(false);
  }

  protected toggleEditorEntryGroup(): void {
    this.editorEntryGroup.update((g) => (g === 'TODO' ? 'PACKING' : 'TODO'));
  }

  protected addEditorEntry(): void {
    const title = this.editorEntryTitle().trim();
    if (!title || this.editorEntries().length >= 100) {
      return;
    }
    this.editorEntries.update((prev) => [
      ...prev,
      { title, group: this.editorEntryGroup() },
    ]);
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
    this.awaitingEditorSave.set(true);
    this.wasBusyWhileSaving = false;
    this.savedListSubmitted.emit({
      listId: this.editingListId(),
      name,
      items,
    });
  }
}
