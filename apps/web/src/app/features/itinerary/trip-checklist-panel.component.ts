import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  afterNextRender,
  input,
  output,
  signal,
  untracked,
  viewChild,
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
import { isImeComposing, readInputValue } from '../../core/utils/form-events.utils';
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
  imports: [TranslatePipe, AppDateInputComponent, ItineraryCardMenuComponent, NgTemplateOutlet],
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

      @if (totalCount() === 0) {
        <div class="first-run">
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
              <p class="empty-hint">{{ 'checklist.todoEmpty' | t }}</p>
            } @else {
              <div class="check-list">
                @for (item of todoItems(); track item.id) {
                  <ng-container
                    [ngTemplateOutlet]="itemRow"
                    [ngTemplateOutletContext]="{ $implicit: item }"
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
              <p class="empty-hint">{{ 'checklist.packingEmpty' | t }}</p>
            } @else {
              <div class="check-list">
                @for (item of packingItems(); track item.id) {
                  <ng-container
                    [ngTemplateOutlet]="itemRow"
                    [ngTemplateOutletContext]="{ $implicit: item }"
                  />
                }
              </div>
            }
          </section>
        </div>
      }
    </section>

    <ng-template #itemRow let-item>
      <div class="check-row" [class.done]="item.is_done">
        @if (editingId() === item.id) {
          <div class="edit-block" (keydown.escape)="cancelEdit()">
            <input
              #editInput
              type="text"
              class="edit-input"
              maxlength="160"
              [attr.aria-label]="'common.edit' | t"
              [value]="editTitle()"
              (input)="editTitle.set(readInputValue($event))"
              (keydown.enter)="onEditEnter($event, item.id)"
            />
            <div class="edit-foot">
              @if (item.group === 'TODO' || item.due_date) {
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
                  [attr.title]="!editTitle().trim() ? null : ('common.save' | t)"
                  [disabled]="!editTitle().trim()"
                  (click)="saveEdit(item.id)"
                >
                  <span class="ms-icon sm" aria-hidden="true">check</span>
                </button>
                <button
                  type="button"
                  class="icon-btn"
                  [attr.aria-label]="'common.cancel' | t"
                  [title]="'common.cancel' | t"
                  (click)="cancelEdit()"
                >
                  <span class="ms-icon sm" aria-hidden="true">close</span>
                </button>
              </div>
            </div>
          </div>
        } @else {
          @let urgency = rowUrgency(item);
          <button
            type="button"
            class="check-box row-toggle"
            [attr.aria-pressed]="item.is_done"
            (click)="itemToggled.emit(item)"
          >
            <span class="check-indicator" [class.checked]="item.is_done" aria-hidden="true">
              @if (item.is_done) {
                <span class="ms-icon sm">check</span>
              }
            </span>
            <span class="row-text">
              <span class="row-title">{{ item.title }}</span>
              @if (item.due_date; as due) {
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
            (edited)="startEdit(item)"
            (deleted)="itemDeleted.emit(item.id)"
          />
        }
      </div>
    </ng-template>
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
      outline: 2px solid var(--color-accent-light);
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
      outline: 2px solid var(--color-accent);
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
      outline: 2px solid var(--color-accent);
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

    .first-run {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      padding: 28px 24px 30px;
      text-align: center;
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
      outline: 2px solid var(--color-accent);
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
      gap: 4px;
      min-height: 44px;
      border-bottom: 1px solid var(--color-border-soft);
    }

    .check-row:last-child {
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
      outline: 2px solid var(--color-accent);
      outline-offset: 2px;
    }

    .check-indicator {
      width: 20px;
      height: 20px;
      flex-shrink: 0;
      border-radius: var(--radius-xs);
      border: 1.5px solid var(--color-border-strong);
      background: var(--color-surface);
      color: var(--color-text-on-primary);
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
      background: var(--color-alert-soft);
      color: var(--color-alert-ink);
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
      outline: 2px solid var(--color-accent);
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

    @media (prefers-reduced-motion: reduce) {
      .progress-fill {
        transition: none;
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
  /** Bumped by the parent after each successful add so the draft is only cleared on success. */
  readonly createSuccessSeq = input<number>(0);

  readonly itemCreated = output<CreateChecklistItemEvent>();
  readonly itemToggled = output<ChecklistItem>();
  readonly itemUpdated = output<UpdateChecklistItemEvent>();
  readonly itemDeleted = output<string>();
  readonly openLibraryRequested = output<void>();
  readonly saveCurrentRequested = output<void>();

  private readonly injector = inject(Injector);
  private readonly quickInput = viewChild<ElementRef<HTMLInputElement>>('quickInput');
  private readonly editInput = viewChild<ElementRef<HTMLInputElement>>('editInput');
  private lastCreateSeq: number | null = null;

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

  protected startEdit(item: ChecklistItem): void {
    this.editingId.set(item.id);
    this.editTitle.set(item.title);
    this.editDueDate.set(item.due_date ?? '');
    afterNextRender(() => this.editInput()?.nativeElement.focus(), {
      injector: this.injector,
    });
  }

  protected cancelEdit(): void {
    this.editingId.set(null);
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
