import { CdkConnectedOverlay, CdkOverlayOrigin } from '@angular/cdk/overlay';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  NavigationEnd,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { filter, map } from 'rxjs';

import { AuthSessionService } from './core/auth/auth-session.service';
import { isPublicOrAuthGateUrl } from './core/auth/return-url.utils';
import { SessionCleanupService } from './core/auth/session-cleanup.service';
import { APP_VERSION, IS_BETA } from './core/config/app-version';
import { LATEST_RELEASE_NOTE } from './core/config/latest-release.generated';
import { ReleaseNoteEntry } from './core/config/release-notes.generated';
import { I18nService } from './core/i18n/i18n.service';
import { TranslatePipe } from './core/i18n/translate.pipe';
import { BackendWakeService } from './core/network/backend-wake.service';
import { ConnectivityService } from './core/network/connectivity.service';
import { PwaUpdateService } from './core/pwa/pwa-update.service';
import { ThemePreference, ThemeService } from './core/services/theme.service';
import { handleMenuKeydown } from './core/utils/keyboard-nav.utils';
import {
  injectMenuCloseScrollStrategy,
  isClickInsideElement,
  MENU_OVERLAY_POSITIONS,
} from './core/utils/overlay-positions';
import { AppBackendWakeOverlayComponent } from './shared/backend-wake-overlay.component';
import { AppConnectivityPillComponent } from './shared/connectivity-pill.component';
import { MobileBottomNavComponent } from './shared/mobile-bottom-nav.component';
import { AppReleaseNotesModalComponent } from './shared/release-notes-modal.component';
import { AppSystemBannerComponent } from './shared/system-banner.component';
import { AppUpdateToastComponent } from './shared/update-toast.component';
import { AnnouncementStore } from './state/announcement.store';
import { AuthStore } from './state/auth.store';

const LAST_SEEN_VERSION_KEY = 'tripilot:last_seen_version';

function readLastSeenVersion(): string | null {
  try {
    return typeof localStorage !== 'undefined'
      ? localStorage.getItem(LAST_SEEN_VERSION_KEY)
      : null;
  } catch {
    return null;
  }
}

