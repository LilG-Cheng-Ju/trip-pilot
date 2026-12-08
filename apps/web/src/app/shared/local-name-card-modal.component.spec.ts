import { OverlayContainer } from '@angular/cdk/overlay';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { I18nService } from '../core/i18n/i18n.service';
import {
  LOCAL_NAV_MAP_STORAGE_KEY,
  NAVER_MAP_OPENER,
  NavigationPreferenceService,
  NaverMapOpener,
} from '../core/services/navigation-preference.service';
import { LocalNameCardData } from '../core/utils/travel-format.utils';
import { LocalNameCardModalComponent } from './local-name-card-modal.component';

const SAMPLE_CARD: LocalNameCardData = {
  localName: '소타스위트 서면점',
  title: 'Sota Suite Seomyeon',
  address: '부산광역시 부산진구 중앙대로 680',
  confirmationCode: 'KR-9842-AB',
  confirmationKind: 'confirmation',
  googleMapsUrl: 'https://www.google.com/maps/search/?api=1&query=35.1578,129.0600',
  naverNavigation: {
    appUrl: 'nmap://route/public?dlat=35.1578&dlng=129.0600&dname=test&appname=tripilot',
    webUrl: 'https://map.naver.com/p/search/test',
  },
};

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LocalNameCardModalComponent],
  template: `
    <button type="button" class="trigger-btn" (click)="card.set(sampleCard)">Open Showcard</button>
    <app-local-name-card-modal [card]="card()" (closed)="card.set(null)" />
  `,
})
class ShowcardHostComponent {
  readonly sampleCard = SAMPLE_CARD;
  readonly card = signal<LocalNameCardData | null>(null);
}

