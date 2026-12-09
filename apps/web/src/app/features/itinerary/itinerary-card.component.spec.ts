import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';

import { I18nService } from '../../core/i18n/i18n.service';
import { ItineraryItem } from '../../core/models/tripilot.models';
import {
  LOCAL_NAV_MAP_STORAGE_KEY,
  NAVER_MAP_OPENER,
  NavigationPreferenceService,
  NaverMapOpener,
} from '../../core/services/navigation-preference.service';
import { ItineraryCardComponent } from './itinerary-card.component';

function makeItem(overrides: Partial<ItineraryItem>): ItineraryItem {
  return {
    id: 'item-1',
    day_option_id: 'opt-1',
    type: 'SPOT',
    sort_order: 0,
    title: 'Senso-ji Temple',
    start_time: '09:30',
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

describe('ItineraryCardComponent', () => {
  let writeTextMock: ReturnType<typeof vi.fn>;
  let openNaverMock: ReturnType<typeof vi.fn<NaverMapOpener>>;

  beforeEach(async () => {
    openNaverMock = vi.fn<NaverMapOpener>(() => () => {});
    writeTextMock = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    await TestBed.configureTestingModule({
      imports: [ItineraryCardComponent],
      providers: [provideRouter([]), { provide: NAVER_MAP_OPENER, useValue: openNaverMock }],
    }).compileComponents();
    TestBed.inject(I18nService).setLocale('en');
    TestBed.inject(NavigationPreferenceService).setUseLocalMapApp(true);
  });

  afterEach(() => {
    localStorage.removeItem(LOCAL_NAV_MAP_STORAGE_KEY);
  });

  it('renders a SPOT pin and emits cardClicked and logExpense without bubbling', async () => {
    const spot = makeItem({ id: 'spot-1', type: 'SPOT', title: 'Senso-ji Temple' });
    const fixture = TestBed.createComponent(ItineraryCardComponent);
    fixture.componentRef.setInput('item', spot);
    fixture.componentRef.setInput('pinOrder', 2);
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    const badge = host.querySelector('.pin-badge');
    expect(badge?.textContent?.trim()).toBe('2');
    expect(badge?.getAttribute('data-type')).toBe('SPOT');
    expect(host.querySelector('.type-dot')).toBeNull();
    expect(host.querySelector('.card-title')?.textContent?.trim()).toBe('Senso-ji Temple');

    const clickedIds: string[] = [];
    const loggedItems: ItineraryItem[] = [];
    fixture.componentInstance.cardClicked.subscribe((id) => clickedIds.push(id));
    fixture.componentInstance.logExpense.subscribe((item) => loggedItems.push(item));

    const card = host.querySelector('.standard-card') as HTMLElement;
    card.click();
    expect(clickedIds).toEqual(['spot-1']);

    const expenseBtn = host.querySelector('.expense-trigger') as HTMLButtonElement;
    expenseBtn.click();
    expect(loggedItems).toEqual([spot]);
    expect(clickedIds).toEqual(['spot-1']);

    // Keyboard Enter on card selects it, while Enter on inner button does not re-emit cardClicked.
    card.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(clickedIds).toEqual(['spot-1', 'spot-1']);
    expenseBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(clickedIds).toEqual(['spot-1', 'spot-1']);
  });

  it('renders LOCAL_TRANSIT as a single-line pill with overflow menu ordering controls', async () => {
    const transit = makeItem({
      id: 'lt-1',
      type: 'LOCAL_TRANSIT',
      title: 'Ginza Line to Asakusa',
      address: null,
      latitude: null,
      longitude: null,
      details: { duration_minutes: 12 },
    });
    const fixture = TestBed.createComponent(ItineraryCardComponent);
    fixture.componentRef.setInput('item', transit);
    fixture.componentRef.setInput('canMoveUp', false);
    fixture.componentRef.setInput('canMoveDown', true);
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('.connector-pill')).toBeTruthy();
    expect(host.querySelector('.connector-title')?.textContent?.trim()).toBe(
      'Ginza Line to Asakusa',
    );
    expect(host.querySelector('.connector-dur')?.textContent).toContain('12 min');

    const menuBtn = host.querySelector('.connector-menu-btn') as HTMLButtonElement;
    expect(menuBtn.getAttribute('aria-expanded')).toBe('false');
    menuBtn.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(menuBtn.getAttribute('aria-expanded')).toBe('true');
    const menuItems = Array.from(
      document.querySelectorAll('.action-menu-item[role="menuitem"]'),
    ) as HTMLButtonElement[];
    expect(menuItems.length).toBe(4);
    expect(menuItems[0].disabled).toBe(true);
    expect(menuItems[1].disabled).toBe(false);

    const movedDown: ItineraryItem[] = [];
    fixture.componentInstance.moveDown.subscribe((item) => movedDown.push(item));
    menuItems[1].click();
    fixture.detectChanges();

    expect(movedDown).toEqual([transit]);
    expect(document.querySelector('.action-menu')).toBeNull();
    // Ordering controls stay inside the overflow menu so the transit title is not compressed.
    expect(host.querySelector('.connector-order')).toBeNull();
  });

  it('shows type-dot only when a standard card has no map pinOrder', async () => {
    const food = makeItem({
      id: 'food-1',
      type: 'FOOD',
      title: 'Night Market Stall',
      latitude: null,
      longitude: null,
    });
    const fixture = TestBed.createComponent(ItineraryCardComponent);
    fixture.componentRef.setInput('item', food);
    fixture.componentRef.setInput('pinOrder', null);
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('.pin-badge')).toBeNull();
    expect(host.querySelector('.type-dot')?.getAttribute('data-type')).toBe('FOOD');
  });

  it('renders passive footer details as quiet inline text while keeping interactive links', async () => {
    const stay = makeItem({
      id: 'stay-1',
      type: 'RESERVED_TRANSIT',
      title: 'Nozomi 12',
      details: {
        line_or_train_no: 'Shinkansen Nozomi 12',
        seat: 'Car 7 · 12A',
        confirmation_code: 'JR-8891',
        free_cancellation_deadline: '2026-04-01',
        attachments: [{ name: 'Ticket.pdf', url: 'https://drive.google.com/file/d/abc/view' }],
      },
    });
    const fixture = TestBed.createComponent(ItineraryCardComponent);
    fixture.componentRef.setInput('item', stay);
    fixture.componentRef.setInput('tripId', 'trip-1');
    fixture.componentRef.setInput('expenseSummary', {
      count: 1,
      totalHome: 3200,
      currencyHome: 'TWD',
    });
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('.meta-chip')).toBeNull();
    const metaItems = Array.from(host.querySelectorAll('.footer-meta .meta-item')).map((el) =>
      el.textContent?.trim(),
    );
    expect(metaItems).toEqual([
      'Shinkansen Nozomi 12',
      'Car 7 · 12A',
      'Confirmation JR-8891',
      'Free cancel by 2026-04-01',
    ]);
    expect(host.querySelector('.footer-meta .meta-item.alert')?.textContent?.trim()).toBe(
      'Free cancel by 2026-04-01',
    );
    expect(host.querySelector('a.attachment-chip')?.textContent).toContain('Ticket.pdf');
    expect(host.querySelector('a.head-expense-pill')?.textContent).toContain('TWD 3,200');
  });

  it('closes an open card action menu when another card action menu is opened', async () => {
    const fixtureA = TestBed.createComponent(ItineraryCardComponent);
    const fixtureB = TestBed.createComponent(ItineraryCardComponent);
    fixtureA.componentRef.setInput('item', makeItem({ id: 'card-a', title: 'Stop A' }));
    fixtureB.componentRef.setInput('item', makeItem({ id: 'card-b', title: 'Stop B' }));
    fixtureA.detectChanges();
    fixtureB.detectChanges();
    await fixtureA.whenStable();
    await fixtureB.whenStable();

    const btnA = (fixtureA.nativeElement as HTMLElement).querySelector(
      '.head-menu-btn',
    ) as HTMLButtonElement;
    const btnB = (fixtureB.nativeElement as HTMLElement).querySelector(
      '.head-menu-btn',
    ) as HTMLButtonElement;

    btnA.click();
    fixtureA.detectChanges();
    await fixtureA.whenStable();
    expect(document.querySelectorAll('.action-menu')).toHaveLength(1);
    expect(btnA.getAttribute('aria-expanded')).toBe('true');

    btnB.click();
    fixtureA.detectChanges();
    fixtureB.detectChanges();
    await fixtureB.whenStable();

    expect(document.querySelectorAll('.action-menu')).toHaveLength(1);
    expect(btnA.getAttribute('aria-expanded')).toBe('false');
    expect(btnB.getAttribute('aria-expanded')).toBe('true');
  });

  it('keeps Google Maps link and 3-item venue menu for non-Korea targets', async () => {
    const spot = makeItem({ id: 'spot-jp', latitude: 35.7148, longitude: 139.7967 });
    const fixture = TestBed.createComponent(ItineraryCardComponent);
    fixture.componentRef.setInput('item', spot);
    fixture.componentRef.setInput('tripCountryCodes', ['JP']);
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    const navLink = host.querySelector('.head-actions a.head-nav-btn') as HTMLAnchorElement;
    expect(navLink).toBeTruthy();
    expect(navLink.getAttribute('href')).toContain('google.com/maps');
    expect(host.querySelector('.head-actions button.head-nav-btn')).toBeNull();

    (host.querySelector('.head-menu-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();

    const menuItems = Array.from(
      document.querySelectorAll('.action-menu .action-menu-item[role="menuitem"]'),
    );
    expect(menuItems.length).toBe(3);
  });

  it('switches to Naver Map button without extra header buttons and adds Google Maps backup to menu for KR targets', async () => {
    const spot = makeItem({
      id: 'spot-kr',
      title: 'N Seoul Tower',
      address: '105 Namsangongwon-gil, Yongsan-gu, Seoul',
      latitude: 37.5512,
      longitude: 126.9882,
      details: { local_name: '남산서울타워' },
    });
    const fixture = TestBed.createComponent(ItineraryCardComponent);
    fixture.componentRef.setInput('item', spot);
    fixture.componentRef.setInput('tripCountryCodes', ['KR']);
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('.head-actions a.head-nav-btn')).toBeNull();
    const navBtn = host.querySelector('.head-actions button.head-nav-btn') as HTMLButtonElement;
    expect(navBtn).toBeTruthy();
    expect(navBtn.getAttribute('aria-label')).toBe('Navigate with Naver Map');
    // Only the single nav button and expense button sit directly in .head-actions alongside the menu trigger.
    expect(host.querySelectorAll('.head-actions > a, .head-actions > button').length).toBe(2);

    navBtn.click();
    expect(openNaverMock).toHaveBeenCalledTimes(1);
    const navArg = openNaverMock.mock.calls[0][0];
    expect(navArg.appUrl).toContain('nmap://route/public?');
    expect(navArg.appUrl).toContain('appname=tripilot');
    expect(navArg.webUrl).toContain('https://map.naver.com/p/search/');

    (host.querySelector('.head-menu-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();

    const backupLink = document.querySelector(
      '.action-menu a.action-menu-item[role="menuitem"]',
    ) as HTMLAnchorElement;
    expect(backupLink).toBeTruthy();
    expect(backupLink.textContent).toContain('Open in Google Maps');
    expect(backupLink.getAttribute('href')).toContain('google.com/maps');
  });

  it('detects Korea bbox automatically even when tripCountryCodes is empty', async () => {
    const busanSpot = makeItem({
      id: 'spot-busan',
      title: 'Haeundae Beach',
      latitude: 35.1587,
      longitude: 129.1604,
    });
    const fixture = TestBed.createComponent(ItineraryCardComponent);
    fixture.componentRef.setInput('item', busanSpot);
    fixture.componentRef.setInput('tripCountryCodes', []);
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('.head-actions button.head-nav-btn')).toBeTruthy();
    expect(host.querySelector('.head-actions a.head-nav-btn')).toBeNull();
  });

  it('switches LOCAL_TRANSIT connector to Naver Map button and Google Maps menu backup for KR targets', async () => {
    const transit = makeItem({
      id: 'lt-kr',
      type: 'LOCAL_TRANSIT',
      title: 'Line 2 to Hongdae',
      address: '홍대입구역',
      latitude: null,
      longitude: null,
      details: { duration_minutes: 15 },
    });
    const fixture = TestBed.createComponent(ItineraryCardComponent);
    fixture.componentRef.setInput('item', transit);
    fixture.componentRef.setInput('tripCountryCodes', ['KR']);
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('a.connector-link')).toBeNull();
    const navBtn = host.querySelector('button.connector-link') as HTMLButtonElement;
    expect(navBtn).toBeTruthy();
    navBtn.click();
    expect(openNaverMock).toHaveBeenCalledTimes(1);
    expect(openNaverMock.mock.calls[0][0].appUrl).toContain('nmap://search?');

    (host.querySelector('.connector-menu-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();

    const backupLink = document.querySelector(
      '.action-menu a.action-menu-item[role="menuitem"]',
    ) as HTMLAnchorElement;
    expect(backupLink).toBeTruthy();
    expect(backupLink.textContent).toContain('Open in Google Maps');
  });

  it('renders Split Pill with two sibling buttons that emit showLocalNameCard or copy without cardClicked even in readOnly', async () => {
    const spot = makeItem({
      id: 'spot-pill',
      title: 'Myeongdong Kyoja',
      details: { local_name: '명동교자' },
    });
    const fixture = TestBed.createComponent(ItineraryCardComponent);
    fixture.componentRef.setInput('item', spot);
    fixture.componentRef.setInput('readOnly', true);
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    const pill = host.querySelector('.local-name-pill') as HTMLElement;
    expect(pill).toBeTruthy();
    const siblingButtons = Array.from(pill.children).filter(
      (el) => el.tagName === 'BUTTON',
    ) as HTMLButtonElement[];
    expect(siblingButtons.length).toBe(2);
    expect(pill.querySelector('button button')).toBeNull();

    const clicked: string[] = [];
    const shown: ItineraryItem[] = [];
    fixture.componentInstance.cardClicked.subscribe((id) => clicked.push(id));
    fixture.componentInstance.showLocalNameCard.subscribe((item) => shown.push(item));

    const mainBtn = pill.querySelector('.local-pill-main') as HTMLButtonElement;
    const copyBtn = pill.querySelector('.local-pill-copy') as HTMLButtonElement;
    expect(mainBtn.textContent?.trim()).toBe('명동교자');
    expect(mainBtn.querySelector('.local-pill-expand-ico')).toBeNull();

    mainBtn.click();
    expect(shown).toEqual([spot]);
    expect(clicked).toEqual([]);

    copyBtn.click();
    await Promise.resolve();
    fixture.detectChanges();

    expect(writeTextMock).toHaveBeenCalledWith('명동교자');
    expect(clicked).toEqual([]);
    expect(shown).toEqual([spot]);
    expect(copyBtn.classList.contains('is-copied')).toBe(true);
    expect(copyBtn.querySelector('.ms-icon')?.textContent?.trim()).toBe('check');
  });

  it('uses Google Maps and omits menu backup for Korea targets when local map auto-switch is disabled', async () => {
    const navPref = TestBed.inject(NavigationPreferenceService);
    navPref.setUseLocalMapApp(false);

    const spot = makeItem({
      id: 'spot-kr-off',
      title: 'Gyeongbokgung Palace',
      latitude: 37.5796,
      longitude: 126.977,
    });
    const fixture = TestBed.createComponent(ItineraryCardComponent);
    fixture.componentRef.setInput('item', spot);
    fixture.componentRef.setInput('tripCountryCodes', ['KR']);
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('.head-actions button.head-nav-btn')).toBeNull();
    const navLink = host.querySelector('.head-actions a.head-nav-btn') as HTMLAnchorElement;
    expect(navLink).toBeTruthy();
    expect(navLink.getAttribute('href')).toContain('google.com/maps');

    (host.querySelector('.head-menu-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(
      document.querySelector('.action-menu a.action-menu-item[role="menuitem"]'),
    ).toBeNull();
  });

  it('renders restrained Today status badges across venue, flight, and transit cards', async () => {
    const venue = makeItem({ id: 'v-1', type: 'SPOT', title: 'Bukchon' });
    const fixture = TestBed.createComponent(ItineraryCardComponent);
    fixture.componentRef.setInput('item', venue);
    fixture.componentRef.setInput('todayStatus', 'current');
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('.standard-card')?.classList.contains('today-current')).toBe(true);
    expect(host.querySelector('.today-status-badge--current')?.textContent?.trim()).toBe('Now');

    const flight = makeItem({
      id: 'f-1',
      type: 'FLIGHT',
      title: 'BR160',
      details: { flight_number: 'BR160', origin_iata: 'TPE', dest_iata: 'ICN' },
    });
    fixture.componentRef.setInput('item', flight);
    fixture.componentRef.setInput('todayStatus', 'next');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(host.querySelector('.flight-card')?.classList.contains('today-next')).toBe(true);
    expect(
      host.querySelector('.today-status-badge--on-dark.today-status-badge--next')?.textContent?.trim(),
    ).toBe('Up Next');

    const transit = makeItem({
      id: 't-1',
      type: 'LOCAL_TRANSIT',
      title: 'AREX Express',
    });
    fixture.componentRef.setInput('item', transit);
    fixture.componentRef.setInput('todayStatus', 'current');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(host.querySelector('.connector-pill')?.classList.contains('today-current')).toBe(true);
    expect(host.querySelector('.today-status-badge--current')?.textContent?.trim()).toBe('Now');
  });

  it('uses near_me icon on LOCAL_TRANSIT Google Maps link for non-Korea targets', async () => {
    const transit = makeItem({
      id: 'lt-jp',
      type: 'LOCAL_TRANSIT',
      title: 'Ginza Line to Asakusa',
      address: 'Asakusa Station',
      latitude: 35.7107,
      longitude: 139.7983,
      details: { duration_minutes: 12 },
    });
    const fixture = TestBed.createComponent(ItineraryCardComponent);
    fixture.componentRef.setInput('item', transit);
    fixture.componentRef.setInput('tripCountryCodes', ['JP']);
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    const gmapsLink = host.querySelector('a.connector-link') as HTMLAnchorElement;
    expect(gmapsLink).toBeTruthy();
    expect(gmapsLink.getAttribute('href')).toContain('google.com/maps');
    expect(gmapsLink.querySelector('.ms-icon')?.textContent?.trim()).toBe('near_me');
  });

  it('linkifies HTTP(S) URLs in venue notes without bubbling cardClicked and leaves unsafe schemes as text', async () => {
    const spot = makeItem({
      id: 'spot-notes',
      type: 'SPOT',
      title: 'Bujebi',
      notes: 'NAVER https://naver.me/FG3cSXpu；首選\nUnsafe javascript:alert(1)',
    });
    const fixture = TestBed.createComponent(ItineraryCardComponent);
    fixture.componentRef.setInput('item', spot);
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    const notesEl = host.querySelector('.card-notes') as HTMLElement;
    expect(notesEl).toBeTruthy();

    const links = Array.from(notesEl.querySelectorAll('a.note-link')) as HTMLAnchorElement[];
    expect(links.length).toBe(1);
    expect(links[0].getAttribute('href')).toBe('https://naver.me/FG3cSXpu');
    expect(links[0].getAttribute('target')).toBe('_blank');
    expect(links[0].getAttribute('rel')).toBe('noopener noreferrer');
    expect(links[0].textContent).toBe('https://naver.me/FG3cSXpu');
    expect(notesEl.textContent).toContain('NAVER https://naver.me/FG3cSXpu；首選');
    expect(notesEl.textContent).toContain('Unsafe javascript:alert(1)');

    const clickedIds: string[] = [];
    fixture.componentInstance.cardClicked.subscribe((id) => clickedIds.push(id));
    links[0].addEventListener('click', (e) => e.preventDefault());
    links[0].click();
    expect(clickedIds).toEqual([]);
  });
});
