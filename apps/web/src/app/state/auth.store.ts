import { HttpErrorResponse } from '@angular/common/http';
import { computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';

import { TripilotApiService } from '../core/api/tripilot-api.service';
import { AuthSessionService } from '../core/auth/auth-session.service';
import {
  buildLoginRedirectTree,
  isPublicOrAuthGateUrl,
} from '../core/auth/return-url.utils';
import { OfflineCacheService } from '../core/cache/offline-cache.service';
import { ApiTokenCreated, ApiTokenItem, UserProfile } from '../core/models/tripilot.models';
import { ConnectivityService } from '../core/network/connectivity.service';
import { extractApiErrorMessage } from '../core/utils/http-error.utils';
import { AnnouncementStore } from './announcement.store';

export const CACHED_ME_STORAGE_KEY = 'me';

export interface CachedMemberProfile {
  sessionKey: string;
  profile: UserProfile;
}

interface AuthState {
  profile: UserProfile | null;
  profileSessionKey: string | null;
  isProfileLiveVerified: boolean;
  tokens: ApiTokenItem[];
  lastCreatedToken: ApiTokenCreated | null;
  suspended: boolean;
  loading: boolean;
  error: string | null;
}

const initialState: AuthState = {
  profile: null,
  profileSessionKey: null,
  isProfileLiveVerified: false,
  tokens: [],
  lastCreatedToken: null,
  suspended: false,
  loading: false,
  error: null,
};

function isEligibleMemberProfile(profile: UserProfile): boolean {
  return (
    profile.is_active === true &&
    (profile.role === 'OWNER' || profile.role === 'ADMIN' || profile.role === 'FRIEND')
  );
}

function isRevokedOrUninvitedProfile(profile: UserProfile): boolean {
  return profile.is_active === false || profile.role === 'USER';
}

/** SignalStore managing user profile, RBAC role state, optimistic member cache, and Personal API Tokens. */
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
      cache = inject(OfflineCacheService),
      session = inject(AuthSessionService),
      connectivity = inject(ConnectivityService),
      router = inject(Router, { optional: true }),
    ) => {
      let sessionEpoch = 0;
      let profileSeq = 0;
      let tokenLoadSeq = 0;
      let tokenMutationSeq = 0;
      let inflightProfile: Promise<UserProfile | null> | null = null;
      let inflightSessionKey: string | null = null;
      let pendingEnforceWorkspaceRevocation = false;
      let pendingWorkspaceUrlHint: string | undefined;

      function syncAnnouncement(profile: UserProfile): void {
        if ('system_announcement' in profile) {
          announcementStore.syncFromServer(profile.system_announcement ?? null);
        }
      }

      function resolveSessionKey(): string | null {
        return typeof session.sessionIdentityKey === 'function'
          ? session.sessionIdentityKey()
          : null;
      }

      function ensureCurrentSessionMemoryAlignment(): string | null {
        const currentKey = resolveSessionKey();
        const storedKey = store.profileSessionKey();
        if (store.profile() !== null && storedKey !== currentKey) {
          sessionEpoch += 1;
          profileSeq += 1;
          inflightProfile = null;
          inflightSessionKey = null;
          pendingEnforceWorkspaceRevocation = false;
          pendingWorkspaceUrlHint = undefined;
          patchState(store, {
            profile: null,
            profileSessionKey: null,
            isProfileLiveVerified: false,
            suspended: false,
          });
        }
        return currentKey;
      }

      function syncCachedMemberProfile(
        profile: UserProfile,
        sessionKey: string | null,
      ): void {
        if (sessionKey && isEligibleMemberProfile(profile)) {
          cache.set<CachedMemberProfile>(CACHED_ME_STORAGE_KEY, {
            sessionKey,
            profile,
          });
        } else {
          cache.remove(CACHED_ME_STORAGE_KEY);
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

      function isConfirmedUnauthorizedError(err: unknown): boolean {
        if (!(err instanceof HttpErrorResponse) || err.status !== 401) {
          return false;
        }
        // Ignore transient tokenless 401s while an offline Firebase PWA is still restoring its SDK token.
        const isTokenlessOfflineRecovery =
          typeof session.isFirebaseEnabled === 'function' &&
          session.isFirebaseEnabled() &&
          typeof session.isOfflineSession === 'function' &&
          session.isOfflineSession() &&
          typeof session.getBearerToken === 'function' &&
          !session.getBearerToken();
        return !isTokenlessOfflineRecovery;
      }

      function redirectWorkspaceRevocation(
        kind: 'login' | 'invite',
        urlHint?: string,
      ): void {
        if (!router) {
          return;
        }
        const liveUrl = router.url;
        const effectiveUrl =
          (!liveUrl || liveUrl === '/') && urlHint ? urlHint : liveUrl || '/';
        if (isPublicOrAuthGateUrl(effectiveUrl)) {
          return;
        }
        if (kind === 'invite') {
          void router.navigateByUrl('/invite').catch(() => false);
          return;
        }
        void router
          .navigateByUrl(buildLoginRedirectTree(router, effectiveUrl))
          .catch(() => false);
      }

      function runLiveProfileRequest(options?: {
        enforceWorkspaceRevocation?: boolean;
        urlHint?: string;
      }): Promise<UserProfile | null> {
        const sessionKeyAtStart = ensureCurrentSessionMemoryAlignment();
        if (options?.enforceWorkspaceRevocation) {
          pendingEnforceWorkspaceRevocation = true;
        }
        if (options?.urlHint) {
          pendingWorkspaceUrlHint = options.urlHint;
        }
        if (inflightProfile && inflightSessionKey === sessionKeyAtStart) {
          return inflightProfile;
        }
        const epoch = sessionEpoch;
        const seq = profileSeq;
        inflightSessionKey = sessionKeyAtStart;
        let request: Promise<UserProfile | null> | null = null;
        request = (async () => {
          try {
            const profile = await api.getMe();
            if (epoch !== sessionEpoch || resolveSessionKey() !== sessionKeyAtStart) {
              return null;
            }
            if (seq !== profileSeq) {
              return store.profile();
            }
            const shouldEnforceRevocation = pendingEnforceWorkspaceRevocation;
            const urlHint = pendingWorkspaceUrlHint;
            syncAnnouncement(profile);
            syncCachedMemberProfile(profile, sessionKeyAtStart);
            patchState(store, {
              profile,
              profileSessionKey: sessionKeyAtStart,
              isProfileLiveVerified: true,
              suspended: !profile.is_active,
            });
            if (shouldEnforceRevocation && isRevokedOrUninvitedProfile(profile)) {
              redirectWorkspaceRevocation('invite', urlHint);
            }
            return profile;
          } catch (err) {
            if (epoch !== sessionEpoch || resolveSessionKey() !== sessionKeyAtStart) {
              return null;
            }
            if (seq === profileSeq) {
              const shouldEnforceRevocation = pendingEnforceWorkspaceRevocation;
              const urlHint = pendingWorkspaceUrlHint;
              if (isSuspendedError(err)) {
                cache.remove(CACHED_ME_STORAGE_KEY);
                patchState(store, {
                  profile: null,
                  profileSessionKey: null,
                  isProfileLiveVerified: false,
                  suspended: true,
                });
                if (shouldEnforceRevocation) {
                  redirectWorkspaceRevocation('invite', urlHint);
                }
              } else if (isConfirmedUnauthorizedError(err)) {
                cache.remove(CACHED_ME_STORAGE_KEY);
                patchState(store, {
                  profile: null,
                  profileSessionKey: null,
                  isProfileLiveVerified: false,
                });
                if (shouldEnforceRevocation) {
                  redirectWorkspaceRevocation('login', urlHint);
                }
              }
            }
            return store.profile();
          } finally {
            if (inflightProfile === request) {
              inflightProfile = null;
              inflightSessionKey = null;
              pendingEnforceWorkspaceRevocation = false;
              pendingWorkspaceUrlHint = undefined;
            }
          }
        })();
        inflightProfile = request;
        return request;
      }

      const methods = {
        clearError(): void {
          patchState(store, { error: null });
        },

        /** Return true iff in-memory profile is live-verified, active, and bound to the current session identity. */
        hasLiveVerifiedMemberForCurrentSession(): boolean {
          const currentKey = ensureCurrentSessionMemoryAlignment();
          return (
            store.isProfileLiveVerified() &&
            store.profileSessionKey() === currentKey &&
            store.isMember() &&
            !store.suspended()
          );
        },

        /**
         * Synchronously hydrate `AuthStore.profile` from `tripilot.swr.me` when it matches
         * the active session identity and holds an active member (`FRIEND | ADMIN | OWNER`).
         */
        hydrateCachedMemberProfile(): UserProfile | null {
          const sessionKey = ensureCurrentSessionMemoryAlignment();
          if (!sessionKey) {
            return null;
          }
          const existing = store.profile();
          if (
            existing &&
            store.profileSessionKey() === sessionKey &&
            isEligibleMemberProfile(existing) &&
            !store.suspended()
          ) {
            return existing;
          }
          const cached = cache.get<CachedMemberProfile>(CACHED_ME_STORAGE_KEY);
          if (
            !cached ||
            typeof cached !== 'object' ||
            cached.sessionKey !== sessionKey ||
            !cached.profile ||
            typeof cached.profile !== 'object' ||
            !isEligibleMemberProfile(cached.profile)
          ) {
            return null;
          }
          syncAnnouncement(cached.profile);
          patchState(store, {
            profile: cached.profile,
            profileSessionKey: sessionKey,
            isProfileLiveVerified: false,
            suspended: false,
          });
          return cached.profile;
        },

        /** Return live-verified profile for the current session if present, else await `GET /api/v1/me`. */
        async ensureProfileLoaded(): Promise<UserProfile | null> {
          const currentKey = ensureCurrentSessionMemoryAlignment();
          const existing = store.profile();
          if (
            existing &&
            store.isProfileLiveVerified() &&
            store.profileSessionKey() === currentKey
          ) {
            return existing;
          }
          return await runLiveProfileRequest();
        },

        /** Trigger non-blocking background `/api/v1/me` revalidation with revocation redirects. */
        async revalidateProfileInBackground(urlHint?: string): Promise<UserProfile | null> {
          return await runLiveProfileRequest({
            enforceWorkspaceRevocation: true,
            urlHint,
          });
        },

        /** Force a live `/api/v1/me` liveness & authorization probe during connectivity recovery. */
        async probeLiveProfile(): Promise<UserProfile | null> {
          return await runLiveProfileRequest({
            enforceWorkspaceRevocation: true,
          });
        },

        async loadProfile(): Promise<void> {
          const sessionKeyAtStart = ensureCurrentSessionMemoryAlignment();
          const epoch = sessionEpoch;
          const seq = ++profileSeq;
          patchState(store, { loading: true, error: null });
          try {
            const profile = await api.getMe();
            if (
              epoch !== sessionEpoch ||
              seq !== profileSeq ||
              resolveSessionKey() !== sessionKeyAtStart
            ) {
              return;
            }
            syncAnnouncement(profile);
            syncCachedMemberProfile(profile, sessionKeyAtStart);
            patchState(store, {
              profile,
              profileSessionKey: sessionKeyAtStart,
              isProfileLiveVerified: true,
              suspended: !profile.is_active,
              loading: false,
            });
            if (isRevokedOrUninvitedProfile(profile)) {
              redirectWorkspaceRevocation('invite');
            }
          } catch (err) {
            if (
              epoch !== sessionEpoch ||
              seq !== profileSeq ||
              resolveSessionKey() !== sessionKeyAtStart
            ) {
              return;
            }
            if (isSuspendedError(err)) {
              cache.remove(CACHED_ME_STORAGE_KEY);
              patchState(store, {
                profile: null,
                profileSessionKey: null,
                isProfileLiveVerified: false,
                suspended: true,
                loading: false,
                error: extractApiErrorMessage(err, 'Failed to load profile'),
              });
              redirectWorkspaceRevocation('invite');
              return;
            }
            if (isConfirmedUnauthorizedError(err)) {
              cache.remove(CACHED_ME_STORAGE_KEY);
              patchState(store, {
                profile: null,
                profileSessionKey: null,
                isProfileLiveVerified: false,
                loading: false,
                error: extractApiErrorMessage(err, 'Failed to load profile'),
              });
              redirectWorkspaceRevocation('login');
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
          const sessionKeyAtStart = ensureCurrentSessionMemoryAlignment();
          const epoch = sessionEpoch;
          const seq = ++profileSeq;
          patchState(store, { error: null });
          try {
            const profile = await api.updateMe(payload);
            if (
              epoch !== sessionEpoch ||
              seq !== profileSeq ||
              resolveSessionKey() !== sessionKeyAtStart
            ) {
              return;
            }
            syncAnnouncement(profile);
            syncCachedMemberProfile(profile, sessionKeyAtStart);
            patchState(store, {
              profile,
              profileSessionKey: sessionKeyAtStart,
              isProfileLiveVerified: true,
            });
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
          const sessionKeyAtStart = ensureCurrentSessionMemoryAlignment();
          const epoch = sessionEpoch;
          const seq = ++profileSeq;
          patchState(store, { error: null });
          try {
            const profile = await api.redeemInviteCode(code);
            if (
              epoch !== sessionEpoch ||
              seq !== profileSeq ||
              resolveSessionKey() !== sessionKeyAtStart
            ) {
              return profile;
            }
            syncAnnouncement(profile);
            syncCachedMemberProfile(profile, sessionKeyAtStart);
            patchState(store, {
              profile,
              profileSessionKey: sessionKeyAtStart,
              isProfileLiveVerified: true,
              suspended: false,
              error: null,
            });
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
          inflightSessionKey = null;
          pendingEnforceWorkspaceRevocation = false;
          pendingWorkspaceUrlHint = undefined;
          patchState(store, initialState);
        },
      };

      connectivity.registerRecoveryHandler(async () => {
        const isAuthed =
          typeof session.isAuthenticated === 'function'
            ? session.isAuthenticated()
            : true;
        if (!isAuthed) {
          return;
        }
        if (connectivity.isServerUnreachable() || !store.isProfileLiveVerified()) {
          await methods.probeLiveProfile();
        }
      });

      return methods;
    },
  ),
);
