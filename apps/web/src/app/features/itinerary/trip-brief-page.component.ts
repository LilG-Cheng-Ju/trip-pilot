import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { COPY_FEEDBACK_DURATION_MS } from '../../core/constants/app-limits';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import {
  ChecklistItem,
  ChecklistListEntry,
  ItineraryItem,
} from '../../core/models/tripilot.models';
import {
  buildSavedEntriesFromItems,
  countUrgentDeadlineAlerts,
  extractTripDeadlineAlerts,
  TripDeadlineAlert,
} from '../../core/utils/checklist.utils';
import { handleTablistKeydown } from '../../core/utils/keyboard-nav.utils';
import {
  buildLocalNameCardData,
  LocalNameCardData,
} from '../../core/utils/travel-format.utils';
import {
  collectDayTaggedItems,
  collectTripAttachments,
  DayTaggedItem,
  deriveStaySpans,
  StaySpan,
  TripAttachmentEntry,
} from '../../core/utils/trip-brief.utils';
import { LocalNameCardModalComponent } from '../../shared/local-name-card-modal.component';
import { TripSubnavComponent } from '../../shared/trip-subnav.component';
import { ChecklistStore } from '../../state/checklist.store';
import { ItineraryStore } from '../../state/itinerary.store';
import { TripStore } from '../../state/trip.store';
import {
  ChecklistLibraryModalComponent,
  ImportChecklistConfirmEvent,
  SaveListSubmitEvent,
} from './checklist-library-modal.component';
import { TripBriefSummaryComponent } from './trip-brief-summary.component';
import {
  CreateChecklistItemEvent,
  TripChecklistPanelComponent,
  UpdateChecklistItemEvent,
} from './trip-checklist-panel.component';

