import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { provideTripilotDateAdapter } from '../../core/config/material-date-formats';
import { I18nService } from '../../core/i18n/i18n.service';
import { ChecklistItem } from '../../core/models/tripilot.models';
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
      imports: [TripChecklistPanelComponent],
      providers: [provideTripilotDateAdapter()],
    }).compileComponents();
    TestBed.inject(I18nService).setLocale('en');
  });

  it('ignores Enter during CJK IME composition when editing a row and saves on confirmed Enter', async () => {
    const fixture = TestBed.createComponent(TripChecklistPanelComponent);
    fixture.componentRef.setInput('todoItems', [SAMPLE_ITEM]);
    fixture.componentRef.setInput('packingItems', []);
    fixture.componentRef.setInput('totalCount', 1);
    fixture.componentRef.setInput('doneCount', 0);
    fixture.componentRef.setInput('progressPercent', 0);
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

    // Confirmed Enter emits itemUpdated and closes edit mode.
    editInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: false }));
    fixture.detectChanges();
    expect(updatedSpy).toHaveBeenCalledWith({
      itemId: 'ck-1',
      title: '買西瓜卡',
      due_date: null,
    });
    expect(host.querySelector('input.edit-input')).toBeNull();
  });
});
