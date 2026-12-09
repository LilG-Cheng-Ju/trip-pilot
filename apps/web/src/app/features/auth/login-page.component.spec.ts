import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';

import { AuthSessionService } from '../../core/auth/auth-session.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { LoginPageComponent } from './login-page.component';
import { LOGIN_PREVIEW_SLIDES, shufflePreviewSlides } from './login-preview-slides';

describe('LoginPageComponent', () => {
  beforeEach(async () => {
    localStorage.clear();

    await TestBed.configureTestingModule({
      imports: [LoginPageComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        {
          provide: AuthSessionService,
          useValue: {
            isFirebaseEnabled: () => false,
            signInWithEmail: async () => undefined,
            signUpWithEmail: async () => undefined,
            signInWithGoogle: async () => undefined,
          },
        },
      ],
    }).compileComponents();

    TestBed.inject(I18nService).setLocale('en');
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('shuffles curated multi-country slides without mutating source order', () => {
    const firstOrder = LOGIN_PREVIEW_SLIDES.map((s) => s.code);
    const reversed = shufflePreviewSlides(LOGIN_PREVIEW_SLIDES, () => 0);

    expect(LOGIN_PREVIEW_SLIDES.map((s) => s.code)).toEqual(firstOrder);
    expect(reversed.map((s) => s.code)).toEqual(['CZ', 'KR', 'IS', 'CH', 'FR', 'JP']);
    expect(reversed.map((s) => s.code).sort()).toEqual(['CH', 'CZ', 'FR', 'IS', 'JP', 'KR']);
  });

  it('renders rotating multi-trip product artifacts without generic AI beacons or stock photos', () => {
    const fixture = TestBed.createComponent(LoginPageComponent);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('.carto-backdrop')).not.toBeNull();
    expect(host.querySelector('.artifact-stage')).not.toBeNull();
    expect(host.querySelector('.hero-headline')?.classList.contains('font-display')).toBe(true);
    expect(host.innerHTML).not.toContain('unsplash');
    expect(host.querySelector('.beacon-pulse')).toBeNull();
    expect(host.querySelector('.editorial-features')).toBeNull();
    expect(host.querySelector('.photo-credit')).toBeNull();
    expect(host.querySelector('.visual-tags')).toBeNull();

    const switchBtns = Array.from(
      host.querySelectorAll<HTMLButtonElement>('.artifact-switch-btn'),
    );
    expect(switchBtns.map((b) => b.textContent?.trim()).sort()).toEqual([
      'CH',
      'CZ',
      'FR',
      'IS',
      'JP',
      'KR',
    ]);

    const icelandBtn = switchBtns.find((b) => b.textContent?.trim() === 'IS');
    expect(icelandBtn).toBeDefined();
    icelandBtn!.click();
    fixture.detectChanges();

    expect(host.querySelector('.artifact-flight')?.textContent).toContain('FI529');
    expect(host.querySelector('.artifact-flight')?.textContent).toContain('KEF');
    expect(host.querySelector('.artifact-paper')?.textContent).toContain('Hallgrímskirkja');

    const czechBtn = switchBtns.find((b) => b.textContent?.trim() === 'CZ');
    expect(czechBtn).toBeDefined();
    czechBtn!.click();
    fixture.detectChanges();

    expect(host.querySelector('.artifact-flight')?.textContent).toContain('CI067');
    expect(host.querySelector('.artifact-flight')?.textContent).toContain('PRG');
    expect(host.querySelector('.artifact-paper')?.textContent).toContain('Prague Old Town');
  });

  it('supports arrow-key tablist navigation with roving tabindex on artifact switcher and auth mode tabs', () => {
    const authSession = TestBed.inject(AuthSessionService) as unknown as {
      isFirebaseEnabled: () => boolean;
    };
    authSession.isFirebaseEnabled = () => true;

    const fixture = TestBed.createComponent(LoginPageComponent);
    document.body.appendChild(fixture.nativeElement);
    try {
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;

      const modeTablist = host.querySelector('.mode-tabs[role="tablist"]') as HTMLElement;
      const modeTabs = Array.from(modeTablist.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
      expect(modeTabs).toHaveLength(2);
      expect(modeTabs[0].getAttribute('tabindex')).toBe('0');
      expect(modeTabs[1].getAttribute('tabindex')).toBe('-1');

      modeTabs[0].focus();
      modeTablist.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
      );
      fixture.detectChanges();
      expect(document.activeElement).toBe(modeTabs[1]);
      expect(modeTabs[1].getAttribute('aria-selected')).toBe('true');
      expect(modeTabs[1].getAttribute('tabindex')).toBe('0');
      expect(modeTabs[0].getAttribute('tabindex')).toBe('-1');

      const switcher = host.querySelector('.artifact-switcher[role="tablist"]') as HTMLElement;
      const switchTabs = Array.from(switcher.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
      expect(switchTabs[0].getAttribute('tabindex')).toBe('0');
      expect(switchTabs[1].getAttribute('tabindex')).toBe('-1');

      switchTabs[0].focus();
      switcher.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
      );
      fixture.detectChanges();
      expect(document.activeElement).toBe(switchTabs[1]);
      expect(switchTabs[1].getAttribute('aria-selected')).toBe('true');
      expect(switchTabs[1].getAttribute('tabindex')).toBe('0');
    } finally {
      fixture.destroy();
      fixture.nativeElement.remove();
    }
  });

  it('redirects to validated internal returnUrl after sign-in and blocks external URLs', async () => {
    const router = TestBed.inject(Router);
    const navSpy = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    const route = TestBed.inject(ActivatedRoute);
    const paramSpy = vi
      .spyOn(route.snapshot, 'queryParamMap', 'get')
      .mockReturnValue(convertToParamMap({ returnUrl: '/s/share-tok-9' }));

    const fixtureSafe = TestBed.createComponent(LoginPageComponent);
    await fixtureSafe.componentInstance['loginGoogle']();
    expect(navSpy).toHaveBeenCalledWith('/s/share-tok-9');

    navSpy.mockClear();
    paramSpy.mockReturnValue(convertToParamMap({ returnUrl: 'https://evil.example/steal' }));

    const fixtureUnsafe = TestBed.createComponent(LoginPageComponent);
    await fixtureUnsafe.componentInstance['loginGoogle']();
    expect(navSpy).toHaveBeenCalledWith('/trips');
  });
});
