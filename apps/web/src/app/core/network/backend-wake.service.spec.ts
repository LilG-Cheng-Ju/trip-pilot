import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { pickNextWakeIndex } from '../../shared/backend-wake-messages';
import {
  BackendWakeService,
  WAKE_MIN_DISPLAY_MS,
  WRITE_WAKE_SHOW_DELAY_MS,
} from './backend-wake.service';
import { NetworkStatusService } from './network-status.service';

describe('BackendWakeService (write-only wake overlay, T-46)', () => {
  let service: BackendWakeService;
  let onlineSignal: ReturnType<typeof signal<boolean>>;

  beforeEach(() => {
    vi.useFakeTimers();
    onlineSignal = signal(true);
    TestBed.configureTestingModule({
      providers: [
        {
          provide: NetworkStatusService,
          useValue: { isOnline: onlineSignal },
        },
      ],
    });
    service = TestBed.inject(BackendWakeService);
    service.reset();
  });

  afterEach(() => {
    service.reset();
    vi.useRealTimers();
  });

  it('never shows the wake overlay for write mutations finishing under 2,000ms (T-46)', () => {
    service.beginWriteRequest();
    vi.advanceTimersByTime(WRITE_WAKE_SHOW_DELAY_MS - 50);
    expect(service.isWaking()).toBe(false);

    service.endWriteRequest(true);
    vi.advanceTimersByTime(1000);
    expect(service.isWaking()).toBe(false);
  });

  it('shows the wake overlay at 2,000ms on slow writes (even right after a warm response) and holds for 650ms (T-46)', () => {
    service.beginWriteRequest();
    service.endWriteRequest(true);
    expect(service.isWaking()).toBe(false);

    service.beginWriteRequest();
    vi.advanceTimersByTime(WRITE_WAKE_SHOW_DELAY_MS);
    expect(service.isWaking()).toBe(true);

    vi.advanceTimersByTime(150);
    service.endWriteRequest(true);
    expect(service.isWaking()).toBe(true);

    vi.advanceTimersByTime(WAKE_MIN_DISPLAY_MS - 150);
    expect(service.isWaking()).toBe(false);
  });

  it('does not trigger while offline (T-46)', () => {
    onlineSignal.set(false);
    service.beginWriteRequest();
    vi.advanceTimersByTime(WRITE_WAKE_SHOW_DELAY_MS + 200);
    expect(service.isWaking()).toBe(false);
  });

  it('picks a different next wake message index when multiple messages exist', () => {
    for (let current = 0; current < 5; current += 1) {
      const next = pickNextWakeIndex(5, current, () => 0);
      expect(next).not.toBe(current);
      expect(next).toBeGreaterThanOrEqual(0);
      expect(next).toBeLessThan(5);
    }
  });
});
