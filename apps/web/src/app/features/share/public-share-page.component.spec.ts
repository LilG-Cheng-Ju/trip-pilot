import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';

import { ViewportService } from '../../core/utils/viewport.service';
import { PublicSharePageComponent } from './public-share-page.component';

describe('PublicSharePageComponent', () => {
  it('omits desktop map pane on mobile viewports so only one WebGL context can mount', () => {
    TestBed.configureTestingModule({
      imports: [PublicSharePageComponent],
      providers: [provideRouter([]), provideHttpClient()],
    });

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
    });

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
});
