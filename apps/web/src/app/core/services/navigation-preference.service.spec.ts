import { DestroyRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { ItineraryItem } from '../models/tripilot.models';
import {
  LOCAL_NAV_MAP_STORAGE_KEY,
  NAVER_MAP_OPENER,
  NavigationPreferenceService,
  NaverMapOpener,
} from './navigation-preference.service';

function makeStop(overrides: Partial<ItineraryItem>): ItineraryItem {
  return {
    id: 'item-1',
    day_option_id: 'opt-1',
    type: 'SPOT',
    sort_order: 0,
    title: 'N Seoul Tower',
    start_time: null,
    end_time: null,
    timezone: null,
    address: 'Yongsan-gu, Seoul',
    latitude: 37.5512,
    longitude: 126.9882,
    google_maps_url: null,
    notes: null,
    details: { local_name: '남산서울타워' },
    choice_group_id: null,
    is_selected: true,
    ...overrides,
  };
}

describe('NavigationPreferenceService', () => {
  beforeEach(() => {
    localStorage.removeItem(LOCAL_NAV_MAP_STORAGE_KEY);
    TestBed.configureTestingModule({});
  });

  afterEach(() => {
    localStorage.removeItem(LOCAL_NAV_MAP_STORAGE_KEY);
  });

  it('defaults to enabled when storage is empty or unrecognized', () => {
    const service = TestBed.inject(NavigationPreferenceService);
    expect(service.useLocalMapApp()).toBe(true);

    TestBed.resetTestingModule();
    localStorage.setItem(LOCAL_NAV_MAP_STORAGE_KEY, 'unexpected');
    TestBed.configureTestingModule({});
    expect(TestBed.inject(NavigationPreferenceService).useLocalMapApp()).toBe(true);
  });

  it('reads stored false preference on initialization', () => {
    localStorage.setItem(LOCAL_NAV_MAP_STORAGE_KEY, 'false');
    const service = TestBed.inject(NavigationPreferenceService);
    expect(service.useLocalMapApp()).toBe(false);
  });

  it('persists updates via setUseLocalMapApp and toggle', () => {
    const service = TestBed.inject(NavigationPreferenceService);
    expect(service.useLocalMapApp()).toBe(true);

    service.setUseLocalMapApp(false);
    expect(service.useLocalMapApp()).toBe(false);
    expect(localStorage.getItem(LOCAL_NAV_MAP_STORAGE_KEY)).toBe('false');

    service.toggle();
    expect(service.useLocalMapApp()).toBe(true);
    expect(localStorage.getItem(LOCAL_NAV_MAP_STORAGE_KEY)).toBe('true');
  });

  it('resolves Naver navigation only when preference is enabled and target is Korea', () => {
    const service = TestBed.inject(NavigationPreferenceService);
    const seoul = makeStop({});
    const fukuoka = makeStop({
      title: 'Hakata Station',
      address: 'Fukuoka, Japan',
      latitude: 33.59,
      longitude: 130.4,
      details: {},
    });

    expect(service.resolveNaverNavigation(['KR'], seoul)?.appUrl).toContain('nmap://route/public');
    expect(service.resolveNaverNavigation(['JP'], fukuoka)).toBeNull();
    expect(service.resolveNaverNavigation(['JP'], seoul)).toBeNull();

    service.setUseLocalMapApp(false);
    expect(service.resolveNaverNavigation(['KR'], seoul)).toBeNull();
  });

  it('creates a launcher that cancels prior pending fallback and cleans up on DestroyRef destroy', () => {
    const cancelFirst = vi.fn();
    const cancelSecond = vi.fn();
    const openNaverMock = vi
      .fn<NaverMapOpener>()
      .mockReturnValueOnce(cancelFirst)
      .mockReturnValueOnce(cancelSecond);

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [{ provide: NAVER_MAP_OPENER, useValue: openNaverMock }],
    });

    const service = TestBed.inject(NavigationPreferenceService);
    const destroyCallbacks: (() => void)[] = [];
    const fakeDestroyRef: DestroyRef = {
      destroyed: false,
      onDestroy: (cb: () => void) => {
        destroyCallbacks.push(cb);
        return () => {};
      },
    };

    const launch = service.createNaverLauncher(fakeDestroyRef);
    const nav1 = {
      appUrl: 'nmap://search?query=Seoul&appname=tripilot',
      webUrl: 'https://map.naver.com/p/search/Seoul',
    };
    const nav2 = {
      appUrl: 'nmap://search?query=Busan&appname=tripilot',
      webUrl: 'https://map.naver.com/p/search/Busan',
    };

    launch(nav1);
    expect(openNaverMock).toHaveBeenCalledWith(nav1);
    expect(cancelFirst).not.toHaveBeenCalled();

    launch(nav2);
    expect(cancelFirst).toHaveBeenCalledTimes(1);
    expect(openNaverMock).toHaveBeenCalledWith(nav2);
    expect(cancelSecond).not.toHaveBeenCalled();

    for (const cb of destroyCallbacks) {
      cb();
    }
    expect(cancelSecond).toHaveBeenCalledTimes(1);
  });
});
