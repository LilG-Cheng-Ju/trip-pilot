import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';

import { SHARE_COPY_FEEDBACK_DURATION_MS } from '../../core/constants/app-limits';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { TripShare } from '../../core/models/tripilot.models';
import { readCheckedValue } from '../../core/utils/form-events.utils';
import { AppConfirmModalComponent } from '../../shared/confirm-modal.component';
import { AppModalComponent } from '../../shared/modal.component';
import { ItineraryStore } from '../../state/itinerary.store';

function isShareActive(share: TripShare, nowMs = Date.now()): boolean {
  if (share.revoked_at) {
    return false;
  }
  if (!share.expires_at) {
    return true;
  }
  // Normalize naive UTC timestamps (matching backend R-07) before parsing.
  const normalized =
    share.expires_at.includes('T') && !/(?:Z|[+-]\d{2}:?\d{2})$/i.test(share.expires_at)
      ? `${share.expires_at}Z`
      : share.expires_at;
  return Date.parse(normalized) > nowMs;
}

/** Modal managing read-only share links, visibility policies, and revocation. */
@Component({
  selector: 'app-trip-share-modal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, AppConfirmModalComponent, AppModalComponent],
  template: `
    <app-modal [open]="open()" [title]="'share.title' | t" (closed)="closed.emit()">
      <p class="share-subtitle">{{ 'share.subtitle' | t }}</p>

      <div class="policy-list">
        <label class="policy-row">
          <span class="policy-copy">
            <span class="policy-title">{{ 'share.hideSecrets' | t }}</span>
            <span class="policy-desc">{{ 'share.hideSecretsDesc' | t }}</span>
          </span>
          <input
            type="checkbox"
            role="switch"
            class="policy-switch"
            [checked]="hideSecrets()"
            (change)="hideSecrets.set(readCheckedValue($event))"
            name="hideSecrets"
          />
        </label>

        <label class="policy-row">
          <span class="policy-copy">
            <span class="policy-title">{{ 'share.includeNotes' | t }}</span>
            <span class="policy-desc">{{ 'share.includeNotesDesc' | t }}</span>
          </span>
          <input
            type="checkbox"
            role="switch"
            class="policy-switch"
            [checked]="includeNotes()"
            (change)="includeNotes.set(readCheckedValue($event))"
            name="includeNotes"
          />
        </label>

        <label class="policy-row">
          <span class="policy-copy">
            <span class="policy-title">{{ 'share.includeBackups' | t }}</span>
            <span class="policy-desc">{{ 'share.includeBackupsDesc' | t }}</span>
          </span>
          <input
            type="checkbox"
            role="switch"
            class="policy-switch"
            [checked]="includeBackups()"
            (change)="includeBackups.set(readCheckedValue($event))"
            name="includeBackups"
          />
        </label>
      </div>

      @if (errorKey(); as errKey) {
        <p class="share-error" role="alert">
          <span class="ms-icon sm" aria-hidden="true">error</span>
          <span>{{ errKey | t }}</span>
        </p>
      }

      <button
        type="button"
        class="btn-primary create-share-btn"
        [disabled]="creating()"
        (click)="createShareLink()"
      >
        @if (creating()) {
          <span class="ms-icon sm spin" aria-hidden="true">progress_activity</span>
          <span>{{ 'share.creating' | t }}</span>
        } @else {
          <span class="ms-icon sm" aria-hidden="true">add_link</span>
          <span>{{ 'share.create' | t }}</span>
        }
      </button>

      <section class="active-links-section">
        <div class="section-head">
          <h3 class="section-title">{{ 'share.activeLinksTitle' | t }}</h3>
          <span class="count-badge tabular-nums">{{ activeShares().length }}</span>
        </div>

        @if (activeShares().length === 0) {
          <div class="empty-state empty-state--inline">
            <p>{{ 'share.emptyLinks' | t }}</p>
          </div>
        } @else {
          <div class="share-list">
            @for (share of activeShares(); track share.id) {
              <div class="share-card">
                <div class="share-card-top">
                  <div class="policy-badges">
                    <span
                      class="policy-pill"
                      [class.is-protected]="!share.visibility_policy.include_booking_refs"
                    >
                      <span class="ms-icon sm" aria-hidden="true">
                        {{ share.visibility_policy.include_booking_refs ? 'visibility' : 'visibility_off' }}
                      </span>
                      <span>
                        {{
                          (share.visibility_policy.include_booking_refs
                            ? 'share.badgeSecretsVisible'
                            : 'share.badgeSecretsHidden') | t
                        }}
                      </span>
                    </span>
                    @if (share.visibility_policy.include_notes) {
                      <span class="policy-pill">
                        <span class="ms-icon sm" aria-hidden="true">sticky_note_2</span>
                        <span>{{ 'share.badgeNotes' | t }}</span>
                      </span>
                    }
                    @if (share.visibility_policy.include_backup_options) {
                      <span class="policy-pill">
                        <span class="ms-icon sm" aria-hidden="true">alt_route</span>
                        <span>{{ 'share.badgeBackups' | t }}</span>
                      </span>
                    }
                  </div>
                  <span class="share-date tabular-nums">{{ share.created_at.slice(0, 10) }}</span>
                </div>

                <div class="share-url-row">
                  <code class="share-url">{{ shareUrl(share.token) }}</code>
                  <div class="share-row-actions">
                    <button
                      type="button"
                      class="pill-btn copy-url-btn"
                      [class.is-copied]="copiedToken() === share.token"
                      (click)="copyShareUrl(share.token)"
                    >
                      <span class="ms-icon sm" aria-hidden="true">
                        {{ copiedToken() === share.token ? 'check' : 'content_copy' }}
                      </span>
                      <span>
                        {{ (copiedToken() === share.token ? 'common.copied' : 'common.copy') | t }}
                      </span>
                    </button>
                    <a
                      class="icon-btn"
                      [href]="shareUrl(share.token)"
                      target="_blank"
                      rel="noopener noreferrer"
                      [title]="'share.openLink' | t"
                      [attr.aria-label]="'share.openLink' | t"
                    >
                      <span class="ms-icon sm" aria-hidden="true">open_in_new</span>
                    </a>
                    <button
                      type="button"
                      class="icon-btn icon-btn--danger"
                      [title]="'share.revoke' | t"
                      [attr.aria-label]="'share.revoke' | t"
                      (click)="requestRevokeShare(share.id)"
                    >
                      <span class="ms-icon sm" aria-hidden="true">link_off</span>
                    </button>
                  </div>
                </div>
              </div>
            }
          </div>
        }
      </section>
    </app-modal>

    <app-confirm-modal
      [open]="pendingRevokeShareId() !== null"
      [title]="'confirm.revokeShareTitle' | t"
      [message]="(errorKey() === 'share.revokeErr' ? 'share.revokeErr' : 'confirm.revokeShareBody') | t"
      [confirmLabel]="'share.revoke' | t"
      [busy]="revokingShare()"
      (confirmed)="executeRevokeShare()"
      (cancelled)="pendingRevokeShareId.set(null)"
    />
  `,
  styles: `
    .share-subtitle {
      margin: 0 0 var(--space-3);
      font-size: 0.82rem;
      line-height: 1.5;
      color: var(--color-text-secondary);
    }
    .policy-list {
      border: 1px solid var(--color-border);
      border-radius: var(--radius-md);
      background: var(--color-surface-alt);
      overflow: hidden;
      margin-bottom: var(--space-3);
    }
    .policy-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-3);
      padding: 10px 12px;
      cursor: pointer;
      transition: background-color 140ms ease;
    }
    .policy-row + .policy-row {
      border-top: 1px solid var(--color-border-soft);
    }
    @media (hover: hover) {
      .policy-row:hover {
        background: var(--color-hover-wash);
      }
    }
    .policy-copy {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .policy-title {
      font-size: 0.84rem;
      font-weight: 600;
      color: var(--color-text-primary);
    }
    .policy-desc {
      font-size: 0.74rem;
      line-height: 1.35;
      color: var(--color-text-muted);
    }
    .policy-switch {
      appearance: none;
      position: relative;
      flex-shrink: 0;
      width: 38px;
      height: 22px;
      margin: 0;
      border-radius: var(--radius-pill);
      border: 1px solid var(--color-input-border);
      background: var(--color-surface-muted);
      cursor: pointer;
      transition: background-color 150ms ease, border-color 150ms ease;
    }
    .policy-switch::before {
      content: '';
      position: absolute;
      top: 2px;
      left: 2px;
      width: 16px;
      height: 16px;
      border-radius: 50%;
      background: var(--color-surface);
      box-shadow: var(--shadow-thumb);
      transition: transform 150ms ease, background-color 150ms ease;
    }
    .policy-switch:checked {
      border-color: var(--color-primary);
      background: var(--color-primary);
    }
    .policy-switch:checked::before {
      transform: translateX(16px);
      background: var(--color-on-primary);
    }
    .policy-switch:focus-visible {
      outline: 2px solid var(--color-focus-ring);
      outline-offset: 2px;
    }
    .share-error {
      display: flex;
      align-items: center;
      gap: 6px;
      margin: 0 0 var(--space-3);
      padding: 8px 10px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--color-danger-light);
      background: var(--color-danger-soft);
      color: var(--color-danger-ink);
      font-size: 0.8rem;
      font-weight: 500;
    }
    .create-share-btn {
      width: 100%;
      min-height: 38px;
    }
    .active-links-section {
      margin-top: var(--space-4);
      padding-top: var(--space-3);
      border-top: 1px solid var(--color-border-soft);
    }
    .section-head {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-bottom: var(--space-2);
    }
    .section-title {
      margin: 0;
      font-size: 0.78rem;
      font-weight: 600;
      color: var(--color-text-secondary);
      letter-spacing: 0.02em;
    }
    .count-badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 20px;
      height: 18px;
      padding: 0 6px;
      border-radius: var(--radius-pill);
      background: var(--color-surface-muted);
      color: var(--color-text-secondary);
      font-size: 0.72rem;
      font-weight: 600;
    }
    .share-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .share-card {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 10px 12px;
      border-radius: var(--radius-sm);
      background: var(--color-surface);
      border: 1px solid var(--color-border);
    }
    .share-card-top {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 8px;
    }
    .policy-badges {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      min-width: 0;
    }
    .policy-pill {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      padding: 2px 7px;
      border-radius: var(--radius-xs);
      border: 1px solid var(--color-border-soft);
      background: var(--color-surface-alt);
      color: var(--color-text-secondary);
      font-size: 0.7rem;
      font-weight: 500;
      white-space: nowrap;
    }
    .policy-pill.is-protected {
      border-color: var(--color-accent-border);
      background: var(--color-accent-soft);
      color: var(--color-accent-ink);
    }
    .share-date {
      flex-shrink: 0;
      font-family: var(--font-mono);
      font-size: 0.71rem;
      color: var(--color-text-muted);
    }
    .share-url-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
    }
    .share-url {
      flex: 1 1 200px;
      min-width: 0;
      font-family: var(--font-mono);
      font-size: 0.74rem;
      line-height: 1.4;
      overflow-wrap: anywhere;
      color: var(--color-heading);
    }
    .share-row-actions {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }
    .copy-url-btn {
      padding: 4px 10px;
      font-size: 0.76rem;
    }
    .copy-url-btn.is-copied {
      border-color: var(--color-accent-border);
      background: var(--color-accent-soft);
      color: var(--color-accent-ink);
    }
    @media (prefers-reduced-motion: reduce) {
      .policy-row,
      .policy-switch,
      .policy-switch::before {
        transition: none;
      }
    }
  `,
})
export class TripShareModalComponent {
  readonly open = input(false);
  readonly tripId = input.required<string>();
  readonly closed = output<void>();

