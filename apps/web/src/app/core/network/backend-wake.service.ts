import { computed, inject, Injectable, isDevMode, signal } from '@angular/core';

import { NetworkStatusService } from './network-status.service';

export const WRITE_WAKE_SHOW_DELAY_MS = 2_000;
export const WAKE_MIN_DISPLAY_MS = 650;

/**
 * Tracks slow write/mutation requests (`POST | PUT | PATCH | DELETE` taking `>= 2,000 ms`)
 * so the full-screen wake overlay prevents duplicate mutations while never blocking read browsing.
 */
@Injectable({ providedIn: 'root' })
export class BackendWakeService {
  private readonly network = inject(NetworkStatusService);

  private readonly wakingState = signal(false);
  private readonly previewMode = signal(false);

  readonly isWaking = computed(() => this.wakingState() || this.previewMode());
  readonly isPreviewMode = this.previewMode.asReadonly();

  private inflightWriteCount = 0;
  private shownAt: number | null = null;
  private showTimer: ReturnType<typeof setTimeout> | null = null;
  private hideTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    if (isDevMode() && typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('previewWake') === '1') {
        this.previewMode.set(true);
      }
    }
  }

  /** Arm the delayed full-screen wake overlay for an online write/mutation request. */
  beginWriteRequest(): void {
    if (!this.network.isOnline()) {
      return;
    }

    this.inflightWriteCount += 1;

    if (this.hideTimer !== null) {
      clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }

    if (!this.wakingState() && this.showTimer === null) {
      this.showTimer = setTimeout(() => {
        this.showTimer = null;
        if (this.inflightWriteCount > 0 && this.network.isOnline()) {
          this.shownAt = Date.now();
          this.wakingState.set(true);
        }
      }, WRITE_WAKE_SHOW_DELAY_MS);
    }
  }

  /** Record write request completion and release the wake lock after any minimum display window. */
  endWriteRequest(backendResponded: boolean): void {
    this.inflightWriteCount = Math.max(0, this.inflightWriteCount - 1);

    if (backendResponded || this.inflightWriteCount === 0) {
      if (this.showTimer !== null) {
        clearTimeout(this.showTimer);
        this.showTimer = null;
      }

      if (this.wakingState()) {
        const elapsed = this.shownAt !== null ? Date.now() - this.shownAt : WAKE_MIN_DISPLAY_MS;
        const remaining = Math.max(0, WAKE_MIN_DISPLAY_MS - elapsed);

        if (this.hideTimer !== null) {
          clearTimeout(this.hideTimer);
          this.hideTimer = null;
        }

        if (remaining === 0) {
          this.wakingState.set(false);
          this.shownAt = null;
        } else {
          this.hideTimer = setTimeout(() => {
            this.hideTimer = null;
            this.wakingState.set(false);
            this.shownAt = null;
          }, remaining);
        }
      }
    }
  }

  setPreviewMode(enabled: boolean): void {
    this.previewMode.set(enabled);
  }

  dismissPreview(): void {
    this.previewMode.set(false);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.has('previewWake')) {
        url.searchParams.delete('previewWake');
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      }
    }
  }

  /** Clear timers and internal wake tracking state (used in tests or session resets). */
  reset(): void {
    if (this.showTimer !== null) {
      clearTimeout(this.showTimer);
      this.showTimer = null;
    }
    if (this.hideTimer !== null) {
      clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
    this.inflightWriteCount = 0;
    this.shownAt = null;
    this.wakingState.set(false);
    this.previewMode.set(false);
  }
}
