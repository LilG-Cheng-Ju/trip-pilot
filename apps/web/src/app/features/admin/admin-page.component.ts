import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  signal,
} from '@angular/core';

import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import {
  AdminUserItem,
  InviteCodeItem,
  UserRole,
} from '../../core/models/tripilot.models';
import { handleTablistKeydown } from '../../core/utils/keyboard-nav.utils';
import { AppConfirmModalComponent } from '../../shared/confirm-modal.component';
import { SelectOption } from '../../shared/select-input.component';
import { AdminStore, AdminUserSortField } from '../../state/admin.store';
import { AuthStore } from '../../state/auth.store';
import { AdminAnnouncementPanelComponent } from './admin-announcement-panel.component';
import {
  AdminInvitesPanelComponent,
  GenerateInvitesEvent,
} from './admin-invites-panel.component';
import {
  AdminUserRoleChangeEvent,
  AdminUsersPanelComponent,
} from './admin-users-panel.component';

interface PendingAdminAction {
  kind: 'suspend' | 'revokeTokens' | 'deleteUser' | 'revokeInvite';
  id: string;
  title: string;
  message: string;
  confirmLabel: string;
  tone: 'danger' | 'primary';
}

/** Lazy-loaded Smart Admin Console coordinating governance tabs, confirmations, and AdminStore. */
@Component({
  selector: 'app-admin-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [AdminStore],
  imports: [
    TranslatePipe,
    AppConfirmModalComponent,
    AdminUsersPanelComponent,
    AdminInvitesPanelComponent,
    AdminAnnouncementPanelComponent,
  ],
  template: `
    <div class="page">
      <header class="admin-hero">
        <div class="hero-top">
          <div class="hero-title-group">
            <span class="hero-stamp font-mono">
              {{ authStore.isOwner() ? 'OWNER CONSOLE' : 'ADMIN CONSOLE' }}
            </span>
            <h1 class="hero-title font-display">{{ 'admin.title' | t }}</h1>
          </div>

          <button
            type="button"
            class="hero-refresh-btn"
            [disabled]="adminStore.loading()"
            (click)="adminStore.loadAll()"
          >
            <span class="ms-icon sm" aria-hidden="true">refresh</span>
            <span>{{ 'admin.refresh' | t }}</span>
          </button>
        </div>

        <div class="kpi-strip">
          <div class="kpi-chip">
            <span class="kpi-label">{{ 'admin.statTotalUsers' | t }}</span>
            <strong class="kpi-val font-display tabular-nums">{{ adminStore.totalUsers() }}</strong>
          </div>
          <div class="kpi-chip">
            <span class="kpi-label">{{ 'admin.statActiveMembers' | t }}</span>
            <strong class="kpi-val font-display tabular-nums">
              {{ adminStore.activeMembers() }}
            </strong>
          </div>
          <div class="kpi-chip">
            <span class="kpi-label">{{ 'admin.statAvailableInvites' | t }}</span>
            <strong class="kpi-val accent font-display tabular-nums">
              {{ adminStore.availableInvites() }}
            </strong>
          </div>
        </div>
      </header>

      @if (adminStore.error(); as err) {
        <div class="error-banner" role="alert">
          <span>{{ err }}</span>
          <button
            type="button"
            class="error-dismiss"
            [attr.aria-label]="'common.close' | t"
            (click)="adminStore.clearError()"
          >
            <span class="ms-icon sm" aria-hidden="true">close</span>
          </button>
        </div>
      }

      <div class="seg-row tab-switch" role="tablist" (keydown)="onTablistKeydown($event)">
        <button
          type="button"
          role="tab"
          class="seg-btn"
          [class.active]="activeTab() === 'users'"
          [attr.aria-selected]="activeTab() === 'users'"
          [attr.tabindex]="activeTab() === 'users' ? 0 : -1"
          (click)="activeTab.set('users')"
        >
          {{ 'admin.tabUsers' | t }}
        </button>
        <button
          type="button"
          role="tab"
          class="seg-btn"
          [class.active]="activeTab() === 'invites'"
          [attr.aria-selected]="activeTab() === 'invites'"
          [attr.tabindex]="activeTab() === 'invites' ? 0 : -1"
          (click)="activeTab.set('invites')"
        >
          {{ 'admin.tabInvites' | t }}
        </button>
        <button
          type="button"
          role="tab"
          class="seg-btn"
          [class.active]="activeTab() === 'announcement'"
          [attr.aria-selected]="activeTab() === 'announcement'"
          [attr.tabindex]="activeTab() === 'announcement' ? 0 : -1"
          (click)="activeTab.set('announcement')"
        >
          <span>{{ 'admin.tabAnnouncement' | t }}</span>
          @if (adminStore.announcement()?.is_active) {
            <span class="tab-live-dot" aria-hidden="true"></span>
          }
        </button>
      </div>

      @if (activeTab() === 'users') {
        <app-admin-users-panel
          [users]="adminStore.users()"
          [currentUserId]="authStore.profile()?.id ?? null"
          [isOwner]="authStore.isOwner()"
          [searchQuery]="adminStore.searchQuery()"
          [roleFilter]="adminStore.roleFilter()"
          [sortBy]="adminStore.sortBy()"
          [roleFilterOptions]="roleFilterOptions()"
          [sortByOptions]="sortByOptions()"
          [loading]="adminStore.loading()"
          [mutating]="adminStore.mutating()"
          (searchChange)="adminStore.setSearchQuery($event)"
          (roleFilterChange)="adminStore.setRoleFilter($event)"
          (sortChange)="adminStore.setSortBy($event)"
          (userRoleChange)="onUserRoleChange($event)"
          (suspendRequested)="promptSuspend($event)"
          (reactivateRequested)="adminStore.setUserActive($event.id, true)"
          (revokeTokensRequested)="promptRevokeTokens($event)"
          (deleteUserRequested)="promptDeleteUser($event)"
        />
      } @else if (activeTab() === 'invites') {
        <app-admin-invites-panel
          [invites]="adminStore.filteredInvites()"
          [lastGeneratedCodes]="adminStore.lastGeneratedCodes()"
          [inviteFilter]="adminStore.inviteFilter()"
          [inviteExpiryOptions]="inviteExpiryOptions()"
          [loading]="adminStore.loading()"
          [mutating]="adminStore.mutating()"
          (generateRequested)="generateInvites($event)"
          (clearFreshInvites)="adminStore.clearFreshInvites()"
          (inviteFilterChange)="adminStore.setInviteFilter($event)"
          (revokeInviteRequested)="promptRevokeInvite($event)"
        />
      } @else {
        <app-admin-announcement-panel
          [announcement]="adminStore.announcement()"
          [mutating]="adminStore.mutating()"
          [savedNotice]="adminStore.announcementSaved()"
          (saved)="adminStore.saveAnnouncement($event)"
        />
      }
    </div>

    <app-confirm-modal
      [open]="pendingAction() !== null"
      [title]="pendingAction()?.title ?? ''"
      [message]="pendingAction()?.message ?? ''"
      [confirmLabel]="pendingAction()?.confirmLabel ?? ''"
      [tone]="pendingAction()?.tone ?? 'danger'"
      [busy]="adminStore.mutating()"
      (confirmed)="executePendingAction()"
      (cancelled)="pendingAction.set(null)"
    />
  `,
  styles: `
    .admin-hero {
      padding: 16px 18px 14px;
      margin-bottom: var(--space-4);
      border-radius: var(--radius-md);
      background:
        radial-gradient(circle at 100% 0%, rgba(196, 146, 76, 0.2), transparent 52%),
        var(--color-hero-bg);
      border: 1px solid var(--color-hero-border);
      color: var(--color-on-hero);
      box-shadow: var(--shadow-card);
    }

    .hero-top {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 14px;
    }

    .hero-title-group {
      display: flex;
      flex-direction: column;
      gap: 5px;
      min-width: 0;
    }

    .hero-stamp {
      display: inline-block;
      align-self: flex-start;
      padding: 2px 8px;
      border-radius: var(--radius-xs);
      border: 1px solid rgba(196, 146, 76, 0.45);
      background: rgba(196, 146, 76, 0.16);
      color: var(--color-accent-light);
      font-size: 0.66rem;
      font-weight: 600;
      letter-spacing: 0.08em;
    }

    .hero-title {
      margin: 0;
      font-size: 1.4rem;
      font-weight: 600;
      color: var(--color-on-hero);
    }

    .hero-refresh-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      height: 32px;
      padding: 0 11px;
      border: 1px solid rgba(248, 247, 244, 0.22);
      border-radius: var(--radius-sm);
      background: rgba(248, 247, 244, 0.08);
      color: var(--color-on-hero);
      font: inherit;
      font-size: 0.78rem;
      font-weight: 600;
      white-space: nowrap;
      flex-shrink: 0;
      cursor: pointer;
      transition: background-color 140ms ease, border-color 140ms ease;
    }

    .hero-refresh-btn:focus-visible {
      outline: 2px solid var(--color-focus-ring-on-dark);
      outline-offset: 2px;
    }

    .seg-btn:focus-visible {
      outline: 2px solid var(--color-focus-ring);
      outline-offset: 2px;
    }

    .hero-refresh-btn:hover:not(:disabled) {
      background: rgba(248, 247, 244, 0.15);
      border-color: var(--color-accent-light);
    }

    .hero-refresh-btn:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    .kpi-strip {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      padding-top: 12px;
      border-top: 1px solid rgba(248, 247, 244, 0.14);
    }

    .kpi-chip {
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 0 10px;
      border-left: 1px solid rgba(248, 247, 244, 0.12);
    }

    .kpi-chip:first-child {
      padding-left: 0;
      border-left: 0;
    }

    .kpi-label {
      font-size: 0.72rem;
      color: rgba(248, 247, 244, 0.72);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .kpi-val {
      font-size: 1.45rem;
      font-weight: 600;
      line-height: 1.1;
      color: var(--color-on-hero);
    }

    .kpi-val.accent {
      color: var(--color-accent-light);
    }

    .tab-switch {
      grid-template-columns: repeat(3, minmax(0, 1fr));
      width: 100%;
      max-width: 440px;
      margin-bottom: var(--space-4);
    }

    .tab-switch .seg-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      white-space: nowrap;
      padding: 7px 8px;
    }

    .tab-live-dot {
      display: inline-block;
      width: 6px;
      height: 6px;
      flex-shrink: 0;
      border-radius: 50%;
      background: var(--item-spot);
    }

    @media (max-width: 400px) {
      .admin-hero {
        padding: 14px;
      }
      .tab-switch .seg-btn {
        font-size: 0.78rem;
        padding: 7px 6px;
      }
    }
  `,
})
export class AdminPageComponent implements OnInit {
  protected readonly adminStore = inject(AdminStore);
  protected readonly authStore = inject(AuthStore);
  protected readonly i18n = inject(I18nService);

