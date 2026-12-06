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
import { InviteCodeItem } from '../../core/models/tripilot.models';
import { readInputValue } from '../../core/utils/form-events.utils';
import { AppSelectComponent, SelectOption } from '../../shared/select-input.component';
import { InviteFilterValue } from '../../state/admin.store';

export interface GenerateInvitesEvent {
  count: number;
  note: string | null;
  expires_in_days: number | null;
}

/** Pure presentational invite batch generator, filter bar, and invite code list. */
@Component({
  selector: 'app-admin-invites-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, AppSelectComponent],
  template: `
    <section class="panel">
      <form
        class="invite-gen-form"
        (submit)="$event.preventDefault(); submitGenerate()"
      >
        <div class="field compact-field">
          <span>{{ 'admin.inviteCount' | t }}</span>
          <app-select
            class="compact-select-field"
            [ariaLabel]="'admin.inviteCount' | t"
            [options]="inviteCountOptions"
            [value]="inviteCount()"
            (valueChange)="inviteCount.set($event)"
          />
        </div>

        <div class="field compact-field">
          <span>{{ 'admin.inviteExpiry' | t }}</span>
          <app-select
            class="expiry-select-field"
            [ariaLabel]="'admin.inviteExpiry' | t"
            [options]="inviteExpiryOptions()"
            [value]="inviteExpiryDays()"
            (valueChange)="inviteExpiryDays.set($event)"
          />
        </div>

        <div class="note-submit-row">
          <label class="field note-field">
            <span>{{ 'admin.inviteNote' | t }}</span>
            <input
              type="text"
              [placeholder]="'admin.inviteNotePlaceholder' | t"
              [value]="inviteNote()"
              (input)="inviteNote.set(readInputValue($event))"
            />
          </label>

          <button
            type="submit"
            class="btn-primary gen-btn"
            [disabled]="mutating()"
          >
            {{ 'admin.generateInvites' | t }}
          </button>
        </div>
      </form>

      @if (lastGeneratedCodes().length > 0) {
        <div class="fresh-batch">
          <span>
            {{ 'admin.freshBatch' | t:{ count: lastGeneratedCodes().length } }}
          </span>
          <div class="fresh-actions">
            <button type="button" class="pill-btn" (click)="copyFreshBatch()">
              {{ copiedId() === '__batch__' ? ('common.copied' | t) : ('admin.copyAll' | t) }}
            </button>
            <button
              type="button"
              class="error-dismiss"
              [attr.aria-label]="'common.close' | t"
              (click)="clearFreshInvites.emit()"
            >
              <span class="ms-icon sm" aria-hidden="true">close</span>
            </button>
          </div>
        </div>
      }

      <div class="status-pills">
        @for (f of inviteFilters; track f.value) {
          <button
            type="button"
            class="pill-btn"
            [class.active-pill]="inviteFilter() === f.value"
            (click)="inviteFilterChange.emit(f.value)"
          >
            {{ f.labelKey | t }}
          </button>
        }
      </div>

      @if (loading() && invites().length === 0) {
        <div class="skeleton-list" role="status" aria-busy="true">
          <span class="sr-only">{{ 'common.loading' | t }}</span>
          @for (slot of [1, 2, 3]; track slot) {
            <div class="skeleton-row" aria-hidden="true">
              <div class="skeleton-lines">
                <span class="skeleton-bar w-md"></span>
                <span class="skeleton-bar w-sm"></span>
              </div>
              <span class="skeleton-bar w-act"></span>
            </div>
          }
        </div>
      } @else {
        <div class="record-list">
          @for (inv of invites(); track inv.id) {
            <article class="record-row">
              <div class="record-main">
                <div class="record-head">
                  <code class="invite-code">{{ inv.code }}</code>
                  <span class="badge" [class]="'status-' + inv.status">
                    {{ statusLabelKey(inv.status) | t }}
                  </span>
                  @if (inv.note) {
                    <span class="invite-note">{{ inv.note }}</span>
                  }
                </div>
                <div class="record-meta font-mono tabular-nums">
                  @if (inv.used_by_email) {
                    <span>{{ 'admin.usedBy' | t:{ email: inv.used_by_email } }}</span>
                  } @else if (inv.expires_at) {
                    <span>
                      {{ 'admin.expiresAt' | t:{ date: formatShortDate(inv.expires_at) } }}
                    </span>
                  } @else {
                    <span>{{ formatShortDate(inv.created_at) }}</span>
                  }
                </div>
              </div>

              <div class="record-actions">
                @if (inv.status === 'available') {
                  <button
                    type="button"
                    class="pill-btn primary-tint"
                    (click)="copyInviteLink(inv)"
                  >
                    {{
                      copiedId() === inv.id + ':link'
                        ? ('common.copied' | t)
                        : ('admin.copyLink' | t)
                    }}
                  </button>
                  <button
                    type="button"
                    class="pill-btn"
                    (click)="copyCode(inv)"
                  >
                    {{ copiedId() === inv.id ? ('common.copied' | t) : ('common.copy' | t) }}
                  </button>
                  <button
                    type="button"
                    class="pill-btn danger"
                    [disabled]="mutating()"
                    (click)="revokeInviteRequested.emit(inv)"
                  >
                    {{ 'admin.revokeInvite' | t }}
                  </button>
                }
              </div>
            </article>
          } @empty {
            <div class="empty-state empty-state--inline">
              <p>{{ 'admin.emptyInvites' | t }}</p>
            </div>
          }
        </div>
      }
    </section>
  `,
  styles: `
    .panel {
      padding: var(--space-4);
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-md);
      box-shadow: var(--shadow-card);
    }

    .invite-gen-form {
      display: grid;
      grid-template-columns: 88px minmax(0, 1fr);
      gap: var(--space-2);
      align-items: end;
      margin-bottom: var(--space-3);
    }

    .note-submit-row {
      grid-column: 1 / -1;
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: var(--space-2);
      align-items: end;
    }

    .compact-field,
    .note-field,
    .compact-select-field,
    .expiry-select-field {
      width: 100%;
      min-width: 0;
    }

    .note-field input {
      height: 40px;
    }

    .gen-btn {
      height: 40px;
      white-space: nowrap;
    }

    .fresh-batch {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 9px 12px;
      margin-bottom: var(--space-3);
      border-radius: var(--radius-sm);
      background: var(--color-primary-tint);
      color: var(--color-heading);
      font-size: 0.84rem;
      font-weight: 600;
    }

    .fresh-actions {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .status-pills {
      display: flex;
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: none;
      gap: 6px;
      margin-bottom: var(--space-3);
      padding-bottom: 2px;
    }

    .status-pills::-webkit-scrollbar {
      display: none;
    }

    .status-pills .pill-btn {
      height: 30px;
      padding: 0 10px;
      font-size: 0.76rem;
    }

    .pill-btn.active-pill,
    .pill-btn.primary-tint {
      border-color: var(--color-primary);
      background: var(--color-primary-tint);
      color: var(--color-primary);
      font-weight: 600;
    }

    .skeleton-list {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .skeleton-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 8px 0;
      border-top: 1px solid var(--color-border-soft);
    }

    .skeleton-row:first-of-type {
      border-top: 0;
    }

    .skeleton-lines {
      flex: 1 1 auto;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .skeleton-bar {
      display: block;
      height: 12px;
      border-radius: var(--radius-xs);
      background: var(--color-surface-muted);
    }

    .skeleton-bar.w-md {
      width: 44%;
    }

    .skeleton-bar.w-sm {
      width: 28%;
    }

    .skeleton-bar.w-act {
      width: 96px;
      height: 28px;
      flex-shrink: 0;
    }

    .record-list {
      display: flex;
      flex-direction: column;
    }

    .record-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px 14px;
      padding: 12px 0;
      border-top: 1px solid var(--color-border-soft);
    }

    .record-row:first-child {
      border-top: 0;
      padding-top: 4px;
    }

    .record-main {
      min-width: 0;
      flex: 1 1 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .record-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }

    .record-meta {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
      font-size: 0.73rem;
      color: var(--color-text-muted);
    }

    .record-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }

    .badge {
      font-size: 0.68rem;
      font-weight: 600;
      padding: 2px 7px;
      border-radius: var(--radius-xs);
      background: var(--color-surface-muted);
      color: var(--color-text-secondary);
    }

    .badge.status-available {
      background: var(--color-primary-tint);
      color: var(--color-heading);
    }

    .badge.status-revoked {
      background: var(--color-danger-soft);
      color: var(--color-danger);
    }

    .invite-code {
      font-family: var(--font-mono);
      font-size: 0.88rem;
      font-weight: 600;
      color: var(--color-heading);
    }

    .invite-note {
      font-size: 0.8rem;
      color: var(--color-text-secondary);
    }

    @media (min-width: 640px) {
      .invite-gen-form {
        grid-template-columns: 88px 140px minmax(0, 1fr) auto;
      }
      .note-submit-row {
        display: contents;
      }
    }
  `,
})
export class AdminInvitesPanelComponent {
  readonly invites = input.required<readonly InviteCodeItem[]>();
  readonly lastGeneratedCodes = input.required<readonly InviteCodeItem[]>();
  readonly inviteFilter = input<InviteFilterValue>('all');
  readonly inviteExpiryOptions = input.required<readonly SelectOption[]>();
  readonly loading = input(false);
  readonly mutating = input(false);

