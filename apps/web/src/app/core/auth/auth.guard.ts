import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';

import { AuthStore } from '../../state/auth.store';
import { AuthSessionService } from './auth-session.service';
import { resolveSafeReturnUrl } from './return-url.utils';

async function hasAuthenticatedSession(session: AuthSessionService): Promise<boolean> {
  if (!session.isFirebaseEnabled()) {
    return true;
  }
  await session.waitUntilReady();
  return session.isAuthenticated();
}

function isOfflineMode(session: AuthSessionService): boolean {
  return session.isOfflineSession() || (typeof navigator !== 'undefined' && !navigator.onLine);
}

function buildLoginRedirectTree(router: Router, rawUrl: string | undefined): UrlTree {
  const safeReturnUrl = resolveSafeReturnUrl(rawUrl, '');
  if (safeReturnUrl && safeReturnUrl !== '/' && safeReturnUrl !== '/trips') {
    return router.createUrlTree(['/login'], {
      queryParams: { returnUrl: safeReturnUrl },
    });
  }
  return router.createUrlTree(['/login']);
}

/** Protects member routes by waiting for auth session and verifying invite approval. */
export const authGuard: CanActivateFn = async (_route, state) => {
  const session = inject(AuthSessionService);
  const authStore = inject(AuthStore);
  const router = inject(Router);

  if (!(await hasAuthenticatedSession(session))) {
    return buildLoginRedirectTree(router, state?.url);
  }

  const profile = await authStore.ensureProfileLoaded();
  if (authStore.suspended() || profile?.role === 'USER') {
    return router.createUrlTree(['/invite']);
  }
  if (!profile) {
    // Allow navigation without a live /me payload only for offline PWA read-only continuity.
    return isOfflineMode(session) ? true : buildLoginRedirectTree(router, state?.url);
  }
  return true;
};

/** Keeps the invite redemption gate restricted to unapproved or suspended accounts. */
export const inviteGuard: CanActivateFn = async (_route, state) => {
  const session = inject(AuthSessionService);
  const authStore = inject(AuthStore);
  const router = inject(Router);

  if (!(await hasAuthenticatedSession(session))) {
    return buildLoginRedirectTree(router, state?.url);
  }

  const profile = await authStore.ensureProfileLoaded();
  if (!authStore.suspended() && authStore.isMember()) {
    return router.createUrlTree(['/trips']);
  }
  if (!profile && !authStore.suspended() && !isOfflineMode(session)) {
    return buildLoginRedirectTree(router, state?.url);
  }
  return true;
};

/** Restricts lazy /admin routes to interactive OWNER or ADMIN accounts. */
export const adminGuard: CanActivateFn = async (_route, state) => {
  const session = inject(AuthSessionService);
  const authStore = inject(AuthStore);
  const router = inject(Router);

  if (!(await hasAuthenticatedSession(session))) {
    return buildLoginRedirectTree(router, state?.url);
  }

  const profile = await authStore.ensureProfileLoaded();
  if (authStore.isAdmin()) {
    return true;
  }
  if (authStore.suspended() || profile?.role === 'USER') {
    return router.createUrlTree(['/invite']);
  }
  if (!profile && !isOfflineMode(session)) {
    return buildLoginRedirectTree(router, state?.url);
  }
  return router.createUrlTree(['/trips']);
};