  protected readonly activeTab = signal<'users' | 'invites' | 'announcement'>('users');
  protected readonly pendingAction = signal<PendingAdminAction | null>(null);

  protected readonly roleFilterOptions = computed<readonly SelectOption<UserRole | ''>[]>(() => [
    { value: '', label: this.i18n.t('admin.filterAllRoles') },
    { value: 'OWNER', label: 'OWNER' },
    { value: 'ADMIN', label: 'ADMIN' },
    { value: 'FRIEND', label: 'FRIEND' },
    { value: 'USER', label: 'USER' },
  ]);

  protected readonly sortByOptions = computed<readonly SelectOption<AdminUserSortField>[]>(() => [
    { value: 'created_at', label: this.i18n.t('admin.sortCreated') },
    { value: 'last_login_at', label: this.i18n.t('admin.sortLastLogin') },
    { value: 'role', label: this.i18n.t('admin.sortRole') },
  ]);

  protected readonly inviteExpiryOptions = computed<readonly SelectOption[]>(() => [
    { value: '', label: this.i18n.t('admin.expiryNever') },
    { value: '7', label: this.i18n.t('admin.expiryDays', { days: 7 }) },
    { value: '30', label: this.i18n.t('admin.expiryDays', { days: 30 }) },
    { value: '90', label: this.i18n.t('admin.expiryDays', { days: 90 }) },
  ]);

