import { Signal } from '@angular/core';
import { patchState, WritableStateSource } from '@ngrx/signals';

import { TripilotApiService } from '../../core/api/tripilot-api.service';
import {
  AdminAnnouncement,
  AdminUserItem,
  InviteCodeItem,
  InviteStatus,
  UserRole,
} from '../../core/models/tripilot.models';

export type AdminUserSortField = 'created_at' | 'last_login_at' | 'role';
export type InviteFilterValue = 'all' | InviteStatus;

export interface AdminState {
  users: AdminUserItem[];
  totalUsers: number;
  activeMembers: number;
  availableInvites: number;
  invites: InviteCodeItem[];
  lastGeneratedCodes: InviteCodeItem[];
  announcement: AdminAnnouncement | null;
  announcementSaved: boolean;
  searchQuery: string;
  roleFilter: UserRole | '';
  sortBy: AdminUserSortField;
  inviteFilter: InviteFilterValue;
  loading: boolean;
  mutating: boolean;
  error: string | null;
}

export const initialAdminState: AdminState = {
  users: [],
  totalUsers: 0,
  activeMembers: 0,
  availableInvites: 0,
  invites: [],
  lastGeneratedCodes: [],
  announcement: null,
  announcementSaved: false,
  searchQuery: '',
  roleFilter: '',
  sortBy: 'created_at',
  inviteFilter: 'all',
  loading: false,
  mutating: false,
  error: null,
};

export interface AdminRuntime {
  loadAllSeq: number;
  usersSeq: number;
  invitesSeq: number;
  announcementSeq: number;
  mutationSeq: number;
  pendingMutations: number;
}

export function createAdminRuntime(): AdminRuntime {
  return {
    loadAllSeq: 0,
    usersSeq: 0,
    invitesSeq: 0,
    announcementSeq: 0,
    mutationSeq: 0,
    pendingMutations: 0,
  };
}

export function beginAdminMutation(
  store: WritableStateSource<AdminState>,
  runtime: AdminRuntime,
): number {
  const seq = ++runtime.mutationSeq;
  runtime.pendingMutations += 1;
  patchState(store, { mutating: true, error: null });
  return seq;
}

export function endAdminMutation(
  store: WritableStateSource<AdminState>,
  runtime: AdminRuntime,
): void {
  runtime.pendingMutations = Math.max(0, runtime.pendingMutations - 1);
  if (runtime.pendingMutations === 0) {
    patchState(store, { mutating: false });
  }
}

export async function refreshUsersGuarded(
  store: WritableStateSource<AdminState> & {
    searchQuery: Signal<string>;
    roleFilter: Signal<UserRole | ''>;
    sortBy: Signal<AdminUserSortField>;
  },
  api: TripilotApiService,
  runtime: AdminRuntime,
): Promise<void> {
  const seq = ++runtime.usersSeq;
  const sortBy = store.sortBy();
  const res = await api.listAdminUsers({
    q: store.searchQuery(),
    role: store.roleFilter(),
    sort_by: sortBy,
    order: sortBy === 'role' ? 'asc' : 'desc',
  });
  if (seq !== runtime.usersSeq) {
    return;
  }
  patchState(store, {
    users: res.items,
    totalUsers: res.total,
    activeMembers: res.active_friends_count,
    availableInvites: res.available_invites_count,
  });
}

export async function refreshInvitesGuarded(
  store: WritableStateSource<AdminState>,
  api: TripilotApiService,
  runtime: AdminRuntime,
): Promise<void> {
  const seq = ++runtime.invitesSeq;
  const invites = await api.listAdminInvites();
  if (seq !== runtime.invitesSeq) {
    return;
  }
  patchState(store, { invites });
}

export async function refreshAnnouncementGuarded(
  store: WritableStateSource<AdminState>,
  api: TripilotApiService,
  runtime: AdminRuntime,
): Promise<void> {
  if (typeof api.getAdminAnnouncement !== 'function') {
    return;
  }
  const seq = ++runtime.announcementSeq;
  const announcement = await api.getAdminAnnouncement();
  if (seq !== runtime.announcementSeq) {
    return;
  }
  patchState(store, { announcement });
}
