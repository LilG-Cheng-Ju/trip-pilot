import { CdkConnectedOverlay, CdkOverlayOrigin } from '@angular/cdk/overlay';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

import {
  CountryOption,
  findCountry,
  SUPPORTED_COUNTRIES,
} from '../core/constants/travel-options';
import { I18nService } from '../core/i18n/i18n.service';
import { TranslatePipe } from '../core/i18n/translate.pipe';
import { isImeComposing, readInputValue } from '../core/utils/form-events.utils';
import {
  DROPDOWN_OVERLAY_POSITIONS,
  isClickInsideElement,
} from '../core/utils/overlay-positions';

/** Reusable searchable country picker supporting single and multi-select modes with full keyboard navigation. */
@Component({
  selector: 'app-country-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CdkOverlayOrigin, CdkConnectedOverlay, TranslatePipe],
  template: `
    <div class="picker">
      <div
        #triggerEl
        cdkOverlayOrigin
        #pickerOrigin="cdkOverlayOrigin"
        class="selected-row"
        tabindex="0"
        role="combobox"
        aria-haspopup="listbox"
        [attr.aria-expanded]="open()"
        [attr.aria-label]="placeholder()"
        (click)="toggleOpen()"
        (keydown)="onTriggerKeydown($event)"
      >
        @if (selectedCodes().length === 0) {
          <span class="placeholder">{{ placeholder() }}</span>
        } @else if (!multiple()) {
          <span class="single-value">{{ labelFor(selectedCodes()[0]) }}</span>
        } @else {
          <div class="chips">
            @for (code of selectedCodes(); track $index) {
              <span class="chip">
                <span>{{ labelFor(code) }}</span>
                <button
                  type="button"
                  class="chip-x"
                  (click)="$event.stopPropagation(); removeCode(code)"
                  (keydown.enter)="$event.stopPropagation()"
                  (keydown.space)="$event.stopPropagation()"
                  aria-label="Remove"
                >
                  <span class="ms-icon sm" aria-hidden="true">close</span>
                </button>
              </span>
            }
          </div>
        }
        <span class="ms-icon chevron" aria-hidden="true">
          {{ open() ? 'expand_less' : 'expand_more' }}
        </span>
      </div>

      <ng-template
        cdkConnectedOverlay
        [cdkConnectedOverlayOrigin]="pickerOrigin"
        [cdkConnectedOverlayOpen]="open()"
        [cdkConnectedOverlayPositions]="overlayPositions"
        [cdkConnectedOverlayWidth]="dropdownWidth()"
        [cdkConnectedOverlayPush]="true"
        [cdkConnectedOverlayViewportMargin]="12"
        (overlayOutsideClick)="onOutsideClick($event)"
        (overlayKeydown)="onOverlayKeydown($event)"
        (detach)="open.set(false)"
      >
        <div class="dropdown">
          <div class="search-box">
            <span class="ms-icon sm search-icon" aria-hidden="true">search</span>
            <input
              #searchInput
              type="text"
              [value]="query()"
              (input)="onQueryInput($event)"
              (keydown)="onSearchKeydown($event)"
              [placeholder]="'countryPicker.searchPlaceholder' | t"
            />
          </div>
          <div class="options-list" role="listbox">
            @for (country of filteredCountries(); track country.code; let idx = $index) {
              <button
                type="button"
                role="option"
                class="option-item"
                [attr.aria-selected]="isSelected(country.code)"
                [class.selected]="isSelected(country.code)"
                [class.focused]="idx === activeIndex()"
                (mouseenter)="activeIndex.set(idx)"
                (click)="toggleCountry(country)"
              >
                <span>
                  {{ i18n.locale() === 'zh-TW' ? country.nameZh : country.nameEn }}
                  <small class="code">{{ country.code }}</small>
                </span>
                @if (isSelected(country.code)) {
                  <span class="ms-icon sm check" aria-hidden="true">check</span>
                }
              </button>
            } @empty {
              <p class="empty-opt">
                {{ 'countryPicker.empty' | t }}
              </p>
            }
          </div>
        </div>
      </ng-template>
    </div>
  `,
  styles: `
    .picker {
      position: relative;
    }
    .selected-row {
      min-height: 40px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 6px 10px 6px 12px;
      border: 1px solid var(--color-border);
      border-radius: var(--radius-sm);
      background: var(--color-surface);
      cursor: pointer;
      transition: border-color 140ms ease, box-shadow 140ms ease;
    }
    .selected-row:focus-visible {
      outline: 2px solid var(--color-accent);
      outline-offset: 2px;
      border-color: var(--color-primary);
      box-shadow: 0 0 0 3px var(--color-primary-tint);
    }
    .placeholder {
      color: var(--color-text-muted);
      font-size: 0.875rem;
      font-weight: 400;
    }
    .single-value {
      font-size: 0.875rem;
      font-weight: 400;
      line-height: 1.4;
      color: var(--color-text-primary);
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .chip {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 3px 9px;
      border-radius: var(--radius-xs);
      background: var(--color-primary);
      color: var(--color-text-on-primary);
      font-size: 0.78rem;
      font-weight: 600;
      line-height: 1.25;
    }
    .chip-x {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border: none;
      border-radius: var(--radius-xs);
      background: transparent;
      color: var(--color-text-on-primary);
      opacity: 0.85;
      padding: 0;
      cursor: pointer;
    }
    .chip-x:focus-visible {
      outline: 2px solid var(--color-accent-light);
      outline-offset: 2px;
    }
    .chevron {
      color: var(--color-text-muted);
      flex-shrink: 0;
    }
    .dropdown {
      width: 100%;
      border: 1px solid var(--color-border);
      border-radius: var(--radius-md);
      background: var(--color-surface);
      box-shadow: var(--shadow-float);
      overflow: hidden;
    }
    .search-box {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 8px 10px;
      border-bottom: 1px solid var(--color-border);
      background: var(--color-bg);
    }
    .search-box:focus-within {
      border-bottom-color: var(--color-primary);
      box-shadow: inset 0 -2px 0 var(--color-accent);
    }
    .search-icon {
      color: var(--color-text-muted);
    }
    .search-box input {
      width: 100%;
      height: auto;
      padding: 0;
      border: none;
      background: transparent;
      color: var(--color-text-primary);
      font: inherit;
      font-size: 0.875rem;
      outline: none;
      box-shadow: none;
    }
    .options-list {
      max-height: 210px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
    }
    .option-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 9px 12px;
      border: none;
      background: transparent;
      color: var(--color-text-primary);
      font: inherit;
      font-size: 0.875rem;
      text-align: left;
      cursor: pointer;
    }
    .option-item.focused {
      background: var(--color-bg);
    }
    .option-item:focus-visible {
      outline: 2px solid var(--color-accent);
      outline-offset: -2px;
      background: var(--color-bg);
    }
    @media (hover: hover) {
      .selected-row:hover {
        border-color: var(--color-border-strong);
      }
      .option-item:hover {
        background: var(--color-bg);
      }
    }
    .option-item.selected {
      background: var(--color-primary-tint);
      color: var(--color-heading);
      font-weight: 600;
    }
    .code {
      margin-left: 4px;
      color: var(--color-text-muted);
      font-family: var(--font-mono);
      font-size: 0.75rem;
    }
    .check {
      color: var(--color-primary);
    }
    .empty-opt {
      margin: 0;
      padding: 12px;
      text-align: center;
      font-size: 0.8125rem;
      color: var(--color-text-muted);
    }
  `,
})
export class AppCountryPickerComponent {
  protected readonly i18n = inject(I18nService);
  private readonly triggerEl = viewChild<ElementRef<HTMLElement>>('triggerEl');
  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');

