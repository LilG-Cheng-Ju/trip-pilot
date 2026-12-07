import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  effect,
  ElementRef,
  inject,
  InjectionToken,
  input,
  model,
  OnDestroy,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import type * as maplibregl from 'maplibre-gl';

import { COORDINATE_EPSILON } from '../../core/constants/app-limits';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { ResolvedTheme, ThemeService } from '../../core/services/theme.service';
import {
  DayMapRoutes,
  EMPTY_DAY_MAP_ROUTES,
  MapRouteMode,
} from '../../core/utils/travel-format.utils';
import { MapPin, StayMapPin } from './itinerary-map.types';

export type { MapPin, StayMapPin } from './itinerary-map.types';

type MapLibreModule = typeof import('maplibre-gl');

async function loadMaplibre(): Promise<MapLibreModule> {
  const mod = await import('maplibre-gl');
  const resolved = (mod as unknown as { default?: MapLibreModule }).default ?? mod;
  return resolved.Map ? resolved : mod;
}

export const MAPLIBRE_LOADER = new InjectionToken<() => Promise<MapLibreModule>>(
  'MAPLIBRE_LOADER',
  {
    providedIn: 'root',
    factory: () => loadMaplibre,
  },
);

interface TrackedMarker {
  el: HTMLButtonElement;
  type: string;
  isStay: boolean;
}

const LIGHT_STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
const DARK_STYLE_URL = 'https://tiles.openfreemap.org/styles/fiord';
const ROUTE_SOURCE_ID = 'day-route-source';
const ROUTE_LAYER_ID = 'day-route-layer';
const STAY_LEG_SOURCE_ID = 'stay-leg-source';
const STAY_LEG_LAYER_ID = 'stay-leg-layer';

