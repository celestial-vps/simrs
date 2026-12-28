import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, FormControl, FormRecord, ReactiveFormsModule, Validators } from '@angular/forms';

import { HasPermissionDirective } from '../../core/directives/has-permission.directive';
import { ApiError, TableQuery } from '../../core/models/api.models';
import { ApiService } from '../../core/services/api.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { ToastService } from '../../core/services/toast.service';
import {
  AppButtonComponent,
  AppCardWidgetComponent,
  AppCellDirective,
  AppCheckboxComponent,
  AppCurrencyInputComponent,
  AppDataTableComponent,
  AppFormInputComponent,
  AppModalComponent,
  AppPageHeaderComponent,
  AppRowActionsDirective,
  AppSelectSearchComponent,
  AppStatusBadgeComponent,
  AppTabsComponent,
  SelectOption,
  TabItem,
  TableColumn,
  TableFilter,
  applyServerErrors,
} from '../../shared';
import { HrisLookupService } from './hris-lookup.service';
import { EmployeeRemunIndex, KPIScore, REMUN_CATEGORIES, RemunIndex, RemunPointsRow, RemunSimulation, formatRupiah, labelOf, toNumber, todayISO } from './hris.models';

@Component({
  selector: 'app-remuneration-page',
  imports: [
    ReactiveFormsModule,
    HasPermissionDirective,
    AppPageHeaderComponent,
    AppTabsComponent,
    AppDataTableComponent,
    AppCellDirective,
    AppRowActionsDirective,
    AppButtonComponent,
    AppModalComponent,
    AppFormInputComponent,
    AppCurrencyInputComponent,
    AppSelectSearchComponent,
    AppCheckboxComponent,
    AppStatusBadgeComponent,
    AppCardWidgetComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Remunerasi Non-Dokter" subtitle="Pembagian jasa pelayanan berbasis poin (jabatan, risiko, pendidikan, masa kerja) x faktor KPI" [breadcrumbs]="[{ label: 'HRIS' }, { label: 'Remunerasi' }]" />

    <app-tabs [tabs]="tabs" [(active)]="tab" class="mb-4" />

    @switch (tab()) {
      @case ('indices') {
        <app-data-table [columns]="indexColumns" [data]="indices()" [filters]="indexFilters" [paginated]="false" searchPlaceholder="Cari indeks...">
          <div toolbar><app-button *hasPermission="'remunerasi.create'" (click)="openIndex(null)">Tambah Indeks</app-button></div>
          <ng-template appCell="is_active" let-row><app-status-badge [status]="row.is_active" size="sm" /></ng-template>
          <ng-template appRowActions let-row>
            <app-button *hasPermission="'remunerasi.update'" size="sm" variant="ghost" (click)="openIndex(row)">Ubah</app-button>
            <app-button *hasPermission="'remunerasi.delete'" size="sm" variant="ghost" [disabled]="row.used_count > 0" (click)="removeIndex(row)">Hapus</app-button>
          </ng-template>
        </app-data-table>
      }
      @case ('points') {
        <app-data-table #pointsTable [columns]="pointColumns" [loader]="loadPoints" rowKey="employee_id" searchPlaceholder="Cari nama/NIP pegawai...">
          <ng-template appCell="total_points" let-row><span class="font-semibold text-primary-700">{{ row.total_points }}</span></ng-template>
          <ng-template appRowActions let-row>
            <app-button *hasPermission="'remunerasi.update'" size="sm" variant="ghost" (click)="openAssign(row)">Atur poin</app-button>
          </ng-template>
        </app-data-table>
      }
      @case ('kpi') {
        <form class="mb-4 flex flex-wrap items-end gap-3" [formGroup]="kpiPeriod">
          <app-form-input label="Tahun" type="number" formControlName="year" [min]="2000" [max]="2100" class="w-32" />
          <app-form-input label="Bulan" type="number" formControlName="month" [min]="1" [max]="12" class="w-28" />
          <app-button variant="secondary" (click)="loadKpi()">Tampilkan</app-button>
        </form>
        <app-data-table #kpiTable [columns]="kpiColumns" [loader]="loadPoints" rowKey="employee_id" searchPlaceholder="Cari pegawai...">
          <ng-template appCell="kpi" let-row>
            @if (kpiMap()[row.employee_id]; as k) {
              <app-status-badge [status]="toNumber(k.score) >= 80 ? 'HIJAU' : toNumber(k.score) >= 60 ? 'KUNING' : 'MERAH'" [label]="k.score" size="sm" />
            } @else {
              <span class="text-xs text-slate-400">Belum dinilai (faktor 1)</span>
            }
          </ng-template>
          <ng-template appRowActions let-row>
            <app-button *hasPermission="'remunerasi.update'" size="sm" variant="ghost" (click)="openKpi(row)">Nilai KPI</app-button>
          </ng-template>
        </app-data-table>
      }
      @case ('simulation') {
        <div class="grid grid-cols-1 gap-6 xl:grid-cols-3">
          <form class="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm" [formGroup]="simForm" (ngSubmit)="simulate()">
            <h2 class="text-sm font-semibold text-slate-800">Parameter pembagian</h2>
            <app-currency-input label="Dana jasa pelayanan non-dokter" formControlName="pool_amount" [required]="true" />
            <div class="grid grid-cols-2 gap-3">
              <app-form-input label="Tahun" type="number" formControlName="period_year" [min]="2000" [max]="2100" />
              <app-form-input label="Bulan" type="number" formControlName="period_month" [min]="1" [max]="12" />
            </div>
            <app-select-search label="Unit (kosong = seluruh RS)" formControlName="unit_id" [options]="unitOptions()" />
            <app-button type="submit" [fullWidth]="true" [loading]="simLoading()">Hitung pembagian</app-button>
            <p class="text-xs text-slate-500">Nilai per poin = dana / total poin terbobot. Sisa pembulatan diberikan ke penerima terbesar sehingga total tepat sama dengan dana.</p>
          </form>
          <div class="xl:col-span-2">
            @if (simResult(); as r) {
              <div class="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
                <app-card-widget title="Pegawai penerima" [value]="r.employee_count" icon="users" />
                <app-card-widget title="Total poin terbobot" [value]="r.total_points" icon="chart" tone="neutral" />
                <app-card-widget title="Nilai per poin" [value]="rp(r.point_value)" icon="wallet" tone="success" [subtitle]="'Dibagikan ' + rp(r.distributed_sum)" />
              </div>
              <app-data-table [columns]="simColumns" [data]="r.allocations" rowKey="employee_id" searchPlaceholder="Cari pegawai..." />
            } @else {
              <div class="flex h-full min-h-64 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
                Isi dana jasa pelayanan dan periode untuk melihat simulasi pembagian. Hasil final dibukukan pada modul payroll.
              </div>
            }
          </div>
        </div>
      }
    }

    <!-- Indeks -->
    <app-modal [(open)]="indexOpen" [title]="indexEditing() ? 'Ubah Indeks' : 'Tambah Indeks'" [dismissible]="!saving()">
      <form class="grid grid-cols-1 gap-4 sm:grid-cols-2" [formGroup]="indexForm" (ngSubmit)="saveIndex()" id="index-form">
        <app-select-search label="Kategori" formControlName="category" [options]="categoryOptions" [searchable]="false" [clearable]="false" class="sm:col-span-2" />
        <app-form-input label="Kode" formControlName="code" [required]="true" />
        <app-form-input label="Poin" type="number" formControlName="points" [min]="0.01" [step]="0.01" [required]="true" />
        <app-form-input label="Nama" formControlName="name" [required]="true" class="sm:col-span-2" />
        <app-checkbox formControlName="is_active" label="Aktif" variant="switch" />
      </form>
      <ng-container footer>
        <app-button variant="secondary" [disabled]="saving()" (click)="indexOpen.set(false)">Batal</app-button>
        <app-button type="submit" form="index-form" [loading]="saving()">Simpan</app-button>
      </ng-container>
    </app-modal>

    <!-- Penetapan poin pegawai -->
    <app-modal [(open)]="assignOpen" [title]="'Poin: ' + (assignFor()?.full_name ?? '')" subtitle="Maksimal satu indeks per kategori" size="lg" [dismissible]="!saving()">
      <form class="space-y-4" [formGroup]="assignForm" (ngSubmit)="saveAssign()" id="assign-form">
        <app-form-input label="Berlaku mulai" type="date" formControlName="effective_from" [required]="true" class="sm:w-60" hint="Penetapan lama ditutup sehari sebelumnya" />
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2" [formGroup]="selection">
          @for (cat of activeCategories(); track cat.value) {
            <app-select-search [label]="cat.label" [formControlName]="cat.value" [options]="indexOptionsBy(cat.value)" placeholder="Tidak ada" />
          }
        </div>
        <p class="text-sm text-slate-600">Total poin: <b class="text-primary-700">{{ assignTotal() }}</b></p>
      </form>
      @if (assignHistory().length) {
        <h3 class="mt-5 mb-2 text-sm font-semibold text-slate-700">Riwayat penetapan</h3>
        <app-data-table [columns]="historyColumns" [data]="assignHistory()" [searchable]="false" [toolbar]="false" [initialPerPage]="10" />
      }
      <ng-container footer>
        <app-button variant="secondary" [disabled]="saving()" (click)="assignOpen.set(false)">Batal</app-button>
        <app-button type="submit" form="assign-form" [loading]="saving()">Simpan</app-button>
      </ng-container>
    </app-modal>

    <!-- KPI -->
    <app-modal [(open)]="kpiOpen" [title]="'KPI: ' + (kpiFor()?.full_name ?? '')" [subtitle]="'Periode ' + kpiPeriod.controls.month.value + '/' + kpiPeriod.controls.year.value" size="sm" [dismissible]="!saving()">
      <form class="space-y-4" [formGroup]="kpiForm" (ngSubmit)="saveKpi()" id="kpi-form">
        <app-form-input label="Nilai KPI (0-100)" type="number" formControlName="score" [min]="0" [max]="100" [step]="0.01" [required]="true" hint="Faktor pengali poin = nilai / 100" />
        <app-form-input label="Catatan" type="textarea" formControlName="notes" [rows]="2" />
      </form>
      <ng-container footer>
        <app-button variant="secondary" [disabled]="saving()" (click)="kpiOpen.set(false)">Batal</app-button>
        <app-button type="submit" form="kpi-form" [loading]="saving()">Simpan</app-button>
      </ng-container>
    </app-modal>
  `,
})
export class RemunerationPage implements OnInit {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly lookup = inject(HrisLookupService);
  private readonly pointsTable = viewChild<AppDataTableComponent<RemunPointsRow>>('pointsTable');
  private readonly kpiTable = viewChild<AppDataTableComponent<RemunPointsRow>>('kpiTable');

  protected readonly tabs: TabItem[] = [
    { key: 'indices', label: 'Indeks Poin' },
    { key: 'points', label: 'Poin Pegawai' },
    { key: 'kpi', label: 'Nilai KPI' },
    { key: 'simulation', label: 'Simulasi Pembagian' },
  ];
  protected readonly tab = signal('indices');
  protected readonly saving = signal(false);
  protected readonly rp = formatRupiah;
  protected readonly toNumber = toNumber;
  protected readonly categoryOptions: SelectOption[] = REMUN_CATEGORIES;
  protected readonly unitOptions = signal<SelectOption[]>([]);

  // ---------------- indeks
  protected readonly indices = signal<RemunIndex[]>([]);
  protected readonly indexColumns: TableColumn<RemunIndex>[] = [
    { key: 'category', label: 'Kategori', sortable: true, width: '150px', value: (r) => labelOf(REMUN_CATEGORIES, r.category) },
    { key: 'code', label: 'Kode', sortable: true, width: '140px' },
    { key: 'name', label: 'Nama', sortable: true, width: 'minmax(220px,2fr)' },
    { key: 'points', label: 'Poin', type: 'number', sortable: true, width: '100px' },
    { key: 'used_count', label: 'Dipakai', type: 'number', width: '100px' },
    { key: 'is_active', label: 'Status', width: '110px' },
  ];
  protected readonly indexFilters: TableFilter[] = [{ key: 'category', label: 'Kategori', options: REMUN_CATEGORIES }];
  protected readonly indexOpen = signal(false);
  protected readonly indexEditing = signal<RemunIndex | null>(null);
  protected readonly indexForm = this.fb.group({
    category: ['JABATAN', Validators.required],
    code: ['', [Validators.required, Validators.maxLength(30)]],
    name: ['', [Validators.required, Validators.maxLength(150)]],
    points: [null as number | null, [Validators.required, Validators.min(0.01)]],
    is_active: [true],
  });

  // ---------------- poin pegawai
  protected readonly pointColumns: TableColumn<RemunPointsRow>[] = [
    { key: 'full_name', label: 'Pegawai', width: 'minmax(200px,1.5fr)' },
    { key: 'profession', label: 'Profesi', width: 'minmax(130px,1fr)', value: (r) => r.profession.replace(/_/g, ' ') },
    { key: 'unit_name', label: 'Unit', width: 'minmax(150px,1fr)' },
    { key: 'breakdown', label: 'Rincian', width: 'minmax(260px,2fr)' },
    { key: 'total_points', label: 'Total poin', width: '120px', align: 'right' },
  ];
  protected readonly loadPoints = (q: TableQuery) => this.api.getPage<RemunPointsRow>('/payroll-config/remun-points', q);
  protected readonly assignOpen = signal(false);
  protected readonly assignFor = signal<RemunPointsRow | null>(null);
  protected readonly assignHistory = signal<EmployeeRemunIndex[]>([]);
  protected readonly selection = new FormRecord<FormControl<number | null>>({});
  protected readonly assignForm = this.fb.group({
    effective_from: [todayISO(), Validators.required],
    selection: this.selection,
  });
  private readonly selectionValue = toSignal(this.selection.valueChanges, { initialValue: {} as Partial<Record<string, number | null>> });
  protected readonly activeCategories = computed(() => REMUN_CATEGORIES.filter((c) => c.value !== 'KPI' && this.indices().some((i) => i.category === c.value && i.is_active)));
  protected readonly assignTotal = computed(() => {
    const sel = this.selectionValue();
    return Object.values(sel)
      .map((id) => this.indices().find((i) => i.id === id))
      .reduce((sum, ix) => sum + (ix ? toNumber(ix.points) : 0), 0)
      .toFixed(2);
  });
  protected readonly historyColumns: TableColumn<EmployeeRemunIndex>[] = [
    { key: 'category', label: 'Kategori', width: '130px' },
    { key: 'name', label: 'Indeks', width: 'minmax(160px,1fr)' },
    { key: 'points', label: 'Poin', type: 'number', width: '90px' },
    { key: 'effective_from', label: 'Mulai', type: 'date', width: '120px' },
    { key: 'effective_to', label: 'Sampai', type: 'date', width: '120px' },
  ];

  // ---------------- KPI
  protected readonly kpiPeriod = this.fb.nonNullable.group({ year: new Date().getFullYear(), month: new Date().getMonth() + 1 });
  protected readonly kpiMap = signal<Record<number, KPIScore>>({});
  protected readonly kpiColumns: TableColumn<RemunPointsRow>[] = [
    { key: 'full_name', label: 'Pegawai', width: 'minmax(200px,1.5fr)' },
    { key: 'profession', label: 'Profesi', width: 'minmax(130px,1fr)', value: (r) => r.profession.replace(/_/g, ' ') },
    { key: 'unit_name', label: 'Unit', width: 'minmax(150px,1fr)' },
    { key: 'total_points', label: 'Poin', width: '100px', align: 'right' },
    { key: 'kpi', label: 'Nilai KPI', width: '190px' },
  ];
  protected readonly kpiOpen = signal(false);
  protected readonly kpiFor = signal<RemunPointsRow | null>(null);
  protected readonly kpiForm = this.fb.group({
    score: [null as number | null, [Validators.required, Validators.min(0), Validators.max(100)]],
    notes: [''],
  });

  // ---------------- simulasi
  protected readonly simForm = this.fb.group({
    pool_amount: [null as number | null, [Validators.required, Validators.min(1)]],
    period_year: [new Date().getFullYear() as number | null, Validators.required],
    period_month: [new Date().getMonth() + 1 as number | null, Validators.required],
    unit_id: [null as number | null],
  });
  protected readonly simLoading = signal(false);
  protected readonly simResult = signal<RemunSimulation | null>(null);
  protected readonly simColumns: TableColumn<RemunSimulation['allocations'][number]>[] = [
    { key: 'full_name', label: 'Pegawai', width: 'minmax(200px,1.5fr)' },
    { key: 'profession', label: 'Profesi', width: 'minmax(120px,1fr)', value: (r) => r.profession.replace(/_/g, ' ') },
    { key: 'base_points', label: 'Poin', type: 'number', width: '90px' },
    { key: 'kpi_score', label: 'KPI', width: '80px', align: 'right' },
    { key: 'weighted_points', label: 'Poin terbobot', type: 'number', width: '130px' },
    { key: 'amount', label: 'Jasa pelayanan', type: 'currency', sortable: true, width: '170px' },
  ];

  ngOnInit(): void {
    this.loadIndices();
    this.loadKpi();
    this.lookup.unitOptions().subscribe((o) => this.unitOptions.set(o));
  }

  protected indexOptionsBy(category: string): SelectOption[] {
    return this.indices()
      .filter((i) => i.category === category && i.is_active)
      .map((i) => ({ value: i.id, label: `${i.name} (${i.points} poin)`, description: i.code }));
  }

  private loadIndices(): void {
    this.api.get<RemunIndex[]>('/payroll-config/remun-indices').subscribe({
      next: (list) => this.indices.set(list),
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  private fail(form: Parameters<typeof applyServerErrors>[0], e: ApiError): void {
    this.saving.set(false);
    const rest = applyServerErrors(form, e);
    this.toast.error(rest.length ? rest.join('; ') : e.message);
  }

  // ---------------- indeks
  protected openIndex(x: RemunIndex | null): void {
    this.indexEditing.set(x);
    this.indexForm.reset({ category: x?.category ?? 'JABATAN', code: x?.code ?? '', name: x?.name ?? '', points: x ? toNumber(x.points) : null, is_active: x?.is_active ?? true });
    this.indexOpen.set(true);
  }

  protected saveIndex(): void {
    if (this.indexForm.invalid) {
      this.indexForm.markAllAsTouched();
      return;
    }
    const v = this.indexForm.getRawValue();
    const current = this.indexEditing();
    const req$ = current ? this.api.put<RemunIndex>(`/payroll-config/remun-indices/${current.id}`, v) : this.api.post<RemunIndex>('/payroll-config/remun-indices', v);
    this.saving.set(true);
    req$.subscribe({
      next: () => {
        this.saving.set(false);
        this.indexOpen.set(false);
        this.toast.success('Indeks disimpan');
        this.loadIndices();
      },
      error: (e: ApiError) => this.fail(this.indexForm, e),
    });
  }

  protected async removeIndex(x: RemunIndex): Promise<void> {
    const ok = await this.confirm.ask({ title: 'Hapus indeks?', message: `${x.code} - ${x.name}`, variant: 'danger', confirmText: 'Hapus' });
    if (!ok) return;
    this.api.delete(`/payroll-config/remun-indices/${x.id}`).subscribe({
      next: () => {
        this.toast.success('Indeks dihapus');
        this.loadIndices();
      },
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  // ---------------- penetapan poin
  protected openAssign(row: RemunPointsRow): void {
    this.assignFor.set(row);
    const selection = this.selection;
    for (const key of Object.keys(selection.controls)) selection.removeControl(key);
    for (const cat of this.activeCategories()) selection.addControl(cat.value, new FormControl<number | null>(null));
    this.assignForm.controls.effective_from.setValue(todayISO());
    this.api.get<EmployeeRemunIndex[]>(`/payroll-config/employees/${row.employee_id}/remun-indices`).subscribe({
      next: (list) => {
        this.assignHistory.set(list);
        const today = todayISO();
        for (const x of list) {
          const active = x.effective_from <= today && (!x.effective_to || x.effective_to >= today);
          if (active && selection.controls[x.category]) selection.controls[x.category].setValue(x.index_id);
        }
        this.assignOpen.set(true);
      },
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  protected saveAssign(): void {
    const row = this.assignFor();
    if (!row || this.assignForm.invalid) {
      this.assignForm.markAllAsTouched();
      return;
    }
    const effectiveFrom = this.assignForm.controls.effective_from.value;
    const ids = Object.values(this.selection.getRawValue()).filter((id): id is number => typeof id === 'number');
    this.saving.set(true);
    this.api.put<EmployeeRemunIndex[]>(`/payroll-config/employees/${row.employee_id}/remun-indices`, { effective_from: effectiveFrom, index_ids: ids }).subscribe({
      next: () => {
        this.saving.set(false);
        this.assignOpen.set(false);
        this.toast.success('Poin pegawai disimpan');
        this.pointsTable()?.reload();
        this.loadIndices();
      },
      error: (e: ApiError) => this.fail(this.assignForm, e),
    });
  }

  // ---------------- KPI
  protected loadKpi(): void {
    const p = this.kpiPeriod.getRawValue();
    this.api.get<KPIScore[]>('/payroll-config/remun-kpi', { year: p.year, month: p.month }).subscribe({
      next: (list) => {
        const m: Record<number, KPIScore> = {};
        for (const k of list) m[k.employee_id] = k;
        this.kpiMap.set(m);
        this.kpiTable()?.reload();
      },
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  protected openKpi(row: RemunPointsRow): void {
    this.kpiFor.set(row);
    const k = this.kpiMap()[row.employee_id];
    this.kpiForm.reset({ score: k ? toNumber(k.score) : null, notes: k?.notes ?? '' });
    this.kpiOpen.set(true);
  }

  protected saveKpi(): void {
    const row = this.kpiFor();
    if (!row || this.kpiForm.invalid) {
      this.kpiForm.markAllAsTouched();
      return;
    }
    const p = this.kpiPeriod.getRawValue();
    const v = this.kpiForm.getRawValue();
    this.saving.set(true);
    this.api
      .put<KPIScore[]>('/payroll-config/remun-kpi', { period_year: p.year, period_month: p.month, items: [{ employee_id: row.employee_id, score: v.score, notes: v.notes || null }] })
      .subscribe({
        next: (list) => {
          this.saving.set(false);
          this.kpiOpen.set(false);
          const m: Record<number, KPIScore> = {};
          for (const k of list) m[k.employee_id] = k;
          this.kpiMap.set(m);
          this.toast.success('Nilai KPI disimpan');
        },
        error: (e: ApiError) => this.fail(this.kpiForm, e),
      });
  }

  // ---------------- simulasi
  protected simulate(): void {
    if (this.simForm.invalid) {
      this.simForm.markAllAsTouched();
      return;
    }
    const v = this.simForm.getRawValue();
    this.simLoading.set(true);
    this.api.post<RemunSimulation>('/payroll-config/remun/simulate', v).subscribe({
      next: (r) => {
        this.simLoading.set(false);
        this.simResult.set(r);
      },
      error: (e: ApiError) => {
        this.simLoading.set(false);
        applyServerErrors(this.simForm, e);
        this.toast.error(e.message);
      },
    });
  }
}
