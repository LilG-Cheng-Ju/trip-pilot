import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { TripilotApiService } from '../../core/api/tripilot-api.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { OAuthGrantItem } from '../../core/models/tripilot.models';
import { ProfileOAuthGrantsPanelComponent } from './profile-oauth-grants-panel.component';

describe('ProfileOAuthGrantsPanelComponent', () => {
  const activeGrant: OAuthGrantItem = {
    id: 'grant-1',
    client_id: 'client-claude',
    client_name: 'Claude Desktop',
    is_dynamic: true,
    scopes: ['trips:read', 'expenses:write'],
    last_used_at: '2026-12-27T09:15:00Z',
    revoked_at: null,
    created_at: '2026-12-20T08:00:00Z',
  };

  const unusedGrant: OAuthGrantItem = {
    id: 'grant-2',
    client_id: 'client-gemini',
    client_name: 'Gemini Enterprise',
    is_dynamic: false,
    scopes: ['trips:read', 'stats:read'],
    last_used_at: null,
    revoked_at: null,
    created_at: '2026-12-25T12:00:00Z',
  };

  const revokedGrant: OAuthGrantItem = {
    id: 'grant-revoked',
    client_id: 'client-old',
    client_name: 'Old Client',
    is_dynamic: true,
    scopes: ['trips:read'],
    last_used_at: null,
    revoked_at: '2026-12-26T00:00:00Z',
    created_at: '2026-12-10T00:00:00Z',
  };

  let listOAuthGrantsSpy: ReturnType<typeof vi.fn>;
  let revokeOAuthGrantSpy: ReturnType<typeof vi.fn>;

  async function setup(grants: OAuthGrantItem[] | Error) {
    listOAuthGrantsSpy = vi.fn();
    revokeOAuthGrantSpy = vi.fn().mockResolvedValue(undefined);

    if (grants instanceof Error) {
      listOAuthGrantsSpy.mockRejectedValue(grants);
    } else {
      listOAuthGrantsSpy.mockResolvedValue(grants);
    }

    await TestBed.configureTestingModule({
      imports: [ProfileOAuthGrantsPanelComponent],
      providers: [
        {
          provide: TripilotApiService,
          useValue: {
            listOAuthGrants: listOAuthGrantsSpy,
            revokeOAuthGrant: revokeOAuthGrantSpy,
          },
        },
      ],
    }).compileComponents();

    TestBed.inject(I18nService).setLocale('en');
    const fixture = TestBed.createComponent(ProfileOAuthGrantsPanelComponent);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  it('shows inline empty state when no active OAuth grants exist', async () => {
    const fixture = await setup([revokedGrant]);
    const host = fixture.nativeElement as HTMLElement;

    expect(host.querySelector('h3')?.textContent?.trim()).toBe('Active Connections');
    expect(host.querySelector('.grant-count')).toBeNull();
    expect(host.querySelector('.empty-state.empty-state--inline')?.textContent).toContain(
      'No active connections yet.',
    );
  });

  it('lists active grants with scope chips, timestamps, and revokes via AppConfirmModalComponent', async () => {
    const fixture = await setup([activeGrant, unusedGrant, revokedGrant]);
    document.body.appendChild(fixture.nativeElement);
    try {
      const host = fixture.nativeElement as HTMLElement;
      expect(host.querySelector('.grant-count')?.textContent?.trim()).toBe('2');

      const rows = Array.from(host.querySelectorAll('.grant-row'));
      expect(rows).toHaveLength(2);
      expect(rows[0].textContent).toContain('Claude Desktop');
      expect(rows[0].querySelector('img[src="icons/brands/claude.svg"]')).toBeTruthy();
      expect(rows[0].querySelector('.grant-scopes')?.textContent).toContain('Trips (Read)');
      expect(rows[0].querySelector('.grant-scopes')?.textContent).toContain('Expenses (Edit)');
      expect(rows[0].querySelector('.grant-origin-chip')).toBeNull();
      expect(rows[0].querySelector('.scope-chip')).toBeNull();
      expect(rows[0].textContent).toContain('Connected 2026-12-20');
      expect(rows[0].textContent).toContain('Last used 2026-12-27');

      expect(rows[1].textContent).toContain('Gemini Enterprise');
      expect(rows[1].querySelector('img[src="icons/brands/gemini.svg"]')).toBeTruthy();
      expect(rows[1].textContent).toContain('Never used');

      // Open confirm modal on Claude Desktop and cancel first.
      (rows[0].querySelector('button.pill-btn.danger') as HTMLButtonElement).click();
      fixture.detectChanges();
      await fixture.whenStable();

      const dialog = host.querySelector('app-confirm-modal [role="dialog"]') as HTMLElement;
      expect(dialog).toBeTruthy();
      expect(dialog.textContent).toContain('Claude Desktop');

      (dialog.querySelector('button.btn-ghost') as HTMLButtonElement).click();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(revokeOAuthGrantSpy).not.toHaveBeenCalled();
      expect(host.querySelector('app-confirm-modal [role="dialog"]')).toBeNull();

      // Open confirm modal again and confirm revocation.
      (rows[0].querySelector('button.pill-btn.danger') as HTMLButtonElement).click();
      fixture.detectChanges();
      await fixture.whenStable();

      const confirmBtn = host.querySelector(
        'app-confirm-modal [role="dialog"] button.btn-danger',
      ) as HTMLButtonElement;
      confirmBtn.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      await fixture.whenStable();
      fixture.detectChanges();

      expect(revokeOAuthGrantSpy).toHaveBeenCalledWith('grant-1');
      expect(host.querySelector('.grant-count')?.textContent?.trim()).toBe('1');
      expect(host.textContent).not.toContain('Claude Desktop');
      expect(host.textContent).toContain('Gemini Enterprise');
    } finally {
      fixture.destroy();
      fixture.nativeElement.remove();
    }
  });

  it('shows error banner when loading grants fails', async () => {
    const fixture = await setup(new Error('Service unavailable'));
    const host = fixture.nativeElement as HTMLElement;

    expect(host.querySelector('.error-banner')?.textContent).toContain('Service unavailable');
  });
});