  async ngOnInit(): Promise<void> {
    await Promise.all([
      this.authStore.ensureProfileLoaded(),
      this.adminStore.loadAll(),
    ]);
  }

  protected onTablistKeydown(event: KeyboardEvent): void {
    handleTablistKeydown(event, event.currentTarget as HTMLElement);
  }

  protected onUserRoleChange(event: AdminUserRoleChangeEvent): void {
    void this.adminStore.updateUserRole(event.user.id, event.role);
  }

  protected async generateInvites(event: GenerateInvitesEvent): Promise<void> {
    await this.adminStore.createInvites(event);
  }

  protected promptSuspend(user: AdminUserItem): void {
    const label = user.email || user.display_name || user.id;
    this.pendingAction.set({
      kind: 'suspend',
      id: user.id,
      title: this.i18n.t('admin.suspendConfirmTitle'),
      message: this.i18n.t('admin.suspendConfirmMsg', { email: label }),
      confirmLabel: this.i18n.t('admin.suspend'),
      tone: 'danger',
    });
  }

  protected promptRevokeTokens(user: AdminUserItem): void {
    const label = user.email || user.display_name || user.id;
    this.pendingAction.set({
      kind: 'revokeTokens',
      id: user.id,
      title: this.i18n.t('admin.revokeTokensTitle'),
      message: this.i18n.t('admin.revokeTokensMsg', {
        email: label,
        count: user.active_token_count,
      }),
      confirmLabel: this.i18n.t('admin.revokeTokens'),
      tone: 'danger',
    });
  }

  protected promptDeleteUser(user: AdminUserItem): void {
    const label = user.email || user.display_name || user.id;
    this.pendingAction.set({
      kind: 'deleteUser',
      id: user.id,
      title: this.i18n.t('admin.deleteConfirmTitle'),
      message: this.i18n.t('admin.deleteConfirmMsg', { email: label }),
      confirmLabel: this.i18n.t('common.delete'),
      tone: 'danger',
    });
  }

  protected promptRevokeInvite(inv: InviteCodeItem): void {
    this.pendingAction.set({
      kind: 'revokeInvite',
      id: inv.id,
      title: this.i18n.t('admin.revokeInvite'),
      message: `${inv.code}${inv.note ? ` (${inv.note})` : ''}`,
      confirmLabel: this.i18n.t('admin.revokeInvite'),
      tone: 'danger',
    });
  }

  protected async executePendingAction(): Promise<void> {
    const action = this.pendingAction();
    if (!action) {
      return;
    }
    this.pendingAction.set(null);
    switch (action.kind) {
      case 'suspend':
        await this.adminStore.setUserActive(action.id, false);
        break;
      case 'revokeTokens':
        await this.adminStore.revokeUserTokens(action.id);
        break;
      case 'deleteUser':
        await this.adminStore.deleteUser(action.id);
        break;
      case 'revokeInvite':
        await this.adminStore.revokeInvite(action.id);
        break;
    }
  }
}