  readonly generateRequested = output<GenerateInvitesEvent>();
  readonly clearFreshInvites = output<void>();
  readonly inviteFilterChange = output<InviteFilterValue>();
  readonly revokeInviteRequested = output<InviteCodeItem>();

  private copyTimer: ReturnType<typeof setTimeout> | null = null;

  protected readonly readInputValue = readInputValue;
  protected readonly inviteCount = signal(3);
  protected readonly inviteNote = signal('');
  protected readonly inviteExpiryDays = signal('');
  protected readonly copiedId = signal<string | null>(null);

  protected readonly inviteCountOptions: readonly SelectOption<number>[] = [
    { value: 1, label: '1' },
    { value: 3, label: '3' },
    { value: 5, label: '5' },
    { value: 10, label: '10' },
  ];

  protected readonly inviteFilters: readonly {
    value: InviteFilterValue;
    labelKey:
      | 'admin.filterAll'
      | 'admin.statusAvailable'
      | 'admin.statusUsed'
      | 'admin.statusExpired'
      | 'admin.statusRevoked';
  }[] = [
    { value: 'all', labelKey: 'admin.filterAll' },
    { value: 'available', labelKey: 'admin.statusAvailable' },
    { value: 'used', labelKey: 'admin.statusUsed' },
    { value: 'expired', labelKey: 'admin.statusExpired' },
    { value: 'revoked', labelKey: 'admin.statusRevoked' },
  ];

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      if (this.copyTimer !== null) {
        clearTimeout(this.copyTimer);
        this.copyTimer = null;
      }
    });
  }

  protected submitGenerate(): void {
    const expiryRaw = this.inviteExpiryDays();
    this.generateRequested.emit({
      count: this.inviteCount(),
      note: this.inviteNote().trim() || null,
      expires_in_days: expiryRaw ? Number(expiryRaw) : null,
    });
    this.inviteNote.set('');
  }

  protected copyCode(inv: InviteCodeItem): void {
    this.copyText(inv.id, inv.code);
  }

  protected copyInviteLink(inv: InviteCodeItem): void {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const link = `${origin}/login?invite=${encodeURIComponent(inv.code)}`;
    this.copyText(`${inv.id}:link`, link);
  }

  protected copyFreshBatch(): void {
    const codes = this.lastGeneratedCodes()
      .map((item) => item.code)
      .join('\n');
    this.copyText('__batch__', codes);
  }

  protected statusLabelKey(
    status: InviteCodeItem['status'],
  ):
    | 'admin.statusAvailable'
    | 'admin.statusUsed'
    | 'admin.statusExpired'
    | 'admin.statusRevoked' {
    switch (status) {
      case 'available':
        return 'admin.statusAvailable';
      case 'used':
        return 'admin.statusUsed';
      case 'expired':
        return 'admin.statusExpired';
      case 'revoked':
        return 'admin.statusRevoked';
    }
  }

  protected formatShortDate(iso: string): string {
    return iso.slice(0, 10);
  }

  private copyText(id: string, text: string): void {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(text);
    }
    this.copiedId.set(id);
    if (this.copyTimer !== null) {
      clearTimeout(this.copyTimer);
    }
    this.copyTimer = setTimeout(() => {
      if (this.copiedId() === id) {
        this.copiedId.set(null);
      }
    }, COPY_FEEDBACK_DURATION_MS);
  }
}
