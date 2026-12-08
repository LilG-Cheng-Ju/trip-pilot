import { TestBed } from '@angular/core/testing';

import { I18nService } from '../../core/i18n/i18n.service';
import { TripMember } from '../../core/models/tripilot.models';
import { ExpenseSplitEditorComponent } from './expense-split-editor.component';

function makeMembers(): TripMember[] {
  return [
    {
      id: 'mem-me',
      trip_id: 'trip-1',
      name: 'Me',
      is_default_self: true,
      avatar_color: '#0f766e',
      sort_order: 0,
      created_at: '2026-10-01T00:00:00Z',
    },
    {
      id: 'mem-1',
      trip_id: 'trip-1',
      name: 'Alex',
      is_default_self: false,
      avatar_color: '#2563eb',
      sort_order: 1,
      created_at: '2026-10-01T00:00:00Z',
    },
  ];
}

describe('ExpenseSplitEditorComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ExpenseSplitEditorComponent],
    }).compileComponents();
    TestBed.inject(I18nService).setLocale('en');
  });

  it('renders exact split number inputs with inputmode="decimal" and emits exactAmountChange', async () => {
    const fixture = TestBed.createComponent(ExpenseSplitEditorComponent);
    fixture.componentRef.setInput('members', makeMembers());
    fixture.componentRef.setInput('totalOriginal', 1000);
    fixture.componentRef.setInput('currency', 'TWD');
    fixture.componentRef.setInput('splitType', 'EXACT');
    fixture.componentRef.setInput('paidByMemberId', 'mem-me');
    fixture.componentRef.setInput('selectedMemberIds', ['mem-me', 'mem-1']);
    fixture.componentRef.setInput('exactAmounts', { 'mem-me': 400, 'mem-1': 600 });
    fixture.detectChanges();
    await fixture.whenStable();

    const emitted: Array<{ memberId: string; amount: number }> = [];
    fixture.componentInstance.exactAmountChange.subscribe((ev) => emitted.push(ev));

    const host = fixture.nativeElement as HTMLElement;
    const exactInputs = Array.from(
      host.querySelectorAll<HTMLInputElement>('input.exact-input[type="number"]'),
    );
    expect(exactInputs).toHaveLength(2);
    for (const input of exactInputs) {
      expect(input.getAttribute('inputmode')).toBe('decimal');
    }

    exactInputs[0].value = '450.5';
    exactInputs[0].dispatchEvent(new Event('input'));
    expect(emitted).toEqual([{ memberId: 'mem-me', amount: 450.5 }]);
  });
});