function writeLastSeenVersion(version: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LAST_SEEN_VERSION_KEY, version);
    }
  } catch {
    // Ignore storage quota / private-browsing failures.
  }
}

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AppBackendWakeOverlayComponent,
    AppConnectivityPillComponent,
    AppReleaseNotesModalComponent,
    AppSystemBannerComponent,
    AppUpdateToastComponent,
    CdkConnectedOverlay,
    CdkOverlayOrigin,
    MobileBottomNavComponent,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    TranslatePipe,
  ],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App {
  protected readonly i18n = inject(I18nService);
  protected readonly auth = inject(AuthSessionService);
  protected readonly authStore = inject(AuthStore);
  protected readonly announcementStore = inject(AnnouncementStore);
  protected readonly backendWake = inject(BackendWakeService);
  protected readonly connectivity = inject(ConnectivityService);
  protected readonly pwaUpdate = inject(PwaUpdateService);
  protected readonly theme = inject(ThemeService);
  private readonly sessionCleanup = inject(SessionCleanupService);
  private readonly document = inject(DOCUMENT);
  private readonly router = inject(Router);
  private readonly avatarBtn = viewChild<ElementRef<HTMLButtonElement>>('avatarBtn');

  protected readonly accountOverlayPositions = MENU_OVERLAY_POSITIONS;
  protected readonly accountScrollStrategy = injectMenuCloseScrollStrategy();

  protected readonly appVersion = APP_VERSION;
  protected readonly isBeta = IS_BETA;
  protected readonly themeOptions: ReadonlyArray<{
    value: ThemePreference;
    icon: string;
    labelKey: 'theme.light' | 'theme.dark' | 'theme.system';
  }> = [
    { value: 'light', icon: 'light_mode', labelKey: 'theme.light' },
    { value: 'dark', icon: 'dark_mode', labelKey: 'theme.dark' },
    { value: 'system', icon: 'contrast', labelKey: 'theme.system' },
  ];
  protected readonly accountMenuOpen = signal(false);
  protected readonly releaseNotesOpen = signal(false);
  protected readonly whatsNewDismissed = signal(false);
  private readonly lastSeenVersion = signal<string | null>(readLastSeenVersion());

  protected readonly hasUnseenRelease = computed(
    () => this.lastSeenVersion() !== this.appVersion,
  );

  protected readonly activeUpdateNotice = computed<{
    mode: 'update-ready' | 'whats-new';
    note: ReleaseNoteEntry | null;
  } | null>(() => {
    if (this.hideAppChrome() || this.releaseNotesOpen()) {
      return null;
    }
    const pending = this.pwaUpdate.pendingUpdate();
    if (pending && !this.pwaUpdate.dismissedUpdate()) {
      return { mode: 'update-ready', note: pending.note };
    }
    const seen = this.lastSeenVersion();
    if (seen !== null && seen !== this.appVersion && !this.whatsNewDismissed()) {
      return { mode: 'whats-new', note: LATEST_RELEASE_NOTE };
    }
    return null;
  });

  protected readonly currentUrl = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  /** Hide topbar, avatar, and bottom nav on public share links, auth/invite/OAuth gates, or signed-out cloud states. */
  protected readonly hideAppChrome = computed(() => {
    const url = this.currentUrl();
    if (isPublicOrAuthGateUrl(url)) {
      return true;
    }
    return this.auth.isFirebaseEnabled() && !this.auth.isAuthenticated();
  });

  constructor() {
    effect(() => {
      if (
        !this.hideAppChrome() &&
        this.auth.isAuthenticated() &&
        !this.authStore.profile()
      ) {
        void this.authStore.ensureProfileLoaded();
      }
    });
  }

  protected readonly avatarInitial = computed(() => {
    const label = this.auth.userDisplayName() || this.auth.userEmail() || 'T';
    return label.trim().charAt(0).toUpperCase() || 'T';
  });

  protected focusMainContent(event: Event): void {
    // Prevent hash navigation from interfering with Angular Router while moving keyboard focus to main.
    event.preventDefault();
    const mainEl = this.document.getElementById('main-content');
    if (mainEl instanceof HTMLElement) {
      mainEl.focus();
    }
  }

  protected toggleAccountMenu(event: Event): void {
    event.stopPropagation();
    this.accountMenuOpen.update((v) => !v);
  }

  protected closeAccountMenu(): void {
    this.accountMenuOpen.set(false);
  }

  protected openReleaseNotes(): void {
    this.closeAccountMenu();
    this.releaseNotesOpen.set(true);
    this.markCurrentVersionSeen();
  }

  protected closeReleaseNotes(): void {
    this.releaseNotesOpen.set(false);
  }

  protected onUpdateToastReload(): void {
    void this.pwaUpdate.applyUpdate((version) => {
      this.lastSeenVersion.set(version);
      writeLastSeenVersion(version);
    });
  }

  protected onUpdateToastChangelog(): void {
    this.whatsNewDismissed.set(true);
    this.openReleaseNotes();
  }

  protected onUpdateToastDismiss(): void {
    const notice = this.activeUpdateNotice();
    if (notice?.mode === 'update-ready') {
      this.pwaUpdate.dismissPendingUpdate();
      return;
    }
    this.whatsNewDismissed.set(true);
    this.markCurrentVersionSeen();
  }

  private markCurrentVersionSeen(): void {
    this.lastSeenVersion.set(this.appVersion);
    writeLastSeenVersion(this.appVersion);
  }

  protected async signOut(): Promise<void> {
    this.closeAccountMenu();
    await this.sessionCleanup.signOutAndRedirect();
  }

  protected onConnectivityRetry(): void {
    void this.connectivity.retryNow();
  }

  protected onAccountOutsideClick(event: MouseEvent): void {
    if (!isClickInsideElement(event, this.avatarBtn()?.nativeElement)) {
      this.accountMenuOpen.set(false);
    }
  }

  protected onAccountOverlayKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.stopPropagation();
      this.accountMenuOpen.set(false);
      this.avatarBtn()?.nativeElement.focus();
      return;
    }
    const menuEl = this.document.querySelector<HTMLElement>('.account-dropdown[role="menu"]');
    handleMenuKeydown(event, menuEl);
  }

  protected onThemeGroupKeydown(event: KeyboardEvent): void {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
      return;
    }
    const group = event.currentTarget as HTMLElement | null;
    if (!group) {
      return;
    }
    const buttons = Array.from(group.querySelectorAll<HTMLButtonElement>('button:not([disabled])'));
    if (buttons.length === 0) {
      return;
    }
    const active = group.ownerDocument?.activeElement as HTMLButtonElement | null;
    const currentIndex = active ? buttons.indexOf(active) : -1;
    const delta = event.key === 'ArrowRight' ? 1 : -1;
    const nextIndex =
      currentIndex < 0 ? 0 : (currentIndex + delta + buttons.length) % buttons.length;
    event.preventDefault();
    buttons[nextIndex]?.focus();
  }
}
