import { inject } from '@angular/core';
import { patchState, signalStoreFeature, type, withMethods } from '@ngrx/signals';

import { TripilotApiService } from '../../core/api/tripilot-api.service';
import { ShareVisibilityPolicy, TripShare } from '../../core/models/tripilot.models';
import { ItineraryBaseFeature } from './itinerary-base.feature';
import { recordItineraryError } from './itinerary.state';

/** Read-only share link management methods for ItineraryStore. */
export function withItineraryShares() {
  return signalStoreFeature(
    type<ItineraryBaseFeature>(),
    withMethods((store, api = inject(TripilotApiService)) => ({
      async loadShares(tripId: string): Promise<void> {
        const loadSeq = store._runtime.loadTripSeq;
        try {
          const shares = await api.listShares(tripId);
          if (loadSeq !== store._runtime.loadTripSeq) {
            return;
          }
          patchState(store, { shares });
        } catch (err) {
          if (loadSeq !== store._runtime.loadTripSeq) {
            return;
          }
          recordItineraryError(store, err, 'Failed to load share links');
        }
      },

      async createShare(
        tripId: string,
        label: string,
        policy: ShareVisibilityPolicy,
      ): Promise<TripShare> {
        try {
          const share = await api.createShare(tripId, label, policy);
          if (store.trip() === null || store.trip()?.id === tripId) {
            patchState(store, { shares: [share, ...store.shares()] });
          }
          return share;
        } catch (err) {
          recordItineraryError(store, err, 'Failed to create share link');
          throw err;
        }
      },

      async revokeShare(tripId: string, shareId: string): Promise<void> {
        try {
          await api.revokeShare(tripId, shareId);
          if (store.trip() === null || store.trip()?.id === tripId) {
            patchState(store, {
              shares: store.shares().filter((s) => s.id !== shareId),
            });
          }
        } catch (err) {
          recordItineraryError(store, err, 'Failed to revoke share link');
          throw err;
        }
      },
    })),
  );
}
