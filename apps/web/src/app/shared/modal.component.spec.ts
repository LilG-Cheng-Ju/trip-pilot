import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { I18nService } from '../core/i18n/i18n.service';
import { AppModalComponent } from './modal.component';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AppModalComponent],
  template: `
    <button type="button" class="trigger-btn" (click)="open.set(true)">Open</button>
    <app-modal
      [open]="open()"
      [title]="title()"
      [closeOnEscape]="closeOnEscape()"
      [dirty]="dirty()"
      (closed)="open.set(false)"
    >
      <input type="text" class="modal-input" aria-label="Trip title" />
    </app-modal>
  `,
})
class ModalHostComponent {
  readonly open = signal(false);
  readonly title = signal('Edit Trip');
  readonly closeOnEscape = signal(true);
  readonly dirty = signal(false);
}

describe('AppModalComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppModalComponent, ModalHostComponent],
    }).compileComponents();
    TestBed.inject(I18nService).setLocale('en');
  });

  it('links aria-labelledby to a unique h2 modal-title and mounts CdkTrapFocus anchors', async () => {
    const fixture = TestBed.createComponent(ModalHostComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('.modal-backdrop')).toBeNull();

    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    await fixture.whenStable();

    const backdrop = host.querySelector('.modal-backdrop') as HTMLElement;
    const heading = host.querySelector('h2.modal-title') as HTMLHeadingElement;
    const panel = host.querySelector('.modal-panel') as HTMLElement;

    expect(backdrop).toBeTruthy();
    expect(backdrop.getAttribute('role')).toBe('dialog');
    expect(backdrop.getAttribute('aria-modal')).toBe('true');
    expect(heading).toBeTruthy();
    expect(heading.textContent?.trim()).toBe('Edit Trip');
    expect(heading.id).toMatch(/^app-modal-title-\d+$/);
    expect(backdrop.getAttribute('aria-labelledby')).toBe(heading.id);

    const trapAnchors = backdrop.querySelectorAll('.cdk-focus-trap-anchor');
    expect(trapAnchors.length).toBe(2);
    expect(panel.hasAttribute('cdktrapfocus')).toBe(true);
  });

  it('closes on Escape unless closeOnEscape is false or a CDK overlay pane is open', async () => {
    const fixture = TestBed.createComponent(AppModalComponent);
    fixture.componentRef.setInput('open', true);
    fixture.componentRef.setInput('title', 'Confirm');
    fixture.detectChanges();
    await fixture.whenStable();

    let closedCount = 0;
    fixture.componentInstance.closed.subscribe(() => {
      closedCount += 1;
    });

    const overlayPane = document.createElement('div');
    overlayPane.className = 'cdk-overlay-pane';
    document.body.appendChild(overlayPane);
    try {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(closedCount).toBe(0);
    } finally {
      overlayPane.remove();
    }

    fixture.componentRef.setInput('closeOnEscape', false);
    fixture.detectChanges();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(closedCount).toBe(0);

    fixture.componentRef.setInput('closeOnEscape', true);
    fixture.detectChanges();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(closedCount).toBe(1);
  });

  it('captures opener focus before opening and restores focus on Escape close', async () => {
    const fixture = TestBed.createComponent(ModalHostComponent);
    document.body.appendChild(fixture.nativeElement);
    try {
      fixture.detectChanges();
      await fixture.whenStable();

      const host = fixture.nativeElement as HTMLElement;
      const trigger = host.querySelector('.trigger-btn') as HTMLButtonElement;
      trigger.focus();
      expect(document.activeElement).toBe(trigger);

      trigger.click();
      fixture.detectChanges();
      await fixture.whenStable();

      // jsdom has zero-rect layout so InteractivityChecker skips auto-capture; simulate focus inside modal.
      const modalInput = host.querySelector('.modal-input') as HTMLInputElement;
      modalInput.focus();
      const panel = host.querySelector('.modal-panel') as HTMLElement;
      expect(panel.contains(document.activeElement)).toBe(true);

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      fixture.detectChanges();
      await fixture.whenStable();

      expect(host.querySelector('.modal-backdrop')).toBeNull();
      expect(document.activeElement).toBe(trigger);
    } finally {
      fixture.destroy();
      fixture.nativeElement.remove();
    }
  });

  it('does not throw when the opener element is detached before modal closes', async () => {
    const fixture = TestBed.createComponent(AppModalComponent);
    const detachedTrigger = document.createElement('button');
    document.body.appendChild(detachedTrigger);
    detachedTrigger.focus();

    fixture.componentRef.setInput('open', true);
    fixture.componentRef.setInput('title', 'Detached Opener');
    fixture.detectChanges();
    await fixture.whenStable();

    detachedTrigger.remove();
    fixture.componentRef.setInput('open', false);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(document.activeElement).not.toBe(detachedTrigger);
  });

  it('guards against accidental close when dirty and closes only after Discard is confirmed', async () => {
    const fixture = TestBed.createComponent(ModalHostComponent);
    fixture.componentInstance.open.set(true);
    fixture.componentInstance.dirty.set(true);
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    // Backdrop click, close button, and Escape all trigger the inline discard guard instead of closing.
    (host.querySelector('.modal-backdrop') as HTMLElement).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.open()).toBe(true);
    expect(host.querySelector('.dirty-guard-bar')).toBeTruthy();

    // Pressing Escape while the guard is visible cancels the discard prompt and keeps editing.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(fixture.componentInstance.open()).toBe(true);
    expect(host.querySelector('.dirty-guard-bar')).toBeNull();

    // Close button re-opens the guard; clicking Keep Editing dismisses it without closing.
    (host.querySelector('.close-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(host.querySelector('.dirty-guard-bar')).toBeTruthy();
    (host.querySelector('.dirty-keep-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.open()).toBe(true);
    expect(host.querySelector('.dirty-guard-bar')).toBeNull();

    // Pressing Escape opens the guard again; clicking Discard closes the modal.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    (host.querySelector('.dirty-discard-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.open()).toBe(false);
    expect(host.querySelector('.modal-backdrop')).toBeNull();
  });
});
