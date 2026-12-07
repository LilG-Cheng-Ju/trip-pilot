import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { from, switchMap } from 'rxjs';

import { AuthSessionService } from '../auth/auth-session.service';
import { getApiBaseUrl } from '../config/runtime-config';

const FALLBACK_SSR_ORIGIN = 'https://tripilot.local';

function getBaseOrigin(): string {
  if (
    typeof window !== 'undefined' &&
    window.location?.origin &&
    window.location.origin !== 'null'
  ) {
    return window.location.origin;
  }
  return FALLBACK_SSR_ORIGIN;
}

function hasUnsafeRawPath(url: string): boolean {
  const pathPart = url.split(/[?#]/, 1)[0];
  if (!pathPart || pathPart.includes('\\')) {
    return true;
  }
  // Reject unnormalized dot-segments and percent-encoded dots before URL() collapses them.
  return /(?:^|\/)\.\.?(?:\/|$)/.test(pathPart) || /%2e/i.test(pathPart);
}

function isProtectedApiRequest(url: string): boolean {
  if (hasUnsafeRawPath(url)) {
    return false;
  }

  const baseOrigin = getBaseOrigin();
  let parsed: URL;
  try {
    parsed = new URL(url, baseOrigin);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return false;
  }
  if (parsed.username || parsed.password) {
    return false;
  }

  const isSameOriginProtected =
    parsed.origin === baseOrigin &&
    parsed.pathname.startsWith('/api/v1/') &&
    !parsed.pathname.startsWith('/api/v1/public/');
  if (isSameOriginProtected) {
    return true;
  }

  const apiBase = getApiBaseUrl();
  if (!apiBase) {
    return false;
  }

  let base: URL;
  try {
    base = new URL(apiBase, baseOrigin);
  } catch {
    return false;
  }

  if (base.protocol !== 'http:' && base.protocol !== 'https:') {
    return false;
  }

  const basePath = base.pathname.replace(/\/+$/, '');
  return (
    parsed.origin === base.origin &&
    parsed.pathname.startsWith(`${basePath}/api/v1/`) &&
    !parsed.pathname.startsWith(`${basePath}/api/v1/public/`)
  );
}

/** Attaches Bearer authentication (Firebase ID Token or local DEV token) to configured /api/v1 calls. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!isProtectedApiRequest(req.url)) {
    return next(req);
  }

  const session = inject(AuthSessionService);
  if (!session.isFirebaseEnabled()) {
    const token = session.getBearerToken();
    if (!token) {
      return next(req);
    }
    return next(
      req.clone({
        setHeaders: {
          Authorization: `Bearer ${token}`,
        },
      }),
    );
  }

  return from(session.getFreshBearerToken()).pipe(
    switchMap((token) => {
      if (!token) {
        return next(req);
      }
      return next(
        req.clone({
          setHeaders: {
            Authorization: `Bearer ${token}`,
          },
        }),
      );
    }),
  );
};
