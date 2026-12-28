import { ChangeDetectionStrategy, Component, DestroyRef, afterNextRender, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ControlValueAccessor, NgControl } from '@angular/forms';

let nextId = 0;

/**
 * Input nominal Rupiah/desimal dengan pemisah ribuan otomatis (format id-ID: 1.234.567,89).
 * Nilai pada FormControl bertipe `number | null` (cocok dengan NUMERIC(18,2) di backend; maksimal 2 desimal).
 *   <app-currency-input label="Tarif Jasa Sarana" formControlName="jasa_sarana" [decimals]="2" />
 */
@Component({
  selector: 'app-currency-input',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (label()) {
      <label [for]="id" class="mb-1 block text-sm font-medium text-slate-700">
        {{ label() }}
        @if (required()) {
          <span class="text-red-600" aria-hidden="true">*</span>
        }
      </label>
    }
    <div class="relative">
      @if (prefix()) {
        <span class="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-sm font-medium text-slate-500">{{ prefix() }}</span>
      }
      <input
        #field
        [id]="id"
        type="text"
        inputmode="decimal"
        autocomplete="off"
        class="block w-full rounded-lg border bg-white py-2 pr-3 text-right text-sm tabular-nums text-slate-900 shadow-sm placeholder:text-slate-400 focus:outline-2 focus:outline-offset-0 disabled:cursor-not-allowed disabled:bg-slate-100"
        [class]="fieldClass()"
        [class.pl-10]="!!prefix()"
        [class.pl-3]="!prefix()"
        [placeholder]="placeholder()"
        [readOnly]="readonly()"
        [disabled]="isDisabled()"
        [attr.aria-invalid]="!!errorText()"
        [value]="display()"
        (input)="onInput(field)"
        (blur)="onBlur()"
      />
    </div>
    @if (errorText()) {
      <p class="mt-1 text-xs text-red-600" role="alert">{{ errorText() }}</p>
    } @else if (hint()) {
      <p class="mt-1 text-xs text-slate-500">{{ hint() }}</p>
    }
  `,
})
export class AppCurrencyInputComponent implements ControlValueAccessor {
  protected readonly ngControl = inject(NgControl, { self: true, optional: true });
  private readonly destroyRef = inject(DestroyRef);

  readonly label = input<string>();
  readonly placeholder = input('0');
  readonly hint = input<string>();
  readonly prefix = input<string>('Rp');
  readonly required = input(false);
  readonly readonly = input(false);
  /** Jumlah desimal maksimum (0-2). Rupiah umumnya 0; tarif & jurnal memakai 2. */
  readonly decimals = input(2);
  readonly allowNegative = input(false);
  readonly min = input<number>();
  readonly max = input<number>();
  readonly error = input<string>();

  protected readonly id = `app-currency-${++nextId}`;
  protected readonly display = signal('');
  protected readonly isDisabled = signal(false);
  private readonly tick = signal(0);

  protected readonly errorText = computed(() => {
    this.tick();
    const manual = this.error();
    if (manual) return manual;
    const c = this.ngControl?.control;
    if (!c || !c.invalid || !(c.touched || c.dirty)) return '';
    const e = c.errors ?? {};
    if (typeof e['server'] === 'string') return e['server'];
    if (e['required']) return 'Wajib diisi';
    if (e['min']) return `Nilai minimal ${this.format((e['min'] as { min: number }).min)}`;
    if (e['max']) return `Nilai maksimal ${this.format((e['max'] as { max: number }).max)}`;
    return 'Nilai tidak valid';
  });

  protected readonly fieldClass = computed(() =>
    this.errorText() ? 'border-red-400 focus:outline-red-500' : 'border-slate-300 focus:border-primary-500 focus:outline-primary-500',
  );

  private onChange: (v: number | null) => void = () => undefined;
  private onTouched: () => void = () => undefined;

  constructor() {
    if (this.ngControl) this.ngControl.valueAccessor = this;
    afterNextRender(() => {
      const control = this.ngControl?.control;
      if (!control) return;
      control.events.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.tick.update((n) => n + 1));
    });
  }

  writeValue(v: unknown): void {
    if (v === null || v === undefined || v === '') {
      this.display.set('');
      return;
    }
    const n = typeof v === 'number' ? v : Number(v);
    this.display.set(Number.isFinite(n) ? this.format(n) : '');
  }

  registerOnChange(fn: (v: number | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.isDisabled.set(disabled);
  }

  protected onInput(el: HTMLInputElement): void {
    const caret = el.selectionStart ?? el.value.length;
    // Hitung berapa karakter bermakna (angka, koma, minus) berada sebelum kursor.
    const significantBefore = this.countSignificant(el.value.slice(0, caret));

    const { text, value } = this.parse(el.value);
    this.display.set(text);
    el.value = text;

    // Pulihkan posisi kursor setelah pemformatan ulang.
    let pos = 0;
    let seen = 0;
    while (pos < text.length && seen < significantBefore) {
      if (/[0-9,\-]/.test(text[pos])) seen++;
      pos++;
    }
    el.setSelectionRange(pos, pos);

    this.onChange(value);
  }

  protected onBlur(): void {
    const { value } = this.parse(this.display());
    // Rapikan tampilan (mis. "1.234," -> "1.234").
    this.display.set(value === null ? '' : this.format(value));
    this.onTouched();
    this.tick.update((n) => n + 1);
  }

  private parse(raw: string): { text: string; value: number | null } {
    const negative = this.allowNegative() && raw.trim().startsWith('-');
    const commaIndex = raw.indexOf(',');
    const intPart = (commaIndex >= 0 ? raw.slice(0, commaIndex) : raw).replace(/\D/g, '').replace(/^0+(?=\d)/, '');
    const maxDec = Math.max(0, Math.min(2, this.decimals()));
    const hasComma = maxDec > 0 && commaIndex >= 0;
    const decPart = hasComma ? raw.slice(commaIndex + 1).replace(/\D/g, '').slice(0, maxDec) : '';

    if (intPart === '' && !hasComma) {
      return { text: negative ? '-' : '', value: null };
    }
    const grouped = (intPart === '' ? '0' : intPart).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    const text = `${negative ? '-' : ''}${grouped}${hasComma ? ',' + decPart : ''}`;

    let value = Number(`${intPart === '' ? '0' : intPart}${decPart ? '.' + decPart : ''}`);
    if (negative) value = -value;
    const min = this.min();
    const max = this.max();
    if (min !== undefined && value < min) return { text, value };
    if (max !== undefined && value > max) return { text, value };
    return { text, value: Number.isFinite(value) ? value : null };
  }

  private format(n: number): string {
    return new Intl.NumberFormat('id-ID', {
      minimumFractionDigits: 0,
      maximumFractionDigits: Math.max(0, Math.min(2, this.decimals())),
    }).format(n);
  }

  private countSignificant(s: string): number {
    let n = 0;
    for (const ch of s) if (/[0-9,\-]/.test(ch)) n++;
    return n;
  }
}
