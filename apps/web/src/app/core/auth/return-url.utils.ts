import { Router, UrlTree } from '@angular/router';

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

/**
 * Validate a relative in-app returnUrl query parameter so post-login navigation
 * can never trigger open redirects or `/login` redirect loops.
 */
export function resolveSafeReturnUrl(
  raw: string | null | undefined,
  fallback = '/trips',
): string {
  const trimmed = raw?.trim() ?? '';
  if (
    !trimmed ||
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.includes('\\') ||
    trimmed.includes('://') ||
    hasControlChar(trimmed)
  ) {
    return fallback;
  }
  if (trimmed === '/login' || trimmed.startsWith('/login?') || trimmed.startsWith('/login/')) {
    return fallback;
  }
  return trimmed;
}

/** Return true for public share or auth/invite gate routes outside the member workspace chrome. */
export function isPublicOrAuthGateUrl(url: string): boolean {
  return url.startsWith('/s/') || url.startsWith('/login') || url.startsWith('/invite');
}

/** Build a `/login` UrlTree preserving a validated non-default `?returnUrl=` target. */
export function buildLoginRedirectTree(
  router: Router,
  rawUrl: string | undefined,
): UrlTree {
  const safeReturnUrl = resolveSafeReturnUrl(rawUrl, '');
  if (safeReturnUrl && safeReturnUrl !== '/' && safeReturnUrl !== '/trips') {
    return router.createUrlTree(['/login'], {
      queryParams: { returnUrl: safeReturnUrl },
    });
  }
  return router.createUrlTree(['/login']);
}
