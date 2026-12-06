import { isImeComposing } from './form-events.utils';

const ENABLED_MENU_ITEMS_SELECTOR =
  '[role="menuitem"]:not([disabled]):not([aria-disabled="true"])';
const ENABLED_TAB_ITEMS_SELECTOR =
  '[role="tab"]:not([disabled]):not([aria-disabled="true"])';

function moveFocusIndex(currentIndex: number, delta: number, length: number): number {
  return (currentIndex + delta + length) % length;
}

/**
 * Handle WAI-ARIA ArrowUp/ArrowDown/Home/End navigation inside a `role="menu"` container.
 * Returns true when focus moved so callers can ignore unrelated keys.
 */
export function handleMenuKeydown(
  event: KeyboardEvent,
  menuContainer: HTMLElement | null,
): boolean {
  if (
    !menuContainer ||
    isImeComposing(event) ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey
  ) {
    return false;
  }

  const items = Array.from(
    menuContainer.querySelectorAll<HTMLElement>(ENABLED_MENU_ITEMS_SELECTOR),
  );
  if (items.length === 0) {
    return false;
  }

  const active = menuContainer.ownerDocument?.activeElement as HTMLElement | null;
  const currentIndex = active ? items.indexOf(active) : -1;

  let nextIndex: number | null = null;
  if (event.key === 'ArrowDown') {
    nextIndex = currentIndex < 0 ? 0 : moveFocusIndex(currentIndex, 1, items.length);
  } else if (event.key === 'ArrowUp') {
    nextIndex =
      currentIndex < 0
        ? items.length - 1
        : moveFocusIndex(currentIndex, -1, items.length);
  } else if (event.key === 'Home') {
    nextIndex = 0;
  } else if (event.key === 'End') {
    nextIndex = items.length - 1;
  }

  if (nextIndex === null) {
    return false;
  }

  event.preventDefault();
  items[nextIndex]?.focus();
  return true;
}

/**
 * Handle WAI-ARIA ArrowLeft/ArrowRight/Home/End navigation inside a `role="tablist"` container.
 * Returns true when focus moved across tabs.
 */
export function handleTablistKeydown(
  event: KeyboardEvent,
  tablistEl: HTMLElement | null,
  activateOnFocus = true,
): boolean {
  if (
    !tablistEl ||
    isImeComposing(event) ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey
  ) {
    return false;
  }

  const tabs = Array.from(
    tablistEl.querySelectorAll<HTMLElement>(ENABLED_TAB_ITEMS_SELECTOR),
  );
  if (tabs.length === 0) {
    return false;
  }

  const active = tablistEl.ownerDocument?.activeElement as HTMLElement | null;
  let currentIndex = active ? tabs.indexOf(active) : -1;
  if (currentIndex < 0) {
    currentIndex = tabs.findIndex((tab) => tab.getAttribute('aria-selected') === 'true');
  }

  let nextIndex: number | null = null;
  if (event.key === 'ArrowRight') {
    nextIndex = currentIndex < 0 ? 0 : moveFocusIndex(currentIndex, 1, tabs.length);
  } else if (event.key === 'ArrowLeft') {
    nextIndex =
      currentIndex < 0
        ? tabs.length - 1
        : moveFocusIndex(currentIndex, -1, tabs.length);
  } else if (event.key === 'Home') {
    nextIndex = 0;
  } else if (event.key === 'End') {
    nextIndex = tabs.length - 1;
  }

  if (nextIndex === null) {
    return false;
  }

  event.preventDefault();
  const target = tabs[nextIndex];
  if (!target) {
    return false;
  }
  target.focus();
  if (activateOnFocus) {
    target.click();
  }
  return true;
}
