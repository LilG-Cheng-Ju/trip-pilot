import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

import { TranslatePipe } from '../core/i18n/translate.pipe';

/** Unified header and 3-tab workspace switcher shared across Itinerary, Brief, and Expenses. */
@Component({
  selector: 'app-trip-subnav',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, RouterLinkActive, TranslatePipe],
  template: `
    <header class="trip-header">
      <div class="header-top">
        <div class="header-left">
          <a routerLink="/trips" class="back-btn" [attr.aria-label]="'common.back' | t">
            <span class="ms-icon sm" aria-hidden="true">arrow_back</span>
          </a>
          <div class="title-block">
            <h1 class="trip-name">{{ title() }}</h1>
            @if (dateRange()) {
              <p class="trip-range tabular-nums">{{ dateRange() }}</p>
            }
          </div>
        </div>

        <div class="header-utilities">
          <ng-content />
        </div>
      </div>

      <nav class="workspace-tabs" aria-label="Trip sections">
        <a
          class="ws-tab"
          [routerLink]="['/trips', tripId()]"
          routerLinkActive="active"
          [routerLinkActiveOptions]="{ exact: true }"
        >
          <span>{{ 'trip.tab.itinerary' | t }}</span>
        </a>
        <a
          class="ws-tab"
          [routerLink]="['/trips', tripId(), 'brief']"
          routerLinkActive="active"
        >
          <span>{{ 'trip.tab.brief' | t }}</span>
        </a>
        <a
          class="ws-tab"
          [routerLink]="['/trips', tripId(), 'expenses']"
          routerLinkActive="active"
        >
          <span>{{ 'trip.tab.expenses' | t }}</span>
        </a>
      </nav>
    </header>
  `,
  styles: `
    .trip-header {
      display: flex;
      flex-direction: column;
      gap: 4px;
      margin-bottom: 4px;
    }
    .header-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-2);
    }
    .header-left {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }
    /* Mobile (< 1024px) shifts Back + section switching to the thumb-zone bottom bar. */
    .back-btn {
      position: relative;
      display: none;
      place-items: center;
      width: 30px;
      height: 30px;
      border-radius: var(--radius-pill);
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      color: var(--color-heading);
      text-decoration: none;
      flex-shrink: 0;
    }
    .back-btn::after {
      content: '';
      position: absolute;
      inset: -5px;
    }
    @media (hover: hover) {
      .back-btn:hover {
        border-color: var(--color-border-strong);
        background: var(--color-hover-wash);
      }
    }
    .back-btn:focus-visible {
      outline: 2px solid var(--color-focus-ring);
      outline-offset: 2px;
    }
    .title-block {
      min-width: 0;
    }
    .trip-name {
      margin: 0;
      font-size: 1.02rem;
      line-height: 1.22;
      font-weight: 600;
      color: var(--color-heading);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .trip-range {
      margin: 1px 0 0;
      font-size: 0.72rem;
      line-height: 1.2;
      color: var(--color-text-muted);
    }
    .header-utilities {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }
    .workspace-tabs {
      display: none;
      grid-template-columns: repeat(3, 1fr);
      gap: 3px;
      padding: 3px;
      border-radius: var(--radius-sm);
      background: var(--color-surface-muted);
      border: 1px solid var(--color-border);
    }
    .ws-tab {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      height: 28px;
      padding: 0 8px;
      border-radius: var(--radius-xs);
      color: var(--color-text-secondary);
      text-decoration: none;
      font-size: 0.77rem;
      font-weight: 600;
      transition: background-color 140ms ease, color 140ms ease, box-shadow 140ms ease;
    }
    @media (hover: hover) {
      .ws-tab:hover {
        color: var(--color-heading);
      }
    }
    .ws-tab:focus-visible {
      outline: 2px solid var(--color-focus-ring);
      outline-offset: 2px;
    }
    .ws-tab.active {
      background: var(--color-surface);
      color: var(--color-heading);
      box-shadow: var(--shadow-thumb);
    }
    @media (min-width: 768px) {
      .trip-name {
        font-size: 1.1875rem;
      }
      .trip-range {
        margin: 2px 0 0;
        font-size: 0.78rem;
      }
    }
    @media (min-width: 1024px) {
      .trip-header {
        gap: 10px;
        margin-bottom: var(--space-3);
      }
      .header-top {
        gap: var(--space-3);
      }
      .header-left {
        gap: var(--space-3);
      }
      .back-btn {
        display: grid;
        width: 34px;
        height: 34px;
      }
      .workspace-tabs {
        display: grid;
        gap: 4px;
        padding: 3px;
        border-radius: var(--radius-sm);
      }
      .ws-tab {
        gap: 6px;
        height: 34px;
        padding: 0 10px;
        border-radius: var(--radius-xs);
        font-size: 0.82rem;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .ws-tab {
        transition: none;
      }
    }
  `,
})
export class TripSubnavComponent {
  readonly tripId = input.required<string>();
  readonly title = input<string>('');
  readonly dateRange = input<string>('');
}
