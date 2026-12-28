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
import {
  GrantBrandKind,
  OAuthScopeSummaryEntry,
  resolveGrantBrandKind,
  summarizeOAuthScopes,
} from './oauth-grant-display.utils';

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
              <div class="grant-head">
                <div class="grant-identity">
                  <span class="grant-brand-slot" aria-hidden="true">
                    @switch (resolveBrand(grant.client_name)) {
                      @case ('gemini') {
                        <img class="brand-icon" src="icons/brands/gemini.svg" alt="" />
                      }
                      @case ('claude') {
                        <img class="brand-icon" src="icons/brands/claude.svg" alt="" />
                      }
                      @case ('chatgpt') {
                        <svg class="brand-icon" viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd">
                          <path d="M9.205 8.658v-2.26c0-.19.072-.333.238-.428l4.543-2.616c.619-.357 1.356-.523 2.117-.523 2.854 0 4.662 2.212 4.662 4.566 0 .167 0 .357-.024.547l-4.71-2.759a.797.797 0 00-.856 0l-5.97 3.473zm10.609 8.8V12.06c0-.333-.143-.57-.429-.737l-5.97-3.473 1.95-1.118a.433.433 0 01.476 0l4.543 2.617c1.309.76 2.189 2.378 2.189 3.948 0 1.808-1.07 3.473-2.76 4.163zM7.802 12.703l-1.95-1.142c-.167-.095-.239-.238-.239-.428V5.899c0-2.545 1.95-4.472 4.591-4.472 1 0 1.927.333 2.712.928L8.23 5.067c-.285.166-.428.404-.428.737v6.898zM12 15.128l-2.795-1.57v-3.33L12 8.658l2.795 1.57v3.33L12 15.128zm1.796 7.23c-1 0-1.927-.332-2.712-.927l4.686-2.712c.285-.166.428-.404.428-.737v-6.898l1.974 1.142c.167.095.238.238.238.428v5.233c0 2.545-1.974 4.472-4.614 4.472zm-5.637-5.303l-4.544-2.617c-1.308-.761-2.188-2.378-2.188-3.948A4.482 4.482 0 014.21 6.327v5.423c0 .333.143.571.428.738l5.947 3.449-1.95 1.118a.432.432 0 01-.476 0zm-.262 3.9c-2.688 0-4.662-2.021-4.662-4.519 0-.19.024-.38.047-.57l4.686 2.71c.286.167.571.167.856 0l5.97-3.448v2.26c0 .19-.07.333-.237.428l-4.543 2.616c-.619.357-1.356.523-2.117.523zm5.899 2.83a5.947 5.947 0 005.827-4.756C22.287 18.339 24 15.84 24 13.296c0-1.665-.713-3.282-1.998-4.448.119-.5.19-.999.19-1.498 0-3.401-2.759-5.947-5.946-5.947-.642 0-1.26.095-1.88.31A5.962 5.962 0 0010.205 0a5.947 5.947 0 00-5.827 4.757C1.713 5.447 0 7.945 0 10.49c0 1.666.713 3.283 1.998 4.448-.119.5-.19 1-.19 1.499 0 3.401 2.759 5.946 5.946 5.946.642 0 1.26-.095 1.88-.309a5.96 5.96 0 004.162 1.713z" />
                        </svg>
                      }
                      @default {
                        <span class="ms-icon sm fallback-icon">hub</span>
                      }
                    }
                  </span>
                  <strong class="grant-name">{{ grant.client_name }}</strong>
                </div>

                <button
                  type="button"
                  class="pill-btn danger"
                  (click)="pendingRevokeGrant.set({ id: grant.id, name: grant.client_name })"
                >
                  {{ 'share.revoke' | t }}
                </button>
              </div>

              <div class="grant-details">
                @if (grant.scopes.length > 0) {
                  <p class="grant-scopes">
                    @for (entry of summarizeScopes(grant.scopes); track entry.key; let last = $last) {
                      <span>{{ entry.labelKey ? (entry.labelKey | t) : entry.fallbackLabel }}</span>
                      @if (!last) {
                        <span class="sep" aria-hidden="true">·</span>
                      }
                    }
                  </p>
                }

                <p class="grant-meta tabular-nums">
                  <span>{{ 'profile.oauthGrantConnected' | t: { date: formatDate(grant.created_at) } }}</span>
                  <span class="meta-sep" aria-hidden="true">·</span>
                  <span>
                    @if (grant.last_used_at) {
                      {{ 'profile.oauthGrantLastUsed' | t: { date: formatDate(grant.last_used_at) } }}
                    } @else {
                      {{ 'profile.oauthGrantNeverUsed' | t }}
                    }
                  </span>
                </p>
              </div>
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

    .panel.is-embedded {
      padding: var(--space-3) 0 0;
      margin-top: 2px;
      background: transparent;
      border: 0;
      border-top: 1px solid var(--color-border-soft);
      border-radius: 0;
      box-shadow: none;
    }

    .panel-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-2);
      margin-bottom: 4px;
    }

    .head-title-wrap {
      display: flex;
      align-items: baseline;
      gap: 6px;
    }

    .panel h3 {
      margin: 0;
      font-size: 1rem;
      font-weight: 600;
      color: var(--color-heading);
    }

    .panel.is-embedded h3 {
      font-size: 0.88rem;
    }

    .grant-count {
      font-size: 0.78rem;
      font-weight: 500;
      color: var(--color-text-muted);
    }

    .hint {
      margin: 0 0 var(--space-3);
      font-size: 0.78rem;
      line-height: 1.45;
      color: var(--color-text-secondary);
    }

    .error-banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-2);
      padding: 8px 12px;
      margin-bottom: var(--space-3);
      border-radius: var(--radius-sm);
      border: 1px solid var(--color-danger-light);
      background: var(--color-danger-soft);
      color: var(--color-danger-ink);
      font-size: 0.8rem;
    }

    .error-dismiss {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border: 0;
      background: transparent;
      color: inherit;
      cursor: pointer;
    }

    .skeleton-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .sk-row {
      height: 58px;
      border-radius: var(--radius-sm);
    }

    .empty-icon {
      color: var(--color-text-muted);
    }

    .grant-list {
      display: flex;
      flex-direction: column;
      border-top: 1px solid var(--color-border-soft);
    }

    .grant-row {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 12px 2px;
      border-bottom: 1px solid var(--color-border-soft);
    }

    .grant-row:last-child {
      border-bottom: 0;
      padding-bottom: 2px;
    }

    .grant-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }

    .grant-identity {
      min-width: 0;
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .grant-brand-slot {
      width: 28px;
      height: 28px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-radius: var(--radius-sm);
      background: var(--color-surface-alt);
      border: 1px solid var(--color-border-soft);
      color: var(--color-heading);
      flex-shrink: 0;
    }

    .brand-icon {
      width: 16px;
      height: 16px;
      display: block;
    }

    .fallback-icon {
      color: var(--color-text-secondary);
    }

    .grant-details {
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding-left: 38px;
    }

    .grant-name {
      font-size: 0.88rem;
      font-weight: 600;
      color: var(--color-heading);
      word-break: break-word;
    }

    .grant-scopes {
      margin: 0;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px;
      font-size: 0.78rem;
      line-height: 1.45;
      color: var(--color-text-secondary);
    }

    .sep {
      color: var(--color-text-muted);
    }

    .grant-meta {
      margin: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
      font-family: var(--font-mono);
      font-size: 0.72rem;
      color: var(--color-text-muted);
    }

    .meta-sep {
      display: none;
    }

    .pill-btn {
      padding: 6px 11px;
      border: 1px solid var(--color-border);
      border-radius: var(--radius-sm);
      background: var(--color-surface);
      color: var(--color-heading);
      font: inherit;
      font-size: 0.74rem;
      font-weight: 600;
      cursor: pointer;
      flex-shrink: 0;
      transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
    }

    .pill-btn.danger {
      border-color: var(--color-border-strong);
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
      .panel:not(.is-embedded) {
        padding: var(--space-5);
      }

      .grant-meta {
        flex-direction: row;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
      }

      .meta-sep {
        display: inline;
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

  protected resolveBrand(clientName: string): GrantBrandKind {
    return resolveGrantBrandKind(clientName);
  }

  protected summarizeScopes(scopes: readonly string[]): readonly OAuthScopeSummaryEntry[] {
    return summarizeOAuthScopes(scopes);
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
