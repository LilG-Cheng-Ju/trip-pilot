import { inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';

import { AnnouncementStore } from '../../state/announcement.store';
import { AuthStore } from '../../state/auth.store';
import { ChecklistStore } from '../../state/checklist.store';
import { ExpenseStore } from '../../state/expense.store';
import { ItineraryStore } from '../../state/itinerary.store';
import { StatsStore } from '../../state/stats.store';
import { TripStore } from '../../state/trip.store';
import { OfflineCacheService } from '../cache/offline-cache.service';
import { BackendWakeService } from '../network/backend-wake.service';
import { ConnectivityService } from '../network/connectivity.service';
import { AuthSessionService } from './auth-session.service';

/** Signs out of Firebase, clears local cached user data, resets connectivity/wake & SignalStores. */
@Injectable({ providedIn: 'root' })
export class SessionCleanupService {
  private readonly session = inject(AuthSessionService);
  private readonly offlineCache = inject(OfflineCacheService);
  private readonly connectivity = inject(ConnectivityService);
  private readonly backendWake = inject(BackendWakeService);
  private readonly announcementStore = inject(AnnouncementStore);
  private readonly authStore = inject(AuthStore);
  private readonly checklistStore = inject(ChecklistStore);
  private readonly tripStore = inject(TripStore);
  private readonly itineraryStore = inject(ItineraryStore);
  private readonly expenseStore = inject(ExpenseStore);
  private readonly statsStore = inject(StatsStore);
  private readonly router = inject(Router);

  async signOutAndRedirect(): Promise<void> {
    await this.session.signOut();
    this.offlineCache.clearAll();
    this.connectivity.reset();
    this.backendWake.reset();
    this.announcementStore.reset();
    this.authStore.reset();
    this.checklistStore.reset();
    this.tripStore.reset();
    this.itineraryStore.reset();
    this.expenseStore.reset();
    this.statsStore.reset();
    await this.router.navigateByUrl('/login');
  }
}
