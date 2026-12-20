import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { I18nService } from '../core/i18n/i18n.service';
import { AppConnectivityPillComponent } from './connectivity-pill.component';

describe('AppConnectivityPillComponent (T-47)', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppConnectivityPillComponent],
    }).compileComponents();
  });

  it('renders nothing when healthy and switches across offline, server-unreachable, and slow-syncing states (T-47)', () => {
    const i18n = TestBed.inject(I18nService);
    i18n.setLocale('en');

    const fixture = TestBed.createComponent(AppConnectivityPillComponent);
    fixture.componentRef.setInput('state', 'healthy');
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('.connectivity-pill')).toBeNull();

    // Device offline
    fixture.componentRef.setInput('state', 'device-offline');
    fixture.detectChanges();
    expect(host.querySelector('.connectivity-pill.tone-offline')?.textContent).toContain(
      'Offline · Viewing saved data',
    );
    expect(host.querySelector('.pill-retry-btn')).toBeNull();

    // Server unreachable with Retry CTA
    const retrySpy = vi.fn();
    fixture.componentInstance.retryRequested.subscribe(retrySpy);
    fixture.componentRef.setInput('state', 'server-unreachable');
    fixture.detectChanges();

    const pill = host.querySelector('.connectivity-pill.tone-unreachable') as HTMLElement;
    expect(pill.getAttribute('role')).toBe('status');
    expect(pill.getAttribute('aria-live')).toBe('polite');
    expect(pill.textContent).toContain("Can't reach server · Showing saved data");

    const retryBtn = host.querySelector('.pill-retry-btn') as HTMLButtonElement;
    expect(retryBtn.disabled).toBe(false);
    retryBtn.click();
    expect(retrySpy).toHaveBeenCalledTimes(1);

    // Retrying busy state
    fixture.componentRef.setInput('retrying', true);
    fixture.detectChanges();
    expect(retryBtn.disabled).toBe(true);
    expect(retryBtn.getAttribute('aria-busy')).toBe('true');
    expect(retryBtn.textContent).toContain('Retrying…');

    // Slow background sync (>= 4s) in Traditional Chinese without topbar
    i18n.setLocale('zh-TW');
    fixture.componentRef.setInput('retrying', false);
    fixture.componentRef.setInput('hasTopbar', false);
    fixture.componentRef.setInput('state', 'slow-syncing');
    fixture.detectChanges();

    expect(host.querySelector('.connectivity-pill-anchor.no-topbar')).toBeTruthy();
    expect(host.querySelector('.connectivity-pill.tone-syncing')?.textContent).toContain(
      '雲端同步中…',
    );
  });
});
