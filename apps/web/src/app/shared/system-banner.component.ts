import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { SystemAnnouncementPublic } from '../core/models/tripilot.models';

/**
 * Pure presentational system broadcast banner rendered directly below the topbar
 * (or inline in preview mode inside the Admin Console).
 */
@Component({
  selector: 'app-system-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="system-banner"
      [class.tone-info]="announcement().level === 'INFO'"
      [class.tone-warning]="announcement().level === 'WARNING'"
      [class.tone-error]="announcement().level === 'ERROR'"
      [class.preview-mode]="preview()"
      [attr.role]="announcement().level === 'INFO' ? 'status' : 'alert'"
      [attr.aria-live]="announcement().level === 'INFO' ? 'polite' : 'assertive'"
    >
      <div class="banner-inner">
        <span class="ms-icon sm banner-icon" aria-hidden="true">{{ levelIcon() }}</span>
        <p class="banner-copy">{{ announcement().message }}</p>
        <button
          type="button"
          class="banner-close"
          [attr.aria-label]="dismissLabel()"
          [title]="dismissLabel()"
          (click)="dismissed.emit()"
        >
          <span class="ms-icon sm" aria-hidden="true">close</span>
        </button>
      </div>
    </div>
  `,
  styles: `
    .system-banner {
      border-bottom: 1px solid var(--color-border);
      transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
    }

    .system-banner.preview-mode {
      border: 1px solid var(--color-border);
      border-radius: var(--radius-md);
    }

    .system-banner.tone-info {
      background: var(--color-primary-tint);
      border-color: var(--color-border-strong);
      color: var(--color-heading);
    }

    .system-banner.tone-warning {
      background: var(--color-accent-soft);
      border-color: var(--color-accent-border);
      color: var(--color-accent-ink);
    }

    .system-banner.tone-error {
      background: var(--color-danger-soft);
      border-color: rgba(200, 75, 59, 0.34);
      color: var(--color-danger-ink);
    }

    .banner-inner {
      max-width: 1180px;
      margin: 0 auto;
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 8px var(--space-3);
    }

    .banner-icon {
      flex-shrink: 0;
    }

    .tone-error .banner-icon {
      color: var(--color-danger);
    }

    .banner-copy {
      flex: 1 1 auto;
      min-width: 0;
      margin: 0;
      font-size: 0.83rem;
      font-weight: 600;
      line-height: 1.45;
      white-space: pre-wrap;
      word-break: break-word;
    }

    .banner-close {
      flex-shrink: 0;
      width: 28px;
      height: 28px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border: 0;
      border-radius: var(--radius-sm);
      background: transparent;
      color: inherit;
      opacity: 0.72;
      cursor: pointer;
      transition: opacity 140ms ease, background-color 140ms ease;
    }

    .banner-close:hover {
      opacity: 1;
      background: var(--color-hover-wash);
    }

    @media (min-width: 768px) {
      .banner-inner {
        padding: 9px var(--space-4);
      }
    }

    @media (min-width: 1024px) {
      .banner-inner {
        padding: 9px var(--space-6);
      }
    }
  `,
})
export class AppSystemBannerComponent {
  readonly announcement =
    input.required<Pick<SystemAnnouncementPublic, 'level' | 'message'>>();
  readonly dismissLabel = input<string>('Close');
  readonly preview = input<boolean>(false);

  readonly dismissed = output<void>();

  protected readonly levelIcon = computed(() => {
    switch (this.announcement().level) {
      case 'ERROR':
        return 'error';
      case 'WARNING':
        return 'warning';
      case 'INFO':
        return 'campaign';
    }
  });
}