/** Smart page coordinating Trip Brief dossier summary, pre-trip checklist, and library modal. */
@Component({
  selector: 'app-trip-brief-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    TranslatePipe,
    LocalNameCardModalComponent,
    TripSubnavComponent,
    TripBriefSummaryComponent,
    TripChecklistPanelComponent,
    ChecklistLibraryModalComponent,
  ],
  template: `
    <div class="page">
      @if (store.trip(); as trip) {
        <app-trip-subnav
          [tripId]="trip.id"
          [title]="trip.title"
          [dateRange]="trip.start_date + ' — ' + trip.end_date"
        />

        <div
          class="seg-row brief-view-tabs"
          role="tablist"
          (keydown)="onTablistKeydown($event)"
        >
          <button
            type="button"
            role="tab"
            class="seg-btn"
            [class.active]="activeView() === 'summary'"
            [attr.aria-selected]="activeView() === 'summary'"
            [attr.tabindex]="activeView() === 'summary' ? 0 : -1"
            (click)="activeView.set('summary')"
          >
            {{ 'checklist.tabSummary' | t }}
          </button>
          <button
            type="button"
            role="tab"
            class="seg-btn"
            [class.active]="activeView() === 'checklist'"
            [attr.aria-selected]="activeView() === 'checklist'"
            [attr.tabindex]="activeView() === 'checklist' ? 0 : -1"
            (click)="activeView.set('checklist')"
          >
            <span>{{ 'checklist.tabPrep' | t }}</span>
            @if (checklistStore.totalCount() > 0) {
              <span class="tab-count font-mono tabular-nums">
                {{ checklistStore.doneCount() }}/{{ checklistStore.totalCount() }}
              </span>
            }
            @if (prepUrgentCount() > 0) {
              <span class="tab-urgent-dot" aria-hidden="true"></span>
            }
          </button>
        </div>

        @if (activeView() === 'summary') {
          <app-trip-brief-summary
            [staySpans]="staySpans()"
            [flights]="flights()"
            [reservedTransits]="reservedTransits()"
            [attachments]="allAttachments()"
            [tripCountryCodes]="trip.country_codes"
            (showLocalNameCard)="localNameCardItem.set($event)"
          />
        } @else {
          @if (!libraryModalOpen() && checklistStore.error(); as ckErr) {
            <div class="error-banner" role="alert">
              <span>{{ ckErr }}</span>
              <button
                type="button"
                class="error-dismiss"
                [attr.aria-label]="'common.close' | t"
                (click)="checklistStore.clearError()"
              >
                <span class="ms-icon sm" aria-hidden="true">close</span>
              </button>
            </div>
          }

          @if (importFeedback(); as feedback) {
            <div class="feedback-pill" role="status">{{ feedback }}</div>
          }

          <app-trip-checklist-panel
            [todoItems]="checklistStore.todoItems()"
            [packingItems]="checklistStore.packingItems()"
            [deadlineAlerts]="deadlineAlerts()"
            [totalCount]="checklistStore.totalCount()"
            [doneCount]="checklistStore.doneCount()"
            [progressPercent]="checklistStore.progressPercent()"
            [urgentCount]="prepUrgentCount()"
            [loading]="checklistStore.loading()"
            [mutating]="checklistStore.mutating()"
            [createSuccessSeq]="createSuccessSeq()"
            [updateSuccessSeq]="updateSuccessSeq()"
            (itemCreated)="onItemCreated(trip.id, $event)"
            (itemToggled)="onItemToggled($event)"
            (itemUpdated)="onItemUpdated($event)"
            (itemDeleted)="onItemDeleted($event)"
            (openLibraryRequested)="openLibrary('import')"
            (saveCurrentRequested)="openLibrary('save-current')"
          />

          @defer (when libraryModalOpen()) {
            <app-checklist-library-modal
              [open]="libraryModalOpen()"
              [mode]="libraryModalMode()"
              [presets]="checklistStore.presets()"
              [savedLists]="checklistStore.savedLists()"
              [trips]="tripStore.trips()"
              [currentTripId]="trip.id"
              [currentTripEntries]="currentTripEntries()"
              [busy]="checklistStore.mutating()"
              [loading]="checklistStore.libraryLoading()"
              [error]="checklistStore.error()"
              [defaultListName]="trip.title"
              [saveCompletedSeq]="saveCompletedSeq()"
              (closed)="closeLibrary()"
              (importConfirmed)="onImportConfirmed(trip.id, $event)"
              (savedListSubmitted)="onSavedListSubmitted($event)"
              (savedListDeleted)="onSavedListDeleted($event)"
            />
          }
        }

        <app-local-name-card-modal
          [card]="localNameCardData()"
          (closed)="localNameCardItem.set(null)"
        />
      } @else if (store.loading()) {
        <div class="brief-skeleton" role="status" aria-busy="true">
          <span class="sr-only">{{ 'common.loading' | t }}</span>
          <div class="skeleton-grid" aria-hidden="true">
            @for (card of [1, 2, 3, 4]; track card) {
              <div class="skeleton-card">
                <div class="skeleton-head">
                  <span class="skeleton-line w-head"></span>
                  <span class="skeleton-line w-count"></span>
                </div>
                <span class="skeleton-line w-lg"></span>
                <span class="skeleton-line w-md"></span>
              </div>
            }
          </div>
        </div>
      } @else {
        <div class="brief-error" role="alert">
          <span class="ms-icon lg" aria-hidden="true">error_outline</span>
          <p>{{ store.error() || ('itinerary.errLoad' | t) }}</p>
          <div class="brief-error-actions">
            <button type="button" class="btn-primary" (click)="retryLoad()">
              {{ 'common.retry' | t }}
            </button>
            <a routerLink="/trips" class="btn-ghost">{{ 'itinerary.goTrips' | t }}</a>
          </div>
        </div>
      }
    </div>
  `,
  styles: `
    .brief-view-tabs {
      display: flex;
      align-items: center;
      gap: 20px;
      max-width: none;
      margin: var(--space-1) 0 var(--space-3);
      padding: 0;
      border: 0;
      border-bottom: 1px solid var(--color-border);
      border-radius: 0;
      background: transparent;
    }
    .brief-view-tabs .seg-btn {
      flex: 0 0 auto;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 8px 2px 9px;
      margin-bottom: -1px;
      border: 0;
      border-bottom: 2px solid transparent;
      border-radius: 0;
      background: transparent;
      box-shadow: none;
      color: var(--color-text-secondary);
      font-size: 0.84rem;
      font-weight: 500;
      white-space: nowrap;
      transition: color 140ms ease, border-color 140ms ease;
    }
    .brief-view-tabs .seg-btn.active {
      background: transparent;
      box-shadow: none;
      color: var(--color-heading);
      font-weight: 600;
      border-bottom-color: var(--color-accent);
    }
    .brief-view-tabs .seg-btn:hover:not(.active) {
      color: var(--color-heading);
    }
    .tab-count {
      font-size: 0.72rem;
      color: var(--color-text-muted);
    }
    .tab-urgent-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--color-accent);
      flex-shrink: 0;
    }
    .feedback-pill {
      margin-bottom: var(--space-3);
      padding: 8px 12px;
      border: 1px solid var(--color-border);
      border-left: 2px solid var(--color-accent);
      border-radius: var(--radius-sm);
      background: var(--color-surface);
      color: var(--color-heading);
      font-size: 0.82rem;
      font-weight: 600;
    }
    .skeleton-grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-3);
    }
    .skeleton-card {
      padding: var(--space-4);
      border-radius: var(--radius-md);
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .skeleton-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding-bottom: 10px;
      border-bottom: 1px solid var(--color-border);
    }
    .skeleton-line.w-head {
      width: 110px;
      height: 16px;
    }
    .skeleton-line.w-count {
      width: 28px;
    }
    .skeleton-line.w-lg {
      width: 72%;
    }
    .skeleton-line.w-md {
      width: 48%;
    }
    .brief-error {
      max-width: 420px;
      margin: 48px auto;
      padding: var(--space-6);
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
      color: var(--color-text-secondary);
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-md);
      box-shadow: var(--shadow-card);
    }
    .brief-error p {
      margin: 0;
      font-size: 0.85rem;
    }
    .brief-error-actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 8px;
      margin-top: 4px;
    }
    @media (min-width: 900px) {
      .skeleton-grid {
        grid-template-columns: 1fr 1fr;
        gap: var(--space-4);
      }
    }
  `,
})
export class TripBriefPageComponent implements OnInit {
  protected readonly store = inject(ItineraryStore);
  protected readonly checklistStore = inject(ChecklistStore);
  protected readonly tripStore = inject(TripStore);
  private readonly i18n = inject(I18nService);
  private readonly route = inject(ActivatedRoute);
  private feedbackTimer: ReturnType<typeof setTimeout> | null = null;

