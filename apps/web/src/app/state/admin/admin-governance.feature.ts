import { inject } from '@angular/core';
import { patchState, signalStoreFeature, type, withMethods } from '@ngrx/signals';

import { TripilotApiService } from '../../core/api/tripilot-api.service';
import { UpdateAdminAnnouncementPayload } from '../../core/models/tripilot.models';
import { extractApiErrorMessage } from '../../core/utils/http-error.utils';
import { AnnouncementStore } from '../announcement.store';
import { AdminBaseFeature } from './admin-base.feature';
import {
  beginAdminMutation,
  endAdminMutation,
  InviteFilterValue,
  refreshInvitesGuarded,
  refreshUsersGuarded,
} from './admin.state';

/** Admin invite code lifecycle and global announcement governance methods. */
export function withAdminGovernance() {
  return signalStoreFeature(
    type<AdminBaseFeature>(),
    withMethods(
      (
        store,
        api = inject(TripilotApiService),
        announcementStore = inject(AnnouncementStore),
      ) => ({
        clearFreshInvites(): void {
          patchState(store, { lastGeneratedCodes: [] });
        },

        setInviteFilter(inviteFilter: InviteFilterValue): void {
          patchState(store, { inviteFilter });
        },

        async createInvites(payload: {
          count: number;
          note?: string | null;
          expires_in_days?: number | null;
        }): Promise<void> {
          const seq = beginAdminMutation(store, store._runtime);
          try {
            const generated = await api.createAdminInvites(payload);
            if (seq === store._runtime.mutationSeq) {
              patchState(store, { lastGeneratedCodes: generated });
            }
            await Promise.all([
              refreshUsersGuarded(store, api, store._runtime),
              refreshInvitesGuarded(store, api, store._runtime),
            ]);
          } catch (err) {
            if (seq === store._runtime.mutationSeq) {
              patchState(store, {
                error: extractApiErrorMessage(err, 'Failed to generate invite codes'),
              });
            }
          } finally {
            endAdminMutation(store, store._runtime);
          }
        },

        async revokeInvite(inviteId: string): Promise<void> {
          const seq = beginAdminMutation(store, store._runtime);
          try {
            await api.revokeAdminInvite(inviteId);
            await Promise.all([
              refreshUsersGuarded(store, api, store._runtime),
              refreshInvitesGuarded(store, api, store._runtime),
            ]);
          } catch (err) {
            if (seq === store._runtime.mutationSeq) {
              patchState(store, {
                error: extractApiErrorMessage(err, 'Failed to revoke invite code'),
              });
            }
          } finally {
            endAdminMutation(store, store._runtime);
          }
        },

        async saveAnnouncement(payload: UpdateAdminAnnouncementPayload): Promise<void> {
          const seq = beginAdminMutation(store, store._runtime);
          patchState(store, { announcementSaved: false });
          try {
            const saved = await api.updateAdminAnnouncement(payload);
            if (seq === store._runtime.mutationSeq) {
              patchState(store, { announcement: saved, announcementSaved: true });
              announcementStore.syncFromAdmin(saved);
            }
          } catch (err) {
            if (seq === store._runtime.mutationSeq) {
              patchState(store, {
                error: extractApiErrorMessage(
                  err,
                  'Failed to update system announcement',
                ),
              });
            }
          } finally {
            endAdminMutation(store, store._runtime);
          }
        },
      }),
    ),
  );
}
