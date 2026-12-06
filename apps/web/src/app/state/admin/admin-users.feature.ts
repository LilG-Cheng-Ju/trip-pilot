import { inject } from '@angular/core';
import { patchState, signalStoreFeature, type, withMethods } from '@ngrx/signals';

import { TripilotApiService } from '../../core/api/tripilot-api.service';
import { UserRole } from '../../core/models/tripilot.models';
import { extractApiErrorMessage } from '../../core/utils/http-error.utils';
import { AdminBaseFeature } from './admin-base.feature';
import {
  AdminUserSortField,
  beginAdminMutation,
  endAdminMutation,
  refreshInvitesGuarded,
  refreshUsersGuarded,
} from './admin.state';

/** Admin user directory filtering, sorting, and account governance methods. */
export function withAdminUsers() {
  return signalStoreFeature(
    type<AdminBaseFeature>(),
    withMethods((store, api = inject(TripilotApiService)) => {
      async function runUsersQuery(): Promise<void> {
        const seqBefore = store._runtime.usersSeq;
        patchState(store, { loading: true, error: null });
        try {
          await refreshUsersGuarded(store, api, store._runtime);
          if (store._runtime.usersSeq === seqBefore + 1) {
            patchState(store, { loading: false });
          }
        } catch (err) {
          if (store._runtime.usersSeq === seqBefore + 1) {
            patchState(store, {
              loading: false,
              error: extractApiErrorMessage(err, 'Failed to load user list'),
            });
          }
        }
      }

      return {
        async loadUsers(): Promise<void> {
          await runUsersQuery();
        },

        async setSearchQuery(searchQuery: string): Promise<void> {
          patchState(store, { searchQuery });
          await runUsersQuery();
        },

        async setRoleFilter(roleFilter: UserRole | ''): Promise<void> {
          patchState(store, { roleFilter });
          await runUsersQuery();
        },

        async setSortBy(sortBy: AdminUserSortField): Promise<void> {
          patchState(store, { sortBy });
          await runUsersQuery();
        },

        async updateUserRole(userId: string, role: UserRole): Promise<void> {
          const seq = beginAdminMutation(store, store._runtime);
          try {
            await api.updateAdminUser(userId, { role });
            await refreshUsersGuarded(store, api, store._runtime);
          } catch (err) {
            if (seq === store._runtime.mutationSeq) {
              patchState(store, {
                error: extractApiErrorMessage(err, 'Failed to update user role'),
              });
            }
          } finally {
            endAdminMutation(store, store._runtime);
          }
        },

        async setUserActive(userId: string, isActive: boolean): Promise<void> {
          const seq = beginAdminMutation(store, store._runtime);
          try {
            await api.updateAdminUser(userId, { is_active: isActive });
            await refreshUsersGuarded(store, api, store._runtime);
          } catch (err) {
            if (seq === store._runtime.mutationSeq) {
              patchState(store, {
                error: extractApiErrorMessage(err, 'Failed to update user status'),
              });
            }
          } finally {
            endAdminMutation(store, store._runtime);
          }
        },

        async revokeUserTokens(userId: string): Promise<void> {
          const seq = beginAdminMutation(store, store._runtime);
          try {
            await api.revokeAdminUserTokens(userId);
            await refreshUsersGuarded(store, api, store._runtime);
          } catch (err) {
            if (seq === store._runtime.mutationSeq) {
              patchState(store, {
                error: extractApiErrorMessage(err, 'Failed to revoke user tokens'),
              });
            }
          } finally {
            endAdminMutation(store, store._runtime);
          }
        },

        async deleteUser(userId: string): Promise<void> {
          const seq = beginAdminMutation(store, store._runtime);
          try {
            await api.deleteAdminUser(userId);
            await Promise.all([
              refreshUsersGuarded(store, api, store._runtime),
              refreshInvitesGuarded(store, api, store._runtime),
            ]);
          } catch (err) {
            if (seq === store._runtime.mutationSeq) {
              patchState(store, {
                error: extractApiErrorMessage(err, 'Failed to delete user account'),
              });
            }
          } finally {
            endAdminMutation(store, store._runtime);
          }
        },
      };
    }),
  );
}
