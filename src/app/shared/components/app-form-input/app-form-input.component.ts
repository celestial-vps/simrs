import { ChangeDetectionStrategy, Component, DestroyRef, afterNextRender, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ControlValueAccessor, NgControl } from '@angular/forms';

let nextId = 0;

export type FormInputType = 'text' | 'number' | 'date' | 'datetime-local' | 'time' | 'email' | 'password' | 'tel' | 'textarea';

/**
 * Input form reusable (teks, angka, tanggal, textarea) dengan pesan validasi otomatis.
 * Bekerja dengan Reactive Forms (formControlName / [formControl]):
 *   <app-form-input label="Username" formControlName="username" [required]="true" />
 * Pesan error dibuat dari ValidationErrors (required, minlength, maxlength, min, max, email, pattern)
 * atau dari error `server` / `message` (string) yang diset dari respons 422 backend.
 */
@Component({
  selector: 'app-form-input',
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

    @if (type() === 'textarea') {
      <textarea
        [id]="id"
        class="block w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:outline-2 focus:outline-offset-0 disabled:cursor-not-allowed disabled:bg-slate-100"
        [class]="fieldClass()"
        [rows]="rows()"
        [placeholder]="placeholder()"
        [readOnly]="readonly()"
        [disabled]="isDisabled()"
        [attr.maxlength]="maxlength()"
        [attr.aria-invalid]="!!errorText()"
        [attr.aria-describedby]="describedBy()"
        [value]="value()"
        (input)="onInput($any($event.target).value)"
        (blur)="onBlur()"
      ></textarea>
    } @else {
      <div class="relative">
        <input
          [id]="id"
          class="block w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:outline-2 focus:outline-offset-0 disabled:cursor-not-allowed disabled:bg-slate-100"
          [class]="fieldClass()"
          [class.pr-10]="type() === 'password'"
          [type]="effectiveType()"
          [placeholder]="placeholder()"
          [readOnly]="readonly()"
          [disabled]="isDisabled()"
          [attr.maxlength]="maxlength()"
          [attr.min]="min()"
          [attr.max]="max()"
          [attr.step]="step()"
          [attr.autocomplete]="autocomplete()"
          [attr.aria-invalid]="!!errorText()"
          [attr.aria-describedby]="describedBy()"
          [value]="value()"
          (input)="onInput($any($event.target).value)"
          (blur)="onBlur()"
        />
        @if (type() === 'password') {
          <button
            type="button"
            class="absolute inset-y-0 right-0 flex items-center px-3 text-xs font-medium text-slate-500 hover:text-slate-700"
            (click)="showPassword.set(!showPassword())"
            [attr.aria-label]="showPassword() ? 'Sembunyikan password' : 'Tampilkan password'"
          >
            {{ showPassword() ? 'Sembunyi' : 'Lihat' }}
          </button>
        }
      </div>
    }

    @if (errorText()) {
      <p [id]="id + '-err'" class="mt-1 text-xs text-red-600" role="alert">{{ errorText() }}</p>
    } @else if (hint()) {
      <p [id]="id + '-hint'" class="mt-1 text-xs text-slate-500">{{ hint() }}</p>
    }
  `,
})
export class AppFormInputComponent implements ControlValueAccessor {
  protected readonly ngControl = inject(NgControl, { self: true, optional: true });
  private readonly destroyRef = inject(DestroyRef);

  readonly label = input<string>();
  readonly type = input<FormInputType>('text');
  readonly placeholder = input('');
  readonly hint = input<string>();
  readonly required = input(false);
  readonly readonly = input(false);
  readonly rows = input(3);
  readonly maxlength = input<number>();
  readonly min = input<number | string>();
  readonly max = input<number | string>();
  readonly step = input<number | string>();
  readonly autocomplete = input<string>();
  /** Pesan error manual (menimpa error otomatis). */
  readonly error = input<string>();

  protected readonly id = `app-input-${++nextId}`;
  protected readonly value = signal<string>('');
  protected readonly isDisabled = signal(false);
  protected readonly showPassword = signal(false);
  /** Dinaikkan setiap status control berubah supaya computed error ikut dievaluasi (zoneless). */
  private readonly tick = signal(0);

  protected readonly effectiveType = computed(() => (this.type() === 'password' && this.showPassword() ? 'text' : this.type()));

  protected readonly errorText = computed(() => {
    this.tick();
    const manual = this.error();
    if (manual) return manual;
    const c = this.ngControl?.control;
    if (!c || !c.invalid || !(c.touched || c.dirty)) return '';
    return this.messageFor(c.errors ?? {});
  });

  protected readonly fieldClass = computed(() =>
    this.errorText()
      ? 'border-red-400 focus:outline-red-500'
      : 'border-slate-300 focus:border-primary-500 focus:outline-primary-500',
  );

  protected readonly describedBy = computed(() => (this.errorText() ? `${this.id}-err` : this.hint() ? `${this.id}-hint` : null));

  private onChange: (v: unknown) => void = () => undefined;
  private onTouched: () => void = () => undefined;

  constructor() {
    if (this.ngControl) this.ngControl.valueAccessor = this;

    // Pantau seluruh event control (status, touched, pristine, value) agar pesan error ikut diperbarui.
    afterNextRender(() => {
      const control = this.ngControl?.control;
      if (!control) return;
      control.events.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.tick.update((n) => n + 1));
      this.tick.update((n) => n + 1);
    });
  }

  writeValue(v: unknown): void {
    this.value.set(v === null || v === undefined ? '' : String(v));
  }

  registerOnChange(fn: (v: unknown) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.isDisabled.set(disabled);
  }

  protected onInput(raw: string): void {
    this.value.set(raw);
    if (this.type() === 'number') {
      this.onChange(raw === '' ? null : Number(raw));
    } else {
      this.onChange(raw === '' ? null : raw);
    }
  }

  protected onBlur(): void {
    this.onTouched();
    this.tick.update((n) => n + 1);
  }

  private messageFor(errors: Record<string, unknown>): string {
    const e = errors;
    if (typeof e['server'] === 'string') return e['server'];
    if (typeof e['message'] === 'string') return e['message'];
    if (e['required']) return 'Wajib diisi';
    if (e['email']) return 'Format email tidak valid';
    if (e['minlength']) return `Minimal ${(e['minlength'] as { requiredLength: number }).requiredLength} karakter`;
    if (e['maxlength']) return `Maksimal ${(e['maxlength'] as { requiredLength: number }).requiredLength} karakter`;
    if (e['min']) return `Nilai minimal ${(e['min'] as { min: number }).min}`;
    if (e['max']) return `Nilai maksimal ${(e['max'] as { max: number }).max}`;
    if (e['pattern']) return 'Format tidak sesuai';
    return 'Nilai tidak valid';
  }
}
