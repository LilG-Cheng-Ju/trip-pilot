import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { I18nService } from '../../core/i18n/i18n.service';
import { ApiTokenCreated, ApiTokenItem } from '../../core/models/tripilot.models';
import { ProfileApiTokensPanelComponent } from './profile-api-tokens-panel.component';

describe('ProfileApiTokensPanelComponent', () => {
  const sampleToken: ApiTokenItem = {
    id: 'tok-1',
    name: 'Claude Desktop',
    token_prefix: 'tp_pat_xyz',
    scopes: ['trips:read', 'trips:write'],
    last_used_at: null,
    expires_at: null,
    revoked_at: null,
    created_at: '2026-11-25T00:00:00Z',
  };

  const createdToken: ApiTokenCreated = {
    ...sampleToken,
    id: 'tok-2',
    name: 'Cursor',
    plaintext_token: 'tp_pat_secret_123',
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ProfileApiTokensPanelComponent],
    }).compileComponents();
    TestBed.inject(I18nService).setLocale('en');
  });

  it('switches AI setup tabs and emits copy snippet intents with active token when available', () => {
    const fixture = TestBed.createComponent(ProfileApiTokensPanelComponent);
    fixture.componentRef.setInput('mcpEndpoint', 'https://api.example.com/mcp');
    fixture.componentRef.setInput('llmsTxtUrl', 'https://api.example.com/llms.txt');
    fixture.componentRef.setInput('gptOpenApiUrl', 'https://api.example.com/gpt-openapi.json');
    fixture.componentRef.setInput('lastCreatedToken', createdToken);

    const snippetSpy = vi.fn();
    fixture.componentInstance.snippetCopyRequested.subscribe(snippetSpy);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const platformTabs = Array.from(
      host.querySelectorAll('.platform-tabs .platform-tab'),
    ) as HTMLButtonElement[];
    platformTabs[3].click();
    fixture.detectChanges();

    (host.querySelector('.ai-action-btn.primary') as HTMLButtonElement).click();
    expect(snippetSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        key: 'mcpOAuthJson',
        text: expect.stringContaining('https://api.example.com/mcp'),
      }),
    );

    const tabs = Array.from(host.querySelectorAll('.ai-tabs .ai-tab')) as HTMLButtonElement[];
    tabs[1].click();
    fixture.detectChanges();
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');

    const detailsList = Array.from(
      host.querySelectorAll('details.openapi-details'),
    ) as HTMLDetailsElement[];
    detailsList[0].open = true;
    detailsList[1].open = true;
    fixture.detectChanges();

    (detailsList[0].querySelector('.ai-action-btn.primary') as HTMLButtonElement).click();
    expect(snippetSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        key: 'mcpJson',
        text: expect.stringContaining('Bearer tp_pat_secret_123'),
      }),
    );

    (detailsList[1].querySelector('.ai-action-btn') as HTMLButtonElement).click();
    expect(snippetSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        key: 'gptPrompt',
        text: expect.stringContaining('search_places'),
      }),
    );
  });

  it('validates token name, clears draft only on tokenCreatedSeq bump, and emits copy/revoke intents', () => {
    const fixture = TestBed.createComponent(ProfileApiTokensPanelComponent);
    fixture.componentRef.setInput('mcpEndpoint', 'https://api.example.com/mcp');
    fixture.componentRef.setInput('llmsTxtUrl', 'https://api.example.com/llms.txt');
    fixture.componentRef.setInput('gptOpenApiUrl', 'https://api.example.com/gpt-openapi.json');
    fixture.componentRef.setInput('activeTokens', [sampleToken]);
    fixture.componentRef.setInput('lastCreatedToken', createdToken);
    fixture.componentRef.setInput('tokenCreatedSeq', 0);

    const createSpy = vi.fn();
    const copyTokenSpy = vi.fn();
    const revokeSpy = vi.fn();
    fixture.componentInstance.tokenCreateRequested.subscribe(createSpy);
    fixture.componentInstance.tokenCopyRequested.subscribe(copyTokenSpy);
    fixture.componentInstance.tokenRevokeRequested.subscribe(revokeSpy);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const tabs = Array.from(host.querySelectorAll('.ai-tabs .ai-tab')) as HTMLButtonElement[];
    tabs[1].click();
    fixture.detectChanges();

    const form = host.querySelector('form.token-form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    expect(createSpy).not.toHaveBeenCalled();
    expect(host.querySelector('input#new-token-name')?.classList.contains('has-error')).toBe(true);
    expect(host.querySelector('.err-msg')?.textContent?.trim()).toBe(
      'Please enter a token name first.',
    );

    const input = host.querySelector('input#new-token-name') as HTMLInputElement;
    input.value = '  Work Laptop  ';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    form.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    expect(createSpy).toHaveBeenCalledWith('Work Laptop');
    expect(input.value).toBe('  Work Laptop  ');

    fixture.componentRef.setInput('tokenCreatedSeq', 1);
    fixture.detectChanges();
    expect(input.value).toBe('');

    (host.querySelector('.token-secret-row .copy-inline-btn') as HTMLButtonElement).click();
    expect(copyTokenSpy).toHaveBeenCalledWith('tp_pat_secret_123');

    (host.querySelector('.token-row button.pill-btn.danger') as HTMLButtonElement).click();
    expect(revokeSpy).toHaveBeenCalledWith({ id: 'tok-1', name: 'Claude Desktop' });
  });
});
