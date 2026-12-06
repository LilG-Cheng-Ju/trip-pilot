import { computed } from '@angular/core';
import {
  signalStoreFeature,
  SignalStoreFeatureType,
  withComputed,
  withProps,
  withState,
} from '@ngrx/signals';

import { createAdminRuntime, initialAdminState } from './admin.state';

/** Base state, sequence runtime, and selectors shared across AdminStore features. */
export function withAdminBase() {
  return signalStoreFeature(
    withState(initialAdminState),
    withProps(() => ({
      _runtime: createAdminRuntime(),
    })),
    withComputed((store) => ({
      filteredInvites: computed(() => {
        const filter = store.inviteFilter();
        const all = store.invites();
        return filter === 'all' ? all : all.filter((item) => item.status === filter);
      }),
    })),
  );
}

export type AdminBaseFeature = SignalStoreFeatureType<typeof withAdminBase>;
