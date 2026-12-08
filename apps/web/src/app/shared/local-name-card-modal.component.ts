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
import { NavigationPreferenceService } from '../core/services/navigation-preference.service';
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

            @if (c.address; as address) {
              <div class="showcard-address-row">
                <p class="showcard-address">{{ address }}</p>
                <button
                  type="button"
                  class="showcard-inline-copy showcard-copy-address-btn"
                  [class.is-copied]="copiedAddress()"
                  [title]="copiedAddress() ? ('common.copied' | t) : ('localCard.copyAddress' | t)"
                  [attr.aria-label]="
                    copiedAddress() ? ('common.copied' | t) : ('localCard.copyAddress' | t)
                  "
                  (click)="copyAddress(address)"
                >
                  <span class="ms-icon sm" aria-hidden="true">
                    {{ copiedAddress() ? 'check' : 'content_copy' }}
                  </span>
                </button>
              </div>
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
              [attr.aria-label]="'localCard.copyAria' | t: { name: c.localName }"
              (click)="copyLocalName(c.localName)"
            >
              <span class="ms-icon sm" aria-hidden="true">
                {{ copiedLocalName() ? 'check' : 'content_copy' }}
              </span>
              <span>
                {{ copiedLocalName() ? ('common.copied' | t) : ('localCard.copyLocalName' | t) }}
              </span>
            </button>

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
          </footer>
        </div>
      </div>
    }
  `,
  styleUrl: './local-name-card-modal.component.css',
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
  private readonly launchNaver = this.navPref.createNaverLauncher(this.destroyRef);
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

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.clearCopyTimers();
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
    this.resetDragState();
    if (this.wasOpen) {
      this.wasOpen = false;
      this.restoreOpenerFocus();
    }
  }

  protected openNaverMap(nav: NaverMapNavigation): void {
    this.launchNaver(nav);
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
