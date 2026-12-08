import { CdkTrapFocus } from '@angular/cdk/a11y';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  effect,
  inject,
  input,
  OnDestroy,
  output,
  signal,
  untracked,
  WritableSignal,
} from '@angular/core';

import { COPY_FEEDBACK_DURATION_MS } from '../core/constants/app-limits';
import { TranslatePipe } from '../core/i18n/translate.pipe';
import {
  NAVER_MAP_OPENER,
  NavigationPreferenceService,
} from '../core/services/navigation-preference.service';
import { isImeComposing } from '../core/utils/form-events.utils';
import { LocalNameCardData, NaverMapNavigation } from '../core/utils/travel-format.utils';
import { ModalStackService } from './modal-stack.service';

let nextShowcardTitleId = 0;
const HTTP_URL_RE = /^https?:\/\//i;
const SWIPE_CLOSE_THRESHOLD_PX = 84;
const DESKTOP_BREAKPOINT_PX = 640;

/**
 * Editorial light-paper address card (mobile bottom sheet with swipe-to-dismiss,
 * desktop centered modal) displaying a stop's local name, address, and booking code.
 */
@Component({
  selector: 'app-local-name-card-modal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CdkTrapFocus, TranslatePipe],
  host: {
    '(document:keydown.escape)': 'onEscape($event)',
  },
  template: `
    @if (card(); as c) {
      <div
        class="showcard-backdrop modal-backdrop"
        [style.z-index]="modalZIndex()"
        role="dialog"
        aria-modal="true"
        [attr.aria-labelledby]="titleId"
        (click)="onBackdropClick($event)"
      >
        <div
          class="showcard-panel"
          [class.dragging]="isDragging()"
          [style.transform]="dragOffsetY() > 0 ? 'translateY(' + dragOffsetY() + 'px)' : null"
          cdkTrapFocus
          [cdkTrapFocusAutoCapture]="true"
          (click)="$event.stopPropagation()"
        >
          <header
            class="showcard-head"
            (pointerdown)="onHeadPointerDown($event)"
            (pointermove)="onHeadPointerMove($event)"
            (pointerup)="onHeadPointerEnd($event)"
            (pointercancel)="onHeadPointerEnd($event)"
          >
            <span class="showcard-handle" aria-hidden="true"></span>
            <p class="showcard-orig-title">{{ c.title }}</p>
            <button
              type="button"
              class="showcard-close-btn"
              (click)="close()"
              [attr.aria-label]="'common.close' | t"
            >
              <span class="ms-icon sm" aria-hidden="true">close</span>
            </button>
          </header>

          <div class="showcard-body">
            <h2 [id]="titleId" class="showcard-local-name">{{ c.localName }}</h2>

            @if (c.address) {
              <p class="showcard-address">{{ c.address }}</p>
            }

            @if (c.confirmationCode; as code) {
              <div class="showcard-code-row">
                <span class="showcard-code-label">
                  {{
                    (c.confirmationKind === 'bookingRef'
                      ? 'detail.bookingRef'
                      : 'detail.confirmation'
                    ) | t
                  }}
                </span>
                <strong class="showcard-code-value font-mono">{{ code }}</strong>
              </div>
            }
          </div>

          <footer class="showcard-footer">
            <button
              type="button"
              class="showcard-btn showcard-btn--primary showcard-copy-name-btn"
              [class.is-copied]="copiedLocalName()"
              (click)="copyLocalName(c.localName)"
            >
              <span class="ms-icon sm" aria-hidden="true">
                {{ copiedLocalName() ? 'check' : 'content_copy' }}
              </span>
              <span>
                {{ copiedLocalName() ? ('common.copied' | t) : ('localCard.copyLocalName' | t) }}
              </span>
            </button>

            @if (c.address || activeNaverNavigation() || safeGoogleMapsUrl()) {
              <div class="showcard-secondary-row">
                @if (c.address; as address) {
                  <button
                    type="button"
                    class="showcard-btn showcard-btn--quiet showcard-copy-address-btn"
                    [class.is-copied]="copiedAddress()"
                    (click)="copyAddress(address)"
                  >
                    <span class="ms-icon sm" aria-hidden="true">
                      {{ copiedAddress() ? 'check' : 'content_copy' }}
                    </span>
                    <span>
                      {{ copiedAddress() ? ('common.copied' | t) : ('localCard.copyAddress' | t) }}
                    </span>
                  </button>
                }

                @if (activeNaverNavigation(); as naverNav) {
                  <button
                    type="button"
                    class="showcard-btn showcard-btn--quiet showcard-maps-link"
                    [title]="'common.navigateNaver' | t"
                    [attr.aria-label]="'common.navigateNaver' | t"
                    (click)="openNaverMap(naverNav)"
                  >
                    <span class="ms-icon sm" aria-hidden="true">near_me</span>
                    <span>{{ 'localCard.openMap' | t }}</span>
                  </button>
                } @else if (safeGoogleMapsUrl(); as url) {
                  <a
                    class="showcard-btn showcard-btn--quiet showcard-maps-link"
                    [href]="url"
                    target="_blank"
                    rel="noopener noreferrer"
                    [title]="'common.openInGoogleMaps' | t"
                    [attr.aria-label]="'common.openInGoogleMaps' | t"
                  >
                    <span class="ms-icon sm" aria-hidden="true">map</span>
                    <span>{{ 'localCard.openMap' | t }}</span>
                  </a>
                }
              </div>
            }
          </footer>
        </div>
      </div>
    }
  `,
  styles: `
    .showcard-backdrop {
      position: fixed;
      inset: 0;
      display: flex;
      align-items: flex-end;
      justify-content: center;
      padding: 0;
      background: var(--color-scrim);
      backdrop-filter: blur(3px);
    }

    .showcard-panel {
      color-scheme: light;
      position: relative;
      width: 100%;
      max-width: none;
      max-height: 88dvh;
      height: auto;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      background-color: var(--color-showcard-bg);
      color: var(--color-showcard-ink);
      border: 1px solid var(--color-showcard-border);
      border-radius: var(--radius-lg) var(--radius-lg) 0 0;
      box-shadow: var(--shadow-float);
      overflow: hidden;
      transition: transform 200ms cubic-bezier(0.2, 0, 0, 1);
      will-change: transform;
    }

    .showcard-panel.dragging {
      transition: none;
    }

    .showcard-head {
      position: relative;
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: var(--space-3);
      padding: calc(var(--space-3) + 6px) var(--space-5) 0;
      flex-shrink: 0;
      touch-action: none;
      user-select: none;
      cursor: grab;
    }

    .showcard-head:active {
      cursor: grabbing;
    }

    .showcard-handle {
      position: absolute;
      top: 7px;
      left: 50%;
      transform: translateX(-50%);
      width: 36px;
      height: 4px;
      border-radius: var(--radius-pill);
      background-color: var(--color-showcard-border-strong);
    }

    .showcard-orig-title {
      margin: 5px 0 0;
      min-width: 0;
      flex: 1;
      font-size: 0.875rem;
      font-weight: 500;
      line-height: 1.4;
      color: var(--color-showcard-ink-secondary);
      overflow-wrap: break-word;
    }

    .showcard-close-btn {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 34px;
      height: 34px;
      padding: 0;
      border: 1px solid var(--color-showcard-border);
      border-radius: var(--radius-pill);
      background-color: var(--color-showcard-surface);
      color: var(--color-showcard-ink-secondary);
      cursor: pointer;
      flex-shrink: 0;
      transition: background-color 140ms ease, color 140ms ease;
      -webkit-tap-highlight-color: transparent;
    }

    .showcard-close-btn::after {
      content: '';
      position: absolute;
      inset: -5px;
    }

    @media (hover: hover) {
      .showcard-close-btn:hover {
        background-color: var(--color-showcard-hover);
        color: var(--color-showcard-ink);
      }
    }

    .showcard-body {
      flex: 1;
      min-height: 0;
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      padding: var(--space-3) var(--space-5) var(--space-5);
      overflow-y: auto;
      overscroll-behavior: contain;
    }

    .showcard-local-name {
      margin: 0;
      font-size: clamp(1.9rem, 8vw, 2.75rem);
      line-height: 1.2;
      word-break: keep-all;
      overflow-wrap: break-word;
      text-wrap: balance;
      font-weight: 600;
      letter-spacing: -0.02em;
      color: var(--color-showcard-ink);
    }

    .showcard-address {
      margin: 0;
      font-size: 0.95rem;
      line-height: 1.55;
      color: var(--color-showcard-ink-secondary);
      word-break: keep-all;
      overflow-wrap: break-word;
    }

    .showcard-code-row {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: var(--space-1) var(--space-3);
      margin-top: var(--space-2);
      padding-top: var(--space-3);
      border-top: 1px solid var(--color-showcard-border);
    }

    .showcard-code-label {
      font-size: 0.8rem;
      font-weight: 500;
      color: var(--color-showcard-ink-muted);
    }

    .showcard-code-value {
      font-size: 1.2rem;
      font-weight: 600;
      letter-spacing: 0.04em;
      color: var(--color-showcard-ink);
      word-break: break-all;
      user-select: all;
    }

    .showcard-footer {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      padding: var(--space-3) var(--space-4) calc(var(--space-4) + env(safe-area-inset-bottom, 0px));
      border-top: 1px solid var(--color-showcard-border);
      background-color: var(--color-showcard-surface);
      flex-shrink: 0;
    }

    .showcard-secondary-row {
      display: grid;
      grid-auto-flow: column;
      grid-auto-columns: minmax(0, 1fr);
      gap: var(--space-2);
    }

    .showcard-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      min-height: 44px;
      padding: 9px 14px;
      border-radius: var(--radius-sm);
      font: inherit;
      font-size: 0.85rem;
      font-weight: 600;
      line-height: 1.2;
      text-decoration: none;
      white-space: nowrap;
      cursor: pointer;
      transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
      -webkit-tap-highlight-color: transparent;
    }

    .showcard-btn--primary {
      width: 100%;
      border: 1px solid var(--color-showcard-btn-bg);
      background-color: var(--color-showcard-btn-bg);
      color: var(--color-showcard-btn-fg);
    }

    @media (hover: hover) {
      .showcard-btn--primary:hover:not(.is-copied) {
        border-color: var(--color-showcard-btn-hover);
        background-color: var(--color-showcard-btn-hover);
      }
    }

    .showcard-btn--quiet {
      border: 1px solid var(--color-showcard-border-strong);
      background-color: var(--color-showcard-bg);
      color: var(--color-showcard-ink);
    }

    @media (hover: hover) {
      .showcard-btn--quiet:hover:not(.is-copied) {
        background-color: var(--color-showcard-hover);
      }
    }

    .showcard-btn.is-copied {
      border-color: var(--color-showcard-accent-ink);
      background-color: var(--color-showcard-accent-bg);
      color: var(--color-showcard-accent-ink);
    }

    .showcard-close-btn:focus-visible,
    .showcard-btn:focus-visible {
      outline: 2px solid var(--color-showcard-focus);
      outline-offset: 2px;
    }

    @media (min-width: 640px) {
      .showcard-backdrop {
        align-items: center;
        padding: var(--space-4);
      }

      .showcard-panel {
        max-width: 520px;
        max-height: 85dvh;
        border-radius: var(--radius-lg);
      }

      .showcard-head {
        padding: var(--space-4) var(--space-5) 0;
        touch-action: auto;
        cursor: default;
      }

      .showcard-head:active {
        cursor: default;
      }

      .showcard-handle {
        display: none;
      }

      .showcard-body {
        padding: var(--space-3) var(--space-5) var(--space-5);
      }

      .showcard-local-name {
        font-size: clamp(1.75rem, 3vw, 2.25rem);
      }

      .showcard-footer {
        flex-direction: row;
        align-items: center;
        flex-wrap: wrap;
        padding: var(--space-3) var(--space-5);
      }

      .showcard-btn--primary {
        width: auto;
      }

      .showcard-secondary-row {
        display: inline-flex;
        flex-wrap: wrap;
        gap: var(--space-2);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .showcard-panel,
      .showcard-close-btn,
      .showcard-btn {
        transition: none;
      }
    }
  `,
})
export class LocalNameCardModalComponent implements OnDestroy {
  readonly card = input<LocalNameCardData | null>(null);
  readonly closed = output<void>();

