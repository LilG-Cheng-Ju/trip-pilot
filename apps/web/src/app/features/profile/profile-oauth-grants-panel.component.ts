import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnInit,
  signal,
} from '@angular/core';

import { TripilotApiService } from '../../core/api/tripilot-api.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { OAuthGrantItem } from '../../core/models/tripilot.models';
import { extractApiErrorMessage } from '../../core/utils/http-error.utils';
import { AppConfirmModalComponent } from '../../shared/confirm-modal.component';
import { describeOAuthScope, OAuthScopeDescriptor } from '../oauth/oauth-scopes.utils';

/** Settings panel listing active MCP OAuth 2.1 grants with non-native confirmation revocation. */
@Component({
  selector: 'app-profile-oauth-grants-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppConfirmModalComponent, TranslatePipe],
  template: `
    <section class="panel" [class.is-embedded]="embedded()">
      <div class="panel-head">
        <div class="head-title-wrap">
          <h3>{{ 'profile.oauthGrantsTitle' | t }}</h3>
          @if (activeGrants().length > 0) {
            <span class="grant-count tabular-nums">{{ activeGrants().length }}</span>
          }
        </div>
      </div>
      <p class="hint">{{ 'profile.oauthGrantsHint' | t }}</p>

      @if (error(); as errMsg) {
        <div class="error-banner" role="alert">
          <span>{{ errMsg }}</span>
          <button
            type="button"
            class="error-dismiss"
            [attr.aria-label]="'common.close' | t"
            (click)="error.set(null)"
          >
            <span class="ms-icon sm" aria-hidden="true">close</span>
          </button>
        </div>
      }

      @if (loading()) {
        <div
          class="skeleton-list"
          role="status"
          aria-busy="true"
          [attr.aria-label]="'common.loading' | t"
        >
          <span class="skeleton-block sk-row"></span>
          <span class="skeleton-block sk-row"></span>
        </div>
      } @else if (activeGrants().length === 0) {
        <div class="empty-state empty-state--inline">
          <span class="ms-icon md empty-icon" aria-hidden="true">hub</span>
          <p>{{ 'profile.oauthGrantsEmpty' | t }}</p>
        </div>
      } @else {
        <div class="grant-list">
          @for (grant of activeGrants(); track grant.id) {
            <div class="grant-row">
              <div class="grant-info">
                <div class="grant-title-line">
                  <strong class="grant-name">{{ grant.client_name }}</strong>
                  @if (grant.is_dynamic) {
                    <span class="grant-origin-chip">
                      {{ 'oauth.consent.clientDynamicBadge' | t }}
                    </span>
                  }
                </div>

                @if (grant.scopes.length > 0) {
                  <div class="scope-chips">
                    @for (desc of describeScopes(grant.scopes); track desc.scope) {
                      <span
                        class="scope-chip"
                        [class.is-write]="desc.accessLevel === 'write'"
                      >
                        {{ desc.labelKey ? (desc.labelKey | t) : desc.scope }}
                      </span>
                    }
                  </div>
                }

                <p class="grant-meta tabular-nums">
                  <span>{{ 'profile.oauthGrantConnected' | t: { date: formatDate(grant.created_at) } }}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    @if (grant.last_used_at) {
                      {{ 'profile.oauthGrantLastUsed' | t: { date: formatDate(grant.last_used_at) } }}
                    } @else {
                      {{ 'profile.oauthGrantNeverUsed' | t }}
                    }
                  </span>
                </p>
              </div>

              <button
                type="button"
                class="pill-btn danger"
                (click)="pendingRevokeGrant.set({ id: grant.id, name: grant.client_name })"
              >
                {{ 'share.revoke' | t }}
              </button>
            </div>
          }
        </div>
      }

      <app-confirm-modal
        [open]="pendingRevokeGrant() !== null"
        [title]="'confirm.revokeGrantTitle' | t"
        [message]="
          pendingRevokeGrant()
            ? ('confirm.revokeGrantBody' | t: { name: pendingRevokeGrant()!.name })
            : ''
        "
        [confirmLabel]="'share.revoke' | t"
        [busy]="revoking()"
        (confirmed)="executeRevokeGrant()"
        (cancelled)="pendingRevokeGrant.set(null)"
      />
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

    .panel-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-2);
      margin-bottom: 6px;
    }

    .head-title-wrap {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .panel h3 {
      margin: 0;
      font-size: 1rem;
      font-weight: 600;
      color: var(--color-heading);
    }

    .panel.is-embedded {
      padding: var(--space-3) 0 0;
      margin-top: 2px;
      background: transparent;
      border: 0;
      border-top: 1px solid var(--color-border-soft);
      border-radius: 0;
      box-shadow: none;
    }

    .panel.is-embedded h3 {
      font-size: 0.88rem;
    }

    .grant-count {
      padding: 1px 7px;
      border-radius: var(--radius-xs);
      background: var(--color-accent-soft);
      border: 1px solid var(--color-accent-border);
      color: var(--color-accent-ink);
      font-size: 0.72rem;
      font-weight: 600;
    }

    .hint {
      margin: 0 0 var(--space-3);
      font-size: 0.8rem;
      line-height: 1.45;
      color: var(--color-text-secondary);
    }

    .empty-icon {
      color: var(--color-text-muted);
    }

    .skeleton-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .sk-row {
      height: 68px;
      border-radius: var(--radius-sm);
    }

    .grant-list {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .grant-row {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: var(--space-3);
      padding: 11px 12px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--color-border);
      background: var(--color-bg);
    }

    .grant-info {
      min-width: 0;
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .grant-title-line {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }

    .grant-name {
      font-size: 0.88rem;
      font-weight: 600;
      color: var(--color-heading);
      word-break: break-word;
    }

    .grant-origin-chip {
      padding: 1px 6px;
      border-radius: var(--radius-xs);
      background: var(--color-surface-muted);
      border: 1px solid var(--color-border);
      color: var(--color-text-muted);
      font-size: 0.69rem;
      font-weight: 500;
    }

    .scope-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
    }

    .scope-chip {
      padding: 2px 7px;
      border-radius: var(--radius-xs);
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      color: var(--color-text-secondary);
      font-size: 0.71rem;
      font-weight: 500;
      line-height: 1.3;
    }

    .scope-chip.is-write {
      background: var(--color-accent-soft);
      border-color: var(--color-accent-border);
      color: var(--color-accent-ink);
    }

    .grant-meta {
      margin: 0;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 5px;
      font-size: 0.74rem;
      color: var(--color-text-muted);
    }

    .pill-btn {
      padding: 7px 12px;
      border: 1px solid var(--color-border);
      border-radius: var(--radius-sm);
      background: var(--color-bg);
      color: var(--color-heading);
      font: inherit;
      font-size: 0.75rem;
      font-weight: 600;
      cursor: pointer;
      flex-shrink: 0;
    }

    .pill-btn.danger {
      border-color: var(--color-danger-light);
      background: var(--color-danger-soft);
      color: var(--color-danger);
    }

    @media (hover: hover) {
      .pill-btn.danger:hover {
        background: var(--color-danger);
        border-color: var(--color-danger);
        color: var(--color-on-danger);
      }
    }

    .pill-btn:focus-visible {
      outline: 2px solid var(--color-focus-ring);
      outline-offset: 2px;
    }

    @media (min-width: 640px) {
      .panel {
        padding: var(--space-5);
      }

      .hint {
        margin-bottom: var(--space-4);
        font-size: 0.85rem;
      }
    }
  `,
})
export class ProfileOAuthGrantsPanelComponent implements OnInit {
  /** Render borderless inside the MCP Server tab without double-nested panel chrome. */
  readonly embedded = input<boolean>(false);

