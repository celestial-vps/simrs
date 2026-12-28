import { ScrollingModule } from '@angular/cdk/scrolling';
import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Directive,
  TemplateRef,
  computed,
  contentChildren,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, Subject, Subscription, debounceTime, distinctUntilChanged } from 'rxjs';

import { PagedResult, TableQuery } from '../../../core/models/api.models';
import { AppIconComponent } from '../app-icon/app-icon.component';
import { AppStatusBadgeComponent } from '../app-status-badge/app-status-badge.component';

export type ColumnType = 'text' | 'number' | 'currency' | 'date' | 'datetime' | 'badge' | 'boolean';

export interface TableColumn<T = any> {
  key: string;
  label: string;
  type?: ColumnType;
  sortable?: boolean;
  /** Lebar grid CSS, mis. '120px', '2fr', 'minmax(160px,1fr)'. Default 'minmax(120px,1fr)'. */
  width?: string;
  align?: 'left' | 'center' | 'right';
  /** Nilai turunan untuk sel; default mengambil row[key] (mendukung path "a.b.c"). */
  value?: (row: T) => unknown;
}

export interface TableFilter {
  key: string;
  label: string;
  options: { value: string; label: string }[];
}

/** Template sel kustom: <ng-template appCell="status" let-row>...</ng-template> */
@Directive({ selector: 'ng-template[appCell]' })
export class AppCellDirective {
  readonly appCell = input.required<string>();
  readonly template = inject(TemplateRef<{ $implicit: unknown; value: unknown }>);
}

/** Template kolom aksi: <ng-template appRowActions let-row>...</ng-template> */
@Directive({ selector: 'ng-template[appRowActions]' })
export class AppRowActionsDirective {
  readonly template = inject(TemplateRef<{ $implicit: unknown }>);
}

const currencyFmt = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0, maximumFractionDigits: 2 });
const numberFmt = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
const dateFmt = new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
const dateTimeFmt = new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/**
 * Tabel reusable dengan pagination server-side, pencarian, sort, filter, dan CDK virtual scroll.
 *
 *   <app-data-table [columns]="cols" [loader]="load" [filters]="filters" rowKey="id" #table>
 *     <ng-template appCell="is_active" let-row><app-status-badge [status]="row.is_active" /></ng-template>
 *     <ng-template appRowActions let-row><app-button size="sm" variant="ghost" (click)="edit(row)">Ubah</app-button></ng-template>
 *   </app-data-table>
 *
 *   load = (q: TableQuery) => this.api.getPage<User>('/users', q);
 *   // setelah simpan: this.table.reload();
 *
 * Mode klien: berikan `[data]` (tanpa loader); pencarian/sort/paginasi dilakukan di browser.
 */