/** Lazy-rendered MapLibre GL JS map showing numbered daily pins, basecamp stay, and route lines. */
@Component({
  selector: 'app-itinerary-map',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="map-shell">
      <div
        #mapContainer
        class="map-canvas"
        role="region"
        [attr.aria-label]="'map.regionAria' | t"
      ></div>
      @if (showModeToggle()) {
        <div
          class="route-mode-toggle"
          role="group"
          [attr.aria-label]="'map.modeAria' | t"
        >
          <button
            type="button"
            class="route-mode-btn"
            [class.active]="effectiveMode() === 'schematic'"
            (click)="routeMode.set('schematic')"
          >
            {{ 'map.modeSchematic' | t }}
          </button>
          <button
            type="button"
            class="route-mode-btn"
            [class.active]="effectiveMode() === 'road'"
            (click)="routeMode.set('road')"
          >
            {{ 'map.modeRoad' | t }}
          </button>
        </div>
      }
      @if (pins().length === 0 && !stayPin() && !departureStayPin()) {
        <div class="map-empty">
          <span class="ms-icon lg" aria-hidden="true">map</span>
          <p>{{ emptyText() }}</p>
        </div>
      }
      <div class="map-attrib" [class.open]="attributionOpen()">
        @if (attributionOpen()) {
          <span class="map-attrib-links">
            <a href="https://openfreemap.org" target="_blank" rel="noopener noreferrer">
              © OpenFreeMap
            </a>
            <span aria-hidden="true">·</span>
            <a
              href="https://www.openstreetmap.org/copyright"
              target="_blank"
              rel="noopener noreferrer"
            >
              © OpenStreetMap
            </a>
          </span>
        }
        <button
          type="button"
          class="map-attrib-btn"
          [attr.aria-label]="'map.attribAria' | t"
          [attr.aria-expanded]="attributionOpen()"
          (click)="toggleAttribution()"
        >
          <svg
            width="13"
            height="13"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
          >
            <circle cx="8" cy="8" r="6.5" stroke="currentColor" stroke-width="1.4" />
            <circle cx="8" cy="4.9" r="0.85" fill="currentColor" />
            <path d="M8 7.3V11.3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
          </svg>
        </button>
      </div>
    </div>
  `,
  styles: `
    .map-shell {
      position: relative;
      width: 100%;
      height: 100%;
      min-height: 320px;
      border-radius: var(--radius-md);
      overflow: hidden;
      border: 1px solid var(--color-border);
      background: var(--color-surface-muted);
    }
    .map-canvas {
      width: 100%;
      height: 100%;
    }
    .route-mode-toggle {
      position: absolute;
      top: var(--space-3);
      left: var(--space-3);
      z-index: 4;
      display: inline-flex;
      align-items: center;
      gap: 2px;
      padding: 3px;
      border-radius: 9999px;
      background: var(--color-surface-glass);
      backdrop-filter: blur(8px);
      border: 1px solid var(--color-border);
      box-shadow: var(--shadow-float);
    }
    .route-mode-btn {
      border: 0;
      background: transparent;
      color: var(--color-text-secondary);
      font-size: 0.75rem;
      font-weight: 600;
      line-height: 1;
      padding: 6px 10px;
      border-radius: 9999px;
      cursor: pointer;
      transition: background-color 140ms ease, color 140ms ease;
    }
    .route-mode-btn:focus-visible,
    .map-attrib-btn:focus-visible {
      outline: 2px solid var(--color-focus-ring);
      outline-offset: 2px;
    }
    .route-mode-btn.active {
      background: var(--color-primary);
      color: var(--color-on-primary);
    }
    .map-empty {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: var(--space-2);
      background: var(--color-surface-glass);
      color: var(--color-text-secondary);
      text-align: center;
      padding: var(--space-4);
      pointer-events: none;
    }
    .map-empty p {
      margin: 0;
      font-size: 0.875rem;
      max-width: 260px;
    }
    .map-attrib {
      position: absolute;
      right: 8px;
      bottom: 8px;
      z-index: 3;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      max-width: calc(100% - 16px);
      border-radius: 9999px;
      background: var(--color-surface-glass);
      backdrop-filter: blur(6px);
      border: 1px solid var(--color-border);
      box-shadow: var(--shadow-thumb);
    }
    .map-attrib.open {
      padding-left: 9px;
      background: var(--color-surface-glass);
    }
    .map-attrib-links {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 0.6875rem;
      line-height: 1;
      color: var(--color-text-secondary);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .map-attrib-links a {
      color: inherit;
      text-decoration: none;
    }
    .map-attrib-btn {
      display: grid;
      place-items: center;
      flex-shrink: 0;
      width: 22px;
      height: 22px;
      padding: 0;
      border: 0;
      border-radius: 9999px;
      background: transparent;
      color: var(--color-text-muted);
      cursor: pointer;
      transition: color 140ms ease, background-color 140ms ease;
    }
    @media (hover: hover) {
      .route-mode-btn:hover:not(.active) {
        color: var(--color-text-primary);
      }
      .map-attrib-links a:hover {
        color: var(--color-primary);
        text-decoration: underline;
      }
      .map-attrib-btn:hover {
        color: var(--color-heading);
        background: var(--color-hover-wash);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .route-mode-btn,
      .map-attrib-btn {
        transition: none;
      }
    }
  `,
})
export class ItineraryMapComponent implements AfterViewInit, OnDestroy {
  readonly pins = input<MapPin[]>([]);
  readonly schematicRoutes = input<DayMapRoutes>(EMPTY_DAY_MAP_ROUTES);
  readonly roadRoutes = input<DayMapRoutes>(EMPTY_DAY_MAP_ROUTES);
  readonly allowModeToggle = input(false);
  readonly routeMode = model<MapRouteMode>('schematic');
  readonly departureStayPin = input<StayMapPin | null>(null);
  readonly stayPin = input<StayMapPin | null>(null);
  readonly selectedPinId = input<string | null>(null);
  /** Identifies the day/plan context; camera only re-frames when this key changes or first pins arrive. */
  readonly viewportKey = input<string | null>(null);
  readonly fallbackCenter = input<readonly [number, number]>([121.5654, 25.033]);
  readonly emptyText = input('');
  readonly active = input(true);

  readonly pinSelected = output<string>();

  protected readonly attributionOpen = signal(false);

  protected readonly showModeToggle = computed(
    () =>
      this.allowModeToggle() &&
      (this.schematicRoutes().mainLegs.length > 0 ||
        this.schematicRoutes().stayLegs.length > 0),
  );
  protected readonly effectiveMode = computed<MapRouteMode>(() =>
    this.allowModeToggle() && this.routeMode() === 'road' ? 'road' : 'schematic',
  );
  protected readonly activeRoutes = computed<DayMapRoutes>(() =>
    this.effectiveMode() === 'road' ? this.roadRoutes() : this.schematicRoutes(),
  );

  private readonly doc = inject(DOCUMENT);
  private readonly theme = inject(ThemeService);
  private readonly loadMaplibreFn = inject(MAPLIBRE_LOADER);
  private readonly mapContainer = viewChild<ElementRef<HTMLDivElement>>('mapContainer');
  private maplibregl: MapLibreModule | null = null;
  private mapInitPromise: Promise<void> | null = null;
  private map: maplibregl.Map | null = null;
  private markers: maplibregl.Marker[] = [];
  private readonly markerEls = new Map<string, TrackedMarker>();
  private appliedStyleUrl = LIGHT_STYLE_URL;
  private hasCompletedInitialLoad = false;
  private styleLoaded = false;
  private destroyed = false;
  private needsSyncOnActivate = false;
  private needsRouteSyncOnActivate = false;
  private needsSelectionSyncOnActivate = false;
  private lastFittedViewportKey: string | null | undefined = undefined;
  private hadMapPoints = false;
  private pannedPinInCurrentTick: string | null = null;

  constructor() {
    // Switch MapLibre base style on theme toggles without resetting camera bounds.
    effect(() => {
      const nextStyleUrl = this.styleUrlForTheme(this.theme.resolvedTheme());
      if (
        !this.map ||
        nextStyleUrl === this.appliedStyleUrl ||
        typeof this.map.setStyle !== 'function'
      ) {
        return;
      }
      this.appliedStyleUrl = nextStyleUrl;
      this.styleLoaded = false;
      this.map.setStyle(nextStyleUrl);
    });

    // Rebuild markers and fit bounds only when day/plan viewport context changes or first pins arrive.
    effect(() => {
      const currentPins = this.pins();
      const depStay = this.departureStayPin();
      const stay = this.stayPin();
      this.viewportKey();
      this.fallbackCenter();
      this.schematicRoutes();
      if (!this.map || !this.styleLoaded) {
        return;
      }
      if (!untracked(() => this.active())) {
        this.needsSyncOnActivate = true;
        return;
      }
      this.renderPinsAndRoute(
        currentPins,
        untracked(() => this.activeRoutes()),
        depStay,
        stay,
        untracked(() => this.effectiveMode()),
      );
      this.updateMarkerSelection(untracked(() => this.selectedPinId()));
    });

    // Update route GeoJSON sources in-place when toggling Overview/Driving mode.
    effect(() => {
      const routes = this.activeRoutes();
      const mode = this.effectiveMode();
      if (!this.map || !this.styleLoaded) {
        return;
      }
      if (!untracked(() => this.active())) {
        this.needsRouteSyncOnActivate = true;
        return;
      }
      this.updateRouteLayers(routes, mode);
    });

    // Update marker highlight styles in-place and pan if selection sits outside viewport.
    effect(() => {
      const selected = this.selectedPinId();
      if (!this.map) {
        return;
      }
      if (!untracked(() => this.active())) {
        this.needsSelectionSyncOnActivate = true;
        return;
      }
      if (this.styleLoaded) {
        this.updateMarkerSelection(selected);
      }
      if (selected && this.pannedPinInCurrentTick !== selected) {
        this.panToSelectedIfOutOfBounds(selected);
      }
    });

    // Resize WebGL canvas and flush deferred updates when a kept-alive sheet re-opens.
    effect(() => {
      const isActive = this.active();
      if (!isActive || !this.map) {
        return;
      }
      const flush = (): void => {
        if (this.destroyed || !this.map || !untracked(() => this.active())) {
          return;
        }
        this.map.resize?.();
        const selected = untracked(() => this.selectedPinId());
        if (this.styleLoaded && this.needsSyncOnActivate) {
          this.needsSyncOnActivate = false;
          this.needsRouteSyncOnActivate = false;
          this.needsSelectionSyncOnActivate = false;
          this.renderPinsAndRoute(
            untracked(() => this.pins()),
            untracked(() => this.activeRoutes()),
            untracked(() => this.departureStayPin()),
            untracked(() => this.stayPin()),
            untracked(() => this.effectiveMode()),
          );
          this.updateMarkerSelection(selected);
          return;
        }
        if (this.styleLoaded && this.needsRouteSyncOnActivate) {
          this.needsRouteSyncOnActivate = false;
          this.updateRouteLayers(
            untracked(() => this.activeRoutes()),
            untracked(() => this.effectiveMode()),
          );
        }
        if (this.needsSelectionSyncOnActivate) {
          this.needsSelectionSyncOnActivate = false;
          if (this.styleLoaded) {
            this.updateMarkerSelection(selected);
          }
          if (selected) {
            this.panToSelectedIfOutOfBounds(selected);
          }
        }
      };
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(flush);
      } else {
        flush();
      }
    });
  }

  ngAfterViewInit(): void {
    this.ensureMaplibreStyles();
    this.mapInitPromise = this.initMap();
  }

  protected toggleAttribution(): void {
    this.attributionOpen.update((open) => !open);
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.clearMarkers();
    this.map?.remove();
    this.map = null;
    this.maplibregl = null;
  }

  private async initMap(): Promise<void> {
    const container = this.mapContainer()?.nativeElement;
    if (!container) {
      return;
    }

    try {
      const lib = await this.loadMaplibreFn();
      if (this.destroyed) {
        return;
      }
      this.maplibregl = lib;
      const initialCenter = this.fallbackCenter();
      const initialStyleUrl = this.styleUrlForTheme(untracked(() => this.theme.resolvedTheme()));
      this.appliedStyleUrl = initialStyleUrl;
      const map = new lib.Map({
        container,
        style: initialStyleUrl,
        center: [initialCenter[0], initialCenter[1]],
        zoom: 10,
        attributionControl: false,
      });
      map.addControl(
        new lib.NavigationControl({ showCompass: false }),
        'top-right',
      );
      map.on('movestart', () => this.attributionOpen.set(false));
      map.on('style.load', () => {
        if (!this.hasCompletedInitialLoad) {
          return;
        }
        this.styleLoaded = true;
        if (!untracked(() => this.active())) {
          this.needsRouteSyncOnActivate = true;
          return;
        }
        this.updateRouteLayers(
          untracked(() => this.activeRoutes()),
          untracked(() => this.effectiveMode()),
        );
      });
      map.on('load', () => {
        this.hasCompletedInitialLoad = true;
        this.styleLoaded = true;
        if (!untracked(() => this.active())) {
          this.needsSyncOnActivate = true;
          return;
        }
        this.map?.resize();
        this.renderPinsAndRoute(
          this.pins(),
          this.activeRoutes(),
          this.departureStayPin(),
          this.stayPin(),
          this.effectiveMode(),
        );
        this.updateMarkerSelection(this.selectedPinId());
      });
      this.map = map;
    } catch {
      // Gracefully degrade in headless/WebGL-less test environments.
    }
  }

  private styleUrlForTheme(theme: ResolvedTheme): string {
    return theme === 'dark' ? DARK_STYLE_URL : LIGHT_STYLE_URL;
  }

  private resolveCssToken(name: string, fallback: string): string {
    if (typeof window === 'undefined') {
      return fallback;
    }
    const val = getComputedStyle(this.doc.documentElement).getPropertyValue(name).trim();
    return val || fallback;
  }

  private pinColorForType(type?: string): string {
    switch (type) {
      case 'FOOD':
        return 'var(--item-food)';
      case 'SPOT':
        return 'var(--item-spot)';
      case 'STAY':
        return 'var(--item-stay)';
      case 'RESERVED_TRANSIT':
        return 'var(--item-reserved)';
      case 'FLIGHT':
      default:
        return 'var(--item-flight)';
    }
  }

  private clearMarkers(): void {
    for (const marker of this.markers) {
      marker.remove();
    }
    this.markers = [];
    this.markerEls.clear();
  }

  private applyMarkerStyle(tracked: TrackedMarker, isSelected: boolean): void {
    const { el, type, isStay } = tracked;
    if (isStay) {
      el.style.width = isSelected ? '38px' : '34px';
      el.style.height = isSelected ? '38px' : '34px';
      el.style.boxShadow = isSelected
        ? '0 0 0 3px var(--color-map-stay-selected), var(--shadow-float)'
        : 'var(--shadow-thumb)';
      el.style.zIndex = isSelected ? '5' : '2';
      return;
    }

    el.style.boxShadow = isSelected
      ? '0 0 0 3px var(--color-map-pin-selected), var(--shadow-float)'
      : 'var(--shadow-thumb)';
    el.style.zIndex = isSelected ? '5' : '1';

    if (type === 'FLIGHT') {
      el.style.width = isSelected ? '36px' : '32px';
      el.style.height = isSelected ? '36px' : '32px';
    } else if (type === 'RESERVED_TRANSIT') {
      el.style.height = isSelected ? '34px' : '30px';
    } else {
      el.style.width = isSelected ? '34px' : '28px';
      el.style.height = isSelected ? '34px' : '28px';
    }
  }

  private updateMarkerSelection(selectedId: string | null): void {
    for (const [id, tracked] of this.markerEls.entries()) {
      this.applyMarkerStyle(tracked, id === selectedId);
    }
  }

  private findSelectedPinCoords(selectedId: string): { lng: number; lat: number } | null {
    const pin = untracked(() => this.pins().find((p) => p.id === selectedId));
    if (pin && Number.isFinite(pin.lng) && Number.isFinite(pin.lat)) {
      return pin;
    }
    const stay = untracked(() => this.stayPin());
    if (stay && stay.id === selectedId && Number.isFinite(stay.lng) && Number.isFinite(stay.lat)) {
      return stay;
    }
    const depStay = untracked(() => this.departureStayPin());
    if (
      depStay &&
      depStay.id === selectedId &&
      Number.isFinite(depStay.lng) &&
      Number.isFinite(depStay.lat)
    ) {
      return depStay;
    }
    return null;
  }

  private prefersReducedMotion(): boolean {
    return (
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
    );
  }

  private panToSelectedIfOutOfBounds(selectedId: string): void {
    if (
      !this.map ||
      typeof this.map.getBounds !== 'function' ||
      typeof this.map.easeTo !== 'function'
    ) {
      return;
    }
    const pin = this.findSelectedPinCoords(selectedId);
    if (!pin) {
      return;
    }
    const bounds = this.map.getBounds();
    if (bounds && typeof bounds.contains === 'function' && !bounds.contains([pin.lng, pin.lat])) {
      const reduced = this.prefersReducedMotion();
      this.map.easeTo({
        center: [pin.lng, pin.lat],
        duration: reduced ? 0 : 450,
        ...(reduced ? { animate: false } : {}),
      });
    }
  }

  private samePoint(pt: [number, number], target: StayMapPin | null): boolean {
    return (
      target !== null &&
      Math.abs(pt[0] - target.lng) < COORDINATE_EPSILON &&
      Math.abs(pt[1] - target.lat) < COORDINATE_EPSILON
    );
  }

  private hasHotelChange(departureStay: StayMapPin | null, stay: StayMapPin | null): boolean {
    return (
      departureStay !== null &&
      stay !== null &&
      departureStay.id !== stay.id &&
      !this.samePoint([departureStay.lng, departureStay.lat], stay)
    );
  }

  private updateRouteLayers(routes: DayMapRoutes, mode: MapRouteMode): void {
    if (!this.map) {
      return;
    }

    const lineWidth = mode === 'road' ? 3 : 2.5;
    const stayWidth = mode === 'road' ? 2.8 : 2.5;
    const stayDash = mode === 'road' ? [2, 2] : [1.5, 2.5];

    const routeGeoJson = {
      type: 'Feature' as const,
      properties: {},
      geometry: {
        type: 'MultiLineString' as const,
        coordinates: routes.mainLegs,
      },
    };

    const isDark = untracked(() => this.theme.resolvedTheme()) === 'dark';

    const existingSource = this.map.getSource(ROUTE_SOURCE_ID) as
      | maplibregl.GeoJSONSource
      | undefined;
    const routeColor = this.resolveCssToken(
      '--color-map-route',
      isDark ? '#8cbaf9' : '#162136',
    );
    if (existingSource) {
      existingSource.setData(routeGeoJson);
      if (this.map.getLayer(ROUTE_LAYER_ID)) {
        this.map.setPaintProperty(ROUTE_LAYER_ID, 'line-color', routeColor);
        this.map.setPaintProperty(ROUTE_LAYER_ID, 'line-width', lineWidth);
        this.map.setPaintProperty(ROUTE_LAYER_ID, 'line-opacity', 0.85);
      }
    } else {
      this.map.addSource(ROUTE_SOURCE_ID, {
        type: 'geojson',
        data: routeGeoJson,
      });
      this.map.addLayer({
        id: ROUTE_LAYER_ID,
        type: 'line',
        source: ROUTE_SOURCE_ID,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': routeColor,
          'line-width': lineWidth,
          'line-opacity': 0.85,
        },
      });
    }

    // Subtle champagne-gold dashed connectors for airport/basecamp hotel transfers.
    const stayLegsGeoJson = {
      type: 'Feature' as const,
      properties: {},
      geometry: {
        type: 'MultiLineString' as const,
        coordinates: routes.stayLegs,
      },
    };

    const existingStaySource = this.map.getSource(STAY_LEG_SOURCE_ID) as
      | maplibregl.GeoJSONSource
      | undefined;
    const stayColor = this.resolveCssToken(
      '--color-map-stay-leg',
      isDark ? '#d9ac67' : '#8b652d',
    );
    if (existingStaySource) {
      existingStaySource.setData(stayLegsGeoJson);
      if (this.map.getLayer(STAY_LEG_LAYER_ID)) {
        this.map.setPaintProperty(STAY_LEG_LAYER_ID, 'line-color', stayColor);
        this.map.setPaintProperty(STAY_LEG_LAYER_ID, 'line-width', stayWidth);
        this.map.setPaintProperty(STAY_LEG_LAYER_ID, 'line-opacity', 0.9);
        this.map.setPaintProperty(STAY_LEG_LAYER_ID, 'line-dasharray', stayDash);
      }
    } else {
      this.map.addSource(STAY_LEG_SOURCE_ID, {
        type: 'geojson',
        data: stayLegsGeoJson,
      });
      this.map.addLayer({
        id: STAY_LEG_LAYER_ID,
        type: 'line',
        source: STAY_LEG_SOURCE_ID,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': stayColor,
          'line-width': stayWidth,
          'line-opacity': 0.9,
          'line-dasharray': stayDash,
        },
      });
    }
  }

  private renderPinsAndRoute(
    pins: MapPin[],
    routes: DayMapRoutes,
    departureStay: StayMapPin | null,
    stay: StayMapPin | null,
    mode: MapRouteMode,
  ): void {
    const lib = this.maplibregl;
    if (!this.map || !lib) {
      return;
    }
    this.clearMarkers();
    const activeSelectedId = untracked(() => this.selectedPinId());

    const addStayMarker = (targetStay: StayMapPin, isDepartureOnly: boolean): void => {
      const stayEl = document.createElement('button');
      stayEl.type = 'button';
      stayEl.title = targetStay.title;
      stayEl.setAttribute('aria-label', targetStay.title);
      const iconColor = isDepartureOnly ? 'var(--color-heading)' : 'var(--color-pin-fg)';
      stayEl.innerHTML = `<span class="ms-icon" style="font-size:18px;color:${iconColor};">hotel</span>`;
      stayEl.style.display = 'grid';
      stayEl.style.placeItems = 'center';
      stayEl.style.borderRadius = '9999px';
      stayEl.style.border = isDepartureOnly
        ? '2.5px solid var(--color-map-departure-border)'
        : '2.5px solid var(--color-pin-border)';
      stayEl.style.background = isDepartureOnly
        ? 'var(--color-surface-muted)'
        : 'var(--item-stay)';
      stayEl.style.cursor = 'pointer';
      stayEl.style.transition = 'width 140ms ease, height 140ms ease, box-shadow 140ms ease';
      stayEl.addEventListener('click', () => this.pinSelected.emit(targetStay.id));

      const tracked: TrackedMarker = { el: stayEl, type: 'STAY', isStay: true };
      this.applyMarkerStyle(tracked, targetStay.id === activeSelectedId);
      this.markerEls.set(targetStay.id, tracked);

      const stayMarker = new lib.Marker({ element: stayEl })
        .setLngLat([targetStay.lng, targetStay.lat])
        .addTo(this.map!);
      this.markers.push(stayMarker);
    };

    const isHotelChange = this.hasHotelChange(departureStay, stay);

    // On hotel-change days, render both morning departure hotel and tonight's check-in hotel.
    if (isHotelChange && departureStay) {
      addStayMarker(departureStay, true);
    }
    if (stay) {
      addStayMarker(stay, false);
    } else if (departureStay) {
      addStayMarker(departureStay, true);
    }

    for (const pin of pins) {
      const pinType = pin.type ?? 'SPOT';
      const el = document.createElement('button');
      el.type = 'button';
      el.title = pin.title;
      el.setAttribute('aria-label', pin.title);
      el.style.display = 'inline-flex';
      el.style.alignItems = 'center';
      el.style.justifyContent = 'center';
      el.style.gap = '2px';
      el.style.border =
        pinType === 'FLIGHT'
          ? '2px solid var(--color-map-flight-border)'
          : '2px solid var(--color-pin-border)';
      el.style.background = this.pinColorForType(pinType);
      el.style.color = 'var(--color-pin-fg)';
      el.style.fontWeight = '600';
      el.style.fontSize = '12px';
      el.style.cursor = 'pointer';
      el.style.transition = 'width 140ms ease, height 140ms ease, box-shadow 140ms ease';

      if (pinType === 'FLIGHT') {
        el.innerHTML =
          '<span class="ms-icon" style="font-size:17px;color:var(--color-pin-fg);">flight</span>';
        el.style.borderRadius = '9999px';
      } else if (pinType === 'RESERVED_TRANSIT') {
        el.innerHTML = `<span class="ms-icon" style="font-size:15px;color:var(--color-pin-fg);">train</span><span>${pin.order}</span>`;
        el.style.padding = '0 8px';
        el.style.borderRadius = '10px';
      } else {
        el.textContent = String(pin.order);
        el.style.borderRadius = '9999px';
      }

      const tracked: TrackedMarker = { el, type: pinType, isStay: false };
      this.applyMarkerStyle(tracked, pin.id === activeSelectedId);
      this.markerEls.set(pin.id, tracked);

      el.addEventListener('click', () => this.pinSelected.emit(pin.id));

      const marker = new lib.Marker({ element: el })
        .setLngLat([pin.lng, pin.lat])
        .addTo(this.map);
      this.markers.push(marker);
    }

    this.updateRouteLayers(routes, mode);

    const allPoints: [number, number][] = [
      ...pins.map((p): [number, number] => [p.lng, p.lat]),
      ...(departureStay ? [[departureStay.lng, departureStay.lat] as [number, number]] : []),
      ...(stay ? [[stay.lng, stay.lat] as [number, number]] : []),
    ];

    const currentViewportKey = untracked(() => this.viewportKey());
    const shouldFitCamera =
      currentViewportKey === null ||
      this.lastFittedViewportKey !== currentViewportKey ||
      (!this.hadMapPoints && allPoints.length > 0);
    this.lastFittedViewportKey = currentViewportKey;
    this.hadMapPoints = allPoints.length > 0;

    if (!shouldFitCamera) {
      if (activeSelectedId) {
        this.pannedPinInCurrentTick = activeSelectedId;
        queueMicrotask(() => {
          if (this.pannedPinInCurrentTick === activeSelectedId) {
            this.pannedPinInCurrentTick = null;
          }
        });
        this.panToSelectedIfOutOfBounds(activeSelectedId);
      }
      return;
    }

    const reduced = this.prefersReducedMotion();
    if (allPoints.length === 1) {
      this.map.flyTo({
        center: allPoints[0],
        zoom: 13,
        duration: reduced ? 0 : 500,
        ...(reduced ? { animate: false } : {}),
      });
    } else if (allPoints.length > 1) {
      const bounds = new lib.LngLatBounds();
      for (const pt of allPoints) {
        bounds.extend(pt);
      }
      this.map.fitBounds(bounds, {
        padding: 48,
        maxZoom: 14,
        duration: reduced ? 0 : 500,
        ...(reduced ? { animate: false } : {}),
      });
    } else {
      const center = untracked(() => this.fallbackCenter());
      this.map.jumpTo?.({ center: [center[0], center[1]], zoom: 10 });
    }
  }

  private ensureMaplibreStyles(): void {
    let link = this.doc.querySelector<HTMLLinkElement>('link[data-maplibre-css]');
    if (!link) {
      link = this.doc.createElement('link');
      link.rel = 'stylesheet';
      link.href = '/maplibre-gl.css';
      link.setAttribute('data-maplibre-css', '');
      this.doc.head.appendChild(link);
    }
    if (!link.sheet) {
      link.addEventListener(
        'load',
        () => {
          this.map?.resize();
        },
        { once: true },
      );
    }
  }
}
