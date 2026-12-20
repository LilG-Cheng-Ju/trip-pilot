import { patchState, signalStore, withMethods } from '@ngrx/signals';

import { withChecklistBase } from './checklist/checklist-base.feature';
import { withChecklistItems } from './checklist/checklist-items.feature';
import { withChecklistLibrary } from './checklist/checklist-library.feature';
import { initialChecklistState } from './checklist/checklist.state';

/** Global SignalStore managing pre-trip checklist items and personal saved lists. */
export const ChecklistStore = signalStore(
  { providedIn: 'root' },
  withChecklistBase(),
  withMethods((store) => ({
    clearError(): void {
      patchState(store, { error: null });
    },

    reset(): void {
      store._runtime.sessionEpoch += 1;
      store._runtime.loadSeq += 1;
      store._runtime.librarySeq += 1;
      store._runtime.mutationSeq += 1;
      store._runtime.pendingMutations = 0;
      store._runtime.toggleSeqById.clear();
      store._runtime.inFlightTogglesById.clear();
      patchState(store, initialChecklistState);
    },
  })),
  withChecklistItems(),
  withChecklistLibrary(),
);
