import { CdkTrapFocus } from '@angular/cdk/a11y';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  inject,
  input,
  OnChanges,
  OnDestroy,
  output,
  signal,
  SimpleChanges,
} from '@angular/core';

import { TranslatePipe } from '../core/i18n/translate.pipe';
import { isImeComposing } from '../core/utils/form-events.utils';
import { ModalStackService } from './modal-stack.service';

let nextModalTitleId = 0;

/** Reusable modal (centered on desktop, bottom sheet on mobile) with focus trap, scroll lock, and dirty-close guard. */
@Component({
  selector: 'app-modal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CdkTrapFocus, TranslatePipe],
  host: {
    '(document:keydown.escape)': 'onEscape($event)',
  },
  template: `
    @if (open()) {
      <div
        class="modal-backdrop"
        [style.z-index]="modalZIndex()"
        role="dialog"
        aria-modal="true"
        [attr.aria-labelledby]="titleId"
        (click)="onBackdropClick($event)"
      >
        <div
          class="modal-panel"
          cdkTrapFocus
          [cdkTrapFocusAutoCapture]="true"
          (click)="$event.stopPropagation()"
        >
          <header class="modal-head">
            <h2 [id]="titleId" class="modal-title">{{ title() }}</h2>
            <button
              type="button"
              class="close-btn"
              (click)="requestClose()"
              [attr.aria-label]="'common.close' | t"
            >
              <span class="ms-icon sm" aria-hidden="true">close</span>
            </button>
          </header>
          @if (confirmingDiscard()) {
            <div class="dirty-guard-bar" role="alert">
              <p class="dirty-guard-copy">
                {{ dirtyGuardMessage() || ('modal.unsavedChangesPrompt' | t) }}
              </p>
              <div class="dirty-guard-actions">
                <button type="button" class="btn-ghost dirty-keep-btn" (click)="cancelDiscard()">
                  {{ keepEditingLabel() || ('modal.keepEditing' | t) }}
                </button>
                <button type="button" class="btn-danger dirty-discard-btn" (click)="confirmDiscard()">
                  {{ discardLabel() || ('modal.discardChanges' | t) }}
                </button>
              </div>
            </div>
          }
          <div class="modal-body">
            <ng-content />
          </div>
        </div>
      </div>
    }
  `,
  styles: `
    .modal-backdrop {
      position: fixed;
      inset: 0;
      display: flex;
      align-items: flex-end;
      justify-content: center;
      background: var(--color-scrim);
      backdrop-filter: blur(3px);
    }
    .modal-panel {
      width: 100%;
      max-width: 520px;
      max-height: 90dvh;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-lg) var(--radius-lg) 0 0;
      box-shadow: var(--shadow-float);
      overflow: hidden;
    }
    .modal-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: var(--space-4) var(--space-5);
      border-bottom: 1px solid var(--color-border);
    }
    .modal-title {
      margin: 0;
      font-size: 1.0625rem;
      font-weight: 600;
      color: var(--color-heading);
    }
    .close-btn {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 34px;
      height: 34px;
      border: 1px solid var(--color-border);
      border-radius: var(--radius-pill);
      background: var(--color-bg);
      color: var(--color-text-secondary);
      cursor: pointer;
    }
    .close-btn:focus-visible {
      outline: 2px solid var(--color-focus-ring);
      outline-offset: 2px;
    }
    .close-btn::after {
      content: '';
      position: absolute;
      inset: -4px;
    }
    .dirty-guard-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-2) var(--space-3);
      padding: var(--space-3) var(--space-5);
      background: var(--color-danger-soft);
      border-bottom: 1px solid var(--color-danger);
      color: var(--color-danger-ink);
    }
    .dirty-guard-copy {
      margin: 0;
      font-size: 0.8125rem;
      font-weight: 600;
      line-height: 1.4;
    }
    .dirty-guard-actions {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2);
      margin-left: auto;
    }
    .dirty-guard-actions .btn-ghost,
    .dirty-guard-actions .btn-danger {
      padding: 6px 12px;
      font-size: 0.78rem;
    }
    .modal-body {
      padding: var(--space-5) var(--space-5) calc(var(--space-5) + env(safe-area-inset-bottom, 0px));
      overflow-y: auto;
      overscroll-behavior: contain;
    }
    @media (min-width: 640px) {
      .modal-backdrop {
        align-items: center;
        padding: var(--space-4);
      }
      .modal-panel {
        border-radius: var(--radius-lg);
      }
      .modal-body {
        padding: var(--space-5);
      }
    }
  `,
})
export class AppModalComponent implements OnChanges, OnDestroy {
  readonly open = input(false);
  readonly title = input('');
  /** Disable while the sheet holds unsaved work so a stray tap outside cannot discard it. */
  readonly closeOnBackdrop = input(true);
  readonly closeOnEscape = input(true);
  /** Prompt for inline discard confirmation before closing when unsaved changes exist. */
  readonly dirty = input(false);
  readonly dirtyGuardMessage = input('');
  readonly discardLabel = input('');
  readonly keepEditingLabel = input('');
  readonly closed = output<void>();

