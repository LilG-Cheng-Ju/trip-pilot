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
  AdminAnnouncement,
  AnnouncementLevel,
  SystemAnnouncementPublic,
  UpdateAdminAnnouncementPayload,
} from '../../core/models/tripilot.models';
import { readInputValue } from '../../core/utils/form-events.utils';
import { AppSystemBannerComponent } from '../../shared/system-banner.component';

interface ToneOption {
  level: AnnouncementLevel;
  icon: string;
  labelKey:
    | 'admin.announcementToneInfo'
    | 'admin.announcementToneWarning'
    | 'admin.announcementToneError';
  hintKey:
    | 'admin.announcementToneInfoHint'
    | 'admin.announcementToneWarningHint'
    | 'admin.announcementToneErrorHint';
}

const TONE_OPTIONS: readonly ToneOption[] = [
  {
    level: 'INFO',
    icon: 'campaign',
    labelKey: 'admin.announcementToneInfo',
    hintKey: 'admin.announcementToneInfoHint',
  },
  {
    level: 'WARNING',
    icon: 'warning',
    labelKey: 'admin.announcementToneWarning',
    hintKey: 'admin.announcementToneWarningHint',
  },
  {
    level: 'ERROR',
    icon: 'error',
    labelKey: 'admin.announcementToneError',
    hintKey: 'admin.announcementToneErrorHint',
  },
];

/** Pure presentational Admin Console panel for composing and broadcasting system banners. */
@Component({
  selector: 'app-admin-announcement-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, AppSystemBannerComponent],
  template: `
    <section class="panel announcement-panel">
      <div class="panel-head">
        <div>
          <h3 class="panel-title font-display">{{ 'admin.announcementHeading' | t }}</h3>
          <p class="panel-sub">{{ 'admin.announcementSubheading' | t }}</p>
        </div>

        <div class="status-cluster">
          @if (announcement()?.is_active) {
            <span class="badge live-badge">{{ 'admin.announcementStatusLive' | t }}</span>
          } @else {
            <span class="badge">{{ 'admin.announcementStatusOff' | t }}</span>
          }
          @if (announcement()?.updated_at; as updatedAt) {
            <span class="updated-meta font-mono tabular-nums">
              {{ updatedAt.slice(0, 10) }}
            </span>
          }
        </div>
      </div>

      <div class="tone-section">
        <span class="field-label">{{ 'admin.announcementToneLabel' | t }}</span>
        <div
          class="tone-grid"
          role="radiogroup"
          [attr.aria-label]="'admin.announcementToneLabel' | t"
        >
          @for (opt of toneOptions; track opt.level) {
            <button
              type="button"
              role="radio"
              class="tone-card"
              [class.selected]="draftLevel() === opt.level"
              [class.tone-info]="opt.level === 'INFO'"
              [class.tone-warning]="opt.level === 'WARNING'"
              [class.tone-error]="opt.level === 'ERROR'"
              [attr.aria-checked]="draftLevel() === opt.level"
              (click)="draftLevel.set(opt.level)"
            >
              <span class="ms-icon sm" aria-hidden="true">{{ opt.icon }}</span>
              <span class="tone-name">{{ opt.labelKey | t }}</span>
            </button>
          }
        </div>
        <p class="tone-active-hint">{{ activeToneHintKey() | t }}</p>
      </div>

      <label class="field message-field">
        <span class="message-label-row">
          <span>{{ 'admin.announcementMessageLabel' | t }}</span>
          <span class="char-count font-mono tabular-nums">
            {{ draftMessage().length }}/280
          </span>
        </span>
        <textarea
          class="message-textarea"
          rows="3"
          maxlength="280"
          [placeholder]="'admin.announcementMessagePlaceholder' | t"
          [value]="draftMessage()"
          (input)="draftMessage.set(readInputValue($event))"
        ></textarea>
      </label>

      <div class="preview-block">
        <span class="field-label">{{ 'admin.announcementPreviewLabel' | t }}</span>
        @if (previewBanner(); as previewItem) {
          <app-system-banner
            [announcement]="previewItem"
            [preview]="true"
            [dismissLabel]="'banner.dismissAria' | t"
          />
        } @else {
          <p class="preview-empty">{{ 'admin.announcementPreviewEmpty' | t }}</p>
        }
      </div>

      <div class="actions-bar">
        <button
          type="button"
          class="btn-primary"
          [disabled]="mutating() || !canPublish()"
          (click)="emitSave(true, isAlreadyLive())"
        >
          {{
            isAlreadyLive()
              ? ('admin.announcementRepublish' | t)
              : ('admin.announcementPublish' | t)
          }}
        </button>

        <button
          type="button"
          class="pill-btn"
          [disabled]="mutating()"
          (click)="emitSave(false, false)"
        >
          {{ 'admin.announcementSaveDraft' | t }}
        </button>

        @if (isAlreadyLive()) {
          <button
            type="button"
            class="pill-btn danger"
            [disabled]="mutating()"
            (click)="emitSave(false, false)"
          >
            {{ 'admin.announcementTurnOff' | t }}
          </button>
        }

        @if (savedNotice()) {
          <span class="saved-pill">{{ 'admin.announcementSaved' | t }}</span>
        }
      </div>
    </section>
  `,
  styles: `
    .panel {
      padding: var(--space-4);
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-md);
      box-shadow: var(--shadow-card);
      display: flex;
      flex-direction: column;
      gap: var(--space-4);
    }

    .panel-head {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      justify-content: space-between;
      gap: 8px 16px;
    }

    .panel-title {
      margin: 0;
      font-size: 1.08rem;
      font-weight: 600;
      color: var(--color-heading);
    }

    .panel-sub {
      margin: 3px 0 0;
      font-size: 0.8rem;
      color: var(--color-text-secondary);
      line-height: 1.45;
    }

    .status-cluster {
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }

    .badge {
      font-size: 0.7rem;
      font-weight: 600;
      padding: 3px 9px;
      border-radius: var(--radius-xs);
      background: var(--color-surface-muted);
      color: var(--color-text-secondary);
    }

    .badge.live-badge {
      background: var(--color-primary-tint);
      color: var(--color-heading);
    }

    .updated-meta {
      font-size: 0.74rem;
      color: var(--color-text-muted);
    }

    .field-label {
      display: block;
      font-size: 0.78rem;
      font-weight: 600;
      color: var(--color-text-secondary);
      margin-bottom: 6px;
    }

    .tone-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 6px;
    }

    .tone-card {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      height: 38px;
      padding: 0 8px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--color-border);
      background: var(--color-bg);
      color: var(--color-text-secondary);
      font: inherit;
      font-size: 0.8rem;
      font-weight: 600;
      white-space: nowrap;
      cursor: pointer;
      transition: border-color 140ms ease, background-color 140ms ease, color 140ms ease;
    }

    .tone-card:hover {
      border-color: var(--color-border-strong);
      color: var(--color-text-primary);
    }

    .tone-card:focus-visible {
      outline: 2px solid var(--color-focus-ring);
      outline-offset: 2px;
    }

    .tone-card.tone-info.selected {
      background: var(--color-primary-tint);
      border-color: var(--color-primary);
      color: var(--color-heading);
    }

    .tone-card.tone-warning.selected {
      background: var(--color-accent-soft);
      border-color: var(--color-accent-border);
      color: var(--color-accent-ink);
    }

    .tone-card.tone-error.selected {
      background: var(--color-danger-soft);
      border-color: var(--color-danger);
      color: var(--color-danger-ink);
    }

    .tone-active-hint {
      margin: 7px 0 0;
      font-size: 0.76rem;
      line-height: 1.45;
      color: var(--color-text-secondary);
    }

    .message-field {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .message-label-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 0.78rem;
      font-weight: 600;
      color: var(--color-text-secondary);
    }

    .char-count {
      font-size: 0.72rem;
      color: var(--color-text-muted);
    }

    .message-textarea {
      width: 100%;
      min-height: 80px;
      padding: 10px 12px;
      border: 1px solid var(--color-input-border);
      border-radius: var(--radius-sm);
      background: var(--color-bg);
      color: var(--color-text-primary);
      font: inherit;
      font-size: 0.86rem;
      line-height: 1.5;
      resize: vertical;
    }

    .message-textarea:focus,
    .message-textarea:focus-visible {
      outline: none;
      border-color: var(--color-primary);
      box-shadow: 0 0 0 3px var(--color-primary-tint);
    }

    .preview-empty {
      margin: 0;
      padding: 10px 12px;
      border-radius: var(--radius-sm);
      border: 1px dashed var(--color-border-strong);
      font-size: 0.8rem;
      color: var(--color-text-muted);
    }

    .actions-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }

    .actions-bar .btn-primary {
      white-space: nowrap;
      flex-shrink: 0;
    }

    .saved-pill {
      margin-left: auto;
      font-size: 0.78rem;
      font-weight: 600;
      color: var(--item-spot);
    }
  `,
})
export class AdminAnnouncementPanelComponent {
  readonly announcement = input<AdminAnnouncement | null>(null);
  readonly mutating = input<boolean>(false);
  readonly savedNotice = input<boolean>(false);

