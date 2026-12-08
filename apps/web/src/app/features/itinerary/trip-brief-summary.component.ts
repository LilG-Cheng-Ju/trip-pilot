import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';

import { COPY_FEEDBACK_DURATION_MS } from '../../core/constants/app-limits';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { ItineraryItem } from '../../core/models/tripilot.models';
import { NavigationPreferenceService } from '../../core/services/navigation-preference.service';
import {
  buildGoogleMapsUrl,
  buildNaverMapNavigation,
  getItemDetailString,
  isKoreaNavigationTarget,
  NaverMapNavigation,
} from '../../core/utils/travel-format.utils';
import {
  DayTaggedItem,
  StaySpan,
  TripAttachmentEntry,
} from '../../core/utils/trip-brief.utils';
import { NAVER_MAP_OPENER } from './itinerary-card-menu.component';

/** Pure presentational editorial dossier summary (stays, flights, reserved transit, attachments). */
@Component({
  selector: 'app-trip-brief-summary',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    <div class="brief-grid">
      <!-- 1. Accommodations & Hotel Changes -->
      <section class="brief-section">
        <div class="section-head">
          <h3 class="font-display">{{ 'brief.stays' | t }}</h3>
          <span class="section-count font-mono tabular-nums">{{ staySpans().length }}</span>
        </div>

        @if (staySpans().length === 0) {
          <div class="empty-state empty-state--inline">
            <p>{{ 'brief.staysEmpty' | t }}</p>
          </div>
        } @else {
          <div class="dossier-list">
            @for (stay of staySpans(); track stay.item.id + '-' + stay.startDayIndex) {
              <article class="dossier-row">
                <div class="dossier-kicker tabular-nums">
                  <span class="kicker-dates">
                    {{ stay.checkInDate }} → {{ stay.checkOutDate }}
                  </span>
                  <span class="kicker-sep" aria-hidden="true">·</span>
                  <span class="kicker-nights">
                    {{
                      stay.nights === 1
                        ? ('brief.nightSingle' | t)
                        : ('brief.nights' | t: { count: stay.nights })
                    }}
                  </span>
                  @if (stay.isHotelChange) {
                    <span class="change-inline">
                      <span class="ms-icon sm" aria-hidden="true">swap_horiz</span>
                      <span>{{ 'brief.hotelChange' | t }}</span>
                    </span>
                  }
                </div>

                <h4 class="item-title">{{ stay.item.title }}</h4>
                @if (stay.item.address) {
                  <p class="item-sub">{{ stay.item.address }}</p>
                }

                @if (
                  detail(stay.item, 'confirmation_code') ||
                  detail(stay.item, 'booking_ref') ||
                  detail(stay.item, 'free_cancellation_deadline') ||
                  detail(stay.item, 'local_name') ||
                  mapsUrl(stay.item) ||
                  naverNavigation(stay.item)
                ) {
                  <div class="dossier-meta">
                    @if (detail(stay.item, 'confirmation_code') || detail(stay.item, 'booking_ref'); as conf) {
                      <span class="meta-code font-mono">{{ 'detail.confirmation' | t }} {{ conf }}</span>
                    }
                    @if (detail(stay.item, 'free_cancellation_deadline'); as cancel) {
                      <span class="meta-alert">
                        <span class="ms-icon sm" aria-hidden="true">warning</span>
                        <span>{{ 'detail.freeCancelBy' | t }} {{ cancel }}</span>
                      </span>
                    }
                    @if (detail(stay.item, 'local_name'); as localName) {
                      <div class="local-name-pill">
                        <button
                          type="button"
                          class="local-pill-main"
                          [title]="'localCard.openHint' | t"
                          [attr.aria-label]="'localCard.openAria' | t: { name: localName }"
                          (click)="showLocalNameCard.emit(stay.item)"
                        >
                          <span class="brief-pill-truncate">{{ localName }}</span>
                        </button>
                        <span class="local-pill-divider" aria-hidden="true"></span>
                        <button
                          type="button"
                          class="local-pill-copy"
                          [class.is-copied]="copiedId() === stay.item.id"
                          [title]="'common.copy' | t"
                          [attr.aria-label]="'localCard.copyAria' | t: { name: localName }"
                          (click)="copyText(stay.item.id, localName)"
                        >
                          <span class="ms-icon sm" aria-hidden="true">
                            {{ copiedId() === stay.item.id ? 'check' : 'content_copy' }}
                          </span>
                        </button>
                      </div>
                    }
                    @if (naverNavigation(stay.item); as naverNav) {
                      <button
                        type="button"
                        class="dossier-action"
                        [title]="'common.navigateNaver' | t"
                        [attr.aria-label]="'common.navigateNaver' | t"
                        (click)="openNaverMap(naverNav)"
                      >
                        <span class="ms-icon sm" aria-hidden="true">near_me</span>
                        <span>{{ 'common.navigateNaverShort' | t }}</span>
                      </button>
                    } @else if (mapsUrl(stay.item); as url) {
                      <a class="dossier-action" [href]="url" target="_blank" rel="noopener noreferrer">
                        <span class="ms-icon sm" aria-hidden="true">near_me</span>
                        <span>{{ 'common.navigate' | t }}</span>
                      </a>
                    }
                  </div>
                }
              </article>
            }
          </div>
        }
      </section>

      <!-- 2. Flights -->
      <section class="brief-section">
        <div class="section-head">
          <h3 class="font-display">{{ 'brief.flights' | t }}</h3>
          <span class="section-count font-mono tabular-nums">{{ flights().length }}</span>
        </div>

        @if (flights().length === 0) {
          <div class="empty-state empty-state--inline">
            <p>{{ 'brief.flightsEmpty' | t }}</p>
          </div>
        } @else {
          <div class="dossier-list">
            @for (entry of flights(); track entry.item.id) {
              <article class="dossier-row">
                <div class="dossier-kicker tabular-nums">
                  <span>Day {{ entry.dayIndex }} · {{ entry.date }}</span>
                  @if (detail(entry.item, 'booking_ref'); as ref) {
                    <span class="meta-code font-mono kicker-right">
                      {{ 'detail.bookingRef' | t }} {{ ref }}
                    </span>
                  } @else if (detail(entry.item, 'confirmation_code'); as conf) {
                    <span class="meta-code font-mono kicker-right">
                      {{ 'detail.confirmation' | t }} {{ conf }}
                    </span>
                  }
                </div>
                <div class="flight-line tabular-nums">
                  <div class="flight-end">
                    <strong class="iata font-display">{{ detail(entry.item, 'origin_iata') || '---' }}</strong>
                    <span class="time">{{ entry.item.start_time || '--:--' }}</span>
                  </div>
                  <div class="flight-mid">
                    <span class="flight-no">
                      {{ detail(entry.item, 'flight_number') || entry.item.title }}
                    </span>
                    <span class="arc-bar"></span>
                    @if (detail(entry.item, 'distance_km'); as km) {
                      <span class="flight-km">{{ km }} km</span>
                    }
                  </div>
                  <div class="flight-end right">
                    <strong class="iata font-display">{{ detail(entry.item, 'dest_iata') || '---' }}</strong>
                    <span class="time">{{ entry.item.end_time || '--:--' }}</span>
                  </div>
                </div>
              </article>
            }
          </div>
        }
      </section>

      <!-- 3. Reserved Transit -->
      <section class="brief-section">
        <div class="section-head">
          <h3 class="font-display">{{ 'brief.transit' | t }}</h3>
          <span class="section-count font-mono tabular-nums">{{ reservedTransits().length }}</span>
        </div>

        @if (reservedTransits().length === 0) {
          <div class="empty-state empty-state--inline">
            <p>{{ 'brief.transitEmpty' | t }}</p>
          </div>
        } @else {
          <div class="dossier-list">
            @for (entry of reservedTransits(); track entry.item.id) {
              <article class="dossier-row">
                <div class="dossier-kicker tabular-nums">
                  <span>Day {{ entry.dayIndex }} · {{ entry.date }}</span>
                  @if (entry.item.start_time) {
                    <span class="kicker-sep" aria-hidden="true">·</span>
                    <span class="time-tag">
                      {{ entry.item.start_time }}@if (entry.item.end_time) { – {{ entry.item.end_time }} }
                    </span>
                  }
                </div>
                <h4 class="item-title">{{ entry.item.title }}</h4>
                @if (entry.item.address) {
                  <p class="item-sub">{{ entry.item.address }}</p>
                }
                @if (
                  detail(entry.item, 'line_or_train_no') ||
                  detail(entry.item, 'seat') ||
                  detail(entry.item, 'booking_ref') ||
                  detail(entry.item, 'confirmation_code') ||
                  detail(entry.item, 'free_cancellation_deadline')
                ) {
                  <div class="dossier-meta">
                    @if (detail(entry.item, 'line_or_train_no'); as line) {
                      <span class="meta-text">{{ line }}</span>
                    }
                    @if (detail(entry.item, 'seat'); as seat) {
                      <span class="meta-text">{{ seat }}</span>
                    }
                    @if (detail(entry.item, 'booking_ref'); as ref) {
                      <span class="meta-code font-mono">{{ 'detail.bookingRef' | t }} {{ ref }}</span>
                    }
                    @if (detail(entry.item, 'confirmation_code'); as conf) {
                      <span class="meta-code font-mono">{{ 'detail.confirmation' | t }} {{ conf }}</span>
                    }
                    @if (detail(entry.item, 'free_cancellation_deadline'); as cancel) {
                      <span class="meta-alert">
                        <span class="ms-icon sm" aria-hidden="true">warning</span>
                        <span>{{ 'detail.freeCancelBy' | t }} {{ cancel }}</span>
                      </span>
                    }
                  </div>
                }
              </article>
            }
          </div>
        }
      </section>

      <!-- 4. All Cloud Attachments Vault -->
      <section class="brief-section">
        <div class="section-head">
          <h3 class="font-display">{{ 'brief.attachments' | t }}</h3>
          <span class="section-count font-mono tabular-nums">{{ attachments().length }}</span>
        </div>

        @if (attachments().length === 0) {
          <div class="empty-state empty-state--inline">
            <p>{{ 'brief.attachmentsEmpty' | t }}</p>
          </div>
        } @else {
          <div class="dossier-list">
            @for (entry of attachments(); track entry.attachment.url + '-' + $index) {
              <a
                class="vault-row"
                [href]="entry.attachment.url"
                target="_blank"
                rel="noopener noreferrer"
              >
                <span class="ms-icon vault-ico" aria-hidden="true">attach_file</span>
                <div class="vault-meta">
                  <strong class="vault-name">{{ entry.attachment.name }}</strong>
                  <span class="vault-source tabular-nums">
                    Day {{ entry.dayIndex }} · {{ entry.itemTitle }}
                  </span>
                </div>
                <span class="ms-icon sm vault-ext" aria-hidden="true">open_in_new</span>
              </a>
            }
          </div>
        }
      </section>
    </div>
  `,
  styles: `
    .brief-grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-3);
    }
    .brief-section {
      min-width: 0;
      padding: 14px 16px;
      border-radius: var(--radius-md);
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      box-shadow: var(--shadow-card);
    }
    .section-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
      padding-bottom: 10px;
      margin-bottom: 2px;
      border-bottom: 1px solid var(--color-border);
    }
    .section-head h3 {
      margin: 0;
      font-size: 1.12rem;
      font-weight: 600;
      color: var(--color-heading);
    }
    .section-count {
      font-size: 0.78rem;
      font-weight: 600;
      color: var(--color-accent-ink);
    }
    .dossier-list {
      display: flex;
      flex-direction: column;
    }
    .dossier-row {
      padding: 14px 0;
      border-bottom: 1px solid var(--color-border-soft);
    }
    .dossier-row:last-child {
      border-bottom: none;
      padding-bottom: 2px;
    }
    .dossier-kicker {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
      margin-bottom: 5px;
      font-size: 0.76rem;
      font-weight: 600;
      color: var(--color-text-muted);
    }
    .kicker-dates {
      color: var(--color-heading);
    }
    .kicker-sep {
      color: var(--color-text-muted);
    }
    .kicker-nights {
      color: var(--color-accent-ink);
    }
    .kicker-right {
      margin-left: auto;
    }
    .change-inline {
      margin-left: auto;
      display: inline-flex;
      align-items: center;
      gap: 3px;
      color: var(--color-accent-ink);
      font-size: 0.73rem;
      font-weight: 600;
    }
    .item-title {
      margin: 0 0 2px;
      font-size: 0.98rem;
      font-weight: 600;
      color: var(--color-heading);
    }
    .item-sub {
      margin: 0;
      font-size: 0.8rem;
      color: var(--color-text-secondary);
    }
    .dossier-meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px 14px;
      margin-top: 8px;
      font-size: 0.76rem;
    }
    .meta-text {
      font-weight: 600;
      color: var(--color-text-secondary);
    }
    .meta-code {
      font-size: 0.75rem;
      font-weight: 600;
      color: var(--color-heading);
    }
    .meta-alert {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-weight: 600;
      color: var(--color-danger);
    }
    .dossier-action {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 6px;
      border: none;
      border-radius: var(--radius-xs);
      background: transparent;
      color: var(--color-heading);
      font: inherit;
      font-size: 0.75rem;
      font-weight: 600;
      text-decoration: none;
      cursor: pointer;
      transition: background-color 140ms ease, color 140ms ease;
    }
    .dossier-action:hover {
      background: var(--color-surface-alt);
      color: var(--color-accent-ink);
    }
    .dossier-action:focus-visible,
    .vault-row:focus-visible {
      outline: 2px solid var(--color-focus-ring);
      outline-offset: 2px;
    }
    .brief-pill-truncate {
      max-width: 180px;
      min-width: 0;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .time-tag {
      color: var(--color-text-secondary);
    }
    .flight-line {
      display: grid;
      grid-template-columns: auto 1fr auto;
      align-items: center;
      gap: 14px;
      margin-top: 6px;
    }
    .flight-end {
      display: flex;
      flex-direction: column;
    }
    .flight-end.right {
      text-align: right;
    }
    .iata {
      font-size: 1.4rem;
      font-weight: 600;
      line-height: 1.15;
      letter-spacing: 0.02em;
      color: var(--color-heading);
    }
    .time {
      font-size: 0.78rem;
      color: var(--color-text-secondary);
    }
    .flight-mid {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
    }
    .flight-no {
      font-size: 0.76rem;
      font-weight: 600;
      color: var(--color-heading);
    }
    .arc-bar {
      width: 100%;
      height: 1px;
      background: var(--color-accent-border);
    }
    .flight-km {
      font-size: 0.72rem;
      font-weight: 600;
      color: var(--color-accent-ink);
    }
    .vault-row {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 12px 6px;
      border-bottom: 1px solid var(--color-border-soft);
      border-radius: var(--radius-xs);
      color: var(--color-text-primary);
      text-decoration: none;
      transition: background-color 140ms ease;
    }
    .vault-row:last-child {
      border-bottom: none;
    }
    .vault-row:hover {
      background: var(--color-surface-alt);
    }
    .vault-ico {
      color: var(--color-accent);
    }
    .vault-meta {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
      flex: 1;
    }
    .vault-name {
      font-size: 0.85rem;
      font-weight: 600;
      color: var(--color-heading);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .vault-source {
      font-size: 0.73rem;
      color: var(--color-text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .vault-ext {
      color: var(--color-text-muted);
    }
    @media (min-width: 640px) {
      .brief-grid {
        gap: var(--space-4);
      }
      .brief-section {
        padding: var(--space-5);
      }
    }
    @media (min-width: 900px) {
      .brief-grid {
        grid-template-columns: 1fr 1fr;
        align-items: start;
      }
    }
  `,
})
export class TripBriefSummaryComponent {
  readonly staySpans = input.required<readonly StaySpan[]>();
  readonly flights = input.required<readonly DayTaggedItem[]>();
  readonly reservedTransits = input.required<readonly DayTaggedItem[]>();
  readonly attachments = input.required<readonly TripAttachmentEntry[]>();
  readonly tripCountryCodes = input<readonly string[]>([]);

  readonly showLocalNameCard = output<ItineraryItem>();

  private readonly openNaver = inject(NAVER_MAP_OPENER);
  private readonly navPref = inject(NavigationPreferenceService);
  private copyTimer: ReturnType<typeof setTimeout> | null = null;
  private cancelNaverFallback: (() => void) | null = null;
  protected readonly copiedId = signal<string | null>(null);

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      if (this.copyTimer !== null) {
        clearTimeout(this.copyTimer);
        this.copyTimer = null;
      }
      this.cancelNaverFallback?.();
      this.cancelNaverFallback = null;
    });
  }

  protected detail(item: ItineraryItem, key: string): string | null {
    return getItemDetailString(item.details, key);
  }

  protected mapsUrl(item: ItineraryItem): string | null {
    return buildGoogleMapsUrl(item);
  }

  protected naverNavigation(item: ItineraryItem): NaverMapNavigation | null {
    return this.navPref.useLocalMapApp() && isKoreaNavigationTarget(this.tripCountryCodes(), item)
      ? buildNaverMapNavigation(item)
      : null;
  }

  protected openNaverMap(nav: NaverMapNavigation): void {
    this.cancelNaverFallback?.();
    this.cancelNaverFallback = this.openNaver(nav);
  }

  protected async copyText(id: string, text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.copiedId.set(id);
      if (this.copyTimer !== null) {
        clearTimeout(this.copyTimer);
      }
      this.copyTimer = setTimeout(() => {
        if (this.copiedId() === id) {
          this.copiedId.set(null);
        }
      }, COPY_FEEDBACK_DURATION_MS);
    } catch {
      // Ignore clipboard failures in restricted contexts.
    }
  }
}
