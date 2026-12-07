import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { vi } from 'vitest';

import { AuthSessionService } from '../auth/auth-session.service';
import { authInterceptor } from './auth.interceptor';

interface SessionMock {
  isFirebaseEnabled: ReturnType<typeof vi.fn<() => boolean>>;
  getBearerToken: ReturnType<typeof vi.fn<() => string>>;
  getFreshBearerToken: ReturnType<typeof vi.fn<() => Promise<string>>>;
}

describe('authInterceptor', () => {
  let http: HttpClient;
  let httpTesting: HttpTestingController;
  let sessionMock: SessionMock;
  let originalConfig: typeof window.__TRIPILOT_CONFIG__;

  beforeEach(() => {
    originalConfig = window.__TRIPILOT_CONFIG__;
    window.__TRIPILOT_CONFIG__ = {};

    sessionMock = {
      isFirebaseEnabled: vi.fn<() => boolean>(() => false),
      getBearerToken: vi.fn<() => string>(() => 'dev-local-token'),
      getFreshBearerToken: vi.fn<() => Promise<string>>(async () => 'fresh-firebase-jwt'),
    };

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: AuthSessionService, useValue: sessionMock },
      ],
    });

    http = TestBed.inject(HttpClient);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
    vi.restoreAllMocks();
    window.__TRIPILOT_CONFIG__ = originalConfig;
  });

  it('attaches Bearer token for relative protected /api/v1/ requests and skips /api/v1/public/', async () => {
    const protectedPromise = firstValueFrom(http.get('/api/v1/trips'));
    const protectedReq = httpTesting.expectOne('/api/v1/trips');
    expect(protectedReq.request.headers.get('Authorization')).toBe('Bearer dev-local-token');
    protectedReq.flush({});
    await protectedPromise;

    const publicPromise = firstValueFrom(http.get('/api/v1/public/trips/1'));
    const publicReq = httpTesting.expectOne('/api/v1/public/trips/1');
    expect(publicReq.request.headers.has('Authorization')).toBe(false);
    publicReq.flush({});
    await publicPromise;
  });

  it('attaches Bearer token for configured origin-only apiBaseUrl and skips its public endpoints', async () => {
    window.__TRIPILOT_CONFIG__ = { apiBaseUrl: 'https://api.tripilot.test/' };

    const protectedPromise = firstValueFrom(http.get('https://api.tripilot.test/api/v1/trips'));
    const protectedReq = httpTesting.expectOne('https://api.tripilot.test/api/v1/trips');
    expect(protectedReq.request.headers.get('Authorization')).toBe('Bearer dev-local-token');
    protectedReq.flush({});
    await protectedPromise;

    const publicPromise = firstValueFrom(
      http.get('https://api.tripilot.test/api/v1/public/trips/share-token'),
    );
    const publicReq = httpTesting.expectOne(
      'https://api.tripilot.test/api/v1/public/trips/share-token',
    );
    expect(publicReq.request.headers.has('Authorization')).toBe(false);
    publicReq.flush({});
    await publicPromise;
  });

  it('supports configured apiBaseUrl with a base path and rejects paths outside that prefix', async () => {
    window.__TRIPILOT_CONFIG__ = { apiBaseUrl: 'https://api.tripilot.test/subapp/' };

    const protectedPromise = firstValueFrom(
      http.get('https://api.tripilot.test/subapp/api/v1/trips'),
    );
    const protectedReq = httpTesting.expectOne('https://api.tripilot.test/subapp/api/v1/trips');
    expect(protectedReq.request.headers.get('Authorization')).toBe('Bearer dev-local-token');
    protectedReq.flush({});
    await protectedPromise;

    const publicPromise = firstValueFrom(
      http.get('https://api.tripilot.test/subapp/api/v1/public/trips/1'),
    );
    const publicReq = httpTesting.expectOne(
      'https://api.tripilot.test/subapp/api/v1/public/trips/1',
    );
    expect(publicReq.request.headers.has('Authorization')).toBe(false);
    publicReq.flush({});
    await publicPromise;

    const wrongBasePromise = firstValueFrom(http.get('https://api.tripilot.test/api/v1/trips'));
    const wrongBaseReq = httpTesting.expectOne('https://api.tripilot.test/api/v1/trips');
    expect(wrongBaseReq.request.headers.has('Authorization')).toBe(false);
    wrongBaseReq.flush({});
    await wrongBasePromise;
  });

  it('never attaches Bearer token to lookalike, external, or protocol-relative hosts', async () => {
    window.__TRIPILOT_CONFIG__ = { apiBaseUrl: 'https://api.tripilot.test' };

    const untrustedUrls = [
      'https://api.tripilot.test.evil.com/api/v1/trips',
      'https://evil.example/api/v1/trips',
      '//evil.example/api/v1/trips',
      'http://api.tripilot.test/api/v1/trips',
    ];

    for (const url of untrustedUrls) {
      const reqPromise = firstValueFrom(http.get(url));
      const req = httpTesting.expectOne(url);
      expect(req.request.headers.has('Authorization')).toBe(false);
      req.flush({});
      await reqPromise;
    }
  });

  it('never attaches Bearer token to path-traversal or percent-encoded dot-segment URLs', async () => {
    const traversalUrls = [
      '/api/v1/public/../me',
      '/api/v1/trips/../../other',
      '/api/v1/%2e%2e/me',
      '/api/v1/public/%2E%2E/me',
      '/api/v1/./me',
    ];

    for (const url of traversalUrls) {
      const reqPromise = firstValueFrom(http.get(url));
      const req = httpTesting.expectOne(url);
      expect(req.request.headers.has('Authorization')).toBe(false);
      req.flush({});
      await reqPromise;
    }
  });

  it('uses async getFreshBearerToken when Firebase is enabled and skips public or untrusted URLs', async () => {
    sessionMock.isFirebaseEnabled.mockReturnValue(true);

    const protectedPromise = firstValueFrom(http.get('/api/v1/me'));
    await Promise.resolve();
    const protectedReq = httpTesting.expectOne('/api/v1/me');
    expect(protectedReq.request.headers.get('Authorization')).toBe('Bearer fresh-firebase-jwt');
    protectedReq.flush({});
    await protectedPromise;
    expect(sessionMock.getFreshBearerToken).toHaveBeenCalledTimes(1);

    const publicPromise = firstValueFrom(http.get('/api/v1/public/trips/1'));
    const publicReq = httpTesting.expectOne('/api/v1/public/trips/1');
    expect(publicReq.request.headers.has('Authorization')).toBe(false);
    publicReq.flush({});
    await publicPromise;

    const untrustedPromise = firstValueFrom(http.get('https://evil.example/api/v1/trips'));
    const untrustedReq = httpTesting.expectOne('https://evil.example/api/v1/trips');
    expect(untrustedReq.request.headers.has('Authorization')).toBe(false);
    untrustedReq.flush({});
    await untrustedPromise;

    expect(sessionMock.getFreshBearerToken).toHaveBeenCalledTimes(1);
  });
});
