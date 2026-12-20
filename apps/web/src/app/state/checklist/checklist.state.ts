import { patchState, WritableStateSource } from '@ngrx/signals';

import { ChecklistItem, ChecklistPreset, ChecklistSavedList } from '../../core/models/tripilot.models';

export interface ChecklistState {
  tripId: string | null;
  items: ChecklistItem[];
  presets: ChecklistPreset[];
  savedLists: ChecklistSavedList[];
  libraryLocale: string | null;
  loading: boolean;
  libraryLoading: boolean;
  mutating: boolean;
  error: string | null;
}

export const initialChecklistState: ChecklistState = {
  tripId: null,
  items: [],
  presets: [],
  savedLists: [],
  libraryLocale: null,
  loading: false,
  libraryLoading: false,
  mutating: false,
  error: null,
};

export interface ChecklistRuntime {
  sessionEpoch: number;
  loadSeq: number;
  librarySeq: number;
  mutationSeq: number;
  pendingMutations: number;
  toggleSeqById: Map<string, number>;
  inFlightTogglesById: Map<string, number>;
}

export function createChecklistRuntime(): ChecklistRuntime {
  return {
    sessionEpoch: 0,
    loadSeq: 0,
    librarySeq: 0,
    mutationSeq: 0,
    pendingMutations: 0,
    toggleSeqById: new Map<string, number>(),
    inFlightTogglesById: new Map<string, number>(),
  };
}

export function beginChecklistMutation(
  store: WritableStateSource<ChecklistState>,
  runtime: ChecklistRuntime,
  options: { itemMutation?: boolean } = {},
): { epoch: number; seq: number } {
  const epoch = runtime.sessionEpoch;
  const seq = options.itemMutation === false ? runtime.mutationSeq : ++runtime.mutationSeq;
  runtime.pendingMutations += 1;
  patchState(store, { mutating: true, error: null });
  return { epoch, seq };
}

export function endChecklistMutation(
  store: WritableStateSource<ChecklistState>,
  runtime: ChecklistRuntime,
  epoch: number,
): void {
  if (epoch !== runtime.sessionEpoch) {
    return;
  }
  runtime.pendingMutations = Math.max(0, runtime.pendingMutations - 1);
  if (runtime.pendingMutations === 0) {
    patchState(store, { mutating: false });
  }
}
