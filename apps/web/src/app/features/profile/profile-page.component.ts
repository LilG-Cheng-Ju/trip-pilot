import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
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
import { ApiTokenItem } from '../../core/models/tripilot.models';
import {
  NavigationPreferenceService,
  SUPPORTED_REGIONAL_MAPS,
} from '../../core/services/navigation-preference.service';
import { ThemePreference, ThemeService } from '../../core/services/theme.service';
import { AppConfirmModalComponent } from '../../shared/confirm-modal.component';
import { AppCountryPickerComponent } from '../../shared/country-picker.component';
import { AppModalComponent } from '../../shared/modal.component';
import { AppSelectComponent, SelectOption } from '../../shared/select-input.component';
import { AuthStore } from '../../state/auth.store';
import {
  CopySnippetEvent,
  ProfileApiTokensPanelComponent,
} from './profile-api-tokens-panel.component';
import { ProfileOAuthGrantsPanelComponent } from './profile-oauth-grants-panel.component';

function isTokenActive(token: ApiTokenItem, nowMs: number): boolean {
  if (token.revoked_at) {
    return false;
  }
  if (!token.expires_at) {
    return true;
  }
  const hasExplicitTz = /(?:Z|[+-]\d{2}:\d{2})$/i.test(token.expires_at);
  const expiresMs = Date.parse(hasExplicitTz ? token.expires_at : `${token.expires_at}Z`);
  return !Number.isNaN(expiresMs) && expiresMs > nowMs;
}