  protected readonly titleId = `local-card-title-${++nextShowcardTitleId}`;
  protected readonly copiedLocalName = signal(false);
  protected readonly copiedAddress = signal(false);
  protected readonly dragOffsetY = signal(0);
  protected readonly isDragging = signal(false);

  private readonly document = inject(DOCUMENT);
  private readonly modalStack = inject(ModalStackService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly navPref = inject(NavigationPreferenceService);
  private readonly openNaver = inject(NAVER_MAP_OPENER);
  private readonly stackToken = Symbol('local-name-card-modal');
  protected readonly modalZIndex = computed(() => this.modalStack.zIndexFor(this.stackToken));

  protected readonly activeNaverNavigation = computed<NaverMapNavigation | null>(() =>
    this.navPref.useLocalMapApp() ? (this.card()?.naverNavigation ?? null) : null,
  );

  protected readonly safeGoogleMapsUrl = computed<string | null>(() => {
    const raw = this.card()?.googleMapsUrl?.trim();
    return raw && HTTP_URL_RE.test(raw) ? raw : null;
  });

  private openerElement: HTMLElement | null = null;
  private wasOpen = false;
  private activePointerId: number | null = null;
  private dragStartY = 0;
  private localNameTimer: ReturnType<typeof setTimeout> | null = null;
  private addressTimer: ReturnType<typeof setTimeout> | null = null;
  private cancelNaverFallback: (() => void) | null = null;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.clearCopyTimers();
      this.cancelNaverFallback?.();
      this.cancelNaverFallback = null;
    });

    effect(() => {
      const current = this.card();
      untracked(() => {
        if (current && !this.wasOpen) {
          // Capture opener before @if renders .showcard-panel and CdkTrapFocus captures focus.
          const active = this.document.activeElement;
          this.openerElement = active instanceof HTMLElement ? active : null;
          this.wasOpen = true;
          this.modalStack.register(this.stackToken);
          this.resetDragState();
          this.resetCopiedStates();
        } else if (!current && this.wasOpen) {
          this.wasOpen = false;
          this.modalStack.unregister(this.stackToken);
          this.resetDragState();
          this.resetCopiedStates();
          this.restoreOpenerFocus();
        } else if (current && this.wasOpen) {
          this.resetCopiedStates();
        }
      });
    });
  }

  ngOnDestroy(): void {
    this.modalStack.unregister(this.stackToken);
    this.clearCopyTimers();
    this.cancelNaverFallback?.();
    this.cancelNaverFallback = null;
    this.resetDragState();
    if (this.wasOpen) {
      this.wasOpen = false;
      this.restoreOpenerFocus();
    }
  }

  protected openNaverMap(nav: NaverMapNavigation): void {
    this.cancelNaverFallback?.();
    this.cancelNaverFallback = this.openNaver(nav);
  }

  protected close(): void {
    if (!this.card()) {
      return;
    }
    this.resetDragState();
    this.closed.emit();
  }

  protected onEscape(event: Event): void {
    if (!this.card() || event.defaultPrevented || isImeComposing(event)) {
      return;
    }
    if (!this.modalStack.isTopMost(this.stackToken) || this.modalStack.wasEscapeHandled(event)) {
      return;
    }
    if (this.modalStack.hasActiveCdkOverlay()) {
      return;
    }
    this.modalStack.markEscapeHandled(event);
    this.close();
  }

  protected onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.close();
    }
  }

  protected onHeadPointerDown(event: PointerEvent): void {
    const width = this.document.defaultView?.innerWidth ?? 0;
    if (width >= DESKTOP_BREAKPOINT_PX) {
      return;
    }
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }
    if ((event.target as HTMLElement | null)?.closest('button')) {
      return;
    }
    this.activePointerId = event.pointerId;
    this.dragStartY = event.clientY;
    this.isDragging.set(true);
    this.dragOffsetY.set(0);
    (event.currentTarget as HTMLElement | null)?.setPointerCapture?.(event.pointerId);
  }

  protected onHeadPointerMove(event: PointerEvent): void {
    if (!this.isDragging() || event.pointerId !== this.activePointerId) {
      return;
    }
    this.dragOffsetY.set(Math.max(0, event.clientY - this.dragStartY));
  }

  protected onHeadPointerEnd(event: PointerEvent): void {
    if (!this.isDragging() || event.pointerId !== this.activePointerId) {
      return;
    }
    (event.currentTarget as HTMLElement | null)?.releasePointerCapture?.(event.pointerId);
    const pulled = this.dragOffsetY();
    this.resetDragState();
    if (pulled >= SWIPE_CLOSE_THRESHOLD_PX) {
      this.close();
    }
  }

  protected copyLocalName(text: string): void {
    void this.copyText(text, this.copiedLocalName, 'name');
  }

  protected copyAddress(text: string): void {
    void this.copyText(text, this.copiedAddress, 'address');
  }

  private async copyText(
    text: string,
    flag: WritableSignal<boolean>,
    which: 'name' | 'address',
  ): Promise<void> {
    const clipboard =
      this.document.defaultView?.navigator?.clipboard ??
      (typeof navigator !== 'undefined' ? navigator.clipboard : undefined);
    if (!clipboard?.writeText) {
      return;
    }
    try {
      await clipboard.writeText(text);
    } catch {
      return;
    }
    flag.set(true);
    this.clearTimer(which);
    const timer = setTimeout(() => {
      flag.set(false);
      if (which === 'name') {
        this.localNameTimer = null;
      } else {
        this.addressTimer = null;
      }
    }, COPY_FEEDBACK_DURATION_MS);
    if (which === 'name') {
      this.localNameTimer = timer;
    } else {
      this.addressTimer = timer;
    }
  }

  private resetDragState(): void {
    this.activePointerId = null;
    this.dragStartY = 0;
    this.isDragging.set(false);
    this.dragOffsetY.set(0);
  }

  private resetCopiedStates(): void {
    this.clearCopyTimers();
    this.copiedLocalName.set(false);
    this.copiedAddress.set(false);
  }

  private clearTimer(which: 'name' | 'address'): void {
    if (which === 'name' && this.localNameTimer !== null) {
      clearTimeout(this.localNameTimer);
      this.localNameTimer = null;
    } else if (which === 'address' && this.addressTimer !== null) {
      clearTimeout(this.addressTimer);
      this.addressTimer = null;
    }
  }

  private clearCopyTimers(): void {
    this.clearTimer('name');
    this.clearTimer('address');
  }

  private restoreOpenerFocus(): void {
    const opener = this.openerElement;
    this.openerElement = null;
    if (opener && opener.isConnected) {
      opener.focus();
    }
  }
}
