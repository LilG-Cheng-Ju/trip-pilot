import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { TripilotApiService } from '../api/tripilot-api.service';
import { OfflineCacheService } from '../cache/offline-cache.service';
import { FX_PAIR_CACHE_TTL_MS } from '../constants/app-limits';
import { FxRateResponse } from '../models/tripilot.models';
import { NetworkStatusService } from '../network/network-status.service';
import { FxRateResolverService } from './fx-rate-resolver.service';

describe('FxRateResolverService', () => {
  let service: FxRateResolverService;
  let network: NetworkStatusService;
  let getExchangeRateImpl: (from: string, to: string) => Promise<FxRateResponse>;

  beforeEach(() => {
    localStorage.clear();
    getExchangeRateImpl = async () => ({
      from_currency: 'JPY',
      to_currency: 'TWD',
      rate: 0.2154,
      source: 'open_er_api',
      cached: false,
    });

    TestBed.configureTestingModule({
      providers: [
        {
          provide: TripilotApiService,
          useValue: {
            getExchangeRate: (from: string, to: string) => getExchangeRateImpl(from, to),
          },
        },
      ],
    });
    service = TestBed.inject(FxRateResolverService);
    network = TestBed.inject(NetworkStatusService);
    network.isOnline.set(true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('returns rate 1 with status same when currencies match', async () => {
    const result = await service.resolve('twd', 'TWD');
    expect(result).toEqual({ status: 'same', rate: 1, manualRequired: false });
  });

  it('fetches live cross-currency rate, caches it with timestamp, and returns status live', async () => {
    const result = await service.resolve('jpy', 'twd');
    expect(result).toEqual({ status: 'live', rate: 0.2154, manualRequired: false });
    expect(service.getCachedRate('JPY', 'TWD')).toBe(0.2154);

    // Cached entry should also be cleared on sign-out via OfflineCacheService.clearAll().
    TestBed.inject(OfflineCacheService).clearAll();
    expect(service.getCachedRate('JPY', 'TWD')).toBeNull();
  });

  it('falls back to cached rate on network error without overwriting with 1.0', async () => {
    service.cacheRate('JPY', 'TWD', 0.213);
    getExchangeRateImpl = async () => {
      throw new Error('Network offline');
    };

    const result = await service.resolve('JPY', 'TWD');
    expect(result.status).toBe('cached');
    expect(result.rate).toBe(0.213);
    expect(result.manualRequired).toBe(false);
    expect(typeof result.cachedAt).toBe('number');
  });

  it('requires manual entry instead of returning 1.0 when offline or response is invalid without cache', async () => {
    network.isOnline.set(false);
    const offlineResult = await service.resolve('JPY', 'TWD');
    expect(offlineResult).toEqual({
      status: 'manual_required',
      rate: null,
      manualRequired: true,
    });

    network.isOnline.set(true);
    getExchangeRateImpl = async () => ({
      from_currency: 'THB',
      to_currency: 'TWD',
      rate: 1,
      source: 'fallback',
      cached: false,
    });
    const fallbackOneResult = await service.resolve('THB', 'TWD');
    expect(fallbackOneResult).toEqual({
      status: 'manual_required',
      rate: null,
      manualRequired: true,
    });

    getExchangeRateImpl = async () => ({
      from_currency: 'EUR',
      to_currency: 'TWD',
      rate: 0,
      source: 'open_er_api',
      cached: false,
    });
    const zeroRateResult = await service.resolve('EUR', 'TWD');
    expect(zeroRateResult).toEqual({
      status: 'manual_required',
      rate: null,
      manualRequired: true,
    });
  });

  it('rejects non-1 fallback and error/stale/unknown sources without caching them when uncached', async () => {
    for (const source of ['fallback', 'error', 'stale', 'unknown', '']) {
      getExchangeRateImpl = async () => ({
        from_currency: 'JPY',
        to_currency: 'TWD',
        rate: 0.211,
        source,
        cached: false,
      });

      const result = await service.resolve('JPY', 'TWD');
      expect(result).toEqual({
        status: 'manual_required',
        rate: null,
        manualRequired: true,
      });
      expect(service.getCachedRate('JPY', 'TWD')).toBeNull();
      expect(localStorage.getItem('tripilot.fxRate.pairs')).toBeNull();
    }
  });

  it('returns prior cached entry without overwriting it when upstream returns fallback rate', async () => {
    service.cacheRate('JPY', 'TWD', 0.215);
    getExchangeRateImpl = async () => ({
      from_currency: 'JPY',
      to_currency: 'TWD',
      rate: 0.211,
      source: 'fallback',
      cached: false,
    });

    const result = await service.resolve('JPY', 'TWD');
    expect(result.status).toBe('cached');
    expect(result.rate).toBe(0.215);
    expect(result.manualRequired).toBe(false);
    expect(typeof result.cachedAt).toBe('number');
    expect(service.getCachedRate('JPY', 'TWD')).toBe(0.215);
  });

  it('handles HTTP 503 failures by returning cached rate if present or manual_required if uncached', async () => {
    getExchangeRateImpl = async () => {
      throw new Error('Http failure response for /api/v1/fx: 503 Service Unavailable');
    };

    const uncachedResult = await service.resolve('USD', 'TWD');
    expect(uncachedResult).toEqual({
      status: 'manual_required',
      rate: null,
      manualRequired: true,
    });
    expect(service.getCachedRate('USD', 'TWD')).toBeNull();

    service.cacheRate('USD', 'TWD', 32.15);
    const cachedResult = await service.resolve('USD', 'TWD');
    expect(cachedResult.status).toBe('cached');
    expect(cachedResult.rate).toBe(32.15);
    expect(cachedResult.manualRequired).toBe(false);
    expect(typeof cachedResult.cachedAt).toBe('number');
  });

  it('accepts identity source as live when rate is valid', async () => {
    getExchangeRateImpl = async () => ({
      from_currency: 'USD',
      to_currency: 'PAB',
      rate: 1,
      source: 'identity',
      cached: false,
    });

    const result = await service.resolve('USD', 'PAB');
    expect(result).toEqual({ status: 'live', rate: 1, manualRequired: false });
    expect(service.getCachedRate('USD', 'PAB')).toBe(1);
  });

  it('expires and prunes cached FX pairs older than FX_PAIR_CACHE_TTL_MS or missing positive updatedAt', async () => {
    const t0 = 1_700_000_000_000;
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(t0);
    service.cacheRate('JPY', 'TWD', 0.214);
    network.isOnline.set(false);

    nowSpy.mockReturnValue(t0 + FX_PAIR_CACHE_TTL_MS);
    const atBoundary = await service.resolve('JPY', 'TWD');
    expect(atBoundary).toEqual({
      status: 'cached',
      rate: 0.214,
      manualRequired: false,
      cachedAt: t0,
    });

    nowSpy.mockReturnValue(t0 + FX_PAIR_CACHE_TTL_MS + 1);
    const expired = await service.resolve('JPY', 'TWD');
    expect(expired).toEqual({
      status: 'manual_required',
      rate: null,
      manualRequired: true,
    });
    expect(service.getCachedRate('JPY', 'TWD')).toBeNull();
    expect(localStorage.getItem('tripilot.fxRate.pairs')).toBeNull();

    localStorage.setItem(
      'tripilot.fxRate.pairs',
      JSON.stringify({
        'EUR->TWD': { rate: 34.5 },
        'KRW->TWD': { rate: 0.023, updatedAt: 0 },
        'USD->TWD': { rate: 32.1, updatedAt: -10 },
      }),
    );
    expect(await service.resolve('EUR', 'TWD')).toEqual({
      status: 'manual_required',
      rate: null,
      manualRequired: true,
    });
    expect(service.getCachedRate('KRW', 'TWD')).toBeNull();
    expect(service.getCachedRate('USD', 'TWD')).toBeNull();
    expect(localStorage.getItem('tripilot.fxRate.pairs')).toBeNull();
  });

  it('rejects non-alphabetic 3-character currency codes in resolve, getCachedRate, and cacheRate', async () => {
    for (const [src, dst] of [
      ['   ', '   '],
      ['123', '123'],
      ['A/B', 'TWD'],
      ['USD', 'TW1'],
      ['US$', 'TWD'],
    ] as const) {
      expect(await service.resolve(src, dst)).toEqual({
        status: 'manual_required',
        rate: null,
        manualRequired: true,
      });
      expect(service.getCachedRate(src, dst)).toBeNull();
      service.cacheRate(src, dst, 30);
    }
    expect(localStorage.getItem('tripilot.fxRate.pairs')).toBeNull();
  });
});
