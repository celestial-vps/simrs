import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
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
import { addDaysISO, todayISO } from '../hris/hris.models';
import { FrontOfficeLookupService } from './front-office-lookup.service';
import { DAYS, EXCEPTION_TYPES, Schedule, ScheduleException, SessionAvailability, blank } from './front-office.models';

/** Jadwal praktik dokter multi-sesi dengan kuota JKN/asuransi/umum, pengecualian (cuti/pengganti), dan ketersediaan. */
@Component({
  selector: 'app-doctor-schedule-page',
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
    AppSelectSearchComponent,
    AppCheckboxComponent,
    AppStatusBadgeComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Jadwal Praktik Dokter" subtitle="Sesi praktik per poli, kuota per penjamin, batas booking online, dan pengecualian jadwal" [breadcrumbs]="[{ label: 'Poliklinik' }, { label: 'Jadwal Dokter' }]">
      <ng-container actions>
        <app-button *hasPermission="'jadwal_dokter.update'" variant="secondary" (click)="openException()">Catat Cuti/Pengganti</app-button>
        <app-button *hasPermission="'jadwal_dokter.create'" (click)="openCreate()">Tambah Jadwal</app-button>
      </ng-container>
    </app-page-header>

    <app-tabs [tabs]="tabs" [(active)]="tab" class="mb-4" />

    @if (tab() === 'schedules') {
      <app-data-table #table [columns]="columns" [loader]="load" [filters]="filters" searchPlaceholder="Cari dokter atau poliklinik...">
        <ng-template appCell="doctor" let-row>
          <div class="min-w-0">
            <p class="truncate font-medium">{{ row.doctor.name }}</p>
            <p class="truncate text-xs text-slate-500">{{ row.polyclinic.name }}{{ row.room_name ? ' - ' + row.room_name : '' }}</p>
          </div>
        </ng-template>
        <ng-template appCell="time" let-row>
          <span class="text-sm">{{ row.day_name }}, {{ row.start_time }}-{{ row.end_time }}</span>
          <p class="text-xs text-slate-500">Sesi {{ row.session_no }}</p>
        </ng-template>
        <ng-template appCell="quota" let-row>
          <span class="text-xs">JKN {{ row.quota_jkn }} - Asuransi {{ row.quota_insurance }} - Umum {{ row.quota_general }}</span>
          <p class="text-xs text-slate-500">Online {{ row.quota_online_pct }}%</p>
        </ng-template>
        <ng-template appCell="validity" let-row>
          <span class="text-xs">{{ row.valid_from }} s.d. {{ row.valid_to || 'seterusnya' }}</span>
        </ng-template>
        <ng-template appCell="is_active" let-row>
          @if (row.is_active) {
            <app-status-badge status="AKTIF" size="sm" />
          } @else {
            <app-status-badge status="NONAKTIF" [label]="row.blocked_reason ? 'Diblokir' : 'Nonaktif'" size="sm" />
            @if (row.blocked_reason) { <p class="mt-1 text-[11px] text-red-700">{{ row.blocked_reason }}</p> }
          }
        </ng-template>
        <ng-template appRowActions let-row>
          <app-button *hasPermission="'jadwal_dokter.update'" size="sm" variant="ghost" (click)="openEdit(row)">Ubah</app-button>
          <app-button *hasPermission="'jadwal_dokter.delete'" size="sm" variant="ghost" (click)="remove(row)">Hapus</app-button>
        </ng-template>
      </app-data-table>
    }

    @if (tab() === 'exceptions') {
      <div class="mb-3 grid max-w-xl grid-cols-2 gap-3">
        <app-form-input label="Dari" type="date" [formControl]="excFrom" />
        <app-form-input label="Sampai" type="date" [formControl]="excTo" />
      </div>
      <app-data-table #excTable [columns]="excColumns" [loader]="loadExceptions" [searchable]="false" [extraParams]="excParams()" emptyText="Tidak ada pengecualian jadwal">
        <ng-template appCell="exception_type" let-row>
          <app-status-badge [status]="row.exception_type === 'PENGGANTI' || row.exception_type === 'TAMBAHAN' ? 'BIRU' : 'KUNING'" [label]="row.exception_type" size="sm" />
        </ng-template>
        <ng-template appCell="detail" let-row>
          <span class="text-sm">{{ row.schedule_label || 'Semua sesi' }}</span>
          @if (row.replacement) { <p class="text-xs text-slate-600">Pengganti: {{ row.replacement.name }}</p> }
          @if (row.reason) { <p class="text-xs text-slate-500">{{ row.reason }}</p> }
        </ng-template>
        <ng-template appCell="active_bookings" let-row>
          @if (row.active_bookings > 0) {
            <app-status-badge status="MERAH" [label]="row.active_bookings + ' booking perlu dihubungi'" size="sm" />
          } @else {
            <span class="text-xs text-slate-500">-</span>
          }
        </ng-template>
        <ng-template appRowActions let-row>
          <app-button *hasPermission="'jadwal_dokter.update'" size="sm" variant="ghost" (click)="removeException(row)">Hapus</app-button>
        </ng-template>
      </app-data-table>
    }

    @if (tab() === 'availability') {
      <div class="mb-4 grid grid-cols-1 gap-3 md:grid-cols-[180px_1fr_auto] md:items-end">
        <app-form-input label="Tanggal" type="date" [formControl]="availDate" [min]="today" />
        <app-select-search label="Poliklinik" [formControl]="availPoli" [fetcher]="lookup.searchPolyclinics" placeholder="Semua poliklinik" />
        <app-button variant="secondary" [loading]="availLoading()" (click)="loadAvailability()">Tampilkan</app-button>
      </div>
      <div class="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        @for (s of availability(); track s.schedule_id) {
          <div class="rounded-xl border bg-white p-4 shadow-sm" [class]="s.available ? 'border-slate-200' : 'border-red-200 bg-red-50/40'">
            <div class="mb-2 flex items-start justify-between gap-2">
              <div class="min-w-0">
                <p class="truncate font-semibold text-slate-800">{{ s.acting_doctor.name }}</p>
                @if (s.acting_doctor.id !== s.doctor.id) { <p class="text-xs text-amber-700">Menggantikan {{ s.doctor.name }}</p> }
                <p class="text-xs text-slate-500">{{ s.polyclinic.name }} - {{ s.start_time }}-{{ s.end_time }}{{ s.room_name ? ' - ' + s.room_name : '' }}</p>
              </div>
              <app-status-badge [status]="s.available ? 'TERSEDIA' : 'BATAL'" [label]="s.available ? 'Tersedia' : 'Tidak tersedia'" size="sm" />
            </div>
            @if (s.unavailable_reason) { <p class="mb-2 text-xs text-red-700">{{ s.unavailable_reason }}</p> }
            @for (q of s.quotas; track q.category) {
              @if (q.quota > 0) {
                <div class="mb-2">
                  <div class="flex justify-between text-xs"><span>{{ q.category }}</span><span>{{ q.used }}/{{ q.quota }} (online {{ q.online_used }}/{{ q.online_quota }})</span></div>
                  <div class="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                    <div class="h-full rounded-full" [class]="q.remaining === 0 ? 'bg-red-500' : 'bg-primary-500'" [style.width.%]="q.quota ? (q.used / q.quota) * 100 : 0"></div>
                  </div>
                </div>
              }
            }
            <p class="mt-2 text-xs text-slate-600">Estimasi layanan berikutnya: <b>{{ s.estimated_next_time }}</b> ({{ s.avg_service_minutes }} menit/pasien)</p>
          </div>
        } @empty {
          <p class="col-span-full py-10 text-center text-sm text-slate-500">{{ availLoading() ? 'Memuat...' : 'Tidak ada sesi praktik pada tanggal ini' }}</p>
        }
      </div>
    }

    <app-modal [(open)]="formOpen" [title]="editing() ? 'Ubah Jadwal Praktik' : 'Tambah Jadwal Praktik'" size="lg" [dismissible]="!saving()">
      <form [formGroup]="form" (ngSubmit)="save()" id="schedule-form" class="grid grid-cols-1 gap-4 md:grid-cols-3">
        <app-select-search label="Dokter" formControlName="doctor_id" [fetcher]="doctorFetcher" [selectedLabel]="editing()?.doctor?.name" [required]="true" class="md:col-span-2" />
        <app-select-search label="Poliklinik" formControlName="polyclinic_id" [fetcher]="lookup.searchPolyclinics" [selectedLabel]="editing()?.polyclinic?.name" [required]="true" />
        <app-select-search label="Hari" formControlName="day_of_week" [options]="dayOptions" [searchable]="false" [clearable]="false" [required]="true" />
        <app-form-input label="Jam mulai" type="time" formControlName="start_time" [required]="true" />
        <app-form-input label="Jam selesai" type="time" formControlName="end_time" [required]="true" />
        <app-form-input label="Sesi ke" type="number" formControlName="session_no" [min]="1" [max]="9" />
        <app-form-input label="Ruang" formControlName="room_name" placeholder="Ruang 2A" />
        <app-form-input label="Booking online (%)" type="number" formControlName="quota_online_pct" [min]="0" [max]="100" hint="Sisa kuota untuk pendaftaran langsung" />
        <app-form-input label="Kuota JKN (BPJS)" type="number" formControlName="quota_jkn" [min]="0" />
        <app-form-input label="Kuota asuransi/perusahaan" type="number" formControlName="quota_insurance" [min]="0" />
        <app-form-input label="Kuota umum" type="number" formControlName="quota_general" [min]="0" />
        <app-form-input label="Berlaku mulai" type="date" formControlName="valid_from" [required]="true" />
        <app-form-input label="Berlaku sampai" type="date" formControlName="valid_to" hint="Kosongkan bila tanpa batas" />
        <app-checkbox formControlName="is_active" label="Aktif" variant="switch" hint="Ditolak bila STR/SIP dokter tidak berlaku" />
      </form>
      <ng-container footer>
        <app-button variant="secondary" [disabled]="saving()" (click)="formOpen.set(false)">Batal</app-button>
        <app-button type="submit" form="schedule-form" [loading]="saving()">Simpan</app-button>
      </ng-container>
    </app-modal>

    <app-modal [(open)]="excOpen" title="Pengecualian Jadwal" subtitle="Cuti, libur, seminar, operasi, atau dokter pengganti pada tanggal tertentu" [dismissible]="!excSaving()">
      <form [formGroup]="excForm" (ngSubmit)="saveException()" id="exc-form" class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <app-select-search label="Dokter" formControlName="doctor_id" [fetcher]="doctorFetcher" [required]="true" class="sm:col-span-2" (selectionChange)="excDoctorChanged()" />
        <app-form-input label="Tanggal" type="date" formControlName="exception_date" [min]="today" [required]="true" (change)="excDoctorChanged()" />
        <app-select-search label="Jenis" formControlName="exception_type" [options]="excTypeOptions" [searchable]="false" [clearable]="false" [required]="true" />
        <app-select-search label="Sesi" formControlName="schedule_id" [options]="excSessions()" placeholder="Semua sesi hari itu" class="sm:col-span-2" />
        @if (excForm.controls.exception_type.value === 'PENGGANTI') {
          <app-select-search label="Dokter pengganti" formControlName="replacement_doctor_id" [fetcher]="doctorFetcher" [required]="true" class="sm:col-span-2" />
        }
        <app-form-input label="Keterangan" type="textarea" formControlName="reason" [rows]="2" class="sm:col-span-2" />
      </form>
      <ng-container footer>
        <app-button variant="secondary" [disabled]="excSaving()" (click)="excOpen.set(false)">Batal</app-button>
        <app-button type="submit" form="exc-form" [loading]="excSaving()">Simpan</app-button>
      </ng-container>
    </app-modal>
  `,
})
export class DoctorSchedulePage {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly auth = inject(AuthService);
  protected readonly lookup = inject(FrontOfficeLookupService);
  private readonly table = viewChild<AppDataTableComponent<Schedule>>('table');
  private readonly excTable = viewChild<AppDataTableComponent<ScheduleException>>('excTable');

  protected readonly today = todayISO();
  protected readonly tabs: TabItem[] = [
    { key: 'schedules', label: 'Jadwal Praktik' },
    { key: 'exceptions', label: 'Cuti & Pengganti' },
    { key: 'availability', label: 'Ketersediaan & Kuota' },
  ];
  protected readonly tab = signal('schedules');

  protected readonly columns: TableColumn<Schedule>[] = [
    { key: 'doctor', label: 'Dokter / Poli', width: 'minmax(240px,2fr)' },
    { key: 'time', label: 'Hari & jam', width: 'minmax(160px,1fr)' },
    { key: 'quota', label: 'Kuota', width: 'minmax(210px,1.2fr)' },
    { key: 'validity', label: 'Berlaku', width: 'minmax(170px,1fr)' },
    { key: 'is_active', label: 'Status', width: 'minmax(130px,1fr)' },
  ];
  protected readonly filters: TableFilter[] = [
    { key: 'day_of_week', label: 'Hari', options: DAYS },
    { key: 'active', label: 'Status', options: [{ value: 'true', label: 'Aktif' }, { value: 'false', label: 'Nonaktif/diblokir' }] },
  ];
  protected readonly excColumns: TableColumn<ScheduleException>[] = [
    { key: 'exception_date', label: 'Tanggal', type: 'date', width: '130px' },
    { key: 'doctor.name', label: 'Dokter', width: 'minmax(200px,1.5fr)' },
    { key: 'exception_type', label: 'Jenis', width: '130px' },
    { key: 'detail', label: 'Keterangan', width: 'minmax(220px,2fr)' },
    { key: 'active_bookings', label: 'Booking aktif', width: 'minmax(170px,1fr)' },
  ];
  protected readonly dayOptions: SelectOption[] = DAYS;
  protected readonly excTypeOptions: SelectOption[] = EXCEPTION_TYPES;

  protected readonly formOpen = signal(false);
  protected readonly saving = signal(false);
  protected readonly editing = signal<Schedule | null>(null);
  protected readonly form = this.fb.group({
    doctor_id: [null as number | null, Validators.required],
    polyclinic_id: [null as number | null, Validators.required],
    day_of_week: ['1', Validators.required],
    session_no: [1 as number | null, [Validators.min(1), Validators.max(9)]],
    start_time: ['08:00', Validators.required],
    end_time: ['12:00', Validators.required],
    quota_jkn: [20 as number | null, [Validators.required, Validators.min(0)]],
    quota_insurance: [5 as number | null, [Validators.required, Validators.min(0)]],
    quota_general: [10 as number | null, [Validators.required, Validators.min(0)]],
    quota_online_pct: [50 as number | null, [Validators.min(0), Validators.max(100)]],
    room_name: [''],
    valid_from: [todayISO(), Validators.required],
    valid_to: [''],
    is_active: [true],
  });

  protected readonly excFrom = this.fb.control(todayISO());
  protected readonly excTo = this.fb.control(addDaysISO(todayISO(), 30));
  private readonly excRange = signal({ from: todayISO(), to: addDaysISO(todayISO(), 30) });
  protected readonly excParams = computed(() => ({ date_from: this.excRange().from, date_to: this.excRange().to }));
  protected readonly excOpen = signal(false);
  protected readonly excSaving = signal(false);
  protected readonly excSessions = signal<SelectOption[]>([]);
  protected readonly excForm = this.fb.group({
    doctor_id: [null as number | null, Validators.required],
    exception_date: [todayISO(), Validators.required],
    exception_type: ['CUTI', Validators.required],
    schedule_id: [null as number | null],
    replacement_doctor_id: [null as number | null],
    reason: [''],
  });

  protected readonly availDate = this.fb.control(todayISO());
  protected readonly availPoli = this.fb.control<number | null>(null);
  protected readonly availability = signal<SessionAvailability[]>([]);
  protected readonly availLoading = signal(false);

  protected readonly doctorFetcher = this.lookup.doctorFetcher();
  protected readonly load = (q: TableQuery) => this.api.getPage<Schedule>('/doctor-schedules', q);
  protected readonly loadExceptions = (q: TableQuery) => this.api.getPage<ScheduleException>('/doctor-schedule-exceptions', q);

  constructor() {
    this.excFrom.valueChanges.subscribe((v) => v && this.excRange.update((r) => ({ ...r, from: v })));
    this.excTo.valueChanges.subscribe((v) => v && this.excRange.update((r) => ({ ...r, to: v })));
  }

  protected openCreate(): void {
    this.editing.set(null);
    this.form.reset({
      doctor_id: null, polyclinic_id: null, day_of_week: '1', session_no: 1, start_time: '08:00', end_time: '12:00', quota_jkn: 20,
      quota_insurance: 5, quota_general: 10, quota_online_pct: 50, room_name: '', valid_from: todayISO(), valid_to: '', is_active: true,
    });
    this.formOpen.set(true);
  }

  protected openEdit(s: Schedule): void {
    this.editing.set(s);
    this.form.reset({
      doctor_id: s.doctor.id, polyclinic_id: s.polyclinic.id, day_of_week: String(s.day_of_week), session_no: s.session_no,
      start_time: s.start_time, end_time: s.end_time, quota_jkn: s.quota_jkn, quota_insurance: s.quota_insurance,
      quota_general: s.quota_general, quota_online_pct: s.quota_online_pct, room_name: s.room_name ?? '', valid_from: s.valid_from,
      valid_to: s.valid_to ?? '', is_active: s.is_active,
    });
    this.formOpen.set(true);
  }

  protected save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const body = {
      doctor_id: v.doctor_id, polyclinic_id: v.polyclinic_id, day_of_week: Number(v.day_of_week), session_no: v.session_no ?? 1,
      start_time: v.start_time, end_time: v.end_time, quota_jkn: v.quota_jkn ?? 0, quota_insurance: v.quota_insurance ?? 0,
      quota_general: v.quota_general ?? 0, quota_online_pct: v.quota_online_pct ?? 50, room_name: blank(v.room_name),
      valid_from: v.valid_from, valid_to: blank(v.valid_to), is_active: !!v.is_active,
    };
    const current = this.editing();
    const req$ = current ? this.api.put<Schedule>(`/doctor-schedules/${current.id}`, body) : this.api.post<Schedule>('/doctor-schedules', body);
    this.saving.set(true);
    req$.subscribe({
      next: () => {
        this.saving.set(false);
        this.formOpen.set(false);
        this.toast.success(current ? 'Jadwal diperbarui' : 'Jadwal ditambahkan');
        this.table()?.reload();
      },
      error: (e: ApiError) => {
        this.saving.set(false);
        const rest = applyServerErrors(this.form, e);
        this.toast.error(rest.length ? rest.join('; ') : e.message);
      },
    });
  }

  protected async remove(s: Schedule): Promise<void> {
    const ok = await this.confirm.ask({ title: 'Hapus jadwal?', message: `${s.doctor.name} - ${s.day_name} ${s.start_time}-${s.end_time}`, variant: 'danger', confirmText: 'Hapus' });
    if (!ok) return;
    this.api.delete(`/doctor-schedules/${s.id}`).subscribe({
      next: () => {
        this.toast.success('Jadwal dihapus');
        this.table()?.reload();
      },
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  protected openException(): void {
    this.excForm.reset({ doctor_id: null, exception_date: todayISO(), exception_type: 'CUTI', schedule_id: null, replacement_doctor_id: null, reason: '' });
    this.excSessions.set([]);
    this.excOpen.set(true);
  }

  /** Muat sesi dokter pada tanggal terpilih sebagai pilihan "Sesi". */
  protected excDoctorChanged(): void {
    const v = this.excForm.getRawValue();
    this.excForm.controls.schedule_id.setValue(null);
    if (!v.doctor_id || !v.exception_date) {
      this.excSessions.set([]);
      return;
    }
    this.api.get<SessionAvailability[]>('/doctor-schedules/availability', { date: v.exception_date, doctor_id: v.doctor_id }).subscribe({
      next: (list) =>
        this.excSessions.set(list.map((s) => ({ value: s.schedule_id, label: `${s.polyclinic.name} - Sesi ${s.session_no} (${s.start_time}-${s.end_time})` }))),
      error: () => this.excSessions.set([]),
    });
  }

  protected saveException(): void {
    if (this.excForm.invalid) {
      this.excForm.markAllAsTouched();
      return;
    }
    const v = this.excForm.getRawValue();
    this.excSaving.set(true);
    this.api
      .post<ScheduleException>('/doctor-schedule-exceptions', {
        doctor_id: v.doctor_id, schedule_id: v.schedule_id, exception_date: v.exception_date, exception_type: v.exception_type,
        replacement_doctor_id: v.exception_type === 'PENGGANTI' ? v.replacement_doctor_id : null, reason: blank(v.reason),
      })
      .subscribe({
        next: (e) => {
          this.excSaving.set(false);
          this.excOpen.set(false);
          if (e.active_bookings > 0) this.toast.warning(`${e.active_bookings} booking aktif pada tanggal tersebut perlu dihubungi/dipindahkan`);
          else this.toast.success('Pengecualian jadwal dicatat');
          this.tab.set('exceptions');
          this.excTable()?.reload();
        },
        error: (e: ApiError) => {
          this.excSaving.set(false);
          const rest = applyServerErrors(this.excForm, e);
          this.toast.error(rest.length ? rest.join('; ') : e.message);
        },
      });
  }

  protected async removeException(e: ScheduleException): Promise<void> {
    const ok = await this.confirm.ask({ title: 'Hapus pengecualian?', message: `${e.doctor.name} - ${e.exception_date} (${e.exception_type})`, variant: 'danger', confirmText: 'Hapus' });
    if (!ok) return;
    this.api.delete(`/doctor-schedule-exceptions/${e.id}`).subscribe({
      next: () => {
        this.toast.success('Pengecualian dihapus');
        this.excTable()?.reload();
      },
      error: (err: ApiError) => this.toast.error(err.message),
    });
  }

  protected loadAvailability(): void {
    if (!this.availDate.value) return;
    this.availLoading.set(true);
    this.api.get<SessionAvailability[]>('/doctor-schedules/availability', { date: this.availDate.value, polyclinic_id: this.availPoli.value ?? undefined }).subscribe({
      next: (list) => {
        this.availLoading.set(false);
        this.availability.set(list);
      },
      error: (e: ApiError) => {
        this.availLoading.set(false);
        this.toast.error(e.message);
      },
    });
  }

  protected canEdit(): boolean {
    return this.auth.has('jadwal_dokter.update');
  }
}
