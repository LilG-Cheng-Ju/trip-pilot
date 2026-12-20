import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { TranslatePipe } from '../core/i18n/translate.pipe';
import { ConnectivityPillState } from '../core/network/connectivity.service';

/**
 * Zero-CLS fixed floating glass connectivity & background-sync status pill.
 * Surfaces `device-offline`, `server-unreachable` (with Retry CTA), and `slow-syncing` (`>= 4s`)
 * without shifting layout height or blocking pointer events outside the pill.
 */
@Component({
  selector: 'app-connectivity-pill',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    @if (state() !== 'healthy') {
      <div
        class="connectivity-pill-anchor"
        [class.no-topbar]="!hasTopbar()"
      >
        <div
          class="connectivity-pill"
          [class.tone-offline]="state() === 'device-offline'"
          [class.tone-unreachable]="state() === 'server-unreachable'"
          [class.tone-syncing]="state() === 'slow-syncing'"
          role="status"
          aria-live="polite"
        >
          @switch (state()) {
            @case ('device-offline') {
              <span class="ms-icon sm pill-icon" aria-hidden="true">cloud_off</span>
              <span class="pill-label">{{ 'sync.pillOffline' | t }}</span>
            }
            @case ('server-unreachable') {
              <span class="ms-icon sm pill-icon" aria-hidden="true">cloud_alert</span>
              <span class="pill-label">{{ 'sync.pillUnreachable' | t }}</span>
              <button
                type="button"
                class="pill-retry-btn"
                [disabled]="retrying()"
                [attr.aria-busy]="retrying() ? 'true' : null"
                (click)="retryRequested.emit()"
              >
                @if (retrying()) {
                  <span class="ms-icon sm spin" aria-hidden="true">sync</span>
                  <span>{{ 'sync.pillRetrying' | t }}</span>
                } @else {
                  <span>{{ 'common.retry' | t }}</span>
                }
              </button>
            }
            @case ('slow-syncing') {
              <span class="ms-icon sm pill-icon spin" aria-hidden="true">sync</span>
              <span class="pill-label">{{ 'sync.pillSlowSyncing' | t }}</span>
            }
          }
        </div>
      </div>
    }
  `,
  styles: `
    .connectivity-pill-anchor {
      position: fixed;
      top: calc(var(--topbar-height) + var(--space-2));
      left: 0;
      right: 0;
      z-index: 35;
      display: flex;
      justify-content: center;
      padding: 0 var(--space-3);
      pointer-events: none;
    }

    .connectivity-pill-anchor.no-topbar {
      top: var(--space-3);
    }

    .connectivity-pill {
      pointer-events: auto;
      max-width: min(540px, calc(100vw - 24px));
      min-height: 32px;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 5px 13px;
      border-radius: var(--radius-pill);
      background: var(--color-surface-glass);
      backdrop-filter: blur(10px);
      border: 1px solid var(--color-border-strong);
      box-shadow: var(--shadow-float);
      color: var(--color-heading);
      font-size: 0.76rem;
      font-weight: 600;
      line-height: 1.25;
      animation: pill-fade-in 160ms ease-out;
    }

    .connectivity-pill.tone-offline,
    .connectivity-pill.tone-unreachable {
      border-color: var(--color-accent-border);
    }

    .connectivity-pill.tone-unreachable {
      padding-right: 6px;
    }

    .pill-icon {
      flex-shrink: 0;
      color: var(--color-text-secondary);
    }

    .tone-offline .pill-icon,
    .tone-unreachable .pill-icon {
      color: var(--color-accent-ink);
    }

    .pill-label {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .pill-retry-btn {
      flex-shrink: 0;
      min-height: 24px;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      margin-left: 3px;
      padding: 3px 10px;
      border-radius: var(--radius-pill);
      border: 1px solid var(--color-border-strong);
      background: var(--color-surface);
      color: var(--color-heading);
      font: inherit;
      font-size: 0.72rem;
      font-weight: 600;
      line-height: 1.2;
      cursor: pointer;
      transition:
        background-color 140ms ease,
        border-color 140ms ease,
        color 140ms ease;
    }

    @media (hover: hover) {
      .pill-retry-btn:hover:not(:disabled) {
        background: var(--color-hover-wash);
        border-color: var(--color-accent-border);
      }
    }

    .pill-retry-btn:active:not(:disabled) {
      background: var(--color-surface-muted);
    }

    .pill-retry-btn:focus-visible {
      outline: 2px solid var(--color-focus-ring);
      outline-offset: 2px;
    }

    .pill-retry-btn:disabled {
      opacity: 0.65;
      cursor: default;
    }

    @keyframes pill-fade-in {
      from {
        opacity: 0;
        transform: translateY(-4px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .connectivity-pill {
        animation: none;
      }
      .pill-retry-btn {
        transition: none;
      }
    }
  `,
})
export class AppConnectivityPillComponent {
  readonly state = input.required<ConnectivityPillState>();
  readonly hasTopbar = input(true);
  readonly retrying = input(false);
  readonly retryRequested = output<void>();
}
