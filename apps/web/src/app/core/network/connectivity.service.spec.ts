import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { vi } from 'vitest';

import { authInterceptor } from '../api/auth.interceptor';
import { backendWakeInterceptor } from '../api/backend-wake.interceptor';
import { AuthSessionService } from '../auth/auth-session.service';
import { BackendWakeService, WRITE_WAKE_SHOW_DELAY_MS } from './backend-wake.service';
import {
  API_REQUEST_TIMEOUT_MS,
  ConnectivityService,
  READ_SLOW_SYNC_DELAY_MS,
  VISIBILITY_RETRY_COOLDOWN_MS,
} from './connectivity.service';
import { NetworkStatusService } from './network-status.service';

describe('ConnectivityService & backendWakeInterceptor pipeline (T-46, T-47, T-30)', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let connectivity: ConnectivityService;
  let wake: BackendWakeService;
  let onlineSignal: ReturnType<typeof signal<boolean>>;
  let firebaseEnabled: ReturnType<typeof signal<boolean>>;
  let getFreshBearerTokenMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    onlineSignal = signal(true);
    firebaseEnabled = signal(true);
    getFreshBearerTokenMock = vi.fn().mockResolvedValue('jwt-123');

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor, backendWakeInterceptor])),
        provideHttpClientTesting(),
        {
          provide: NetworkStatusService,
          useValue: { isOnline: onlineSignal },
        },
        {
          provide: AuthSessionService,
          useValue: {
            isFirebaseEnabled: firebaseEnabled,
            getBearerToken: () => 'dev-token',
            getFreshBearerToken: getFreshBearerTokenMock,
          },
        },
      ],
    });

    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
    connectivity = TestBed.inject(ConnectivityService);
    wake = TestBed.inject(BackendWakeService);
    connectivity.reset();
    wake.reset();
  });

  afterEach(() => {
    httpMock.verify();
    connectivity.reset();
    wake.reset();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('excludes Firebase token refresh latency from read slow-sync and write wake timers (T-46)', async () => {
    let resolveToken!: (tok: string) => void;
    getFreshBearerTokenMock.mockImplementationOnce(
      () =>
        new Promise<string>((res) => {
          resolveToken = res;
        }),
    );

    const responsePromise = firstValueFrom(http.get('/api/v1/trips'));

    // Token refresh takes 4,500ms over roaming network — backend timers must NOT start yet.
    vi.advanceTimersByTime(4_500);
    expect(connectivity.isSlowSyncing()).toBe(false);
    expect(wake.isWaking()).toBe(false);

    resolveToken('roaming-jwt');
    await Promise.resolve();
    await Promise.resolve();

    const req = httpMock.expectOne('/api/v1/trips');
    expect(req.request.headers.get('Authorization')).toBe('Bearer roaming-jwt');

    // Only 3,900ms of backend flight time has elapsed — still silent.
    vi.advanceTimersByTime(READ_SLOW_SYNC_DELAY_MS - 100);
    expect(connectivity.isSlowSyncing()).toBe(false);

    // At 4,000ms of actual backend flight time, slow-syncing pill activates without wake overlay.
    vi.advanceTimersByTime(100);
    expect(connectivity.isSlowSyncing()).toBe(true);
    expect(wake.isWaking()).toBe(false);

    req.flush([]);
    await responsePromise;
    expect(connectivity.isSlowSyncing()).toBe(false);
    expect(connectivity.pillState()).toBe('healthy');
  });

  it('routes >= 2,000ms writes to BackendWakeService and aborts hung requests at 15,000ms with server-unreachable (T-46)', async () => {
    firebaseEnabled.set(false);

    // Slow POST activates wake overlay at 2,000ms without activating read slow-syncing.
    const writePromise = firstValueFrom(http.post('/api/v1/trips', { title: 'Busan' }));
    const postReq = httpMock.expectOne('/api/v1/trips');
    vi.advanceTimersByTime(WRITE_WAKE_SHOW_DELAY_MS);
    expect(wake.isWaking()).toBe(true);
    expect(connectivity.isSlowSyncing()).toBe(false);

    postReq.flush({ id: 'trip-1' });
    await writePromise;
    vi.advanceTimersByTime(700);
    expect(wake.isWaking()).toBe(false);

    // Hung GET aborts at 15,000ms with TimeoutError and flips server-unreachable.
    const hungPromise = firstValueFrom(http.get('/api/v1/me'));
    httpMock.expectOne('/api/v1/me');
    vi.advanceTimersByTime(API_REQUEST_TIMEOUT_MS);

    await expect(hungPromise).rejects.toMatchObject({ name: 'TimeoutError' });
    expect(connectivity.isServerUnreachable()).toBe(true);
    expect(connectivity.pillState()).toBe('server-unreachable');
    expect(connectivity.isSlowSyncing()).toBe(false);
  });

  it('distinguishes FastAPI application 503 (FX outage) from gateway 503 / transport status 0 (T-47, T-30)', async () => {
    firebaseEnabled.set(false);

    // FastAPI application-level 503 (carrying X-Request-ID + JSON { detail }) must NOT lock workspace writes.
    const fxPromise = firstValueFrom(http.get('/api/v1/fx/rate?from=JPY&to=TWD'));
    const fxReq = httpMock.expectOne('/api/v1/fx/rate?from=JPY&to=TWD');
    fxReq.flush(
      { detail: 'Live FX rate unavailable for JPY->TWD. Please provide exchange_rate manually.' },
      {
        status: 503,
        statusText: 'Service Unavailable',
        headers: { 'X-Request-ID': 'req-fx-503' },
      },
    );
    await expect(fxPromise).rejects.toBeTruthy();
    expect(connectivity.isServerUnreachable()).toBe(false);
    expect(connectivity.isReadOnlyLocked()).toBe(false);

    // Non-application gateway 503 (HTML/proxy outage without FastAPI X-Request-ID + detail) marks server-unreachable.
    const gatewayPromise = firstValueFrom(http.get('/api/v1/trips'));
    const gatewayReq = httpMock.expectOne('/api/v1/trips');
    gatewayReq.flush('upstream connect error or disconnect/reset before headers', {
      status: 503,
      statusText: 'Service Unavailable',
    });
    await expect(gatewayPromise).rejects.toBeTruthy();
    expect(connectivity.isServerUnreachable()).toBe(true);
    expect(connectivity.isReadOnlyLocked()).toBe(true);

    // A subsequent FastAPI application response (even 404 or FX 503 with X-Request-ID + detail) proves reachability and clears server-unreachable.
    const appRespPromise = firstValueFrom(http.get('/api/v1/fx/rate?from=EUR&to=TWD'));
    const appRespReq = httpMock.expectOne('/api/v1/fx/rate?from=EUR&to=TWD');
    appRespReq.flush(
      { detail: 'Live FX rate unavailable' },
      {
        status: 503,
        statusText: 'Service Unavailable',
        headers: { 'X-Request-ID': 'req-fx-alive' },
      },
    );
    await expect(appRespPromise).rejects.toBeTruthy();
    expect(connectivity.isServerUnreachable()).toBe(false);
  });

  it('enforces pillState priority and runs coalesced recovery on manual retry, visibilitychange cooldown, online, and passive recovery (T-47)', async () => {
    let recoveryCalls = 0;
    const unregister = connectivity.registerRecoveryHandler(async () => {
      recoveryCalls += 1;
      await Promise.resolve();
    });

    try {
      // Simulate status 0 transport drop
      firebaseEnabled.set(false);
      const dropPromise = firstValueFrom(http.get('/api/v1/trips'));
      httpMock.expectOne('/api/v1/trips').error(new ProgressEvent('error'));
      await expect(dropPromise).rejects.toBeTruthy();
      expect(connectivity.pillState()).toBe('server-unreachable');

      // Priority check: device-offline > server-unreachable > slow-syncing > healthy
      const endRead = connectivity.beginReadRequest();
      vi.advanceTimersByTime(READ_SLOW_SYNC_DELAY_MS);
      expect(connectivity.isSlowSyncing()).toBe(true);
      expect(connectivity.pillState()).toBe('server-unreachable');

      onlineSignal.set(false);
      TestBed.flushEffects();
      expect(connectivity.pillState()).toBe('device-offline');
      expect(connectivity.isSlowSyncing()).toBe(false);
      endRead();

      // Returning online clears serverUnreachable and triggers recovery
      onlineSignal.set(true);
      window.dispatchEvent(new Event('online'));
      await connectivity.retryNow();
      expect(recoveryCalls).toBe(1);
      expect(connectivity.isServerUnreachable()).toBe(false);

      // Re-enter server-unreachable and test foreground visibilitychange with 1,000ms cooldown
      const timeoutErr = new Error('Timed out');
      timeoutErr.name = 'TimeoutError';
      connectivity.recordApiFailure(timeoutErr);
      expect(connectivity.isServerUnreachable()).toBe(true);

      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        value: 'visible',
      });
      document.dispatchEvent(new Event('visibilitychange'));
      document.dispatchEvent(new Event('visibilitychange')); // Inside 1s cooldown -> coalesced/skipped
      await connectivity.retryNow();
      expect(recoveryCalls).toBe(2);

      vi.advanceTimersByTime(VISIBILITY_RETRY_COOLDOWN_MS + 50);
      document.dispatchEvent(new Event('visibilitychange'));
      await connectivity.retryNow();
      expect(recoveryCalls).toBe(3);

      // Passive API success transitions serverUnreachable true -> false and dispatches recovery
      connectivity.recordApiSuccess();
      await connectivity.retryNow();
      expect(connectivity.isServerUnreachable()).toBe(false);
      expect(recoveryCalls).toBe(4);
    } finally {
      unregister();
    }
  });
});
