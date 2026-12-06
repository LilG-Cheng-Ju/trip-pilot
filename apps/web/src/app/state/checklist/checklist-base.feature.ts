import { computed } from '@angular/core';
import {
  signalStoreFeature,
  SignalStoreFeatureType,
  withComputed,
  withProps,
  withState,
} from '@ngrx/signals';

import { classifyDueUrgency, sortChecklistItems } from '../../core/utils/checklist.utils';
import { createChecklistRuntime, initialChecklistState } from './checklist.state';

/** Base state, sequence runtime, and computed selectors shared across ChecklistStore features. */
export function withChecklistBase() {
  return signalStoreFeature(
    withState(initialChecklistState),
    withProps(() => ({
      _runtime: createChecklistRuntime(),
    })),
    withComputed((store) => ({
      todoItems: computed(() =>
        sortChecklistItems(store.items().filter((item) => item.group === 'TODO')),
      ),
      packingItems: computed(() =>
        sortChecklistItems(store.items().filter((item) => item.group === 'PACKING')),
      ),
      totalCount: computed(() => store.items().length),
      doneCount: computed(() => store.items().filter((item) => item.is_done).length),
      progressPercent: computed(() => {
        const total = store.items().length;
        if (total === 0) {
          return 0;
        }
        const done = store.items().filter((item) => item.is_done).length;
        return Math.round((done / total) * 100);
      }),
      urgentCount: computed(() => {
        let count = 0;
        for (const item of store.items()) {
          if (item.is_done) {
            continue;
          }
          const urgency = classifyDueUrgency(item.due_date);
          if (urgency === 'overdue' || urgency === 'today' || urgency === 'soon') {
            count += 1;
          }
        }
        return count;
      }),
    })),
  );
}

export type ChecklistBaseFeature = SignalStoreFeatureType<typeof withChecklistBase>;