@Component({
  selector: 'app-data-table',
  imports: [ScrollingModule, NgTemplateOutlet, AppIconComponent, AppStatusBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <!-- Toolbar -->
      @if (searchable() || filters().length || toolbar()) {
        <div class="flex flex-col gap-3 border-b border-slate-200 p-3 md:flex-row md:items-center md:justify-between">
          <div class="flex flex-1 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            @if (searchable()) {
              <div class="relative w-full sm:w-72">
                <span class="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">
                  <app-icon name="search" [size]="16" />
                </span>
                <input
                  type="search"
                  class="block w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm placeholder:text-slate-400 focus:border-primary-500 focus:outline-2 focus:outline-primary-500"
                  [placeholder]="searchPlaceholder()"
                  [value]="search()"
                  (input)="onSearch($any($event.target).value)"
                  aria-label="Cari"
                />
              </div>
            }
            @for (f of filters(); track f.key) {
              <select
                class="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-primary-500 focus:outline-2 focus:outline-primary-500 sm:w-auto"
                [attr.aria-label]="f.label"
                [value]="filterValues()[f.key] ?? ''"
                (change)="onFilter(f.key, $any($event.target).value)"
              >
                <option value="">{{ f.label }}: Semua</option>
                @for (o of f.options; track o.value) {
                  <option [value]="o.value" [selected]="filterValues()[f.key] === o.value">{{ o.label }}</option>
                }
              </select>
            }
          </div>
          <div class="flex flex-wrap items-center gap-2"><ng-content select="[toolbar]" /></div>
        </div>
      }

      <div class="scrollbar-thin overflow-x-auto">
        <div [style.min-width.px]="minWidth()">
          <!-- Header -->
          <div class="grid border-b border-slate-200 bg-slate-50 text-xs font-semibold tracking-wide text-slate-600 uppercase" [style.grid-template-columns]="gridTemplate()" role="row">
            @for (col of columns(); track col.key) {
              <div class="flex items-center px-4 py-3" [class]="alignClass(col)" role="columnheader" [attr.aria-sort]="ariaSort(col)">
                @if (col.sortable) {
                  <button type="button" class="inline-flex items-center gap-1 hover:text-primary-700" (click)="toggleSort(col)">
                    {{ col.label }}
                    <app-icon [name]="sortIcon(col)" [size]="14" [class.text-primary-600]="sortBy() === col.key" />
                  </button>
                } @else {
                  {{ col.label }}
                }
              </div>
            }
            @if (actions()) {
              <div class="px-4 py-3 text-right" role="columnheader">Aksi</div>
            }
          </div>

          <!-- Body -->
          @if (loading() && rows().length === 0) {
            @for (i of skeleton; track i) {
              <div class="grid border-b border-slate-100" [style.grid-template-columns]="gridTemplate()">
                @for (col of columns(); track col.key) {
                  <div class="px-4 py-4"><div class="h-3 w-3/4 animate-pulse rounded bg-slate-200"></div></div>
                }
                @if (actions()) {
                  <div class="px-4 py-4"></div>
                }
              </div>
            }
          } @else if (error()) {
            <div class="flex flex-col items-center gap-2 px-4 py-10 text-center text-sm text-red-600">
              <app-icon name="warning" [size]="28" />
              <p>{{ error() }}</p>
              <button type="button" class="font-medium text-primary-700 hover:underline" (click)="reload()">Coba lagi</button>
            </div>
          } @else if (rows().length === 0) {
            <div class="flex flex-col items-center gap-2 px-4 py-12 text-center text-sm text-slate-500">
              <app-icon name="database" [size]="28" class="text-slate-300" />
              <p>{{ emptyText() }}</p>
            </div>
          } @else {
            <cdk-virtual-scroll-viewport
              [itemSize]="rowHeight()"
              [style.height.px]="viewportHeight()"
              class="scrollbar-thin"
              [class.opacity-60]="loading()"
            >
              <div
                *cdkVirtualFor="let row of rows(); trackBy: trackRow; let odd = odd"
                class="grid items-center border-b border-slate-100 text-sm text-slate-700 hover:bg-primary-50/40"
                [class.bg-slate-50/50]="odd"
                [class.cursor-pointer]="rowClickable()"
                [style.grid-template-columns]="gridTemplate()"
                [style.height.px]="rowHeight()"
                role="row"
                (click)="rowClick.emit(row)"
              >
                @for (col of columns(); track col.key) {
                  <div class="truncate px-4" [class]="alignClass(col)" role="cell">
                    @if (cellTemplate(col.key); as tpl) {
                      <ng-container *ngTemplateOutlet="tpl; context: { $implicit: row, value: rawValue(row, col) }" />
                    } @else if (col.type === 'badge') {
                      <app-status-badge [status]="$any(rawValue(row, col))" size="sm" />
                    } @else if (col.type === 'boolean') {
                      <app-status-badge [status]="!!rawValue(row, col)" size="sm" [label]="rawValue(row, col) ? 'Ya' : 'Tidak'" />
                    } @else {
                      <span [title]="format(row, col)">{{ format(row, col) }}</span>
                    }
                  </div>
                }
                @if (actions(); as act) {
                  <div class="flex items-center justify-end gap-1 px-4" role="cell" (click)="$event.stopPropagation()">
                    <ng-container *ngTemplateOutlet="act.template; context: { $implicit: row }" />
                  </div>
                }
              </div>
            </cdk-virtual-scroll-viewport>
          }
        </div>
      </div>

      <!-- Paginasi -->
      @if (paginated()) {
        <div class="flex flex-col gap-3 border-t border-slate-200 px-4 py-3 text-sm text-slate-600 sm:flex-row sm:items-center sm:justify-between">
          <div class="flex items-center gap-2">
            <span>Tampil</span>
            <select
              class="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm focus:border-primary-500 focus:outline-primary-500"
              [value]="perPage()"
              (change)="onPerPage(+$any($event.target).value)"
              aria-label="Baris per halaman"
            >
              @for (n of pageSizes(); track n) {
                <option [value]="n" [selected]="n === perPage()">{{ n }}</option>
              }
            </select>
            <span>dari {{ totalLabel() }} data</span>
          </div>
          <div class="flex items-center gap-1">
            <button type="button" class="rounded-md p-1.5 hover:bg-slate-100 disabled:opacity-40" [disabled]="page() <= 1" (click)="goTo(1)" aria-label="Halaman pertama">
              <app-icon name="chevrons-left" [size]="16" />
            </button>
            <button type="button" class="rounded-md p-1.5 hover:bg-slate-100 disabled:opacity-40" [disabled]="page() <= 1" (click)="goTo(page() - 1)" aria-label="Sebelumnya">
              <app-icon name="chevron-left" [size]="16" />
            </button>
            <span class="px-2">Halaman {{ page() }} / {{ totalPages() || 1 }}</span>
            <button type="button" class="rounded-md p-1.5 hover:bg-slate-100 disabled:opacity-40" [disabled]="page() >= totalPages()" (click)="goTo(page() + 1)" aria-label="Berikutnya">
              <app-icon name="chevron-right" [size]="16" />
            </button>
            <button type="button" class="rounded-md p-1.5 hover:bg-slate-100 disabled:opacity-40" [disabled]="page() >= totalPages()" (click)="goTo(totalPages())" aria-label="Halaman terakhir">
              <app-icon name="chevrons-right" [size]="16" />
            </button>
          </div>
        </div>
      }
    </div>
  `,
})
export class AppDataTableComponent<T extends Record<string, any> = Record<string, any>> {
  private readonly destroyRef = inject(DestroyRef);

  readonly columns = input.required<TableColumn<T>[]>();
  /** Mode server: fungsi pemuat data. */
  readonly loader = input<(q: TableQuery) => Observable<PagedResult<T>>>();
  /** Mode klien: data lengkap. */
  readonly data = input<T[]>();
  readonly filters = input<TableFilter[]>([]);
  /** Parameter tambahan yang selalu dikirim ke loader (mis. rentang tanggal). Perubahan memicu muat ulang. */
  readonly extraParams = input<Record<string, string>>({});
  readonly rowKey = input<string>('id');
  readonly searchable = input(true);
  readonly searchPlaceholder = input('Cari...');
  readonly emptyText = input('Belum ada data');
  readonly paginated = input(true);
  readonly pageSizes = input([10, 20, 50, 100]);
  readonly initialPerPage = input(20);
  readonly rowHeight = input(52);
  readonly maxHeight = input(560);
  readonly rowClickable = input(false);
  /** Tampilkan baris toolbar walau tanpa pencarian/filter (untuk tombol yang diproyeksikan via [toolbar]). */
  readonly toolbar = input(true);

  readonly rowClick = output<T>();
  readonly queryChange = output<TableQuery>();

  private readonly cells = contentChildren(AppCellDirective);
  protected readonly actions = computed(() => this.actionsList()[0] ?? null);
  private readonly actionsList = contentChildren(AppRowActionsDirective);

  protected readonly rows = signal<T[]>([]);
  protected readonly total = signal(0);
  protected readonly totalPages = signal(0);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly page = signal(1);
  protected readonly perPage = signal(20);
  protected readonly search = signal('');
  protected readonly sortBy = signal('');
  protected readonly sortDir = signal<'asc' | 'desc'>('asc');
  protected readonly filterValues = signal<Record<string, string>>({});
  protected readonly skeleton = [1, 2, 3, 4, 5];

  protected readonly gridTemplate = computed(() => {
    const cols = this.columns().map((c) => c.width ?? 'minmax(120px,1fr)');
    if (this.actions()) cols.push('minmax(120px,auto)');
    return cols.join(' ');
  });

  protected readonly minWidth = computed(() => Math.max(640, this.columns().length * 140 + (this.actions() ? 140 : 0)));
  protected readonly viewportHeight = computed(() => Math.min(this.rows().length * this.rowHeight(), this.maxHeight()));
  protected readonly totalLabel = computed(() => numberFmt.format(this.total()));

  private readonly search$ = new Subject<string>();
  private loadSub?: Subscription;
  private initialized = false;

  constructor() {
    this.search$.pipe(debounceTime(350), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef)).subscribe((q) => {
      this.search.set(q);
      this.page.set(1);
      this.fetch();
    });

    // Muat ulang saat loader, data (mode klien), atau parameter tambahan berubah.
    effect(() => {
      this.loader();
      this.data();
      this.extraParams();
      untracked(() => {
        if (!this.initialized) {
          this.perPage.set(this.initialPerPage());
          this.initialized = true;
        }
        this.page.set(1);
        this.fetch();
      });
    });

    this.destroyRef.onDestroy(() => this.loadSub?.unsubscribe());
  }

  /** Muat ulang halaman saat ini (dipanggil setelah create/update/delete). */
  reload(): void {
    this.fetch();
  }

  /** Kembali ke halaman 1 dengan filter saat ini. */
  refresh(): void {
    this.page.set(1);
    this.fetch();
  }

  protected onSearch(q: string): void {
    this.search$.next(q.trim());
  }

  protected onFilter(key: string, value: string): void {
    this.filterValues.update((f) => {
      const next = { ...f };
      if (value) next[key] = value;
      else delete next[key];
      return next;
    });
    this.page.set(1);
    this.fetch();
  }

  protected toggleSort(col: TableColumn<T>): void {
    if (this.sortBy() === col.key) {
      if (this.sortDir() === 'asc') this.sortDir.set('desc');
      else {
        this.sortBy.set('');
        this.sortDir.set('asc');
      }
    } else {
      this.sortBy.set(col.key);
      this.sortDir.set('asc');
    }
    this.fetch();
  }

  protected goTo(p: number): void {
    const target = Math.min(Math.max(1, p), Math.max(1, this.totalPages()));
    if (target === this.page()) return;
    this.page.set(target);
    this.fetch();
  }

  protected onPerPage(n: number): void {
    this.perPage.set(n);
    this.page.set(1);
    this.fetch();
  }

  protected trackRow = (index: number, row: T): unknown => (row as Record<string, unknown>)[this.rowKey()] ?? index;

  protected cellTemplate(key: string): TemplateRef<unknown> | null {
    return this.cells().find((c) => c.appCell() === key)?.template ?? null;
  }

  protected rawValue(row: T, col: TableColumn<T>): unknown {
    if (col.value) return col.value(row);
    return col.key.split('.').reduce<unknown>((acc, k) => (acc == null ? acc : (acc as Record<string, unknown>)[k]), row);
  }

  protected format(row: T, col: TableColumn<T>): string {
    const v = this.rawValue(row, col);
    if (v === null || v === undefined || v === '') return '-';
    switch (col.type) {
      case 'currency': {
        const n = typeof v === 'number' ? v : Number(v);
        return Number.isFinite(n) ? currencyFmt.format(n) : String(v);
      }
      case 'number': {
        const n = typeof v === 'number' ? v : Number(v);
        return Number.isFinite(n) ? numberFmt.format(n) : String(v);
      }
      case 'date': {
        const d = new Date(String(v).length === 10 ? `${v}T00:00:00` : String(v));
        return isNaN(d.getTime()) ? String(v) : dateFmt.format(d);
      }
      case 'datetime': {
        const d = new Date(String(v));
        return isNaN(d.getTime()) ? String(v) : dateTimeFmt.format(d);
      }
      default:
        return String(v);
    }
  }

  protected alignClass(col: TableColumn<T>): string {
    const a = col.align ?? (col.type === 'currency' || col.type === 'number' ? 'right' : 'left');
    return a === 'right' ? 'justify-end text-right' : a === 'center' ? 'justify-center text-center' : '';
  }

  protected sortIcon(col: TableColumn<T>): string {
    if (this.sortBy() !== col.key) return 'arrow-up-down';
    return this.sortDir() === 'asc' ? 'arrow-up' : 'arrow-down';
  }

  protected ariaSort(col: TableColumn<T>): string | null {
    if (!col.sortable) return null;
    if (this.sortBy() !== col.key) return 'none';
    return this.sortDir() === 'asc' ? 'ascending' : 'descending';
  }

  private currentQuery(): TableQuery {
    return {
      page: this.page(),
      perPage: this.perPage(),
      search: this.search(),
      sortBy: this.sortBy(),
      sortDir: this.sortDir(),
      filters: { ...this.extraParams(), ...this.filterValues() },
    };
  }

  private fetch(): void {
    const q = this.currentQuery();
    this.queryChange.emit(q);
    const loader = this.loader();
    if (loader) {
      this.loadSub?.unsubscribe();
      this.loading.set(true);
      this.error.set(null);
      this.loadSub = loader(q).subscribe({
        next: (res) => {
          this.rows.set(res.items);
          this.total.set(res.total);
          this.totalPages.set(res.totalPages || Math.ceil(res.total / Math.max(1, q.perPage)));
          this.loading.set(false);
          // Halaman kosong setelah hapus data terakhir -> mundur satu halaman.
          if (res.items.length === 0 && q.page > 1 && res.total > 0) this.goTo(q.page - 1);
        },
        error: (e: { message?: string }) => {
          this.error.set(e?.message ?? 'Gagal memuat data');
          this.loading.set(false);
        },
      });
      return;
    }
    this.applyClientSide(q);
  }

  private applyClientSide(q: TableQuery): void {
    let list = [...(this.data() ?? [])];
    const needle = q.search.toLowerCase();
    if (needle) {
      list = list.filter((row) => this.columns().some((c) => String(this.rawValue(row, c) ?? '').toLowerCase().includes(needle)));
    }
    for (const [k, v] of Object.entries(this.filterValues())) {
      list = list.filter((row) => String((row as Record<string, unknown>)[k] ?? '') === v);
    }
    if (q.sortBy) {
      const col = this.columns().find((c) => c.key === q.sortBy);
      if (col) {
        const dir = q.sortDir === 'desc' ? -1 : 1;
        list.sort((a, b) => {
          const va = this.rawValue(a, col);
          const vb = this.rawValue(b, col);
          const na = Number(va);
          const nb = Number(vb);
          if (Number.isFinite(na) && Number.isFinite(nb) && va !== '' && vb !== '') return (na - nb) * dir;
          return String(va ?? '').localeCompare(String(vb ?? ''), 'id') * dir;
        });
      }
    }
    this.total.set(list.length);
    const pages = Math.max(1, Math.ceil(list.length / q.perPage));
    this.totalPages.set(pages);
    const start = this.paginated() ? (Math.min(q.page, pages) - 1) * q.perPage : 0;
    this.rows.set(this.paginated() ? list.slice(start, start + q.perPage) : list);
  }
}
