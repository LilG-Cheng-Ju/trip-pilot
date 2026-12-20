import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { I18nService } from '../../core/i18n/i18n.service';
import { TripShare } from '../../core/models/tripilot.models';
import { ItineraryStore } from '../../state/itinerary.store';
import { TripShareModalComponent } from './trip-share-modal.component';

describe('TripShareModalComponent', () => {
  let sharesSig: ReturnType<typeof signal<TripShare[]>>;
  let loadSharesMock: ReturnType<typeof vi.fn>;
  let createShareMock: ReturnType<typeof vi.fn>;
  let revokeShareMock: ReturnType<typeof vi.fn>;
  let writeTextMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    sharesSig = signal<TripShare[]>([]);
    loadSharesMock = vi.fn(async () => undefined);
    createShareMock = vi.fn(async () => undefined);
    revokeShareMock = vi.fn(async () => undefined);
    writeTextMock = vi.fn(async () => undefined);

    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    await TestBed.configureTestingModule({
      imports: [TripShareModalComponent],
      providers: [
        {
          provide: ItineraryStore,
          useValue: {
            shares: sharesSig.asReadonly(),
            loadShares: loadSharesMock,
            createShare: createShareMock,
            revokeShare: revokeShareMock,
          },
        },
      ],
    }).compileComponents();

    TestBed.inject(I18nService).setLocale('en');
  });

  it('renders an inline empty state when no active links exist and creates links with toggled policies', async () => {
    const fixture = TestBed.createComponent(TripShareModalComponent);
    fixture.componentRef.setInput('open', true);
    fixture.componentRef.setInput('tripId', 'trip-1');
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    expect(loadSharesMock).toHaveBeenCalledWith('trip-1');
    expect(host.querySelector('.empty-state--inline')?.textContent).toContain(
      'No active share links yet.',
    );

    const hideSecretsSwitch = host.querySelector('input[name="hideSecrets"]') as HTMLInputElement;
    const includeNotesSwitch = host.querySelector('input[name="includeNotes"]') as HTMLInputElement;
    const includeBackupsSwitch = host.querySelector(
      'input[name="includeBackups"]',
    ) as HTMLInputElement;

    hideSecretsSwitch.checked = false;
    hideSecretsSwitch.dispatchEvent(new Event('change'));
    includeNotesSwitch.checked = true;
    includeNotesSwitch.dispatchEvent(new Event('change'));
    includeBackupsSwitch.checked = true;
    includeBackupsSwitch.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    const createBtn = host.querySelector('.create-share-btn') as HTMLButtonElement;
    createBtn.click();
    await fixture.whenStable();

    expect(createShareMock).toHaveBeenCalledWith('trip-1', 'Shared Link', {
      include_booking_refs: true,
      include_notes: true,
      include_expenses: false,
      include_backup_options: true,
    });
  });

  it('shows policy badges, copies share URL, links preview tab, and revokes on confirmation', async () => {
    sharesSig.set([
      {
        id: 'share-1',
        trip_id: 'trip-1',
        token: 'tok-abc',
        label: 'Shared Link',
        visibility_policy: {
          include_booking_refs: false,
          include_notes: true,
          include_expenses: false,
          include_backup_options: false,
        },
        expires_at: null,
        revoked_at: null,
        created_at: '2026-12-09T10:00:00Z',
      },
      {
        id: 'share-revoked',
        trip_id: 'trip-1',
        token: 'tok-old',
        label: 'Old',
        visibility_policy: {
          include_booking_refs: false,
          include_notes: false,
          include_expenses: false,
          include_backup_options: false,
        },
        expires_at: null,
        revoked_at: '2026-12-09T10:05:00Z',
        created_at: '2026-12-09T09:00:00Z',
      },
    ]);

    const fixture = TestBed.createComponent(TripShareModalComponent);
    fixture.componentRef.setInput('open', true);
    fixture.componentRef.setInput('tripId', 'trip-1');
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelectorAll('.share-card')).toHaveLength(1);
    expect(host.querySelector('.count-badge')?.textContent?.trim()).toBe('1');
    const cardText = host.querySelector('.share-card')?.textContent ?? '';
    expect(cardText).toContain('Refs hidden');
    expect(cardText).toContain('Notes');
    expect(cardText).not.toContain('Plan B');

    const previewAnchor = host.querySelector('.share-row-actions a.icon-btn') as HTMLAnchorElement;
    expect(previewAnchor.getAttribute('href')).toContain('/s/tok-abc');
    expect(previewAnchor.getAttribute('target')).toBe('_blank');

    (host.querySelector('.copy-url-btn') as HTMLButtonElement).click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(writeTextMock).toHaveBeenCalledWith(`${window.location.origin}/s/tok-abc`);
    expect(host.querySelector('.copy-url-btn')?.classList.contains('is-copied')).toBe(true);

    (host.querySelector('.icon-btn--danger') as HTMLButtonElement).click();
    fixture.detectChanges();
    const confirmBtns = Array.from(
      host.querySelectorAll('app-confirm-modal button'),
    ) as HTMLButtonElement[];
    const revokeConfirmBtn = confirmBtns.find((b) => b.textContent?.includes('Revoke'));
    expect(revokeConfirmBtn).toBeDefined();
    revokeConfirmBtn!.click();
    await fixture.whenStable();

    expect(revokeShareMock).toHaveBeenCalledWith('trip-1', 'share-1');
  });

  it('excludes unrevoked expired shares while keeping future-expiry shares active (PS-BUG-02 / T-14)', async () => {
    const basePolicy = {
      include_booking_refs: false,
      include_notes: false,
      include_expenses: false,
      include_backup_options: false,
    };
    sharesSig.set([
      {
        id: 'share-expired-iso',
        trip_id: 'trip-1',
        token: 'tok-exp-iso',
        label: 'Expired ISO',
        visibility_policy: basePolicy,
        expires_at: '2020-01-01T00:00:00Z',
        revoked_at: null,
        created_at: '2019-12-01T00:00:00Z',
      },
      {
        id: 'share-expired-naive',
        trip_id: 'trip-1',
        token: 'tok-exp-naive',
        label: 'Expired Naive UTC',
        visibility_policy: basePolicy,
        expires_at: '2020-01-01T00:00:00',
        revoked_at: null,
        created_at: '2019-12-02T00:00:00Z',
      },
      {
        id: 'share-future',
        trip_id: 'trip-1',
        token: 'tok-future',
        label: 'Future Share',
        visibility_policy: basePolicy,
        expires_at: '2099-01-01T00:00:00Z',
        revoked_at: null,
        created_at: '2026-12-10T00:00:00Z',
      },
    ]);

    const fixture = TestBed.createComponent(TripShareModalComponent);
    fixture.componentRef.setInput('open', true);
    fixture.componentRef.setInput('tripId', 'trip-1');
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    const cards = host.querySelectorAll('.share-card');
    expect(cards).toHaveLength(1);
    expect(host.querySelector('.count-badge')?.textContent?.trim()).toBe('1');
    expect(cards[0].textContent).toContain('/s/tok-future');
    expect(host.textContent).not.toContain('tok-exp-iso');
    expect(host.textContent).not.toContain('tok-exp-naive');
  });

  it('surfaces createShare and revokeShare errors honestly without silently closing confirm modal (PS-BUG-02 / T-14 / T-15)', async () => {
    sharesSig.set([
      {
        id: 'share-1',
        trip_id: 'trip-1',
        token: 'tok-live',
        label: 'Shared Link',
        visibility_policy: {
          include_booking_refs: false,
          include_notes: false,
          include_expenses: false,
          include_backup_options: false,
        },
        expires_at: null,
        revoked_at: null,
        created_at: '2026-12-09T10:00:00Z',
      },
    ]);

    const fixture = TestBed.createComponent(TripShareModalComponent);
    fixture.componentRef.setInput('open', true);
    fixture.componentRef.setInput('tripId', 'trip-1');
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;

    // 1. createShare rejection renders share.createErr and resets creating state.
    createShareMock.mockRejectedValueOnce(new Error('Create failed'));
    const createBtn = host.querySelector('.create-share-btn') as HTMLButtonElement;
    createBtn.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(host.querySelector('.share-error[role="alert"]')?.textContent).toContain(
      'Could not create share link. Please try again.',
    );
    expect(createBtn.disabled).toBe(false);

    // 2. revokeShare rejection keeps confirm modal open, resets busy state, and shows bilingual error.
    revokeShareMock.mockRejectedValueOnce(new Error('Revoke failed'));
    (host.querySelector('.icon-btn--danger') as HTMLButtonElement).click();
    fixture.detectChanges();

    const getRevokeConfirmBtn = () =>
      (Array.from(host.querySelectorAll('app-confirm-modal button')) as HTMLButtonElement[]).find(
        (b) => b.textContent?.includes('Revoke') || b.textContent?.includes('撤銷'),
      )!;

    getRevokeConfirmBtn().click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(host.querySelector('app-confirm-modal [role="dialog"]')).not.toBeNull();
    expect(getRevokeConfirmBtn().disabled).toBe(false);
    expect(host.querySelector('.share-error[role="alert"]')?.textContent).toContain(
      'Could not revoke share link. Please try again.',
    );

    TestBed.inject(I18nService).setLocale('zh-TW');
    fixture.detectChanges();
    expect(host.querySelector('.share-error[role="alert"]')?.textContent).toContain(
      '無法撤銷分享連結，請稍後再試。',
    );

    // 3. Retrying revoke when API recovers closes confirm modal and clears error.
    getRevokeConfirmBtn().click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(revokeShareMock).toHaveBeenCalledTimes(2);
    expect(host.querySelector('app-confirm-modal [role="dialog"]')).toBeNull();
    expect(host.querySelector('.share-error[role="alert"]')).toBeNull();
  });
});
