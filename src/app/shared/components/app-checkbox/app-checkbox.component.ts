import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { ControlValueAccessor, NgControl } from '@angular/forms';

let nextId = 0;

/**
 * Checkbox / toggle reusable untuk nilai boolean pada Reactive Forms.
 *   <app-checkbox formControlName="is_active" label="Aktif" />
 *   <app-checkbox formControlName="is_dpjp" label="DPJP" variant="switch" hint="Dokter penanggung jawab pasien" />
 */
@Component({
  selector: 'app-checkbox',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <label [for]="id" class="flex cursor-pointer items-start gap-3" [class.cursor-not-allowed]="isDisabled()" [class.opacity-60]="isDisabled()">
      @if (variant() === 'switch') {
        <span class="relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors" [class]="checked() ? 'bg-primary-600' : 'bg-slate-300'">
          <span class="inline-block h-4 w-4 rounded-full bg-white shadow transition-transform" [class]="checked() ? 'translate-x-4' : 'translate-x-0.5'"></span>
        </span>
        <input [id]="id" type="checkbox" class="sr-only" role="switch" [checked]="checked()" [disabled]="isDisabled()" (change)="toggle($any($event.target).checked)" (blur)="onTouched()" />
      } @else {
        <input
          [id]="id"
          type="checkbox"
          class="mt-0.5 h-4 w-4 rounded border-slate-300 text-primary-600 accent-primary-600 focus:outline-primary-500"
          [checked]="checked()"
          [disabled]="isDisabled()"
          (change)="toggle($any($event.target).checked)"
          (blur)="onTouched()"
        />
      }
      <span class="min-w-0">
        <span class="block text-sm font-medium text-slate-700">{{ label() }}</span>
        @if (hint()) {
          <span class="block text-xs text-slate-500">{{ hint() }}</span>
        }
      </span>
    </label>
  `,
})
export class AppCheckboxComponent implements ControlValueAccessor {
  protected readonly ngControl = inject(NgControl, { self: true, optional: true });

  readonly label = input.required<string>();
  readonly hint = input<string>();
  readonly variant = input<'checkbox' | 'switch'>('checkbox');

  protected readonly id = `app-checkbox-${++nextId}`;
  protected readonly checked = signal(false);
  protected readonly isDisabled = signal(false);

  private onChange: (v: boolean) => void = () => undefined;
  protected onTouched: () => void = () => undefined;

  constructor() {
    if (this.ngControl) this.ngControl.valueAccessor = this;
  }

  writeValue(v: unknown): void {
    this.checked.set(!!v);
  }

  registerOnChange(fn: (v: boolean) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.isDisabled.set(disabled);
  }

  protected toggle(v: boolean): void {
    this.checked.set(v);
    this.onChange(v);
  }
}
