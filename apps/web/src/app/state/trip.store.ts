import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';

import {
  CreateTripPayload,
  TripilotApiService,
  TripUpdatePayload,
} from '../core/api/tripilot-api.service';
import { OfflineCacheService } from '../core/cache/offline-cache.service';
import { TripDetail, TripStatus, TripSummary } from '../core/models/tripilot.models';
import { ConnectivityService } from '../core/network/connectivity.service';
import { NetworkStatusService } from '../core/network/network-status.service';
import {
  extractApiErrorMessage,
  isConnectivityOrGatewayFailure,
} from '../core/utils/http-error.utils';
import { ItineraryStore } from './itinerary.store';

export type TripListTab = 'upcoming' | 'completed';

interface TripState {
  trips: TripSummary[];
  activeTab: TripListTab;
  lastSelectedTripId: string | null;
  loading: boolean;
  syncing: boolean;
  usingOfflineCache: boolean;
  error: string | null;
}

const initialState: TripState = {
  trips: [],
  activeTab: 'upcoming',
  lastSelectedTripId: null,
  loading: false,
  syncing: false,
  usingOfflineCache: false,
  error: null,
};

/** SignalStore managing the multi-trip overview, filtering, and archiving. */
export const TripStore = signalStore(
  { providedIn: 'root' },
  withState(initialState),
  withComputed((store) => ({
    filteredTrips: computed(() => {
      const tab = store.activeTab();
      const all = store.trips();
      if (tab === 'upcoming') {
        return all
          .filter((t) => t.status === 'PLANNING' || t.status === 'ACTIVE')
          .sort((a, b) => a.start_date.localeCompare(b.start_date));
      }
      return all
        .filter((t) => t.status === 'COMPLETED' || t.status === 'ARCHIVED')
        .sort((a, b) => b.start_date.localeCompare(a.start_date));
    }),
  })),
  withMethods(
    (
      store,
      api = inject(TripilotApiService),
      cache = inject(OfflineCacheService),
      itineraryStore = inject(ItineraryStore),
      network = inject(NetworkStatusService),
      connectivity = inject(ConnectivityService),
    ) => {
      let sessionEpoch = 0;
      let loadTripsSeq = 0;
      let mutationSeq = 0;

      const methods = {
        clearError(): void {
          patchState(store, { error: null });
        },

        setTab(activeTab: TripListTab): void {
          patchState(store, { activeTab });
        },

        setLastSelectedTripId(tripId: string): void {
          patchState(store, { lastSelectedTripId: tripId });
        },

        async loadTrips(): Promise<void> {
          const epoch = sessionEpoch;
          const seq = ++loadTripsSeq;
          const cached = cache.get<TripSummary[]>('trips');
          if (cached && cached.length > 0 && store.trips().length === 0) {
            const fallbackId = store.lastSelectedTripId() ?? cached[0]?.id ?? null;
            patchState(store, {
              trips: cached,
              lastSelectedTripId: fallbackId,
              loading: false,
              syncing: true,
              usingOfflineCache: false,
              error: null,
            });
          } else {
            patchState(store, {
              loading: store.trips().length === 0,
              syncing: store.trips().length > 0,
              usingOfflineCache: false,
              error: null,
            });
          }

          try {
            const trips = await api.listTrips();
            if (epoch !== sessionEpoch || seq !== loadTripsSeq) return;
            cache.set('trips', trips);
            const fallbackId = store.lastSelectedTripId() ?? trips[0]?.id ?? null;
            patchState(store, {
              trips,
              lastSelectedTripId: fallbackId,
              loading: false,
              syncing: false,
              usingOfflineCache: false,
            });
          } catch (err) {
            if (epoch !== sessionEpoch || seq !== loadTripsSeq) return;
            const hasData = store.trips().length > 0;
            const useOfflineFallback =
              hasData && isConnectivityOrGatewayFailure(err, network.isOnline());
            patchState(store, {
              loading: false,
              syncing: false,
              usingOfflineCache: useOfflineFallback,
              error: useOfflineFallback
                ? null
                : extractApiErrorMessage(err, 'Failed to load trips'),
            });
          }
        },

        async createTrip(payload: CreateTripPayload): Promise<string> {
          const epoch = sessionEpoch;
          const seq = ++mutationSeq;
          patchState(store, { error: null });
          try {
            const created = await api.createTrip(payload);
            if (epoch !== sessionEpoch || seq !== mutationSeq) {
              return created.id;
            }
            const nextTrips = [created, ...store.trips()];
            cache.set('trips', nextTrips);
            patchState(store, {
              trips: nextTrips,
              lastSelectedTripId: created.id,
              activeTab: 'upcoming',
              usingOfflineCache: false,
            });
            return created.id;
          } catch (err) {
            if (epoch === sessionEpoch && seq === mutationSeq) {
              patchState(store, {
                error: extractApiErrorMessage(err, 'Failed to create trip'),
              });
            }
            throw err;
          }
        },

        async updateTripStatus(tripId: string, status: TripStatus): Promise<void> {
          const epoch = sessionEpoch;
          const seq = ++mutationSeq;
          patchState(store, { error: null });
          try {
            const updated = await api.updateTrip(tripId, { status });
            if (epoch !== sessionEpoch || seq !== mutationSeq) {
              return;
            }
            const nextTrips = store.trips().map((t) => (t.id === tripId ? updated : t));
            cache.set('trips', nextTrips);
            const cachedDetail = cache.get<TripDetail>(`trip.${tripId}`);
            if (cachedDetail) {
              cache.set(`trip.${tripId}`, {
                ...cachedDetail,
                ...updated,
                days: updated.days.length > 0 ? updated.days : cachedDetail.days,
              });
            }
            const loadedItinerary = itineraryStore.trip();
            if (loadedItinerary?.id === tripId) {
              itineraryStore.applyTripUpdate({
                ...loadedItinerary,
                ...updated,
                days: updated.days.length > 0 ? updated.days : loadedItinerary.days,
              });
            }
            patchState(store, { trips: nextTrips, usingOfflineCache: false });
          } catch (err) {
            if (epoch === sessionEpoch && seq === mutationSeq) {
              patchState(store, {
                error: extractApiErrorMessage(err, 'Failed to update trip'),
              });
            }
            throw err;
          }
        },

        async updateTrip(tripId: string, payload: TripUpdatePayload): Promise<TripDetail> {
          const epoch = sessionEpoch;
          const seq = ++mutationSeq;
          patchState(store, { error: null });
          try {
            const updated = await api.updateTrip(tripId, payload);
            if (epoch !== sessionEpoch || seq !== mutationSeq) {
              return updated;
            }
            const nextTrips = store.trips().map((t) => (t.id === tripId ? updated : t));
            cache.set('trips', nextTrips);
            cache.set(`trip.${tripId}`, updated);
            patchState(store, { trips: nextTrips, usingOfflineCache: false });
            return updated;
          } catch (err) {
            if (epoch === sessionEpoch && seq === mutationSeq) {
              patchState(store, {
                error: extractApiErrorMessage(err, 'Failed to update trip'),
              });
            }
            throw err;
          }
        },

        async deleteTrip(tripId: string): Promise<void> {
          const epoch = sessionEpoch;
          const seq = ++mutationSeq;
          patchState(store, { error: null });
          try {
            await api.deleteTrip(tripId);
            if (epoch !== sessionEpoch || seq !== mutationSeq) {
              return;
            }
            const nextTrips = store.trips().filter((t) => t.id !== tripId);
            cache.set('trips', nextTrips);
            cache.remove(`trip.${tripId}`);
            cache.remove(`expenses.${tripId}`);
            const nextSelected =
              store.lastSelectedTripId() === tripId
                ? (nextTrips[0]?.id ?? null)
                : store.lastSelectedTripId();
            patchState(store, {
              trips: nextTrips,
              lastSelectedTripId: nextSelected,
              usingOfflineCache: false,
            });
          } catch (err) {
            if (epoch === sessionEpoch && seq === mutationSeq) {
              patchState(store, {
                error: extractApiErrorMessage(err, 'Failed to delete trip'),
              });
            }
            throw err;
          }
        },

        reset(): void {
          sessionEpoch += 1;
          loadTripsSeq += 1;
          mutationSeq += 1;
          patchState(store, initialState);
        },
      };

      connectivity.registerRecoveryHandler(async () => {
        if (store.usingOfflineCache()) {
          await methods.loadTrips();
        }
      });

      return methods;
    },
  ),
);
