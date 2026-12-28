import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import {
  buildInviteRedirectTree,
  isPublicOrAuthGateUrl,
  resolveSafeReturnUrl,
} from './return-url.utils';

describe('return-url.utils', () => {
  it('allows valid internal paths including query strings, fragments, and OAuth consent requests', () => {
    expect(resolveSafeReturnUrl('/s/abc123')).toBe('/s/abc123');
    expect(resolveSafeReturnUrl('  /trips/t-1?day=2#top  ')).toBe('/trips/t-1?day=2#top');
    expect(resolveSafeReturnUrl('/oauth/consent?request_id=opaque_123-XYZ')).toBe(
      '/oauth/consent?request_id=opaque_123-XYZ',
    );
  });

  it('rejects external URLs, protocol-relative paths, backslashes, and control chars', () => {
    expect(resolveSafeReturnUrl('https://evil.example/phish')).toBe('/trips');
    expect(resolveSafeReturnUrl('//evil.example/phish')).toBe('/trips');
    expect(resolveSafeReturnUrl('/\\evil.example')).toBe('/trips');
    expect(resolveSafeReturnUrl('javascript:alert(1)')).toBe('/trips');
    expect(resolveSafeReturnUrl('/s/abc\r\nSet-Cookie:x=1')).toBe('/trips');
  });

  it('falls back for empty values or /login loop targets', () => {
    expect(resolveSafeReturnUrl(null)).toBe('/trips');
    expect(resolveSafeReturnUrl('   ')).toBe('/trips');
    expect(resolveSafeReturnUrl('/login')).toBe('/trips');
    expect(resolveSafeReturnUrl('/login?returnUrl=/s/abc')).toBe('/trips');
  });

  it('identifies public share, auth/invite gate, and /oauth/* consent routes in isPublicOrAuthGateUrl', () => {
    expect(isPublicOrAuthGateUrl('/s/tok-1')).toBe(true);
    expect(isPublicOrAuthGateUrl('/login')).toBe(true);
    expect(isPublicOrAuthGateUrl('/invite?returnUrl=%2Foauth%2Fconsent')).toBe(true);
    expect(isPublicOrAuthGateUrl('/oauth')).toBe(true);
    expect(isPublicOrAuthGateUrl('/oauth/consent?request_id=abc')).toBe(true);
    expect(isPublicOrAuthGateUrl('/trips')).toBe(false);
    expect(isPublicOrAuthGateUrl('/profile')).toBe(false);
  });

  it('builds /invite redirect trees preserving safe non-default returnUrl without /invite loops', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const router = TestBed.inject(Router);

    expect(
      buildInviteRedirectTree(router, '/oauth/consent?request_id=req-42').toString(),
    ).toBe('/invite?returnUrl=%2Foauth%2Fconsent%3Frequest_id%3Dreq-42');
    expect(buildInviteRedirectTree(router, '/trips').toString()).toBe('/invite');
    expect(buildInviteRedirectTree(router, '/invite?invite=TP-1234').toString()).toBe('/invite');
    expect(buildInviteRedirectTree(router, 'https://evil.example/phish').toString()).toBe(
      '/invite',
    );
  });
});
