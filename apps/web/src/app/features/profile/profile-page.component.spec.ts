import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';

import { TripilotApiService } from '../../core/api/tripilot-api.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { ApiTokenCreated, ApiTokenItem, UserProfile } from '../../core/models/tripilot.models';
import {
  LOCAL_NAV_MAP_STORAGE_KEY,
  NavigationPreferenceService,
} from '../../core/services/navigation-preference.service';
import { ThemeService } from '../../core/services/theme.service';
import { AuthStore } from '../../state/auth.store';
import { ProfilePageComponent } from './profile-page.component';

describe('ProfilePageComponent', () => {
  const profile: UserProfile = {
    id: 'u-1',
    email: 'traveler@example.com',
    display_name: 'Traveler',
    role: 'FRIEND',
    is_active: true,
    last_login_at: '2026-11-27T00:00:00Z',
    home_country_code: 'TW',
    home_currency: 'TWD',
    created_at: '2026-11-01T00:00:00Z',
  };

  const activeToken: ApiTokenItem = {
    id: 'tok-1',
    name: 'Gemini CLI',
    token_prefix: 'tp_pat_abc',
    scopes: ['trips:read', 'trips:write'],
    last_used_at: null,
    expires_at: null,
    revoked_at: null,
    created_at: '2026-11-20T00:00:00Z',
  };

  let writeTextMock: ReturnType<typeof vi.fn>;
  let tokensResponse: ApiTokenItem[];
  let updateMeSpy: ReturnType<typeof vi.fn>;
  let createTokenSpy: ReturnType<typeof vi.fn>;
  let revokeTokenSpy: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    tokensResponse = [activeToken];
    writeTextMock = vi.fn(async () => undefined);
    updateMeSpy = vi.fn(
      async (payload: Partial<Pick<UserProfile, 'home_country_code' | 'home_currency'>>) => ({
        ...profile,
        ...payload,
      }),
    );
    createTokenSpy = vi.fn(
      async (name: string): Promise<ApiTokenCreated> => ({
        id: 'tok-created-1',
        name,
        token_prefix: 'tp_pat_newtok1',
        scopes: ['trips:read', 'trips:write'],
        last_used_at: null,
        expires_at: null,
        revoked_at: null,
        created_at: '2026-12-01T00:00:00Z',
        plaintext_token: 'tp_pat_newtok1_secret_value',
      }),
    );
    revokeTokenSpy = vi.fn(async (tokenId: string): Promise<void> => {
      tokensResponse = tokensResponse.map((tok) =>
        tok.id === tokenId ? { ...tok, revoked_at: '2026-12-02T00:00:00Z' } : tok,
      );
    });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    await TestBed.configureTestingModule({
      imports: [ProfilePageComponent],
      providers: [
        provideRouter([]),
        {
          provide: TripilotApiService,
          useValue: {
            getMe: async () => profile,
            updateMe: updateMeSpy,
            listTokens: async () => tokensResponse,
            createToken: createTokenSpy,
            revokeToken: revokeTokenSpy,
            listOAuthGrants: async () => [],
            revokeOAuthGrant: async () => undefined,
          },
        },
      ],
    }).compileComponents();

    TestBed.inject(I18nService).setLocale('en');
    TestBed.inject(AuthStore).reset();
  });

  it('shows MCP Server platform guides cleanly without PAT clutter and isolates Access Tokens & OpenAPI in the second tab', async () => {
    tokensResponse = [];
    const fixture = TestBed.createComponent(ProfilePageComponent);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('h1.page-title')?.textContent?.trim()).toBe('Settings');

    const panelHeadings = Array.from(host.querySelectorAll('.panel h3')).map((el) =>
      el.textContent?.trim(),
    );
    expect(panelHeadings).toContain('AI Connections');
    expect(panelHeadings).toContain('Active Connections');

    // Default MCP Server tab shows single /mcp URL and hides PAT form clutter.
    const tabs = Array.from(host.querySelectorAll('.ai-tabs .ai-tab')) as HTMLButtonElement[];
    expect(tabs).toHaveLength(2);
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(host.querySelector('.connect-url')?.textContent?.trim()).toContain('/mcp');
    expect(host.querySelector('input#new-token-name')).toBeNull();

    // Platform switcher: Gemini -> ChatGPT -> Claude -> CLI / Desktop.
    const platformTabs = Array.from(
      host.querySelectorAll('.platform-tabs .platform-tab'),
    ) as HTMLButtonElement[];
    expect(platformTabs).toHaveLength(4);
    expect(platformTabs[0].getAttribute('aria-selected')).toBe('true');
    const geminiLink = host.querySelector('.inline-ext-link') as HTMLAnchorElement;
    expect(geminiLink.href).toBe('https://gemini.google.com/customize/connectors');
    expect(geminiLink.rel).toContain('noopener');

    platformTabs[1].click();
    fixture.detectChanges();
    expect((host.querySelector('.inline-ext-link') as HTMLAnchorElement).href).toBe(
      'https://chatgpt.com/plugins',
    );

    platformTabs[2].click();
    fixture.detectChanges();
    expect((host.querySelector('.inline-ext-link') as HTMLAnchorElement).href).toBe(
      'https://claude.ai/plugins',
    );

    platformTabs[3].click();
    fixture.detectChanges();
    const copyJsonBtn = host.querySelector('.ai-action-btn.primary') as HTMLButtonElement;
    copyJsonBtn.click();
    await Promise.resolve();
    expect(writeTextMock).toHaveBeenCalledTimes(1);
    const copiedJson = writeTextMock.mock.calls[0][0] as string;
    expect(copiedJson).toContain('"mcpServers"');
    expect(copiedJson).toContain('/mcp');
    expect(copiedJson).not.toContain('Authorization');

    // Switch to Access Tokens tab: PAT form + collapsible OpenAPI schema live here.
    tabs[1].click();
    fixture.detectChanges();
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');
    expect(host.querySelector('label[for="new-token-name"]')?.textContent?.trim()).toBe(
      'Token Name',
    );
    expect(host.querySelector('input#new-token-name')).toBeTruthy();
    expect(host.querySelector('.token-list')).toBeNull();

    const detailsList = Array.from(
      host.querySelectorAll('details.openapi-details'),
    ) as HTMLDetailsElement[];
    expect(detailsList).toHaveLength(2);
    const details = detailsList[1];
    details.open = true;
    fixture.detectChanges();
    expect(details.querySelector('.connect-url')?.textContent?.trim()).toContain(
      '/gpt-openapi.json',
    );
    const copyGptBtn = details.querySelector('.ai-action-btn') as HTMLButtonElement;
    copyGptBtn.click();
    await Promise.resolve();
    expect(writeTextMock).toHaveBeenCalledTimes(2);
    expect(writeTextMock.mock.calls[1][0]).toContain('search_places');
  });

  it('lists active tokens cleanly with created date instead of internal permission scopes', async () => {
    const fixture = TestBed.createComponent(ProfilePageComponent);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('.ai-tabs .tab-count')?.textContent?.trim()).toBe('1');
    const tabs = Array.from(host.querySelectorAll('.ai-tabs .ai-tab')) as HTMLButtonElement[];
    tabs[1].click();
    fixture.detectChanges();

    const meta = host.querySelector('.token-meta')?.textContent?.trim() ?? '';
    expect(meta).toContain('tp_pat_abc… · 2026-11-20');
    expect(meta).not.toContain('trips:read');
  });

  it('auto-saves travel preferences silently and rolls back with error banner on failure', async () => {
    const fixture = TestBed.createComponent(ProfilePageComponent);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('.pref-actions')).toBeNull();
    expect(host.querySelector('.saved-badge')).toBeNull();
    expect(host.querySelector('app-country-picker .single-value')?.textContent?.trim()).toBe(
      'Taiwan (TW)',
    );
    expect(host.querySelector('app-country-picker .chip')).toBeNull();

    const component = fixture.componentInstance as unknown as {
      homeCurrency: () => string;
      homeCountry: () => string;
      onHomeCurrencyChange: (currency: string) => Promise<void>;
      onHomeCountryChange: (code: string | undefined) => Promise<void>;
    };

    await component.onHomeCurrencyChange('JPY');
    fixture.detectChanges();

    expect(updateMeSpy).toHaveBeenCalledWith({ home_currency: 'JPY' });
    expect(component.homeCurrency()).toBe('JPY');
    expect(host.querySelector('.saved-badge')).toBeNull();

    updateMeSpy.mockRejectedValueOnce(new Error('Network offline'));
    await component.onHomeCountryChange('JP');
    fixture.detectChanges();

    expect(component.homeCountry()).toBe('TW');
    expect(host.querySelector('.error-banner')?.textContent).toContain('Network offline');
  });

  it('switches appearance theme via the 3-segment control with aria-pressed and arrow navigation', async () => {
    const theme = TestBed.inject(ThemeService);
    theme.setPreference('system');

    const fixture = TestBed.createComponent(ProfilePageComponent);
    document.body.appendChild(fixture.nativeElement);
    try {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve, 0));
      await fixture.whenStable();
      fixture.detectChanges();

      const host = fixture.nativeElement as HTMLElement;
      const group = host.querySelector('.pref-form [role="group"]') as HTMLElement;
      expect(group).toBeTruthy();
      expect(group.getAttribute('aria-label')).toBe('Color theme');
      expect(host.querySelector('.pref-form .field-hint')?.textContent).toContain(
        'Choose warm paper, night dark mode',
      );

      const buttons = Array.from(group.querySelectorAll<HTMLButtonElement>('button'));
      expect(buttons).toHaveLength(3);
      expect(buttons[2].getAttribute('aria-pressed')).toBe('true');

      buttons[1].click();
      fixture.detectChanges();
      expect(theme.preference()).toBe('dark');
      expect(document.documentElement.dataset['theme']).toBe('dark');
      expect(buttons[1].getAttribute('aria-pressed')).toBe('true');
      expect(buttons[1].classList.contains('active')).toBe(true);

      buttons[0].click();
      fixture.detectChanges();
      expect(theme.preference()).toBe('light');
      expect(document.documentElement.dataset['theme']).toBe('light');
      expect(buttons[0].getAttribute('aria-pressed')).toBe('true');

      buttons[0].focus();
      group.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
      );
      expect(document.activeElement).toBe(buttons[1]);

      group.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }),
      );
      expect(document.activeElement).toBe(buttons[0]);
    } finally {
      theme.setPreference('system');
      fixture.destroy();
      fixture.nativeElement.remove();
    }
  });

  it('switches navigation map preference via segmented control and opens supported regions modal', async () => {
    localStorage.removeItem(LOCAL_NAV_MAP_STORAGE_KEY);
    const navPref = TestBed.inject(NavigationPreferenceService);
    navPref.setUseLocalMapApp(true);

    const fixture = TestBed.createComponent(ProfilePageComponent);
    document.body.appendChild(fixture.nativeElement);
    try {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve, 0));
      await fixture.whenStable();
      fixture.detectChanges();

      const host = fixture.nativeElement as HTMLElement;
      expect(host.querySelector('.info-icon-btn')).toBeNull();
      expect(host.querySelector('.toggle-switch')).toBeNull();

      const navGroup = host.querySelector(
        '.pref-form [role="group"][aria-label="Navigation map preference"]',
      ) as HTMLElement;
      expect(navGroup).toBeTruthy();

      const buttons = Array.from(navGroup.querySelectorAll<HTMLButtonElement>('button'));
      expect(buttons).toHaveLength(2);
      expect(buttons[0].textContent).toContain('Auto');
      expect(buttons[1].textContent).toContain('Google Maps');
      expect(buttons[0].getAttribute('aria-pressed')).toBe('true');
      expect(buttons[1].getAttribute('aria-pressed')).toBe('false');

      const hintLine = navGroup.parentElement?.querySelector('.nav-hint-line');
      expect(hintLine?.textContent).toContain('Uses a local map app in supported regions');

      buttons[1].click();
      fixture.detectChanges();

      expect(navPref.useLocalMapApp()).toBe(false);
      expect(localStorage.getItem(LOCAL_NAV_MAP_STORAGE_KEY)).toBe('false');
      expect(buttons[0].getAttribute('aria-pressed')).toBe('false');
      expect(buttons[1].getAttribute('aria-pressed')).toBe('true');
      // Fixed hint copy stays stable while toggling.
      expect(hintLine?.textContent).toContain('Uses a local map app in supported regions');

      buttons[1].focus();
      navGroup.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }),
      );
      expect(document.activeElement).toBe(buttons[0]);

      const regionsBtn = host.querySelector('button.hint-link-btn') as HTMLButtonElement;
      expect(regionsBtn).toBeTruthy();
      regionsBtn.click();
      fixture.detectChanges();
      await fixture.whenStable();

      const modal = host.querySelector('app-modal [role="dialog"]') as HTMLElement;
      expect(modal).toBeTruthy();
      expect(modal.textContent).toContain('Supported Regional Maps');
      expect(modal.textContent).toContain('South Korea');
      expect(modal.textContent).toContain('Naver Map');
      expect(modal.textContent).toContain('Clement');

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      fixture.detectChanges();
      await fixture.whenStable();
      expect(host.querySelector('app-modal [role="dialog"]')).toBeNull();
    } finally {
      navPref.setUseLocalMapApp(true);
      localStorage.removeItem(LOCAL_NAV_MAP_STORAGE_KEY);
      fixture.destroy();
      fixture.nativeElement.remove();
    }
  });

  it('excludes expired and revoked PATs from activeTokens while keeping permanent and future-expiring tokens', async () => {
    tokensResponse = [
      activeToken,
      {
        ...activeToken,
        id: 'tok-future',
        name: 'Future Expiring CLI',
        expires_at: '2099-01-01T00:00:00Z',
      },
      {
        ...activeToken,
        id: 'tok-expired',
        name: 'Expired Unrevoked CLI',
        expires_at: '2020-01-01T00:00:00Z',
      },
      {
        ...activeToken,
        id: 'tok-revoked',
        name: 'Revoked CLI',
        revoked_at: '2026-11-25T00:00:00Z',
      },
    ];

    const fixture = TestBed.createComponent(ProfilePageComponent);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('.ai-tabs .tab-count')?.textContent?.trim()).toBe('2');
    const tabs = Array.from(host.querySelectorAll('.ai-tabs .ai-tab')) as HTMLButtonElement[];
    tabs[1].click();
    fixture.detectChanges();

    const renderedNames = Array.from(host.querySelectorAll('.token-row .token-info strong')).map(
      (el) => el.textContent?.trim(),
    );
    expect(renderedNames).toEqual(['Gemini CLI', 'Future Expiring CLI']);
  });

  it('clears one-time lastCreatedToken on destroy when leaving /profile and executes PAT revocation via confirm modal', async () => {
    const authStore = TestBed.inject(AuthStore);
    const fixture = TestBed.createComponent(ProfilePageComponent);
    document.body.appendChild(fixture.nativeElement);
    try {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve, 0));
      await fixture.whenStable();
      fixture.detectChanges();

      const host = fixture.nativeElement as HTMLElement;
      const tabs = Array.from(host.querySelectorAll('.ai-tabs .ai-tab')) as HTMLButtonElement[];
      tabs[1].click();
      fixture.detectChanges();

      // Mint a new PAT and verify one-time plaintext banner appears.
      const nameInput = host.querySelector('input#new-token-name') as HTMLInputElement;
      nameInput.value = 'Claude Desktop';
      nameInput.dispatchEvent(new Event('input'));
      const form = host.querySelector('form.token-form') as HTMLFormElement;
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await new Promise((resolve) => setTimeout(resolve, 0));
      await fixture.whenStable();
      fixture.detectChanges();

      expect(createTokenSpy).toHaveBeenCalledWith('Claude Desktop');
      expect(authStore.lastCreatedToken()?.plaintext_token).toBe('tp_pat_newtok1_secret_value');
      expect(host.querySelector('.created-box code')?.textContent?.trim()).toBe(
        'tp_pat_newtok1_secret_value',
      );

      // Click Revoke on Gemini CLI -> opens AppConfirmModalComponent -> confirm revokes token.
      const geminiRow = Array.from(host.querySelectorAll('.token-row')).find((row) =>
        row.textContent?.includes('Gemini CLI'),
      ) as HTMLElement;
      const revokeBtn = geminiRow.querySelector('button.pill-btn.danger') as HTMLButtonElement;
      revokeBtn.click();
      fixture.detectChanges();
      await fixture.whenStable();

      const confirmDialog = host.querySelector(
        'app-confirm-modal [role="dialog"]',
      ) as HTMLElement;
      expect(confirmDialog).toBeTruthy();
      expect(confirmDialog.textContent).toContain('Gemini CLI');

      const confirmActionBtn = confirmDialog.querySelector(
        'button.btn-danger',
      ) as HTMLButtonElement;
      expect(confirmActionBtn).toBeTruthy();
      confirmActionBtn.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      await fixture.whenStable();
      fixture.detectChanges();

      expect(revokeTokenSpy).toHaveBeenCalledWith('tok-1');
      expect(host.querySelector('app-confirm-modal [role="dialog"]')).toBeNull();
    } finally {
      fixture.destroy();
      fixture.nativeElement.remove();
    }

    // AA-BUG-04: Destroying ProfilePageComponent clears one-time plaintext token from AuthStore.
    expect(authStore.lastCreatedToken()).toBeNull();

    const revisited = TestBed.createComponent(ProfilePageComponent);
    revisited.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await revisited.whenStable();
    revisited.detectChanges();
    expect((revisited.nativeElement as HTMLElement).querySelector('.created-box')).toBeNull();
    revisited.destroy();
  });
});
