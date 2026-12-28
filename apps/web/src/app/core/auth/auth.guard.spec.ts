import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  CanActivateFn,
  convertToParamMap,
  provideRouter,
  Router,
  RouterStateSnapshot,
  UrlTree,
} from '@angular/router';
import { vi } from 'vitest';

import { AnnouncementStore } from '../../state/announcement.store';
import { AuthStore, CACHED_ME_STORAGE_KEY } from '../../state/auth.store';
import { ChecklistStore } from '../../state/checklist.store';
import { ExpenseStore } from '../../state/expense.store';
import { ItineraryStore } from '../../state/itinerary.store';
import { StatsStore } from '../../state/stats.store';
import { TripStore } from '../../state/trip.store';
import { TripilotApiService } from '../api/tripilot-api.service';
import { OfflineCacheService } from '../cache/offline-cache.service';
import { UserProfile } from '../models/tripilot.models';
import { BackendWakeService } from '../network/backend-wake.service';
import { ConnectivityService } from '../network/connectivity.service';
import { AuthSessionService } from './auth-session.service';
import { adminGuard, authGuard, inviteGuard, oauthConsentGuard } from './auth.guard';
import { SessionCleanupService } from './session-cleanup.service';

function makeProfile(overrides?: Partial<UserProfile>): UserProfile {
  return {
    id: 'u-1',
    email: 'traveler@example.com',
    display_name: 'Traveler',
    role: 'FRIEND',
    is_active: true,
    last_login_at: '2026-11-27T00:00:00Z',
    home_country_code: 'TW',
    home_currency: 'TWD',
    created_at: '2026-11-01T00:00:00Z',
    ...overrides,
  };
}

function makeHttpError(detail: string, status: number): HttpErrorResponse {
  return new HttpErrorResponse({
    status,
    statusText: 'Error',
    url: '/api/v1/me',
    error: { detail },
  });
}

function setNavigatorOnline(online: boolean): void {
  Object.defineProperty(window.navigator, 'onLine', {
    configurable: true,
    value: online,
  });
}

async function runGuard(guard: CanActivateFn, url: string): Promise<boolean | UrlTree> {
  const result = await TestBed.runInInjectionContext(() =>
    guard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot),
  );
  return result as boolean | UrlTree;
}

