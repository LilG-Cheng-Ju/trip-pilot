import { inject } from '@angular/core';
import { patchState, signalStore, withMethods } from '@ngrx/signals';

import { TripilotApiService } from '../core/api/tripilot-api.service';
import { extractApiErrorMessage } from '../core/utils/http-error.utils';
import { withAdminBase } from './admin/admin-base.feature';
import { withAdminGovernance } from './admin/admin-governance.feature';
import { withAdminUsers } from './admin/admin-users.feature';
import {
  AdminUserSortField,
  initialAdminState,
  InviteFilterValue,
  refreshAnnouncementGuarded,
  refreshInvitesGuarded,
  refreshUsersGuarded,
} from './admin/admin.state';

export type { AdminUserSortField, InviteFilterValue };

/** Route-scoped SignalStore for Admin Console user governance and invite management. */
export const AdminStore = signalStore(
  withAdminBase(),
  withMethods((store, api = inject(TripilotApiService)) => ({
    clearError(): void {
      patchState(store, { error: null });
    },

    async loadAll(): Promise<void> {
      const seq = ++store._runtime.loadAllSeq;
      patchState(store, { loading: true, error: null });
      try {
        await Promise.all([
          refreshUsersGuarded(store, api, store._runtime),
          refreshInvitesGuarded(store, api, store._runtime),
          refreshAnnouncementGuarded(store, api, store._runtime),
        ]);
        if (seq === store._runtime.loadAllSeq) {
          patchState(store, { loading: false });
        }
      } catch (err) {
        if (seq === store._runtime.loadAllSeq) {
          patchState(store, {
            loading: false,
            error: extractApiErrorMessage(err, 'Failed to load admin console data'),
          });
        }
      }
    },

    reset(): void {
      store._runtime.loadAllSeq += 1;
      store._runtime.usersSeq += 1;
      store._runtime.invitesSeq += 1;
      store._runtime.announcementSeq += 1;
      store._runtime.mutationSeq += 1;
      store._runtime.pendingMutations = 0;
      patchState(store, initialAdminState);
    },
  })),
  withAdminUsers(),
  withAdminGovernance(),
);
