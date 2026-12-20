import { DeferBlockBehavior, DeferBlockState, TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { signal } from '@angular/core';
import { vi } from 'vitest';

import { TripilotApiService } from '../../core/api/tripilot-api.service';
import { AuthSessionService } from '../../core/auth/auth-session.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { NavigationPreferenceService } from '../../core/services/navigation-preference.service';
import { ViewportService } from '../../core/utils/viewport.service';
import { PublicSharePageComponent } from './public-share-page.component';

describe('PublicSharePageComponent', () => {
  it('omits desktop map pane on mobile viewports so only one WebGL context can mount', () => {
    TestBed.configureTestingModule({
      imports: [PublicSharePageComponent],
      providers: [provideRouter([]), provideHttpClient()],
      deferBlockBehavior: DeferBlockBehavior.Manual,
    });
    TestBed.inject(I18nService).setLocale('en');
    TestBed.inject(NavigationPreferenceService).setUseLocalMapApp(true);

    const viewport = TestBed.inject(ViewportService);
    viewport.isDesktop.set(false);

    const fixture = TestBed.createComponent(PublicSharePageComponent);
    fixture.componentInstance['trip'].set({
      title: 'Kyoto',
      destination_summary: 'Kyoto',
      country_codes: ['JP'],
      start_date: '2026-11-24',
      end_date: '2026-11-24',
      default_currency: 'JPY',
      cover_image_url: null,
      notes: null,
      visibility_policy: {
        include_booking_refs: false,
        include_notes: false,
        include_expenses: false,
        include_backup_options: false,
      },
      days: [],
    });
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('.desktop-map-pane')).toBeNull();

    viewport.isDesktop.set(true);
    fixture.detectChanges();
    expect(host.querySelector('.desktop-map-pane')).not.toBeNull();
  });

  it('navigates day tabs with ArrowRight/ArrowLeft and updates roving tabindex', () => {
    TestBed.configureTestingModule({
      imports: [PublicSharePageComponent],
      providers: [provideRouter([]), provideHttpClient()],
      deferBlockBehavior: DeferBlockBehavior.Manual,
    });
    TestBed.inject(I18nService).setLocale('en');
    TestBed.inject(NavigationPreferenceService).setUseLocalMapApp(true);

    const fixture = TestBed.createComponent(PublicSharePageComponent);
    fixture.componentInstance['trip'].set({
      title: 'Kyoto',
      destination_summary: 'Kyoto',
      country_codes: ['JP'],
      start_date: '2026-11-24',
      end_date: '2026-11-25',
      default_currency: 'JPY',
      cover_image_url: null,
      notes: null,
      visibility_policy: {
        include_booking_refs: false,
        include_notes: false,
        include_expenses: false,
        include_backup_options: false,
      },
      days: [
        {
          id: 'd1',
          trip_id: 't1',
          day_index: 1,
          date: '2026-11-24',
          title: 'Day 1',
          active_option_id: 'o1',
          notes: null,
          options: [],
        },
        {
          id: 'd2',
          trip_id: 't1',
          day_index: 2,
          date: '2026-11-25',
          title: 'Day 2',
          active_option_id: 'o2',
          notes: null,
          options: [],
        },
      ],
    });
    fixture.componentInstance['selectedDayIndex'].set(1);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const strip = host.querySelector('.day-strip[role="tablist"]') as HTMLElement;
    const tabs = () => Array.from(strip.querySelectorAll<HTMLButtonElement>('[role="tab"]'));

    expect(tabs().map((t) => t.getAttribute('tabindex'))).toEqual(['0', '-1']);
    tabs()[0].focus();
    strip.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges();

    expect(tabs()[1].getAttribute('aria-selected')).toBe('true');
    expect(tabs().map((t) => t.getAttribute('tabindex'))).toEqual(['-1', '0']);

    strip.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    fixture.detectChanges();
    expect(tabs()[0].getAttribute('aria-selected')).toBe('true');
  });

  it('supports Naver Map navigation and opens local-name-card-modal from Split Pill in readOnly share mode', async () => {
    TestBed.configureTestingModule({
      imports: [PublicSharePageComponent],
      providers: [provideRouter([]), provideHttpClient()],
      deferBlockBehavior: DeferBlockBehavior.Manual,
    });
    TestBed.inject(I18nService).setLocale('en');
    TestBed.inject(NavigationPreferenceService).setUseLocalMapApp(true);

    const fixture = TestBed.createComponent(PublicSharePageComponent);
    fixture.componentInstance['trip'].set({
      title: 'Seoul Weekend',
      destination_summary: 'Seoul',
      country_codes: ['KR'],
      start_date: '2026-11-24',
      end_date: '2026-11-24',
      default_currency: 'KRW',
      cover_image_url: null,
      notes: null,
      visibility_policy: {
        include_booking_refs: false,
        include_notes: false,
        include_expenses: false,
        include_backup_options: false,
      },
      days: [
        {
          id: 'd1',
          trip_id: 't1',
          day_index: 1,
          date: '2026-11-24',
          title: 'Day 1',
          active_option_id: 'o1',
          notes: null,
          options: [
            {
              id: 'o1',
              trip_day_id: 'd1',
              label: 'Plan A',
              sort_order: 0,
              summary_notes: null,
              cached_ground_distance_km: 0,
              cached_distance_is_approx: false,
              route_segments: [],
              items: [
                {
                  id: 'spot-share-kr',
                  day_option_id: 'o1',
                  type: 'SPOT',
                  sort_order: 0,
                  title: 'Gwangjang Market',
                  start_time: '12:00',
                  end_time: '13:30',
                  timezone: null,
                  address: '88 Changgyeonggung-ro, Jongno-gu, Seoul',
                  latitude: 37.5701,
                  longitude: 126.9997,
                  google_maps_url: null,
                  notes: null,
                  details: { local_name: '광장시장' },
                  choice_group_id: null,
                  is_selected: true,
                },
              ],
            },
          ],
        },
      ],
    });
    fixture.componentInstance['selectedDayIndex'].set(1);
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    const navBtn = host.querySelector('.head-actions button.head-nav-btn') as HTMLButtonElement;
    expect(navBtn).toBeTruthy();
    expect(navBtn.getAttribute('aria-label')).toBe('Navigate with Naver Map');
    expect(host.querySelector('.head-actions a.head-nav-btn')).toBeNull();

    const pillMain = host.querySelector('.local-name-pill .local-pill-main') as HTMLButtonElement;
    expect(pillMain).toBeTruthy();
    pillMain.click();
    fixture.detectChanges();
    await fixture.whenStable();

    const dialog = host.querySelector('app-local-name-card-modal [role="dialog"]') as HTMLElement;
    expect(dialog).toBeTruthy();
    expect(dialog.textContent).toContain('광장시장');

    const closeBtn = dialog.querySelector('button.showcard-close-btn') as HTMLButtonElement;
    closeBtn.click();
    fixture.detectChanges();
    expect(host.querySelector('app-local-name-card-modal [role="dialog"]')).toBeNull();
  });

  it('opens local-name showcard and copies local name from MobileMapSheet Split Pill in share mode', async () => {
    const writeTextSpy = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextSpy },
    });

    TestBed.configureTestingModule({
      imports: [PublicSharePageComponent],
      providers: [provideRouter([]), provideHttpClient()],
      deferBlockBehavior: DeferBlockBehavior.Manual,
    });
    TestBed.inject(I18nService).setLocale('en');
    TestBed.inject(NavigationPreferenceService).setUseLocalMapApp(true);
    TestBed.inject(ViewportService).isDesktop.set(false);

    const fixture = TestBed.createComponent(PublicSharePageComponent);
    fixture.componentInstance['trip'].set({
      title: 'Seoul Weekend',
      destination_summary: 'Seoul',
      country_codes: ['KR'],
      start_date: '2026-11-24',
      end_date: '2026-11-24',
      default_currency: 'KRW',
      cover_image_url: null,
      notes: null,
      visibility_policy: {
        include_booking_refs: false,
        include_notes: false,
        include_expenses: false,
        include_backup_options: false,
      },
      days: [
        {
          id: 'd1',
          trip_id: 't1',
          day_index: 1,
          date: '2026-11-24',
          title: 'Day 1',
          active_option_id: 'o1',
          notes: null,
          options: [
            {
              id: 'o1',
              trip_day_id: 'd1',
              label: 'Plan A',
              sort_order: 0,
              summary_notes: null,
              cached_ground_distance_km: 0,
              cached_distance_is_approx: false,
              route_segments: [],
              items: [
                {
                  id: 'spot-share-kr',
                  day_option_id: 'o1',
                  type: 'SPOT',
                  sort_order: 0,
                  title: 'Gwangjang Market',
                  start_time: '12:00',
                  end_time: '13:30',
                  timezone: null,
                  address: '88 Changgyeonggung-ro, Jongno-gu, Seoul',
                  latitude: 37.5701,
                  longitude: 126.9997,
                  google_maps_url: null,
                  notes: null,
                  details: { local_name: '광장시장' },
                  choice_group_id: null,
                  is_selected: true,
                },
              ],
            },
          ],
        },
      ],
    });
    fixture.componentInstance['selectedDayIndex'].set(1);
    fixture.componentInstance['selectedItemId'].set('spot-share-kr');
    fixture.componentInstance['mobileMapOpen'].set(true);
    fixture.detectChanges();

    for (const block of await fixture.getDeferBlocks()) {
      await block.render(DeferBlockState.Complete);
    }
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const sheetPill = host.querySelector('app-mobile-map-sheet .local-name-pill') as HTMLElement;
    expect(sheetPill).toBeTruthy();

    const mainBtn = sheetPill.querySelector('.local-pill-main') as HTMLButtonElement;
    const copyBtn = sheetPill.querySelector('.local-pill-copy') as HTMLButtonElement;

    copyBtn.click();
    await Promise.resolve();
    fixture.detectChanges();
    expect(writeTextSpy).toHaveBeenCalledWith('광장시장');

    mainBtn.click();
    fixture.detectChanges();
    await fixture.whenStable();

    const dialog = host.querySelector('app-local-name-card-modal [role="dialog"]') as HTMLElement;
    expect(dialog).toBeTruthy();
    expect(dialog.textContent).toContain('광장시장');
  });

  it('copies shared trip into authenticated account, redirects unauthenticated viewers to login, and surfaces clone errors', async () => {
    const isAuthenticated = signal(true);
    const isFirebaseEnabled = signal(true);
    const cloneSharedTripMock = vi.fn().mockResolvedValue({ id: 'cloned-trip-99' });

    TestBed.configureTestingModule({
      imports: [PublicSharePageComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        {
          provide: AuthSessionService,
          useValue: {
            isFirebaseEnabled,
            isAuthenticated,
            isOfflineSession: signal(false),
            waitUntilReady: async () => undefined,
          },
        },
        {
          provide: TripilotApiService,
          useValue: {
            getPublicTrip: async () => ({
              title: 'Busan Share',
              destination_summary: 'Busan',
              country_codes: ['KR'],
              start_date: '2026-12-10',
              end_date: '2026-12-10',
              default_currency: 'KRW',
              cover_image_url: null,
              notes: null,
              visibility_policy: {
                include_booking_refs: false,
                include_notes: false,
                include_expenses: false,
                include_backup_options: false,
              },
              days: [],
            }),
            cloneSharedTrip: cloneSharedTripMock,
          },
        },
      ],
      deferBlockBehavior: DeferBlockBehavior.Manual,
    });
    TestBed.inject(I18nService).setLocale('en');
    vi.spyOn(TestBed.inject(ActivatedRoute).snapshot, 'paramMap', 'get').mockReturnValue(
      convertToParamMap({ shareToken: 'share-tok-7' }),
    );
    const router = TestBed.inject(Router);
    const navSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const fixture = TestBed.createComponent(PublicSharePageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const copyBtn = host.querySelector('.share-title-actions .copy-trip-btn') as HTMLButtonElement;
    expect(copyBtn.getAttribute('aria-label')).toBe('Copy to my trips');
    expect(copyBtn.querySelector('.copy-trip-label')?.textContent).toBe('Copy to my trips');

    copyBtn.click();
    await fixture.whenStable();
    expect(cloneSharedTripMock).toHaveBeenCalledWith('share-tok-7');
    expect(navSpy).toHaveBeenCalledWith(['/trips', 'cloned-trip-99']);

    // Unauthenticated viewer gets sign-in prompt label and redirects to /login with returnUrl.
    navSpy.mockClear();
    cloneSharedTripMock.mockClear();
    isAuthenticated.set(false);
    fixture.detectChanges();
    expect(copyBtn.getAttribute('aria-label')).toBe('Sign in to copy');
    expect(copyBtn.querySelector('.copy-trip-label')?.textContent).toBe('Sign in to copy');

    copyBtn.click();
    await fixture.whenStable();
    expect(cloneSharedTripMock).not.toHaveBeenCalled();
    expect(navSpy).toHaveBeenCalledWith(['/login'], { queryParams: { returnUrl: '/s/share-tok-7' } });

    // API failure shows inline alert instead of crashing.
    isAuthenticated.set(true);
    cloneSharedTripMock.mockRejectedValueOnce(new HttpErrorResponse({ status: 404 }));
    fixture.detectChanges();
    copyBtn.click();
    await fixture.whenStable();
    fixture.detectChanges();

    const alert = host.querySelector('.clone-error[role="alert"]') as HTMLElement;
    expect(alert).toBeTruthy();
    expect(alert.textContent).toContain('Share link not found, expired, or revoked.');

    // 401 redirects to /login?returnUrl=...; 403 redirects to /invite; 500/429 surface cloneErrGeneric.
    navSpy.mockClear();
    cloneSharedTripMock.mockRejectedValueOnce(new HttpErrorResponse({ status: 401 }));
    copyBtn.click();
    await fixture.whenStable();
    expect(navSpy).toHaveBeenCalledWith(['/login'], { queryParams: { returnUrl: '/s/share-tok-7' } });

    navSpy.mockClear();
    cloneSharedTripMock.mockRejectedValueOnce(new HttpErrorResponse({ status: 403 }));
    copyBtn.click();
    await fixture.whenStable();
    expect(navSpy).toHaveBeenCalledWith(['/invite']);

    for (const transientStatus of [500, 429]) {
      cloneSharedTripMock.mockRejectedValueOnce(new HttpErrorResponse({ status: transientStatus }));
      copyBtn.click();
      await fixture.whenStable();
      fixture.detectChanges();
      const genericAlert = host.querySelector('.clone-error[role="alert"]') as HTMLElement;
      expect(genericAlert.textContent).toContain(
        'Could not copy this trip right now. Please try again.',
      );
      expect(copyBtn.disabled).toBe(false);
    }
  });

  it('shows errInvalid for empty shareToken without network call and errNotFound strictly for 404 (PS-BUG-03 / T-22)', async () => {
    const getPublicTripMock = vi.fn().mockRejectedValue(new HttpErrorResponse({ status: 404 }));

    TestBed.configureTestingModule({
      imports: [PublicSharePageComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        {
          provide: TripilotApiService,
          useValue: { getPublicTrip: getPublicTripMock },
        },
      ],
      deferBlockBehavior: DeferBlockBehavior.Manual,
    });
    TestBed.inject(I18nService).setLocale('en');
    const route = TestBed.inject(ActivatedRoute);
    const paramSpy = vi
      .spyOn(route.snapshot, 'paramMap', 'get')
      .mockReturnValue(convertToParamMap({ shareToken: '   ' }));

    const emptyFixture = TestBed.createComponent(PublicSharePageComponent);
    emptyFixture.detectChanges();
    await emptyFixture.whenStable();
    emptyFixture.detectChanges();

    const emptyHost = emptyFixture.nativeElement as HTMLElement;
    expect(getPublicTripMock).not.toHaveBeenCalled();
    expect(emptyHost.querySelector('.empty-state')?.textContent).toContain('Invalid share link.');
    expect(emptyHost.querySelector('.retry-load-btn')).toBeNull();

    // 404 load failure shows errNotFound with no retry button.
    paramSpy.mockReturnValue(convertToParamMap({ shareToken: 'missing-tok' }));
    const notFoundFixture = TestBed.createComponent(PublicSharePageComponent);
    notFoundFixture.detectChanges();
    await notFoundFixture.whenStable();
    notFoundFixture.detectChanges();

    const notFoundHost = notFoundFixture.nativeElement as HTMLElement;
    expect(getPublicTripMock).toHaveBeenCalledWith('missing-tok');
    expect(notFoundHost.querySelector('.empty-state')?.textContent).toContain(
      'Share link not found, expired, or revoked.',
    );
    expect(notFoundHost.querySelector('.retry-load-btn')).toBeNull();
  });

  it('shows retryable transient error for 429/500 load failures and recovers on Retry click (PS-BUG-03 / T-22)', async () => {
    const publicTripPayload = {
      title: 'Recovered Busan Trip',
      destination_summary: 'Busan',
      country_codes: ['KR'],
      start_date: '2026-12-10',
      end_date: '2026-12-10',
      default_currency: 'KRW',
      cover_image_url: null,
      notes: null,
      visibility_policy: {
        include_booking_refs: false,
        include_notes: false,
        include_expenses: false,
        include_backup_options: false,
      },
      days: [],
    };
    const getPublicTripMock = vi
      .fn()
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 429 }))
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 500 }))
      .mockResolvedValueOnce(publicTripPayload);

    TestBed.configureTestingModule({
      imports: [PublicSharePageComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        {
          provide: TripilotApiService,
          useValue: { getPublicTrip: getPublicTripMock },
        },
      ],
      deferBlockBehavior: DeferBlockBehavior.Manual,
    });
    const i18n = TestBed.inject(I18nService);
    i18n.setLocale('en');
    vi.spyOn(TestBed.inject(ActivatedRoute).snapshot, 'paramMap', 'get').mockReturnValue(
      convertToParamMap({ shareToken: 'transient-tok' }),
    );

    const fixture = TestBed.createComponent(PublicSharePageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('.empty-state')?.textContent).toContain(
      'Could not load this shared itinerary right now. Please try again.',
    );
    const retryBtn = host.querySelector('.retry-load-btn') as HTMLButtonElement;
    expect(retryBtn).not.toBeNull();
    expect(retryBtn.textContent).toContain('Retry');

    // Retry #1 encounters 500 -> stays on transient error and translates in zh-TW.
    retryBtn.click();
    await fixture.whenStable();
    i18n.setLocale('zh-TW');
    fixture.detectChanges();

    expect(host.querySelector('.empty-state')?.textContent).toContain(
      '目前無法載入此分享行程，請稍後再試。',
    );
    const zhRetryBtn = host.querySelector('.retry-load-btn') as HTMLButtonElement;
    expect(zhRetryBtn.textContent).toContain('重試');

    // Retry #2 succeeds -> renders shared trip title.
    zhRetryBtn.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(getPublicTripMock).toHaveBeenCalledTimes(3);
    expect(host.querySelector('.share-title')?.textContent).toContain('Recovered Busan Trip');
    expect(host.querySelector('.retry-load-btn')).toBeNull();
  });
});
