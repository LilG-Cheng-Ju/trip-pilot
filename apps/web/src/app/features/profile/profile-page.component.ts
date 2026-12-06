import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  OnInit,
  signal,
} from '@angular/core';

import { AuthSessionService } from '../../core/auth/auth-session.service';
import { SessionCleanupService } from '../../core/auth/session-cleanup.service';
import { getApiBaseUrl } from '../../core/config/runtime-config';
import { SHARE_COPY_FEEDBACK_DURATION_MS } from '../../core/constants/app-limits';
import { SUPPORTED_CURRENCIES } from '../../core/constants/travel-options';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { ThemePreference, ThemeService } from '../../core/services/theme.service';
import { readInputValue } from '../../core/utils/form-events.utils';
import { handleTablistKeydown } from '../../core/utils/keyboard-nav.utils';
import { AppConfirmModalComponent } from '../../shared/confirm-modal.component';
import { AppCountryPickerComponent } from '../../shared/country-picker.component';
import { AppSelectComponent, SelectOption } from '../../shared/select-input.component';
import { AuthStore } from '../../state/auth.store';

/** User travel preferences (searchable country & currency dropdowns) and PAT manager. */
@Component({
  selector: 'app-profile-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    AppSelectComponent,
    AppCountryPickerComponent,
    AppConfirmModalComponent,
  ],
  template: `
    <div class="page">
      <div class="page-head">
        <h1 class="page-title font-display">{{ 'profile.title' | t }}</h1>
        @if (session.isFirebaseEnabled()) {
          <button type="button" class="pill-btn danger" (click)="signOut()">
            {{ 'profile.signOut' | t }}
          </button>
        }
      </div>

      @if (authStore.error(); as err) {
        <div class="error-banner" role="alert">
          <span>{{ err }}</span>
          <button
            type="button"
            class="error-dismiss"
            [attr.aria-label]="'common.close' | t"
            (click)="authStore.clearError()"
          >
            <span class="ms-icon sm" aria-hidden="true">close</span>
          </button>
        </div>
      }

      <section class="panel">
        <div class="panel-head">
          <h3>{{ 'profile.preferences' | t }}</h3>
          <button type="button" class="pill-btn" (click)="i18n.toggleLocale()">
            {{ 'common.language' | t }}: {{ i18n.locale() === 'en' ? 'English' : '繁體中文' }}
          </button>
        </div>

        <div class="pref-form">
          <div class="field">
            <span>{{ 'theme.label' | t }}</span>
            <div
              class="theme-seg-group"
              role="group"
              [attr.aria-label]="'theme.groupAria' | t"
              (keydown)="onThemeGroupKeydown($event)"
            >
              @for (opt of themeOptions; track opt.value) {
                <button
                  type="button"
                  class="theme-seg-btn"
                  [class.active]="theme.preference() === opt.value"
                  [attr.aria-pressed]="theme.preference() === opt.value"
                  (click)="theme.setPreference(opt.value)"
                >
                  <span class="ms-icon sm" aria-hidden="true">{{ opt.icon }}</span>
                  <span>{{ opt.labelKey | t }}</span>
                </button>
              }
            </div>
            <small class="field-hint">{{ 'theme.hint' | t }}</small>
          </div>

          <div class="field">
            <span>{{ 'profile.homeCountry' | t }}</span>
            <app-country-picker
              [selectedCodes]="[homeCountry()]"
              [multiple]="false"
              (selectionChange)="onHomeCountryChange($event[0])"
            />
            <small class="field-hint">{{ 'profile.homeCountryHint' | t }}</small>
          </div>

          <div class="field">
            <span>{{ 'profile.homeCurrency' | t }}</span>
            <app-select
              name="homeCurrency"
              [ariaLabel]="'profile.homeCurrency' | t"
              [options]="currencySelectOptions()"
              [value]="homeCurrency()"
              (valueChange)="onHomeCurrencyChange($event)"
            />
          </div>
        </div>
      </section>

      <section class="panel">
        <h3>{{ 'profile.aiConnectTitle' | t }}</h3>
        <p class="hint">{{ 'profile.aiConnectSubtitle' | t }}</p>

        <div class="mcp-block">
          <div class="ai-tabs" role="tablist" (keydown)="onTablistKeydown($event)">
            <button
              type="button"
              role="tab"
              class="ai-tab"
              [class.active]="aiSurfaceTab() === 'mcp'"
              [attr.aria-selected]="aiSurfaceTab() === 'mcp'"
              [attr.tabindex]="aiSurfaceTab() === 'mcp' ? 0 : -1"
              (click)="aiSurfaceTab.set('mcp')"
            >
              {{ 'profile.aiTabMcp' | t }}
            </button>
            <button
              type="button"
              role="tab"
              class="ai-tab"
              [class.active]="aiSurfaceTab() === 'chatgpt'"
              [attr.aria-selected]="aiSurfaceTab() === 'chatgpt'"
              [attr.tabindex]="aiSurfaceTab() === 'chatgpt' ? 0 : -1"
              (click)="aiSurfaceTab.set('chatgpt')"
            >
              {{ 'profile.aiTabChatgpt' | t }}
            </button>
          </div>

          @if (aiSurfaceTab() === 'mcp') {
            <p class="ai-support-line">{{ 'profile.aiMcpSupported' | t }}</p>

            <div class="connect-row">
              <div class="connect-info">
                <span class="connect-label">{{ 'profile.aiMcpLabel' | t }}</span>
                <code class="connect-url">{{ mcpEndpoint }}</code>
              </div>
              <button
                type="button"
                class="copy-inline-btn"
                (click)="copySnippet('mcp', mcpEndpoint)"
              >
                {{ copiedKey() === 'mcp' ? ('common.copied' | t) : ('common.copy' | t) }}
              </button>
            </div>

            <div class="ai-actions-row">
              <button
                type="button"
                class="ai-action-btn primary"
                (click)="copySnippet('mcpJson', mcpConfigSnippet())"
              >
                {{ copiedKey() === 'mcpJson' ? ('common.copied' | t) : ('profile.aiCopyMcpJson' | t) }}
              </button>
              <button
                type="button"
                class="ai-action-btn"
                (click)="copySnippet('prompt', quickStartPrompt())"
              >
                {{ copiedKey() === 'prompt' ? ('common.copied' | t) : ('profile.aiCopyPrompt' | t) }}
              </button>
            </div>
          } @else {
            <div class="connect-row">
              <div class="connect-info">
                <span class="connect-label">{{ 'profile.aiOpenApiLabel' | t }}</span>
                <code class="connect-url">{{ gptOpenApiUrl }}</code>
              </div>
              <button
                type="button"
                class="copy-inline-btn"
                (click)="copySnippet('openapi', gptOpenApiUrl)"
              >
                {{ copiedKey() === 'openapi' ? ('common.copied' | t) : ('common.copy' | t) }}
              </button>
            </div>

            <ol class="ai-steps">
              <li>{{ 'profile.aiChatgptStep1' | t }}</li>
              <li>{{ 'profile.aiChatgptStep2' | t }}</li>
            </ol>

            <div class="ai-actions-row">
              <button
                type="button"
                class="ai-action-btn primary"
                (click)="copySnippet('gptPrompt', customGptInstructions())"
              >
                {{ copiedKey() === 'gptPrompt' ? ('common.copied' | t) : ('profile.aiCopyGptPrompt' | t) }}
              </button>
            </div>
          }

          <p class="ai-footnote">{{ 'profile.aiWebLimitNote' | t }}</p>
        </div>

        <div class="mcp-divider"></div>

        <div class="tokens-subpanel">
          <div class="subpanel-head">
            <h4 class="mcp-subhead">{{ 'profile.tokensTitle' | t }}</h4>
            @if (activeTokens().length > 0) {
              <span class="token-count tabular-nums">{{ activeTokens().length }}</span>
            }
          </div>
          <p class="subpanel-hint">{{ 'profile.tokensHint' | t }}</p>

          <form class="token-form" (submit)="$event.preventDefault(); generateToken()" novalidate>
            <label class="sr-only" for="new-token-name">
              {{ 'profile.tokenNameLabel' | t }}
            </label>
            <input
              id="new-token-name"
              type="text"
              [class.has-error]="tokenNameError()"
              [value]="newTokenName()"
              (input)="newTokenName.set(readInputValue($event)); tokenNameError.set(false)"
              name="newTokenName"
              [attr.aria-label]="'profile.tokenNameLabel' | t"
              [placeholder]="'profile.tokenNamePlaceholder' | t"
            />
            <button type="submit" class="btn-primary" [disabled]="generatingToken()">
              {{ 'profile.tokenGenerate' | t }}
            </button>
          </form>
          @if (tokenNameError()) {
            <p class="err-msg">{{ 'profile.tokenNameRequired' | t }}</p>
          }
          @if (tokenApiError()) {
            <p class="err-msg">{{ tokenApiError() }}</p>
          }

          @if (authStore.lastCreatedToken(); as created) {
            <div class="created-box">
              <p class="warn-text">{{ 'profile.tokenOnceWarning' | t }}</p>
              <div class="token-secret-row">
                <code>{{ created.plaintext_token }}</code>
                <button
                  type="button"
                  class="copy-inline-btn"
                  (click)="copyToken(created.plaintext_token)"
                >
                  {{ copied() ? ('common.copied' | t) : ('common.copy' | t) }}
                </button>
              </div>
            </div>
          }

          @if (activeTokens().length > 0) {
            <div class="token-list">
              @for (tok of activeTokens(); track tok.id) {
                <div class="token-row">
                  <div class="token-info">
                    <strong>{{ tok.name }}</strong>
                    <p class="token-meta tabular-nums">
                      {{ tok.token_prefix }}… · {{ tok.created_at.slice(0, 10) }}
                    </p>
                  </div>
                  <button
                    type="button"
                    class="pill-btn danger"
                    (click)="pendingRevokeToken.set({ id: tok.id, name: tok.name })"
                  >
                    {{ 'share.revoke' | t }}
                  </button>
                </div>
              }
            </div>
          }
        </div>
      </section>

      <app-confirm-modal
        [open]="pendingRevokeToken() !== null"
        [title]="'confirm.revokeTokenTitle' | t"
        [message]="
          pendingRevokeToken()
            ? ('confirm.revokeTokenBody' | t: { name: pendingRevokeToken()!.name })
            : ''
        "
        [confirmLabel]="'share.revoke' | t"
        [busy]="revokingToken()"
        (confirmed)="executeRevokeToken()"
        (cancelled)="pendingRevokeToken.set(null)"
      />
    </div>
  `,
  styles: `
    .page {
      max-width: 720px;
      margin: 0 auto;
      padding: var(--space-4) var(--space-3) calc(var(--nav-bottom-height) + var(--space-6));
      display: flex;
      flex-direction: column;
      gap: var(--space-4);
    }
    .page-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-3);
    }
    .page-title {
      margin: 0;
      font-size: 1.25rem;
      font-weight: 600;
      color: var(--color-heading);
    }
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
      margin-bottom: var(--space-4);
    }
    .panel h3 {
      margin: 0 0 8px;
      font-size: 1rem;
      color: var(--color-heading);
    }
    .hint {
      margin: 0 0 var(--space-3);
      font-size: 0.8rem;
      line-height: 1.45;
      color: var(--color-text-secondary);
    }
    .pref-form {
      display: flex;
      flex-direction: column;
      gap: var(--space-4);
    }
    .field {
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-size: 0.8125rem;
      font-weight: 600;
      color: var(--color-text-secondary);
    }
    .field-hint {
      font-size: 0.75rem;
      font-weight: 400;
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
    }
    .pill-btn.danger {
      border-color: rgba(217, 107, 82, 0.45);
      background: var(--color-danger-soft);
      color: var(--color-danger);
    }
    .pill-btn.danger:hover {
      background: var(--color-danger);
      border-color: var(--color-danger);
      color: var(--color-on-danger);
    }
    .theme-seg-group {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 4px;
      padding: 3px;
      border-radius: var(--radius-sm);
      background: var(--color-surface-muted);
      border: 1px solid var(--color-border);
    }
    .theme-seg-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      height: 34px;
      padding: 0 10px;
      border: 0;
      border-radius: var(--radius-xs);
      background: transparent;
      color: var(--color-text-secondary);
      font: inherit;
      font-size: 0.8125rem;
      font-weight: 500;
      cursor: pointer;
      transition: background-color 140ms ease, color 140ms ease;
    }
    .theme-seg-btn .ms-icon {
      font-size: 17px;
    }
    @media (hover: hover) {
      .theme-seg-btn:hover:not(.active) {
        background: var(--color-hover-wash);
        color: var(--color-heading);
      }
    }
    .theme-seg-btn.active {
      background: var(--color-surface);
      color: var(--color-heading);
      font-weight: 600;
      box-shadow: var(--shadow-thumb);
    }
    .theme-seg-btn:focus-visible {
      outline: 2px solid var(--color-accent);
      outline-offset: 2px;
    }
    .token-form input.has-error {
      border-color: var(--color-danger);
      background: var(--color-danger-soft);
    }
    .err-msg {
      margin: -8px 0 var(--space-3);
      font-size: 0.78rem;
      font-weight: 600;
      color: var(--color-danger);
    }
    .token-form {
      display: flex;
      flex-wrap: nowrap;
      align-items: stretch;
      gap: 8px;
      margin-bottom: var(--space-4);
    }
    .token-form input {
      flex: 1 1 0;
      min-width: 0;
      height: 40px;
      padding: 9px 11px;
      border: 1px solid var(--color-border);
      border-radius: var(--radius-sm);
      background-color: var(--color-surface);
      color: var(--color-text-primary);
      font: inherit;
      /* Prevent iOS Safari auto-zoom on <16px inputs; desktop scales down at 640px. */
      font-size: 1rem;
    }
    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    }
    .pill-btn:focus-visible,
    .ai-tab:focus-visible,
    .copy-inline-btn:focus-visible,
    .ai-action-btn:focus-visible {
      outline: 2px solid var(--color-accent);
      outline-offset: 2px;
    }
    .token-form .btn-primary {
      flex-shrink: 0;
      height: 40px;
      padding: 0 14px;
      border-radius: var(--radius-sm);
      white-space: nowrap;
    }
    .created-box {
      padding: var(--space-3);
      margin-bottom: var(--space-4);
      border-radius: var(--radius-sm);
      background: var(--color-accent-soft);
      border: 1px solid var(--color-accent);
    }
    .warn-text {
      margin: 0 0 6px;
      font-size: 0.8125rem;
      font-weight: 600;
      color: var(--color-heading);
    }
    .token-secret-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .token-secret-row code {
      padding: 4px 8px;
      border-radius: var(--radius-xs);
      border: 1px solid var(--color-border);
      background: var(--color-surface-alt);
      color: var(--color-heading);
      font-family: var(--font-mono);
      font-size: 0.75rem;
      word-break: break-all;
    }
    .token-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .token-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-3);
      padding: 9px 12px;
      border-radius: var(--radius-sm);
      border: 1px solid var(--color-border);
      background: var(--color-bg);
    }
    .token-info {
      min-width: 0;
    }
    .token-info strong {
      font-size: 0.85rem;
      color: var(--color-text-primary);
    }
    .token-meta {
      margin: 2px 0 0;
      font-size: 0.74rem;
      color: var(--color-text-muted);
    }
    .mcp-divider {
      height: 1px;
      background: var(--color-border);
      margin: var(--space-5) 0 var(--space-4);
    }
    .tokens-subpanel {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .tokens-subpanel .token-form,
    .tokens-subpanel .created-box {
      margin-bottom: 0;
    }
    .subpanel-head {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .token-count {
      padding: 1px 7px;
      border-radius: var(--radius-xs);
      background: var(--color-accent-soft);
      border: 1px solid var(--color-accent-border);
      color: var(--color-accent-ink);
      font-size: 0.72rem;
      font-weight: 600;
    }
    .subpanel-hint {
      margin: -4px 0 2px;
      font-size: 0.8rem;
      color: var(--color-text-secondary);
      line-height: 1.45;
    }
    .mcp-block {
      display: flex;
      flex-direction: column;
      align-items: stretch;
      gap: 12px;
    }
    .mcp-subhead {
      margin: 0;
      font-size: 0.9rem;
      font-weight: 600;
      color: var(--color-heading);
    }
    .ai-tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      border-bottom: 1px solid var(--color-border);
    }
    .ai-tab {
      padding: 6px 10px;
      margin-bottom: -1px;
      border: none;
      border-bottom: 2px solid transparent;
      border-radius: var(--radius-xs) var(--radius-xs) 0 0;
      background: transparent;
      color: var(--color-text-secondary);
      font: inherit;
      font-size: 0.78rem;
      font-weight: 600;
      white-space: nowrap;
      flex-shrink: 0;
      cursor: pointer;
      transition: color 140ms ease, border-color 140ms ease;
    }
    .ai-tab:hover:not(.active) {
      color: var(--color-heading);
    }
    .ai-tab.active {
      color: var(--color-heading);
      border-bottom-color: var(--color-accent);
    }
    .ai-support-line {
      margin: 0;
      font-size: 0.75rem;
      color: var(--color-text-secondary);
      line-height: 1.45;
    }
    .connect-row {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 12px;
      border-radius: var(--radius-sm);
      background: var(--color-surface-alt);
      border: 1px solid var(--color-border);
    }
    .connect-info {
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-width: 0;
    }
    .connect-label {
      font-size: 0.72rem;
      font-weight: 600;
      color: var(--color-text-secondary);
    }
    .connect-url {
      font-family: var(--font-mono);
      font-size: 0.78rem;
      color: var(--color-heading);
      word-break: break-all;
    }
    .copy-inline-btn {
      padding: 5px 10px;
      border: 1px solid var(--color-border);
      border-radius: var(--radius-xs);
      background: var(--color-surface);
      color: var(--color-heading);
      font: inherit;
      font-size: 0.75rem;
      font-weight: 600;
      cursor: pointer;
      flex-shrink: 0;
    }
    .copy-inline-btn:hover {
      border-color: var(--color-border-strong);
      background: var(--color-hover-wash);
    }
    .ai-steps {
      margin: 0;
      padding-left: 18px;
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 0.76rem;
      line-height: 1.45;
      color: var(--color-text-secondary);
    }
    .ai-actions-row {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .ai-action-btn {
      padding: 6px 10px;
      border: 1px solid var(--color-border-strong);
      border-radius: var(--radius-sm);
      background: var(--color-surface);
      color: var(--color-heading);
      font: inherit;
      font-size: 0.75rem;
      font-weight: 600;
      cursor: pointer;
      transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
    }
    .ai-action-btn:hover {
      border-color: var(--color-border-strong);
      background: var(--color-hover-wash);
    }
    .ai-action-btn.primary {
      border-color: var(--color-accent-border);
      background: var(--color-accent-soft);
      color: var(--color-accent-ink);
    }
    .ai-action-btn.primary:hover {
      border-color: var(--color-accent);
      background: var(--color-accent);
      color: var(--color-text-on-primary);
    }
    .ai-footnote {
      margin: 2px 0 0;
      padding-top: 10px;
      border-top: 1px solid var(--color-border-soft);
      font-size: 0.72rem;
      line-height: 1.45;
      color: var(--color-text-muted);
    }
    @media (min-width: 640px) {
      .token-form input {
        font-size: 0.875rem;
      }
      .page {
        padding: var(--space-5) var(--space-4) calc(var(--nav-bottom-height) + var(--space-6));
        gap: var(--space-5);
      }
      .page-title {
        font-size: 1.375rem;
      }
      .panel {
        padding: var(--space-5);
      }
      .hint {
        margin-bottom: var(--space-4);
        font-size: 0.85rem;
      }
      .ai-tab {
        padding: 7px 12px;
        font-size: 0.8125rem;
      }
      .ai-support-line,
      .ai-steps {
        font-size: 0.8rem;
      }
      .ai-action-btn {
        padding: 7px 13px;
        font-size: 0.79rem;
      }
      .ai-footnote {
        font-size: 0.75rem;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .theme-seg-btn,
      .ai-tab,
      .ai-action-btn {
        transition: none;
      }
    }
  `,
})
export class ProfilePageComponent implements OnInit {
  protected readonly authStore = inject(AuthStore);
  protected readonly session = inject(AuthSessionService);
  protected readonly i18n = inject(I18nService);
  protected readonly theme = inject(ThemeService);
  private readonly sessionCleanup = inject(SessionCleanupService);
  protected readonly themeOptions: ReadonlyArray<{
    value: ThemePreference;
    icon: string;
    labelKey: 'theme.light' | 'theme.dark' | 'theme.system';
  }> = [
    { value: 'light', icon: 'light_mode', labelKey: 'theme.light' },
    { value: 'dark', icon: 'dark_mode', labelKey: 'theme.dark' },
    { value: 'system', icon: 'contrast', labelKey: 'theme.system' },
  ];
  protected readonly currencies = SUPPORTED_CURRENCIES;
  protected readonly currencySelectOptions = computed<readonly SelectOption[]>(() => {
    const isZh = this.i18n.locale() === 'zh-TW';
    return this.currencies.map((cur) => ({
      value: cur.code,
      label: isZh ? cur.labelZh : cur.labelEn,
    }));
  });
  protected readonly readInputValue = readInputValue;

