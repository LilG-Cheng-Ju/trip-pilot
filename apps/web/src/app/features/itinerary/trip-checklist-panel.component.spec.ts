import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { provideTripilotDateAdapter } from '../../core/config/material-date-formats';
import { I18nService } from '../../core/i18n/i18n.service';
import { ChecklistItem } from '../../core/models/tripilot.models';
import { TripDeadlineAlert } from '../../core/utils/checklist.utils';
import { ChecklistLibraryModalComponent } from './checklist-library-modal.component';
import { TripChecklistPanelComponent } from './trip-checklist-panel.component';

const SAMPLE_ITEM: ChecklistItem = {
  id: 'ck-1',
  trip_id: 'trip-1',
  group: 'TODO',
  title: 'Buy Suica',
  due_date: null,
  is_done: false,
  notes: null,
  sort_order: 0,
  created_at: '2026-03-01T00:00:00Z',
  updated_at: '2026-03-01T00:00:00Z',
};

describe('TripChecklistPanelComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TripChecklistPanelComponent, ChecklistLibraryModalComponent],
      providers: [provideTripilotDateAdapter()],
    }).compileComponents();
    TestBed.inject(I18nService).setLocale('en');
  });

  it('ignores Enter during CJK IME composition when editing a row and closes only after updateSuccessSeq increments', async () => {
    const fixture = TestBed.createComponent(TripChecklistPanelComponent);
    fixture.componentRef.setInput('todoItems', [SAMPLE_ITEM]);
    fixture.componentRef.setInput('packingItems', []);
    fixture.componentRef.setInput('totalCount', 1);
    fixture.componentRef.setInput('doneCount', 0);
    fixture.componentRef.setInput('progressPercent', 0);
    fixture.componentRef.setInput('updateSuccessSeq', 0);
    fixture.detectChanges();

    const updatedSpy = vi.fn();
    fixture.componentInstance.itemUpdated.subscribe(updatedSpy);

    const host = fixture.nativeElement as HTMLElement;
    const menuTrigger = host.querySelector('app-itinerary-card-menu button.icon-btn') as HTMLButtonElement;
    menuTrigger.click();
    fixture.detectChanges();

    const editMenuItem = document.querySelector('.action-menu [role="menuitem"]') as HTMLButtonElement;
    editMenuItem.click();
    fixture.detectChanges();

    const editInput = host.querySelector('input.edit-input') as HTMLInputElement;
    editInput.value = '買西瓜卡';
    editInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    // IME composition Enter must not commit or close the editor.
    editInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true }));
    fixture.detectChanges();
    expect(updatedSpy).not.toHaveBeenCalled();
    expect(host.querySelector('input.edit-input')).toBeTruthy();

    // Confirmed Enter emits itemUpdated and keeps the editor open until acknowledged.
    editInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: false }));
    fixture.detectChanges();
    expect(updatedSpy).toHaveBeenCalledWith({
      itemId: 'ck-1',
      title: '買西瓜卡',
      due_date: null,
    });
    expect((host.querySelector('input.edit-input') as HTMLInputElement).value).toBe('買西瓜卡');

    // Parent server acknowledgment closes edit mode cleanly.
    fixture.componentRef.setInput('updateSuccessSeq', 1);
    fixture.detectChanges();
    expect(host.querySelector('input.edit-input')).toBeNull();
  });

  it('surfaces STAY free-cancellation deadline alerts above first-run when totalCount is 0 (CL-BUG-02 / T-20)', () => {
    const alerts: TripDeadlineAlert[] = [
      {
        id: 'stay-1',
        stayTitle: 'Park Hotel Tokyo',
        deadline: '2026-03-04',
        urgency: 'soon',
        daysLeft: 3,
      },
    ];
    const fixture = TestBed.createComponent(TripChecklistPanelComponent);
    fixture.componentRef.setInput('todoItems', []);
    fixture.componentRef.setInput('packingItems', []);
    fixture.componentRef.setInput('deadlineAlerts', alerts);
    fixture.componentRef.setInput('totalCount', 0);
    fixture.componentRef.setInput('doneCount', 0);
    fixture.componentRef.setInput('progressPercent', 0);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('.ledger-hero')).toBeNull();
    expect(host.querySelector('.ledger-body')).toBeNull();
    expect(host.querySelector('.alerts-strip.alerts-strip--empty')?.textContent).toContain(
      'Park Hotel Tokyo',
    );
    expect(host.querySelector('.due-pill.soon')?.textContent).toContain('03/04');
    expect(host.querySelector('.first-run')).toBeTruthy();
  });

  it('does not reset user input in ChecklistLibraryModalComponent when defaultListName refreshes while open (CL-BUG-03 / T-33)', () => {
    const fixture = TestBed.createComponent(ChecklistLibraryModalComponent);
    fixture.componentRef.setInput('open', true);
    fixture.componentRef.setInput('mode', 'save-current');
    fixture.componentRef.setInput('currentTripId', 'trip-1');
    fixture.componentRef.setInput('currentTripEntries', [{ title: 'Adapter', group: 'PACKING' }]);
    fixture.componentRef.setInput('defaultListName', 'Tokyo Draft');
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const nameInput = host.querySelector('.modal-form input[type="text"]') as HTMLInputElement;
    expect(nameInput.value).toBe('Tokyo Draft');

    nameInput.value = 'My Winter Gear';
    nameInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(nameInput.value).toBe('My Winter Gear');

    // Simulate parent trip refresh updating defaultListName while modal stays open.
    fixture.componentRef.setInput('defaultListName', 'Tokyo Updated Title');
    fixture.detectChanges();
    expect(nameInput.value).toBe('My Winter Gear');
  });
});