  private readonly api = inject(TripilotApiService);
  private readonly i18n = inject(I18nService);

  protected readonly grants = signal<OAuthGrantItem[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly pendingRevokeGrant = signal<{ id: string; name: string } | null>(null);
  protected readonly revoking = signal(false);

  protected readonly activeGrants = computed(() =>
    this.grants().filter((grant) => !grant.revoked_at),
  );

  private loadSeq = 0;

  async ngOnInit(): Promise<void> {
    await this.loadGrants();
  }

  protected async loadGrants(): Promise<void> {
    if (typeof this.api.listOAuthGrants !== 'function') {
      return;
    }
    const seq = ++this.loadSeq;
    this.loading.set(true);
    this.error.set(null);
    try {
      const items = await this.api.listOAuthGrants();
      if (seq !== this.loadSeq) {
        return;
      }
      this.grants.set(items);
    } catch (err) {
      if (seq !== this.loadSeq) {
        return;
      }
      this.error.set(
        extractApiErrorMessage(err, this.i18n.t('profile.oauthGrantsLoadError')),
      );
    } finally {
      if (seq === this.loadSeq) {
        this.loading.set(false);
      }
    }
  }

  protected describeScopes(scopes: readonly string[]): OAuthScopeDescriptor[] {
    return Array.from(new Set(scopes)).map((scope) => describeOAuthScope(scope));
  }

  protected formatDate(iso: string): string {
    return iso.slice(0, 10);
  }

  protected async executeRevokeGrant(): Promise<void> {
    const target = this.pendingRevokeGrant();
    if (!target || this.revoking()) {
      return;
    }
    this.revoking.set(true);
    this.error.set(null);
    try {
      await this.api.revokeOAuthGrant(target.id);
      this.grants.update((items) => items.filter((item) => item.id !== target.id));
      this.pendingRevokeGrant.set(null);
    } catch (err) {
      this.error.set(
        extractApiErrorMessage(err, this.i18n.t('profile.oauthGrantsRevokeError')),
      );
      this.pendingRevokeGrant.set(null);
    } finally {
      this.revoking.set(false);
    }
  }
}
