import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  CanActivateFn,
  provideRouter,
  RouterStateSnapshot,
  UrlTree,
} from '@angular/router';
import { vi } from 'vitest';

import { AuthStore } from '../../state/auth.store';
import { TripilotApiService } from '../api/tripilot-api.service';
import { UserProfile } from '../models/tripilot.models';
import { AuthSessionService } from './auth-session.service';
import { adminGuard, authGuard, inviteGuard } from './auth.guard';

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
  let getMeMock: ReturnType<typeof vi.fn>;
  let originalOnLineDescriptor: PropertyDescriptor | undefined;

  beforeEach(() => {
    originalOnLineDescriptor = Object.getOwnPropertyDescriptor(window.navigator, 'onLine');
    setNavigatorOnline(true);
    firebaseEnabled.set(true);
    authenticated.set(true);
    offlineSession.set(false);
    getMeMock = vi.fn();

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
            waitUntilReady: async () => undefined,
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
  });

  afterEach(() => {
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

  it('fails closed to /login on online non-403 getMe() failures and restricts fallback to offline mode', async () => {
    getMeMock.mockRejectedValue(makeHttpError('Invalid authentication token', 401));

    const onlineTrips = await runGuard(authGuard, '/trips');
    expect((onlineTrips as UrlTree).toString()).toBe('/login');

    const onlineDeep = await runGuard(authGuard, '/trips/trip-9');
    expect((onlineDeep as UrlTree).toString()).toBe('/login?returnUrl=%2Ftrips%2Ftrip-9');

    const onlineInvite = await runGuard(inviteGuard, '/invite');
    expect((onlineInvite as UrlTree).toString()).toBe('/login?returnUrl=%2Finvite');

    const onlineAdmin = await runGuard(adminGuard, '/admin');
    expect((onlineAdmin as UrlTree).toString()).toBe('/login?returnUrl=%2Fadmin');

    // Online 500 server error also fails closed rather than bypassing member gate.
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

  it('routes USER and 403-suspended accounts to /invite on member/admin routes and allows /invite', async () => {
    const authStore = TestBed.inject(AuthStore);
    getMeMock.mockResolvedValueOnce(makeProfile({ role: 'USER' }));

    expect(((await runGuard(authGuard, '/trips')) as UrlTree).toString()).toBe('/invite');
    expect(((await runGuard(adminGuard, '/admin')) as UrlTree).toString()).toBe('/invite');
    expect(await runGuard(inviteGuard, '/invite')).toBe(true);

    authStore.reset();
    getMeMock.mockRejectedValue(makeHttpError('Account has been suspended', 403));

    expect(((await runGuard(authGuard, '/trips')) as UrlTree).toString()).toBe('/invite');
    expect(authStore.suspended()).toBe(true);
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
    getMeMock.mockResolvedValueOnce(makeProfile({ role: 'ADMIN' }));
    expect(await runGuard(authGuard, '/trips')).toBe(true);
    expect(await runGuard(adminGuard, '/admin')).toBe(true);
    expect(((await runGuard(inviteGuard, '/invite')) as UrlTree).toString()).toBe('/trips');

    // OWNER: allowed on member and /admin routes, redirected to /trips from /invite.
    authStore.reset();
    getMeMock.mockResolvedValueOnce(makeProfile({ role: 'OWNER' }));
    expect(await runGuard(authGuard, '/trips')).toBe(true);
    expect(await runGuard(adminGuard, '/admin')).toBe(true);
    expect(((await runGuard(inviteGuard, '/invite')) as UrlTree).toString()).toBe('/trips');
  });
});
