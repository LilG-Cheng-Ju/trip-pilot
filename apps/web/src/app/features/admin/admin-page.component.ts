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
import { readInputValue } from '../../core/utils/form-events.utils';
import { handleTablistKeydown } from '../../core/utils/keyboard-nav.utils';
import { AppConfirmModalComponent } from '../../shared/confirm-modal.component';
import { AppSelectComponent, SelectOption } from '../../shared/select-input.component';
import { AdminStore, AdminUserSortField, InviteFilterValue } from '../../state/admin.store';
import { AuthStore } from '../../state/auth.store';
import { AdminAnnouncementPanelComponent } from './admin-announcement-panel.component';

interface PendingAdminAction {
  kind: 'suspend' | 'revokeTokens' | 'deleteUser' | 'revokeInvite';
  id: string;
  title: string;
  message: string;
  confirmLabel: string;
  tone: 'danger' | 'primary';
}

/** Lazy-loaded Admin Console for invite-only user governance and invite code management. */
@Component({
  selector: 'app-admin-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [AdminStore],
  imports: [
    TranslatePipe,
    AppConfirmModalComponent,
    AppSelectComponent,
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
        <section class="panel">
          <div class="filter-bar">
            <input
              type="search"
              class="search-input"
              [attr.aria-label]="'admin.searchPlaceholder' | t"
              [placeholder]="'admin.searchPlaceholder' | t"
              [value]="adminStore.searchQuery()"
              (input)="onSearchInput($event)"
            />

            <app-select
              class="filter-field"
              [compact]="true"
              [ariaLabel]="'admin.filterAllRoles' | t"
              [options]="roleFilterOptions()"
              [value]="adminStore.roleFilter()"
              (valueChange)="onRoleFilterChange($event)"
            />

            <app-select
              class="filter-field"
              [compact]="true"
              [ariaLabel]="'admin.sortCreated' | t"
              [options]="sortByOptions()"
              [value]="adminStore.sortBy()"
              (valueChange)="onSortChange($event)"
            />
          </div>

          <div class="record-list">
            @for (u of adminStore.users(); track u.id) {
              <article class="record-row" [class.inactive-row]="!u.is_active">
                <div class="user-lead">
                  <span
                    class="user-avatar"
                    [class.owner]="u.role === 'OWNER' || isSelf(u)"
                    aria-hidden="true"
                  >
                    {{ userInitial(u) }}
                  </span>

                  <div class="record-main">
                    <div class="record-head">
                      <strong class="record-title">
                        {{ u.display_name || u.email || u.id }}
                      </strong>
                      @if (isSelf(u)) {
                        <span class="badge self">{{ 'admin.selfBadge' | t }}</span>
                      }
                      @if (!u.is_active) {
                        <span class="badge alert">{{ 'admin.suspendedBadge' | t }}</span>
                      }
                      @if (!canManageUser(u)) {
                        <span class="badge role">{{ u.role }}</span>
                      }
                    </div>
                    @if (u.email && u.display_name) {
                      <div class="record-sub">{{ u.email }}</div>
                    }
                    <div class="record-meta font-mono tabular-nums">
                      <span>{{ 'admin.tripsMeta' | t:{ count: u.trip_count } }}</span>
                      <span>&middot;</span>
                      <span>{{ 'admin.tokensMeta' | t:{ count: u.active_token_count } }}</span>
                      <span>&middot;</span>
                      <span>
                        @if (u.last_login_at) {
                          {{ 'admin.lastLogin' | t:{ date: formatShortDate(u.last_login_at) } }}
                        } @else {
                          {{ 'admin.neverLoggedIn' | t }}
                        }
                      </span>
                    </div>
                  </div>
                </div>

                @if (canManageUser(u)) {
                  <div class="record-actions">
                    <app-select
                      class="role-field"
                      selectClass="role-select"
                      [compact]="true"
                      [bold]="true"
                      [ariaLabel]="u.email || u.id"
                      [disabled]="adminStore.mutating()"
                      [options]="assignableRoleOptions()"
                      [value]="u.role"
                      (valueChange)="onUserRoleChange(u, $event)"
                    />

                    @if (u.is_active) {
                      <button
                        type="button"
                        class="pill-btn compact-pill"
                        [disabled]="adminStore.mutating()"
                        (click)="promptSuspend(u)"
                      >
                        {{ 'admin.suspend' | t }}
                      </button>
                    } @else {
                      <button
                        type="button"
                        class="pill-btn compact-pill primary-tint"
                        [disabled]="adminStore.mutating()"
                        (click)="adminStore.setUserActive(u.id, true)"
                      >
                        {{ 'admin.reactivate' | t }}
                      </button>
                    }

                    @if (u.active_token_count > 0) {
                      <button
                        type="button"
                        class="pill-btn compact-pill"
                        [disabled]="adminStore.mutating()"
                        (click)="promptRevokeTokens(u)"
                      >
                        {{ 'admin.revokeTokens' | t }}
                      </button>
                    }

                    @if (authStore.isOwner()) {
                      <button
                        type="button"
                        class="pill-btn compact-pill danger"
                        [disabled]="adminStore.mutating()"
                        (click)="promptDeleteUser(u)"
                      >
                        {{ 'admin.deleteUser' | t }}
                      </button>
                    }
                  </div>
                }
              </article>
            } @empty {
              <p class="empty-copy">{{ 'admin.emptyUsers' | t }}</p>
            }
          </div>
        </section>
      } @else if (activeTab() === 'invites') {
        <section class="panel">
          <form
            class="invite-gen-form"
            (submit)="$event.preventDefault(); generateInvites()"
          >
            <div class="field compact-field">
              <span>{{ 'admin.inviteCount' | t }}</span>
              <app-select
                class="compact-select-field"
                [ariaLabel]="'admin.inviteCount' | t"
                [options]="inviteCountOptions"
                [value]="inviteCount()"
                (valueChange)="inviteCount.set($event)"
              />
            </div>

            <div class="field compact-field">
              <span>{{ 'admin.inviteExpiry' | t }}</span>
              <app-select
                class="expiry-select-field"
                [ariaLabel]="'admin.inviteExpiry' | t"
                [options]="inviteExpiryOptions()"
                [value]="inviteExpiryDays()"
                (valueChange)="inviteExpiryDays.set($event)"
              />
            </div>

            <div class="note-submit-row">
              <label class="field note-field">
                <span>{{ 'admin.inviteNote' | t }}</span>
                <input
                  type="text"
                  [placeholder]="'admin.inviteNotePlaceholder' | t"
                  [value]="inviteNote()"
                  (input)="inviteNote.set(readInputValue($event))"
                />
              </label>

              <button
                type="submit"
                class="btn-primary gen-btn"
                [disabled]="adminStore.mutating()"
              >
                {{ 'admin.generateInvites' | t }}
              </button>
            </div>
          </form>

          @if (adminStore.lastGeneratedCodes().length > 0) {
            <div class="fresh-batch">
              <span>
                {{
                  'admin.freshBatch'
                    | t:{ count: adminStore.lastGeneratedCodes().length }
                }}
              </span>
              <div class="fresh-actions">
                <button type="button" class="pill-btn" (click)="copyFreshBatch()">
                  {{ copiedId() === '__batch__' ? ('common.copied' | t) : ('admin.copyAll' | t) }}
                </button>
                <button
                  type="button"
                  class="error-dismiss"
                  [attr.aria-label]="'common.close' | t"
                  (click)="adminStore.clearFreshInvites()"
                >
                  <span class="ms-icon sm" aria-hidden="true">close</span>
                </button>
              </div>
            </div>
          }

          <div class="status-pills">
            @for (f of inviteFilters; track f.value) {
              <button
                type="button"
                class="pill-btn"
                [class.active-pill]="adminStore.inviteFilter() === f.value"
                (click)="adminStore.setInviteFilter(f.value)"
              >
                {{ f.labelKey | t }}
              </button>
            }
          </div>

          <div class="record-list">
            @for (inv of adminStore.filteredInvites(); track inv.id) {
              <article class="record-row">
                <div class="record-main">
                  <div class="record-head">
                    <code class="invite-code">{{ inv.code }}</code>
                    <span class="badge" [class]="'status-' + inv.status">
                      {{ statusLabelKey(inv.status) | t }}
                    </span>
                    @if (inv.note) {
                      <span class="invite-note">{{ inv.note }}</span>
                    }
                  </div>
                  <div class="record-meta font-mono tabular-nums">
                    @if (inv.used_by_email) {
                      <span>{{ 'admin.usedBy' | t:{ email: inv.used_by_email } }}</span>
                    } @else if (inv.expires_at) {
                      <span>
                        {{ 'admin.expiresAt' | t:{ date: formatShortDate(inv.expires_at) } }}
                      </span>
                    } @else {
                      <span>{{ formatShortDate(inv.created_at) }}</span>
                    }
                  </div>
                </div>

                <div class="record-actions">
                  @if (inv.status === 'available') {
                    <button
                      type="button"
                      class="pill-btn primary-tint"
                      (click)="copyInviteLink(inv)"
                    >
                      {{
                        copiedId() === inv.id + ':link'
                          ? ('common.copied' | t)
                          : ('admin.copyLink' | t)
                      }}
                    </button>
                    <button
                      type="button"
                      class="pill-btn"
                      (click)="copyCode(inv)"
                    >
                      {{ copiedId() === inv.id ? ('common.copied' | t) : ('common.copy' | t) }}
                    </button>
                    <button
                      type="button"
                      class="pill-btn danger"
                      [disabled]="adminStore.mutating()"
                      (click)="promptRevokeInvite(inv)"
                    >
                      {{ 'admin.revokeInvite' | t }}
                    </button>
                  }
                </div>
              </article>
            } @empty {
              <p class="empty-copy">{{ 'admin.emptyInvites' | t }}</p>
            }
          </div>
        </section>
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

    .hero-refresh-btn:focus-visible,
    .seg-btn:focus-visible,
    .pill-btn:focus-visible {
      outline: 2px solid var(--color-accent);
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

    .panel {
      padding: var(--space-4);
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-md);
      box-shadow: var(--shadow-card);
    }

    .filter-bar {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--space-2);
      align-items: center;
      margin-bottom: var(--space-4);
    }

    .search-input {
      grid-column: 1 / -1;
      width: 100%;
      min-width: 0;
      height: 36px;
      padding: 6px 11px;
      border: 1px solid var(--color-input-border);
      border-radius: var(--radius-sm);
      background-color: var(--color-bg);
      color: var(--color-text-primary);
      font: inherit;
      /* Prevent iOS Safari auto-zoom on <16px inputs; desktop scales down at 640px. */
      font-size: 1rem;
    }

    .search-input:focus,
    .search-input:focus-visible {
      outline: none;
      border-color: var(--color-primary);
      box-shadow: 0 0 0 3px var(--color-primary-tint);
    }

    .filter-field {
      width: 100%;
      min-width: 0;
    }

    .invite-gen-form {
      display: grid;
      grid-template-columns: 88px minmax(0, 1fr);
      gap: var(--space-2);
      align-items: end;
      margin-bottom: var(--space-3);
    }

    .note-submit-row {
      grid-column: 1 / -1;
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: var(--space-2);
      align-items: end;
    }

    .compact-field,
    .note-field,
    .compact-select-field,
    .expiry-select-field {
      width: 100%;
      min-width: 0;
    }

    .note-field input {
      height: 40px;
    }

    .gen-btn {
      height: 40px;
      white-space: nowrap;
    }

    .fresh-batch {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 9px 12px;
      margin-bottom: var(--space-3);
      border-radius: var(--radius-sm);
      background: var(--color-primary-tint);
      color: var(--color-heading);
      font-size: 0.84rem;
      font-weight: 600;
    }

    .fresh-actions {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .status-pills {
      display: flex;
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: none;
      gap: 6px;
      margin-bottom: var(--space-3);
      padding-bottom: 2px;
    }

    .status-pills::-webkit-scrollbar {
      display: none;
    }

    .status-pills .pill-btn {
      height: 30px;
      padding: 0 10px;
      font-size: 0.76rem;
    }

    .pill-btn.active-pill,
    .pill-btn.primary-tint {
      border-color: var(--color-primary);
      background: var(--color-primary-tint);
      color: var(--color-primary);
      font-weight: 600;
    }

    .record-list {
      display: flex;
      flex-direction: column;
    }

    .record-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px 14px;
      padding: 12px 0;
      border-top: 1px solid var(--color-border-soft);
    }

    .record-row:first-child {
      border-top: 0;
      padding-top: 4px;
    }

    .record-row.inactive-row {
      opacity: 0.72;
    }

    .user-lead {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      flex: 1 1 250px;
      min-width: 0;
    }

    .user-avatar {
      width: 32px;
      height: 32px;
      margin-top: 1px;
      flex-shrink: 0;
      border-radius: 50%;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: var(--color-primary-tint);
      color: var(--color-heading);
      font-size: 0.8rem;
      font-weight: 600;
    }

    .user-avatar.owner {
      background: var(--color-hero-bg);
      color: var(--color-on-hero);
      border: 1px solid var(--color-hero-border);
    }

    .record-main {
      min-width: 0;
      flex: 1 1 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .record-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }

    .record-title {
      font-size: 0.9rem;
      color: var(--color-text-primary);
      word-break: break-word;
    }

    .record-sub {
      font-size: 0.77rem;
      color: var(--color-text-secondary);
      word-break: break-all;
    }

    .record-meta {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
      font-size: 0.73rem;
      color: var(--color-text-muted);
    }

    .record-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }

    .role-field {
      width: 92px;
      flex-shrink: 0;
    }

    .compact-pill {
      height: 32px;
      padding: 0 10px;
      font-size: 0.76rem;
    }

    .badge {
      font-size: 0.68rem;
      font-weight: 600;
      padding: 2px 7px;
      border-radius: var(--radius-xs);
      background: var(--color-surface-muted);
      color: var(--color-text-secondary);
    }

    .badge.self,
    .badge.status-available {
      background: var(--color-primary-tint);
      color: var(--color-heading);
    }

    .badge.role {
      background: var(--color-accent-soft);
      color: var(--color-accent-ink);
    }

    .badge.alert,
    .badge.status-revoked {
      background: var(--color-alert-soft);
      color: var(--color-alert);
    }

    .invite-code {
      font-family: var(--font-mono);
      font-size: 0.88rem;
      font-weight: 600;
      color: var(--color-heading);
    }

    .invite-note {
      font-size: 0.8rem;
      color: var(--color-text-secondary);
    }

    .empty-copy {
      margin: var(--space-4) 0;
      text-align: center;
      font-size: 0.85rem;
      color: var(--color-text-muted);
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

    @media (min-width: 640px) {
      .filter-bar {
        grid-template-columns: minmax(0, 1fr) 144px 152px;
      }
      .search-input {
        grid-column: auto;
        font-size: 0.84rem;
      }
      .invite-gen-form {
        grid-template-columns: 88px 140px minmax(0, 1fr) auto;
      }
      .note-submit-row {
        display: contents;
      }
    }
  `,
})
export class AdminPageComponent implements OnInit {
  protected readonly adminStore = inject(AdminStore);
  protected readonly authStore = inject(AuthStore);
  protected readonly i18n = inject(I18nService);
  protected readonly readInputValue = readInputValue;

  protected readonly activeTab = signal<'users' | 'invites' | 'announcement'>('users');
  protected readonly inviteCount = signal(3);
  protected readonly inviteNote = signal('');
  protected readonly inviteExpiryDays = signal('');
  protected readonly copiedId = signal<string | null>(null);
  protected readonly pendingAction = signal<PendingAdminAction | null>(null);

  protected readonly assignableRoles = computed<readonly UserRole[]>(() =>
    this.authStore.isOwner() ? ['USER', 'FRIEND', 'ADMIN'] : ['USER', 'FRIEND'],
  );

  protected readonly assignableRoleOptions = computed<readonly SelectOption<UserRole>[]>(() =>
    this.assignableRoles().map((role) => ({ value: role, label: role })),
  );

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

  protected readonly inviteCountOptions: readonly SelectOption<number>[] = [
    { value: 1, label: '1' },
    { value: 3, label: '3' },
    { value: 5, label: '5' },
    { value: 10, label: '10' },
  ];

  protected readonly inviteExpiryOptions = computed<readonly SelectOption[]>(() => [
    { value: '', label: this.i18n.t('admin.expiryNever') },
    { value: '7', label: this.i18n.t('admin.expiryDays', { days: 7 }) },
    { value: '30', label: this.i18n.t('admin.expiryDays', { days: 30 }) },
    { value: '90', label: this.i18n.t('admin.expiryDays', { days: 90 }) },
  ]);

  protected readonly inviteFilters: readonly {
    value: InviteFilterValue;
    labelKey:
      | 'admin.filterAll'
      | 'admin.statusAvailable'
      | 'admin.statusUsed'
      | 'admin.statusExpired'
      | 'admin.statusRevoked';
  }[] = [
    { value: 'all', labelKey: 'admin.filterAll' },
    { value: 'available', labelKey: 'admin.statusAvailable' },
    { value: 'used', labelKey: 'admin.statusUsed' },
    { value: 'expired', labelKey: 'admin.statusExpired' },
    { value: 'revoked', labelKey: 'admin.statusRevoked' },
  ];

  async ngOnInit(): Promise<void> {
    await Promise.all([
      this.authStore.ensureProfileLoaded(),
      this.adminStore.loadAll(),
    ]);
  }

  protected onTablistKeydown(event: KeyboardEvent): void {
    handleTablistKeydown(event, event.currentTarget as HTMLElement);
  }

  protected isSelf(user: AdminUserItem): boolean {
    return this.authStore.profile()?.id === user.id;
  }

  protected userInitial(user: AdminUserItem): string {
    const label = user.display_name || user.email || user.id;
    return label.trim().charAt(0).toUpperCase() || 'T';
  }

  protected canManageUser(user: AdminUserItem): boolean {
    if (this.isSelf(user) || user.role === 'OWNER') {
      return false;
    }
    if (!this.authStore.isOwner() && user.role === 'ADMIN') {
      return false;
    }
    return true;
  }

  protected statusLabelKey(
    status: InviteCodeItem['status'],
  ):
    | 'admin.statusAvailable'
    | 'admin.statusUsed'
    | 'admin.statusExpired'
    | 'admin.statusRevoked' {
    switch (status) {
      case 'available':
        return 'admin.statusAvailable';
      case 'used':
        return 'admin.statusUsed';
      case 'expired':
        return 'admin.statusExpired';
      case 'revoked':
        return 'admin.statusRevoked';
    }
  }

  protected formatShortDate(iso: string): string {
    return iso.slice(0, 10);
  }

  protected onSearchInput(event: Event): void {
    void this.adminStore.setSearchQuery(readInputValue(event));
  }

  protected onRoleFilterChange(role: UserRole | ''): void {
    void this.adminStore.setRoleFilter(role);
  }

  protected onSortChange(sortBy: AdminUserSortField): void {
    void this.adminStore.setSortBy(sortBy);
  }

  protected onUserRoleChange(user: AdminUserItem, nextRole: UserRole): void {
    if (nextRole !== user.role) {
      void this.adminStore.updateUserRole(user.id, nextRole);
    }
  }

  protected async generateInvites(): Promise<void> {
    const expiryRaw = this.inviteExpiryDays();
    await this.adminStore.createInvites({
      count: this.inviteCount(),
      note: this.inviteNote().trim() || null,
      expires_in_days: expiryRaw ? Number(expiryRaw) : null,
    });
    this.inviteNote.set('');
  }

  protected copyCode(inv: InviteCodeItem): void {
    this.copyText(inv.id, inv.code);
  }

  protected copyInviteLink(inv: InviteCodeItem): void {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const link = `${origin}/login?invite=${encodeURIComponent(inv.code)}`;
    this.copyText(`${inv.id}:link`, link);
  }

  protected copyFreshBatch(): void {
    const codes = this.adminStore
      .lastGeneratedCodes()
      .map((item) => item.code)
      .join('\n');
    this.copyText('__batch__', codes);
  }

  private copyText(id: string, text: string): void {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(text);
    }
    this.copiedId.set(id);
    setTimeout(() => {
      if (this.copiedId() === id) {
        this.copiedId.set(null);
      }
    }, 1800);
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
