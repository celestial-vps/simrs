import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, map } from 'rxjs';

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
import { FEE_ROLES, FeeRule, PAYER_TYPES, SalaryConfig, SalarySimulation, formatRupiah, labelOf, toNumber, todayISO } from './hris.models';

@Component({
  selector: 'app-doctor-salary-page',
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
    <app-page-header title="Gaji & Jasa Medis Dokter" subtitle="Skema Dokter Tetap vs Dokter Mitra/Tamu, aturan bagi hasil jasa medis, dan simulasi" [breadcrumbs]="[{ label: 'HRIS' }, { label: 'Gaji Dokter' }]" />

    <app-tabs [tabs]="tabs" [(active)]="tab" class="mb-4" />

    @switch (tab()) {
      @case ('configs') {
        <app-data-table #configTable [columns]="configColumns" [loader]="loadConfigs" [filters]="configFilters" searchPlaceholder="Cari nama/NIP dokter...">
          <div toolbar>
            <app-button *hasPermission="'gaji_dokter.create'" (click)="openConfig(null)">Tambah Skema Gaji</app-button>
          </div>
          <ng-template appCell="scheme_type" let-row>
            <app-status-badge [status]="row.scheme_type" [label]="row.scheme_type === 'TETAP' ? 'Dokter Tetap' : 'Dokter Mitra'" [tone]="row.scheme_type === 'TETAP' ? 'teal' : 'blue'" size="sm" [dot]="false" />
          </ng-template>
          <ng-template appCell="components" let-row>
            @if (row.scheme_type === 'TETAP') {
              <span class="text-xs">Pokok {{ rp(row.base_salary) }} + Fungsional {{ rp(row.functional_allowance) }} + Jaga {{ rp(row.duty_pay_per_shift) }}/shift{{ row.medical_fee_enabled ? ' + Jasa medis' : '' }}</span>
            } @else {
              <span class="text-xs">FFS {{ row.fee_for_service_pct }}%{{ row.minimum_guarantee_enabled ? ' - MG ' + rp(row.minimum_guarantee) : '' }}</span>
            }
          </ng-template>
          <ng-template appCell="is_current" let-row>
            <app-status-badge [status]="row.is_current ? 'AKTIF' : row.is_active ? 'TERJADWAL' : 'NONAKTIF'" [label]="row.is_current ? 'Berlaku' : row.is_active ? 'Tidak dalam periode' : 'Nonaktif'" size="sm" />
          </ng-template>
          <ng-template appRowActions let-row>
            <app-button size="sm" variant="ghost" (click)="openSimulation(row)">Simulasi</app-button>
            <app-button *hasPermission="'gaji_dokter.update'" size="sm" variant="ghost" (click)="openConfig(row)">Ubah</app-button>
            <app-button *hasPermission="'gaji_dokter.delete'" size="sm" variant="ghost" (click)="removeConfig(row)">Hapus</app-button>
          </ng-template>
        </app-data-table>
      }
      @case ('rules') {
        <app-data-table #ruleTable [columns]="ruleColumns" [loader]="loadRules" [filters]="ruleFilters" [searchable]="false">
          <div toolbar class="flex items-center gap-3">
            <p class="hidden text-xs text-slate-500 lg:block">Aturan spesifik dokter/poli menimpa aturan umum (*). Jasa dirilis saat tagihan lunas atau klaim cair.</p>
            <app-button *hasPermission="'jasa_medis.create'" (click)="openRule(null)">Tambah Aturan</app-button>
          </div>
          <ng-template appCell="scope" let-row>
            <div class="min-w-0 text-xs">
              <p class="truncate font-medium text-slate-800">{{ row.employee?.display_name ?? 'Semua dokter' }}</p>
              <p class="truncate text-slate-500">{{ row.polyclinic?.name ?? 'Semua poli' }}</p>
            </div>
          </ng-template>
          <ng-template appCell="share" let-row>
            {{ row.fixed_amount ? rp(row.fixed_amount) : row.share_pct + '%' }}
          </ng-template>
          <ng-template appCell="is_active" let-row><app-status-badge [status]="row.is_active" size="sm" /></ng-template>
          <ng-template appRowActions let-row>
            <app-button *hasPermission="'jasa_medis.update'" size="sm" variant="ghost" (click)="openRule(row)">Ubah</app-button>
            <app-button *hasPermission="'jasa_medis.delete'" size="sm" variant="ghost" (click)="removeRule(row)">Hapus</app-button>
          </ng-template>
        </app-data-table>
      }
      @case ('simulation') {
        <div class="grid grid-cols-1 gap-6 xl:grid-cols-3">
          <form class="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm" [formGroup]="simForm" (ngSubmit)="simulate()">
            <h2 class="text-sm font-semibold text-slate-800">Parameter simulasi</h2>
            <app-select-search label="Dokter" formControlName="employee_id" [fetcher]="doctorFetcher" [selectedLabel]="simDoctorLabel()" [required]="true" placeholder="Cari dokter..." />
            <div class="grid grid-cols-2 gap-3">
              <app-form-input label="Tahun" type="number" formControlName="period_year" [min]="2000" [max]="2100" />
              <app-form-input label="Bulan" type="number" formControlName="period_month" [min]="1" [max]="12" />
            </div>
            <app-currency-input label="Komponen jasa medis bruto" formControlName="medical_fee_gross" hint="Total komponen jasa medis dari tagihan lunas/klaim cair pada periode" />
            <div class="grid grid-cols-2 gap-3">
              <app-form-input label="Shift jaga" type="number" formControlName="duty_shifts" [min]="0" hint="Kosong = dari roster (HADIR)" />
              <app-form-input label="Shift on-call" type="number" formControlName="oncall_shifts" [min]="0" hint="Kosong = dari roster" />
            </div>
            <app-button type="submit" [loading]="simLoading()" [fullWidth]="true">Hitung</app-button>
          </form>

          <div class="xl:col-span-2">
            @if (simResult(); as r) {
              <div class="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
                <app-card-widget title="Skema" [value]="r.scheme_type === 'TETAP' ? 'Dokter Tetap' : 'Dokter Mitra'" icon="stethoscope" />
                <app-card-widget title="Metode PPh 21" [value]="r.tax_method.replace('_', ' ')" icon="receipt" tone="neutral" />
                <app-card-widget title="Total bruto" [value]="rp(r.gross_total)" icon="wallet" tone="success" />
              </div>
              <app-data-table [columns]="simColumns" [data]="r.lines" [searchable]="false" [paginated]="false" [toolbar]="false" rowKey="code" />
              <p class="mt-3 text-xs text-slate-500">{{ r.note }}</p>
            } @else {
              <div class="flex h-full min-h-64 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
                Pilih dokter dan isi nilai jasa medis untuk melihat perkiraan penghasilan bruto sesuai skema yang berlaku.
              </div>
            }
          </div>
        </div>
      }
    }

    <!-- Form skema gaji -->
    <app-modal [(open)]="configOpen" [title]="configEditing() ? 'Ubah Skema Gaji Dokter' : 'Tambah Skema Gaji Dokter'" size="lg" [dismissible]="!saving()">
      <form class="grid grid-cols-1 gap-4 md:grid-cols-2" [formGroup]="configForm" (ngSubmit)="saveConfig()" id="config-form">
        <app-select-search label="Dokter" formControlName="employee_id" [fetcher]="doctorFetcher" [selectedLabel]="configEditing()?.employee?.display_name" [required]="true" placeholder="Cari dokter..." class="md:col-span-2" (selectionChange)="onDoctorPicked($event)" />
        <app-select-search label="Skema" formControlName="scheme_type" [options]="schemeOptions" [searchable]="false" [clearable]="false" [required]="true" />
        <app-select-search label="Metode PPh 21" formControlName="tax_method" [options]="taxOptions()" [searchable]="false" [clearable]="false" />

        @if (scheme() === 'TETAP') {
          <app-currency-input label="Gaji pokok / bulan" formControlName="base_salary" [required]="true" />
          <app-currency-input label="Tunjangan fungsional / bulan" formControlName="functional_allowance" />
          <app-currency-input label="Uang jaga / shift" formControlName="duty_pay_per_shift" />
          <app-currency-input label="Uang on-call / shift" formControlName="oncall_pay_per_shift" />
          <app-checkbox formControlName="medical_fee_enabled" label="Menerima jasa medis" hint="Sesuai aturan pembagian jasa medis" variant="switch" class="md:col-span-2" />
        } @else {
          <app-form-input label="Fee for service (%)" type="number" formControlName="fee_for_service_pct" [min]="0" [max]="100" [step]="0.01" [required]="true" hint="Persentase dari komponen jasa medis" />
          <div></div>
          <app-checkbox formControlName="minimum_guarantee_enabled" label="Minimum guarantee" hint="Jika fee di bawah nilai ini, RS membayar selisihnya" variant="switch" />
          <app-currency-input label="Nilai minimum guarantee / bulan" formControlName="minimum_guarantee" [readonly]="!mgEnabled()" />
        }

        <app-form-input label="Berlaku mulai" type="date" formControlName="effective_from" [required]="true" hint="Skema lama tanpa tanggal akhir ditutup otomatis" />
        <app-form-input label="Berlaku sampai" type="date" formControlName="effective_to" />
        <app-checkbox formControlName="is_active" label="Aktif" variant="switch" />
      </form>
      <ng-container footer>
        <app-button variant="secondary" [disabled]="saving()" (click)="configOpen.set(false)">Batal</app-button>
        <app-button type="submit" form="config-form" [loading]="saving()">Simpan</app-button>
      </ng-container>
    </app-modal>

    <!-- Form aturan jasa medis -->
    <app-modal [(open)]="ruleOpen" [title]="ruleEditing() ? 'Ubah Aturan Jasa Medis' : 'Tambah Aturan Jasa Medis'" size="lg" [dismissible]="!saving()">
      <form class="grid grid-cols-1 gap-4 md:grid-cols-2" [formGroup]="ruleForm" (ngSubmit)="saveRule()" id="rule-form">
        <app-select-search label="Dokter (kosong = semua)" formControlName="employee_id" [fetcher]="doctorFetcher" [selectedLabel]="ruleEditing()?.employee?.display_name" />
        <app-select-search label="Poliklinik (kosong = semua)" formControlName="polyclinic_id" [fetcher]="lookup.searchPolyclinics" [selectedLabel]="ruleEditing()?.polyclinic?.name" />
        <app-select-search label="Peran" formControlName="role_type" [options]="roleOptions" [clearable]="false" [required]="true" />
        <app-form-input label="Kelompok tarif" formControlName="service_group" hint="Kode tariff_groups, mis. KONSUL, OP-BESAR; * = semua" [required]="true" />
        <app-select-search label="Penjamin" formControlName="payer_type" [options]="payerOptions" [clearable]="false" />
        <app-select-search label="Dirilis saat" formControlName="release_trigger" [options]="releaseOptions" [searchable]="false" [clearable]="false" />
        <app-form-input label="Bagian dari komponen jasa medis (%)" type="number" formControlName="share_pct" [min]="0" [max]="100" [step]="0.001" />
        <app-currency-input label="Atau nominal tetap" formControlName="fixed_amount" hint="Bila diisi, menggantikan persentase" />
        <app-form-input label="Berlaku mulai" type="date" formControlName="effective_from" [required]="true" />
        <app-form-input label="Berlaku sampai" type="date" formControlName="effective_to" />
        <app-checkbox formControlName="is_active" label="Aktif" variant="switch" />
      </form>
      <ng-container footer>
        <app-button variant="secondary" [disabled]="saving()" (click)="ruleOpen.set(false)">Batal</app-button>
        <app-button type="submit" form="rule-form" [loading]="saving()">Simpan</app-button>
      </ng-container>
    </app-modal>
  `,
})
export class DoctorSalaryPage {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  protected readonly lookup = inject(HrisLookupService);
  private readonly configTable = viewChild<AppDataTableComponent<SalaryConfig>>('configTable');
  private readonly ruleTable = viewChild<AppDataTableComponent<FeeRule>>('ruleTable');

  protected readonly tabs: TabItem[] = [
    { key: 'configs', label: 'Skema Gaji Dokter' },
    { key: 'rules', label: 'Aturan Jasa Medis' },
    { key: 'simulation', label: 'Simulasi Penghasilan' },
  ];
  protected readonly tab = signal('configs');
  protected readonly saving = signal(false);
  protected readonly rp = formatRupiah;

  protected readonly doctorFetcher = this.lookup.employeeFetcher(true);
  protected readonly schemeOptions: SelectOption[] = [
    { value: 'TETAP', label: 'Dokter Tetap', description: 'Gaji pokok + tunjangan fungsional + uang jaga + jasa medis' },
    { value: 'MITRA', label: 'Dokter Mitra/Tamu', description: 'Fee for service murni, opsi minimum guarantee' },
  ];
  protected readonly roleOptions: SelectOption[] = FEE_ROLES;
  protected readonly payerOptions: SelectOption[] = PAYER_TYPES;
  protected readonly releaseOptions: SelectOption[] = [
    { value: 'BILL_PAID', label: 'Tagihan pasien lunas' },
    { value: 'CLAIM_PAID', label: 'Klaim BPJS/asuransi cair' },
  ];

  // ---------------- tabel
  protected readonly configColumns: TableColumn<SalaryConfig>[] = [
    { key: 'employee.display_name', label: 'Dokter', width: 'minmax(220px,1.5fr)' },
    { key: 'scheme_type', label: 'Skema', sortable: true, width: '140px' },
    { key: 'components', label: 'Komponen', width: 'minmax(260px,2fr)' },
    { key: 'monthly_fixed', label: 'Tetap/bulan', type: 'currency', width: '150px' },
    { key: 'tax_method', label: 'PPh 21', width: '120px' },
    { key: 'effective_from', label: 'Berlaku', type: 'date', sortable: true, width: '130px' },
    { key: 'is_current', label: 'Status', width: '170px' },
  ];
  protected readonly configFilters: TableFilter[] = [
    { key: 'scheme_type', label: 'Skema', options: [{ value: 'TETAP', label: 'Dokter Tetap' }, { value: 'MITRA', label: 'Dokter Mitra' }] },
    { key: 'active_only', label: 'Periode', options: [{ value: 'true', label: 'Hanya yang berlaku hari ini' }] },
  ];
  protected readonly ruleColumns: TableColumn<FeeRule>[] = [
    { key: 'scope', label: 'Dokter / Poli', width: 'minmax(220px,1.5fr)' },
    { key: 'role_type', label: 'Peran', width: '130px' },
    { key: 'service_group', label: 'Kelompok tarif', width: '130px' },
    { key: 'payer_type', label: 'Penjamin', width: '130px', value: (r) => labelOf(PAYER_TYPES, r.payer_type) },
    { key: 'share', label: 'Bagian', width: '130px', align: 'right' },
    { key: 'release_trigger', label: 'Rilis', width: '130px', value: (r) => (r.release_trigger === 'BILL_PAID' ? 'Tagihan lunas' : 'Klaim cair') },
    { key: 'effective_from', label: 'Mulai', type: 'date', width: '120px' },
    { key: 'is_active', label: 'Status', width: '110px' },
  ];
  protected readonly ruleFilters: TableFilter[] = [
    { key: 'role_type', label: 'Peran', options: FEE_ROLES },
    { key: 'active_only', label: 'Periode', options: [{ value: 'true', label: 'Hanya yang berlaku' }] },
  ];
  protected readonly simColumns: TableColumn<SalarySimulation['lines'][number]>[] = [
    { key: 'label', label: 'Komponen', width: 'minmax(180px,1fr)' },
    { key: 'basis', label: 'Dasar perhitungan', width: 'minmax(220px,1.5fr)' },
    { key: 'amount', label: 'Nilai', type: 'currency', width: '180px' },
  ];

  protected readonly loadConfigs = (q: TableQuery) => this.api.getPage<SalaryConfig>('/payroll-config/doctor-salaries', q);
  protected readonly loadRules = (q: TableQuery) => this.api.getPage<FeeRule>('/payroll-config/doctor-fee-rules', q);

  // ---------------- form skema
  protected readonly configOpen = signal(false);
  protected readonly configEditing = signal<SalaryConfig | null>(null);
  protected readonly configForm = this.fb.group({
    employee_id: [null as number | null, Validators.required],
    scheme_type: ['TETAP' as 'TETAP' | 'MITRA', Validators.required],
    tax_method: ['TER'],
    base_salary: [0 as number | null],
    functional_allowance: [0 as number | null],
    duty_pay_per_shift: [0 as number | null],
    oncall_pay_per_shift: [0 as number | null],
    medical_fee_enabled: [true],
    fee_for_service_pct: [0 as number | null, [Validators.min(0), Validators.max(100)]],
    minimum_guarantee_enabled: [false],
    minimum_guarantee: [0 as number | null],
    effective_from: [todayISO(), Validators.required],
    effective_to: [''],
    is_active: [true],
  });
  protected readonly scheme = toSignal(this.configForm.controls.scheme_type.valueChanges, { initialValue: this.configForm.controls.scheme_type.value });
  protected readonly mgEnabled = toSignal(this.configForm.controls.minimum_guarantee_enabled.valueChanges, { initialValue: false });
  protected readonly taxOptions = computed<SelectOption[]>(() =>
    this.scheme() === 'MITRA'
      ? [{ value: 'TENAGA_AHLI', label: 'PPh 21 Tenaga Ahli (bukan pegawai)' }, { value: 'NONE', label: 'Tidak dipotong' }]
      : [{ value: 'TER', label: 'TER bulanan (PP 58/2023)' }, { value: 'PROGRESIF', label: 'Progresif Pasal 17' }, { value: 'NONE', label: 'Tidak dipotong' }],
  );

  // ---------------- form aturan
  protected readonly ruleOpen = signal(false);
  protected readonly ruleEditing = signal<FeeRule | null>(null);
  protected readonly ruleForm = this.fb.group({
    employee_id: [null as number | null],
    polyclinic_id: [null as number | null],
    role_type: ['DPJP', Validators.required],
    service_group: ['*', [Validators.required, Validators.maxLength(30)]],
    payer_type: ['*'],
    release_trigger: ['BILL_PAID'],
    share_pct: [100 as number | null, [Validators.min(0), Validators.max(100)]],
    fixed_amount: [null as number | null],
    effective_from: [todayISO(), Validators.required],
    effective_to: [''],
    is_active: [true],
  });

  // ---------------- simulasi
  protected readonly simForm = this.fb.group({
    employee_id: [null as number | null, Validators.required],
    period_year: [new Date().getFullYear() as number | null],
    period_month: [new Date().getMonth() + 1 as number | null],
    medical_fee_gross: [0 as number | null],
    duty_shifts: [null as number | null],
    oncall_shifts: [null as number | null],
  });
  protected readonly simDoctorLabel = signal<string | undefined>(undefined);
  protected readonly simResult = signal<SalarySimulation | null>(null);
  protected readonly simLoading = signal(false);

  constructor() {
    // Ganti skema -> sesuaikan metode pajak default & kosongkan komponen yang tidak berlaku.
    this.configForm.controls.scheme_type.valueChanges.subscribe((s) => {
      const tax = this.configForm.controls.tax_method.value;
      if (s === 'MITRA' && (tax === 'TER' || tax === 'PROGRESIF')) this.configForm.controls.tax_method.setValue('TENAGA_AHLI');
      if (s === 'TETAP' && tax === 'TENAGA_AHLI') this.configForm.controls.tax_method.setValue('TER');
    });
  }

  private fail(form: Parameters<typeof applyServerErrors>[0], e: ApiError): void {
    this.saving.set(false);
    const rest = applyServerErrors(form, e);
    this.toast.error(rest.length ? rest.join('; ') : e.message);
  }

  protected onDoctorPicked(opt: SelectOption | null): void {
    const emp = opt?.data as { employee_type?: string } | undefined;
    if (!this.configEditing() && emp?.employee_type) this.configForm.controls.scheme_type.setValue(emp.employee_type === 'MITRA' ? 'MITRA' : 'TETAP');
  }

  protected openConfig(c: SalaryConfig | null): void {
    this.configEditing.set(c);
    this.configForm.reset({
      employee_id: c?.employee?.id ?? null, scheme_type: c?.scheme_type ?? 'TETAP', tax_method: c?.tax_method ?? 'TER',
      base_salary: toNumber(c?.base_salary), functional_allowance: toNumber(c?.functional_allowance),
      duty_pay_per_shift: toNumber(c?.duty_pay_per_shift), oncall_pay_per_shift: toNumber(c?.oncall_pay_per_shift),
      medical_fee_enabled: c?.medical_fee_enabled ?? true, fee_for_service_pct: toNumber(c?.fee_for_service_pct),
      minimum_guarantee_enabled: c?.minimum_guarantee_enabled ?? false, minimum_guarantee: toNumber(c?.minimum_guarantee),
      effective_from: c?.effective_from ?? todayISO(), effective_to: c?.effective_to ?? '', is_active: c?.is_active ?? true,
    });
    if (c) this.configForm.controls.employee_id.disable();
    else this.configForm.controls.employee_id.enable();
    this.configOpen.set(true);
  }

  protected saveConfig(): void {
    if (this.configForm.invalid) {
      this.configForm.markAllAsTouched();
      return;
    }
    const v = this.configForm.getRawValue();
    const tetap = v.scheme_type === 'TETAP';
    const body = {
      employee_id: v.employee_id, scheme_type: v.scheme_type, tax_method: v.tax_method,
      base_salary: tetap ? (v.base_salary ?? 0) : 0,
      functional_allowance: tetap ? (v.functional_allowance ?? 0) : 0,
      duty_pay_per_shift: tetap ? (v.duty_pay_per_shift ?? 0) : 0,
      oncall_pay_per_shift: tetap ? (v.oncall_pay_per_shift ?? 0) : 0,
      medical_fee_enabled: tetap ? v.medical_fee_enabled : true,
      fee_for_service_pct: tetap ? 0 : (v.fee_for_service_pct ?? 0),
      minimum_guarantee_enabled: !tetap && v.minimum_guarantee_enabled,
      minimum_guarantee: !tetap && v.minimum_guarantee_enabled ? (v.minimum_guarantee ?? 0) : 0,
      effective_from: v.effective_from, effective_to: v.effective_to || null, is_active: v.is_active,
    };
    const current = this.configEditing();
    const req$ = current ? this.api.put<SalaryConfig>(`/payroll-config/doctor-salaries/${current.id}`, body) : this.api.post<SalaryConfig>('/payroll-config/doctor-salaries', body);
    this.saving.set(true);
    req$.subscribe({
      next: () => {
        this.saving.set(false);
        this.configOpen.set(false);
        this.toast.success('Skema gaji dokter disimpan');
        this.configTable()?.reload();
      },
      error: (e: ApiError) => this.fail(this.configForm, e),
    });
  }

  protected async removeConfig(c: SalaryConfig): Promise<void> {
    const ok = await this.confirm.ask({ title: 'Hapus skema gaji?', message: `${c.employee?.display_name} - berlaku ${c.effective_from}`, variant: 'danger', confirmText: 'Hapus' });
    if (!ok) return;
    this.api.delete(`/payroll-config/doctor-salaries/${c.id}`).subscribe({
      next: () => {
        this.toast.success('Skema gaji dihapus');
        this.configTable()?.reload();
      },
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  protected openRule(r: FeeRule | null): void {
    this.ruleEditing.set(r);
    this.ruleForm.reset({
      employee_id: r?.employee?.id ?? null, polyclinic_id: r?.polyclinic?.id ?? null, role_type: r?.role_type ?? 'DPJP',
      service_group: r?.service_group ?? '*', payer_type: r?.payer_type ?? '*', release_trigger: r?.release_trigger ?? 'BILL_PAID',
      share_pct: r ? toNumber(r.share_pct) : 100, fixed_amount: r?.fixed_amount ? toNumber(r.fixed_amount) : null,
      effective_from: r?.effective_from ?? todayISO(), effective_to: r?.effective_to ?? '', is_active: r?.is_active ?? true,
    });
    this.ruleOpen.set(true);
  }

  protected saveRule(): void {
    if (this.ruleForm.invalid) {
      this.ruleForm.markAllAsTouched();
      return;
    }
    const v = this.ruleForm.getRawValue();
    const body = { ...v, share_pct: v.share_pct ?? 0, fixed_amount: v.fixed_amount || null, effective_to: v.effective_to || null };
    const current = this.ruleEditing();
    const req$ = current ? this.api.put<FeeRule>(`/payroll-config/doctor-fee-rules/${current.id}`, body) : this.api.post<FeeRule>('/payroll-config/doctor-fee-rules', body);
    this.saving.set(true);
    req$.subscribe({
      next: () => {
        this.saving.set(false);
        this.ruleOpen.set(false);
        this.toast.success('Aturan jasa medis disimpan');
        this.ruleTable()?.reload();
      },
      error: (e: ApiError) => this.fail(this.ruleForm, e),
    });
  }

  protected async removeRule(r: FeeRule): Promise<void> {
    const ok = await this.confirm.ask({ title: 'Hapus aturan?', message: `${r.role_type} - ${r.service_group} - ${r.payer_type}`, variant: 'danger', confirmText: 'Hapus' });
    if (!ok) return;
    this.api.delete(`/payroll-config/doctor-fee-rules/${r.id}`).subscribe({
      next: () => {
        this.toast.success('Aturan dihapus');
        this.ruleTable()?.reload();
      },
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  protected openSimulation(c: SalaryConfig): void {
    this.simDoctorLabel.set(c.employee?.display_name);
    this.simForm.patchValue({ employee_id: c.employee?.id ?? null });
    this.simResult.set(null);
    this.tab.set('simulation');
  }

  protected simulate(): void {
    if (this.simForm.invalid) {
      this.simForm.markAllAsTouched();
      return;
    }
    const v = this.simForm.getRawValue();
    this.simLoading.set(true);
    const req$: Observable<SalarySimulation> = this.api.post<SalarySimulation>('/payroll-config/doctor-salaries/simulate', {
      employee_id: v.employee_id, medical_fee_gross: v.medical_fee_gross ?? 0,
      period_year: v.period_year || null, period_month: v.period_month || null,
      duty_shifts: v.duty_shifts ?? null, oncall_shifts: v.oncall_shifts ?? null,
    });
    req$.pipe(map((r) => r)).subscribe({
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
