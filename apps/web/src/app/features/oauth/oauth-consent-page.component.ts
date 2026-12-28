import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { TripilotApiService } from '../../core/api/tripilot-api.service';
import { AuthSessionService } from '../../core/auth/auth-session.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { OAuthAuthorizePreview, OAuthDecisionChoice } from '../../core/models/tripilot.models';
import { ThemeService } from '../../core/services/theme.service';
import { extractApiErrorMessage } from '../../core/utils/http-error.utils';
import { AuthStore } from '../../state/auth.store';
import { isSafeOAuthRedirectUrl, OAUTH_EXTERNAL_REDIRECT } from './oauth-redirect.utils';
import { describeOAuthScope, OAuthScopeDescriptor } from './oauth-scopes.utils';

type ConsentErrorKind = 'missing' | 'expired' | 'not_found' | 'unauthorized' | 'forbidden' | 'generic';

/** Focused OAuth 2.1 authorization consent page for connecting external AI assistants to Tripilot MCP. */
@Component({
  selector: 'app-oauth-consent-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe],
  template: `
    <div class="consent-shell">
      <header class="consent-topbar">
        <div class="brand-lockup">
          <svg class="brand-svg" viewBox="104 98 302 312" fill="none" aria-hidden="true">
            <circle cx="134" cy="382" r="19" stroke="#C4924C" stroke-width="12" />
            <path
              d="M 127 363 C 134 313, 168 285, 224 280 C 174 295, 152 323, 145 365 Z"
              fill="#C4924C"
            />
            <polygon points="229,278 276,267 254,248" fill="#9F7236" />
            <polygon points="396,108 224,226 229,278 258,252" fill="#C4924C" />
            <polygon points="396,108 172,190 224,226" fill="currentColor" />
            <polygon points="396,108 258,252 310,308" fill="currentColor" />
          </svg>
          <span class="brand-name">{{ 'app.name' | t }}</span>
        </div>

        <button type="button" class="pill-btn" (click)="i18n.toggleLocale()">
          <span class="ms-icon sm" aria-hidden="true">translate</span>
          <span>{{ i18n.locale() === 'en' ? '繁體中文' : 'EN' }}</span>
        </button>
      </header>

      <main class="consent-main">
        <section class="consent-card">
          @if (loading()) {
            <div
              class="skeleton-wrap"
              role="status"
              aria-busy="true"
              [attr.aria-label]="'oauth.consent.loadingAria' | t"
            >
              <span class="skeleton-block sk-icon"></span>
              <span class="skeleton-line sk-title"></span>
              <span class="skeleton-line sk-sub"></span>
              <span class="skeleton-block sk-client"></span>
              <span class="skeleton-block sk-scope"></span>
              <span class="skeleton-block sk-scope"></span>
              <div class="sk-actions">
                <span class="skeleton-block sk-btn"></span>
                <span class="skeleton-block sk-btn"></span>
              </div>
            </div>
          } @else if (errorKind(); as errKind) {
            <div class="error-state">
              <div class="status-icon alert" aria-hidden="true">
                <span class="ms-icon lg">{{ errorIcon(errKind) }}</span>
              </div>
              <h1 class="card-title font-display">{{ errorTitleKey(errKind) | t }}</h1>
              <p class="card-copy">{{ errorBodyKey(errKind) | t }}</p>

              <div class="error-actions">
                @if (errKind === 'unauthorized') {
                  <a
                    class="btn-primary full-btn"
                    [routerLink]="['/login']"
                    [queryParams]="returnUrlQueryParams()"
                  >
                    {{ 'oauth.consent.signInAgain' | t }}
                  </a>
                } @else if (errKind === 'forbidden') {
                  <a
                    class="btn-primary full-btn"
                    [routerLink]="['/invite']"
                    [queryParams]="returnUrlQueryParams()"
                  >
                    {{ 'oauth.consent.checkInvite' | t }}
                  </a>
                } @else if (errKind === 'generic') {
                  <button type="button" class="btn-primary full-btn" (click)="loadPreview()">
                    {{ 'common.retry' | t }}
                  </button>
                }

                <a
                  routerLink="/trips"
                  [class]="
                    errKind === 'missing' || errKind === 'expired' || errKind === 'not_found'
                      ? 'btn-primary full-btn'
                      : 'btn-ghost full-btn'
                  "
                >
                  {{ 'itinerary.goTrips' | t }}
                </a>
              </div>
            </div>
          } @else if (preview(); as req) {
            <div class="card-header">
              <div class="status-icon primary" aria-hidden="true">
                <span class="ms-icon lg">verified_user</span>
              </div>
              <h1 class="card-title font-display">{{ 'oauth.consent.title' | t }}</h1>
              <p class="card-copy">{{ 'oauth.consent.subtitle' | t }}</p>
            </div>

            <div class="client-summary">
              <div class="client-head">
                <span class="client-name">{{ req.client_name }}</span>
                <span
                  class="client-badge"
                  [class.is-dynamic]="req.is_dynamic"
                  [class.is-verified]="!req.is_dynamic"
                >
                  <span class="ms-icon xs" aria-hidden="true">
                    {{ req.is_dynamic ? 'info' : 'verified' }}
                  </span>
                  <span>
                    {{
                      (req.is_dynamic
                        ? 'oauth.consent.clientDynamicBadge'
                        : 'oauth.consent.clientVerifiedBadge') | t
                    }}
                  </span>
                </span>
              </div>

              <div class="redirect-row">
                <span class="ms-icon sm" aria-hidden="true">link</span>
                <span class="redirect-label">{{ 'oauth.consent.redirectLabel' | t }}</span>
                <code class="redirect-host font-mono">{{ req.redirect_host }}</code>
              </div>
            </div>

            @if (signedInIdentity(); as identity) {
              <div class="account-row">
                <span class="ms-icon sm" aria-hidden="true">account_circle</span>
                <span class="account-label">{{ 'oauth.consent.signedInAs' | t }}</span>
                <span class="account-value">{{ identity }}</span>
              </div>
            }

            <fieldset class="scopes-fieldset" [disabled]="submitting() || decisionCompleted()">
              <div class="scopes-head">
                <legend class="scopes-legend">{{ 'oauth.consent.permissionsLegend' | t }}</legend>
                <span class="scopes-count tabular-nums">
                  {{ approvedScopes().length }} / {{ scopeItems().length }}
                </span>
              </div>
              <p class="scopes-hint">{{ 'oauth.consent.permissionsHint' | t }}</p>

              <div class="scope-list">
                @for (item of scopeItems(); track item.scope) {
                  <label
                    class="scope-row"
                    [class.is-checked]="isScopeSelected(item.scope)"
                  >
                    <input
                      type="checkbox"
                      class="scope-checkbox"
                      [checked]="isScopeSelected(item.scope)"
                      [disabled]="submitting() || decisionCompleted()"
                      (change)="toggleScope(item.scope)"
                    />
                    <span class="scope-icon ms-icon sm" aria-hidden="true">{{ item.icon }}</span>
                    <span class="scope-body">
                      <span class="scope-title-row">
                        <span class="scope-title">
                          {{ item.labelKey ? (item.labelKey | t) : item.scope }}
                        </span>
                        <span
                          class="scope-access-meta"
                          [class.is-write]="item.accessLevel === 'write'"
                        >
                          {{
                            (item.accessLevel === 'write'
                              ? 'oauth.consent.scopeWriteBadge'
                              : 'oauth.consent.scopeReadBadge') | t
                          }}
                        </span>
                      </span>
                      @if (item.descKey) {
                        <span class="scope-desc">{{ item.descKey | t }}</span>
                      }
                    </span>
                  </label>
                }
              </div>

              @if (approvedScopes().length === 0) {
                <p class="scope-empty-hint" role="status">
                  {{ 'oauth.consent.selectAtLeastOne' | t }}
                </p>
              }
            </fieldset>

            <div class="safety-note">
              <span class="ms-icon sm" aria-hidden="true">shield</span>
              <p>{{ 'oauth.consent.safetyNote' | t }}</p>
            </div>

            @if (submitError(); as errMsg) {
              <div class="error-banner" role="alert">
                <span>{{ errMsg }}</span>
              </div>
            }

            <div class="consent-actions">
              <button
                type="button"
                class="btn-ghost action-btn deny-btn"
                [disabled]="!canDeny()"
                (click)="submitDecision('deny')"
              >
                @if (submitting() && activeDecision() === 'deny') {
                  <span class="ms-icon sm spin" aria-hidden="true">progress_activity</span>
                  <span>{{ 'oauth.consent.denying' | t }}</span>
                } @else {
                  <span>{{ 'oauth.consent.deny' | t }}</span>
                }
              </button>

              <button
                type="button"
                class="btn-primary action-btn approve-btn"
                [disabled]="!canApprove()"
                (click)="submitDecision('approve')"
              >
                @if (submitting() && activeDecision() === 'approve') {
                  <span class="ms-icon sm spin" aria-hidden="true">progress_activity</span>
                  <span>{{ 'oauth.consent.approving' | t }}</span>
                } @else {
                  <span>{{ 'oauth.consent.approve' | t }}</span>
                }
              </button>
            </div>
          }
        </section>
      </main>
    </div>
  `,
  styles: `
    .consent-shell {
      min-height: 100dvh;
      display: flex;
      flex-direction: column;
      background: var(--color-bg);
    }

    .consent-topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: var(--space-3) var(--space-4);
      border-bottom: 1px solid var(--color-border);
      background: var(--color-surface);
    }

    .brand-lockup {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      color: var(--color-heading);
    }

    .brand-svg {
      width: 24px;
      height: 24px;
      flex-shrink: 0;
    }

    .brand-name {
      font-family: var(--font-display);
      font-size: 1.125rem;
      font-weight: 600;
    }

    .consent-main {
      flex: 1;
      display: grid;
      place-items: center;
      padding: var(--space-5) var(--space-3) var(--space-6);
    }

    .consent-card {
      width: 100%;
      max-width: 480px;
      padding: var(--space-5);
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      border-top: 2px solid var(--color-accent);
      border-radius: var(--radius-lg);
      box-shadow: var(--shadow-float);
      display: flex;
      flex-direction: column;
      gap: var(--space-4);
    }

    .card-header {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .status-icon {
      width: 44px;
      height: 44px;
      border-radius: 50%;
      display: grid;
      place-items: center;
      margin-bottom: var(--space-1);
    }

    .status-icon.primary {
      background: var(--color-primary-tint);
      color: var(--color-heading);
    }

    .status-icon.alert {
      background: var(--color-danger-soft);
      color: var(--color-danger);
    }

    .card-title {
      margin: 0;
      font-size: 1.35rem;
      font-weight: 600;
      line-height: 1.25;
      color: var(--color-heading);
    }

    .card-copy {
      margin: 0;
      font-size: 0.86rem;
      line-height: 1.5;
      color: var(--color-text-secondary);
    }

    .client-summary {
      padding: var(--space-3) var(--space-4);
      border-radius: var(--radius-md);
      background: var(--color-surface-alt);
      border: 1px solid var(--color-border);
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
    }

    .client-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 6px var(--space-2);
    }

    .client-name {
      font-size: 1rem;
      font-weight: 600;
      color: var(--color-heading);
      word-break: break-word;
    }

    .client-badge {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 3px 8px;
      border-radius: var(--radius-xs);
      font-size: 0.71rem;
      font-weight: 600;
      line-height: 1.2;
    }

    .client-badge.is-dynamic {
      background: var(--color-surface-muted);
      border: 1px solid var(--color-border-strong);
      color: var(--color-text-secondary);
    }

    .client-badge.is-verified {
      background: var(--color-accent-soft);
      border: 1px solid var(--color-accent-border);
      color: var(--color-accent-ink);
    }

    .ms-icon.xs {
      font-size: 14px;
    }

    .redirect-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      font-size: 0.78rem;
      color: var(--color-text-secondary);
    }

    .redirect-label {
      color: var(--color-text-muted);
    }

    .redirect-host {
      padding: 2px 6px;
      border-radius: var(--radius-xs);
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      color: var(--color-heading);
      font-size: 0.76rem;
      font-weight: 600;
      word-break: break-all;
    }

    .account-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      padding: 8px 12px;
      border-radius: var(--radius-sm);
      background: var(--color-bg);
      border: 1px solid var(--color-border-soft);
      font-size: 0.8rem;
      color: var(--color-text-secondary);
    }

    .account-label {
      color: var(--color-text-muted);
    }

    .account-value {
      font-weight: 600;
      color: var(--color-heading);
      word-break: break-all;
    }

    .scopes-fieldset {
      margin: 0;
      padding: 0;
      border: 0;
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
    }

    .scopes-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-2);
    }

    .scopes-legend {
      padding: 0;
      font-size: 0.84rem;
      font-weight: 600;
      color: var(--color-heading);
    }

    .scopes-count {
      padding: 2px 7px;
      border-radius: var(--radius-xs);
      background: var(--color-surface-muted);
      border: 1px solid var(--color-border);
      color: var(--color-text-secondary);
      font-size: 0.72rem;
      font-weight: 600;
    }

    .scopes-hint {
      margin: 0;
      font-size: 0.76rem;
      color: var(--color-text-muted);
    }

    .scope-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .scope-row {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      padding: 10px 12px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--color-border);
      background: var(--color-bg);
      cursor: pointer;
      transition: border-color 140ms ease, background-color 140ms ease;
    }

    .scope-row.is-checked {
      border-color: var(--color-border-strong);
      background: var(--color-surface);
    }

    @media (hover: hover) {
      .scope-row:hover {
        border-color: var(--color-border-strong);
        background: var(--color-hover-wash);
      }
    }

    .scope-checkbox {
      width: 17px;
      height: 17px;
      margin: 2px 0 0;
      accent-color: var(--color-primary);
      flex-shrink: 0;
      cursor: pointer;
    }

    .scope-checkbox:focus-visible {
      outline: 2px solid var(--color-focus-ring);
      outline-offset: 2px;
    }

    .scope-icon {
      margin-top: 1px;
      color: var(--color-text-secondary);
      flex-shrink: 0;
    }

    .scope-body {
      min-width: 0;
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .scope-title-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }

    .scope-title {
      font-size: 0.84rem;
      font-weight: 600;
      color: var(--color-heading);
    }

    .scope-access-meta {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 0.72rem;
      font-weight: 500;
      letter-spacing: 0.02em;
      color: var(--color-text-muted);
      flex-shrink: 0;
    }

    .scope-access-meta.is-write {
      color: var(--color-accent-ink);
      font-weight: 600;
    }

    .scope-access-meta.is-write::before {
      content: '';
      width: 5px;
      height: 5px;
      border-radius: 50%;
      background: var(--color-accent);
    }

    .scope-desc {
      font-size: 0.76rem;
      line-height: 1.45;
      color: var(--color-text-secondary);
    }

    .scope-empty-hint {
      margin: 0;
      font-size: 0.78rem;
      font-weight: 600;
      color: var(--color-danger);
    }

    .safety-note {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      padding: 10px 12px;
      border-radius: var(--radius-sm);
      background: var(--color-surface-alt);
      border: 1px solid var(--color-border-soft);
      color: var(--color-text-secondary);
      font-size: 0.76rem;
      line-height: 1.5;
    }

    .safety-note p {
      margin: 0;
    }

    .safety-note .ms-icon {
      margin-top: 1px;
      color: var(--color-accent-ink);
      flex-shrink: 0;
    }

    .consent-actions {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: var(--space-3);
    }

    .action-btn {
      height: var(--control-height);
      padding: 0 var(--space-4);
    }

    .action-btn:focus-visible,
    .pill-btn:focus-visible,
    .full-btn:focus-visible {
      outline: 2px solid var(--color-focus-ring);
      outline-offset: 2px;
    }

    .error-state {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
    }

    .error-actions {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      margin-top: var(--space-3);
    }

    .full-btn {
      width: 100%;
      height: var(--control-height);
    }

    .skeleton-wrap {
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
    }

    .sk-icon {
      width: 44px;
      height: 44px;
      border-radius: 50%;
    }

    .sk-title {
      width: 65%;
      height: 22px;
    }

    .sk-sub {
      width: 90%;
      height: 14px;
    }

    .sk-client {
      width: 100%;
      height: 68px;
      border-radius: var(--radius-md);
    }

    .sk-scope {
      width: 100%;
      height: 54px;
      border-radius: var(--radius-sm);
    }

    .sk-actions {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: var(--space-3);
      margin-top: var(--space-2);
    }

    .sk-btn {
      height: var(--control-height);
      border-radius: var(--radius-sm);
    }

    @media (min-width: 640px) {
      .consent-topbar {
        padding: var(--space-4) var(--space-5);
      }

      .consent-card {
        padding: var(--space-6);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .scope-row,
      .spin {
        transition: none;
        animation: none;
      }
    }
  `,
})
export class OAuthConsentPageComponent implements OnInit {
  private readonly api = inject(TripilotApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly authStore = inject(AuthStore);
  private readonly session = inject(AuthSessionService);
  private readonly theme = inject(ThemeService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly externalRedirect = inject(OAUTH_EXTERNAL_REDIRECT);
  protected readonly i18n = inject(I18nService);

  protected readonly loading = signal(true);
  protected readonly preview = signal<OAuthAuthorizePreview | null>(null);
  protected readonly errorKind = signal<ConsentErrorKind | null>(null);
  protected readonly selectedScopes = signal<ReadonlySet<string>>(new Set());
  protected readonly submitting = signal(false);
  protected readonly decisionCompleted = signal(false);
  protected readonly activeDecision = signal<OAuthDecisionChoice | null>(null);
  protected readonly submitError = signal<string | null>(null);

  private requestId = '';
  private loadSeq = 0;

  protected readonly signedInIdentity = computed<string | null>(() => {
    const profile = this.authStore.profile();
    return profile?.email || this.session.userEmail() || profile?.display_name || null;
  });

  protected readonly scopeItems = computed<readonly OAuthScopeDescriptor[]>(() => {
    const req = this.preview();
    if (!req) {
      return [];
    }
    const unique = Array.from(new Set(req.requested_scopes));
    return unique.map((scope) => describeOAuthScope(scope));
  });

  /** Strictly preserve only scopes that were both requested by the client and checked by the user. */
  protected readonly approvedScopes = computed<string[]>(() => {
    const selected = this.selectedScopes();
    return this.scopeItems()
      .map((item) => item.scope)
      .filter((scope) => selected.has(scope));
  });

  protected readonly canApprove = computed(
    () =>
      !this.submitting() &&
      !this.decisionCompleted() &&
      this.preview() !== null &&
      this.approvedScopes().length > 0,
  );

  protected readonly canDeny = computed(
    () => !this.submitting() && !this.decisionCompleted() && this.preview() !== null,
  );

  async ngOnInit(): Promise<void> {
    this.theme.setForceSystemTheme(true);
    this.destroyRef.onDestroy(() => this.theme.setForceSystemTheme(false));
    this.requestId = this.route.snapshot.queryParamMap.get('request_id')?.trim() ?? '';
    await this.loadPreview();
  }

  protected returnUrlQueryParams(): Record<string, string> {
    if (!this.requestId) {
      return {};
    }
    return {
      returnUrl: `/oauth/consent?request_id=${encodeURIComponent(this.requestId)}`,
    };
  }

  protected async loadPreview(): Promise<void> {
    const seq = ++this.loadSeq;
    this.submitError.set(null);
    if (!this.requestId) {
      this.loading.set(false);
      this.preview.set(null);
      this.errorKind.set('missing');
      return;
    }

    this.loading.set(true);
    this.errorKind.set(null);
    try {
      const data = await this.api.getOAuthAuthorizePreview(this.requestId);
      if (seq !== this.loadSeq) {
        return;
      }
      this.preview.set(data);
      this.selectedScopes.set(new Set(data.requested_scopes));
    } catch (err) {
      if (seq !== this.loadSeq) {
        return;
      }
      this.preview.set(null);
      this.errorKind.set(this.mapHttpErrorKind(err));
    } finally {
      if (seq === this.loadSeq) {
        this.loading.set(false);
      }
    }
  }

  protected isScopeSelected(scope: string): boolean {
    return this.selectedScopes().has(scope);
  }

  protected toggleScope(scope: string): void {
    if (this.submitting() || this.decisionCompleted()) {
      return;
    }
    this.selectedScopes.update((prev) => {
      const next = new Set(prev);
      if (next.has(scope)) {
        next.delete(scope);
      } else {
        next.add(scope);
      }
      return next;
    });
  }

  protected async submitDecision(decision: OAuthDecisionChoice): Promise<void> {
    const req = this.preview();
    if (!req || this.submitting() || this.decisionCompleted()) {
      return;
    }
    const approved = decision === 'approve' ? this.approvedScopes() : [];
    if (decision === 'approve' && approved.length === 0) {
      return;
    }

    this.submitting.set(true);
    this.activeDecision.set(decision);
    this.submitError.set(null);

    try {
      const response = await this.api.submitOAuthAuthorizeDecision({
        request_id: req.request_id,
        decision,
        approved_scopes: approved,
      });

      if (!isSafeOAuthRedirectUrl(response?.redirect_to, req.redirect_uri)) {
        this.submitError.set(this.i18n.t('oauth.consent.errUnsafeRedirect'));
        this.submitting.set(false);
        this.activeDecision.set(null);
        return;
      }

      // Keep buttons permanently disabled after a single-use decision succeeds.
      this.decisionCompleted.set(true);
      this.externalRedirect(response.redirect_to);
    } catch (err) {
      const terminalKind = this.mapTerminalSubmitError(err);
      if (terminalKind) {
        this.preview.set(null);
        this.errorKind.set(terminalKind);
      } else {
        this.submitError.set(
          extractApiErrorMessage(err, this.i18n.t('oauth.consent.errSubmitGeneric')),
        );
      }
      this.submitting.set(false);
      this.activeDecision.set(null);
    }
  }

  protected errorIcon(kind: ConsentErrorKind): string {
    switch (kind) {
      case 'expired':
        return 'schedule';
      case 'unauthorized':
        return 'lock';
      case 'forbidden':
        return 'block';
      default:
        return 'error_outline';
    }
  }

  protected errorTitleKey(kind: ConsentErrorKind) {
    switch (kind) {
      case 'missing':
        return 'oauth.consent.errMissingTitle' as const;
      case 'expired':
        return 'oauth.consent.errExpiredTitle' as const;
      case 'not_found':
        return 'oauth.consent.errNotFoundTitle' as const;
      case 'unauthorized':
        return 'oauth.consent.errUnauthorizedTitle' as const;
      case 'forbidden':
        return 'oauth.consent.errForbiddenTitle' as const;
      default:
        return 'oauth.consent.errGenericTitle' as const;
    }
  }

  protected errorBodyKey(kind: ConsentErrorKind) {
    switch (kind) {
      case 'missing':
        return 'oauth.consent.errMissingBody' as const;
      case 'expired':
        return 'oauth.consent.errExpiredBody' as const;
      case 'not_found':
        return 'oauth.consent.errNotFoundBody' as const;
      case 'unauthorized':
        return 'oauth.consent.errUnauthorizedBody' as const;
      case 'forbidden':
        return 'oauth.consent.errForbiddenBody' as const;
      default:
        return 'oauth.consent.errGenericBody' as const;
    }
  }

  private mapHttpErrorKind(err: unknown): ConsentErrorKind {
    if (err instanceof HttpErrorResponse) {
      if (err.status === 401) {
        return 'unauthorized';
      }
      if (err.status === 403) {
        return 'forbidden';
      }
      if (err.status === 404) {
        return 'not_found';
      }
      if (err.status === 410) {
        return 'expired';
      }
    }
    return 'generic';
  }

  private mapTerminalSubmitError(err: unknown): ConsentErrorKind | null {
    if (err instanceof HttpErrorResponse) {
      if (err.status === 401) {
        return 'unauthorized';
      }
      if (err.status === 403) {
        return 'forbidden';
      }
      if (err.status === 404) {
        return 'not_found';
      }
      if (err.status === 410) {
        return 'expired';
      }
    }
    return null;
  }
}
