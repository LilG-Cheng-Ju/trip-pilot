import { HttpErrorResponse } from '@angular/common/http';
import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';

import { TripilotApiService } from '../core/api/tripilot-api.service';
import { ApiTokenCreated, ApiTokenItem, UserProfile } from '../core/models/tripilot.models';
import { extractApiErrorMessage } from '../core/utils/http-error.utils';
import { AnnouncementStore } from './announcement.store';

interface AuthState {
  profile: UserProfile | null;
  tokens: ApiTokenItem[];
  lastCreatedToken: ApiTokenCreated | null;
  suspended: boolean;
  loading: boolean;
  error: string | null;
}

const initialState: AuthState = {
  profile: null,
  tokens: [],
  lastCreatedToken: null,
  suspended: false,
  loading: false,
  error: null,
};

/** SignalStore managing user profile, RBAC role state, and Personal API Tokens. */
export const AuthStore = signalStore(
  { providedIn: 'root' },
  withState(initialState),
  withComputed((store) => ({
    role: computed(() => store.profile()?.role ?? null),
    isOwner: computed(() => store.profile()?.role === 'OWNER'),
    isAdmin: computed(() => {
      const role = store.profile()?.role;
      return role === 'OWNER' || role === 'ADMIN';
    }),
    isMember: computed(() => {
      const role = store.profile()?.role;
      return role === 'OWNER' || role === 'ADMIN' || role === 'FRIEND';
    }),
  })),
  withMethods(
    (
      store,
      api = inject(TripilotApiService),
      announcementStore = inject(AnnouncementStore),
    ) => {
      let sessionEpoch = 0;
      let profileSeq = 0;
      let tokenLoadSeq = 0;
      let tokenMutationSeq = 0;
      let inflightProfile: Promise<UserProfile | null> | null = null;

      function syncAnnouncement(profile: UserProfile): void {
        if ('system_announcement' in profile) {
          announcementStore.syncFromServer(profile.system_announcement ?? null);
        }
      }

      function isSuspendedError(err: unknown): boolean {
        return (
          err instanceof HttpErrorResponse &&
          err.status === 403 &&
          String((err.error as { detail?: unknown } | null)?.detail ?? '')
            .toLowerCase()
            .includes('suspend')
        );
      }

      return {
        clearError(): void {
          patchState(store, { error: null });
        },

        async ensureProfileLoaded(): Promise<UserProfile | null> {
          const existing = store.profile();
          if (existing) {
            return existing;
          }
          if (inflightProfile) {
            return await inflightProfile;
          }
          const epoch = sessionEpoch;
          const seq = profileSeq;
          let request: Promise<UserProfile | null> | null = null;
          request = (async () => {
            try {
              const profile = await api.getMe();
              if (epoch !== sessionEpoch) {
                return null;
              }
              if (seq !== profileSeq) {
                return store.profile();
              }
              syncAnnouncement(profile);
              patchState(store, {
                profile,
                suspended: !profile.is_active,
              });
              return profile;
            } catch (err) {
              if (epoch !== sessionEpoch) {
                return null;
              }
              if (seq === profileSeq && isSuspendedError(err)) {
                patchState(store, { profile: null, suspended: true });
              }
              return store.profile();
            } finally {
              if (inflightProfile === request) {
                inflightProfile = null;
              }
            }
          })();
          inflightProfile = request;
          return await request;
        },

        async loadProfile(): Promise<void> {
          const epoch = sessionEpoch;
          const seq = ++profileSeq;
          patchState(store, { loading: true, error: null });
          try {
            const profile = await api.getMe();
            if (epoch !== sessionEpoch || seq !== profileSeq) {
              return;
            }
            syncAnnouncement(profile);
            patchState(store, {
              profile,
              suspended: !profile.is_active,
              loading: false,
            });
          } catch (err) {
            if (epoch !== sessionEpoch || seq !== profileSeq) {
              return;
            }
            if (isSuspendedError(err)) {
              patchState(store, {
                profile: null,
                suspended: true,
                loading: false,
                error: extractApiErrorMessage(err, 'Failed to load profile'),
              });
              return;
            }
            patchState(store, {
              loading: false,
              error: extractApiErrorMessage(err, 'Failed to load profile'),
            });
          }
        },

        async updateProfile(
          payload: Partial<
            Pick<UserProfile, 'display_name' | 'home_country_code' | 'home_currency'>
          >,
        ): Promise<void> {
          const epoch = sessionEpoch;
          const seq = ++profileSeq;
          patchState(store, { error: null });
          try {
            const profile = await api.updateMe(payload);
            if (epoch !== sessionEpoch || seq !== profileSeq) {
              return;
            }
            syncAnnouncement(profile);
            patchState(store, { profile });
          } catch (err) {
            if (epoch === sessionEpoch && seq === profileSeq) {
              patchState(store, {
                error: extractApiErrorMessage(err, 'Failed to save preferences'),
              });
            }
            throw err;
          }
        },

        async redeemInviteCode(code: string): Promise<UserProfile> {
          const epoch = sessionEpoch;
          const seq = ++profileSeq;
          patchState(store, { error: null });
          try {
            const profile = await api.redeemInviteCode(code);
            if (epoch !== sessionEpoch || seq !== profileSeq) {
              return profile;
            }
            syncAnnouncement(profile);
            patchState(store, { profile, suspended: false, error: null });
            return profile;
          } catch (err) {
            if (epoch === sessionEpoch && seq === profileSeq) {
              patchState(store, {
                error: extractApiErrorMessage(err, 'Failed to redeem invite code'),
              });
            }
            throw err;
          }
        },

        async loadTokens(): Promise<void> {
          const epoch = sessionEpoch;
          const seq = ++tokenLoadSeq;
          try {
            const tokens = await api.listTokens();
            if (epoch !== sessionEpoch || seq !== tokenLoadSeq) {
              return;
            }
            patchState(store, { tokens });
          } catch (err) {
            if (epoch !== sessionEpoch || seq !== tokenLoadSeq) {
              return;
            }
            patchState(store, {
              error: extractApiErrorMessage(err, 'Failed to load API tokens'),
            });
          }
        },

        async createToken(name: string): Promise<ApiTokenCreated> {
          const epoch = sessionEpoch;
          const seq = ++tokenMutationSeq;
          patchState(store, { loading: true, error: null });
          try {
            const created = await api.createToken(name);
            if (epoch !== sessionEpoch || seq !== tokenMutationSeq) {
              return created;
            }
            patchState(store, {
              lastCreatedToken: created,
              tokens: [created, ...store.tokens()],
            });
            return created;
          } catch (err) {
            if (epoch === sessionEpoch && seq === tokenMutationSeq) {
              patchState(store, {
                error: extractApiErrorMessage(err, 'Failed to create API token'),
              });
            }
            throw err;
          } finally {
            if (epoch === sessionEpoch && seq === tokenMutationSeq) {
              patchState(store, { loading: false });
            }
          }
        },

        clearLastCreatedToken(): void {
          patchState(store, { lastCreatedToken: null });
        },

        async revokeToken(tokenId: string): Promise<void> {
          const epoch = sessionEpoch;
          const seq = ++tokenMutationSeq;
          patchState(store, { error: null });
          try {
            await api.revokeToken(tokenId);
            if (epoch !== sessionEpoch || seq !== tokenMutationSeq) {
              return;
            }
            await this.loadTokens();
          } catch (err) {
            if (epoch === sessionEpoch && seq === tokenMutationSeq) {
              patchState(store, {
                error: extractApiErrorMessage(err, 'Failed to revoke API token'),
              });
            }
            throw err;
          }
        },

        reset(): void {
          sessionEpoch += 1;
          profileSeq += 1;
          tokenLoadSeq += 1;
          tokenMutationSeq += 1;
          inflightProfile = null;
          patchState(store, initialState);
        },
      };
  }),
);
