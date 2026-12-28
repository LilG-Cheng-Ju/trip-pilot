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

/** Return true for public share, auth/invite gate, or OAuth consent routes outside the member workspace chrome. */
export function isPublicOrAuthGateUrl(url: string): boolean {
  return (
    url.startsWith('/s/') ||
    url.startsWith('/login') ||
    url.startsWith('/invite') ||
    url === '/oauth' ||
    url.startsWith('/oauth/') ||
    url.startsWith('/oauth?')
  );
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

/** Build an `/invite` UrlTree preserving a validated non-default `?returnUrl=` target without `/invite` loops. */
export function buildInviteRedirectTree(
  router: Router,
  rawUrl: string | undefined,
): UrlTree {
  const safeReturnUrl = resolveSafeReturnUrl(rawUrl, '');
  const isInviteLoop =
    safeReturnUrl === '/invite' ||
    safeReturnUrl.startsWith('/invite?') ||
    safeReturnUrl.startsWith('/invite/');
  if (safeReturnUrl && safeReturnUrl !== '/' && safeReturnUrl !== '/trips' && !isInviteLoop) {
    return router.createUrlTree(['/invite'], {
      queryParams: { returnUrl: safeReturnUrl },
    });
  }
  return router.createUrlTree(['/invite']);
}
