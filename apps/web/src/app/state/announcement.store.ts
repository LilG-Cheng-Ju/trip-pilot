import { computed } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';

import {
  AdminAnnouncement,
  SystemAnnouncementPublic,
} from '../core/models/tripilot.models';
import {
  readPermanentDismissedRevision,
  shouldHideSystemBanner,
  writePermanentDismissedRevision,
} from '../core/utils/system-banner-dismissal.utils';

interface AnnouncementState {
  active: SystemAnnouncementPublic | null;
  permDismissedRev: string | null;
  sessionDismissedRev: string | null;
}

const initialState: AnnouncementState = {
  active: null,
  permDismissedRev: readPermanentDismissedRevision(),
  sessionDismissedRev: null,
};

/** Global SignalStore holding the active system broadcast banner and dismissal state. */
export const AnnouncementStore = signalStore(
  { providedIn: 'root' },
  withState(initialState),
  withComputed((store) => ({
    visibleAnnouncement: computed<SystemAnnouncementPublic | null>(() => {
      const announcement = store.active();
      if (
        shouldHideSystemBanner(
          announcement,
          store.permDismissedRev(),
          store.sessionDismissedRev(),
        )
      ) {
        return null;
      }
      return announcement;
    }),
  })),
  withMethods((store) => ({
    syncFromServer(announcement: SystemAnnouncementPublic | null): void {
      patchState(store, {
        active: announcement,
        permDismissedRev: readPermanentDismissedRevision(),
      });
    },

    syncFromAdmin(adminAnnouncement: AdminAnnouncement): void {
      if (
        !adminAnnouncement.is_active ||
        !adminAnnouncement.message.trim() ||
        !adminAnnouncement.updated_at
      ) {
        patchState(store, { active: null });
        return;
      }
      patchState(store, {
        active: {
          level: adminAnnouncement.level,
          message: adminAnnouncement.message,
          revision: adminAnnouncement.revision,
          updated_at: adminAnnouncement.updated_at,
        },
        permDismissedRev: readPermanentDismissedRevision(),
      });
    },

    dismissCurrent(): void {
      const current = store.active();
      if (!current) {
        return;
      }
      if (current.level === 'INFO') {
        writePermanentDismissedRevision(current.revision);
        patchState(store, {
          permDismissedRev: current.revision,
          sessionDismissedRev: current.revision,
        });
        return;
      }
      patchState(store, { sessionDismissedRev: current.revision });
    },

    reset(): void {
      patchState(store, {
        active: null,
        permDismissedRev: readPermanentDismissedRevision(),
        sessionDismissedRev: null,
      });
    },
  })),
);
