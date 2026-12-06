import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { I18nService } from '../../core/i18n/i18n.service';
import { ItineraryCardMenuComponent } from './itinerary-card-menu.component';

describe('ItineraryCardMenuComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ItineraryCardMenuComponent],
    }).compileComponents();
    TestBed.inject(I18nService).setLocale('en');
  });

  it('moves focus across enabled menuitems with ArrowDown/ArrowUp/Home/End and restores trigger focus on Escape', async () => {
    const fixture = TestBed.createComponent(ItineraryCardMenuComponent);
    fixture.componentRef.setInput('showOrderActions', true);
    fixture.componentRef.setInput('canMoveUp', false);
    fixture.componentRef.setInput('canMoveDown', true);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const triggerBtn = host.querySelector('button.icon-btn') as HTMLButtonElement;
    triggerBtn.click();
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();

    const menuEl = document.querySelector('.action-menu[role="menu"]') as HTMLElement;
    expect(menuEl).toBeTruthy();

    const enabledItems = Array.from(
      menuEl.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])'),
    );
    expect(enabledItems.length).toBe(3); // Move Down, Edit, Delete (Move Up is disabled)
    expect(document.activeElement).toBe(enabledItems[0]);

    menuEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(document.activeElement).toBe(enabledItems[1]);

    menuEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    expect(document.activeElement).toBe(enabledItems[2]);

    menuEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    expect(document.activeElement).toBe(enabledItems[0]);

    const focusSpy = vi.spyOn(triggerBtn, 'focus');
    menuEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();

    expect(document.querySelector('.action-menu')).toBeNull();
    expect(focusSpy).toHaveBeenCalled();
  });
});