  protected readonly activeView = signal<'summary' | 'checklist'>('summary');
  protected readonly libraryModalOpen = signal(false);
  protected readonly libraryModalMode = signal<'import' | 'save-current'>('import');
  protected readonly importFeedback = signal<string | null>(null);
  protected readonly createSuccessSeq = signal(0);
  protected readonly updateSuccessSeq = signal(0);
  protected readonly saveCompletedSeq = signal(0);
  protected readonly localNameCardItem = signal<ItineraryItem | null>(null);
  protected readonly localNameCardData = computed<LocalNameCardData | null>(() => {
    const item = this.localNameCardItem();
    return item ? buildLocalNameCardData(item, this.store.trip()?.country_codes) : null;
  });

  protected readonly deadlineAlerts = computed<TripDeadlineAlert[]>(() =>
    extractTripDeadlineAlerts(this.store.trip()),
  );

  protected readonly prepUrgentCount = computed<number>(
    () => this.checklistStore.urgentCount() + countUrgentDeadlineAlerts(this.deadlineAlerts()),
  );

  protected readonly currentTripEntries = computed<ChecklistListEntry[]>(() =>
    buildSavedEntriesFromItems(this.checklistStore.items()),
  );

  protected readonly staySpans = computed<StaySpan[]>(() =>
    deriveStaySpans(this.store.trip()),
  );

  protected readonly flights = computed<DayTaggedItem[]>(() =>
    collectDayTaggedItems(this.store.trip(), 'FLIGHT'),
  );

  protected readonly reservedTransits = computed<DayTaggedItem[]>(() =>
    collectDayTaggedItems(this.store.trip(), 'RESERVED_TRANSIT'),
  );