  protected readonly overlayPositions = DROPDOWN_OVERLAY_POSITIONS;
  protected readonly dropdownWidth = signal<number | string>('auto');

  readonly selectedCodes = input<string[]>([]);
  readonly multiple = input(false);
  readonly placeholder = input('Select country');

  readonly selectionChange = output<string[]>();

  protected readonly open = signal(false);
  protected readonly query = signal('');
  protected readonly activeIndex = signal(0);

  protected onOutsideClick(event: MouseEvent): void {
    if (!isClickInsideElement(event, this.triggerEl()?.nativeElement)) {
      this.open.set(false);
    }
  }

  protected onOverlayKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.stopPropagation();
      this.open.set(false);
      this.triggerEl()?.nativeElement.focus();
    }
  }

  protected toggleOpen(): void {
    const next = !this.open();
    if (next) {
      this.openDropdown();
    } else {
      this.open.set(false);
    }
  }

  private openDropdown(): void {
    const width = this.triggerEl()?.nativeElement.getBoundingClientRect().width ?? 0;
    this.dropdownWidth.set(width > 0 ? width : 'auto');
    this.open.set(true);
    this.activeIndex.set(0);
    queueMicrotask(() => this.searchInput()?.nativeElement.focus());
  }

  protected onTriggerKeydown(event: KeyboardEvent): void {
    if (isImeComposing(event)) {
      return;
    }
    if (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowDown') {
      event.preventDefault();
      if (!this.open()) {
        this.openDropdown();
      } else {
        queueMicrotask(() => this.searchInput()?.nativeElement.focus());
      }
    } else if (event.key === 'Escape' && this.open()) {
      event.preventDefault();
      event.stopPropagation();
      this.open.set(false);
    }
  }

  protected onQueryInput(event: Event): void {
    this.query.set(readInputValue(event));
    this.activeIndex.set(0);
  }

  protected onSearchKeydown(event: KeyboardEvent): void {
    if (isImeComposing(event)) {
      return;
    }
    const list = this.filteredCountries();
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (list.length > 0) {
        this.activeIndex.update((idx) => (idx + 1) % list.length);
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (list.length > 0) {
        this.activeIndex.update((idx) => (idx - 1 + list.length) % list.length);
      }
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const target = list[this.activeIndex()];
      if (target) {
        this.toggleCountry(target);
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.open.set(false);
      this.triggerEl()?.nativeElement.focus();
    }
  }

  protected readonly filteredCountries = computed(() => {
    const q = this.query().trim().toLowerCase();
    if (!q) return SUPPORTED_COUNTRIES;
    return SUPPORTED_COUNTRIES.filter(
      (c) =>
        c.code.toLowerCase().includes(q) ||
        c.nameEn.toLowerCase().includes(q) ||
        c.nameZh.toLowerCase().includes(q),
    );
  });

  protected isSelected(code: string): boolean {
    return this.selectedCodes().includes(code);
  }

  protected labelFor(code: string): string {
    const match = findCountry(code);
    if (!match) return code;
    return this.i18n.locale() === 'zh-TW'
      ? `${match.nameZh} (${match.code})`
      : `${match.nameEn} (${match.code})`;
  }

  protected toggleCountry(country: CountryOption): void {
    if (!this.multiple()) {
      this.selectionChange.emit([country.code]);
      this.open.set(false);
      this.query.set('');
      this.triggerEl()?.nativeElement.focus();
      return;
    }
    const current = this.selectedCodes();
    const next = current.includes(country.code)
      ? current.filter((c) => c !== country.code)
      : [...current, country.code];
    this.selectionChange.emit(next);
  }

  protected removeCode(code: string): void {
    this.selectionChange.emit(this.selectedCodes().filter((c) => c !== code));
  }
}
