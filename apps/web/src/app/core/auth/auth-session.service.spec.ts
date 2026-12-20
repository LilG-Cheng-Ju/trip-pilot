import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  provideRouter,
  RouterStateSnapshot,
  UrlTree,
} from '@angular/router';
import { vi } from 'vitest';

import { TripilotApiService } from '../api/tripilot-api.service';
import { AuthStore } from '../../state/auth.store';
import { authGuard } from './auth.guard';
import { AuthSessionService, OFFLINE_SESSION_STORAGE_KEY } from './auth-session.service';
import {
  FIREBASE_AUTH_PROVIDER,
  FirebaseAuthHandle,
  FirebaseAuthProvider,
  FirebaseUserLike,
} from './firebase-sdk.token';

const FIREBASE_CONFIG = {
  apiKey: 'test-key',
  authDomain: 'tripilot.firebaseapp.com',
  projectId: 'tripilot',
};

function setNavigatorOnline(online: boolean): void {
  Object.defineProperty(window.navigator, 'onLine', {
    configurable: true,
    value: online,
  });
}

function makeFakeUser(overrides?: Partial<FirebaseUserLike>): FirebaseUserLike {
  return {
    email: 'traveler@example.com',
    displayName: 'Alex',
    photoURL: null,
    getIdToken: async () => 'fresh-jwt-123',
    ...overrides,
  };
}

