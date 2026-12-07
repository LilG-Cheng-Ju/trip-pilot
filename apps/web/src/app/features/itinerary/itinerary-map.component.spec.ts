import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { I18nService } from '../../core/i18n/i18n.service';
import { ThemeService } from '../../core/services/theme.service';
import { DayMapRoutes, EMPTY_DAY_MAP_ROUTES } from '../../core/utils/travel-format.utils';
import { ItineraryMapComponent, MAPLIBRE_LOADER } from './itinerary-map.component';

interface MockMapInstance {
  styleUrl: string;
  handlers: Map<string, Array<() => void>>;
  sources: Map<string, { setData: ReturnType<typeof vi.fn> }>;
  layers: Set<string>;
  setStyle: ReturnType<typeof vi.fn>;
  addControl: ReturnType<typeof vi.fn>;
  on: ReturnType<typeof vi.fn>;
  resize: ReturnType<typeof vi.fn>;
  remove: ReturnType<typeof vi.fn>;
  getSource: ReturnType<typeof vi.fn>;
  addSource: ReturnType<typeof vi.fn>;
  getLayer: ReturnType<typeof vi.fn>;
  addLayer: ReturnType<typeof vi.fn>;
  setPaintProperty: ReturnType<typeof vi.fn>;
  flyTo: ReturnType<typeof vi.fn>;
  fitBounds: ReturnType<typeof vi.fn>;
  jumpTo: ReturnType<typeof vi.fn>;
  getBounds: ReturnType<typeof vi.fn>;
  easeTo: ReturnType<typeof vi.fn>;
  trigger: (event: string) => void;
}

function createFakeMaplibreLoader() {
  const state = {
    lastMap: null as MockMapInstance | null,
    mapOptions: [] as Array<{ style: string }>,
    markerElements: [] as HTMLButtonElement[],
  };

  class MockMap implements MockMapInstance {
    styleUrl: string;
    handlers = new Map<string, Array<() => void>>();
    sources = new Map<string, { setData: ReturnType<typeof vi.fn> }>();
    layers = new Set<string>();
    setStyle = vi.fn((nextStyle: string) => {
      this.styleUrl = nextStyle;
      this.sources.clear();
      this.layers.clear();
    });
    addControl = vi.fn();
    on = vi.fn((event: string, cb: () => void) => {
      const list = this.handlers.get(event) ?? [];
      list.push(cb);
      this.handlers.set(event, list);
    });
    resize = vi.fn();
    remove = vi.fn();
    getSource = vi.fn((id: string) => this.sources.get(id));
    addSource = vi.fn((id: string) => {
      this.sources.set(id, { setData: vi.fn() });
    });
    getLayer = vi.fn((id: string) => (this.layers.has(id) ? { id } : undefined));
    addLayer = vi.fn((layer: { id: string }) => {
      this.layers.add(layer.id);
    });
    setPaintProperty = vi.fn();
    flyTo = vi.fn();
    fitBounds = vi.fn();
    jumpTo = vi.fn();
    getBounds = vi.fn(() => ({ contains: () => true }));
    easeTo = vi.fn();

    constructor(opts: { style: string }) {
      this.styleUrl = opts.style;
      state.mapOptions.push({ style: opts.style });
      state.lastMap = this;
    }

    trigger(event: string): void {
      for (const cb of this.handlers.get(event) ?? []) {
        cb();
      }
    }
  }

  class MockMarker {
    constructor(opts?: { element?: HTMLButtonElement }) {
      if (opts?.element) {
        state.markerElements.push(opts.element);
      }
    }
    setLngLat(): this {
      return this;
    }
    addTo(): this {
      return this;
    }
    remove = vi.fn();
  }

  class MockLngLatBounds {
    extend(): this {
      return this;
    }
  }

  return {
    state,
    loader: async () =>
      ({
        Map: MockMap,
        NavigationControl: class {},
        Marker: MockMarker,
        LngLatBounds: MockLngLatBounds,
      }) as unknown as Awaited<ReturnType<typeof import('maplibre-gl') extends infer M ? () => Promise<M> : never>>,
  };
}

const ROUTES_WITH_STAY_LEGS: DayMapRoutes = {
  mainLegs: [],
  stayLegs: [
    [
      [139.7003, 35.6909],
      [139.7967, 35.7148],
    ],
  ],
  expectedPairs: ['stay-1->spot-1'],
};

