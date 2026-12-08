import { TestBed } from '@angular/core/testing';

import {
  LOCAL_NAV_MAP_STORAGE_KEY,
  NavigationPreferenceService,
} from './navigation-preference.service';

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
});