  protected readonly allAttachments = computed<TripAttachmentEntry[]>(() =>
    collectTripAttachments(this.store.trip()),
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => this.clearFeedbackTimer());
  }

  ngOnInit(): void {
    const tripId = this.route.snapshot.paramMap.get('tripId');
    if (tripId) {
      if (this.store.trip()?.id !== tripId) {
        void this.store.loadTrip(tripId);
      }
      void this.checklistStore.loadTripChecklist(tripId);
    }
  }

  protected onTablistKeydown(event: KeyboardEvent): void {
    handleTablistKeydown(event, event.currentTarget as HTMLElement | null);
  }

  protected openLibrary(mode: 'import' | 'save-current'): void {
    this.checklistStore.clearError();
    this.libraryModalMode.set(mode);
    this.libraryModalOpen.set(true);
    if (mode === 'import') {
      void this.checklistStore.loadLibrary();
      if (this.tripStore.trips().length === 0) {
        void this.tripStore.loadTrips();
      }
    }
  }

  protected async onItemCreated(
    tripId: string,
    event: CreateChecklistItemEvent,
  ): Promise<void> {
    const created = await this.checklistStore.createItem({
      tripId,
      title: event.title,
      group: event.group,
      due_date: event.due_date,
    });
    if (created) {
      this.createSuccessSeq.update((seq) => seq + 1);
    }
  }

  protected async onItemToggled(item: ChecklistItem): Promise<void> {
    await this.checklistStore.toggleItem(item);
  }

  protected async onItemUpdated(event: UpdateChecklistItemEvent): Promise<void> {
    const updated = await this.checklistStore.updateItem(event.itemId, {
      title: event.title,
      due_date: event.due_date,
    });
    if (updated) {
      this.updateSuccessSeq.update((seq) => seq + 1);
    }
  }

  protected async onItemDeleted(itemId: string): Promise<void> {
    await this.checklistStore.deleteItem(itemId);
  }

  protected async onImportConfirmed(
    tripId: string,
    event: ImportChecklistConfirmEvent,
  ): Promise<void> {
    const result = await this.checklistStore.importIntoTrip(tripId, {
      preset_ids: event.presetIds,
      saved_list_ids: event.savedListIds,
      source_trip_id: event.sourceTripId,
    });
    // ChecklistStore surfaces API errors inside the open modal and returns null.
    if (!result) {
      return;
    }
    this.closeLibrary();
    if (result.added_count === 0) {
      this.showFeedback(this.i18n.t('checklist.importNoop'));
    } else if (result.skipped_duplicates > 0) {
      this.showFeedback(
        this.i18n.t('checklist.importSkipped', {
          count: result.added_count,
          skipped: result.skipped_duplicates,
        }),
      );
    } else {
      this.showFeedback(this.i18n.t('checklist.importSuccess', { count: result.added_count }));
    }
  }

  protected async onSavedListSubmitted(event: SaveListSubmitEvent): Promise<void> {
    const saved = event.listId
      ? await this.checklistStore.updateSavedList(event.listId, {
          name: event.name,
          items: event.items,
        })
      : await this.checklistStore.createSavedList({
          name: event.name,
          items: event.items,
        });
    if (!saved) {
      return;
    }
    if (this.libraryModalMode() === 'save-current') {
      this.closeLibrary();
      this.showFeedback(this.i18n.t('checklist.saveListSuccess', { name: saved.name }));
    } else {
      this.saveCompletedSeq.update((seq) => seq + 1);
    }
  }

  protected async onSavedListDeleted(listId: string): Promise<void> {
    await this.checklistStore.deleteSavedList(listId);
  }

  protected closeLibrary(): void {
    this.libraryModalOpen.set(false);
    this.checklistStore.clearError();
  }

  private showFeedback(message: string): void {
    this.clearFeedbackTimer();
    this.importFeedback.set(message);
    this.feedbackTimer = setTimeout(
      () => this.importFeedback.set(null),
      COPY_FEEDBACK_DURATION_MS + 1200,
    );
  }

  private clearFeedbackTimer(): void {
    if (this.feedbackTimer !== null) {
      clearTimeout(this.feedbackTimer);
      this.feedbackTimer = null;
    }
  }

  protected retryLoad(): void {
    const tripId = this.route.snapshot.paramMap.get('tripId');
    if (tripId) {
      void this.store.loadTrip(tripId);
    }
  }
}