describe('authGuard, inviteGuard, and adminGuard access matrix', () => {
  const firebaseEnabled = signal(true);
  const authenticated = signal(true);
  const offlineSession = signal(false);
  const sessionKeySignal = signal<string | null>('firebase-uid:uid-traveler-1');
  let getMeMock: ReturnType<typeof vi.fn>;
  let signOutMock: ReturnType<typeof vi.fn>;
  let originalOnLineDescriptor: PropertyDescriptor | undefined;

  beforeEach(() => {
    localStorage.clear();
    originalOnLineDescriptor = Object.getOwnPropertyDescriptor(window.navigator, 'onLine');
    setNavigatorOnline(true);
    firebaseEnabled.set(true);
    authenticated.set(true);
    offlineSession.set(false);
    sessionKeySignal.set('firebase-uid:uid-traveler-1');
    getMeMock = vi.fn();
    signOutMock = vi.fn().mockResolvedValue(undefined);

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        {
          provide: AuthSessionService,
          useValue: {
            isFirebaseEnabled: firebaseEnabled,
            isAuthenticated: authenticated,
            isOfflineSession: offlineSession,
            sessionIdentityKey: () => (authenticated() ? sessionKeySignal() : null),
            waitUntilReady: async () => undefined,
            signOut: signOutMock,
          },
        },
        {
          provide: TripilotApiService,
          useValue: {
            getMe: getMeMock,
          },
        },
      ],
    });
    TestBed.inject(AuthStore).reset();
    TestBed.inject(AnnouncementStore).reset();
    TestBed.inject(ConnectivityService).reset();
    TestBed.inject(BackendWakeService).reset();
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    if (originalOnLineDescriptor) {
      Object.defineProperty(window.navigator, 'onLine', originalOnLineDescriptor);
    } else {
      setNavigatorOnline(true);
    }
  });

  it('redirects unauthenticated callers to /login and preserves safe non-default returnUrl', async () => {
    authenticated.set(false);

    const defaultTrips = await runGuard(authGuard, '/trips');
    expect(defaultTrips instanceof UrlTree).toBe(true);
    expect((defaultTrips as UrlTree).toString()).toBe('/login');

    const deepTrip = await runGuard(authGuard, '/trips/trip-42?day=2');
    expect((deepTrip as UrlTree).toString()).toBe(
      '/login?returnUrl=%2Ftrips%2Ftrip-42%3Fday%3D2',
    );

    const inviteWithCode = await runGuard(inviteGuard, '/invite?invite=TP-ABCD-2345');
    expect((inviteWithCode as UrlTree).toString()).toBe(
      '/login?returnUrl=%2Finvite%3Finvite%3DTP-ABCD-2345',
    );

    const adminTarget = await runGuard(adminGuard, '/admin');
    expect((adminTarget as UrlTree).toString()).toBe('/login?returnUrl=%2Fadmin');

    // Unsafe external or loop targets fall back cleanly to plain /login.
    const unsafeTarget = await runGuard(authGuard, '//evil.example/phish');
    expect((unsafeTarget as UrlTree).toString()).toBe('/login');
    const loginLoop = await runGuard(authGuard, '/login?returnUrl=/stats');
    expect((loginLoop as UrlTree).toString()).toBe('/login');
    expect(getMeMock).not.toHaveBeenCalled();
  });

  it('fails closed to /login on online non-403 getMe() failures when uncached and restricts fallback to offline mode', async () => {
    getMeMock.mockRejectedValue(makeHttpError('Invalid authentication token', 401));

    const onlineTrips = await runGuard(authGuard, '/trips');
    expect((onlineTrips as UrlTree).toString()).toBe('/login');

    const onlineDeep = await runGuard(authGuard, '/trips/trip-9');
    expect((onlineDeep as UrlTree).toString()).toBe('/login?returnUrl=%2Ftrips%2Ftrip-9');

    const onlineInvite = await runGuard(inviteGuard, '/invite');
    expect((onlineInvite as UrlTree).toString()).toBe('/login?returnUrl=%2Finvite');

    const onlineAdmin = await runGuard(adminGuard, '/admin');
    expect((onlineAdmin as UrlTree).toString()).toBe('/login?returnUrl=%2Fadmin');

    // Online 500 server error also fails closed when no verified member cache exists.
    getMeMock.mockRejectedValueOnce(makeHttpError('Internal Server Error', 500));
    const online500 = await runGuard(authGuard, '/stats');
    expect((online500 as UrlTree).toString()).toBe('/login?returnUrl=%2Fstats');

    // Offline mode (navigator.onLine === false or isOfflineSession) preserves PWA read-only continuity.
    setNavigatorOnline(false);
    getMeMock.mockRejectedValueOnce(new Error('Network offline'));
    const offlineNav = await runGuard(authGuard, '/trips/trip-9');
    expect(offlineNav).toBe(true);

    setNavigatorOnline(true);
    offlineSession.set(true);
    getMeMock.mockRejectedValueOnce(new Error('Offline token unavailable'));
    const offlineSnapshotNav = await runGuard(authGuard, '/trips/trip-9');
    expect(offlineSnapshotNav).toBe(true);
  });

  it('routes USER and 403-suspended accounts to /invite on member/admin routes without caching them (T-48)', async () => {
    const authStore = TestBed.inject(AuthStore);
    const cache = TestBed.inject(OfflineCacheService);
    getMeMock.mockResolvedValueOnce(makeProfile({ role: 'USER' }));

    expect(((await runGuard(authGuard, '/trips')) as UrlTree).toString()).toBe('/invite');
    expect(cache.get(CACHED_ME_STORAGE_KEY)).toBeNull();
    expect(((await runGuard(adminGuard, '/admin')) as UrlTree).toString()).toBe('/invite');
    expect(await runGuard(inviteGuard, '/invite')).toBe(true);

    authStore.reset();
    getMeMock.mockRejectedValue(makeHttpError('Account has been suspended', 403));

    expect(((await runGuard(authGuard, '/trips')) as UrlTree).toString()).toBe('/invite');
    expect(authStore.suspended()).toBe(true);
    expect(cache.get(CACHED_ME_STORAGE_KEY)).toBeNull();
    expect(((await runGuard(adminGuard, '/admin')) as UrlTree).toString()).toBe('/invite');
    expect(await runGuard(inviteGuard, '/invite')).toBe(true);
  });

  it('enforces FRIEND, ADMIN, and OWNER RBAC across authGuard, inviteGuard, and adminGuard', async () => {
    const authStore = TestBed.inject(AuthStore);

    // FRIEND: allowed on member routes, redirected to /trips from /invite and /admin.
    getMeMock.mockResolvedValueOnce(makeProfile({ role: 'FRIEND' }));
    expect(await runGuard(authGuard, '/trips')).toBe(true);
    expect(((await runGuard(inviteGuard, '/invite')) as UrlTree).toString()).toBe('/trips');
    expect(((await runGuard(adminGuard, '/admin')) as UrlTree).toString()).toBe('/trips');

    // ADMIN: allowed on member and /admin routes, redirected to /trips from /invite.
    authStore.reset();
    localStorage.clear();
    getMeMock.mockResolvedValueOnce(makeProfile({ role: 'ADMIN' }));
    expect(await runGuard(authGuard, '/trips')).toBe(true);
    expect(await runGuard(adminGuard, '/admin')).toBe(true);
    expect(((await runGuard(inviteGuard, '/invite')) as UrlTree).toString()).toBe('/trips');

    // OWNER: allowed on member and /admin routes, redirected to /trips from /invite.
    authStore.reset();
    localStorage.clear();
    getMeMock.mockResolvedValueOnce(makeProfile({ role: 'OWNER' }));
    expect(await runGuard(authGuard, '/trips')).toBe(true);
    expect(await runGuard(adminGuard, '/admin')).toBe(true);
    expect(((await runGuard(inviteGuard, '/invite')) as UrlTree).toString()).toBe('/trips');
  });

  it('activates authGuard in 0ms from matching tripilot.swr.me and updates live status & announcement in background (T-45)', async () => {
    const authStore = TestBed.inject(AuthStore);
    const announcementStore = TestBed.inject(AnnouncementStore);
    const cache = TestBed.inject(OfflineCacheService);

    cache.set(CACHED_ME_STORAGE_KEY, {
      sessionKey: 'firebase-uid:uid-traveler-1',
      profile: makeProfile({ role: 'FRIEND', display_name: 'Cached Clement' }),
    });

    let resolveLiveMe!: (p: UserProfile) => void;
    getMeMock.mockImplementationOnce(
      () =>
        new Promise<UserProfile>((res) => {
          resolveLiveMe = res;
        }),
    );

    // authGuard resolves immediately before getMe resolves!
    const guardPassed = await runGuard(authGuard, '/trips/trip-korea');
    expect(guardPassed).toBe(true);
    expect(authStore.profile()?.display_name).toBe('Cached Clement');
    expect(authStore.isProfileLiveVerified()).toBe(false);
    expect(getMeMock).toHaveBeenCalledTimes(1);

    resolveLiveMe(
      makeProfile({
        role: 'FRIEND',
        display_name: 'Live Clement',
        system_announcement: {
          level: 'INFO',
          message: 'Smooth roaming sync enabled',
          revision: 'rev-14',
          updated_at: '2026-12-20T00:00:00Z',
        },
      }),
    );
    await Promise.resolve();
    await Promise.resolve();

    expect(authStore.profile()?.display_name).toBe('Live Clement');
    expect(authStore.isProfileLiveVerified()).toBe(true);
    expect(announcementStore.visibleAnnouncement()?.message).toBe('Smooth roaming sync enabled');
  });

  it('isolates tripilot.swr.me by sessionIdentityKey, keeps adminGuard/inviteGuard strict, and revokes on background 401/403/USER while tolerating network/503 outages (T-48)', async () => {
    const authStore = TestBed.inject(AuthStore);
    const cache = TestBed.inject(OfflineCacheService);
    const router = TestBed.inject(Router);
    const navSpy = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    // 1. Different UID (even if email matches) must NOT use another account's cached member profile.
    cache.set(CACHED_ME_STORAGE_KEY, {
      sessionKey: 'firebase-uid:uid-owner-a',
      profile: makeProfile({ role: 'OWNER' }),
    });
    sessionKeySignal.set('firebase-uid:uid-new-user-b');
    getMeMock.mockResolvedValueOnce(makeProfile({ role: 'USER' }));
    expect(((await runGuard(authGuard, '/trips')) as UrlTree).toString()).toBe('/invite');

    // 2. adminGuard and inviteGuard never trust unverified optimistic cache.
    authStore.reset();
    sessionKeySignal.set('firebase-uid:uid-owner-a');
    cache.set(CACHED_ME_STORAGE_KEY, {
      sessionKey: 'firebase-uid:uid-owner-a',
      profile: makeProfile({ role: 'OWNER' }),
    });
    authStore.hydrateCachedMemberProfile();
    expect(authStore.isProfileLiveVerified()).toBe(false);

    // Admin loses privileges server-side -> adminGuard awaits live getMe and redirects to /trips.
    getMeMock.mockResolvedValueOnce(makeProfile({ role: 'FRIEND' }));
    expect(((await runGuard(adminGuard, '/admin')) as UrlTree).toString()).toBe('/trips');

    // inviteGuard hits online 401 when only unverified cache existed -> clears profile and redirects to /login.
    authStore.reset();
    cache.set(CACHED_ME_STORAGE_KEY, {
      sessionKey: 'firebase-uid:uid-owner-a',
      profile: makeProfile({ role: 'FRIEND' }),
    });
    authStore.hydrateCachedMemberProfile();
    getMeMock.mockRejectedValueOnce(makeHttpError('Expired JWT', 401));
    expect(((await runGuard(inviteGuard, '/invite')) as UrlTree).toString()).toBe(
      '/login?returnUrl=%2Finvite',
    );
    expect(authStore.profile()).toBeNull();
    expect(cache.get(CACHED_ME_STORAGE_KEY)).toBeNull();

    // 3. Transient network / 503 failure during background revalidation keeps user on cached workspace UI!
    authStore.reset();
    navSpy.mockClear();
    cache.set(CACHED_ME_STORAGE_KEY, {
      sessionKey: 'firebase-uid:uid-owner-a',
      profile: makeProfile({ role: 'FRIEND' }),
    });
    getMeMock.mockRejectedValueOnce(makeHttpError('Cloud Run cold timeout', 503));
    expect(await runGuard(authGuard, '/trips/trip-seoul')).toBe(true);
    await Promise.resolve();
    await Promise.resolve();
    expect(authStore.profile()?.role).toBe('FRIEND');
    expect(cache.get(CACHED_ME_STORAGE_KEY)).toBeTruthy();
    expect(navSpy).not.toHaveBeenCalled();

    // 4. Later recovery returning 403 suspended evicts cache and navigates to /invite.
    const connectivity = TestBed.inject(ConnectivityService);
    const timeoutErr = new Error('Timeout');
    timeoutErr.name = 'TimeoutError';
    connectivity.recordApiFailure(timeoutErr);
    getMeMock.mockRejectedValueOnce(makeHttpError('Account has been suspended', 403));
    await connectivity.retryNow();
    expect(authStore.suspended()).toBe(true);
    expect(authStore.profile()).toBeNull();
    expect(cache.get(CACHED_ME_STORAGE_KEY)).toBeNull();
    expect(navSpy).toHaveBeenCalledWith('/invite');

    // 5. Background revalidation returning 401 evicts cache and navigates to /login with safe returnUrl.
    authStore.reset();
    navSpy.mockClear();
    cache.set(CACHED_ME_STORAGE_KEY, {
      sessionKey: 'firebase-uid:uid-owner-a',
      profile: makeProfile({ role: 'FRIEND' }),
    });
    getMeMock.mockRejectedValueOnce(makeHttpError('Revoked session', 401));
    expect(await runGuard(authGuard, '/trips/trip-busan')).toBe(true);
    await Promise.resolve();
    await Promise.resolve();
    expect(authStore.profile()).toBeNull();
    expect(cache.get(CACHED_ME_STORAGE_KEY)).toBeNull();
    expect(navSpy).toHaveBeenCalledTimes(1);
    const redirectArg = navSpy.mock.calls[0][0] as UrlTree;
    expect(redirectArg.toString()).toBe('/login?returnUrl=%2Ftrips%2Ftrip-busan');

    // 6. In-tab account switch without explicit AuthStore.reset() invalidates live-verified in-memory OWNER state.
    navSpy.mockClear();
    sessionKeySignal.set('firebase-uid:uid-owner-a');
    getMeMock.mockResolvedValueOnce(makeProfile({ role: 'OWNER' }));
    expect(await runGuard(adminGuard, '/admin')).toBe(true);
    expect(authStore.isProfileLiveVerified()).toBe(true);

    sessionKeySignal.set('firebase-uid:uid-uninvited-c');
    getMeMock.mockResolvedValueOnce(makeProfile({ role: 'USER' }));
    expect(((await runGuard(adminGuard, '/admin')) as UrlTree).toString()).toBe('/invite');

    // 7. Coalesced ensureProfileLoaded() started before revalidateProfileInBackground() still enforces revocation redirect.
    authStore.reset();
    navSpy.mockClear();
    sessionKeySignal.set('firebase-uid:uid-owner-a');
    cache.set(CACHED_ME_STORAGE_KEY, {
      sessionKey: 'firebase-uid:uid-owner-a',
      profile: makeProfile({ role: 'FRIEND' }),
    });
    authStore.hydrateCachedMemberProfile();
    let rejectInflight!: (err: unknown) => void;
    getMeMock.mockImplementationOnce(
      () =>
        new Promise<UserProfile>((_res, rej) => {
          rejectInflight = rej;
        }),
    );
    const firstCall = authStore.ensureProfileLoaded();
    const coalescedGuard = await runGuard(authGuard, '/trips/trip-jeju');
    expect(coalescedGuard).toBe(true);
    rejectInflight(makeHttpError('Revoked token', 401));
    await firstCall;
    await Promise.resolve();
    expect(navSpy).toHaveBeenCalledTimes(1);
    expect((navSpy.mock.calls[0][0] as UrlTree).toString()).toBe(
      '/login?returnUrl=%2Ftrips%2Ftrip-jeju',
    );
  });

  it('SessionCleanupService clears SWR/FX cache, resets connectivity/wake and all 7 root stores, and navigates to /login (T-28)', async () => {
    const cleanup = TestBed.inject(SessionCleanupService);
    const cache = TestBed.inject(OfflineCacheService);
    const connectivity = TestBed.inject(ConnectivityService);
    const wake = TestBed.inject(BackendWakeService);
    const authStore = TestBed.inject(AuthStore);
    const announcementStore = TestBed.inject(AnnouncementStore);
    const checklistStore = TestBed.inject(ChecklistStore);
    const tripStore = TestBed.inject(TripStore);
    const itineraryStore = TestBed.inject(ItineraryStore);
    const expenseStore = TestBed.inject(ExpenseStore);
    const statsStore = TestBed.inject(StatsStore);
    const router = TestBed.inject(Router);
    const navSpy = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    cache.set(CACHED_ME_STORAGE_KEY, {
      sessionKey: 'firebase-uid:uid-traveler-1',
      profile: makeProfile({ role: 'OWNER' }),
    });
    cache.set('trips', [{ id: 'trip-1' }]);
    localStorage.setItem('tripilot.fxRate.pairs', '{"JPY->TWD":{"rate":0.21,"updatedAt":1}}');
    authStore.hydrateCachedMemberProfile();

    const timeoutErr = new Error('Timeout');
    timeoutErr.name = 'TimeoutError';
    connectivity.recordApiFailure(timeoutErr);
    wake.setPreviewMode(true);

    const resetSpies = [
      vi.spyOn(announcementStore, 'reset'),
      vi.spyOn(authStore, 'reset'),
      vi.spyOn(checklistStore, 'reset'),
      vi.spyOn(tripStore, 'reset'),
      vi.spyOn(itineraryStore, 'reset'),
      vi.spyOn(expenseStore, 'reset'),
      vi.spyOn(statsStore, 'reset'),
    ];

    await cleanup.signOutAndRedirect();

    expect(signOutMock).toHaveBeenCalledTimes(1);
    expect(cache.get(CACHED_ME_STORAGE_KEY)).toBeNull();
    expect(cache.get('trips')).toBeNull();
    expect(localStorage.getItem('tripilot.fxRate.pairs')).toBeNull();
    expect(connectivity.isServerUnreachable()).toBe(false);
    expect(wake.isWaking()).toBe(false);
    for (const spy of resetSpies) {
      expect(spy).toHaveBeenCalledTimes(1);
    }
    expect(navSpy).toHaveBeenCalledWith('/login');
  });

  it('oauthConsentGuard strictly requires live-verified active member, rejects cache/offline bypass, and preserves returnUrl across /login and /invite', async () => {
    const authStore = TestBed.inject(AuthStore);
    const cache = TestBed.inject(OfflineCacheService);
    const consentUrl = '/oauth/consent?request_id=opaque-req-1';

    // 1. Unauthenticated -> /login?returnUrl=/oauth/consent?request_id=...
    authenticated.set(false);
    const unauth = await runGuard(oauthConsentGuard, consentUrl);
    expect((unauth as UrlTree).toString()).toBe(
      '/login?returnUrl=%2Foauth%2Fconsent%3Frequest_id%3Dopaque-req-1',
    );
    expect(getMeMock).not.toHaveBeenCalled();

    // 2. Cached SWR member profile is NEVER trusted without live /me verification.
    authenticated.set(true);
    cache.set(CACHED_ME_STORAGE_KEY, {
      sessionKey: 'firebase-uid:uid-traveler-1',
      profile: makeProfile({ role: 'OWNER' }),
    });
    authStore.hydrateCachedMemberProfile();
    expect(authStore.isProfileLiveVerified()).toBe(false);

    // Offline mode fails closed to /login (never allows offline consent).
    setNavigatorOnline(false);
    getMeMock.mockRejectedValueOnce(new Error('Network offline'));
    const offlineConsent = await runGuard(oauthConsentGuard, consentUrl);
    expect((offlineConsent as UrlTree).toString()).toBe(
      '/login?returnUrl=%2Foauth%2Fconsent%3Frequest_id%3Dopaque-req-1',
    );
    expect(getMeMock).toHaveBeenCalledTimes(1);

    // 3. Online 401 fails closed to /login with returnUrl.
    setNavigatorOnline(true);
    authStore.reset();
    getMeMock.mockRejectedValueOnce(makeHttpError('Expired JWT', 401));
    const online401 = await runGuard(oauthConsentGuard, consentUrl);
    expect((online401 as UrlTree).toString()).toBe(
      '/login?returnUrl=%2Foauth%2Fconsent%3Frequest_id%3Dopaque-req-1',
    );

    // 4. Live USER redirects to /invite preserving returnUrl.
    authStore.reset();
    getMeMock.mockResolvedValueOnce(makeProfile({ role: 'USER' }));
    const uninvited = await runGuard(oauthConsentGuard, consentUrl);
    expect((uninvited as UrlTree).toString()).toBe(
      '/invite?returnUrl=%2Foauth%2Fconsent%3Frequest_id%3Dopaque-req-1',
    );

    // 5. Live 403 suspended redirects to /invite preserving returnUrl.
    authStore.reset();
    getMeMock.mockRejectedValueOnce(makeHttpError('Account has been suspended', 403));
    const suspended = await runGuard(oauthConsentGuard, consentUrl);
    expect((suspended as UrlTree).toString()).toBe(
      '/invite?returnUrl=%2Foauth%2Fconsent%3Frequest_id%3Dopaque-req-1',
    );

    // 6. Live verified FRIEND activates /oauth/consent and inviteGuard honors returnUrl.
    authStore.reset();
    getMeMock.mockResolvedValueOnce(makeProfile({ role: 'FRIEND' }));
    expect(await runGuard(oauthConsentGuard, consentUrl)).toBe(true);

    const inviteReturn = await TestBed.runInInjectionContext(() =>
      inviteGuard(
        {
          queryParamMap: convertToParamMap({ returnUrl: consentUrl }),
        } as unknown as ActivatedRouteSnapshot,
        { url: `/invite?returnUrl=${encodeURIComponent(consentUrl)}` } as RouterStateSnapshot,
      ),
    );
    expect((inviteReturn as UrlTree).toString()).toBe(consentUrl);
  });
});