  protected readonly homeCountry = linkedSignal(
    () => this.authStore.profile()?.home_country_code ?? 'TW',
  );
  protected readonly homeCurrency = linkedSignal(
    () => this.authStore.profile()?.home_currency ?? 'TWD',
  );
  protected readonly newTokenName = signal('');
  protected readonly copied = signal(false);
  protected readonly copiedKey = signal<string | null>(null);
  protected readonly pendingRevokeToken = signal<{ id: string; name: string } | null>(null);
  protected readonly revokingToken = signal(false);
  protected readonly tokenNameError = signal(false);
  protected readonly tokenApiError = signal<string | null>(null);
  protected readonly generatingToken = signal(false);
  protected readonly aiSurfaceTab = signal<'mcp' | 'chatgpt'>('mcp');

  private readonly apiOrigin =
    getApiBaseUrl() || (typeof window !== 'undefined' ? window.location.origin : '');
  protected readonly mcpEndpoint = `${this.apiOrigin}/mcp`;
  protected readonly llmsTxtUrl = `${this.apiOrigin}/llms.txt`;
  protected readonly gptOpenApiUrl = `${this.apiOrigin}/gpt-openapi.json`;

  protected readonly activeTokens = computed(() =>
    this.authStore.tokens().filter((tok) => !tok.revoked_at),
  );

