import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { provideTripilotDateAdapter } from '../../core/config/material-date-formats';
import { I18nService } from '../../core/i18n/i18n.service';
import { ChecklistItem } from '../../core/models/tripilot.models';
import { ChecklistItemRowComponent } from './checklist-item-row.component';

const BASE_ITEM: ChecklistItem = {
  id: 'ck-1',
  trip_id: 'trip-1',
  group: 'TODO',
  title: 'Book JR Pass',
  due_date: '2026-04-10',
  is_done: false,
  notes: null,
  sort_order: 0,
  created_at: '2026-03-01T00:00:00Z',
  updated_at: '2026-03-01T00:00:00Z',
};

describe('ChecklistItemRowComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ChecklistItemRowComponent],
      providers: [provideTripilotDateAdapter()],
    }).compileComponents();
    TestBed.inject(I18nService).setLocale('en');
  });

  it('syncs edit fields from item when entering edit mode and focuses the input', async () => {
    const fixture = TestBed.createComponent(ChecklistItemRowComponent);
    document.body.appendChild(fixture.nativeElement);
    try {
      fixture.componentRef.setInput('item', BASE_ITEM);
      fixture.componentRef.setInput('editing', false);
      fixture.detectChanges();
      await fixture.whenStable();

      const host = fixture.nativeElement as HTMLElement;
      expect(host.querySelector('input.edit-input')).toBeNull();

      fixture.componentRef.setInput('editing', true);
      fixture.detectChanges();
      await fixture.whenStable();

      const input = host.querySelector('input.edit-input') as HTMLInputElement;
      expect(input).toBeTruthy();
      expect(input.value).toBe('Book JR Pass');
      expect(document.activeElement).toBe(input);
    } finally {
      fixture.destroy();
      fixture.nativeElement.remove();
    }
  });

  it('resets unsaved draft edits when exiting and re-entering edit mode', async () => {
    const fixture = TestBed.createComponent(ChecklistItemRowComponent);
    fixture.componentRef.setInput('item', BASE_ITEM);
    fixture.componentRef.setInput('editing', true);
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    const input = host.querySelector('input.edit-input') as HTMLInputElement;
    input.value = 'Unsaved change';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(input.value).toBe('Unsaved change');

    fixture.componentRef.setInput('editing', false);
    fixture.detectChanges();
    await fixture.whenStable();

    fixture.componentRef.setInput('editing', true);
    fixture.detectChanges();
    await fixture.whenStable();

    const reopenedInput = host.querySelector('input.edit-input') as HTMLInputElement;
    expect(reopenedInput.value).toBe('Book JR Pass');
  });

  it('updates edit fields when item changes while editing without stealing focus', async () => {
    const fixture = TestBed.createComponent(ChecklistItemRowComponent);
    document.body.appendChild(fixture.nativeElement);
    try {
      fixture.componentRef.setInput('item', BASE_ITEM);
      fixture.componentRef.setInput('editing', true);
      fixture.detectChanges();
      await fixture.whenStable();

      const host = fixture.nativeElement as HTMLElement;
      const saveBtn = host.querySelector('button.edit-save-btn') as HTMLButtonElement;
      saveBtn.focus();
      expect(document.activeElement).toBe(saveBtn);

      fixture.componentRef.setInput('item', {
        ...BASE_ITEM,
        title: 'Reserve Shinkansen',
        due_date: null,
      });
      fixture.detectChanges();
      await fixture.whenStable();

      const input = host.querySelector('input.edit-input') as HTMLInputElement;
      expect(input.value).toBe('Reserve Shinkansen');
      expect(document.activeElement).toBe(saveBtn);

      const savedSpy = vi.fn();
      fixture.componentInstance.editSaved.subscribe(savedSpy);
      saveBtn.click();
      expect(savedSpy).toHaveBeenCalledWith({
        itemId: 'ck-1',
        title: 'Reserve Shinkansen',
        due_date: null,
      });
    } finally {
      fixture.destroy();
      fixture.nativeElement.remove();
    }
  });
});
