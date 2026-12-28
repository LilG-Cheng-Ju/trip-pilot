import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { vi } from 'vitest';

import { TripilotApiService } from '../../core/api/tripilot-api.service';
import { AuthSessionService } from '../../core/auth/auth-session.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { OAuthAuthorizePreview, UserProfile } from '../../core/models/tripilot.models';
import { AuthStore } from '../../state/auth.store';
import { OAuthConsentPageComponent } from './oauth-consent-page.component';
import { OAUTH_EXTERNAL_REDIRECT } from './oauth-redirect.utils';

function makePreview(overrides?: Partial<OAuthAuthorizePreview>): OAuthAuthorizePreview {
  return {
    request_id: 'req-opaque-123',
    client_id: 'client-1',
    client_name: 'Claude Desktop',
    redirect_uri: 'https://claude.ai/api/mcp/auth_callback',
    redirect_host: 'claude.ai',
    is_dynamic: true,
    requested_scopes: [
      'trips:read',
      'trips:write',
      'expenses:read',
      'expenses:write',
      'stats:read',
    ],
    available_scopes: [
      'trips:read',
      'trips:write',
      'expenses:read',
      'expenses:write',
      'stats:read',
    ],
    resource: 'https://api.tripilot.app/mcp',
    expires_at: '2026-12-28T13:00:00Z',
    ...overrides,
  };
}

function makeProfile(): UserProfile {
  return {
    id: 'u-1',
    email: 'pilot@example.com',
    display_name: 'Pilot',
    role: 'FRIEND',
    is_active: true,
    last_login_at: '2026-12-28T10:00:00Z',
    home_country_code: 'TW',
    home_currency: 'TWD',
    created_at: '2026-11-01T00:00:00Z',
  };
}