describe('AuthSessionService offline PWA continuity and bundled SDK provider', () => {
  let originalConfig: typeof window.__TRIPILOT_CONFIG__;
  let originalOnLineDescriptor: PropertyDescriptor | undefined;

  beforeEach(() => {
    localStorage.clear();
    originalConfig = window.__TRIPILOT_CONFIG__;
    originalOnLineDescriptor = Object.getOwnPropertyDescriptor(
      window.navigator,
      'onLine',
    );
    window.__TRIPILOT_CONFIG__ = { firebase: FIREBASE_CONFIG };
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    window.__TRIPILOT_CONFIG__ = originalConfig;
    if (originalOnLineDescriptor) {
      Object.defineProperty(window.navigator, 'onLine', originalOnLineDescriptor);
    } else {
      setNavigatorOnline(true);
    }
  });

  it('keeps persisted user authenticated in offline read-only mode when Firebase provider connect fails and allows authGuard', async () => {
    setNavigatorOnline(false);
    localStorage.setItem(
      OFFLINE_SESSION_STORAGE_KEY,
      JSON.stringify({
        email: 'traveler@example.com',
        displayName: 'Alex',
        photoUrl: 'https://example.com/avatar.png',
      }),
    );

    const providerMock: FirebaseAuthProvider = {
      connect: vi.fn().mockRejectedValue(new Error('Network offline')),
    };

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        { provide: FIREBASE_AUTH_PROVIDER, useValue: providerMock },
        {
          provide: TripilotApiService,
          useValue: {
            getMe: async () => {
              throw new Error('Offline');
            },
          },
        },
      ],
    });

    const service = TestBed.inject(AuthSessionService);
    await service.waitUntilReady();

    expect(service.isReady()).toBe(true);
    expect(service.isAuthenticated()).toBe(true);
    expect(service.isOfflineSession()).toBe(true);
    expect(service.userEmail()).toBe('traveler@example.com');
    expect(service.userDisplayName()).toBe('Alex');
    expect(service.userPhotoUrl()).toBe('https://example.com/avatar.png');
    expect(service.getBearerToken()).toBe('');

    const guardResult = await TestBed.runInInjectionContext(() =>
      authGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
    );
    expect(guardResult).toBe(true);
    expect(TestBed.inject(AuthStore).suspended()).toBe(false);
  });

  it('redirects to /login when offline cold-start has no persisted offline session', async () => {
    setNavigatorOnline(false);

    const providerMock: FirebaseAuthProvider = {
      connect: vi.fn().mockRejectedValue(new Error('Network offline')),
    };

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        { provide: FIREBASE_AUTH_PROVIDER, useValue: providerMock },
      ],
    });

    const service = TestBed.inject(AuthSessionService);
    await service.waitUntilReady();

    expect(service.isAuthenticated()).toBe(false);
    expect(service.isOfflineSession()).toBe(false);

    const guardResult = await TestBed.runInInjectionContext(() =>
      authGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
    );
    expect(guardResult instanceof UrlTree).toBe(true);
    expect((guardResult as UrlTree).toString()).toBe('/login');
  });

  it('recovers real Firebase ID token on online event and clears offline session when signed out', async () => {
    setNavigatorOnline(false);
    localStorage.setItem(
      OFFLINE_SESSION_STORAGE_KEY,
      JSON.stringify({
        email: 'traveler@example.com',
        displayName: 'Alex',
        photoUrl: null,
      }),
    );

    let authCallback: ((user: FirebaseUserLike | null) => void | Promise<void>) | null =
      null;
    const unsubscribeSpy = vi.fn();
    const handleMock: FirebaseAuthHandle = {
      onIdTokenChanged: (cb) => {
        authCallback = cb;
        return unsubscribeSpy;
      },
      signInWithGoogle: vi.fn(),
      signInWithEmail: vi.fn(),
      signUpWithEmail: vi.fn(),
      signOut: vi.fn().mockResolvedValue(undefined),
    };
    const connectMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('Offline'))
      .mockResolvedValueOnce(handleMock);

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        { provide: FIREBASE_AUTH_PROVIDER, useValue: { connect: connectMock } },
      ],
    });

    const service = TestBed.inject(AuthSessionService);
    await service.waitUntilReady();
    expect(service.isOfflineSession()).toBe(true);

    // Simulate connectivity restoration.
    setNavigatorOnline(true);
    window.dispatchEvent(new Event('online'));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(authCallback).not.toBeNull();
    await authCallback!(makeFakeUser());

    expect(service.isAuthenticated()).toBe(true);
    expect(service.isOfflineSession()).toBe(false);
    expect(service.getBearerToken()).toBe('fresh-jwt-123');

    // If Firebase reports the session was revoked/signed out after coming online, clear persisted offline state.
    await authCallback!(null);
    expect(service.isAuthenticated()).toBe(false);
    expect(service.isOfflineSession()).toBe(false);
    expect(localStorage.getItem(OFFLINE_SESSION_STORAGE_KEY)).toBeNull();

    TestBed.resetTestingModule();
    expect(unsubscribeSpy).toHaveBeenCalledTimes(1);
  });

  it('preserves offline session when onIdTokenChanged user.getIdToken rejects while offline', async () => {
    setNavigatorOnline(false);

    const handleMock: FirebaseAuthHandle = {
      onIdTokenChanged: (cb) => {
        void cb(
          makeFakeUser({
            getIdToken: async () => {
              throw new Error('auth/network-request-failed');
            },
          }),
        );
        return () => undefined;
      },
      signInWithGoogle: vi.fn(),
      signInWithEmail: vi.fn(),
      signUpWithEmail: vi.fn(),
      signOut: vi.fn(),
    };

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        {
          provide: FIREBASE_AUTH_PROVIDER,
          useValue: { connect: vi.fn().mockResolvedValue(handleMock) },
        },
      ],
    });

    const service = TestBed.inject(AuthSessionService);
    await service.waitUntilReady();

    expect(service.isAuthenticated()).toBe(true);
    expect(service.isOfflineSession()).toBe(true);
    expect(service.userEmail()).toBe('traveler@example.com');
    expect(localStorage.getItem(OFFLINE_SESSION_STORAGE_KEY)).not.toBeNull();
  });

  it('clears persisted offline session when signing out offline without Firebase auth handle', async () => {
    setNavigatorOnline(false);
    localStorage.setItem(
      OFFLINE_SESSION_STORAGE_KEY,
      JSON.stringify({
        email: 'traveler@example.com',
        displayName: 'Alex',
        photoUrl: null,
      }),
    );

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        {
          provide: FIREBASE_AUTH_PROVIDER,
          useValue: { connect: vi.fn().mockRejectedValue(new Error('Offline')) },
        },
      ],
    });

    const service = TestBed.inject(AuthSessionService);
    await service.waitUntilReady();
    expect(service.isAuthenticated()).toBe(true);

    await service.signOut();
    expect(service.isAuthenticated()).toBe(false);
    expect(service.isOfflineSession()).toBe(false);
    expect(service.userEmail()).toBeNull();
    expect(localStorage.getItem(OFFLINE_SESSION_STORAGE_KEY)).toBeNull();
  });

  it('signs in via injected FIREBASE_AUTH_PROVIDER and stores bearer token', async () => {
    const signedInUser = makeFakeUser({
      email: 'pilot@example.com',
      displayName: 'Pilot',
      getIdToken: async () => 'google-jwt-999',
    });
    const handleMock: FirebaseAuthHandle = {
      onIdTokenChanged: (cb) => {
        void cb(null);
        return () => undefined;
      },
      signInWithGoogle: vi.fn().mockResolvedValue(signedInUser),
      signInWithEmail: vi.fn().mockResolvedValue(signedInUser),
      signUpWithEmail: vi.fn().mockResolvedValue(signedInUser),
      signOut: vi.fn().mockResolvedValue(undefined),
    };

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        {
          provide: FIREBASE_AUTH_PROVIDER,
          useValue: { connect: vi.fn().mockResolvedValue(handleMock) },
        },
      ],
    });

    const service = TestBed.inject(AuthSessionService);
    await service.waitUntilReady();
    expect(service.isAuthenticated()).toBe(false);

    await service.signInWithGoogle();
    expect(handleMock.signInWithGoogle).toHaveBeenCalledTimes(1);
    expect(service.isAuthenticated()).toBe(true);
    expect(service.userEmail()).toBe('pilot@example.com');
    expect(service.getBearerToken()).toBe('google-jwt-999');
    expect(service.sessionIdentityKey()).toBe('firebase:pilot@example.com');
  });

  it('prefers firebase-uid:<uid> over non-unique email in sessionIdentityKey and persists uid in offline session (T-48)', async () => {
    setNavigatorOnline(true);
    const userWithUid = makeFakeUser({
      uid: 'uid-alpha-99',
      email: 'shared@example.com',
      displayName: 'Alpha',
      getIdToken: async () => 'jwt-alpha',
    });
    const handleMock: FirebaseAuthHandle = {
      onIdTokenChanged: (cb) => {
        void cb(userWithUid);
        return () => undefined;
      },
      signInWithGoogle: vi.fn(),
      signInWithEmail: vi.fn(),
      signUpWithEmail: vi.fn(),
      signOut: vi.fn().mockResolvedValue(undefined),
    };

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        {
          provide: FIREBASE_AUTH_PROVIDER,
          useValue: { connect: vi.fn().mockResolvedValue(handleMock) },
        },
      ],
    });

    const service = TestBed.inject(AuthSessionService);
    await service.waitUntilReady();

    expect(service.userUid()).toBe('uid-alpha-99');
    expect(service.sessionIdentityKey()).toBe('firebase-uid:uid-alpha-99');
    const persisted = JSON.parse(
      localStorage.getItem(OFFLINE_SESSION_STORAGE_KEY) ?? '{}',
    ) as { uid?: string };
    expect(persisted.uid).toBe('uid-alpha-99');
  });

  it('awaits online Firebase reconnection inside getFreshBearerToken() when recovering from offline cold-start (T-23, T-48)', async () => {
    setNavigatorOnline(false);
    localStorage.setItem(
      OFFLINE_SESSION_STORAGE_KEY,
      JSON.stringify({
        uid: 'uid-roaming-1',
        email: 'roaming@example.com',
        displayName: 'Roaming',
        photoUrl: null,
      }),
    );

    const recoveredUser = makeFakeUser({
      uid: 'uid-roaming-1',
      email: 'roaming@example.com',
      getIdToken: async () => 'recovered-jwt-777',
    });
    const handleMock: FirebaseAuthHandle = {
      onIdTokenChanged: (cb) => {
        setTimeout(() => void cb(recoveredUser), 10);
        return () => undefined;
      },
      signInWithGoogle: vi.fn(),
      signInWithEmail: vi.fn(),
      signUpWithEmail: vi.fn(),
      signOut: vi.fn().mockResolvedValue(undefined),
    };
    const connectMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('Offline on cold boot'))
      .mockResolvedValueOnce(handleMock);

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        { provide: FIREBASE_AUTH_PROVIDER, useValue: { connect: connectMock } },
      ],
    });

    const service = TestBed.inject(AuthSessionService);
    await service.waitUntilReady();
    expect(service.isOfflineSession()).toBe(true);

    setNavigatorOnline(true);
    window.dispatchEvent(new Event('online'));
    const token = await service.getFreshBearerToken();
    expect(token).toBe('recovered-jwt-777');
    expect(service.isOfflineSession()).toBe(false);
  });
});
