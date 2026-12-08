import { OverlayContainer, OverlayKeyboardDispatcher } from '@angular/cdk/overlay';
import { computed, inject, Injectable, signal } from '@angular/core';

const MODAL_BASE_Z_INDEX = 900;
const MODAL_Z_INDEX_STEP = 2;

/** Tracks open AppModalComponent instances for z-index ordering and top-most Escape handling. */
@Injectable({ providedIn: 'root' })
export class ModalStackService {
  private readonly overlayContainer = inject(OverlayContainer);
  private readonly overlayKeyboardDispatcher = inject(OverlayKeyboardDispatcher);

  private readonly stack = signal<readonly symbol[]>([]);
  private readonly handledEscapeEvents = new WeakSet<Event>();

  readonly hasOpenModal = computed(() => this.stack().length > 0);

  register(token: symbol): void {
    this.stack.update((current) => (current.includes(token) ? current : [...current, token]));
  }

  unregister(token: symbol): void {
    this.stack.update((current) =>
      current.includes(token) ? current.filter((item) => item !== token) : current,
    );
  }

  zIndexFor(token: symbol): number {
    const index = this.stack().indexOf(token);
    return index >= 0 ? MODAL_BASE_Z_INDEX + index * MODAL_Z_INDEX_STEP : MODAL_BASE_Z_INDEX;
  }

  isTopMost(token: symbol): boolean {
    const current = this.stack();
    return current.length > 0 && current[current.length - 1] === token;
  }

  wasEscapeHandled(event: Event): boolean {
    return this.handledEscapeEvents.has(event);
  }

  markEscapeHandled(event: Event): void {
    this.handledEscapeEvents.add(event);
  }

  hasActiveCdkOverlay(): boolean {
    return (
      this.overlayKeyboardDispatcher._attachedOverlays.length > 0 ||
      this.overlayContainer.getContainerElement().childElementCount > 0
    );
  }
}
