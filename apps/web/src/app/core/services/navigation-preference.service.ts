import { Injectable, InjectionToken, signal } from '@angular/core';

import {
  NaverMapNavigation,
  openNaverMapNavigation,
  OpenNaverMapOptions,
} from '../utils/travel-format.utils';

export const LOCAL_NAV_MAP_STORAGE_KEY = 'tripilot.localNavMap';

export type NaverMapOpener = (nav: NaverMapNavigation, options?: OpenNaverMapOptions) => () => void;

/** Injection token wrapping Naver Map deep-link navigation so specs can override it via TestBed. */
export const NAVER_MAP_OPENER = new InjectionToken<NaverMapOpener>('NAVER_MAP_OPENER', {
  providedIn: 'root',
  factory: () => openNaverMapNavigation,
});

export interface RegionalMapSupportEntry {
  readonly countryCode: string;
  readonly countryKey: 'profile.regionalMap.krCountry';
  readonly appName: string;
  readonly descKey: 'profile.regionalMap.krDesc';
}

/** Registry of regions where Tripilot switches to a local map app when Auto is enabled. */
export const SUPPORTED_REGIONAL_MAPS: readonly RegionalMapSupportEntry[] = [
  {
    countryCode: 'KR',
    countryKey: 'profile.regionalMap.krCountry',
    appName: 'Naver Map',
    descKey: 'profile.regionalMap.krDesc',
  },
];

/** Manages the user's preference for automatically switching to a local map app when supported. */
@Injectable({ providedIn: 'root' })
export class NavigationPreferenceService {
  readonly useLocalMapApp = signal<boolean>(this.readStoredPreference());

  /** Persist whether supported destinations should open the local map app instead of Google Maps. */
  setUseLocalMapApp(enabled: boolean): void {
    this.useLocalMapApp.set(enabled);
    this.writeStoredPreference(enabled);
  }

  /** Toggle the local map app preference. */
  toggle(): void {
    this.setUseLocalMapApp(!this.useLocalMapApp());
  }

  private readStoredPreference(): boolean {
    try {
      return localStorage.getItem(LOCAL_NAV_MAP_STORAGE_KEY) !== 'false';
    } catch {
      return true;
    }
  }

  private writeStoredPreference(enabled: boolean): void {
    try {
      localStorage.setItem(LOCAL_NAV_MAP_STORAGE_KEY, String(enabled));
    } catch {
      // Ignore storage access errors in restricted browsing modes.
    }
  }
}