  private readonly destroyRef = inject(DestroyRef);
  protected readonly store = inject(ItineraryStore);
  protected readonly readCheckedValue = readCheckedValue;

  protected readonly hideSecrets = signal(true);
  protected readonly includeNotes = signal(false);
  protected readonly includeBackups = signal(false);
  protected readonly creating = signal(false);
  protected readonly errorKey = signal<'share.createErr' | 'share.revokeErr' | null>(null);
  protected readonly copiedToken = signal<string | null>(null);
  protected readonly pendingRevokeShareId = signal<string | null>(null);
  protected readonly revokingShare = signal(false);

  protected readonly activeShares = computed(() =>
    this.store.shares().filter((share) => isShareActive(share)),
  );

  private copyTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.destroyRef.onDestroy(() => {
      if (this.copyTimer !== null) {
        clearTimeout(this.copyTimer);
        this.copyTimer = null;
      }
    });

    effect(() => {
      if (!this.open()) {
        return;
      }
      this.errorKey.set(null);
      const id = this.tripId();
      if (id) {
        untracked(() => void this.store.loadShares(id));
      }
    });
  }

  protected async createShareLink(): Promise<void> {
    if (this.creating()) {
      return;
    }
    this.creating.set(true);
    this.errorKey.set(null);
    try {
      await this.store.createShare(this.tripId(), 'Shared Link', {
        include_booking_refs: !this.hideSecrets(),
        include_notes: this.includeNotes(),
        include_expenses: false,
        include_backup_options: this.includeBackups(),
      });
    } catch {
      this.errorKey.set('share.createErr');
    } finally {
      this.creating.set(false);
    }
  }

  protected shareUrl(token: string): string {
    return `${window.location.origin}/s/${token}`;
  }

  protected async copyShareUrl(token: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.shareUrl(token));
      this.copiedToken.set(token);
      if (this.copyTimer !== null) {
        clearTimeout(this.copyTimer);
      }
      this.copyTimer = setTimeout(() => {
        this.copiedToken.set(null);
        this.copyTimer = null;
      }, SHARE_COPY_FEEDBACK_DURATION_MS);
    } catch {
      // Clipboard API may be blocked in non-HTTPS contexts.
    }
  }

  protected requestRevokeShare(shareId: string): void {
    this.errorKey.set(null);
    this.pendingRevokeShareId.set(shareId);
  }

  protected async executeRevokeShare(): Promise<void> {
    const shareId = this.pendingRevokeShareId();
    if (!shareId || this.revokingShare()) {
      return;
    }
    this.revokingShare.set(true);
    this.errorKey.set(null);
    try {
      await this.store.revokeShare(this.tripId(), shareId);
      this.pendingRevokeShareId.set(null);
    } catch {
      this.errorKey.set('share.revokeErr');
    } finally {
      this.revokingShare.set(false);
    }
  }
}
