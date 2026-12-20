import { HttpErrorResponse } from '@angular/common/http';
import {
  computed,
  DestroyRef,
  DOCUMENT,
  effect,
  inject,
  Injectable,
  signal,
  untracked,
} from '@angular/core';

import { isConnectivityOrGatewayFailure } from '../utils/http-error.utils';
import { NetworkStatusService } from './network-status.service';

export const API_REQUEST_TIMEOUT_MS = 15_000;
export const READ_SLOW_SYNC_DELAY_MS = 4_000;
export const VISIBILITY_RETRY_COOLDOWN_MS = 1_000;

export type ConnectivityPillState =
  | 'device-offline'
  | 'server-unreachable'
  | 'slow-syncing'
  | 'healthy';

export type ConnectivityRecoveryHandler = () => Promise<void> | void;

/**
 * Coordinates tri-state workspace connectivity (`device-offline`, `server-unreachable`,
 * `slow-syncing`), `>= 4,000 ms` read sync indicators, and manual/foreground/online recovery.
 */
@Injectable({ providedIn: 'root' })
export class ConnectivityService {
  private readonly network = inject(NetworkStatusService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly doc = inject(DOCUMENT);

  private readonly serverUnreachableState = signal(false);
  private readonly slowSyncingState = signal(false);
  private readonly retryingState = signal(false);

  readonly isServerUnreachable = this.serverUnreachableState.asReadonly();
  readonly isSlowSyncing = this.slowSyncingState.asReadonly();
  readonly isRetrying = this.retryingState.asReadonly();

  readonly isReadOnlyLocked = computed(
    () => !this.network.isOnline() || this.serverUnreachableState(),
  );

  readonly pillState = computed<ConnectivityPillState>(() => {
    if (!this.network.isOnline()) {
      return 'device-offline';
    }
    if (this.serverUnreachableState()) {
      return 'server-unreachable';
    }
    if (this.slowSyncingState()) {
      return 'slow-syncing';
    }
    return 'healthy';
  });

  private inflightReadCount = 0;
  private slowSyncTimer: ReturnType<typeof setTimeout> | null = null;
  private inflightRecovery: Promise<void> | null = null;
  private lastAutoVisibilityRetryAt: number | null = null;
  private readonly recoveryHandlers = new Set<ConnectivityRecoveryHandler>();

  constructor() {
    effect(() => {
      if (!this.network.isOnline()) {
        untracked(() => {
          this.clearSlowSyncTimer();
          this.slowSyncingState.set(false);
        });
      }
    });

    if (typeof window !== 'undefined') {
      const handleOnline = (): void => {
        this.serverUnreachableState.set(false);
        void this.retryNow();
      };
      const handleVisibilityChange = (): void => {
        if (
          this.doc.visibilityState !== 'visible' ||
          !this.network.isOnline() ||
          !this.serverUnreachableState()
        ) {
          return;
        }
        const now = Date.now();
        if (
          this.lastAutoVisibilityRetryAt !== null &&
          now - this.lastAutoVisibilityRetryAt < VISIBILITY_RETRY_COOLDOWN_MS
        ) {
          return;
        }
        this.lastAutoVisibilityRetryAt = now;
        void this.retryNow();
      };

      window.addEventListener('online', handleOnline);
      this.doc.addEventListener('visibilitychange', handleVisibilityChange);
      this.destroyRef.onDestroy(() => {
        window.removeEventListener('online', handleOnline);
        this.doc.removeEventListener('visibilitychange', handleVisibilityChange);
      });
    }
  }

  /**
   * Track an online `GET` / `HEAD` request and return an idempotent completion callback.
   * Read requests never activate the full-screen wake overlay; only `>= 4,000 ms` reads
   * surface the non-blocking `slow-syncing` floating pill.
   */
  beginReadRequest(): () => void {
    this.inflightReadCount += 1;
    if (
      this.network.isOnline() &&
      !this.slowSyncingState() &&
      this.slowSyncTimer === null
    ) {
      this.slowSyncTimer = setTimeout(() => {
        this.slowSyncTimer = null;
        if (this.inflightReadCount > 0 && this.network.isOnline()) {
          this.slowSyncingState.set(true);
        }
      }, READ_SLOW_SYNC_DELAY_MS);
    }

    let settled = false;
    return () => {
      if (settled) {
        return;
      }
      settled = true;
      this.inflightReadCount = Math.max(0, this.inflightReadCount - 1);
      if (this.inflightReadCount === 0) {
        this.clearSlowSyncTimer();
        this.slowSyncingState.set(false);
      }
    };
  }

  /** Mark the Tripilot FastAPI application reachable and dispatch passive recovery if needed. */
  recordApiSuccess(): void {
    const wasUnreachable = this.serverUnreachableState();
    if (wasUnreachable) {
      this.serverUnreachableState.set(false);
      if (this.inflightRecovery === null) {
        void this.retryNow();
      }
    }
  }

  /** Classify an API error into `server-unreachable` vs application-level response. */
  recordApiFailure(err: unknown): void {
    if (!this.network.isOnline()) {
      return;
    }
    if (isConnectivityOrGatewayFailure(err, true)) {
      this.serverUnreachableState.set(true);
      return;
    }
    if (err instanceof HttpErrorResponse && err.status > 0) {
      // Any response generated by the Tripilot FastAPI application proves reachability.
      this.recordApiSuccess();
    }
  }

  /** Register a store/profile recovery callback invoked on manual, online, foreground, or passive recovery. */
  registerRecoveryHandler(handler: ConnectivityRecoveryHandler): () => void {
    this.recoveryHandlers.add(handler);
    return () => {
      this.recoveryHandlers.delete(handler);
    };
  }

  /** Execute all registered store/profile recovery callbacks with single-flight coalescing. */
  retryNow(): Promise<void> {
    if (this.inflightRecovery !== null) {
      return this.inflightRecovery;
    }
    const handlers = [...this.recoveryHandlers];
    if (handlers.length === 0) {
      return Promise.resolve();
    }

    this.retryingState.set(true);
    const run = (async () => {
      try {
        await Promise.allSettled(
          handlers.map(async (fn) => {
            await fn();
          }),
        );
      } finally {
        this.retryingState.set(false);
        this.inflightRecovery = null;
      }
    })();
    this.inflightRecovery = run;
    return run;
  }

  /** Reset transient connectivity flags and timers (preserving singleton store handler registrations). */
  reset(): void {
    this.clearSlowSyncTimer();
    this.inflightReadCount = 0;
    this.lastAutoVisibilityRetryAt = null;
    this.serverUnreachableState.set(false);
    this.slowSyncingState.set(false);
    this.retryingState.set(false);
  }

  private clearSlowSyncTimer(): void {
    if (this.slowSyncTimer !== null) {
      clearTimeout(this.slowSyncTimer);
      this.slowSyncTimer = null;
    }
  }
}
