import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { I18nService } from '../../core/i18n/i18n.service';
import { SavedChecklistEditorComponent } from './saved-checklist-editor.component';

describe('SavedChecklistEditorComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SavedChecklistEditorComponent],
    }).compileComponents();
    TestBed.inject(I18nService).setLocale('en');
  });

  it('tracks dirty state across name, pending entry, and item list mutations', () => {
    const fixture = TestBed.createComponent(SavedChecklistEditorComponent);
    fixture.componentRef.setInput('listId', 'list-1');
    fixture.componentRef.setInput('initialName', 'Camera Gear');
    fixture.componentRef.setInput('initialEntries', [{ title: 'SD cards', group: 'PACKING' }]);

    const dirtyStates: boolean[] = [];
    fixture.componentInstance.dirtyChange.subscribe((dirty) => dirtyStates.push(dirty));
    fixture.detectChanges();

    expect(dirtyStates.at(-1)).toBe(false);

    const host = fixture.nativeElement as HTMLElement;
    const nameInput = host.querySelector('label.field input') as HTMLInputElement;
    nameInput.value = 'Camera Gear Pro';
    nameInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(dirtyStates.at(-1)).toBe(true);

    nameInput.value = 'Camera Gear';
    nameInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(dirtyStates.at(-1)).toBe(false);

    const entryInput = host.querySelector('input.editor-entry-input') as HTMLInputElement;
    entryInput.value = 'Extra battery';
    entryInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(dirtyStates.at(-1)).toBe(true);
  });

  it('ignores Enter during IME composition and adds/removes entries with selected group', () => {
    const fixture = TestBed.createComponent(SavedChecklistEditorComponent);
    const submittedSpy = vi.fn();
    fixture.componentInstance.submitted.subscribe(submittedSpy);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const nameInput = host.querySelector('label.field input') as HTMLInputElement;
    nameInput.value = '  Winter Pack  ';
    nameInput.dispatchEvent(new Event('input'));

    const typeButtons = Array.from(host.querySelectorAll('.type-chip')) as HTMLButtonElement[];
    typeButtons[0].click(); // Select TODO group
    fixture.detectChanges();

    const entryInput = host.querySelector('input.editor-entry-input') as HTMLInputElement;
    entryInput.value = 'Check passport';
    entryInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    entryInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true }));
    fixture.detectChanges();
    expect(host.querySelectorAll('.editor-entry-row')).toHaveLength(0);

    entryInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: false }));
    fixture.detectChanges();
    expect(host.querySelectorAll('.editor-entry-row')).toHaveLength(1);
    expect(entryInput.value).toBe('');

    const form = host.querySelector('form.modal-form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit'));
    expect(submittedSpy).toHaveBeenCalledWith({
      listId: null,
      name: 'Winter Pack',
      items: [{ title: 'Check passport', group: 'TODO' }],
    });

    (host.querySelector('.editor-entry-row button.icon-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(host.querySelectorAll('.editor-entry-row')).toHaveLength(0);
    expect((host.querySelector('button[type="submit"]') as HTMLButtonElement).disabled).toBe(true);
  });

  it('enforces maxEntries cap and emits cancelled on cancel click', () => {
    const fixture = TestBed.createComponent(SavedChecklistEditorComponent);
    fixture.componentRef.setInput('initialName', 'Cap Test');
    fixture.componentRef.setInput('initialEntries', [{ title: 'Item 1', group: 'PACKING' }]);
    fixture.componentRef.setInput('maxEntries', 1);

    const cancelledSpy = vi.fn();
    fixture.componentInstance.cancelled.subscribe(cancelledSpy);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const entryInput = host.querySelector('input.editor-entry-input') as HTMLInputElement;
    entryInput.value = 'Item 2';
    entryInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const addBtn = host.querySelector('button.editor-add-btn') as HTMLButtonElement;
    expect(addBtn.disabled).toBe(true);

    (host.querySelector('.modal-actions button.btn-ghost') as HTMLButtonElement).click();
    expect(cancelledSpy).toHaveBeenCalledTimes(1);
  });
});
