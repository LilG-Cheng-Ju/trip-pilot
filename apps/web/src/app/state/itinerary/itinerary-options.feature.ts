import { inject } from '@angular/core';
import { patchState, signalStoreFeature, type, withMethods } from '@ngrx/signals';

import { TripilotApiService } from '../../core/api/tripilot-api.service';
import { OfflineCacheService } from '../../core/cache/offline-cache.service';
import { TripDetail } from '../../core/models/tripilot.models';
import { addDaysToIsoDate } from '../../core/utils/travel-format.utils';
import { ItineraryBaseFeature } from './itinerary-base.feature';
import {
  beginItineraryMutation,
  commitTripState,
  isCurrentItineraryMutation,
  recordItineraryError,
  refreshTripSilently,
} from './itinerary.state';

/** Day and Plan A/B option management methods for ItineraryStore. */
export function withItineraryOptions() {
  return signalStoreFeature(
    type<ItineraryBaseFeature>(),
    withMethods(
      (
        store,
        api = inject(TripilotApiService),
        cache = inject(OfflineCacheService),
      ) => ({
        async createBlankOption(label: string): Promise<void> {
          const day = store.selectedDay();
          const trip = store.trip();
          if (!day || !trip) {
            return;
          }
          const guard = beginItineraryMutation(store._runtime);
          try {
            const created = await api.addDayOption(day.id, label);
            if (!isCurrentItineraryMutation(store._runtime, guard)) {
              return;
            }
            const latest = store.trip();
            if (!latest || latest.id !== trip.id) {
              return;
            }
            const nextTrip: TripDetail = {
              ...latest,
              days: latest.days.map((d) =>
                d.id === day.id ? { ...d, options: [...d.options, created] } : d,
              ),
            };
            commitTripState(store, cache, nextTrip);
            patchState(store, {
              previewOptionByDay: {
                ...store.previewOptionByDay(),
                [day.id]: created.id,
              },
              selectedItemId: null,
            });
          } catch (err) {
            if (isCurrentItineraryMutation(store._runtime, guard)) {
              recordItineraryError(store, err, 'Failed to create plan option');
            }
          }
        },

        async cloneCurrentOption(label: string): Promise<void> {
          const day = store.selectedDay();
          const option = store.selectedOption();
          const trip = store.trip();
          if (!day || !option || !trip) {
            return;
          }
          const guard = beginItineraryMutation(store._runtime);
          try {
            const cloned = await api.cloneDayOption(option.id, label);
            if (!isCurrentItineraryMutation(store._runtime, guard)) {
              return;
            }
            const latest = store.trip();
            if (!latest || latest.id !== trip.id) {
              return;
            }
            const nextTrip: TripDetail = {
              ...latest,
              days: latest.days.map((d) =>
                d.id === day.id ? { ...d, options: [...d.options, cloned] } : d,
              ),
            };
            commitTripState(store, cache, nextTrip);
            patchState(store, {
              previewOptionByDay: {
                ...store.previewOptionByDay(),
                [day.id]: cloned.id,
              },
              selectedItemId: null,
            });
          } catch (err) {
            if (isCurrentItineraryMutation(store._runtime, guard)) {
              recordItineraryError(store, err, 'Failed to clone plan option');
            }
          }
        },

        async renameOption(optionId: string, label: string): Promise<void> {
          const trip = store.trip();
          if (!trip) {
            return;
          }
          const guard = beginItineraryMutation(store._runtime);
          try {
            const updated = await api.updateDayOption(optionId, label);
            if (!isCurrentItineraryMutation(store._runtime, guard)) {
              return;
            }
            const latest = store.trip();
            if (!latest || latest.id !== trip.id) {
              return;
            }
            const nextTrip: TripDetail = {
              ...latest,
              days: latest.days.map((d) => ({
                ...d,
                options: d.options.map((opt) => (opt.id === updated.id ? updated : opt)),
              })),
            };
            commitTripState(store, cache, nextTrip);
          } catch (err) {
            if (isCurrentItineraryMutation(store._runtime, guard)) {
              recordItineraryError(store, err, 'Failed to rename plan option');
            }
          }
        },

        async deleteOption(dayId: string, optionId: string): Promise<void> {
          const trip = store.trip();
          if (!trip) {
            return;
          }
          const guard = beginItineraryMutation(store._runtime);
          try {
            const updatedDay = await api.deleteDayOption(optionId);
            if (!isCurrentItineraryMutation(store._runtime, guard)) {
              return;
            }
            const latest = store.trip();
            if (!latest || latest.id !== trip.id) {
              return;
            }
            const targetDay = latest.days.find((d) => d.id === updatedDay.id);
            const deletedOption = targetDay?.options.find((opt) => opt.id === optionId);
            const wasActiveOption = targetDay?.active_option_id === optionId;
            const deletedOptionHadStay = Boolean(
              deletedOption?.items.some((it) => it.type === 'STAY'),
            );
            const nextTrip: TripDetail = {
              ...latest,
              days: latest.days.map((d) => (d.id === updatedDay.id ? updatedDay : d)),
            };
            commitTripState(store, cache, nextTrip);
            if (updatedDay.active_option_id) {
              patchState(store, {
                previewOptionByDay: {
                  ...store.previewOptionByDay(),
                  [dayId]: updatedDay.active_option_id,
                },
                selectedItemId: null,
              });
            }
            if (wasActiveOption && deletedOptionHadStay) {
              void refreshTripSilently(store, api, cache, store._runtime, nextTrip.id);
            }
          } catch (err) {
            if (isCurrentItineraryMutation(store._runtime, guard)) {
              recordItineraryError(store, err, 'Failed to delete plan option');
            }
          }
        },

        async appendDay(): Promise<void> {
          const trip = store.trip();
          if (!trip) {
            return;
          }
          const guard = beginItineraryMutation(store._runtime);
          try {
            const newDay = await api.appendDay(trip.id);
            if (!isCurrentItineraryMutation(store._runtime, guard)) {
              return;
            }
            const latest = store.trip();
            if (!latest || latest.id !== trip.id) {
              return;
            }
            const nextEndDate = newDay.date > latest.end_date ? newDay.date : latest.end_date;
            const nextTrip: TripDetail = {
              ...latest,
              end_date: nextEndDate,
              days: [...latest.days, newDay],
            };
            store._runtime.dayTouchedDuringLoad = true;
            commitTripState(store, cache, nextTrip);
            patchState(store, { selectedDayIndex: newDay.day_index, selectedItemId: null });
          } catch (err) {
            if (isCurrentItineraryMutation(store._runtime, guard)) {
              recordItineraryError(store, err, 'Failed to append day');
            }
          }
        },

        async deleteDay(dayId: string): Promise<void> {
          const trip = store.trip();
          if (!trip || trip.days.length <= 1) {
            return;
          }
          const guard = beginItineraryMutation(store._runtime);
          try {
            await api.deleteDay(dayId);
            if (!isCurrentItineraryMutation(store._runtime, guard)) {
              return;
            }
            const latest = store.trip();
            if (!latest || latest.id !== trip.id) {
              return;
            }
            const deletedDay = latest.days.find((d) => d.id === dayId);
            const deletedDayHadStay = Boolean(
              deletedDay?.options.some((opt) =>
                opt.items.some((it) => it.type === 'STAY'),
              ),
            );
            const remaining = latest.days.filter((d) => d.id !== dayId);
            if (remaining.length === latest.days.length) {
              return;
            }
            // Reindex remaining days contiguously so dates stay aligned with trip.start_date.
            const reindexedDays = remaining.map((d, idx) => ({
              ...d,
              day_index: idx + 1,
              date: addDaysToIsoDate(latest.start_date, idx),
            }));
            const nextEndDate =
              reindexedDays[reindexedDays.length - 1]?.date ?? latest.start_date;
            const nextSelectedDayIndex = Math.max(
              1,
              Math.min(store.selectedDayIndex(), reindexedDays.length),
            );
            const { [dayId]: _removedPreview, ...nextPreviewByDay } =
              store.previewOptionByDay();
            const nextTrip: TripDetail = {
              ...latest,
              end_date: nextEndDate,
              days: reindexedDays,
            };
            store._runtime.recalculatedOptionIds.clear();
            cache.set(`trip.${nextTrip.id}`, nextTrip);
            patchState(store, {
              trip: nextTrip,
              selectedDayIndex: nextSelectedDayIndex,
              previewOptionByDay: nextPreviewByDay,
              selectedItemId: null,
              error: null,
            });
            if (deletedDayHadStay) {
              void refreshTripSilently(store, api, cache, store._runtime, nextTrip.id);
            }
          } catch (err) {
            if (isCurrentItineraryMutation(store._runtime, guard)) {
              recordItineraryError(store, err, 'Failed to delete day');
            }
            throw err;
          }
        },

        async updateDayTitle(dayId: string, title: string | null): Promise<void> {
          const trip = store.trip();
          if (!trip) {
            return;
          }
          const guard = beginItineraryMutation(store._runtime);
          try {
            const updatedDay = await api.updateDay(dayId, { title: title?.trim() || null });
            if (!isCurrentItineraryMutation(store._runtime, guard)) {
              return;
            }
            const latest = store.trip();
            if (!latest || latest.id !== trip.id) {
              return;
            }
            const nextTrip: TripDetail = {
              ...latest,
              days: latest.days.map((d) =>
                d.id === updatedDay.id ? { ...d, title: updatedDay.title } : d,
              ),
            };
            commitTripState(store, cache, nextTrip);
          } catch (err) {
            if (isCurrentItineraryMutation(store._runtime, guard)) {
              recordItineraryError(store, err, 'Failed to update day theme');
            }
          }
        },

        async setActiveOption(dayId: string, optionId: string): Promise<void> {
          const trip = store.trip();
          if (!trip) {
            return;
          }
          const guard = beginItineraryMutation(store._runtime);
          store._runtime.recalculatedOptionIds.clear();
          try {
            const updatedDay = await api.setActiveOption(dayId, optionId);
            if (!isCurrentItineraryMutation(store._runtime, guard)) {
              return;
            }
            const latest = store.trip();
            if (!latest || latest.id !== trip.id) {
              return;
            }
            const prevDay = latest.days.find((d) => d.id === updatedDay.id);
            const switched = prevDay?.active_option_id !== updatedDay.active_option_id;
            const dayHasStay = Boolean(
              prevDay?.options.some((opt) =>
                opt.items.some((it) => it.type === 'STAY'),
              ) ||
                updatedDay.options.some((opt) =>
                  opt.items.some((it) => it.type === 'STAY'),
                ),
            );
            const nextTrip: TripDetail = {
              ...latest,
              days: latest.days.map((d) =>
                d.id === updatedDay.id
                  ? { ...d, active_option_id: updatedDay.active_option_id }
                  : d,
              ),
            };
            commitTripState(store, cache, nextTrip);
            if (switched && dayHasStay) {
              void refreshTripSilently(store, api, cache, store._runtime, nextTrip.id);
            }
          } catch (err) {
            if (isCurrentItineraryMutation(store._runtime, guard)) {
              recordItineraryError(store, err, 'Failed to switch active plan');
            }
          }
        },
      }),
    ),
  );
}
