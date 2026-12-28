import { provideHttpClient } from '@angular/common/http';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

@Component({ template: '<p>oauth consent stub</p>' })
class OAuthConsentStubComponent {}

import { App } from './app';
import { TripilotApiService } from './core/api/tripilot-api.service';
import { APP_VERSION } from './core/config/app-version';
import { I18nService } from './core/i18n/i18n.service';
import { UserProfile } from './core/models/tripilot.models';
import { BackendWakeService } from './core/network/backend-wake.service';
import { ConnectivityService } from './core/network/connectivity.service';
import { NetworkStatusService } from './core/network/network-status.service';
import { PwaUpdateService } from './core/pwa/pwa-update.service';
import { ThemeService } from './core/services/theme.service';
import { PERMANENT_BANNER_DISMISSED_KEY } from './core/utils/system-banner-dismissal.utils';
import { AnnouncementStore } from './state/announcement.store';
import { AuthStore } from './state/auth.store';

describe('App', () => {
  beforeEach(async () => {
    localStorage.clear();
    const profile: UserProfile = {
      id: 'u-1',
      email: 'billlcj104@gmail.com',
      display_name: 'Owner',
      role: 'OWNER',
      is_active: true,
      last_login_at: '2026-11-25T10:00:00Z',
      home_country_code: 'TW',
      home_currency: 'TWD',
      created_at: '2026-11-25T09:00:00Z',
      system_announcement: null,
    };

    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        {
          provide: TripilotApiService,
          useValue: {
            getMe: async () => profile,
          },
        },
      ],
    }).compileComponents();
    TestBed.inject(AuthStore).reset();
    TestBed.inject(AnnouncementStore).reset();
    TestBed.inject(ConnectivityService).reset();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should render the Tripilot shell with BETA badge and switch navigation labels by locale', async () => {
    const i18n = TestBed.inject(I18nService);
    i18n.setLocale('en');

    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('.brand-name')?.textContent?.trim()).toBe('Tripilot');
    expect(compiled.querySelector('.beta-badge')?.textContent?.trim()).toBe('BETA');
    expect(compiled.textContent).toContain('Trips');

    i18n.setLocale('zh-TW');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(compiled.textContent).toContain('旅程');
  });

  it('should open the account avatar menu and show settings and app version', async () => {
    const i18n = TestBed.inject(I18nService);
    i18n.setLocale('en');

    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;

    const avatarBtn = compiled.querySelector('.avatar-btn') as HTMLButtonElement;
    avatarBtn.click();
    fixture.detectChanges();
    await fixture.whenStable();

    const dropdown = document.querySelector('.account-dropdown');
    expect(dropdown?.textContent).toContain('Settings');
    expect(dropdown?.textContent).toContain('Admin Console');
    expect(dropdown?.textContent).toContain(`v${APP_VERSION}`);
  });

  it('should render Zero-CLS floating connectivity pill across offline, server-unreachable, and slow-syncing states without legacy .offline-bar (T-47)', async () => {
    const i18n = TestBed.inject(I18nService);
    const network = TestBed.inject(NetworkStatusService);
    const connectivity = TestBed.inject(ConnectivityService);
    i18n.setLocale('en');
    network.isOnline.set(true);
    connectivity.reset();

    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('.offline-bar')).toBeNull();
    expect(compiled.querySelector('.connectivity-pill')).toBeNull();

    // Server unreachable shows Retry button and invokes connectivity.retryNow()
    connectivity.recordApiFailure(new Error(' simulated '));
    expect(compiled.querySelector('.connectivity-pill')).toBeNull();
    const timeoutErr = new Error('Request timed out');
    timeoutErr.name = 'TimeoutError';
    connectivity.recordApiFailure(timeoutErr);
    fixture.detectChanges();
    await fixture.whenStable();

    const unreachablePill = compiled.querySelector('.connectivity-pill.tone-unreachable');
    expect(unreachablePill?.textContent).toContain("Can't reach server · Showing saved data");

    // Device offline takes higher priority than server-unreachable
    network.isOnline.set(false);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(compiled.querySelector('.offline-bar')).toBeNull();
    const offlinePill = compiled.querySelector('.connectivity-pill.tone-offline');
    expect(offlinePill).toBeTruthy();
    expect(offlinePill?.textContent).toContain('Offline · Viewing saved data');

    network.isOnline.set(true);
    connectivity.reset();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(compiled.querySelector('.connectivity-pill')).toBeNull();
  });

  it('should show unread release dot until What\'s New is opened and render release history', async () => {
    localStorage.removeItem('tripilot:last_seen_version');
    const i18n = TestBed.inject(I18nService);
    i18n.setLocale('zh-TW');

    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('.avatar-unread-dot')).toBeTruthy();

    const avatarBtn = compiled.querySelector('.avatar-btn') as HTMLButtonElement;
    avatarBtn.click();
    fixture.detectChanges();
    await fixture.whenStable();

    const versionBtn = document.querySelector('.version-pill-btn') as HTMLButtonElement;
    versionBtn.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(compiled.querySelector('.avatar-unread-dot')).toBeNull();
    expect(localStorage.getItem('tripilot:last_seen_version')).toBe(APP_VERSION);
    expect(compiled.textContent).toContain('Tripilot 更新日誌');
    expect(compiled.textContent).toContain(`v${APP_VERSION}`);
  });

  it('should show wake overlay, lock nav tabs, and keep avatar menu actions usable in preview mode', async () => {
    const i18n = TestBed.inject(I18nService);
    const wake = TestBed.inject(BackendWakeService);
    i18n.setLocale('zh-TW');
    wake.reset();

    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('.wake-backdrop')).toBeNull();

    wake.setPreviewMode(true);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(compiled.querySelector('.wake-backdrop')).toBeTruthy();
    expect(compiled.querySelector('.nav-tab.nav-locked')).toBeTruthy();

    const avatarBtn = compiled.querySelector('.avatar-btn') as HTMLButtonElement;
    avatarBtn.click();
    fixture.detectChanges();
    await fixture.whenStable();

    const dropdown = document.querySelector('.account-dropdown');
    expect(dropdown).toBeTruthy();
    expect(dropdown?.querySelector('a[routerLink="/profile"]')?.classList.contains('disabled')).toBe(
      true,
    );
    expect(dropdown?.querySelector('.version-pill-btn')).toBeTruthy();

    wake.reset();
  });

  it('should show whats-new toast for returning upgraded users with release notes and acknowledge buttons', async () => {
    localStorage.setItem('tripilot:last_seen_version', '0.9.16-beta');
    const i18n = TestBed.inject(I18nService);
    i18n.setLocale('zh-TW');

    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;

    const toast = compiled.querySelector('app-update-toast');
    expect(toast).toBeTruthy();
    expect(toast?.textContent).toContain(`v${APP_VERSION}`);
    expect(toast?.textContent).toContain('更新日誌');
    expect(toast?.textContent).toContain('確認');

    const changelogBtn = toast?.querySelector('.btn-ghost') as HTMLButtonElement;
    changelogBtn.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(compiled.querySelector('app-update-toast')).toBeNull();
    expect(compiled.textContent).toContain('Tripilot 更新日誌');
    expect(localStorage.getItem('tripilot:last_seen_version')).toBe(APP_VERSION);
  });

  it('should dismiss whats-new toast and clear unread dot when clicking acknowledge', async () => {
    localStorage.setItem('tripilot:last_seen_version', '0.9.16-beta');
    const i18n = TestBed.inject(I18nService);
    i18n.setLocale('zh-TW');

    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('.avatar-unread-dot')).toBeTruthy();
    const ackBtn = compiled.querySelector('app-update-toast .btn-primary') as HTMLButtonElement;
    ackBtn.click();
    fixture.detectChanges();

    expect(compiled.querySelector('app-update-toast')).toBeNull();
    expect(compiled.querySelector('.avatar-unread-dot')).toBeNull();
    expect(localStorage.getItem('tripilot:last_seen_version')).toBe(APP_VERSION);
  });

  it('should show update-ready toast when PwaUpdateService detects a pending SW build', async () => {
    localStorage.setItem('tripilot:last_seen_version', APP_VERSION);
    const i18n = TestBed.inject(I18nService);
    i18n.setLocale('zh-TW');

    const fixture = TestBed.createComponent(App);
    const pwaUpdate = TestBed.inject(PwaUpdateService);
    pwaUpdate.pendingUpdate.set({
      versionHash: 'hash-next',
      note: {
        version: '0.9.18-beta',
        date: '2026-11-29',
        title: {
          'zh-TW': '即將更新的測試版本',
          en: 'Upcoming Release',
        },
        changes: {
          'zh-TW': ['加入即時新版本提示卡片'],
          en: ['Added proactive update banner'],
        },
      },
    });

    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;

    const toast = compiled.querySelector('app-update-toast');
    expect(toast).toBeTruthy();
    expect(toast?.textContent).toContain('發現新版本');
    expect(toast?.textContent).toContain('v0.9.18-beta');
    expect(toast?.textContent).toContain('加入即時新版本提示卡片');
    expect(toast?.textContent).toContain('立即更新');
  });

  it('should persist dismissal only for INFO banners and keep WARNING/ERROR session-scoped', async () => {
    const i18n = TestBed.inject(I18nService);
    const announcementStore = TestBed.inject(AnnouncementStore);
    i18n.setLocale('zh-TW');

    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();

    announcementStore.syncFromServer({
      level: 'INFO',
      message: '本週末新增多人分帳功能！',
      revision: 'rev-info-1',
      updated_at: '2026-11-29T07:00:00Z',
    });
    fixture.detectChanges();
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;

    const infoBanner = compiled.querySelector('app-system-banner .system-banner');
    expect(infoBanner?.classList.contains('tone-info')).toBe(true);
    expect(infoBanner?.textContent).toContain('本週末新增多人分帳功能！');

    (compiled.querySelector('app-system-banner .banner-close') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(compiled.querySelector('app-system-banner')).toBeNull();
    expect(localStorage.getItem(PERMANENT_BANNER_DISMISSED_KEY)).toBe('rev-info-1');

    // Simulate reload: INFO with same revision stays hidden.
    announcementStore.reset();
    announcementStore.syncFromServer({
      level: 'INFO',
      message: '本週末新增多人分帳功能！',
      revision: 'rev-info-1',
      updated_at: '2026-11-29T07:00:00Z',
    });
    fixture.detectChanges();
    expect(compiled.querySelector('app-system-banner')).toBeNull();

    // ERROR banner appears and only dismisses for the current session.
    announcementStore.syncFromServer({
      level: 'ERROR',
      message: '花費頁緊急搶修中',
      revision: 'rev-err-1',
      updated_at: '2026-11-29T07:10:00Z',
    });
    fixture.detectChanges();

    const errBanner = compiled.querySelector('app-system-banner .system-banner');
    expect(errBanner?.classList.contains('tone-error')).toBe(true);
    expect(errBanner?.textContent).toContain('花費頁緊急搶修中');

    (compiled.querySelector('app-system-banner .banner-close') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(compiled.querySelector('app-system-banner')).toBeNull();
    expect(localStorage.getItem(PERMANENT_BANNER_DISMISSED_KEY)).toBe('rev-info-1');

    // Simulating reload resets session dismissal so unresolved ERROR returns.
    announcementStore.reset();
    announcementStore.syncFromServer({
      level: 'ERROR',
      message: '花費頁緊急搶修中',
      revision: 'rev-err-1',
      updated_at: '2026-11-29T07:10:00Z',
    });
    fixture.detectChanges();
    expect(compiled.querySelector('app-system-banner')?.textContent).toContain('花費頁緊急搶修中');
  });

  it('focuses #main-content cleanly when activating the skip-to-content link', async () => {
    const i18n = TestBed.inject(I18nService);
    i18n.setLocale('en');

    const fixture = TestBed.createComponent(App);
    document.body.appendChild(fixture.nativeElement);
    try {
      await fixture.whenStable();
      const compiled = fixture.nativeElement as HTMLElement;

      const skipLink = compiled.querySelector('a.skip-link') as HTMLAnchorElement;
      const mainEl = compiled.querySelector('#main-content') as HTMLElement;
      expect(skipLink).toBeTruthy();
      expect(skipLink.getAttribute('href')).toBe('#main-content');
      expect(skipLink.textContent?.trim()).toBe('Skip to main content');
      expect(mainEl.getAttribute('tabindex')).toBe('-1');

      const clickEvent = new MouseEvent('click', { cancelable: true });
      skipLink.dispatchEvent(clickEvent);
      expect(clickEvent.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(mainEl);
    } finally {
      fixture.destroy();
      fixture.nativeElement.remove();
    }
  });

  it('supports arrow-key menu navigation and restores focus to avatar button on Escape', async () => {
    const i18n = TestBed.inject(I18nService);
    i18n.setLocale('en');

    const fixture = TestBed.createComponent(App);
    document.body.appendChild(fixture.nativeElement);
    try {
      await fixture.whenStable();
      const compiled = fixture.nativeElement as HTMLElement;

      const avatarBtn = compiled.querySelector('.avatar-btn') as HTMLButtonElement;
      avatarBtn.focus();
      avatarBtn.click();
      fixture.detectChanges();
      await fixture.whenStable();

      const dropdown = document.querySelector('.account-dropdown[role="menu"]') as HTMLElement;
      const items = Array.from(dropdown.querySelectorAll<HTMLElement>('[role="menuitem"]'));
      expect(items.length).toBeGreaterThanOrEqual(2);

      // Dispatch keydown on document/overlay so CdkConnectedOverlay overlayKeydown fires.
      document.body.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }),
      );
      expect(document.activeElement).toBe(items[0]);

      document.body.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }),
      );
      expect(document.activeElement).toBe(items[items.length - 1]);

      document.body.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }),
      );
      expect(document.activeElement).toBe(items[0]);

      document.body.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
      fixture.detectChanges();
      await fixture.whenStable();

      expect(document.querySelector('.account-dropdown')).toBeNull();
      expect(document.activeElement).toBe(avatarBtn);
    } finally {
      fixture.destroy();
      fixture.nativeElement.remove();
    }
  });

  it('switches theme via the 3-way account menu control, updates dataset[theme], and supports Left/Right arrow focus', async () => {
    const i18n = TestBed.inject(I18nService);
    const theme = TestBed.inject(ThemeService);
    i18n.setLocale('en');
    theme.setPreference('system');

    const fixture = TestBed.createComponent(App);
    document.body.appendChild(fixture.nativeElement);
    try {
      await fixture.whenStable();
      const compiled = fixture.nativeElement as HTMLElement;

      const avatarBtn = compiled.querySelector('.avatar-btn') as HTMLButtonElement;
      avatarBtn.click();
      fixture.detectChanges();
      await fixture.whenStable();

      const group = document.querySelector('.account-dropdown [role="group"]') as HTMLElement;
      expect(group).toBeTruthy();
      expect(group.getAttribute('aria-label')).toBe('Color theme');

      const buttons = Array.from(group.querySelectorAll<HTMLButtonElement>('button'));
      expect(buttons).toHaveLength(3);
      expect(buttons[2].getAttribute('aria-pressed')).toBe('true');

      // Switch to Dark
      buttons[1].click();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(theme.preference()).toBe('dark');
      expect(document.documentElement.dataset['theme']).toBe('dark');
      expect(buttons[1].getAttribute('aria-pressed')).toBe('true');
      expect(buttons[1].classList.contains('active')).toBe(true);
      expect(buttons[0].getAttribute('aria-pressed')).toBe('false');
      expect(buttons[2].getAttribute('aria-pressed')).toBe('false');

      // Switch to Light
      buttons[0].click();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(theme.preference()).toBe('light');
      expect(document.documentElement.dataset['theme']).toBe('light');
      expect(buttons[0].getAttribute('aria-pressed')).toBe('true');

      // Left/Right arrow navigation inside the 3 theme buttons
      buttons[0].focus();
      group.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
      );
      expect(document.activeElement).toBe(buttons[1]);

      group.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }),
      );
      expect(document.activeElement).toBe(buttons[0]);

      // Up/Down menu navigation still moves to [role="menuitem"]
      const menuItems = Array.from(
        document.querySelectorAll<HTMLElement>('.account-dropdown [role="menuitem"]'),
      );
      document.body.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }),
      );
      expect(document.activeElement).toBe(menuItems[0]);
    } finally {
      theme.setPreference('system');
      fixture.destroy();
      fixture.nativeElement.remove();
    }
  });

  it('hides app shell topbar and bottom nav chrome on /oauth/consent routes', async () => {
    const router = TestBed.inject(Router);
    router.resetConfig([{ path: 'oauth/consent', component: OAuthConsentStubComponent }]);

    const fixture = TestBed.createComponent(App);
    await router.navigateByUrl('/oauth/consent?request_id=req-1');
    fixture.detectChanges();
    await fixture.whenStable();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('header.topbar')).toBeNull();
    expect(compiled.querySelector('app-mobile-bottom-nav')).toBeNull();
  });
});
