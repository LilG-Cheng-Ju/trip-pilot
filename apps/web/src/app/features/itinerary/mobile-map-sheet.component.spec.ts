import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { I18nService } from '../../core/i18n/i18n.service';
import { ItineraryItem } from '../../core/models/tripilot.models';
import {
  LOCAL_NAV_MAP_STORAGE_KEY,
  NAVER_MAP_OPENER,
  NavigationPreferenceService,
  NaverMapOpener,
} from '../../core/services/navigation-preference.service';
import { ModalStackService } from '../../shared/modal-stack.service';
import { MobileMapSheetComponent } from './mobile-map-sheet.component';

function makeSpot(overrides: Partial<ItineraryItem> = {}): ItineraryItem {
  return {
    id: 'spot-1',
    day_option_id: 'opt-1',
    type: 'SPOT',
    sort_order: 0,
    title: 'Gyeongbokgung Palace',
    start_time: '09:00',
    end_time: '11:00',
    timezone: null,
    address: '161 Sajik-ro, Jongno-gu, Seoul',
    latitude: 37.5796,
    longitude: 126.977,
    google_maps_url: null,
    notes: null,
    details: { local_name: '경복궁' },
    choice_group_id: null,
    is_selected: true,
    ...overrides,
  };
}

describe('MobileMapSheetComponent', () => {
  let openNaverMock: ReturnType<typeof vi.fn<NaverMapOpener>>;

  beforeEach(async () => {
    openNaverMock = vi.fn<NaverMapOpener>(() => () => {});
    await TestBed.configureTestingModule({
      imports: [MobileMapSheetComponent],
      providers: [{ provide: NAVER_MAP_OPENER, useValue: openNaverMock }],
    }).compileComponents();
    TestBed.inject(I18nService).setLocale('en');
    TestBed.inject(NavigationPreferenceService).setUseLocalMapApp(true);
  });

  afterEach(() => {
    localStorage.removeItem(LOCAL_NAV_MAP_STORAGE_KEY);
  });

  it('closes when the sheet header is dragged downward past the threshold and springs back on short pulls', async () => {
    const fixture = TestBed.createComponent(MobileMapSheetComponent);
    fixture.componentRef.setInput('dayLabel', 'Day 1 · 04-01');
    fixture.detectChanges();
    await fixture.whenStable();

    let closeCount = 0;
    fixture.componentInstance.closed.subscribe(() => {
      closeCount += 1;
    });

    const host = fixture.nativeElement as HTMLElement;
    const bar = host.querySelector('.sheet-bar') as HTMLElement;

    // Short pull (< 84px) springs back without closing.
    bar.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientY: 100, button: 0, bubbles: true }));
    bar.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientY: 140, bubbles: true }));
    bar.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientY: 140, bubbles: true }));
    fixture.detectChanges();
    expect(closeCount).toBe(0);

    // Full swipe down (>= 84px) emits closed.
    bar.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 2, clientY: 100, button: 0, bubbles: true }));
    bar.dispatchEvent(new PointerEvent('pointermove', { pointerId: 2, clientY: 210, bubbles: true }));
    bar.dispatchEvent(new PointerEvent('pointerup', { pointerId: 2, clientY: 210, bubbles: true }));
    fixture.detectChanges();
    expect(closeCount).toBe(1);
  });

  it('hides non-destructively when open=false and ignores Escape while closed', async () => {
    const fixture = TestBed.createComponent(MobileMapSheetComponent);
    fixture.componentRef.setInput('open', false);
    fixture.detectChanges();
    await fixture.whenStable();

    let closeCount = 0;
    fixture.componentInstance.closed.subscribe(() => {
      closeCount += 1;
    });

    const host = fixture.nativeElement as HTMLElement;
    const sheet = host.querySelector('.mobile-map-sheet') as HTMLElement;
    expect(sheet.classList.contains('is-closed')).toBe(true);
    expect(sheet.getAttribute('aria-hidden')).toBe('true');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(closeCount).toBe(0);

    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(sheet.classList.contains('is-closed')).toBe(false);
    expect(sheet.getAttribute('aria-hidden')).toBeNull();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(closeCount).toBe(1);
  });

  it('renders Naver Map button for Korea stops and Google Maps link for non-Korea stops', async () => {
    const fixture = TestBed.createComponent(MobileMapSheetComponent);
    fixture.componentRef.setInput('open', true);
    fixture.componentRef.setInput('tripCountryCodes', ['KR']);
    fixture.componentRef.setInput('selectedItem', makeSpot());
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    const naverBtn = host.querySelector('.mini-actions button.mini-btn.primary') as HTMLButtonElement;
    expect(naverBtn).toBeTruthy();
    expect(naverBtn.textContent).toContain('Naver Map');
    expect(naverBtn.getAttribute('aria-label')).toBe('Navigate with Naver Map');
    expect(host.querySelector('.mini-actions a.mini-btn.primary')).toBeNull();

    naverBtn.click();
    expect(openNaverMock).toHaveBeenCalledTimes(1);
    expect(openNaverMock.mock.calls[0][0].appUrl).toContain(
      'nmap://route/public?',
    );

    fixture.componentRef.setInput('tripCountryCodes', ['JP']);
    fixture.componentRef.setInput(
      'selectedItem',
      makeSpot({
        id: 'spot-jp',
        title: 'Senso-ji',
        address: 'Asakusa, Tokyo',
        latitude: 35.7148,
        longitude: 139.7967,
        details: { local_name: '浅草寺' },
      }),
    );
    fixture.detectChanges();
    await fixture.whenStable();

    expect(host.querySelector('.mini-actions button.mini-btn.primary')).toBeNull();
    const gmapsLink = host.querySelector('.mini-actions a.mini-btn.primary') as HTMLAnchorElement;
    expect(gmapsLink).toBeTruthy();
    expect(gmapsLink.getAttribute('href')).toContain('google.com/maps');
  });

  it('renders local-name Split Pill that emits showLocalNameCard on main click and copies on copy click', async () => {
    const writeTextSpy = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextSpy },
    });

    const spot = makeSpot();
    const fixture = TestBed.createComponent(MobileMapSheetComponent);
    fixture.componentRef.setInput('open', true);
    fixture.componentRef.setInput('tripCountryCodes', ['KR']);
    fixture.componentRef.setInput('selectedItem', spot);
    fixture.detectChanges();
    await fixture.whenStable();

    const emitted: ItineraryItem[] = [];
    fixture.componentInstance.showLocalNameCard.subscribe((item) => emitted.push(item));

    const host = fixture.nativeElement as HTMLElement;
    const pill = host.querySelector('.mini-actions .local-name-pill') as HTMLElement;
    expect(pill).toBeTruthy();

    const mainBtn = pill.querySelector('.local-pill-main') as HTMLButtonElement;
    const copyBtn = pill.querySelector('.local-pill-copy') as HTMLButtonElement;
    expect(mainBtn.textContent?.trim()).toBe('경복궁');
    expect(mainBtn.querySelector('.local-pill-expand-ico')).toBeNull();
    expect(mainBtn.getAttribute('aria-label')).toContain('경복궁');
    expect(copyBtn.getAttribute('aria-label')).toContain('경복궁');

    mainBtn.click();
    expect(emitted).toEqual([spot]);

    copyBtn.click();
    await Promise.resolve();
    fixture.detectChanges();
    expect(writeTextSpy).toHaveBeenCalledWith('경복궁');
    expect(copyBtn.classList.contains('is-copied')).toBe(true);
  });

  it('ignores Escape while a higher modal is stacked or IME is composing', async () => {
    const fixture = TestBed.createComponent(MobileMapSheetComponent);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    await fixture.whenStable();

    let closeCount = 0;
    fixture.componentInstance.closed.subscribe(() => {
      closeCount += 1;
    });

    const imeEvent = new KeyboardEvent('keydown', { key: 'Escape', isComposing: true });
    document.dispatchEvent(imeEvent);
    expect(closeCount).toBe(0);

    const modalStack = TestBed.inject(ModalStackService);
    const stackedModalToken = Symbol('showcard');
    modalStack.register(stackedModalToken);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(closeCount).toBe(0);

    modalStack.unregister(stackedModalToken);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(closeCount).toBe(1);
  });
});
