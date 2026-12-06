import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';

import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { AdminUserItem, UserRole } from '../../core/models/tripilot.models';
import { readInputValue } from '../../core/utils/form-events.utils';
import { AppSelectComponent, SelectOption } from '../../shared/select-input.component';
import { AdminUserSortField } from '../../state/admin.store';

export interface AdminUserRoleChangeEvent {
  user: AdminUserItem;
  role: UserRole;
}

/** Pure presentational user directory, search/filter bar, and governance row actions. */
@Component({
  selector: 'app-admin-users-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, AppSelectComponent],
  template: `
    <section class="panel">
      <div class="filter-bar">
        <input
          type="search"
          class="search-input"
          [attr.aria-label]="'admin.searchPlaceholder' | t"
          [placeholder]="'admin.searchPlaceholder' | t"
          [value]="searchQuery()"
          (input)="searchChange.emit(readInputValue($event))"
        />

        <app-select
          class="filter-field"
          [compact]="true"
          [ariaLabel]="'admin.filterAllRoles' | t"
          [options]="roleFilterOptions()"
          [value]="roleFilter()"
          (valueChange)="roleFilterChange.emit($event)"
        />

        <app-select
          class="filter-field"
          [compact]="true"
          [ariaLabel]="'admin.sortCreated' | t"
          [options]="sortByOptions()"
          [value]="sortBy()"
          (valueChange)="sortChange.emit($event)"
        />
      </div>

      @if (loading() && users().length === 0) {
        <div class="skeleton-list" role="status" aria-busy="true">
          <span class="sr-only">{{ 'common.loading' | t }}</span>
          @for (slot of [1, 2, 3]; track slot) {
            <div class="skeleton-row" aria-hidden="true">
              <span class="skeleton-avatar"></span>
              <div class="skeleton-lines">
                <span class="skeleton-bar w-md"></span>
                <span class="skeleton-bar w-sm"></span>
              </div>
              <span class="skeleton-bar w-act"></span>
            </div>
          }
        </div>
      } @else {
        <div class="record-list">
          @for (u of users(); track u.id) {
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
                    [disabled]="mutating()"
                    [options]="assignableRoleOptions()"
                    [value]="u.role"
                    (valueChange)="onRoleChange(u, $event)"
                  />

                  @if (u.is_active) {
                    <button
                      type="button"
                      class="pill-btn compact-pill"
                      [disabled]="mutating()"
                      (click)="suspendRequested.emit(u)"
                    >
                      {{ 'admin.suspend' | t }}
                    </button>
                  } @else {
                    <button
                      type="button"
                      class="pill-btn compact-pill primary-tint"
                      [disabled]="mutating()"
                      (click)="reactivateRequested.emit(u)"
                    >
                      {{ 'admin.reactivate' | t }}
                    </button>
                  }

                  @if (u.active_token_count > 0) {
                    <button
                      type="button"
                      class="pill-btn compact-pill"
                      [disabled]="mutating()"
                      (click)="revokeTokensRequested.emit(u)"
                    >
                      {{ 'admin.revokeTokens' | t }}
                    </button>
                  }

                  @if (isOwner()) {
                    <button
                      type="button"
                      class="pill-btn compact-pill danger"
                      [disabled]="mutating()"
                      (click)="deleteUserRequested.emit(u)"
                    >
                      {{ 'admin.deleteUser' | t }}
                    </button>
                  }
                </div>
              }
            </article>
          } @empty {
            <div class="empty-state empty-state--inline">
              <p>{{ 'admin.emptyUsers' | t }}</p>
            </div>
          }
        </div>
      }
    </section>
  `,
  styles: `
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

    .skeleton-list {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .skeleton-row {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 8px 0;
      border-top: 1px solid var(--color-border-soft);
    }

    .skeleton-row:first-of-type {
      border-top: 0;
    }

    .skeleton-avatar {
      width: 32px;
      height: 32px;
      border-radius: 50%;
      flex-shrink: 0;
      background: var(--color-surface-muted);
    }

    .skeleton-lines {
      flex: 1 1 auto;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .skeleton-bar {
      display: block;
      height: 12px;
      border-radius: var(--radius-xs);
      background: var(--color-surface-muted);
    }

    .skeleton-bar.w-md {
      width: 48%;
    }

    .skeleton-bar.w-sm {
      width: 32%;
    }

    .skeleton-bar.w-act {
      width: 84px;
      height: 28px;
      flex-shrink: 0;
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

    .pill-btn.primary-tint {
      border-color: var(--color-primary);
      background: var(--color-primary-tint);
      color: var(--color-primary);
      font-weight: 600;
    }

    .badge {
      font-size: 0.68rem;
      font-weight: 600;
      padding: 2px 7px;
      border-radius: var(--radius-xs);
      background: var(--color-surface-muted);
      color: var(--color-text-secondary);
    }

    .badge.self {
      background: var(--color-primary-tint);
      color: var(--color-heading);
    }

    .badge.role {
      background: var(--color-accent-soft);
      color: var(--color-accent-ink);
    }

    .badge.alert {
      background: var(--color-danger-soft);
      color: var(--color-danger);
    }

    @media (min-width: 640px) {
      .filter-bar {
        grid-template-columns: minmax(0, 1fr) 144px 152px;
      }
      .search-input {
        grid-column: auto;
        font-size: 0.84rem;
      }
    }
  `,
})
export class AdminUsersPanelComponent {
  readonly users = input.required<readonly AdminUserItem[]>();
  readonly currentUserId = input<string | null>(null);
  readonly isOwner = input(false);
  readonly searchQuery = input('');
  readonly roleFilter = input<UserRole | ''>('');
  readonly sortBy = input<AdminUserSortField>('created_at');
  readonly roleFilterOptions = input.required<readonly SelectOption<UserRole | ''>[]>();
  readonly sortByOptions = input.required<readonly SelectOption<AdminUserSortField>[]>();
  readonly loading = input(false);
  readonly mutating = input(false);

  readonly searchChange = output<string>();
  readonly roleFilterChange = output<UserRole | ''>();
  readonly sortChange = output<AdminUserSortField>();
  readonly userRoleChange = output<AdminUserRoleChangeEvent>();
  readonly suspendRequested = output<AdminUserItem>();
  readonly reactivateRequested = output<AdminUserItem>();
  readonly revokeTokensRequested = output<AdminUserItem>();
  readonly deleteUserRequested = output<AdminUserItem>();

  protected readonly readInputValue = readInputValue;

  protected readonly assignableRoleOptions = computed<readonly SelectOption<UserRole>[]>(() => {
    const roles: readonly UserRole[] = this.isOwner()
      ? ['USER', 'FRIEND', 'ADMIN']
      : ['USER', 'FRIEND'];
    return roles.map((role) => ({ value: role, label: role }));
  });

  protected isSelf(user: AdminUserItem): boolean {
    return this.currentUserId() === user.id;
  }

  protected userInitial(user: AdminUserItem): string {
    const label = user.display_name || user.email || user.id;
    return label.trim().charAt(0).toUpperCase() || 'T';
  }

  protected canManageUser(user: AdminUserItem): boolean {
    if (this.isSelf(user) || user.role === 'OWNER') {
      return false;
    }
    if (!this.isOwner() && user.role === 'ADMIN') {
      return false;
    }
    return true;
  }

  protected formatShortDate(iso: string): string {
    return iso.slice(0, 10);
  }

  protected onRoleChange(user: AdminUserItem, nextRole: UserRole): void {
    if (nextRole !== user.role) {
      this.userRoleChange.emit({ user, role: nextRole });
    }
  }
}
