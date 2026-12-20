import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { DeferBlockState, TestBed } from '@angular/core/testing';
import { MAT_FORM_FIELD_DEFAULT_OPTIONS } from '@angular/material/form-field';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { vi } from 'vitest';

import { TripilotApiService } from '../../core/api/tripilot-api.service';
import { provideTripilotDateAdapter } from '../../core/config/material-date-formats';
import { I18nService } from '../../core/i18n/i18n.service';
import { ItineraryItem, TripDetail } from '../../core/models/tripilot.models';
import { NetworkStatusService } from '../../core/network/network-status.service';
import { CURRENT_TIME_PROVIDER } from '../../core/utils/trip-context.utils';
import { ViewportService } from '../../core/utils/viewport.service';
import { AuthStore } from '../../state/auth.store';
import { ExpenseStore } from '../../state/expense.store';
import { ItineraryStore } from '../../state/itinerary.store';
import { ItineraryPageComponent } from './itinerary-page.component';

function makeItem(overrides: Partial<ItineraryItem>): ItineraryItem {
  return {
    id: 'item-1',
    day_option_id: 'opt-a',
    type: 'SPOT',
    sort_order: 0,
    title: 'Senso-ji Temple',
    start_time: '09:00',
    end_time: '11:00',
    timezone: null,
    address: 'Asakusa, Tokyo',
    latitude: 35.7148,
    longitude: 139.7967,
    google_maps_url: null,
    notes: null,
    details: {},
    choice_group_id: null,
    is_selected: true,
    ...overrides,
  };
}

function makeTrip(): TripDetail {
  return {
    id: 'trip-1',
    title: 'Tokyo Spring',
    destination_summary: 'Tokyo',
    country_codes: ['JP'],
    start_date: '2026-04-01',
    end_date: '2026-04-02',
    default_currency: 'JPY',
    cover_image_url: null,
    status: 'PLANNING',
    created_at: '2026-03-01T00:00:00Z',
    updated_at: '2026-03-01T00:00:00Z',
    notes: null,
    days: [
      {
        id: 'day-1',
        trip_id: 'trip-1',
        day_index: 1,
        date: '2026-04-01',
        title: 'Asakusa Walk',
        active_option_id: 'opt-a',
        notes: null,
        options: [
          {
            id: 'opt-a',
            trip_day_id: 'day-1',
            label: 'Plan A',
            sort_order: 0,
            summary_notes: null,
            cached_ground_distance_km: 12.4,
            cached_distance_is_approx: false,
            items: [makeItem({ id: 'item-a1', day_option_id: 'opt-a', title: 'Senso-ji Temple' })],
            route_segments: [],
          },
          {
            id: 'opt-b',
            trip_day_id: 'day-1',
            label: 'Plan B',
            sort_order: 1,
            summary_notes: null,
            cached_ground_distance_km: 18.4,
            cached_distance_is_approx: true,
            items: [
              makeItem({ id: 'item-b1', day_option_id: 'opt-b', title: 'Meiji Shrine', sort_order: 0 }),
              makeItem({ id: 'item-b2', day_option_id: 'opt-b', title: 'Shibuya Sky', sort_order: 1 }),
            ],
            route_segments: [],
          },
        ],
      },
    ],
  };
}