/** User travel preferences (searchable country & currency dropdowns), Connected AI Apps, and PAT manager. */
@Component({
  selector: 'app-profile-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    AppModalComponent,
    AppSelectComponent,
    AppCountryPickerComponent,
    AppConfirmModalComponent,
    ProfileApiTokensPanelComponent,
    ProfileOAuthGrantsPanelComponent,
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

          <div class="field">
            <span>{{ 'profile.localNavMapLabel' | t }}</span>
            <div
              class="theme-seg-group seg-two-col"
              role="group"
              [attr.aria-label]="'profile.localNavMapGroupAria' | t"
              (keydown)="onThemeGroupKeydown($event)"
            >
              @for (opt of navMapOptions; track opt.value) {
                <button
                  type="button"
                  class="theme-seg-btn"
                  [class.active]="navPref.useLocalMapApp() === opt.value"
                  [attr.aria-pressed]="navPref.useLocalMapApp() === opt.value"
                  (click)="navPref.setUseLocalMapApp(opt.value)"
                >
                  <span class="ms-icon sm" aria-hidden="true">{{ opt.icon }}</span>
                  <span>{{ opt.labelKey | t }}</span>
                </button>
              }
            </div>
            <small class="field-hint nav-hint-line">
              <span>{{ 'profile.localNavMapHint' | t }}</span>
              <button
                type="button"
                class="hint-link-btn"
                (click)="regionalMapsModalOpen.set(true)"
              >
                {{ 'profile.localNavMapSupportedLink' | t }}
              </button>
            </small>
          </div>
        </div>
      </section>

      <app-modal
        [open]="regionalMapsModalOpen()"
        [title]="'profile.regionalMap.modalTitle' | t"
        (closed)="regionalMapsModalOpen.set(false)"
      >
        <div class="regional-modal-body">
          <p class="regional-intro">{{ 'profile.regionalMap.intro' | t }}</p>
          <ul class="regional-list">
            @for (entry of supportedRegionalMaps; track entry.countryCode) {
              <li class="regional-row">
                <div class="regional-row-head">
                  <span class="regional-country">
                    <span>{{ entry.countryKey | t }}</span>
                    <span class="regional-code font-mono">{{ entry.countryCode }}</span>
                  </span>
                  <span class="regional-app">{{ entry.appName }}</span>
                </div>
                <p class="regional-desc">{{ entry.descKey | t }}</p>
              </li>
            }
          </ul>
          <p class="regional-feedback">{{ 'profile.regionalMap.feedback' | t }}</p>
        </div>
      </app-modal>

      <app-profile-api-tokens-panel
        [mcpEndpoint]="mcpEndpoint"
        [llmsTxtUrl]="llmsTxtUrl"
        [gptOpenApiUrl]="gptOpenApiUrl"
        [activeTokens]="activeTokens()"
        [lastCreatedToken]="authStore.lastCreatedToken()"
        [generatingToken]="generatingToken()"
        [tokenApiError]="tokenApiError()"
        [tokenCreatedSeq]="tokenCreatedSeq()"
        [copied]="copied()"
        [copiedKey]="copiedKey()"
        (tokenCreateRequested)="generateToken($event)"
        (tokenRevokeRequested)="pendingRevokeToken.set($event)"
        (tokenCopyRequested)="copyToken($event)"
        (snippetCopyRequested)="copySnippet($event)"
      >
        <app-profile-oauth-grants-panel mcp-grants [embedded]="true" />
      </app-profile-api-tokens-panel>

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
      white-space: nowrap;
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
    .theme-seg-group.seg-two-col {
      grid-template-columns: repeat(2, 1fr);
    }
    .theme-seg-btn:focus-visible,
    .pill-btn:focus-visible,
    .hint-link-btn:focus-visible {
      outline: 2px solid var(--color-focus-ring);
      outline-offset: 2px;
    }
    .nav-hint-line {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 2px 6px;
    }
    .hint-link-btn {
      border: 0;
      padding: 0;
      background: transparent;
      color: var(--color-accent-ink);
      font: inherit;
      font-weight: 600;
      text-decoration: underline;
      text-underline-offset: 2px;
      cursor: pointer;
    }
    @media (hover: hover) {
      .hint-link-btn:hover {
        color: var(--color-heading);
      }
    }
    .regional-modal-body {
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
    }
    .regional-intro {
      margin: 0;
      font-size: 0.84rem;
      line-height: 1.55;
      color: var(--color-text-secondary);
    }
    .regional-list {
      margin: 0;
      padding: 0;
      list-style: none;
      border-top: 1px solid var(--color-border);
    }
    .regional-row {
      padding: var(--space-3) 0;
      border-bottom: 1px solid var(--color-border-soft);
    }
    .regional-row-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--space-2);
      margin-bottom: 4px;
    }
    .regional-country {
      display: inline-flex;
      align-items: baseline;
      gap: 6px;
      font-size: 0.9rem;
      font-weight: 600;
      color: var(--color-heading);
    }
    .regional-code {
      font-size: 0.72rem;
      font-weight: 500;
      color: var(--color-text-muted);
    }
    .regional-app {
      font-size: 0.84rem;
      font-weight: 600;
      color: var(--color-accent-ink);
    }
    .regional-desc {
      margin: 0;
      font-size: 0.8rem;
      line-height: 1.5;
      color: var(--color-text-secondary);
    }
    .regional-feedback {
      margin: 0;
      font-size: 0.78rem;
      line-height: 1.5;
      color: var(--color-text-muted);
    }
    @media (min-width: 640px) {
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
    }
    @media (prefers-reduced-motion: reduce) {
      .theme-seg-btn {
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
  protected readonly navPref = inject(NavigationPreferenceService);
  private readonly sessionCleanup = inject(SessionCleanupService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly supportedRegionalMaps = SUPPORTED_REGIONAL_MAPS;
  protected readonly regionalMapsModalOpen = signal(false);
  protected readonly navMapOptions: ReadonlyArray<{
    value: boolean;
    icon: string;
    labelKey: 'profile.localNavMapAuto' | 'profile.localNavMapGoogle';
  }> = [
    { value: true, icon: 'explore', labelKey: 'profile.localNavMapAuto' },
    { value: false, icon: 'map', labelKey: 'profile.localNavMapGoogle' },
  ];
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
  protected readonly homeCountry = linkedSignal(
    () => this.authStore.profile()?.home_country_code ?? 'TW',
  );
  protected readonly homeCurrency = linkedSignal(
    () => this.authStore.profile()?.home_currency ?? 'TWD',
  );
  protected readonly tokenCreatedSeq = signal(0);
  protected readonly copied = signal(false);
  protected readonly copiedKey = signal<string | null>(null);
  protected readonly pendingRevokeToken = signal<{ id: string; name: string } | null>(null);
  protected readonly revokingToken = signal(false);
  protected readonly tokenApiError = signal<string | null>(null);
  protected readonly generatingToken = signal(false);

  private readonly apiOrigin =
    getApiBaseUrl() || (typeof window !== 'undefined' ? window.location.origin : '');
  protected readonly mcpEndpoint = `${this.apiOrigin}/mcp`;
  protected readonly llmsTxtUrl = `${this.apiOrigin}/llms.txt`;
  protected readonly gptOpenApiUrl = `${this.apiOrigin}/gpt-openapi.json`;

  protected readonly activeTokens = computed(() => {
    const nowMs = Date.now();
    return this.authStore.tokens().filter((tok) => isTokenActive(tok, nowMs));
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.authStore.clearLastCreatedToken();
    });
  }

  async ngOnInit(): Promise<void> {
    await Promise.all([this.authStore.loadProfile(), this.authStore.loadTokens()]);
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

  protected async generateToken(tokenName: string): Promise<void> {
    this.tokenApiError.set(null);
    const trimmed = tokenName.trim();
    if (!trimmed) {
      return;
    }
    this.generatingToken.set(true);
    try {
      await this.authStore.createToken(trimmed);
      this.tokenCreatedSeq.update((n) => n + 1);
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

  protected async copySnippet(event: CopySnippetEvent): Promise<void> {
    try {
      await navigator.clipboard.writeText(event.text);
      this.copiedKey.set(event.key);
      setTimeout(() => {
        if (this.copiedKey() === event.key) {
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