describe('LocalNameCardModalComponent', () => {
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
      imports: [LocalNameCardModalComponent, ShowcardHostComponent],
      providers: [{ provide: NAVER_MAP_OPENER, useValue: openNaverMock }],
    }).compileComponents();
    TestBed.inject(I18nService).setLocale('en');
    TestBed.inject(NavigationPreferenceService).setUseLocalMapApp(true);
  });

  afterEach(() => {
    document.documentElement.removeAttribute('data-theme');
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 });
    TestBed.inject(NavigationPreferenceService).setUseLocalMapApp(true);
    localStorage.removeItem(LOCAL_NAV_MAP_STORAGE_KEY);
    vi.useRealTimers();
  });

  it('stays closed when card is null and opens with dialog ARIA + CdkTrapFocus anchors without AI-slop eyebrow', async () => {
    const fixture = TestBed.createComponent(LocalNameCardModalComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('.showcard-backdrop')).toBeNull();

    fixture.componentRef.setInput('card', SAMPLE_CARD);
    fixture.detectChanges();
    await fixture.whenStable();

    const backdrop = host.querySelector('.showcard-backdrop') as HTMLElement;
    const panel = host.querySelector('.showcard-panel') as HTMLElement;
    const heading = host.querySelector('h2.showcard-local-name') as HTMLHeadingElement;

    expect(backdrop).toBeTruthy();
    expect(host.querySelector('.showcard-eyebrow')).toBeNull();
    expect(host.querySelector('.showcard-close-primary-btn')).toBeNull();
    expect(host.querySelector('.showcard-handle')).toBeTruthy();
    expect(backdrop.getAttribute('role')).toBe('dialog');
    expect(backdrop.getAttribute('aria-modal')).toBe('true');
    expect(heading.id).toMatch(/^local-card-title-\d+$/);
    expect(backdrop.getAttribute('aria-labelledby')).toBe(heading.id);
    expect(panel.hasAttribute('cdktrapfocus')).toBe(true);
    expect(backdrop.querySelectorAll('.cdk-focus-trap-anchor').length).toBe(2);
  });

  it('displays header title, localName, address, and hairline confirmation row (.font-mono), and hides optional fields & unsafe URLs', async () => {
    const fixture = TestBed.createComponent(LocalNameCardModalComponent);
    fixture.componentRef.setInput('card', SAMPLE_CARD);
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('.showcard-orig-title')?.textContent?.trim()).toBe(
      SAMPLE_CARD.title,
    );
    expect(host.querySelector('.showcard-local-name')?.textContent?.trim()).toBe(
      SAMPLE_CARD.localName,
    );
    expect(host.querySelector('.showcard-address')?.textContent?.trim()).toBe(SAMPLE_CARD.address);
    expect(host.querySelector('.showcard-code-box')).toBeNull();
    expect(host.querySelector('.showcard-code-row')).toBeTruthy();
    const codeValue = host.querySelector('.showcard-code-value') as HTMLElement;
    expect(codeValue.classList.contains('font-mono')).toBe(true);
    expect(codeValue.textContent?.trim()).toBe('KR-9842-AB');
    expect(host.querySelector('.showcard-code-label')?.textContent?.trim()).toBe('Confirmation');

    const navBtn = host.querySelector('button.showcard-maps-link') as HTMLButtonElement;
    expect(navBtn).toBeTruthy();
    expect(navBtn.textContent).toContain('Open Map');
    expect(navBtn.getAttribute('aria-label')).toBe('Navigate with Naver Map');
    navBtn.click();
    expect(openNaverMock).toHaveBeenCalledWith(SAMPLE_CARD.naverNavigation);

    // Switching Auto off switches Open Map to the Google Maps link dynamically.
    TestBed.inject(NavigationPreferenceService).setUseLocalMapApp(false);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(host.querySelector('button.showcard-maps-link')).toBeNull();
    const mapsLink = host.querySelector('a.showcard-maps-link') as HTMLAnchorElement;
    expect(mapsLink).toBeTruthy();
    expect(mapsLink.textContent).toContain('Open Map');
    expect(mapsLink.getAttribute('aria-label')).toBe('Open in Google Maps');
    expect(mapsLink.getAttribute('href')).toBe(SAMPLE_CARD.googleMapsUrl);
    expect(mapsLink.getAttribute('target')).toBe('_blank');
    expect(mapsLink.getAttribute('rel')).toBe('noopener noreferrer');

    // BookingRef variant + optional fields omitted + unsafe javascript: URL blocked.
    fixture.componentRef.setInput('card', {
      localName: '浅草今半',
      title: 'Asakusa Imahan',
      address: null,
      confirmationCode: 'REF-123',
      confirmationKind: 'bookingRef',
      googleMapsUrl: 'javascript:alert(1)',
    });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(host.querySelector('.showcard-address')).toBeNull();
    expect(host.querySelector('.showcard-copy-address-btn')).toBeNull();
    expect(host.querySelector('.showcard-maps-link')).toBeNull();
    expect(host.querySelector('.showcard-code-label')?.textContent?.trim()).toBe('Ref');
    expect(host.querySelector('.showcard-code-value')?.textContent?.trim()).toBe('REF-123');
  });

  it('copies local name and address independently via navigator.clipboard.writeText', async () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(LocalNameCardModalComponent);
    fixture.componentRef.setInput('card', SAMPLE_CARD);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const copyNameBtn = host.querySelector('.showcard-copy-name-btn') as HTMLButtonElement;
    const copyAddressBtn = host.querySelector('.showcard-copy-address-btn') as HTMLButtonElement;

    copyNameBtn.click();
    await Promise.resolve();
    fixture.detectChanges();

    expect(writeTextMock).toHaveBeenCalledWith(SAMPLE_CARD.localName);
    expect(copyNameBtn.classList.contains('is-copied')).toBe(true);
    expect(copyNameBtn.textContent).toContain('Copied');
    expect(copyNameBtn.textContent).toContain('check');
    expect(copyAddressBtn.classList.contains('is-copied')).toBe(false);

    copyAddressBtn.click();
    await Promise.resolve();
    fixture.detectChanges();

    expect(writeTextMock).toHaveBeenCalledWith(SAMPLE_CARD.address);
    expect(copyAddressBtn.classList.contains('is-copied')).toBe(true);
    expect(copyAddressBtn.textContent).toContain('check');
    expect(copyAddressBtn.getAttribute('aria-label')).toBe('Copied');

    vi.advanceTimersByTime(1700);
    fixture.detectChanges();
    expect(copyNameBtn.classList.contains('is-copied')).toBe(false);
    expect(copyAddressBtn.classList.contains('is-copied')).toBe(false);
  });

  it('closes via top-right close button, backdrop click, swipe-down on mobile, and Escape (respecting IME & CDK overlays)', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    const fixture = TestBed.createComponent(LocalNameCardModalComponent);
    fixture.componentRef.setInput('card', SAMPLE_CARD);
    fixture.detectChanges();
    await fixture.whenStable();

    let closedCount = 0;
    fixture.componentInstance.closed.subscribe(() => {
      closedCount += 1;
    });

    const host = fixture.nativeElement as HTMLElement;
    (host.querySelector('.showcard-close-btn') as HTMLButtonElement).click();
    expect(closedCount).toBe(1);

    // Clicking inside panel does not trigger backdrop close.
    (host.querySelector('.showcard-panel') as HTMLElement).click();
    expect(closedCount).toBe(1);

    // Clicking backdrop directly closes.
    (host.querySelector('.showcard-backdrop') as HTMLElement).click();
    expect(closedCount).toBe(2);

    // Short swipe (< 84px) toggles .dragging during drag and springs back without closing; full swipe (>= 84px) emits closed.
    const panel = host.querySelector('.showcard-panel') as HTMLElement;
    const head = host.querySelector('.showcard-head') as HTMLElement;
    head.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientY: 100, button: 0, bubbles: true }));
    fixture.detectChanges();
    expect(panel.classList.contains('dragging')).toBe(true);
    head.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientY: 140, bubbles: true }));
    head.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientY: 140, bubbles: true }));
    fixture.detectChanges();
    expect(panel.classList.contains('dragging')).toBe(false);
    expect(closedCount).toBe(2);

    head.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 2, clientY: 100, button: 0, bubbles: true }));
    head.dispatchEvent(new PointerEvent('pointermove', { pointerId: 2, clientY: 210, bubbles: true }));
    head.dispatchEvent(new PointerEvent('pointerup', { pointerId: 2, clientY: 210, bubbles: true }));
    fixture.detectChanges();
    expect(closedCount).toBe(3);

    // IME composing Escape is ignored.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true }));
    expect(closedCount).toBe(3);

    const legacyIme = new KeyboardEvent('keydown', { key: 'Escape' });
    Object.defineProperty(legacyIme, 'keyCode', { value: 229 });
    document.dispatchEvent(legacyIme);
    expect(closedCount).toBe(3);

    // Active CDK overlay blocks Escape.
    const overlayContainer = TestBed.inject(OverlayContainer);
    const activeOverlay = document.createElement('div');
    overlayContainer.getContainerElement().appendChild(activeOverlay);
    try {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(closedCount).toBe(3);
    } finally {
      activeOverlay.remove();
    }

    // Normal Escape closes.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(closedCount).toBe(4);
  });

  it('captures opener focus before opening and restores focus on close', async () => {
    const fixture = TestBed.createComponent(ShowcardHostComponent);
    document.body.appendChild(fixture.nativeElement);
    try {
      fixture.detectChanges();
      await fixture.whenStable();

      const host = fixture.nativeElement as HTMLElement;
      const trigger = host.querySelector('.trigger-btn') as HTMLButtonElement;
      trigger.focus();
      expect(document.activeElement).toBe(trigger);

      trigger.click();
      fixture.detectChanges();
      await fixture.whenStable();

      const closeBtn = host.querySelector('.showcard-close-btn') as HTMLButtonElement;
      closeBtn.focus();
      expect(document.activeElement).toBe(closeBtn);

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      fixture.detectChanges();
      await fixture.whenStable();

      expect(host.querySelector('.showcard-backdrop')).toBeNull();
      expect(document.activeElement).toBe(trigger);
    } finally {
      fixture.destroy();
      fixture.nativeElement.remove();
    }
  });

  it('forces showcard light-surface styling even when data-theme="dark" is set on documentElement', async () => {
    const fixture = TestBed.createComponent(LocalNameCardModalComponent);
    fixture.componentRef.setInput('card', SAMPLE_CARD);
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    const panel = host.querySelector('.showcard-panel') as HTMLElement;
    const lightBg = getComputedStyle(panel).backgroundColor;
    const lightColor = getComputedStyle(panel).color;

    document.documentElement.setAttribute('data-theme', 'dark');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(panel).toBeTruthy();
    expect(getComputedStyle(panel).backgroundColor).toBe(lightBg);
    expect(getComputedStyle(panel).color).toBe(lightColor);

    expect(host.querySelector('.showcard-secondary-row')).toBeNull();
    const copyNameBtn = host.querySelector('.showcard-footer > .showcard-copy-name-btn') as HTMLButtonElement;
    expect(copyNameBtn).toBeTruthy();
    expect(copyNameBtn.textContent).toContain('Copy Name');
    expect(copyNameBtn.getAttribute('aria-label')).toContain(SAMPLE_CARD.localName);
    expect(host.querySelector('.showcard-address-row > .showcard-copy-address-btn')).toBeTruthy();
    expect(host.querySelector('.showcard-footer > .showcard-copy-address-btn')).toBeNull();
    expect(host.querySelector('.showcard-footer > .showcard-maps-link')).toBeTruthy();

    const showcardStyleText = Array.from(document.head.querySelectorAll('style'))
      .map((s) => s.textContent ?? '')
      .filter((text) => text.includes('.showcard-panel'))
      .join('\n');
    expect(showcardStyleText).toContain('var(--color-showcard-bg)');
    expect(showcardStyleText).toContain('var(--color-showcard-ink)');
    expect(showcardStyleText).toContain('var(--color-accent)');
    expect(showcardStyleText).toContain('showcard-enter');
    expect(showcardStyleText).not.toContain('var(--color-surface)');
    expect(showcardStyleText).not.toContain('var(--color-text-primary)');
  });
});
