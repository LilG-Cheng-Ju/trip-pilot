import { DeferBlockBehavior, DeferBlockState, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';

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
});
