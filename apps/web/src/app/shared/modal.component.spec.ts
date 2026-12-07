import { OverlayContainer } from '@angular/cdk/overlay';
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

  it('closes on Escape unless closeOnEscape is false or a CDK overlay is open', async () => {
    const fixture = TestBed.createComponent(AppModalComponent);
    fixture.componentRef.setInput('open', true);
    fixture.componentRef.setInput('title', 'Confirm');
    fixture.detectChanges();
    await fixture.whenStable();

    let closedCount = 0;
    fixture.componentInstance.closed.subscribe(() => {
      closedCount += 1;
    });

    const overlayContainer = TestBed.inject(OverlayContainer);
    const activeOverlayChild = document.createElement('div');
    overlayContainer.getContainerElement().appendChild(activeOverlayChild);
    try {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(closedCount).toBe(0);
    } finally {
      activeOverlayChild.remove();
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
    // Backdrop click, close button, and Escape all open the confirm discard modal instead of closing.
    (host.querySelector('.modal-backdrop') as HTMLElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.componentInstance.open()).toBe(true);
    const guardBackdrop = host.querySelector('.dirty-guard-backdrop') as HTMLElement;
    const guardDialog = host.querySelector('.dirty-guard-dialog') as HTMLElement;
    expect(guardDialog).toBeTruthy();
    expect(guardBackdrop.getAttribute('role')).toBe('alertdialog');
    expect(guardBackdrop.getAttribute('aria-modal')).toBe('true');
    const parentBackdrop = host.querySelector('.modal-backdrop:not(.dirty-guard-backdrop)') as HTMLElement;
    expect(Number(guardBackdrop.style.zIndex)).toBeGreaterThan(Number(parentBackdrop.style.zIndex));

    // Pressing Escape while the guard dialog is visible closes only the guard and keeps editing.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.componentInstance.open()).toBe(true);
    expect(host.querySelector('.dirty-guard-dialog')).toBeNull();

    // Close button re-opens the guard; clicking confirm-modal backdrop dismisses it without closing parent.
    (host.querySelector('.close-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(host.querySelector('.dirty-guard-dialog')).toBeTruthy();
    (host.querySelector('.dirty-guard-backdrop') as HTMLElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.componentInstance.open()).toBe(true);
    expect(host.querySelector('.dirty-guard-dialog')).toBeNull();

    // Clicking Keep Editing dismisses it without closing.
    (host.querySelector('.close-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    (host.querySelector('.dirty-keep-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.componentInstance.open()).toBe(true);
    expect(host.querySelector('.dirty-guard-dialog')).toBeNull();

    // Pressing Escape opens the guard again; clicking Discard closes the modal.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    await fixture.whenStable();
    (host.querySelector('.dirty-discard-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.componentInstance.open()).toBe(false);
    expect(host.querySelector('.modal-backdrop')).toBeNull();
  });

  it('clears the discard confirmation dialog when dirty becomes false', async () => {
    const fixture = TestBed.createComponent(ModalHostComponent);
    fixture.componentInstance.open.set(true);
    fixture.componentInstance.dirty.set(true);
    fixture.detectChanges();
    await fixture.whenStable();

    const host = fixture.nativeElement as HTMLElement;
    (host.querySelector('.close-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(host.querySelector('.dirty-guard-dialog')).toBeTruthy();

    fixture.componentInstance.dirty.set(false);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(host.querySelector('.dirty-guard-dialog')).toBeNull();
  });

  it('ignores Escape while IME composition is active (isComposing or legacy keyCode 229)', async () => {
    const fixture = TestBed.createComponent(AppModalComponent);
    fixture.componentRef.setInput('open', true);
    fixture.componentRef.setInput('title', 'Confirm');
    fixture.detectChanges();
    await fixture.whenStable();

    let closedCount = 0;
    fixture.componentInstance.closed.subscribe(() => {
      closedCount += 1;
    });

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true }));
    expect(closedCount).toBe(0);

    const legacyImeEvent = new KeyboardEvent('keydown', { key: 'Escape' });
    Object.defineProperty(legacyImeEvent, 'keyCode', { value: 229 });
    document.dispatchEvent(legacyImeEvent);
    expect(closedCount).toBe(0);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(closedCount).toBe(1);
  });

  it('orders stacked modals by z-index and closes only the top-most modal per Escape press', async () => {
    const bottomFixture = TestBed.createComponent(ModalHostComponent);
    bottomFixture.componentInstance.title.set('Bottom Modal');
    bottomFixture.componentInstance.open.set(true);
    bottomFixture.detectChanges();
    await bottomFixture.whenStable();

    const topFixture = TestBed.createComponent(ModalHostComponent);
    topFixture.componentInstance.title.set('Top Modal');
    topFixture.componentInstance.open.set(true);
    topFixture.detectChanges();
    await topFixture.whenStable();

    const bottomBackdrop = (bottomFixture.nativeElement as HTMLElement).querySelector(
      '.modal-backdrop',
    ) as HTMLElement;
    const topBackdrop = (topFixture.nativeElement as HTMLElement).querySelector(
      '.modal-backdrop',
    ) as HTMLElement;

    expect(bottomBackdrop.style.zIndex).toBe('900');
    expect(topBackdrop.style.zIndex).toBe('902');

    // First Escape closes only the top-most modal.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    topFixture.detectChanges();
    bottomFixture.detectChanges();
    await topFixture.whenStable();
    await bottomFixture.whenStable();

    expect(topFixture.componentInstance.open()).toBe(false);
    expect(bottomFixture.componentInstance.open()).toBe(true);

    // Second Escape now closes the bottom modal.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    bottomFixture.detectChanges();
    await bottomFixture.whenStable();

    expect(bottomFixture.componentInstance.open()).toBe(false);
  });
});