  async ngOnInit(): Promise<void> {
    await Promise.all([this.authStore.loadProfile(), this.authStore.loadTokens()]);
  }

  protected onTablistKeydown(event: KeyboardEvent): void {
    handleTablistKeydown(event, event.currentTarget as HTMLElement);
  }

  protected onThemeGroupKeydown(event: KeyboardEvent): void {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
      return;
    }
    const group = event.currentTarget as HTMLElement | null;
    if (!group) {
      return;
    }
    const buttons = Array.from(group.querySelectorAll<HTMLButtonElement>('button:not([disabled])'));
    if (buttons.length === 0) {
      return;
    }
    const active = group.ownerDocument?.activeElement as HTMLButtonElement | null;
    const currentIndex = active ? buttons.indexOf(active) : -1;
    const delta = event.key === 'ArrowRight' ? 1 : -1;
    const nextIndex =
      currentIndex < 0 ? 0 : (currentIndex + delta + buttons.length) % buttons.length;
    event.preventDefault();
    buttons[nextIndex]?.focus();
  }

  protected async executeRevokeToken(): Promise<void> {
    const target = this.pendingRevokeToken();
    if (!target) {
      return;
    }
    this.revokingToken.set(true);
    try {
      await this.authStore.revokeToken(target.id);
      this.pendingRevokeToken.set(null);
    } catch {
      // Error state is recorded on AuthStore and shown in the error banner.
      this.pendingRevokeToken.set(null);
    } finally {
      this.revokingToken.set(false);
    }
  }

  protected async onHomeCountryChange(code: string | undefined): Promise<void> {
    if (!code || code === this.homeCountry()) {
      return;
    }
    const previous = this.homeCountry();
    this.homeCountry.set(code);
    try {
      await this.authStore.updateProfile({ home_country_code: code });
    } catch {
      // Error state is recorded on AuthStore and shown in the error banner.
      this.homeCountry.set(this.authStore.profile()?.home_country_code ?? previous);
    }
  }

  protected async onHomeCurrencyChange(currency: string): Promise<void> {
    if (!currency || currency === this.homeCurrency()) {
      return;
    }
    const previous = this.homeCurrency();
    this.homeCurrency.set(currency);
    try {
      await this.authStore.updateProfile({ home_currency: currency });
    } catch {
      // Error state is recorded on AuthStore and shown in the error banner.
      this.homeCurrency.set(this.authStore.profile()?.home_currency ?? previous);
    }
  }

  protected async generateToken(): Promise<void> {
    this.tokenApiError.set(null);
    const tokenName = this.newTokenName().trim();
    if (!tokenName) {
      this.tokenNameError.set(true);
      return;
    }
    this.generatingToken.set(true);
    try {
      await this.authStore.createToken(tokenName);
      this.newTokenName.set('');
    } catch {
      this.tokenApiError.set(this.i18n.t('profile.tokenCreateError'));
    } finally {
      this.generatingToken.set(false);
    }
  }

  protected async copyToken(plaintext: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(plaintext);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), SHARE_COPY_FEEDBACK_DURATION_MS);
    } catch {
      // Clipboard may be unavailable in non-HTTPS contexts.
    }
  }

  protected quickStartPrompt(): string {
    return (
      `Please read the Tripilot API & MCP guide at ${this.llmsTxtUrl} ` +
      `(Remote MCP endpoint: ${this.mcpEndpoint}). ` +
      `I will provide my Personal API Token (tp_pat_...) so you can help me plan and update my trips.`
    );
  }

  protected mcpConfigSnippet(): string {
    const token = this.authStore.lastCreatedToken()?.plaintext_token ?? '<YOUR_TRIPILOT_TOKEN>';
    return JSON.stringify(
      {
        mcpServers: {
          tripilot: {
            url: this.mcpEndpoint,
            headers: {
              Authorization: `Bearer ${token}`,
            },
          },
        },
      },
      null,
      2,
    );
  }

  protected customGptInstructions(): string {
    return [
      "You are the user's Tripilot travel planner.",
      '1. Call search_places or resolve_place_url before adding STAY, SPOT, FOOD, or RESERVED_TRANSIT items so map coordinates render.',
      '2. For non-English destinations (e.g. Japan, Korea, Europe), set details.local_name to the native venue name for taxi copy.',
      '3. When logging expenses, omit exchange_rate unless overriding so Tripilot resolves the live FX rate automatically.',
      '4. Keep Day Themes (TripDay.title) concise and scannable.',
    ].join('\n');
  }

  protected async copySnippet(key: string, text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.copiedKey.set(key);
      setTimeout(() => {
        if (this.copiedKey() === key) {
          this.copiedKey.set(null);
        }
      }, SHARE_COPY_FEEDBACK_DURATION_MS);
    } catch {
      // Clipboard may be unavailable in non-HTTPS contexts.
    }
  }

  protected async signOut(): Promise<void> {
    await this.sessionCleanup.signOutAndRedirect();
  }
}
