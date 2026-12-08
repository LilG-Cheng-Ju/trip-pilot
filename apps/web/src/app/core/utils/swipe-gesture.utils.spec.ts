import {
  evaluateHorizontalSwipe,
  isWithinViewportEdgeGuard,
  resolveAdjacentDayIndex,
  shouldIgnoreSwipeStartTarget,
} from './swipe-gesture.utils';

describe('swipe-gesture.utils', () => {
  describe('isWithinViewportEdgeGuard', () => {
    it('guards within 28px of left and right viewport edges', () => {
      expect(isWithinViewportEdgeGuard(0, 390)).toBe(true);
      expect(isWithinViewportEdgeGuard(27.9, 390)).toBe(true);
      expect(isWithinViewportEdgeGuard(28, 390)).toBe(false);
      expect(isWithinViewportEdgeGuard(362, 390)).toBe(false);
      expect(isWithinViewportEdgeGuard(362.1, 390)).toBe(true);
    });
  });

  describe('shouldIgnoreSwipeStartTarget', () => {
    it('ignores null or non-Element targets and interactive controls or drag elements', () => {
      expect(shouldIgnoreSwipeStartTarget(null, null)).toBe(true);

      const container = document.createElement('div');
      const input = document.createElement('input');
      const textarea = document.createElement('textarea');
      const select = document.createElement('select');
      const noSwipeBtn = document.createElement('button');
      noSwipeBtn.setAttribute('data-no-swipe', '');
      const handle = document.createElement('span');
      handle.setAttribute('cdkDragHandle', '');
      const draggingCard = document.createElement('div');
      draggingCard.className = 'slot-group cdk-drag-dragging';
      const innerSpan = document.createElement('span');
      draggingCard.appendChild(innerSpan);
      const dayStrip = document.createElement('div');
      dayStrip.className = 'day-strip';
      const dayChip = document.createElement('button');
      dayStrip.appendChild(dayChip);

      container.append(input, textarea, select, noSwipeBtn, handle, draggingCard, dayStrip);

      expect(shouldIgnoreSwipeStartTarget(input, container)).toBe(true);
      expect(shouldIgnoreSwipeStartTarget(textarea, container)).toBe(true);
      expect(shouldIgnoreSwipeStartTarget(select, container)).toBe(true);
      expect(shouldIgnoreSwipeStartTarget(noSwipeBtn, container)).toBe(true);
      expect(shouldIgnoreSwipeStartTarget(handle, container)).toBe(true);
      expect(shouldIgnoreSwipeStartTarget(innerSpan, container)).toBe(true);
      expect(shouldIgnoreSwipeStartTarget(dayChip, container)).toBe(true);
    });

    it('ignores horizontally scrollable child containers while allowing normal card content', () => {
      const boundary = document.createElement('div');
      const scroller = document.createElement('div');
      scroller.style.overflowX = 'auto';
      Object.defineProperty(scroller, 'scrollWidth', { value: 400 });
      Object.defineProperty(scroller, 'clientWidth', { value: 200 });
      const scrollerChild = document.createElement('span');
      scroller.appendChild(scrollerChild);

      const card = document.createElement('article');
      const title = document.createElement('h4');
      card.appendChild(title);

      boundary.append(scroller, card);
      document.body.appendChild(boundary);

      try {
        expect(shouldIgnoreSwipeStartTarget(scrollerChild, boundary)).toBe(true);
        expect(shouldIgnoreSwipeStartTarget(title, boundary)).toBe(false);
      } finally {
        boundary.remove();
      }
    });
  });

  describe('evaluateHorizontalSwipe', () => {
    it('recognizes horizontal left (+1) and right (-1) swipes meeting threshold and axis lock', () => {
      expect(
        evaluateHorizontalSwipe({ startX: 220, startY: 300, endX: 140, endY: 315 }),
      ).toBe(1);
      expect(
        evaluateHorizontalSwipe({ startX: 120, startY: 300, endX: 200, endY: 290 }),
      ).toBe(-1);
    });

    it('rejects short swipes and diagonal/vertical scrolls below 1.8 axis ratio', () => {
      expect(
        evaluateHorizontalSwipe({ startX: 200, startY: 300, endX: 150, endY: 300 }),
      ).toBe(0);
      expect(
        evaluateHorizontalSwipe({ startX: 200, startY: 300, endX: 120, endY: 360 }),
      ).toBe(0);
      expect(
        evaluateHorizontalSwipe({ startX: 200, startY: 300, endX: 195, endY: 150 }),
      ).toBe(0);
    });
  });

  describe('resolveAdjacentDayIndex', () => {
    const days = [{ day_index: 1 }, { day_index: 2 }, { day_index: 3 }];

    it('returns adjacent day index and null at boundaries without wrapping', () => {
      expect(resolveAdjacentDayIndex(days, 1, -1)).toBeNull();
      expect(resolveAdjacentDayIndex(days, 1, 1)).toBe(2);
      expect(resolveAdjacentDayIndex(days, 2, -1)).toBe(1);
      expect(resolveAdjacentDayIndex(days, 2, 1)).toBe(3);
      expect(resolveAdjacentDayIndex(days, 3, 1)).toBeNull();
    });
  });
});
