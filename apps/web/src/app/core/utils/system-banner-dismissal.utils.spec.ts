import { SystemAnnouncementPublic } from '../models/tripilot.models';
import {
  PERMANENT_BANNER_DISMISSED_KEY,
  readPermanentDismissedRevision,
  shouldHideSystemBanner,
  writePermanentDismissedRevision,
} from './system-banner-dismissal.utils';

function makeAnnouncement(
  overrides: Partial<SystemAnnouncementPublic> = {},
): SystemAnnouncementPublic {
  return {
    level: 'INFO',
    message: 'New group expense splitting is live!',
    revision: 'rev-1',
    updated_at: '2026-11-29T07:00:00Z',
    ...overrides,
  };
}

describe('system-banner-dismissal utils', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('hides INFO banner only when permanent dismissed revision matches current revision', () => {
    const info = makeAnnouncement({ level: 'INFO', revision: 'rev-1' });
    expect(shouldHideSystemBanner(info, null, null)).toBe(false);
    expect(shouldHideSystemBanner(info, 'rev-1', null)).toBe(true);
    // Rotating revision after rebroadcast resurfaces the banner immediately.
    expect(shouldHideSystemBanner({ ...info, revision: 'rev-2' }, 'rev-1', null)).toBe(false);
  });

  it('ignores localStorage for WARNING and ERROR so refresh/reopen always re-alerts', () => {
    const warning = makeAnnouncement({ level: 'WARNING', revision: 'rev-w' });
    const error = makeAnnouncement({ level: 'ERROR', revision: 'rev-e' });

    expect(shouldHideSystemBanner(warning, 'rev-w', null)).toBe(false);
    expect(shouldHideSystemBanner(error, 'rev-e', null)).toBe(false);

    // Dismissing within the same SPA session hides it until next reload.
    expect(shouldHideSystemBanner(warning, null, 'rev-w')).toBe(true);
    expect(shouldHideSystemBanner(error, null, 'rev-e')).toBe(true);
  });

  it('reads and writes permanent dismissal revision safely in localStorage', () => {
    expect(readPermanentDismissedRevision()).toBeNull();
    writePermanentDismissedRevision('rev-99');
    expect(localStorage.getItem(PERMANENT_BANNER_DISMISSED_KEY)).toBe('rev-99');
    expect(readPermanentDismissedRevision()).toBe('rev-99');
  });
});
