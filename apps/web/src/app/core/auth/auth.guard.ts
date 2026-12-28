import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { AuthStore } from '../../state/auth.store';
import { AuthSessionService } from './auth-session.service';
import {
  buildInviteRedirectTree,
  buildLoginRedirectTree,
  resolveSafeReturnUrl,
} from './return-url.utils';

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

function resolvePostInviteTarget(raw: string | null | undefined): string | null {
  const safe = resolveSafeReturnUrl(raw, '');
  const isInviteLoop =
    safe === '/invite' || safe.startsWith('/invite?') || safe.startsWith('/invite/');
  if (!safe || safe === '/' || safe === '/trips' || isInviteLoop) {
    return null;
  }
  return safe;
}

/**
 * Protects member routes by waiting for auth session, activating in `0ms` when a matching
 * active-member `tripilot.swr.me` snapshot exists (with background `/me` revalidation),
 * and otherwise awaiting live invite-approval verification.
 */
export const authGuard: CanActivateFn = async (_route, state) => {
  const session = inject(AuthSessionService);
  const authStore = inject(AuthStore);
  const router = inject(Router);

  if (!(await hasAuthenticatedSession(session))) {
    return buildLoginRedirectTree(router, state?.url);
  }

  if (authStore.hasLiveVerifiedMemberForCurrentSession()) {
    return true;
  }

  const cachedMember = authStore.hydrateCachedMemberProfile();
  if (cachedMember) {
    void authStore.revalidateProfileInBackground(state?.url);
    return true;
  }

  const profile = await authStore.ensureProfileLoaded();
  if (authStore.suspended() || profile?.role === 'USER') {
    return router.createUrlTree(['/invite']);
  }
  if (!authStore.isProfileLiveVerified()) {
    // Allow navigation without a live /me payload only for offline PWA read-only continuity.
    return isOfflineMode(session) ? true : buildLoginRedirectTree(router, state?.url);
  }
  return true;
};

/**
 * Protects `/oauth/consent` strictly with live-verified active member verification.
 * Never trusts unverified optimistic cache and never allows offline bypass.
 */
export const oauthConsentGuard: CanActivateFn = async (_route, state) => {
  const session = inject(AuthSessionService);
  const authStore = inject(AuthStore);
  const router = inject(Router);

  if (!(await hasAuthenticatedSession(session))) {
    return buildLoginRedirectTree(router, state?.url);
  }

  const profile = await authStore.ensureProfileLoaded();
  if (authStore.suspended()) {
    return buildInviteRedirectTree(router, state?.url);
  }
  if (!authStore.isProfileLiveVerified()) {
    return buildLoginRedirectTree(router, state?.url);
  }
  if (profile?.role === 'USER' || !authStore.isMember()) {
    return buildInviteRedirectTree(router, state?.url);
  }
  return true;
};

/** Keeps the invite redemption gate restricted to live-verified unapproved or suspended accounts. */
export const inviteGuard: CanActivateFn = async (route, state) => {
  const session = inject(AuthSessionService);
  const authStore = inject(AuthStore);
  const router = inject(Router);

  if (!(await hasAuthenticatedSession(session))) {
    return buildLoginRedirectTree(router, state?.url);
  }

  await authStore.ensureProfileLoaded();
  if (authStore.isProfileLiveVerified() && !authStore.suspended() && authStore.isMember()) {
    const returnTarget = resolvePostInviteTarget(route.queryParamMap?.get('returnUrl'));
    return returnTarget ? router.parseUrl(returnTarget) : router.createUrlTree(['/trips']);
  }
  if (!authStore.isProfileLiveVerified() && !authStore.suspended() && !isOfflineMode(session)) {
    return buildLoginRedirectTree(router, state?.url);
  }
  return true;
};

/** Restricts lazy `/admin` routes strictly to live-verified interactive OWNER or ADMIN accounts. */
export const adminGuard: CanActivateFn = async (_route, state) => {
  const session = inject(AuthSessionService);
  const authStore = inject(AuthStore);
  const router = inject(Router);

  if (!(await hasAuthenticatedSession(session))) {
    return buildLoginRedirectTree(router, state?.url);
  }

  const profile = await authStore.ensureProfileLoaded();
  if (authStore.isProfileLiveVerified() && authStore.isAdmin()) {
    return true;
  }
  if (authStore.suspended() || (authStore.isProfileLiveVerified() && profile?.role === 'USER')) {
    return router.createUrlTree(['/invite']);
  }
  if (!authStore.isProfileLiveVerified() && !isOfflineMode(session)) {
    return buildLoginRedirectTree(router, state?.url);
  }
  return router.createUrlTree(['/trips']);
};