describe('ItineraryMapComponent', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [ItineraryMapComponent],
    }).compileComponents();
    TestBed.inject(I18nService).setLocale('en');
  });

  afterEach(() => {
    TestBed.inject(ThemeService).setPreference('system');
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
  });

  it('renders empty state gracefully without WebGL', async () => {
    const fixture = TestBed.createComponent(ItineraryMapComponent);
    fixture.componentRef.setInput('emptyText', 'No pins yet');
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    const emptyEl = host.querySelector('.map-empty');
    expect(emptyEl).toBeTruthy();
    expect(emptyEl?.textContent).toContain('No pins yet');
  });

  it('shows Overview/Driving toggle only when allowModeToggle is true and routes exist', async () => {
    const fixture = TestBed.createComponent(ItineraryMapComponent);
    fixture.componentRef.setInput('allowModeToggle', true);
    fixture.componentRef.setInput('schematicRoutes', ROUTES_WITH_STAY_LEGS);
    fixture.componentRef.setInput('roadRoutes', ROUTES_WITH_STAY_LEGS);
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    const buttons = Array.from(
      host.querySelectorAll('.route-mode-btn'),
    ) as HTMLButtonElement[];
    expect(buttons.map((b) => b.textContent?.trim())).toEqual(['Overview', 'Driving']);
    expect(buttons[0].classList.contains('active')).toBe(true);

    buttons[1].click();
    fixture.detectChanges();
    expect(buttons[1].classList.contains('active')).toBe(true);

    fixture.componentRef.setInput('allowModeToggle', false);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(host.querySelector('.route-mode-toggle')).toBeNull();

    fixture.componentRef.setInput('allowModeToggle', true);
    fixture.componentRef.setInput('schematicRoutes', EMPTY_DAY_MAP_ROUTES);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(host.querySelector('.route-mode-toggle')).toBeNull();
  });

  it('toggles map attribution links on attribution button click', async () => {
    const fixture = TestBed.createComponent(ItineraryMapComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    const attribBtn = host.querySelector('.map-attrib-btn') as HTMLButtonElement;
    expect(attribBtn.getAttribute('aria-expanded')).toBe('false');
    expect(host.querySelector('.map-attrib-links')).toBeNull();

    attribBtn.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(attribBtn.getAttribute('aria-expanded')).toBe('true');
    const links = host.querySelector('.map-attrib-links');
    expect(links?.textContent).toContain('OpenFreeMap');
    expect(links?.textContent).toContain('OpenStreetMap');

    attribBtn.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(attribBtn.getAttribute('aria-expanded')).toBe('false');
    expect(host.querySelector('.map-attrib-links')).toBeNull();
  });

  it('calls map.easeTo when selectedPinId is outside bounds and skips when inside bounds', async () => {
    const fixture = TestBed.createComponent(ItineraryMapComponent);
    const pins = [
      { id: 'spot-in', order: 1, title: 'Senso-ji', lat: 35.7148, lng: 139.7967, type: 'SPOT' },
      { id: 'spot-out', order: 2, title: 'Hakone', lat: 35.2324, lng: 139.1069, type: 'SPOT' },
    ];
    fixture.componentRef.setInput('pins', pins);
    fixture.detectChanges();
    await fixture.whenStable();
    await (fixture.componentInstance as unknown as { mapInitPromise: Promise<void> | null })
      .mapInitPromise;

    let inBounds = false;
    const easeTo = vi.fn();
    const contains = vi.fn(() => inBounds);
    (fixture.componentInstance as unknown as { map: unknown }).map = {
      getBounds: () => ({ contains }),
      easeTo,
      remove: vi.fn(),
    };

    // Out-of-bounds selection triggers smooth pan
    inBounds = false;
    fixture.componentRef.setInput('selectedPinId', 'spot-out');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(contains).toHaveBeenCalledWith([139.1069, 35.2324]);
    expect(easeTo).toHaveBeenCalledTimes(1);
    expect(easeTo).toHaveBeenCalledWith({ center: [139.1069, 35.2324], duration: 450 });

    // In-bounds selection does not pan
    inBounds = true;
    fixture.componentRef.setInput('selectedPinId', 'spot-in');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(contains).toHaveBeenCalledWith([139.7967, 35.7148]);
    expect(easeTo).toHaveBeenCalledTimes(1);
  });

  it('injects /maplibre-gl.css once and resizes the map on stylesheet load', async () => {
    document.querySelectorAll('link[data-maplibre-css]').forEach((el) => el.remove());

    const fixture = TestBed.createComponent(ItineraryMapComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    const links = document.querySelectorAll<HTMLLinkElement>('link[data-maplibre-css]');
    expect(links.length).toBe(1);
    expect(links[0].getAttribute('href')).toBe('/maplibre-gl.css');

    const resize = vi.fn();
    (fixture.componentInstance as unknown as { map: unknown }).map = {
      resize,
      remove: vi.fn(),
    };
    links[0].dispatchEvent(new Event('load'));
    expect(resize).toHaveBeenCalledTimes(1);

    document.querySelectorAll('link[data-maplibre-css]').forEach((el) => el.remove());
  });

  it('renders map container with region role and accessible label', async () => {
    const fixture = TestBed.createComponent(ItineraryMapComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    const canvas = host.querySelector('.map-canvas') as HTMLElement;
    expect(canvas.getAttribute('role')).toBe('region');
    expect(canvas.getAttribute('aria-label')).toBe('Daily itinerary route map');
  });

  it('passes duration 0 and animate false to easeTo when prefers-reduced-motion is enabled', async () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockReturnValue({ matches: true } as MediaQueryList);
    try {
      const fixture = TestBed.createComponent(ItineraryMapComponent);
      const pins = [
        { id: 'spot-1', order: 1, title: 'Senso-ji', lat: 35.7148, lng: 139.7967, type: 'SPOT' },
      ];
      fixture.componentRef.setInput('pins', pins);
      fixture.detectChanges();
      await fixture.whenStable();
      await (fixture.componentInstance as unknown as { mapInitPromise: Promise<void> | null })
        .mapInitPromise;

      const easeTo = vi.fn();
      (fixture.componentInstance as unknown as { map: unknown }).map = {
        getBounds: () => ({ contains: () => false }),
        easeTo,
        remove: vi.fn(),
      };

      fixture.componentRef.setInput('selectedPinId', 'spot-1');
      fixture.detectChanges();
      await fixture.whenStable();

      expect(easeTo).toHaveBeenCalledWith({
        center: [139.7967, 35.7148],
        duration: 0,
        animate: false,
      });
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it('defers panning until active becomes true and resizes the map on activation', async () => {
    const fixture = TestBed.createComponent(ItineraryMapComponent);
    const pins = [
      { id: 'spot-1', order: 1, title: 'Senso-ji', lat: 35.7148, lng: 139.7967, type: 'SPOT' },
    ];
    fixture.componentRef.setInput('pins', pins);
    fixture.componentRef.setInput('active', false);
    fixture.detectChanges();
    await fixture.whenStable();
    await (fixture.componentInstance as unknown as { mapInitPromise: Promise<void> | null })
      .mapInitPromise;

    const easeTo = vi.fn();
    const resize = vi.fn();
    (fixture.componentInstance as unknown as { map: unknown }).map = {
      getBounds: () => ({ contains: () => false }),
      easeTo,
      resize,
      remove: vi.fn(),
    };

    fixture.componentRef.setInput('selectedPinId', 'spot-1');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(easeTo).not.toHaveBeenCalled();

    fixture.componentRef.setInput('active', true);
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(resize).toHaveBeenCalledTimes(1);
    expect(easeTo).toHaveBeenCalledTimes(1);
    expect(easeTo).toHaveBeenCalledWith({ center: [139.7967, 35.7148], duration: 450 });
  });

  it('initializes MapLibre with fiord style when theme is dark', async () => {
    const fake = createFakeMaplibreLoader();
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [ItineraryMapComponent],
      providers: [{ provide: MAPLIBRE_LOADER, useValue: fake.loader }],
    }).compileComponents();
    TestBed.inject(I18nService).setLocale('en');

    const theme = TestBed.inject(ThemeService);
    theme.setPreference('dark');

    const fixture = TestBed.createComponent(ItineraryMapComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    await (fixture.componentInstance as unknown as { mapInitPromise: Promise<void> | null })
      .mapInitPromise;

    expect(fake.state.mapOptions.at(-1)?.style).toBe(
      'https://tiles.openfreemap.org/styles/fiord',
    );
  });

  it('switches style via setStyle on theme toggle and restores route layers on style.load without resetting camera', async () => {
    const fake = createFakeMaplibreLoader();
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [ItineraryMapComponent],
      providers: [{ provide: MAPLIBRE_LOADER, useValue: fake.loader }],
    }).compileComponents();
    TestBed.inject(I18nService).setLocale('en');

    const theme = TestBed.inject(ThemeService);
    theme.setPreference('light');

    const fixture = TestBed.createComponent(ItineraryMapComponent);
    fixture.componentRef.setInput('schematicRoutes', ROUTES_WITH_STAY_LEGS);
    fixture.detectChanges();
    await fixture.whenStable();
    await (fixture.componentInstance as unknown as { mapInitPromise: Promise<void> | null })
      .mapInitPromise;

    const map = fake.state.lastMap!;
    expect(map).toBeTruthy();
    expect(fake.state.mapOptions.at(-1)?.style).toBe(
      'https://tiles.openfreemap.org/styles/positron',
    );

    // Initial boot style.load before load completes must not double-render routes.
    map.trigger('style.load');
    expect(map.addSource).not.toHaveBeenCalled();

    // Initial load renders routes and camera once.
    map.trigger('load');
    expect(map.addSource).toHaveBeenCalledTimes(2);
    expect(map.jumpTo).toHaveBeenCalledTimes(1);

    // Toggling theme calls setStyle with fiord and clears sources/layers until style.load fires.
    theme.setPreference('dark');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(map.setStyle).toHaveBeenCalledWith(
      'https://tiles.openfreemap.org/styles/fiord',
    );

    // Subsequent style.load restores GeoJSON route layers without resetting camera.
    map.addSource.mockClear();
    map.jumpTo.mockClear();
    map.fitBounds.mockClear();
    map.flyTo.mockClear();

    map.trigger('style.load');
    expect(map.addSource).toHaveBeenCalledTimes(2);
    expect(map.jumpTo).not.toHaveBeenCalled();
    expect(map.fitBounds).not.toHaveBeenCalled();
    expect(map.flyTo).not.toHaveBeenCalled();
  });

  it('uses distinct dark-mode route and stay-leg colors and semantic map tokens for pins and borders', async () => {
    const fake = createFakeMaplibreLoader();
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [ItineraryMapComponent],
      providers: [{ provide: MAPLIBRE_LOADER, useValue: fake.loader }],
    }).compileComponents();
    TestBed.inject(I18nService).setLocale('en');

    const theme = TestBed.inject(ThemeService);
    theme.setPreference('dark');

    const fixture = TestBed.createComponent(ItineraryMapComponent);
    fixture.componentRef.setInput('pins', [
      { id: 'flight-1', order: 1, title: 'NRT', lat: 35.772, lng: 140.3929, type: 'FLIGHT' },
      { id: 'spot-1', order: 2, title: 'Senso-ji', lat: 35.7148, lng: 139.7967, type: 'SPOT' },
    ]);
    fixture.componentRef.setInput('departureStayPin', {
      id: 'dep-stay',
      title: 'Morning Hotel',
      lat: 35.6812,
      lng: 139.7671,
    });
    fixture.componentRef.setInput('stayPin', {
      id: 'stay-1',
      title: 'Evening Hotel',
      lat: 35.6909,
      lng: 139.7003,
    });
    fixture.componentRef.setInput('selectedPinId', 'stay-1');
    fixture.componentRef.setInput('schematicRoutes', ROUTES_WITH_STAY_LEGS);
    fixture.detectChanges();
    await fixture.whenStable();
    await (fixture.componentInstance as unknown as { mapInitPromise: Promise<void> | null })
      .mapInitPromise;

    const map = fake.state.lastMap!;
    map.trigger('load');

    const routeLayerCall = map.addLayer.mock.calls.find(
      (call) => (call[0] as { id: string }).id === 'day-route-layer',
    )?.[0] as { paint: Record<string, unknown> };
    const stayLegLayerCall = map.addLayer.mock.calls.find(
      (call) => (call[0] as { id: string }).id === 'stay-leg-layer',
    )?.[0] as { paint: Record<string, unknown> };

    expect(routeLayerCall.paint['line-color']).toBe('#8cbaf9');
    expect(routeLayerCall.paint['line-opacity']).toBe(0.85);
    expect(stayLegLayerCall.paint['line-color']).toBe('#d9ac67');
    expect(stayLegLayerCall.paint['line-opacity']).toBe(0.9);
    expect(routeLayerCall.paint['line-color']).not.toBe(stayLegLayerCall.paint['line-color']);

    const findMarker = (title: string) =>
      fake.state.markerElements.find((el) => el.title === title)!;

    const depStayEl = findMarker('Morning Hotel');
    const stayEl = findMarker('Evening Hotel');
    const flightEl = findMarker('NRT');
    const spotEl = findMarker('Senso-ji');

    expect(depStayEl.style.border).toContain('var(--color-map-departure-border)');
    expect(stayEl.style.boxShadow).toContain('var(--color-map-stay-selected)');
    expect(flightEl.style.border).toContain('var(--color-map-flight-border)');
    expect(spotEl.style.boxShadow).toBe('var(--shadow-thumb)');

    fixture.componentRef.setInput('selectedPinId', 'spot-1');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(spotEl.style.boxShadow).toContain('var(--color-map-pin-selected)');
    expect(stayEl.style.boxShadow).toBe('var(--shadow-thumb)');
  });

  it('preserves zoom when pins update within the same viewportKey, and re-frames only on viewportKey change or first pins', async () => {
    const fake = createFakeMaplibreLoader();
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [ItineraryMapComponent],
      providers: [{ provide: MAPLIBRE_LOADER, useValue: fake.loader }],
    }).compileComponents();
    TestBed.inject(I18nService).setLocale('en');

    const fixture = TestBed.createComponent(ItineraryMapComponent);
    fixture.componentRef.setInput('viewportKey', 'day-1:opt-1');
    fixture.componentRef.setInput('pins', []);
    fixture.detectChanges();
    await fixture.whenStable();
    await (fixture.componentInstance as unknown as { mapInitPromise: Promise<void> | null })
      .mapInitPromise;

    const map = fake.state.lastMap!;
    let inBounds = true;
    map.getBounds = vi.fn(() => ({ contains: () => inBounds }));

    // Initial load with 0 pins jumps to fallback center.
    map.trigger('load');
    expect(map.jumpTo).toHaveBeenCalledTimes(1);
    map.fitBounds.mockClear();
    map.flyTo.mockClear();
    map.easeTo.mockClear();

    // Going from 0 pins to >=1 pins with the same viewportKey frames the camera once.
    fixture.componentRef.setInput('pins', [
      { id: 'spot-1a', order: 1, title: 'Spot 1A', lat: 35.7148, lng: 139.7967, type: 'SPOT' },
      { id: 'spot-2', order: 2, title: 'Spot 2', lat: 35.6812, lng: 139.7671, type: 'SPOT' },
    ]);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(map.fitBounds).toHaveBeenCalledTimes(1);

    map.fitBounds.mockClear();
    map.flyTo.mockClear();
    map.easeTo.mockClear();

    // Switching a slot alternative within the same day/option must NOT call fitBounds.
    inBounds = true;
    fixture.componentRef.setInput('selectedPinId', 'spot-1b');
    fixture.componentRef.setInput('pins', [
      { id: 'spot-1b', order: 1, title: 'Spot 1B', lat: 35.7152, lng: 139.797, type: 'SPOT' },
      { id: 'spot-2', order: 2, title: 'Spot 2', lat: 35.6812, lng: 139.7671, type: 'SPOT' },
    ]);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(map.fitBounds).not.toHaveBeenCalled();
    expect(map.flyTo).not.toHaveBeenCalled();
    expect(map.easeTo).not.toHaveBeenCalled();

    // Switching to an out-of-bounds choice within the same day/option pans via easeTo without resetting zoom.
    inBounds = false;
    fixture.componentRef.setInput('selectedPinId', 'spot-1c');
    fixture.componentRef.setInput('pins', [
      { id: 'spot-1c', order: 1, title: 'Spot 1C', lat: 35.2324, lng: 139.1069, type: 'SPOT' },
      { id: 'spot-2', order: 2, title: 'Spot 2', lat: 35.6812, lng: 139.7671, type: 'SPOT' },
    ]);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(map.fitBounds).not.toHaveBeenCalled();
    expect(map.easeTo).toHaveBeenCalledTimes(1);
    expect(map.easeTo).toHaveBeenCalledWith({ center: [139.1069, 35.2324], duration: 450 });

    // Switching to another day or day-option (viewportKey changes) re-frames bounds.
    map.fitBounds.mockClear();
    fixture.componentRef.setInput('viewportKey', 'day-2:opt-2');
    fixture.componentRef.setInput('selectedPinId', null);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(map.fitBounds).toHaveBeenCalledTimes(1);
  });
});