  protected readonly titleId = `app-modal-title-${++nextModalTitleId}`;
  protected readonly confirmingDiscard = signal(false);

  private readonly document = inject(DOCUMENT);
  private readonly modalStack = inject(ModalStackService);
  private readonly stackToken = Symbol('app-modal');
  protected readonly modalZIndex = computed(() => this.modalStack.zIndexFor(this.stackToken));
  private openerElement: HTMLElement | null = null;
  private wasOpen = false;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['dirty'] && !this.dirty()) {
      this.confirmingDiscard.set(false);
    }
    if (!changes['open']) {
      return;
    }
    const isOpen = this.open();
    if (isOpen && !this.wasOpen) {
      // Capture before @if renders .modal-panel and CdkTrapFocus moves focus inside.
      const active = this.document.activeElement;
      this.openerElement = active instanceof HTMLElement ? active : null;
      this.confirmingDiscard.set(false);
      this.wasOpen = true;
      this.modalStack.register(this.stackToken);
    } else if (!isOpen && this.wasOpen) {
      this.confirmingDiscard.set(false);
      this.wasOpen = false;
      this.modalStack.unregister(this.stackToken);
      this.restoreOpenerFocus();
    }
  }

  ngOnDestroy(): void {
    this.modalStack.unregister(this.stackToken);
    if (this.wasOpen) {
      this.wasOpen = false;
      this.restoreOpenerFocus();
    }
  }

  requestClose(): void {
    if (!this.open()) {
      return;
    }
    if (this.dirty()) {
      this.confirmingDiscard.set(true);
      return;
    }
    this.confirmingDiscard.set(false);
    this.closed.emit();
  }

  protected confirmDiscard(): void {
    this.confirmingDiscard.set(false);
    this.closed.emit();
  }

  protected cancelDiscard(): void {
    this.confirmingDiscard.set(false);
  }

  protected onEscape(event: Event): void {
    if (!this.open() || event.defaultPrevented || isImeComposing(event)) {
      return;
    }
    if (!this.modalStack.isTopMost(this.stackToken) || this.modalStack.wasEscapeHandled(event)) {
      return;
    }
    if (this.confirmingDiscard()) {
      this.modalStack.markEscapeHandled(event);
      this.confirmingDiscard.set(false);
      return;
    }
    if (!this.closeOnEscape() || this.modalStack.hasActiveCdkOverlay()) {
      return;
    }
    this.modalStack.markEscapeHandled(event);
    this.requestClose();
  }

  protected onBackdropClick(event: MouseEvent): void {
    if (this.closeOnBackdrop() && event.target === event.currentTarget) {
      this.requestClose();
    }
  }

  private restoreOpenerFocus(): void {
    const opener = this.openerElement;
    this.openerElement = null;
    if (opener && opener.isConnected) {
      opener.focus();
    }
  }
}