describe('OAuthConsentPageComponent', () => {
  let getPreviewMock: ReturnType<typeof vi.fn>;
  let submitDecisionMock: ReturnType<typeof vi.fn>;
  let redirectMock: ReturnType<typeof vi.fn>;

  async function setup(options?: {
    requestId?: string | null;
    previewResult?: OAuthAuthorizePreview | HttpErrorResponse | Error;
  }) {
    getPreviewMock = vi.fn();
    submitDecisionMock = vi.fn();
    redirectMock = vi.fn();

    if (
      options?.previewResult instanceof Error ||
      options?.previewResult instanceof HttpErrorResponse
    ) {
      getPreviewMock.mockRejectedValue(options.previewResult);
    } else {
      getPreviewMock.mockResolvedValue(options?.previewResult ?? makePreview());
    }

    const params: Record<string, string> = {};
    const reqId = options?.requestId === undefined ? 'req-opaque-123' : options.requestId;
    if (reqId !== null) {
      params['request_id'] = reqId;
    }

    await TestBed.configureTestingModule({
      imports: [OAuthConsentPageComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParamMap: convertToParamMap(params),
            },
          },
        },
        {
          provide: TripilotApiService,
          useValue: {
            getMe: async () => makeProfile(),
            getOAuthAuthorizePreview: getPreviewMock,
            submitOAuthAuthorizeDecision: submitDecisionMock,
          },
        },
        {
          provide: AuthSessionService,
          useValue: {
            isFirebaseEnabled: signal(false),
            isAuthenticated: signal(true),
            isOfflineSession: signal(false),
            userEmail: signal('pilot@example.com'),
            sessionIdentityKey: () => 'local-dev',
            waitUntilReady: async () => undefined,
          },
        },
        {
          provide: OAUTH_EXTERNAL_REDIRECT,
          useValue: redirectMock,
        },
      ],
    }).compileComponents();

    TestBed.inject(I18nService).setLocale('en');
    const authStore = TestBed.inject(AuthStore);
    authStore.reset();
    await authStore.ensureProfileLoaded();

    const fixture = TestBed.createComponent(OAuthConsentPageComponent);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  it('renders client metadata safely as text, shows dynamic/verified badges, and lets user trim scopes before approving', async () => {
    const fixture = await setup({
      previewResult: makePreview({
        client_name: '<img src=x onerror=alert(1)> Assistant',
        is_dynamic: true,
      }),
    });
    const host = fixture.nativeElement as HTMLElement;

    expect(getPreviewMock).toHaveBeenCalledWith('req-opaque-123');
    expect(host.querySelector('h1.card-title')?.textContent?.trim()).toBe('Authorize AI Assistant');
    // Anti-XSS: client_name is interpolated as text, never innerHTML.
    expect(host.querySelector('.client-name')?.textContent?.trim()).toBe(
      '<img src=x onerror=alert(1)> Assistant',
    );
    expect(host.querySelector('.client-name img')).toBeNull();
    expect(host.querySelector('.client-badge')?.textContent).toContain(
      'Unverified app (dynamically registered)',
    );
    expect(host.querySelector('.redirect-host')?.textContent?.trim()).toBe('claude.ai');
    expect(host.querySelector('.account-value')?.textContent?.trim()).toBe('pilot@example.com');
    expect(host.querySelector('.safety-note')?.textContent).toContain('Admin Console');

    const checkboxes = Array.from(
      host.querySelectorAll<HTMLInputElement>('input.scope-checkbox'),
    );
    expect(checkboxes).toHaveLength(5);
    expect(checkboxes.every((cb) => cb.checked)).toBe(true);

    // Uncheck both write scopes to grant read-only access.
    checkboxes[1].click();
    checkboxes[3].click();
    fixture.detectChanges();
    expect(host.querySelector('.scopes-count')?.textContent?.trim()).toBe('3 / 5');

    // Unchecking all disables Approve button and shows inline prompt.
    checkboxes[0].click();
    checkboxes[2].click();
    checkboxes[4].click();
    fixture.detectChanges();
    const approveBtn = host.querySelector('button.approve-btn') as HTMLButtonElement;
    expect(approveBtn.disabled).toBe(true);
    expect(host.querySelector('.scope-empty-hint')?.textContent).toContain(
      'Select at least one permission',
    );

    // Re-check trips:read and stats:read, then Approve.
    checkboxes[0].click();
    checkboxes[4].click();
    fixture.detectChanges();
    expect(approveBtn.disabled).toBe(false);

    submitDecisionMock.mockResolvedValueOnce({
      redirect_to: 'https://claude.ai/api/mcp/auth_callback?code=tp_ocd_123&state=s1',
    });

    approveBtn.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(submitDecisionMock).toHaveBeenCalledTimes(1);
    expect(submitDecisionMock).toHaveBeenCalledWith({
      request_id: 'req-opaque-123',
      decision: 'approve',
      approved_scopes: ['trips:read', 'stats:read'],
    });
    expect(redirectMock).toHaveBeenCalledWith(
      'https://claude.ai/api/mcp/auth_callback?code=tp_ocd_123&state=s1',
    );

    // Single-use guard: both buttons stay disabled after successful decision to prevent double-submit.
    const denyBtn = host.querySelector('button.deny-btn') as HTMLButtonElement;
    expect(approveBtn.disabled).toBe(true);
    expect(denyBtn.disabled).toBe(true);
    approveBtn.click();
    denyBtn.click();
    expect(submitDecisionMock).toHaveBeenCalledTimes(1);
  });

  it('submits deny decision with empty approved_scopes and redirects safely for verified clients', async () => {
    const fixture = await setup({
      previewResult: makePreview({
        is_dynamic: false,
        redirect_uri: 'http://127.0.0.1:6274/oauth/callback',
        redirect_host: '127.0.0.1:6274',
      }),
    });
    const host = fixture.nativeElement as HTMLElement;

    expect(host.querySelector('.client-badge')?.textContent).toContain(
      'Verified app (pre-registered)',
    );

    submitDecisionMock.mockResolvedValueOnce({
      redirect_to: 'http://127.0.0.1:6274/oauth/callback?error=access_denied',
    });

    const denyBtn = host.querySelector('button.deny-btn') as HTMLButtonElement;
    denyBtn.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(submitDecisionMock).toHaveBeenCalledWith({
      request_id: 'req-opaque-123',
      decision: 'deny',
      approved_scopes: [],
    });
    expect(redirectMock).toHaveBeenCalledWith(
      'http://127.0.0.1:6274/oauth/callback?error=access_denied',
    );
    expect(denyBtn.disabled).toBe(true);
  });

  it('blocks unsafe or mismatched redirect_to URLs without navigating away', async () => {
    const fixture = await setup();
    const host = fixture.nativeElement as HTMLElement;

    submitDecisionMock.mockResolvedValueOnce({
      redirect_to: 'https://evil.example/steal?code=tp_ocd_123',
    });

    (host.querySelector('button.approve-btn') as HTMLButtonElement).click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(redirectMock).not.toHaveBeenCalled();
    expect(host.querySelector('.error-banner')?.textContent).toContain(
      'Blocked an unexpected redirect destination',
    );
  });

  it('shows distinct error screens for missing request_id, 410 expired, 404 not found, 401 unauthorized, and 403 forbidden', async () => {
    const missingFixture = await setup({ requestId: null });
    expect(getPreviewMock).not.toHaveBeenCalled();
    expect(
      (missingFixture.nativeElement as HTMLElement).querySelector('.card-title')?.textContent,
    ).toContain('Missing authorization request');
    expect(
      (missingFixture.nativeElement as HTMLElement).querySelector('a[href="/trips"]'),
    ).toBeTruthy();

    TestBed.resetTestingModule();
    const expiredFixture = await setup({
      previewResult: new HttpErrorResponse({ status: 410, statusText: 'Gone' }),
    });
    const expiredHost = expiredFixture.nativeElement as HTMLElement;
    expect(expiredHost.querySelector('.card-title')?.textContent).toContain(
      'Authorization request expired',
    );
    expect(expiredHost.querySelector('.card-copy')?.textContent).toContain(
      'restart the connection from your AI assistant app',
    );

    TestBed.resetTestingModule();
    const notFoundFixture = await setup({
      previewResult: new HttpErrorResponse({ status: 404, statusText: 'Not Found' }),
    });
    expect(
      (notFoundFixture.nativeElement as HTMLElement).querySelector('.card-title')?.textContent,
    ).toContain('Authorization request not found');

    TestBed.resetTestingModule();
    const unauthFixture = await setup({
      previewResult: new HttpErrorResponse({ status: 401, statusText: 'Unauthorized' }),
    });
    expect(
      (unauthFixture.nativeElement as HTMLElement).querySelector('.card-title')?.textContent,
    ).toContain('Session expired');

    TestBed.resetTestingModule();
    const forbiddenFixture = await setup({
      previewResult: new HttpErrorResponse({ status: 403, statusText: 'Forbidden' }),
    });
    expect(
      (forbiddenFixture.nativeElement as HTMLElement).querySelector('.card-title')?.textContent,
    ).toContain('Account access required');
  });

  it('transitions to expired state when decision POST returns 410 Gone', async () => {
    const fixture = await setup();
    const host = fixture.nativeElement as HTMLElement;

    submitDecisionMock.mockRejectedValueOnce(
      new HttpErrorResponse({ status: 410, statusText: 'Gone' }),
    );

    (host.querySelector('button.approve-btn') as HTMLButtonElement).click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(redirectMock).not.toHaveBeenCalled();
    expect(host.querySelector('.card-title')?.textContent).toContain(
      'Authorization request expired',
    );
    expect(host.querySelector('button.approve-btn')).toBeNull();
  });
});
