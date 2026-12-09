import { resolveSafeReturnUrl } from './return-url.utils';

describe('return-url.utils', () => {
  it('allows valid internal paths including query strings and fragments', () => {
    expect(resolveSafeReturnUrl('/s/abc123')).toBe('/s/abc123');
    expect(resolveSafeReturnUrl('  /trips/t-1?day=2#top  ')).toBe('/trips/t-1?day=2#top');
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
});
