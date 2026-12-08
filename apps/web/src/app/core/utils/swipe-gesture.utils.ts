import { TripDay } from '../models/tripilot.models';

export const SWIPE_EDGE_GUARD_PX = 28;
export const SWIPE_MIN_DX_PX = 56;
export const SWIPE_AXIS_LOCK_RATIO = 1.8;
export const SWIPE_VERTICAL_ABORT_PX = 24;

const INTERACTIVE_OR_NO_SWIPE_SELECTOR = [
  'input',
  'textarea',
  'select',
  '[contenteditable="true"]',
  'button[data-no-swipe]',
  '[data-no-swipe]',
  '[cdkDragHandle]',
  '.cdk-drag-dragging',
  '.day-strip',
  '.plan-pills',
  '.choice-pills',
].join(', ');

/** Ignore swipes starting close to left/right screen edges so browser back/forward gestures win. */
export function isWithinViewportEdgeGuard(
  clientX: number,
  viewportWidth: number,
  edgeGuardPx: number = SWIPE_EDGE_GUARD_PX,
): boolean {
  if (!Number.isFinite(clientX) || !Number.isFinite(viewportWidth) || viewportWidth <= 0) {
    return true;
  }
  return clientX < edgeGuardPx || clientX > viewportWidth - edgeGuardPx;
}

/** Return true when a touch target sits inside a form control, drag handle, or horizontal scroller. */
export function shouldIgnoreSwipeStartTarget(
  target: EventTarget | null,
  boundaryEl: HTMLElement | null,
): boolean {
  if (!(target instanceof Element)) {
    return true;
  }
  if (target.closest(INTERACTIVE_OR_NO_SWIPE_SELECTOR) !== null) {
    return true;
  }

  let cursor: HTMLElement | null =
    target instanceof HTMLElement ? target : target.parentElement;
  while (cursor && cursor !== boundaryEl) {
    if (cursor.scrollWidth > cursor.clientWidth + 1) {
      const overflowX =
        typeof getComputedStyle === 'function' ? getComputedStyle(cursor).overflowX : '';
      if (overflowX === 'auto' || overflowX === 'scroll' || overflowX === 'overlay') {
        return true;
      }
    }
    cursor = cursor.parentElement;
  }
  return false;
}

export interface HorizontalSwipeEvaluationParams {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  maxAbsDy?: number;
  minDxPx?: number;
  axisRatio?: number;
}

/** Abort a horizontal day swipe early once vertical scroll intent clearly dominates. */
export function shouldAbortHorizontalSwipe(
  startX: number,
  startY: number,
  currentX: number,
  currentY: number,
  verticalAbortPx: number = SWIPE_VERTICAL_ABORT_PX,
): boolean {
  if (
    !Number.isFinite(startX) ||
    !Number.isFinite(startY) ||
    !Number.isFinite(currentX) ||
    !Number.isFinite(currentY) ||
    !Number.isFinite(verticalAbortPx)
  ) {
    return true;
  }
  const absDx = Math.abs(currentX - startX);
  const absDy = Math.abs(currentY - startY);
  return absDy >= verticalAbortPx && absDy > absDx;
}

/** Evaluate a finished touch gesture: 1 = swipe left (next day), -1 = swipe right (prev day), 0 = none. */
export function evaluateHorizontalSwipe(
  params: HorizontalSwipeEvaluationParams,
): -1 | 0 | 1 {
  const minDxPx = params.minDxPx ?? SWIPE_MIN_DX_PX;
  const axisRatio = params.axisRatio ?? SWIPE_AXIS_LOCK_RATIO;
  if (
    !Number.isFinite(params.startX) ||
    !Number.isFinite(params.startY) ||
    !Number.isFinite(params.endX) ||
    !Number.isFinite(params.endY) ||
    !Number.isFinite(minDxPx) ||
    !Number.isFinite(axisRatio)
  ) {
    return 0;
  }
  const dx = params.endX - params.startX;
  const dy = params.endY - params.startY;
  const absDx = Math.abs(dx);
  const absDy = Math.abs(dy);
  const trackedMaxDy =
    params.maxAbsDy !== undefined && Number.isFinite(params.maxAbsDy)
      ? Math.max(0, params.maxAbsDy)
      : 0;
  const effectiveAbsDy = Math.max(absDy, trackedMaxDy);

  if (absDx < minDxPx || absDx < effectiveAbsDy * axisRatio) {
    return 0;
  }
  return dx < 0 ? 1 : -1;
}

/** Return the next or previous day_index without wrapping past the first or last day. */
export function resolveAdjacentDayIndex(
  days: readonly Pick<TripDay, 'day_index'>[],
  currentDayIndex: number,
  delta: -1 | 1,
): number | null {
  const currentPos = days.findIndex((day) => day.day_index === currentDayIndex);
  if (currentPos < 0) {
    return null;
  }
  const target = days[currentPos + delta];
  return target ? target.day_index : null;
}
