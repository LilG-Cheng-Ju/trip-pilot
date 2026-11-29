import { SystemAnnouncementPublic } from '../models/tripilot.models';

export const PERMANENT_BANNER_DISMISSED_KEY = 'tripilot:banner_dismissed_info_rev';

function resolveLocalStorage(storage?: Pick<Storage, 'getItem' | 'setItem'>): Pick<Storage, 'getItem' | 'setItem'> | null {
  if (storage) {
    return storage;
  }
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/** Read the last permanently dismissed INFO banner revision from localStorage. */
export function readPermanentDismissedRevision(
  storage?: Pick<Storage, 'getItem' | 'setItem'>,
): string | null {
  const target = resolveLocalStorage(storage);
  if (!target) {
    return null;
  }
  try {
    return target.getItem(PERMANENT_BANNER_DISMISSED_KEY);
  } catch {
    return null;
  }
}

/** Persist the dismissed INFO banner revision so reload keeps it hidden until rebroadcast. */
export function writePermanentDismissedRevision(
  revision: string,
  storage?: Pick<Storage, 'getItem' | 'setItem'>,
): void {
  const target = resolveLocalStorage(storage);
  if (!target) {
    return;
  }
  try {
    target.setItem(PERMANENT_BANNER_DISMISSED_KEY, revision);
  } catch {
    // Ignore storage quota or private-browsing failures.
  }
}

/**
 * Determine whether an active system announcement should stay hidden.
 *
 * INFO announcements stay dismissed permanently across reloads until the server
 * revision changes; WARNING and ERROR announcements only stay dismissed within the
 * current SPA session so unresolved incidents re-appear after a refresh or reopen.
 */
export function shouldHideSystemBanner(
  announcement: SystemAnnouncementPublic | null,
  permDismissedRev: string | null,
  sessionDismissedRev: string | null,
): boolean {
  if (!announcement || !announcement.message.trim()) {
    return true;
  }
  if (announcement.level === 'INFO') {
    return permDismissedRev === announcement.revision;
  }
  return sessionDismissedRev === announcement.revision;
}
