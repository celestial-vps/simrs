import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { HasPermissionDirective } from '../../core/directives/has-permission.directive';
import { ApiError, TableQuery } from '../../core/models/api.models';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { ToastService } from '../../core/services/toast.service';
import {
  AppButtonComponent,
  AppCellDirective,
  AppCheckboxComponent,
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
import {
  CREDENTIAL_TYPES,
  Credential,
  DOCTOR_PROFESSIONS,
  EMPLOYEE_STATUSES,
  EMPLOYEE_TYPES,
  Employee,
  PROFESSIONS,
  PTKP,
  labelOf,
} from './hris.models';

/** Badge status kredensial: aktif / hampir habis (< 6 bulan) / kedaluwarsa. */
export function credentialBadge(c: Credential): { status: string; label: string } {
  switch (c.computed_status) {
    case 'KEDALUWARSA':
      return { status: 'MERAH', label: 'Kedaluwarsa' };
    case 'HAMPIR_HABIS':
      return { status: 'KUNING', label: `Hampir habis (${c.days_remaining} hari)` };
    case 'DICABUT':
      return { status: 'BATAL', label: 'Dicabut' };
    case 'DALAM_PERPANJANGAN':
      return { status: 'DIPROSES', label: 'Dalam perpanjangan' };
    default:
      return { status: 'HIJAU', label: c.expiry_date ? 'Aktif' : 'Aktif (seumur hidup)' };
  }
}

@Component({
  selector: 'app-employees-page',
  imports: [
    ReactiveFormsModule,
    HasPermissionDirective,
    AppPageHeaderComponent,
    AppDataTableComponent,
    AppCellDirective,
    AppRowActionsDirective,
    AppButtonComponent,
    AppModalComponent,
    AppTabsComponent,
    AppFormInputComponent,
    AppSelectSearchComponent,
    AppCheckboxComponent,
    AppStatusBadgeComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Master Pegawai & Dokter" subtitle="Pegawai tetap, kontrak, dokter mitra, PPDS/Koas beserta kredensial STR/SIP" [breadcrumbs]="[{ label: 'HRIS' }, { label: 'Pegawai' }]">
      <app-button actions *hasPermission="'pegawai.create'" (click)="openCreate()">Tambah Pegawai</app-button>
    </app-page-header>

    <app-data-table #table [columns]="columns" [loader]="load" [filters]="filters" searchPlaceholder="Cari nama, NIP, NIK, spesialisasi...">
      <ng-template appCell="display_name" let-row>
        <div class="min-w-0">
          <p class="truncate font-medium text-slate-800">{{ row.display_name }}</p>
          <p class="truncate text-xs text-slate-500">{{ row.employee_no }}{{ row.specialization ? ' - ' + row.specialization : '' }}</p>
        </div>
      </ng-template>
      <ng-template appCell="employee_type" let-row>
        <app-status-badge [status]="row.employee_type" [label]="typeLabel(row.employee_type)" tone="teal" size="sm" [dot]="false" />
      </ng-template>
      <ng-template appCell="status" let-row><app-status-badge [status]="row.status" size="sm" /></ng-template>
      <ng-template appRowActions let-row>
        <app-button size="sm" variant="ghost" (click)="openEdit(row)">{{ canEdit() ? 'Ubah' : 'Detail' }}</app-button>
        <app-button *hasPermission="'pegawai.delete'" size="sm" variant="ghost" (click)="remove(row)">Hapus</app-button>
      </ng-template>
    </app-data-table>

    <app-modal [(open)]="formOpen" [title]="editing() ? editing()!.display_name : 'Tambah Pegawai'" [subtitle]="editing()?.employee_no" size="xl" [dismissible]="!saving()">
      <app-tabs [tabs]="tabs()" [(active)]="tab" class="mb-5" />

      @if (editing()?.practice; as ps) {
        @if (ps.requires_license) {
          <div class="mb-4 rounded-lg border px-4 py-3 text-sm" [class]="ps.can_practice ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-800'">
            @if (ps.can_practice) {
              Izin praktik berlaku{{ ps.nearest_expiry ? '. Masa berlaku terdekat habis ' + ps.nearest_expiry + ' (' + ps.days_remaining + ' hari lagi).' : '.' }}
            } @else {
              <b>Diblokir dari jadwal praktik/shift klinis:</b> {{ ps.reasons.join('; ') || 'STR/SIP belum lengkap' }}
            }
          </div>
        }
      }

      <form [formGroup]="form" (ngSubmit)="save()" id="employee-form">
        <div [hidden]="tab() !== 'data'" class="grid grid-cols-1 gap-4 md:grid-cols-3">
          <app-form-input label="NIP / No. Pegawai" formControlName="employee_no" [required]="true" />
          <app-form-input label="Nama lengkap (tanpa gelar)" formControlName="full_name" [required]="true" class="md:col-span-2" />
          <app-form-input label="Gelar depan" formControlName="front_title" placeholder="dr., drg., Prof." />
          <app-form-input label="Gelar belakang" formControlName="back_title" placeholder="Sp.PD, M.Kes" />
          <app-form-input label="NIK" formControlName="nik" [maxlength]="16" hint="16 digit" />
          <app-select-search label="Jenis kelamin" formControlName="gender" [options]="genderOptions" [searchable]="false" [clearable]="false" [required]="true" />
          <app-form-input label="Tempat lahir" formControlName="birth_place" />
          <app-form-input label="Tanggal lahir" type="date" formControlName="birth_date" />

          <app-select-search label="Status kepegawaian" formControlName="employee_type" [options]="employeeTypeOptions" [searchable]="false" [clearable]="false" [required]="true" />
          <app-select-search label="Profesi" formControlName="profession" [options]="professionOptions" [clearable]="false" [required]="true" />
          <app-form-input label="Spesialisasi / Subspesialisasi" formControlName="specialization" />
          <app-form-input label="Jabatan" formControlName="position_title" />
          <app-select-search label="Unit kerja" formControlName="unit_id" [options]="unitOptions()" />
          <app-select-search label="Departemen / KSM" formControlName="department_id" [options]="departmentOptions()" />
          <app-form-input label="Tanggal bergabung" type="date" formControlName="join_date" />
          <app-form-input label="Tanggal berakhir kontrak" type="date" formControlName="end_date" [hint]="needsEndDate() ? 'Wajib untuk kontrak/mitra/PPDS/Koas/magang' : ''" />
          <app-select-search label="Status" formControlName="status" [options]="statusOptions" [searchable]="false" [clearable]="false" />

          <h3 class="mt-2 text-sm font-semibold text-slate-700 md:col-span-3">Pajak, BPJS & Rekening</h3>
          <app-select-search label="Status PTKP" formControlName="ptkp_status" [options]="ptkpOptions" [searchable]="false" [clearable]="false" [required]="true" />
          <app-form-input label="NPWP" formControlName="npwp" />
          <app-form-input label="Status perkawinan" formControlName="marital_status" />
          <app-form-input label="No. BPJS Kesehatan" formControlName="bpjs_kes_no" />
          <app-form-input label="No. BPJS Ketenagakerjaan" formControlName="bpjs_tk_no" />
          <app-form-input label="Bank" formControlName="bank_name" />
          <app-form-input label="No. rekening" formControlName="bank_account_no" />
          <app-form-input label="Nama pemilik rekening" formControlName="bank_account_name" class="md:col-span-2" />

          <h3 class="mt-2 text-sm font-semibold text-slate-700 md:col-span-3">Kontak & Integrasi</h3>
          <app-form-input label="Telepon" type="tel" formControlName="phone" />
          <app-form-input label="Email" type="email" formControlName="email" />
          <app-form-input label="ID Practitioner SATUSEHAT (IHS)" formControlName="ihs_practitioner_id" />
          <app-form-input label="Alamat" type="textarea" formControlName="address" [rows]="2" class="md:col-span-2" />
          <app-form-input label="Tag RFID presensi" formControlName="rfid_tag" />
        </div>

        <div [hidden]="tab() !== 'doctor'" class="grid grid-cols-1 gap-4 md:grid-cols-2" formGroupName="doctor">
          <app-form-input label="Kode DPJP BPJS (HFIS)" formControlName="bpjs_doctor_code" />
          <app-select-search label="Poliklinik utama" formControlName="main_polyclinic_id" [fetcher]="lookup.searchPolyclinics" [selectedLabel]="editing()?.doctor?.main_polyclinic?.name" placeholder="Cari poliklinik..." />
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 md:col-span-2">
            <app-checkbox formControlName="is_dpjp" label="DPJP" hint="Dokter penanggung jawab pelayanan" variant="switch" />
            <app-checkbox formControlName="is_consultant" label="Konsulen" variant="switch" />
            <app-checkbox formControlName="is_surgeon" label="Operator bedah" variant="switch" />
            <app-checkbox formControlName="is_anesthesiologist" label="Anestesiolog" variant="switch" />
            <app-checkbox formControlName="is_radiologist" label="Radiolog" variant="switch" />
            <app-checkbox formControlName="is_pathologist" label="Patolog" variant="switch" />
          </div>
        </div>
      </form>

      @if (tab() === 'credentials' && editing()) {
        <div class="mb-3 flex items-center justify-between">
          <p class="text-sm text-slate-600">STR, SIP/SIK/SIPA, dan sertifikat kompetensi. Izin yang habis memblokir jadwal praktik secara otomatis.</p>
          <app-button *hasPermission="'kredensial.create'" size="sm" (click)="openCredential(null)">Tambah Kredensial</app-button>
        </div>
        <app-data-table [columns]="credColumns" [data]="credentials()" [searchable]="false" [paginated]="false" [toolbar]="false" emptyText="Belum ada kredensial">
          <ng-template appCell="computed_status" let-row>
            <app-status-badge [status]="badge(row).status" [label]="badge(row).label" size="sm" />
          </ng-template>
          <ng-template appRowActions let-row>
            <app-button *hasPermission="'kredensial.update'" size="sm" variant="ghost" (click)="openCredential(row)">Ubah</app-button>
            <app-button *hasPermission="'kredensial.delete'" size="sm" variant="ghost" (click)="removeCredential(row)">Hapus</app-button>
          </ng-template>
        </app-data-table>
      }

      <ng-container footer>
        <app-button variant="secondary" [disabled]="saving()" (click)="formOpen.set(false)">Tutup</app-button>
        @if (tab() !== 'credentials' && canEdit()) {
          <app-button type="submit" form="employee-form" [loading]="saving()">Simpan</app-button>
        }
      </ng-container>
    </app-modal>

    <app-modal [(open)]="credOpen" [title]="credEditing() ? 'Ubah Kredensial' : 'Tambah Kredensial'" [dismissible]="!credSaving()">
      <form class="grid grid-cols-1 gap-4 sm:grid-cols-2" [formGroup]="credForm" (ngSubmit)="saveCredential()" id="cred-form">
        <app-select-search label="Jenis" formControlName="credential_type" [options]="credentialTypeOptions" [clearable]="false" [required]="true" class="sm:col-span-2" />
        <app-form-input label="Nomor" formControlName="credential_no" [required]="true" class="sm:col-span-2" />
        <app-form-input label="Penerbit" formControlName="issuer" placeholder="KKI / Dinas Kesehatan / MTKI" class="sm:col-span-2" />
        <app-form-input label="Tanggal terbit" type="date" formControlName="issued_date" />
        <app-form-input label="Berlaku sampai" type="date" formControlName="expiry_date" hint="Kosongkan bila berlaku seumur hidup (STR)" />
        <app-form-input label="Pengingat (hari sebelum habis)" type="number" formControlName="reminder_days" [min]="1" [max]="730" />
        <app-select-search label="Status" formControlName="status" [options]="credStatusOptions" [searchable]="false" [clearable]="false" />
        <app-form-input label="Catatan" type="textarea" formControlName="notes" [rows]="2" class="sm:col-span-2" />
      </form>
      <ng-container footer>
        <app-button variant="secondary" [disabled]="credSaving()" (click)="credOpen.set(false)">Batal</app-button>
        <app-button type="submit" form="cred-form" [loading]="credSaving()">Simpan</app-button>
      </ng-container>
    </app-modal>
  `,
})
export class EmployeesPage implements OnInit {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly auth = inject(AuthService);
  protected readonly lookup = inject(HrisLookupService);
  private readonly table = viewChild.required<AppDataTableComponent<Employee>>('table');

  protected readonly columns: TableColumn<Employee>[] = [
    { key: 'display_name', label: 'Nama', sortable: true, width: 'minmax(240px,2fr)' },
    { key: 'profession', label: 'Profesi', width: 'minmax(160px,1fr)', value: (r) => labelOf(PROFESSIONS, r.profession) },
    { key: 'employee_type', label: 'Status Pegawai', sortable: true, width: '170px' },
    { key: 'unit.name', label: 'Unit', width: 'minmax(160px,1fr)' },
    { key: 'department.name', label: 'KSM/Departemen', width: 'minmax(180px,1fr)' },
    { key: 'status', label: 'Status', sortable: true, width: '120px' },
  ];
  protected readonly filters: TableFilter[] = [
    { key: 'employee_type', label: 'Status pegawai', options: EMPLOYEE_TYPES },
    { key: 'profession', label: 'Profesi', options: PROFESSIONS },
    { key: 'status', label: 'Status', options: EMPLOYEE_STATUSES },
    { key: 'doctors_only', label: 'Dokter', options: [{ value: 'true', label: 'Hanya dokter' }] },
  ];
  protected readonly credColumns: TableColumn<Credential>[] = [
    { key: 'credential_type', label: 'Jenis', width: '110px' },
    { key: 'credential_no', label: 'Nomor', width: 'minmax(180px,1.5fr)' },
    { key: 'issuer', label: 'Penerbit', width: 'minmax(140px,1fr)' },
    { key: 'expiry_date', label: 'Berlaku s.d.', type: 'date', width: '130px' },
    { key: 'computed_status', label: 'Status', width: '210px' },
  ];

  protected readonly genderOptions: SelectOption[] = [{ value: 'L', label: 'Laki-laki' }, { value: 'P', label: 'Perempuan' }];
  protected readonly employeeTypeOptions: SelectOption[] = EMPLOYEE_TYPES;
  protected readonly professionOptions: SelectOption[] = PROFESSIONS;
  protected readonly statusOptions: SelectOption[] = EMPLOYEE_STATUSES;
  protected readonly ptkpOptions: SelectOption[] = PTKP;
  protected readonly credentialTypeOptions: SelectOption[] = CREDENTIAL_TYPES;
  protected readonly credStatusOptions: SelectOption[] = [
    { value: 'AKTIF', label: 'Aktif (otomatis kedaluwarsa sesuai tanggal)' },
    { value: 'DALAM_PERPANJANGAN', label: 'Dalam perpanjangan' },
    { value: 'DICABUT', label: 'Dicabut' },
  ];
  protected readonly unitOptions = signal<SelectOption[]>([]);
  protected readonly departmentOptions = signal<SelectOption[]>([]);

  protected readonly formOpen = signal(false);
  protected readonly saving = signal(false);
  protected readonly editing = signal<Employee | null>(null);
  protected readonly tab = signal('data');
  protected readonly credentials = signal<Credential[]>([]);
  protected readonly credOpen = signal(false);
  protected readonly credSaving = signal(false);
  protected readonly credEditing = signal<Credential | null>(null);
  protected readonly canEdit = computed(() => this.auth.has(this.editing() ? 'pegawai.update' : 'pegawai.create'));

  protected readonly form = this.fb.group({
    employee_no: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(30)]],
    full_name: ['', [Validators.required, Validators.maxLength(150)]],
    front_title: [''],
    back_title: [''],
    nik: ['', [Validators.pattern(/^\d{16}$/)]],
    gender: ['L', Validators.required],
    birth_place: [''],
    birth_date: [''],
    employee_type: ['TETAP', Validators.required],
    profession: ['PERAWAT', Validators.required],
    specialization: [''],
    position_title: [''],
    unit_id: [null as number | null],
    department_id: [null as number | null],
    join_date: [''],
    end_date: [''],
    marital_status: [''],
    ptkp_status: ['TK/0', Validators.required],
    npwp: [''],
    bpjs_kes_no: [''],
    bpjs_tk_no: [''],
    bank_name: [''],
    bank_account_no: [''],
    bank_account_name: [''],
    address: [''],
    phone: [''],
    email: ['', Validators.email],
    ihs_practitioner_id: [''],
    rfid_tag: [''],
    status: ['AKTIF'],
    doctor: this.fb.group({
      bpjs_doctor_code: [''],
      main_polyclinic_id: [null as number | null],
      is_dpjp: [true],
      is_consultant: [false],
      is_surgeon: [false],
      is_anesthesiologist: [false],
      is_radiologist: [false],
      is_pathologist: [false],
    }),
  });

  private readonly profession = toSignal(this.form.controls.profession.valueChanges, { initialValue: this.form.controls.profession.value });
  private readonly employeeType = toSignal(this.form.controls.employee_type.valueChanges, { initialValue: this.form.controls.employee_type.value });
  protected readonly isDoctor = computed(() => DOCTOR_PROFESSIONS.has(this.profession() ?? ''));
  protected readonly needsEndDate = computed(() => ['KONTRAK', 'MITRA', 'PPDS', 'KOAS', 'MAGANG'].includes(this.employeeType() ?? ''));
  protected readonly tabs = computed<TabItem[]>(() => [
    { key: 'data', label: 'Data Pegawai' },
    { key: 'doctor', label: 'Profil Dokter', disabled: !this.isDoctor() },
    { key: 'credentials', label: 'Kredensial STR/SIP', disabled: !this.editing(), badge: this.editing() ? this.credentials().length : null },
  ]);

  protected readonly credForm = this.fb.group({
    credential_type: ['STR', Validators.required],
    credential_no: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(80)]],
    issuer: [''],
    issued_date: [''],
    expiry_date: [''],
    reminder_days: [180 as number | null, [Validators.min(1), Validators.max(730)]],
    status: ['AKTIF'],
    notes: [''],
  });

  protected readonly load = (q: TableQuery) => this.api.getPage<Employee>('/hris/employees', q);
  protected typeLabel = (t: string) => labelOf(EMPLOYEE_TYPES, t);
  protected badge = credentialBadge;

  ngOnInit(): void {
    this.lookup.unitOptions().subscribe((o) => this.unitOptions.set(o));
    this.lookup.departmentOptions().subscribe((o) => this.departmentOptions.set(o));
  }

  protected openCreate(): void {
    this.editing.set(null);
    this.credentials.set([]);
    this.tab.set('data');
    this.form.reset({
      gender: 'L', employee_type: 'TETAP', profession: 'PERAWAT', ptkp_status: 'TK/0', status: 'AKTIF',
      doctor: { is_dpjp: true, is_consultant: false, is_surgeon: false, is_anesthesiologist: false, is_radiologist: false, is_pathologist: false },
    });
    this.form.enable();
    this.formOpen.set(true);
  }

  protected openEdit(row: Employee): void {
    this.api.get<Employee>(`/hris/employees/${row.id}`).subscribe({
      next: (e) => {
        this.editing.set(e);
        this.tab.set('data');
        this.form.reset({
          employee_no: e.employee_no, full_name: e.full_name, front_title: e.front_title ?? '', back_title: e.back_title ?? '',
          nik: e.nik ?? '', gender: e.gender, birth_place: e.birth_place ?? '', birth_date: e.birth_date ?? '',
          employee_type: e.employee_type, profession: e.profession, specialization: e.specialization ?? '', position_title: e.position_title ?? '',
          unit_id: e.unit?.id ?? null, department_id: e.department?.id ?? null, join_date: e.join_date ?? '', end_date: e.end_date ?? '',
          marital_status: e.marital_status ?? '', ptkp_status: e.ptkp_status, npwp: e.npwp ?? '', bpjs_kes_no: e.bpjs_kes_no ?? '',
          bpjs_tk_no: e.bpjs_tk_no ?? '', bank_name: e.bank_name ?? '', bank_account_no: e.bank_account_no ?? '',
          bank_account_name: e.bank_account_name ?? '', address: e.address ?? '', phone: e.phone ?? '', email: e.email ?? '',
          ihs_practitioner_id: e.ihs_practitioner_id ?? '', rfid_tag: e.rfid_tag ?? '', status: e.status,
          doctor: {
            bpjs_doctor_code: e.doctor?.bpjs_doctor_code ?? '', main_polyclinic_id: e.doctor?.main_polyclinic?.id ?? null,
            is_dpjp: e.doctor?.is_dpjp ?? true, is_consultant: e.doctor?.is_consultant ?? false, is_surgeon: e.doctor?.is_surgeon ?? false,
            is_anesthesiologist: e.doctor?.is_anesthesiologist ?? false, is_radiologist: e.doctor?.is_radiologist ?? false,
            is_pathologist: e.doctor?.is_pathologist ?? false,
          },
        });
        if (this.canEdit()) this.form.enable();
        else this.form.disable();
        this.formOpen.set(true);
        this.loadCredentials(e.id);
      },
      error: (err: ApiError) => this.toast.error(err.message),
    });
  }

  private loadCredentials(employeeId: number): void {
    if (!this.auth.has('kredensial.view')) return;
    this.api.get<Credential[]>(`/hris/employees/${employeeId}/credentials`).subscribe({
      next: (list) => this.credentials.set(list),
      error: (err: ApiError) => this.toast.error(err.message),
    });
  }

  private refreshEditing(): void {
    const e = this.editing();
    if (!e) return;
    this.api.get<Employee>(`/hris/employees/${e.id}`).subscribe((fresh) => this.editing.set(fresh));
    this.loadCredentials(e.id);
  }

  protected save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.tab.set(this.form.controls.doctor.invalid && this.isDoctor() ? 'doctor' : 'data');
      return;
    }
    const v = this.form.getRawValue();
    const blank = (s: string | null | undefined) => (s && s.trim() ? s.trim() : null);
    const body = {
      employee_no: v.employee_no, full_name: v.full_name, front_title: blank(v.front_title), back_title: blank(v.back_title),
      nik: blank(v.nik), gender: v.gender, birth_place: blank(v.birth_place), birth_date: blank(v.birth_date),
      employee_type: v.employee_type, profession: v.profession, specialization: blank(v.specialization), position_title: blank(v.position_title),
      unit_id: v.unit_id, department_id: v.department_id, join_date: blank(v.join_date), end_date: blank(v.end_date),
      marital_status: blank(v.marital_status), ptkp_status: v.ptkp_status, npwp: blank(v.npwp), bpjs_kes_no: blank(v.bpjs_kes_no),
      bpjs_tk_no: blank(v.bpjs_tk_no), bank_name: blank(v.bank_name), bank_account_no: blank(v.bank_account_no),
      bank_account_name: blank(v.bank_account_name), address: blank(v.address), phone: blank(v.phone), email: blank(v.email),
      ihs_practitioner_id: blank(v.ihs_practitioner_id), rfid_tag: blank(v.rfid_tag), status: v.status,
      doctor: this.isDoctor() ? { ...v.doctor, bpjs_doctor_code: blank(v.doctor.bpjs_doctor_code) } : null,
    };
    const current = this.editing();
    const req$ = current ? this.api.put<Employee>(`/hris/employees/${current.id}`, body) : this.api.post<Employee>('/hris/employees', body);
    this.saving.set(true);
    req$.subscribe({
      next: (saved) => {
        this.saving.set(false);
        this.toast.success(current ? 'Data pegawai diperbarui' : 'Pegawai ditambahkan. Lengkapi kredensial STR/SIP.');
        this.table().reload();
        this.editing.set(saved);
        if (!current && DOCTOR_PROFESSIONS.has(saved.profession)) this.tab.set('credentials');
        this.refreshEditing();
      },
      error: (e: ApiError) => {
        this.saving.set(false);
        const rest = applyServerErrors(this.form, e);
        this.toast.error(rest.length ? rest.join('; ') : e.message);
      },
    });
  }

  protected async remove(e: Employee): Promise<void> {
    const ok = await this.confirm.ask({
      title: 'Hapus pegawai?', message: `${e.display_name} akan dihapus dan jadwal praktiknya dinonaktifkan.`, variant: 'danger', confirmText: 'Hapus',
    });
    if (!ok) return;
    this.api.delete(`/hris/employees/${e.id}`).subscribe({
      next: () => {
        this.toast.success('Pegawai dihapus');
        this.table().reload();
      },
      error: (err: ApiError) => this.toast.error(err.message),
    });
  }

  protected openCredential(c: Credential | null): void {
    this.credEditing.set(c);
    this.credForm.reset({
      credential_type: c?.credential_type ?? 'STR', credential_no: c?.credential_no ?? '', issuer: c?.issuer ?? '',
      issued_date: c?.issued_date ?? '', expiry_date: c?.expiry_date ?? '', reminder_days: c?.reminder_days ?? 180,
      status: c && c.stored_status !== 'KEDALUWARSA' ? c.stored_status : 'AKTIF', notes: c?.notes ?? '',
    });
    this.credOpen.set(true);
  }

  protected saveCredential(): void {
    const emp = this.editing();
    if (!emp) return;
    if (this.credForm.invalid) {
      this.credForm.markAllAsTouched();
      return;
    }
    const v = this.credForm.getRawValue();
    const body = {
      credential_type: v.credential_type, credential_no: v.credential_no, issuer: v.issuer || null,
      issued_date: v.issued_date || null, expiry_date: v.expiry_date || null, reminder_days: v.reminder_days ?? 180,
      status: v.status, notes: v.notes || null,
    };
    const current = this.credEditing();
    const req$ = current ? this.api.put<Credential>(`/hris/credentials/${current.id}`, body) : this.api.post<Credential>(`/hris/employees/${emp.id}/credentials`, body);
    this.credSaving.set(true);
    req$.subscribe({
      next: (saved) => {
        this.credSaving.set(false);
        this.credOpen.set(false);
        if (saved.blocks_practice) this.toast.warning('Kredensial tersimpan, tetapi izin ini sudah tidak berlaku. Jadwal praktik diblokir.');
        else this.toast.success('Kredensial disimpan');
        this.refreshEditing();
      },
      error: (e: ApiError) => {
        this.credSaving.set(false);
        const rest = applyServerErrors(this.credForm, e);
        this.toast.error(rest.length ? rest.join('; ') : e.message);
      },
    });
  }

  protected async removeCredential(c: Credential): Promise<void> {
    const ok = await this.confirm.ask({ title: 'Hapus kredensial?', message: `${c.credential_type} ${c.credential_no} akan dihapus.`, variant: 'danger', confirmText: 'Hapus' });
    if (!ok) return;
    this.api.delete(`/hris/credentials/${c.id}`).subscribe({
      next: () => {
        this.toast.success('Kredensial dihapus');
        this.refreshEditing();
      },
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }
}
