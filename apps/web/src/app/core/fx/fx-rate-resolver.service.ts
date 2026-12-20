import { inject, Injectable } from '@angular/core';

import { TripilotApiService } from '../api/tripilot-api.service';
import { FX_PAIR_CACHE_TTL_MS } from '../constants/app-limits';
import { NetworkStatusService } from '../network/network-status.service';
import { roundFxRate } from '../utils/travel-format.utils';

export type FxResolutionStatus = 'same' | 'live' | 'cached' | 'manual_required';

export interface FxRateResolution {
  status: FxResolutionStatus;
  rate: number | null;
  manualRequired: boolean;
  cachedAt?: number;
}

interface CachedFxEntry {
  rate: number;
  updatedAt: number;
}

// Uses the tripilot.fxRate. prefix so OfflineCacheService.clearAll() wipes it on sign-out.
const FX_CACHE_STORAGE_KEY = 'tripilot.fxRate.pairs';
const ISO_CURRENCY_CODE_RE = /^[A-Z]{3}$/;

/** Resolves cross-currency FX rates with TTL-bounded local caching and explicit manual-entry detection. */
@Injectable({ providedIn: 'root' })
export class FxRateResolverService {
  private readonly api = inject(TripilotApiService);
  private readonly networkStatus = inject(NetworkStatusService);

  async resolve(fromCurrency: string, toCurrency: string): Promise<FxRateResolution> {
    const src = fromCurrency.trim().toUpperCase();
    const dst = toCurrency.trim().toUpperCase();
    if (!ISO_CURRENCY_CODE_RE.test(src) || !ISO_CURRENCY_CODE_RE.test(dst)) {
      return { status: 'manual_required', rate: null, manualRequired: true };
    }
    if (src === dst) {
      return { status: 'same', rate: 1, manualRequired: false };
    }

    if (this.networkStatus.isOnline()) {
      try {
        const res = await this.api.getExchangeRate(src, dst);
        // Fail closed: only trust explicit live/identity upstream sources, never fallback/error/stale.
        const isLiveSource = res?.source === 'open_er_api' || res?.source === 'identity';
        if (
          res &&
          isLiveSource &&
          typeof res.rate === 'number' &&
          Number.isFinite(res.rate) &&
          res.rate > 0
        ) {
          const rounded = roundFxRate(res.rate);
          this.cacheRate(src, dst, rounded);
          return { status: 'live', rate: rounded, manualRequired: false };
        }
      } catch {
        // Fall through to cached rate or explicit manual entry when live lookup fails.
      }
    }

    const cached = this.readCachedEntry(src, dst);
    if (cached) {
      return {
        status: 'cached',
        rate: cached.rate,
        manualRequired: false,
        cachedAt: cached.updatedAt,
      };
    }
    return { status: 'manual_required', rate: null, manualRequired: true };
  }

  getCachedRate(fromCurrency: string, toCurrency: string): number | null {
    const src = fromCurrency.trim().toUpperCase();
    const dst = toCurrency.trim().toUpperCase();
    if (!ISO_CURRENCY_CODE_RE.test(src) || !ISO_CURRENCY_CODE_RE.test(dst)) {
      return null;
    }
    if (src === dst) {
      return 1;
    }
    return this.readCachedEntry(src, dst)?.rate ?? null;
  }

  cacheRate(fromCurrency: string, toCurrency: string, rate: number): void {
    const src = fromCurrency.trim().toUpperCase();
    const dst = toCurrency.trim().toUpperCase();
    if (
      !ISO_CURRENCY_CODE_RE.test(src) ||
      !ISO_CURRENCY_CODE_RE.test(dst) ||
      src === dst ||
      !Number.isFinite(rate) ||
      rate <= 0
    ) {
      return;
    }
    const now = Date.now();
    const map = this.readValidCacheMap(now);
    map[this.pairKey(src, dst)] = {
      rate: roundFxRate(rate),
      updatedAt: now,
    };
    this.writeCacheMap(map);
  }

  private pairKey(src: string, dst: string): string {
    return `${src}->${dst}`;
  }

  private readCachedEntry(src: string, dst: string): CachedFxEntry | null {
    const map = this.readValidCacheMap(Date.now());
    const entry = map[this.pairKey(src, dst)];
    if (!entry) {
      return null;
    }
    return {
      rate: roundFxRate(entry.rate),
      updatedAt: entry.updatedAt,
    };
  }

  private isValidCachedEntry(entry: unknown, now: number): entry is CachedFxEntry {
    if (!entry || typeof entry !== 'object') {
      return false;
    }
    const { rate, updatedAt } = entry as Partial<CachedFxEntry>;
    return (
      typeof rate === 'number' &&
      Number.isFinite(rate) &&
      rate > 0 &&
      typeof updatedAt === 'number' &&
      Number.isFinite(updatedAt) &&
      updatedAt > 0 &&
      now - updatedAt <= FX_PAIR_CACHE_TTL_MS
    );
  }

  private readValidCacheMap(now: number): Record<string, CachedFxEntry> {
    try {
      const raw = localStorage.getItem(FX_CACHE_STORAGE_KEY);
      if (!raw) {
        return {};
      }
      const parsed = JSON.parse(raw) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        localStorage.removeItem(FX_CACHE_STORAGE_KEY);
        return {};
      }
      const clean: Record<string, CachedFxEntry> = {};
      let pruned = false;
      for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
        if (this.isValidCachedEntry(value, now)) {
          clean[key] = {
            rate: roundFxRate(value.rate),
            updatedAt: value.updatedAt,
          };
        } else {
          pruned = true;
        }
      }
      if (pruned) {
        if (Object.keys(clean).length === 0) {
          localStorage.removeItem(FX_CACHE_STORAGE_KEY);
        } else {
          this.writeCacheMap(clean);
        }
      }
      return clean;
    } catch {
      return {};
    }
  }

  private writeCacheMap(map: Record<string, CachedFxEntry>): void {
    try {
      localStorage.setItem(FX_CACHE_STORAGE_KEY, JSON.stringify(map));
    } catch {
      // Ignore storage quota or private-browsing errors.
    }
  }
}
