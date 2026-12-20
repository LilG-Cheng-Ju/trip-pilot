import { inject } from '@angular/core';
import { patchState, signalStoreFeature, type, withMethods } from '@ngrx/signals';

import { CreateItemPayload, TripilotApiService } from '../../core/api/tripilot-api.service';
import { OfflineCacheService } from '../../core/cache/offline-cache.service';
import { ItineraryItem, TripDetail } from '../../core/models/tripilot.models';
import {
  appendCreatedItem,
  groupItemsIntoSlots,
  removeItemWithChoicePromotion,
} from '../../core/utils/travel-format.utils';
import { ItineraryBaseFeature } from './itinerary-base.feature';
import {
  beginItineraryMutation,
  commitTripState,
  isCurrentItineraryMutation,
  recordItineraryError,
  refreshTripSilently,
} from './itinerary.state';

/** Check whether an item participates in ground or cross-day STAY route computation. */
function itemAffectsRoutes(item: ItineraryItem | undefined): boolean {
  return Boolean(
    item && (item.type === 'STAY' || (item.latitude !== null && item.longitude !== null)),
  );
}

/** Itinerary item CRUD, slot-choice switching, and drag/arrow reordering methods. */
export function withItineraryItems() {
  return signalStoreFeature(
    type<ItineraryBaseFeature>(),
    withMethods(
      (
        store,
        api = inject(TripilotApiService),
        cache = inject(OfflineCacheService),
      ) => ({
        async selectChoiceItem(itemId: string): Promise<void> {
          const trip = store.trip();
          if (!trip) {
            return;
          }
          const guard = beginItineraryMutation(store._runtime);
          store._runtime.recalculatedOptionIds.clear();

          // Optimistic 0ms UI flip so cards & map switch immediately before OSRM finishes.
          let targetItem: ItineraryItem | undefined;
          let priorSelectedSibling: ItineraryItem | undefined;
          let groupHasStay = false;
          let targetGroupId: string | null = null;
          let targetOptionId: string | null = null;
          for (const day of trip.days) {
            for (const opt of day.options) {
              const hit = opt.items.find((it) => it.id === itemId);
              if (hit) {
                targetItem = hit;
                targetGroupId = hit.choice_group_id;
                targetOptionId = opt.id;
                if (hit.choice_group_id) {
                  priorSelectedSibling = opt.items.find(
                    (it) =>
                      it.choice_group_id === hit.choice_group_id &&
                      it.is_selected &&
                      it.id !== itemId,
                  );
                  groupHasStay = opt.items.some(
                    (it) =>
                      it.choice_group_id === hit.choice_group_id && it.type === 'STAY',
                  );
                }
                break;
              }
            }
            if (targetOptionId) break;
          }

          const shouldRefreshRoutes =
            groupHasStay ||
            itemAffectsRoutes(targetItem) ||
            itemAffectsRoutes(priorSelectedSibling);

          const previousTrip = trip;
          const previousSelectedItemId = store.selectedItemId();
          if (targetOptionId && targetGroupId) {
            const optimisticTrip: TripDetail = {
              ...trip,
              days: trip.days.map((day) => ({
                ...day,
                options: day.options.map((opt) =>
                  opt.id !== targetOptionId
                    ? opt
                    : {
                        ...opt,
                        items: opt.items.map((it) =>
                          it.choice_group_id === targetGroupId
                            ? { ...it, is_selected: it.id === itemId }
                            : it,
                        ),
                      },
                ),
              })),
            };
            patchState(store, { trip: optimisticTrip, selectedItemId: itemId });
          }

          try {
            const updatedOption = await api.selectChoiceItem(itemId);
            if (!isCurrentItineraryMutation(store._runtime, guard)) {
              return;
            }
            const latest = store.trip();
            if (!latest || latest.id !== trip.id) return;
            const mergedTrip: TripDetail = {
              ...latest,
              days: latest.days.map((day) => ({
                ...day,
                options: day.options.map((opt) =>
                  opt.id === updatedOption.id ? updatedOption : opt,
                ),
              })),
            };
            commitTripState(store, cache, mergedTrip);
            if (shouldRefreshRoutes) {
              void refreshTripSilently(store, api, cache, store._runtime, mergedTrip.id);
            }
          } catch (err) {
            // Revert optimistic update only if no newer mutation or reload took over.
            if (isCurrentItineraryMutation(store._runtime, guard)) {
              patchState(store, { trip: previousTrip, selectedItemId: previousSelectedItemId });
              recordItineraryError(store, err, 'Failed to select alternative item');
            }
          }
        },

        async addItem(payload: CreateItemPayload): Promise<void> {
          const option = store.selectedOption();
          const trip = store.trip();
          if (!option || !trip) {
            return;
          }
          const guard = beginItineraryMutation(store._runtime);
          store._runtime.recalculatedOptionIds.clear();
          try {
            const created = await api.addItem(option.id, payload);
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
                options: d.options.map((opt) =>
                  opt.id !== option.id
                    ? opt
                    : {
                        ...opt,
                        items: appendCreatedItem(
                          opt.items,
                          created,
                          payload.alternative_for_item_id,
                        ),
                      },
                ),
              })),
            };
            commitTripState(store, cache, nextTrip);
            if (created.latitude !== null && created.longitude !== null) {
              void refreshTripSilently(store, api, cache, store._runtime, latest.id);
            }
          } catch (err) {
            if (isCurrentItineraryMutation(store._runtime, guard)) {
              recordItineraryError(store, err, 'Failed to add itinerary item');
            }
          }
        },

        async updateItem(
          itemId: string,
          payload: Partial<CreateItemPayload>,
        ): Promise<void> {
          const trip = store.trip();
          if (!trip) {
            return;
          }
          const guard = beginItineraryMutation(store._runtime);
          store._runtime.recalculatedOptionIds.clear();
          let prevItem: ItineraryItem | undefined;
          for (const day of trip.days) {
            for (const opt of day.options) {
              prevItem = opt.items.find((it) => it.id === itemId);
              if (prevItem) break;
            }
            if (prevItem) break;
          }
          try {
            const updated = await api.updateItem(itemId, payload);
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
                options: d.options.map((opt) => ({
                  ...opt,
                  items: opt.items.map((it) => (it.id === updated.id ? updated : it)),
                })),
              })),
            };
            commitTripState(store, cache, nextTrip);
            if (
              prevItem?.latitude !== updated.latitude ||
              prevItem?.longitude !== updated.longitude ||
              prevItem?.type !== updated.type
            ) {
              void refreshTripSilently(store, api, cache, store._runtime, latest.id);
            }
          } catch (err) {
            if (isCurrentItineraryMutation(store._runtime, guard)) {
              recordItineraryError(store, err, 'Failed to update itinerary item');
            }
          }
        },

        async moveItemToOption(itemId: string, targetOptionId: string): Promise<boolean> {
          const trip = store.trip();
          if (!trip) {
            return false;
          }
          const guard = beginItineraryMutation(store._runtime);
          store._runtime.recalculatedOptionIds.clear();

          try {
            const moved = await api.moveItem(itemId, targetOptionId);
            if (!isCurrentItineraryMutation(store._runtime, guard)) {
              return false;
            }
            const latest = store.trip();
            if (!latest || latest.id !== trip.id) {
              return false;
            }
            let sourceOptionId: string | null = null;
            for (const day of latest.days) {
              for (const opt of day.options) {
                if (opt.items.some((it) => it.id === itemId)) {
                  sourceOptionId = opt.id;
                  break;
                }
              }
              if (sourceOptionId) break;
            }
            const nextTrip: TripDetail = {
              ...latest,
              days: latest.days.map((d) => ({
                ...d,
                options: d.options.map((opt) => {
                  if (opt.id === sourceOptionId && opt.id === targetOptionId) {
                    return {
                      ...opt,
                      items: opt.items.map((it) => (it.id === moved.id ? moved : it)),
                    };
                  }
                  if (opt.id === sourceOptionId) {
                    return {
                      ...opt,
                      items: removeItemWithChoicePromotion(opt.items, itemId),
                    };
                  }
                  if (opt.id === targetOptionId) {
                    return {
                      ...opt,
                      items: appendCreatedItem(opt.items, moved, null),
                    };
                  }
                  return opt;
                }),
              })),
            };
            if (store.selectedItemId() === itemId) {
              patchState(store, { selectedItemId: null });
            }
            commitTripState(store, cache, nextTrip);
            void refreshTripSilently(store, api, cache, store._runtime, nextTrip.id);
            return true;
          } catch (err) {
            if (isCurrentItineraryMutation(store._runtime, guard)) {
              recordItineraryError(store, err, 'Failed to move itinerary item');
            }
            return false;
          }
        },

        async deleteItem(itemId: string): Promise<void> {
          const trip = store.trip();
          if (!trip) {
            return;
          }
          const guard = beginItineraryMutation(store._runtime);
          store._runtime.recalculatedOptionIds.clear();
          let deletedItem: ItineraryItem | undefined;
          let promotedSibling: ItineraryItem | undefined;
          for (const day of trip.days) {
            for (const opt of day.options) {
              const hit = opt.items.find((it) => it.id === itemId);
              if (hit) {
                deletedItem = hit;
                if (hit.choice_group_id && hit.is_selected) {
                  const remaining = opt.items.filter((it) => it.id !== itemId);
                  const alreadySelected = remaining.some(
                    (it) => it.choice_group_id === hit.choice_group_id && it.is_selected,
                  );
                  if (!alreadySelected) {
                    promotedSibling = remaining.find(
                      (it) => it.choice_group_id === hit.choice_group_id,
                    );
                  }
                }
                break;
              }
            }
            if (deletedItem) break;
          }
          const previousTrip = trip;
          const prevSelectedId = store.selectedItemId();
          const nextTrip: TripDetail = {
            ...trip,
            days: trip.days.map((d) => ({
              ...d,
              options: d.options.map((opt) => ({
                ...opt,
                items: removeItemWithChoicePromotion(opt.items, itemId),
              })),
            })),
          };
          patchState(store, {
            trip: nextTrip,
            selectedItemId: prevSelectedId === itemId ? null : prevSelectedId,
          });
          try {
            await api.deleteItem(itemId);
            if (!isCurrentItineraryMutation(store._runtime, guard)) {
              return;
            }
            commitTripState(store, cache, nextTrip);
            if (itemAffectsRoutes(deletedItem) || itemAffectsRoutes(promotedSibling)) {
              void refreshTripSilently(store, api, cache, store._runtime, nextTrip.id);
            }
          } catch (err) {
            if (isCurrentItineraryMutation(store._runtime, guard)) {
              patchState(store, { trip: previousTrip, selectedItemId: prevSelectedId });
              recordItineraryError(store, err, 'Failed to delete itinerary item');
            }
          }
        },

        async reorderSlotIndex(fromIndex: number, toIndex: number): Promise<void> {
          const option = store.selectedOption();
          const trip = store.trip();
          if (!option || !trip) {
            return;
          }
          // Group items by slot (choice_group_id) so dragging/moving skips hidden alternatives.
          const slots = groupItemsIntoSlots(option.items);
          if (
            fromIndex === toIndex ||
            fromIndex < 0 ||
            toIndex < 0 ||
            fromIndex >= slots.length ||
            toIndex >= slots.length
          ) {
            return;
          }
          const guard = beginItineraryMutation(store._runtime);
          store._runtime.recalculatedOptionIds.clear();

          const nextSlots = [...slots];
          const [movedSlot] = nextSlots.splice(fromIndex, 1);
          nextSlots.splice(toIndex, 0, movedSlot);
          const reorderedItems = nextSlots.flatMap((s) => s.choices);
          const reorderedIds = reorderedItems.map((c) => c.id);

          // Optimistic 0ms reorder; rollback on API error.
          const previousTrip = trip;
          const optimisticTrip: TripDetail = {
            ...trip,
            days: trip.days.map((d) => ({
              ...d,
              options: d.options.map((opt) =>
                opt.id !== option.id
                  ? opt
                  : {
                      ...opt,
                      items: reorderedItems.map((it, idx) => ({ ...it, sort_order: idx })),
                    },
              ),
            })),
          };
          patchState(store, { trip: optimisticTrip });

          try {
            const updatedOption = await api.reorderItems(option.id, reorderedIds);
            if (!isCurrentItineraryMutation(store._runtime, guard)) {
              return;
            }
            const latest = store.trip();
            if (!latest || latest.id !== trip.id) return;
            const mergedTrip: TripDetail = {
              ...latest,
              days: latest.days.map((d) => ({
                ...d,
                options: d.options.map((opt) =>
                  opt.id === updatedOption.id ? updatedOption : opt,
                ),
              })),
            };
            commitTripState(store, cache, mergedTrip);
          } catch (err) {
            if (isCurrentItineraryMutation(store._runtime, guard)) {
              patchState(store, { trip: previousTrip });
              recordItineraryError(store, err, 'Failed to reorder items');
            }
          }
        },

        async moveItem(itemOrId: ItineraryItem | string, direction: -1 | 1): Promise<void> {
          const option = store.selectedOption();
          if (!option) {
            return;
          }
          const slots = groupItemsIntoSlots(option.items);
          const targetKey =
            typeof itemOrId === 'string'
              ? (option.items.find((it) => it.id === itemOrId)?.choice_group_id ?? itemOrId)
              : (itemOrId.choice_group_id ?? itemOrId.id);
          const currentIndex = slots.findIndex((s) => s.key === targetKey);
          if (currentIndex < 0) {
            return;
          }
          await this.reorderSlotIndex(currentIndex, currentIndex + direction);
        },
      }),
    ),
  );
}
