import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition } from '@angular/cdk/overlay';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ControlValueAccessor, NgControl } from '@angular/forms';
import { Observable, Subject, catchError, debounce, distinctUntilChanged, of, switchMap, tap, timer } from 'rxjs';

import { AppIconComponent } from '../app-icon/app-icon.component';

let nextId = 0;

export interface SelectOption<T = unknown> {
  value: string | number;
  label: string;
  description?: string;
  data?: T;
}

/**
 * Dropdown autocomplete async (cari Pasien, Obat, ICD-10, Dokter, COA, ...) atau daftar statis.
 *
 *   <app-select-search label="Dokter" formControlName="employee_id" [fetcher]="searchDoctors" [resolver]="resolveDoctor" />
 *   <app-select-search label="Skema" formControlName="scheme_type" [options]="schemeOptions" [searchable]="false" />
 *
 * `fetcher` dipanggil (debounce) setiap kali user mengetik. `resolver` dipakai untuk menampilkan label nilai awal saat edit.
 */
@Component({
  selector: 'app-select-search',
  imports: [CdkConnectedOverlay, CdkOverlayOrigin, AppIconComponent],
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

    <div
      cdkOverlayOrigin
      #origin="cdkOverlayOrigin"
      class="relative flex items-center rounded-lg border bg-white shadow-sm focus-within:outline-2 focus-within:outline-primary-500"
      [class]="wrapperClass()"
      [class.bg-slate-100]="isDisabled()"
    >
      <input
        #field
        [id]="id"
        type="text"
        role="combobox"
        autocomplete="off"
        class="block w-full rounded-lg bg-transparent px-3 py-2 pr-16 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none disabled:cursor-not-allowed"
        [class.cursor-pointer]="!searchable()"
        [readOnly]="!searchable()"
        [placeholder]="selected() ? '' : placeholder()"
        [disabled]="isDisabled()"
        [value]="open() && searchable() ? query() : (selected()?.label ?? '')"
        [attr.aria-expanded]="open()"
        [attr.aria-controls]="id + '-list'"
        [attr.aria-invalid]="!!errorText()"
        (focus)="openList()"
        (click)="openList()"
        (input)="onType($any($event.target).value)"
        (keydown)="onKeydown($event)"
        (blur)="markTouched()"
      />
      <div class="absolute inset-y-0 right-0 flex items-center gap-1 pr-2 text-slate-400">
        @if (loading()) {
          <svg class="h-4 w-4 animate-spin text-primary-600" viewBox="0 0 24 24" fill="none" aria-label="Memuat">
            <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
            <path class="opacity-90" fill="currentColor" d="M4 12a8 8 0 0 1 8-8v4a4 4 0 0 0-4 4H4z"></path>
          </svg>
        }
        @if (clearable() && selected() && !isDisabled()) {
          <button
            type="button"
            class="rounded p-1 hover:bg-slate-100 hover:text-slate-600"
            aria-label="Hapus pilihan"
            (mousedown)="$event.preventDefault()"
            (click)="clear()"
          >
            <app-icon name="x" [size]="14" />
          </button>
        }
        <app-icon name="chevron-down" [size]="16" />
      </div>
    </div>

    <ng-template
      cdkConnectedOverlay
      [cdkConnectedOverlayOrigin]="origin"
      [cdkConnectedOverlayOpen]="open()"
      [cdkConnectedOverlayWidth]="overlayWidth()"
      [cdkConnectedOverlayPositions]="positions"
      (overlayOutsideClick)="onOutside($event)"
      (detach)="open.set(false)"
    >
      <ul [id]="id + '-list'" role="listbox" class="scrollbar-thin mt-1 max-h-64 w-full overflow-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
        @if (results().length === 0) {
          <li class="px-3 py-2 text-sm text-slate-500">{{ loading() ? 'Mencari...' : hintEmpty() }}</li>
        }
        @for (opt of results(); track opt.value; let i = $index) {
          <li
            role="option"
            class="cursor-pointer px-3 py-2 text-sm"
            [class.bg-primary-50]="i === highlighted()"
            [class.text-primary-800]="i === highlighted()"
            [attr.aria-selected]="selected()?.value === opt.value"
            (mousedown)="$event.preventDefault()"
            (mouseenter)="highlighted.set(i)"
            (click)="choose(opt)"
          >
            <div class="flex items-center justify-between gap-2">
              <span class="truncate" [class.font-semibold]="selected()?.value === opt.value">{{ opt.label }}</span>
              @if (selected()?.value === opt.value) {
                <app-icon name="check" [size]="14" />
              }
            </div>
            @if (opt.description) {
              <div class="truncate text-xs text-slate-500">{{ opt.description }}</div>
            }
          </li>
        }
      </ul>
    </ng-template>

    @if (errorText()) {
      <p class="mt-1 text-xs text-red-600" role="alert">{{ errorText() }}</p>
    } @else if (hint()) {
      <p class="mt-1 text-xs text-slate-500">{{ hint() }}</p>
    }
  `,
})
export class AppSelectSearchComponent implements ControlValueAccessor {
  protected readonly ngControl = inject(NgControl, { self: true, optional: true });
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly fieldRef = viewChild.required<ElementRef<HTMLInputElement>>('field');

  readonly label = input<string>();
  readonly placeholder = input('Pilih...');
  readonly hint = input<string>();
  readonly required = input(false);
  readonly clearable = input(true);
  /** false = dropdown biasa tanpa ketik pencarian. */
  readonly searchable = input(true);
  readonly error = input<string>();
  readonly emptyText = input('Data tidak ditemukan');
  readonly fetcher = input<(query: string) => Observable<SelectOption[]>>();
  readonly options = input<SelectOption[]>([]);
  readonly resolver = input<(value: string | number) => Observable<SelectOption | null>>();
  readonly selectedLabel = input<string>();
  readonly minChars = input(0);
  readonly debounceMs = input(300);

  readonly selectionChange = output<SelectOption | null>();

  protected readonly id = `app-select-${++nextId}`;
  protected readonly open = signal(false);
  protected readonly query = signal('');
  protected readonly results = signal<SelectOption[]>([]);
  protected readonly loading = signal(false);
  protected readonly highlighted = signal(0);
  protected readonly selected = signal<SelectOption | null>(null);
  protected readonly isDisabled = signal(false);
  protected readonly overlayWidth = signal(240);
  private readonly tick = signal(0);

  protected readonly positions: ConnectedPosition[] = [
    { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top' },
    { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom' },
  ];

  protected readonly errorText = computed(() => {
    this.tick();
    const manual = this.error();
    if (manual) return manual;
    const c = this.ngControl?.control;
    if (!c || !c.invalid || !(c.touched || c.dirty)) return '';
    const e = c.errors ?? {};
    if (typeof e['server'] === 'string') return e['server'];
    return e['required'] ? 'Wajib dipilih' : 'Pilihan tidak valid';
  });

  protected readonly wrapperClass = computed(() =>
    this.errorText() ? 'border-red-400' : 'border-slate-300 focus-within:border-primary-500',
  );

  protected readonly hintEmpty = computed(() =>
    this.fetcher() && this.query().length < this.minChars() ? `Ketik minimal ${this.minChars()} karakter` : this.emptyText(),
  );

  private readonly search$ = new Subject<string>();
  private pendingValue: string | number | null = null;
  private onChange: (v: string | number | null) => void = () => undefined;
  private onTouchedFn: () => void = () => undefined;

  constructor() {
    if (this.ngControl) this.ngControl.valueAccessor = this;

    this.search$
      .pipe(
        debounce(() => timer(this.debounceMs())),
        distinctUntilChanged(),
        tap(() => this.loading.set(true)),
        switchMap((q) => this.runSearch(q)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((items) => {
        this.results.set(items);
        this.highlighted.set(0);
        this.loading.set(false);
      });

    // Daftar statis berubah -> perbarui hasil & label terpilih.
    effect(() => {
      const opts = this.options();
      untracked(() => {
        if (!this.fetcher()) this.results.set(this.filterStatic(this.query()));
        const v = this.pendingValue;
        if (v !== null && v !== undefined && v !== '') {
          const found = opts.find((o) => o.value === v);
          if (found) this.selected.set(found);
        }
      });
    });

    afterNextRender(() => {
      const control = this.ngControl?.control;
      if (control) control.events.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.tick.update((n) => n + 1));
    });
  }

  writeValue(value: string | number | null): void {
    this.pendingValue = value;
    if (value === null || value === undefined || value === '') {
      this.selected.set(null);
      return;
    }
    if (this.selected()?.value === value) return;
    const known = this.options().find((o) => o.value === value) ?? this.results().find((o) => o.value === value);
    if (known) {
      this.selected.set(known);
      return;
    }
    const resolver = this.resolver();
    if (resolver) {
      resolver(value)
        .pipe(catchError(() => of(null)), takeUntilDestroyed(this.destroyRef))
        .subscribe((opt) => {
          if (this.pendingValue === value) this.selected.set(opt ?? { value, label: String(value) });
        });
      return;
    }
    this.selected.set({ value, label: this.selectedLabel() ?? String(value) });
  }

  registerOnChange(fn: (v: string | number | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouchedFn = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.isDisabled.set(disabled);
  }

  protected openList(): void {
    if (this.isDisabled() || this.open()) return;
    this.overlayWidth.set((this.host.nativeElement as HTMLElement).getBoundingClientRect().width || 240);
    this.query.set('');
    this.open.set(true);
    this.triggerSearch('');
  }

  protected onType(text: string): void {
    this.query.set(text);
    this.open.set(true);
    this.triggerSearch(text);
  }

  protected choose(opt: SelectOption): void {
    this.selected.set(opt);
    this.pendingValue = opt.value;
    this.onChange(opt.value);
    this.selectionChange.emit(opt);
    this.open.set(false);
  }

  protected clear(): void {
    this.selected.set(null);
    this.pendingValue = null;
    this.onChange(null);
    this.selectionChange.emit(null);
    this.query.set('');
    this.fieldRef().nativeElement.focus();
  }

  protected markTouched(): void {
    this.onTouchedFn();
    this.tick.update((n) => n + 1);
  }

  protected onOutside(event: MouseEvent): void {
    if (!(this.host.nativeElement as HTMLElement).contains(event.target as Node)) this.open.set(false);
  }

  protected onKeydown(e: KeyboardEvent): void {
    const list = this.results();
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        if (!this.open()) this.openList();
        else this.highlighted.update((i) => Math.min(i + 1, Math.max(list.length - 1, 0)));
        break;
      case 'ArrowUp':
        e.preventDefault();
        this.highlighted.update((i) => Math.max(i - 1, 0));
        break;
      case 'Enter':
        if (this.open() && list[this.highlighted()]) {
          e.preventDefault();
          this.choose(list[this.highlighted()]);
        }
        break;
      case 'Escape':
        if (this.open()) {
          e.preventDefault();
          this.open.set(false);
        }
        break;
      case 'Tab':
        this.open.set(false);
        break;
    }
  }

  private triggerSearch(q: string): void {
    if (this.fetcher()) {
      if (q.length < this.minChars()) {
        this.results.set([]);
        this.loading.set(false);
        return;
      }
      this.search$.next(q);
    } else {
      this.results.set(this.filterStatic(q));
      this.highlighted.set(0);
    }
  }

  private runSearch(q: string): Observable<SelectOption[]> {
    const fetcher = this.fetcher();
    if (!fetcher) return of(this.filterStatic(q));
    return fetcher(q).pipe(catchError(() => of([] as SelectOption[])));
  }

  private filterStatic(q: string): SelectOption[] {
    const needle = q.trim().toLowerCase();
    const all = this.options();
    if (!needle) return all;
    return all.filter((o) => o.label.toLowerCase().includes(needle) || (o.description ?? '').toLowerCase().includes(needle));
  }
}
