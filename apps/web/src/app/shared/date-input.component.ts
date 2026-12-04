import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  output,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import {
  MatDatepickerInput,
  MatDatepickerInputEvent,
  MatDatepickerModule,
} from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';

import {
  formatIsoDateString,
  parseIsoDateString,
} from '../core/config/material-date-formats';
import { TranslatePipe } from '../core/i18n/translate.pipe';

/** Material 3 date input supporting direct YYYY-MM-DD entry, clear button, or compact calendar trigger. */
@Component({
  selector: 'app-date-input',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatDatepickerModule, MatFormFieldModule, MatInputModule, TranslatePipe],
  template: `
    @if (variant() === 'trigger') {
      <div class="trigger-anchor" [class.has-value]="!!value()" [class.compact]="compact()">
        <input
          #dateInput
          [matDatepicker]="picker"
          [name]="name()"
          [value]="parsedDate()"
          (dateInput)="onDateEvent($event)"
          (dateChange)="onDateEvent($event)"
          class="sr-date-input"
          tabindex="-1"
          aria-hidden="true"
        />
        <button
          type="button"
          class="date-trigger-btn"
          [class.has-value]="!!value()"
          [class.compact]="compact()"
          [attr.aria-label]="triggerLabel()"
          [title]="triggerLabel()"
          (click)="picker.open()"
        >
          <span class="ms-icon sm" aria-hidden="true">calendar_today</span>
          @if (value()) {
            <span class="trigger-date-label font-mono tabular-nums">
              {{ shortDateLabel() }}
            </span>
          }
        </button>
        @if (allowClear() && value()) {
          <button
            type="button"
            class="trigger-clear-btn clear-btn"
            [class.compact]="compact()"
            (click)="$event.stopPropagation(); clearDate()"
            [attr.aria-label]="'common.clear' | t"
          >
            <span class="ms-icon sm" aria-hidden="true">close</span>
          </button>
        }
        <mat-datepicker #picker />
      </div>
    } @else {
      <mat-form-field class="date-field" appearance="outline" subscriptSizing="dynamic">
        <input
          #dateInput
          matInput
          [matDatepicker]="picker"
          [name]="name()"
          [value]="parsedDate()"
          (dateInput)="onDateEvent($event)"
          (dateChange)="onDateEvent($event)"
          [placeholder]="placeholder()"
          autocomplete="off"
          [attr.aria-label]="ariaLabel()"
        />
        @if (allowClear() && value()) {
          <button
            type="button"
            matIconButton
            matIconSuffix
            class="clear-btn"
            (click)="$event.stopPropagation(); clearDate()"
            [attr.aria-label]="'common.clear' | t"
          >
            <span class="ms-icon sm" aria-hidden="true">close</span>
          </button>
        }
        <mat-datepicker-toggle matIconSuffix [for]="picker">
          <span matDatepickerToggleIcon class="ms-icon sm" aria-hidden="true">calendar_today</span>
        </mat-datepicker-toggle>
        <mat-datepicker #picker />
      </mat-form-field>
    }
  `,
  styles: `
    :host {
      display: block;
      width: 100%;
    }
    :host:has(.trigger-anchor) {
      width: auto;
      flex-shrink: 0;
    }
    .date-field {
      width: 100%;
    }
    .date-field input {
      font-variant-numeric: tabular-nums;
    }
    .clear-btn {
      color: var(--color-text-secondary);
    }

    .trigger-anchor {
      position: relative;
      display: inline-flex;
      align-items: center;
      height: var(--date-trigger-height, 40px);
      border: 1px solid var(--color-input-border);
      border-radius: var(--radius-sm);
      background: var(--color-surface);
      color: var(--color-text-secondary);
      transition: border-color 140ms ease, background-color 140ms ease, color 140ms ease;
    }
    .trigger-anchor:hover {
      border-color: var(--color-border-strong);
      color: var(--color-primary);
    }
    .trigger-anchor.has-value {
      border-color: var(--color-accent-border);
      background: var(--color-accent-soft);
      color: var(--color-accent-ink);
    }
    .trigger-anchor.compact {
      height: 34px;
    }
    .sr-date-input {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      opacity: 0;
      pointer-events: none;
      border: 0;
      padding: 0;
      margin: 0;
    }
    .date-trigger-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      height: 100%;
      min-width: var(--date-trigger-height, 40px);
      padding: 0 10px;
      border: 0;
      background: transparent;
      color: inherit;
      font: inherit;
      font-size: 0.78rem;
      font-weight: 600;
      white-space: nowrap;
      cursor: pointer;
    }
    .date-trigger-btn.compact {
      min-width: 34px;
      padding: 0 8px;
    }
    .trigger-clear-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 32px;
      height: 100%;
      padding: 0 8px 0 0;
      border: 0;
      background: transparent;
      color: inherit;
      opacity: 0.75;
      cursor: pointer;
    }
    .trigger-clear-btn:hover {
      opacity: 1;
    }
  `,
})
export class AppDateInputComponent {
  readonly value = input('');
  readonly name = input('');
  readonly placeholder = input('YYYY-MM-DD');
  readonly ariaLabel = input('Date');
  readonly allowClear = input(false);
  readonly variant = input<'field' | 'trigger'>('field');
  readonly compact = input(false);
  readonly valueChange = output<string>();

  protected readonly parsedDate = computed<Date | null>(() => parseIsoDateString(this.value()));
  protected readonly triggerLabel = computed(() => {
    const val = this.value().trim();
    return val ? `${this.ariaLabel()}: ${val}` : this.ariaLabel();
  });
  protected readonly shortDateLabel = computed(() => {
    const val = this.value().trim();
    const parts = val.slice(0, 10).split('-');
    return parts.length === 3 ? `${parts[1]}/${parts[2]}` : val;
  });

  private readonly dateInput = viewChild.required<ElementRef<HTMLInputElement>>('dateInput');
  private readonly pickerInput = viewChild.required<MatDatepickerInput<Date>>(MatDatepickerInput);

  protected onDateEvent(event: MatDatepickerInputEvent<Date>): void {
    const raw = this.dateInput().nativeElement.value.trim();
    if (!raw) {
      if (this.value() !== '') {
        this.valueChange.emit('');
      }
      return;
    }
    const next = event.value;
    if (next instanceof Date && !Number.isNaN(next.getTime())) {
      const formatted = formatIsoDateString(next);
      if (formatted !== this.value()) {
        this.valueChange.emit(formatted);
      }
    }
  }

  protected clearDate(): void {
    this.pickerInput().value = null;
    this.dateInput().nativeElement.value = '';
    if (this.value() !== '') {
      this.valueChange.emit('');
    }
  }
}