  readonly saved = output<UpdateAdminAnnouncementPayload>();

  protected readonly toneOptions = TONE_OPTIONS;
  protected readonly readInputValue = readInputValue;
  protected readonly draftLevel = signal<AnnouncementLevel>('INFO');
  protected readonly draftMessage = signal('');

  protected readonly isAlreadyLive = computed(() => Boolean(this.announcement()?.is_active));
  protected readonly canPublish = computed(() => this.draftMessage().trim().length > 0);
  protected readonly activeToneHintKey = computed(() => {
    const found = TONE_OPTIONS.find((opt) => opt.level === this.draftLevel());
    return found ? found.hintKey : 'admin.announcementToneInfoHint';
  });
  protected readonly previewBanner = computed<Pick<
    SystemAnnouncementPublic,
    'level' | 'message'
  > | null>(() => {
    const trimmed = this.draftMessage().trim();
    if (!trimmed) {
      return null;
    }
    return {
      level: this.draftLevel(),
      message: trimmed,
    };
  });

  constructor() {
    effect(() => {
      const current = this.announcement();
      if (!current) {
        return;
      }
      this.draftLevel.set(current.level);
      this.draftMessage.set(current.message);
    });
  }

  protected emitSave(isActive: boolean, rebroadcast: boolean): void {
    this.saved.emit({
      is_active: isActive,
      level: this.draftLevel(),
      message: this.draftMessage().trim(),
      rebroadcast,
    });
  }
}
