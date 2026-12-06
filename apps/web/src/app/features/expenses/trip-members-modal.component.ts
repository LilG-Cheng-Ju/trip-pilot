import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';

import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { TripMember } from '../../core/models/tripilot.models';
import { isImeComposing, readInputValue } from '../../core/utils/form-events.utils';
import { AppModalComponent } from '../../shared/modal.component';

/** Presentational modal for managing trip companions and renaming members. */
@Component({
  selector: 'app-trip-members-modal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppModalComponent, TranslatePipe],
  template: `
    <app-modal
      [open]="open()"
      [title]="'expenses.members.modalTitle' | t"
      (closed)="closed.emit()"
    >
      <div class="members-modal-body">
        <p class="hint">{{ 'expenses.members.hint' | t }}</p>

        <form class="add-row" (submit)="$event.preventDefault(); submitNewMember()">
          <input
            type="text"
            class="input-control"
            [value]="newName()"
            [disabled]="busy()"
            (input)="newName.set(readInputValue($event))"
            [placeholder]="'expenses.members.namePlaceholder' | t"
            maxlength="60"
          />
          <button
            type="submit"
            class="btn-primary"
            [disabled]="busy() || !newName().trim()"
          >
            {{ 'expenses.members.addBtn' | t }}
          </button>
        </form>

        @if (error()) {
          <p class="error-msg">{{ error() }}</p>
        }

        <div class="member-list">
          @if (members().length === 0) {
            <p class="empty-copy">{{ 'expenses.members.empty' | t }}</p>
          } @else {
            @for (m of members(); track m.id) {
              <div class="member-row">
                <div class="left">
                  <span class="dot" [style.background]="m.avatar_color"></span>
                  @if (editingId() === m.id) {
                    <input
                      type="text"
                      class="rename-input"
                      [value]="editingName()"
                      [disabled]="busy()"
                      (input)="editingName.set(readInputValue($event))"
                      (keydown.enter)="onRenameEnter($event, m.id)"
                      maxlength="60"
                    />
                  } @else {
                    <span class="name">{{ m.name }}</span>
                    @if (m.is_default_self) {
                      <span class="self-badge">{{ 'expenses.members.selfBadge' | t }}</span>
                    }
                  }
                </div>

                <div class="actions">
                  @if (editingId() === m.id) {
                    <button
                      type="button"
                      class="icon-btn"
                      [disabled]="busy() || !editingName().trim()"
                      [attr.aria-label]="'common.save' | t"
                      (click)="saveRename(m.id)"
                    >
                      <span class="ms-icon sm" aria-hidden="true">check</span>
                    </button>
                    <button
                      type="button"
                      class="icon-btn"
                      [disabled]="busy()"
                      [attr.aria-label]="'common.cancel' | t"
                      (click)="cancelRename()"
                    >
                      <span class="ms-icon sm" aria-hidden="true">close</span>
                    </button>
                  } @else {
                    <button
                      type="button"
                      class="icon-btn"
                      [disabled]="busy()"
                      [attr.aria-label]="'common.edit' | t"
                      (click)="startRename(m)"
                    >
                      <span class="ms-icon sm" aria-hidden="true">edit</span>
                    </button>
                    @if (!m.is_default_self) {
                      <button
                        type="button"
                        class="icon-btn danger"
                        [disabled]="busy()"
                        [attr.aria-label]="'common.delete' | t"
                        (click)="deleteMember.emit(m.id)"
                      >
                        <span class="ms-icon sm" aria-hidden="true">delete</span>
                      </button>
                    }
                  }
                </div>
              </div>
            }
          }
        </div>

        <div class="modal-footer">
          @if (members().length > 1) {
            <button
              type="button"
              class="btn-primary members-done-btn"
              [disabled]="busy()"
              (click)="closed.emit()"
            >
              {{ 'expenses.members.doneWithCount' | t: { count: members().length } }}
            </button>
          } @else {
            <button
              type="button"
              class="btn-ghost members-done-btn"
              [disabled]="busy()"
              (click)="closed.emit()"
            >
              {{ 'common.close' | t }}
            </button>
          }
        </div>
      </div>
    </app-modal>
  `,
  styles: `
    .members-modal-body {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .hint {
      margin: 0;
      font-size: 0.82rem;
      color: var(--color-text-muted);
      line-height: 1.45;
    }
    .add-row {
      display: flex;
      gap: 8px;
    }
    .input-control {
      flex: 1;
      min-width: 0;
      padding: 8px 10px;
      border: 1px solid var(--color-input-border);
      border-radius: var(--radius-sm);
      background: var(--color-surface);
      color: var(--color-text-primary);
      font: inherit;
      font-size: 1rem;
    }
    .error-msg {
      margin: 0;
      padding: 8px 10px;
      border-radius: var(--radius-sm);
      background: var(--color-alert-soft);
      color: var(--color-alert);
      font-size: 0.8rem;
    }
    .member-list {
      display: flex;
      flex-direction: column;
      max-height: 240px;
      overflow-y: auto;
    }
    .empty-copy {
      margin: 8px 0;
      font-size: 0.84rem;
      color: var(--color-text-muted);
    }
    .member-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 10px 2px;
      border-bottom: 1px solid var(--color-border-soft);
    }
    .member-row:last-child {
      border-bottom: none;
    }
    .left {
      display: flex;
      align-items: center;
      gap: 8px;
      flex: 1;
      min-width: 0;
    }
    .dot {
      width: 9px;
      height: 9px;
      border-radius: 999px;
      flex-shrink: 0;
    }
    .name {
      font-size: 0.88rem;
      font-weight: 600;
      color: var(--color-text-primary);
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .self-badge {
      padding: 1px 6px;
      border-radius: var(--radius-xs);
      background: var(--color-accent-soft);
      color: var(--color-accent-ink);
      font-size: 0.7rem;
      font-weight: 600;
    }
    .rename-input {
      flex: 1;
      min-width: 0;
      padding: 4px 8px;
      border: 1px solid var(--color-primary);
      border-radius: var(--radius-sm);
      background: var(--color-surface);
      color: var(--color-text-primary);
      font: inherit;
      font-size: 1rem;
    }
    .actions {
      display: inline-flex;
      gap: 4px;
    }
    .icon-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 28px;
      height: 28px;
      border: none;
      border-radius: var(--radius-sm);
      background: transparent;
      color: var(--color-text-muted);
      cursor: pointer;
    }
    .icon-btn:hover:not(:disabled) {
      background: var(--color-surface-alt);
      color: var(--color-heading);
    }
    .icon-btn.danger:hover:not(:disabled) {
      background: var(--color-alert-soft);
      color: var(--color-alert);
    }
    .modal-footer {
      padding-top: 6px;
    }
    .members-done-btn {
      width: 100%;
      justify-content: center;
    }
    .icon-btn:focus-visible {
      outline: 2px solid var(--color-accent);
      outline-offset: 2px;
    }
    @media (min-width: 640px) {
      .input-control {
        font-size: 0.9rem;
      }
      .rename-input {
        font-size: 0.86rem;
      }
    }
  `,
})
export class TripMembersModalComponent {
  readonly open = input<boolean>(false);
  readonly members = input<readonly TripMember[]>([]);
  readonly busy = input<boolean>(false);
  readonly error = input<string | null>(null);

  readonly closed = output<void>();
  readonly addMember = output<string>();
  readonly renameMember = output<{ memberId: string; name: string }>();
  readonly deleteMember = output<string>();

  protected readonly readInputValue = readInputValue;
  protected readonly newName = signal('');
  protected readonly editingId = signal<string | null>(null);
  protected readonly editingName = signal('');

  protected submitNewMember(): void {
    const trimmed = this.newName().trim();
    if (!trimmed) {
      return;
    }
    this.addMember.emit(trimmed);
    this.newName.set('');
  }

  protected onRenameEnter(event: Event, memberId: string): void {
    if (isImeComposing(event)) {
      return;
    }
    event.preventDefault();
    this.saveRename(memberId);
  }

  protected startRename(member: TripMember): void {
    this.editingId.set(member.id);
    this.editingName.set(member.name);
  }

  protected cancelRename(): void {
    this.editingId.set(null);
    this.editingName.set('');
  }

  protected saveRename(memberId: string): void {
    const trimmed = this.editingName().trim();
    if (!trimmed) {
      return;
    }
    this.renameMember.emit({ memberId, name: trimmed });
    this.editingId.set(null);
    this.editingName.set('');
  }
}
