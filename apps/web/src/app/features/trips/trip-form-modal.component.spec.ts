import { TestBed } from '@angular/core/testing';
import { MAT_FORM_FIELD_DEFAULT_OPTIONS } from '@angular/material/form-field';

import { provideTripilotDateAdapter } from '../../core/config/material-date-formats';
import { I18nService } from '../../core/i18n/i18n.service';
import { TripSummary } from '../../core/models/tripilot.models';
import { TripFormModalComponent, TripFormSubmitEvent } from './trip-form-modal.component';

function makeTripSummary(overrides?: Partial<TripSummary>): TripSummary {
  return {
    id: 'trip-1',
    title: 'Kyoto Autumn',
    destination_summary: 'Kyoto',
    country_codes: ['JP'],
    start_date: '2026-11-10',
    end_date: '2026-11-15',
    default_currency: 'JPY',
    cover_image_url: null,
    status: 'PLANNING',
    created_at: '2026-09-01T00:00:00Z',
    updated_at: '2026-09-01T00:00:00Z',
    ...overrides,
  };
}

describe('TripFormModalComponent', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [TripFormModalComponent],
      providers: [
        provideTripilotDateAdapter(),
        {
          provide: MAT_FORM_FIELD_DEFAULT_OPTIONS,
          useValue: { appearance: 'outline', subscriptSizing: 'dynamic' },
        },
      ],
    }).compileComponents();
    TestBed.inject(I18nService).setLocale('en');
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('closes cleanly when untouched, prompts discard when edited, and clears dirty state on submit', async () => {
    const fixture = TestBed.createComponent(TripFormModalComponent);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    let closedCount = 0;
    const submitted: TripFormSubmitEvent[] = [];
    fixture.componentInstance.closed.subscribe(() => {
      closedCount += 1;
    });
    fixture.componentInstance.submitted.subscribe((ev) => {
      submitted.push(ev);
    });

    // Clean close never triggers discard guard.
    (host.querySelector('.form-actions .btn-ghost') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(host.querySelector('.dirty-guard-dialog')).toBeNull();
    expect(closedCount).toBe(1);

    // Typing title marks dirty and prompts discard on Cancel button as well as close button.
    const titleInput = host.querySelector<HTMLInputElement>('input[name="title"]')!;
    titleInput.value = 'Hokkaido Winter';
    titleInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    (host.querySelector('.form-actions .btn-ghost') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(host.querySelector('.dirty-guard-dialog')).toBeTruthy();
    expect(closedCount).toBe(1);

    (host.querySelector('.dirty-keep-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(host.querySelector('.dirty-guard-dialog')).toBeNull();

    // Submitting valid form emits event and resets baseline so closing afterwards does not prompt.
    (host.querySelector('button[type="submit"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(submitted).toHaveLength(1);

    (host.querySelector('.close-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(host.querySelector('.dirty-guard-dialog')).toBeNull();
    expect(closedCount).toBe(2);
  });

  it('does not falsely mark edit modal dirty when async initialNotes resolve after notesReady flips true', async () => {
    const fixture = TestBed.createComponent(TripFormModalComponent);
    fixture.componentRef.setInput('editingTrip', makeTripSummary());
    fixture.componentRef.setInput('initialNotes', '');
    fixture.componentRef.setInput('notesReady', false);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    let closedCount = 0;
    fixture.componentInstance.closed.subscribe(() => {
      closedCount += 1;
    });

    // Async note loading resolves after open.
    fixture.componentRef.setInput('initialNotes', 'Pack JR Pass voucher');
    fixture.componentRef.setInput('notesReady', true);
    fixture.detectChanges();
    await fixture.whenStable();

    expect((host.querySelector('textarea[name="notes"]') as HTMLTextAreaElement).value).toBe(
      'Pack JR Pass voucher',
    );

    (host.querySelector('.close-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(host.querySelector('.dirty-guard-dialog')).toBeNull();
    expect(closedCount).toBe(1);

    // Subsequent user edit to notes marks dirty and prompts discard.
    const notesEl = host.querySelector<HTMLTextAreaElement>('textarea[name="notes"]')!;
    notesEl.value = 'Pack JR Pass voucher + ICOCA';
    notesEl.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    (host.querySelector('.close-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(host.querySelector('.dirty-guard-dialog')).toBeTruthy();

    (host.querySelector('.dirty-discard-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(closedCount).toBe(2);
  });
});