describe('ItineraryPageComponent', () => {
  let setActiveOptionSpy: ReturnType<typeof vi.fn>;
  let updateDaySpy: ReturnType<typeof vi.fn>;
  let getTripMock: ReturnType<typeof vi.fn>;
  let onlineSignal: ReturnType<typeof signal<boolean>>;
  let desktopSignal: ReturnType<typeof signal<boolean>>;
  let mockNow: Date;

  beforeEach(async () => {
    localStorage.clear();
    const trip = makeTrip();
    onlineSignal = signal(true);
    desktopSignal = signal(false);
    mockNow = new Date('2026-03-15T12:00:00Z');
    getTripMock = vi.fn(async () => trip);
    setActiveOptionSpy = vi.fn(async (dayId: string, optionId: string) => ({
      ...trip.days[0],
      id: dayId,
      active_option_id: optionId,
    }));
    updateDaySpy = vi.fn(async (dayId: string, payload: { title: string | null }) => ({
      ...trip.days[0],
      id: dayId,
      title: payload.title,
    }));

    await TestBed.configureTestingModule({
      imports: [ItineraryPageComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideTripilotDateAdapter(),
        {
          provide: MAT_FORM_FIELD_DEFAULT_OPTIONS,
          useValue: { appearance: 'outline', subscriptSizing: 'dynamic' },
        },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ tripId: 'trip-1' }) } },
        },
        {
          provide: ViewportService,
          useValue: { isDesktop: desktopSignal },
        },
        {
          provide: CURRENT_TIME_PROVIDER,
          useValue: () => mockNow,
        },
        {
          provide: NetworkStatusService,
          useValue: { isOnline: onlineSignal },
        },
        {
          provide: TripilotApiService,
          useValue: {
            getTrip: getTripMock,
            listExpenses: async () => ({
              trip_id: 'trip-1',
              home_currency: 'TWD',
              total_home_amount: '0',
              by_category: {},
              items: [],
            }),
            listShares: async () => [],
            setActiveOption: setActiveOptionSpy,
            updateDay: updateDaySpy,
          },
        },
      ],
    }).compileComponents();

    TestBed.inject(I18nService).setLocale('en');
    TestBed.inject(AuthStore).reset();
    TestBed.inject(ItineraryStore).reset();
    TestBed.inject(ExpenseStore).reset();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('renders day chapter, clean plan tabs without km, and diagonal split CTA buttons', async () => {
    const fixture = TestBed.createComponent(ItineraryPageComponent);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('.chapter-num')?.textContent?.trim()).toBe('Day 1');
    expect(host.querySelector('.day-chapter-title')?.textContent?.trim()).toBe('Asakusa Walk');

    const tabs = Array.from(host.querySelectorAll('.plan-bar .plan-pill')).map((el) =>
      el.textContent?.trim(),
    );
    expect(tabs).toEqual(['Plan A', 'Plan B']);
    expect(host.querySelector('.opt-km')).toBeNull();
    expect(host.querySelectorAll('.plan-bar .plan-actions .plan-icon-btn')).toHaveLength(2);
    expect(host.querySelector('.summary-meta .set-active-pill')).toBeNull();
    expect(host.querySelector('.summary-text')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      '1 stops · 12.4 km',
    );
    expect(host.querySelector('.split-cta .add-plan-btn')?.textContent).toContain('Add Plan');
    expect(host.querySelector('.split-cta .add-item-btn')?.textContent).toContain('Add Item');
  });

  it('switches to Plan B preview, shows inline Set Active pill without banner, and activates on click', async () => {
    const fixture = TestBed.createComponent(ItineraryPageComponent);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const planButtons = Array.from(
      host.querySelectorAll('.plan-bar .plan-pill'),
    ) as HTMLButtonElement[];
    planButtons[1].click();
    fixture.detectChanges();

    expect(host.querySelector('.activate-banner')).toBeNull();
    expect(host.querySelector('.summary-text')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      '2 stops · ~18.4 km',
    );

    const setActiveBtn = host.querySelector('.summary-meta .set-active-pill') as HTMLButtonElement;
    expect(setActiveBtn).not.toBeNull();
    expect(setActiveBtn.textContent?.trim()).toBe('Set Active');

    setActiveBtn.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(setActiveOptionSpy).toHaveBeenCalledWith('day-1', 'opt-b');
    expect(host.querySelector('.summary-meta .set-active-pill')).toBeNull();
  });

  it('opens Add Item and Add Plan modals from the split CTA bar', async () => {
    const fixture = TestBed.createComponent(ItineraryPageComponent);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;

    const addItemBtn = host.querySelector('.split-cta .add-item-btn') as HTMLButtonElement;
    addItemBtn.click();
    fixture.detectChanges();

    const typeOptions = Array.from(
      document.querySelectorAll<HTMLButtonElement>('.add-type-menu .add-type-option'),
    );
    expect(typeOptions).toHaveLength(6);

    const flightOption = typeOptions.find((btn) => btn.textContent?.includes('Flight'));
    expect(flightOption).toBeTruthy();
    flightOption!.click();
    fixture.detectChanges();

    expect(
      host.querySelector('app-item-form-modal .modal-title')?.textContent?.trim(),
    ).toBe('Add Flight');

    const closeItemBtn = host.querySelector('app-item-form-modal .close-btn') as HTMLButtonElement;
    closeItemBtn.click();
    fixture.detectChanges();

    const addPlanBtn = host.querySelector('.split-cta .add-plan-btn') as HTMLButtonElement;
    addPlanBtn.click();
    fixture.detectChanges();
    expect(
      host.querySelector('app-day-option-modals .modal-title')?.textContent?.trim(),
    ).toBe('Add Day Plan');
  });

  it('closes the Add Item type menu when scrolling past the close threshold', async () => {
    const fixture = TestBed.createComponent(ItineraryPageComponent);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const addItemBtn = host.querySelector('.split-cta .add-item-btn') as HTMLButtonElement;
    addItemBtn.click();
    fixture.detectChanges();

    expect(document.querySelector('.add-type-menu')).not.toBeNull();

    const origScrollY = Object.getOwnPropertyDescriptor(window, 'scrollY');
    try {
      Object.defineProperty(window, 'scrollY', { value: 40, configurable: true });
      document.dispatchEvent(new Event('scroll'));
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();
    } finally {
      if (origScrollY) {
        Object.defineProperty(window, 'scrollY', origScrollY);
      } else {
        Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
      }
    }

    expect(document.querySelector('.add-type-menu')).toBeNull();
  });

  it('ignores Enter during IME composition on day theme input and saves on confirmed Enter', async () => {
    const fixture = TestBed.createComponent(ItineraryPageComponent);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const titleBtn = host.querySelector('.day-chapter-title') as HTMLButtonElement;
    titleBtn.click();
    fixture.detectChanges();

    const textarea = host.querySelector('textarea.day-chapter-input') as HTMLTextAreaElement;
    expect(textarea).toBeTruthy();
    textarea.value = 'Ueno Park';
    textarea.dispatchEvent(new Event('input'));

    // Composing Enter must not blur or commit the edit.
    const imeEnter = new KeyboardEvent('keydown', { key: 'Enter', isComposing: true });
    textarea.dispatchEvent(imeEnter);
    fixture.detectChanges();
    expect(host.querySelector('textarea.day-chapter-input')).toBeTruthy();
    expect(updateDaySpy).not.toHaveBeenCalled();

    // Confirmed Enter blurs and persists the updated day title.
    const blurSpy = vi.spyOn(textarea, 'blur').mockImplementation(() => {
      textarea.dispatchEvent(new FocusEvent('blur'));
    });
    textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: false }));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(blurSpy).toHaveBeenCalled();
    expect(updateDaySpy).toHaveBeenCalledWith('day-1', { title: 'Ueno Park' });
  });

  it('navigates day tabs with ArrowRight/ArrowLeft and updates roving tabindex', async () => {
    const twoDayTrip = makeTrip();
    twoDayTrip.days.push({
      id: 'day-2',
      trip_id: 'trip-1',
      day_index: 2,
      date: '2026-04-02',
      title: 'Shibuya',
      active_option_id: 'opt-d2',
      notes: null,
      options: [
        {
          id: 'opt-d2',
          trip_day_id: 'day-2',
          label: 'Plan A',
          sort_order: 0,
          summary_notes: null,
          cached_ground_distance_km: 0,
          cached_distance_is_approx: false,
          items: [],
          route_segments: [],
        },
      ],
    });
    getTripMock.mockResolvedValueOnce(twoDayTrip);

    const fixture = TestBed.createComponent(ItineraryPageComponent);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const strip = host.querySelector('.day-strip[role="tablist"]') as HTMLElement;
    const tabs = () => Array.from(host.querySelectorAll<HTMLButtonElement>('[role="tab"]'));

    expect(tabs().map((t) => t.getAttribute('tabindex'))).toEqual(['0', '-1']);
    expect(tabs()[0].getAttribute('aria-selected')).toBe('true');

    tabs()[0].focus();
    strip.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges();

    expect(tabs()[1].getAttribute('aria-selected')).toBe('true');
    expect(tabs().map((t) => t.getAttribute('tabindex'))).toEqual(['-1', '0']);

    strip.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    fixture.detectChanges();

    expect(tabs()[0].getAttribute('aria-selected')).toBe('true');
  });

  it('navigates Add Item menu with ArrowDown/ArrowUp and restores focus on Escape', async () => {
    const fixture = TestBed.createComponent(ItineraryPageComponent);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const addItemBtn = host.querySelector('.split-cta .add-item-btn') as HTMLButtonElement;
    addItemBtn.click();
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();

    const menuEl = document.querySelector('.add-type-menu[role="menu"]') as HTMLElement;
    const items = Array.from(
      menuEl.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'),
    );
    expect(items.length).toBe(6);
    expect(document.activeElement).toBe(items[0]);

    menuEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    fixture.detectChanges();
    expect(document.activeElement).toBe(items[1]);

    menuEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    fixture.detectChanges();
    expect(document.activeElement).toBe(items[0]);

    const focusSpy = vi.spyOn(addItemBtn, 'focus');
    menuEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();

    expect(document.querySelector('.add-type-menu')).toBeNull();
    expect(focusSpy).toHaveBeenCalled();
  });

  it('disables write actions offline without duplicate subnav status pills or title tooltips on disabled buttons (T-34, T-39)', async () => {
    onlineSignal.set(false);
    const fixture = TestBed.createComponent(ItineraryPageComponent);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('.status-pill.offline')).toBeNull();
    expect(host.querySelector('.status-pill.syncing')).toBeNull();

    const shareBtn = host.querySelector('button[aria-label="Share"]') as HTMLButtonElement;
    expect(shareBtn.disabled).toBe(true);

    const disabledWithTitle = Array.from(
      host.querySelectorAll<HTMLButtonElement>('button[disabled]'),
    ).filter((btn) => btn.hasAttribute('title'));
    expect(disabledWithTitle).toEqual([]);
  });

  it('highlights Today active slot in destination timezone and scrolls into view only once', async () => {
    // 2026-04-01 00:30 UTC == 09:30 Asia/Tokyo, overlapping Senso-ji (09:00-11:00).
    mockNow = new Date('2026-04-01T00:30:00Z');
    const twoDayTrip = makeTrip();
    twoDayTrip.days.push({
      id: 'day-2',
      trip_id: 'trip-1',
      day_index: 2,
      date: '2026-04-02',
      title: 'Shibuya Walk',
      active_option_id: 'opt-d2',
      notes: null,
      options: [
        {
          id: 'opt-d2',
          trip_day_id: 'day-2',
          label: 'Plan A',
          sort_order: 0,
          summary_notes: null,
          cached_ground_distance_km: 5,
          cached_distance_is_approx: false,
          items: [makeItem({ id: 'item-d2', day_option_id: 'opt-d2', title: 'Harajuku' })],
          route_segments: [],
        },
      ],
    });
    getTripMock.mockResolvedValue(twoDayTrip);

    const scrollSpy = vi.fn();
    const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = scrollSpy;

    try {
      const fixture = TestBed.createComponent(ItineraryPageComponent);
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve, 0));
      await fixture.whenStable();
      fixture.detectChanges();

      const host = fixture.nativeElement as HTMLElement;
      expect(host.querySelector('.today-status-badge--current')?.textContent?.trim()).toBe('Now');

      const slotCallsAfterInit = scrollSpy.mock.calls.filter(
        (args) => (args[0] as ScrollIntoViewOptions | undefined)?.block === 'center',
      );
      expect(slotCallsAfterInit.length).toBe(1);

      // Selecting another item or returning to Today must not hijack scroll a second time.
      TestBed.inject(ItineraryStore).selectDay(2);
      fixture.detectChanges();
      await fixture.whenStable();
      expect(host.querySelector('.today-status-badge')).toBeNull();

      TestBed.inject(ItineraryStore).selectDay(1);
      fixture.detectChanges();
      await fixture.whenStable();
      const slotCallsLater = scrollSpy.mock.calls.filter(
        (args) => (args[0] as ScrollIntoViewOptions | undefined)?.block === 'center',
      );
      expect(slotCallsLater.length).toBe(1);
    } finally {
      HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
    }
  });

  it('switches days via mobile horizontal swipe and respects edge, vertical, desktop, and modal guards', async () => {
    const twoDayTrip = makeTrip();
    twoDayTrip.days.push({
      id: 'day-2',
      trip_id: 'trip-1',
      day_index: 2,
      date: '2026-04-02',
      title: 'Shibuya Walk',
      active_option_id: 'opt-d2',
      notes: null,
      options: [
        {
          id: 'opt-d2',
          trip_day_id: 'day-2',
          label: 'Plan A',
          sort_order: 0,
          summary_notes: null,
          cached_ground_distance_km: 5,
          cached_distance_is_approx: false,
          items: [makeItem({ id: 'item-d2', day_option_id: 'opt-d2', title: 'Harajuku' })],
          route_segments: [],
        },
      ],
    });
    getTripMock.mockResolvedValue(twoDayTrip);
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });

    const fixture = TestBed.createComponent(ItineraryPageComponent);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    const store = TestBed.inject(ItineraryStore);
    const host = fixture.nativeElement as HTMLElement;
    const timelineScroll = host.querySelector('.timeline-scroll') as HTMLElement;
    const cardTarget = host.querySelector('.card-title') as HTMLElement;

    const dispatchSwipe = (
      target: EventTarget,
      start: { x: number; y: number },
      end: { x: number; y: number },
      extraTouches: { x: number; y: number }[] = [],
    ): void => {
      const toPoint = (pt: { x: number; y: number }) => ({
        clientX: pt.x,
        clientY: pt.y,
        pageX: pt.x,
        pageY: pt.y,
      });
      const startTouches = [toPoint(start), ...extraTouches.map(toPoint)];
      const startEvent = Object.assign(new Event('touchstart', { bubbles: true }), {
        touches: startTouches,
        targetTouches: startTouches,
        changedTouches: startTouches,
      });
      target.dispatchEvent(startEvent);

      const endPoint = toPoint(end);
      const endEvent = Object.assign(new Event('touchend', { bubbles: true }), {
        touches: [],
        targetTouches: [],
        changedTouches: [endPoint],
      });
      target.dispatchEvent(endEvent);
      fixture.detectChanges();
    };

    expect(store.selectedDayIndex()).toBe(1);

    // Swipe right on Day 1 does not wrap.
    dispatchSwipe(cardTarget, { x: 100, y: 240 }, { x: 220, y: 245 });
    expect(store.selectedDayIndex()).toBe(1);

    // Edge-start swipe (x < 28) is ignored.
    dispatchSwipe(cardTarget, { x: 15, y: 240 }, { x: 180, y: 245 });
    expect(store.selectedDayIndex()).toBe(1);

    // Vertical scroll gesture is ignored.
    dispatchSwipe(cardTarget, { x: 240, y: 200 }, { x: 170, y: 340 });
    expect(store.selectedDayIndex()).toBe(1);

    // Multi-touch is ignored.
    dispatchSwipe(cardTarget, { x: 240, y: 240 }, { x: 140, y: 240 }, [{ x: 260, y: 260 }]);
    expect(store.selectedDayIndex()).toBe(1);

    // Valid swipe left advances Day 1 -> Day 2.
    dispatchSwipe(cardTarget, { x: 260, y: 240 }, { x: 150, y: 245 });
    expect(store.selectedDayIndex()).toBe(2);
    expect(host.querySelector('.day-content-stage')?.classList.contains('day-enter-next')).toBe(true);

    // Swipe left on last day does not wrap.
    const day2Target = host.querySelector('.day-chapter-kicker') ?? timelineScroll;
    dispatchSwipe(day2Target, { x: 260, y: 240 }, { x: 150, y: 245 });
    expect(store.selectedDayIndex()).toBe(2);

    // Blocked when mobile map sheet is open.
    store.setMobileMapOpen(true);
    dispatchSwipe(day2Target, { x: 120, y: 240 }, { x: 240, y: 245 });
    expect(store.selectedDayIndex()).toBe(2);
    store.setMobileMapOpen(false);

    // Ignored on desktop viewport.
    desktopSignal.set(true);
    dispatchSwipe(day2Target, { x: 120, y: 240 }, { x: 240, y: 245 });
    expect(store.selectedDayIndex()).toBe(2);
    desktopSignal.set(false);

    // Valid swipe right goes Day 2 -> Day 1.
    dispatchSwipe(day2Target, { x: 120, y: 240 }, { x: 240, y: 245 });
    expect(store.selectedDayIndex()).toBe(1);
    expect(host.querySelector('.day-content-stage')?.classList.contains('day-enter-prev')).toBe(true);
  });

  it('aborts day swipe after mid-gesture vertical scroll (> 24px) even when finger drifts horizontally near startY', async () => {
    const twoDayTrip = makeTrip();
    twoDayTrip.days.push({
      id: 'day-2',
      trip_id: 'trip-1',
      day_index: 2,
      date: '2026-04-02',
      title: 'Shibuya Walk',
      active_option_id: 'opt-d2',
      notes: null,
      options: [
        {
          id: 'opt-d2',
          trip_day_id: 'day-2',
          label: 'Plan A',
          sort_order: 0,
          summary_notes: null,
          cached_ground_distance_km: 5,
          cached_distance_is_approx: false,
          items: [makeItem({ id: 'item-d2', day_option_id: 'opt-d2', title: 'Harajuku' })],
          route_segments: [],
        },
      ],
    });
    getTripMock.mockResolvedValue(twoDayTrip);
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });

    const fixture = TestBed.createComponent(ItineraryPageComponent);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    const store = TestBed.inject(ItineraryStore);
    const host = fixture.nativeElement as HTMLElement;
    const cardTarget = host.querySelector('.card-title') as HTMLElement;

    const toPoint = (pt: { x: number; y: number }) => ({
      clientX: pt.x,
      clientY: pt.y,
      pageX: pt.x,
      pageY: pt.y,
    });
    const emitTouch = (type: 'touchstart' | 'touchmove' | 'touchend', pt: { x: number; y: number }) => {
      const point = toPoint(pt);
      const activeTouches = type === 'touchend' ? [] : [point];
      cardTarget.dispatchEvent(
        Object.assign(new Event(type, { bubbles: true }), {
          touches: activeTouches,
          targetTouches: activeTouches,
          changedTouches: [point],
        }),
      );
    };

    expect(store.selectedDayIndex()).toBe(1);

    // Scroll 60px down, then drift 110px left back near startY: must NOT switch days.
    emitTouch('touchstart', { x: 260, y: 200 });
    emitTouch('touchmove', { x: 255, y: 260 });
    emitTouch('touchmove', { x: 150, y: 205 });
    emitTouch('touchend', { x: 150, y: 205 });
    fixture.detectChanges();
    expect(store.selectedDayIndex()).toBe(1);

    // Crisp horizontal swipe with small 8px vertical jitter switches Day 1 -> Day 2.
    emitTouch('touchstart', { x: 260, y: 240 });
    emitTouch('touchmove', { x: 210, y: 248 });
    emitTouch('touchmove', { x: 150, y: 244 });
    emitTouch('touchend', { x: 150, y: 244 });
    fixture.detectChanges();
    expect(store.selectedDayIndex()).toBe(2);
  });

  it('opens local-name showcard and copies local name from MobileMapSheet Split Pill', async () => {
    const writeTextSpy = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextSpy },
    });

    const trip = makeTrip();
    trip.days[0].options[0].items[0] = makeItem({
      id: 'item-a1',
      day_option_id: 'opt-a',
      title: 'Senso-ji Temple',
      details: { local_name: '浅草寺' },
    });
    getTripMock.mockResolvedValue(trip);

    const fixture = TestBed.createComponent(ItineraryPageComponent);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    const store = TestBed.inject(ItineraryStore);
    store.selectItem('item-a1');
    store.setMobileMapOpen(true);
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
    expect(writeTextSpy).toHaveBeenCalledWith('浅草寺');

    mainBtn.click();
    fixture.detectChanges();
    await fixture.whenStable();

    const dialog = host.querySelector('app-local-name-card-modal [role="dialog"]') as HTMLElement;
    expect(dialog).toBeTruthy();
    expect(dialog.textContent).toContain('浅草寺');
  });

  it('marks only the day matching destinationNow().isoDate with .day-chip.is-today', async () => {
    // 2026-04-01 00:30 UTC == 09:30 Asia/Tokyo -> matches Day 1 (2026-04-01), not Day 2 (2026-04-02).
    mockNow = new Date('2026-04-01T00:30:00Z');
    const twoDayTrip = makeTrip();
    twoDayTrip.days.push({
      id: 'day-2',
      trip_id: 'trip-1',
      day_index: 2,
      date: '2026-04-02',
      title: 'Shibuya Walk',
      active_option_id: 'opt-d2',
      notes: null,
      options: [
        {
          id: 'opt-d2',
          trip_day_id: 'day-2',
          label: 'Plan A',
          sort_order: 0,
          summary_notes: null,
          cached_ground_distance_km: 5,
          cached_distance_is_approx: false,
          items: [makeItem({ id: 'item-d2', day_option_id: 'opt-d2', title: 'Harajuku' })],
          route_segments: [],
        },
      ],
    });
    getTripMock.mockResolvedValue(twoDayTrip);

    const fixture = TestBed.createComponent(ItineraryPageComponent);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const chips = Array.from(host.querySelectorAll<HTMLButtonElement>('.day-chip'));
    expect(chips).toHaveLength(2);
    expect(chips[0].classList.contains('is-today')).toBe(true);
    expect(chips[0].getAttribute('aria-current')).toBe('date');
    expect(chips[1].classList.contains('is-today')).toBe(false);
    expect(chips[1].getAttribute('aria-current')).toBeNull();
  });
});
