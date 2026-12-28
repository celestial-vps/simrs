import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Observable, map } from 'rxjs';

import { HasPermissionDirective } from '../../core/directives/has-permission.directive';
import { ApiError, TableQuery } from '../../core/models/api.models';
import { ApiService } from '../../core/services/api.service';
import { ToastService } from '../../core/services/toast.service';
import {
  AppButtonComponent,
  AppCellDirective,
  AppDataTableComponent,
  AppFormInputComponent,
  AppModalComponent,
  AppPageHeaderComponent,
  AppRowActionsDirective,
  AppSelectSearchComponent,
  AppStatusBadgeComponent,
  SelectOption,
  TableColumn,
  TableFilter,
  applyServerErrors,
} from '../../shared';
import { todayISO } from '../hris/hris.models';
import { FrontOfficeLookupService } from './front-office-lookup.service';
import {
  ALL_VISIT_TYPES,
  Booking,
  Insurance,
  PRIORITIES,
  Patient,
  Payer,
  QueueTicket,
  REFERRAL_TYPES,
  REGISTRATION_STATUSES,
  Registration,
  RegistrationResult,
  SessionAvailability,
  VISIT_TYPES,
  blank,
  formatDateTime,
} from './front-office.models';

/** Registrasi kunjungan: pasien datang langsung (cek kuota) atau dari booking, penjamin, rujukan, dan antrean nurse station. */
@Component({
  selector: 'app-registration-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    HasPermissionDirective,
    AppPageHeaderComponent,
    AppDataTableComponent,
    AppCellDirective,
    AppRowActionsDirective,
    AppButtonComponent,
    AppModalComponent,
    AppFormInputComponent,
    AppSelectSearchComponent,
    AppStatusBadgeComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Registrasi Kunjungan" subtitle="Rawat jalan, IGD, penunjang, PONEK, hemodialisis, kemoterapi, dan MCU" [breadcrumbs]="[{ label: 'Front Office' }, { label: 'Registrasi' }]">
      <ng-container actions>
        <a routerLink="/front-office/pasien"><app-button variant="secondary">Data Pasien</app-button></a>
        <app-button *hasPermission="'registrasi.create'" (click)="openCreate()">Registrasi Baru</app-button>
      </ng-container>
    </app-page-header>

    <div class="mb-3 grid max-w-xl grid-cols-2 gap-3">
      <app-form-input label="Tanggal dari" type="date" [formControl]="dateFrom" />
      <app-form-input label="Tanggal sampai" type="date" [formControl]="dateTo" />
    </div>

    <app-data-table #table [columns]="columns" [loader]="load" [filters]="filters" [extraParams]="range()" searchPlaceholder="Cari No. registrasi, nama, No. RM, No. SEP...">
      <ng-template appCell="registration_no" let-row>
        <p class="font-mono text-sm font-medium">{{ row.registration_no }}</p>
        <p class="text-xs text-slate-500">{{ fmt(row.registration_at) }}</p>
      </ng-template>
      <ng-template appCell="patient_name" let-row>
        <div class="min-w-0">
          <p class="truncate font-medium">{{ row.patient_name }} @if (row.is_new_patient) { <span class="rounded bg-sky-100 px-1 text-[10px] font-semibold text-sky-800">BARU</span> }</p>
          <p class="truncate text-xs text-slate-500">{{ row.medical_record_no }} - {{ row.patient_gender }}</p>
        </div>
      </ng-template>
      <ng-template appCell="visit_type" let-row>
        <p class="text-sm">{{ visitLabel(row.visit_type) }}</p>
        <p class="truncate text-xs text-slate-500">{{ row.polyclinic_name || '-' }}{{ row.doctor_name ? ' - ' + row.doctor_name : '' }}</p>
      </ng-template>
      <ng-template appCell="payer_name" let-row>
        <p class="text-sm">{{ row.payer_name }}</p>
        <p class="text-xs text-slate-500">{{ row.sep_no ? 'SEP ' + row.sep_no : row.member_class ? 'Kelas ' + row.member_class : '' }}</p>
      </ng-template>
      <ng-template appCell="status" let-row><app-status-badge [status]="row.status" size="sm" /></ng-template>
      <ng-template appRowActions let-row>
        @if (row.status !== 'BATAL' && row.bill_status === 'OPEN') {
          <app-button *hasPermission="'registrasi.update'" size="sm" variant="ghost" (click)="openUpdate(row)">Ubah</app-button>
        }
        @if (row.visit_type !== 'RAWAT_INAP' && ['TERDAFTAR', 'MENUNGGU_PERAWAT', 'MENUNGGU_DOKTER'].includes(row.status)) {
          <app-button *hasPermission="'registrasi.update'" size="sm" variant="ghost" (click)="openCancel(row)">Batalkan</app-button>
        }
      </ng-template>
    </app-data-table>

    <app-modal [(open)]="formOpen" title="Registrasi Kunjungan" subtitle="Pasien lama dicari dari EMPI; pasien baru didaftarkan terlebih dahulu di Data Pasien" size="xl" [dismissible]="!saving()">
      <div class="mb-4 grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 md:grid-cols-[1fr_auto] md:items-end">
        <app-form-input label="Dari booking (kode booking)" [formControl]="bookingCode" placeholder="BK-..." (keydown.enter)="findBooking()" />
        <app-button variant="secondary" (click)="findBooking()">Cari booking</app-button>
        @if (booking(); as b) {
          <p class="text-sm text-primary-800 md:col-span-2">
            Booking {{ b.booking_code }}: {{ b.display_name }} - {{ b.polyclinic_name }} ({{ b.doctor_name }}) - {{ b.payer_name }}
            @if (b.is_new_patient) { <b> - pasien baru: pilih/daftarkan pasien di bawah.</b> }
            <button type="button" class="ml-2 text-xs text-red-700 underline" (click)="clearBooking()">lepas booking</button>
          </p>
        }
      </div>

      <form [formGroup]="form" (ngSubmit)="save()" id="reg-form" class="grid grid-cols-1 gap-4 md:grid-cols-3">
        <app-select-search label="Pasien" formControlName="patient_id" [fetcher]="lookup.searchPatients" [resolver]="lookup.resolvePatient" [required]="true" class="md:col-span-2" (selectionChange)="patientChanged($event)" />
        <app-select-search label="Jenis kunjungan" formControlName="visit_type" [options]="visitOptions" [searchable]="false" [clearable]="false" [required]="true" (selectionChange)="refreshSessions()" />
        <app-select-search label="Penjamin" formControlName="payer_id" [options]="payerOptions()" [required]="true" [clearable]="false" (selectionChange)="refreshSessions()" />
        <app-form-input label="Hak kelas" formControlName="member_class" placeholder="Otomatis dari data penjamin" />
        <app-select-search label="Prioritas antrean" formControlName="priority" [options]="priorityOptions" [searchable]="false" [clearable]="false" />
        @if (insurances().length) {
          <div class="flex flex-wrap gap-2 md:col-span-3">
            @for (i of insurances(); track i.id) {
              <button type="button" class="rounded-full border px-3 py-1 text-xs" [class]="i.is_valid ? 'border-primary-300 bg-primary-50 text-primary-800' : 'border-slate-200 text-slate-500 line-through'" [disabled]="!i.is_valid" (click)="useInsurance(i)">
                {{ i.payer?.name }} - {{ i.card_no }}{{ i.member_class ? ' (kelas ' + i.member_class + ')' : '' }}
              </button>
            }
          </div>
        }

        @if (!booking()) {
          <app-select-search label="Poliklinik / unit" formControlName="polyclinic_id" [fetcher]="lookup.searchPolyclinics" [required]="isOutpatient()" class="md:col-span-2" (selectionChange)="refreshSessions()" />
          @if (!isOutpatient()) {
            <app-select-search label="Dokter (opsional)" formControlName="doctor_id" [fetcher]="doctorFetcher" />
          }
        }

        <app-select-search label="Asal rujukan" formControlName="referral_type" [options]="referralOptions" [searchable]="false" />
        <app-form-input label="No. rujukan / surat kontrol" formControlName="referral_no" [hint]="isJkn() && isOutpatient() ? 'Wajib untuk JKN rawat jalan' : ''" />
        <app-form-input label="Faskes perujuk" formControlName="referral_from" />
        <app-form-input label="No. SEP (input manual)" formControlName="sep_no" hint="Bridging VClaim aktif di Fase 6" />
        <app-select-search label="Tiket pendaftaran yang dilayani" formControlName="queue_ticket_id" [fetcher]="ticketFetcher" placeholder="Opsional" class="md:col-span-2" />
        <app-form-input label="Keluhan / alasan kunjungan" type="textarea" formControlName="visit_reason" [rows]="2" class="md:col-span-3" />
      </form>

      @if (isOutpatient() && !booking()) {
        <h3 class="mb-2 mt-5 text-sm font-semibold text-slate-700">Sesi dokter hari ini</h3>
        <div class="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          @for (s of sessions(); track s.schedule_id) {
            <button
              type="button"
              class="rounded-xl border p-3 text-left disabled:cursor-not-allowed disabled:opacity-60"
              [class]="selectedSession()?.schedule_id === s.schedule_id ? 'border-primary-500 bg-primary-50 ring-2 ring-primary-500/30' : 'border-slate-200 bg-white hover:border-primary-300'"
              [disabled]="!s.available"
              (click)="selectedSession.set(s)"
            >
              <p class="truncate font-medium">{{ s.acting_doctor.name }}</p>
              <p class="text-xs text-slate-500">{{ s.polyclinic.name }} - {{ s.start_time }}-{{ s.end_time }}</p>
              @if (quotaFor(s); as q) {
                <p class="mt-1 text-xs" [class]="q.remaining > 0 ? 'text-green-700' : 'text-red-700'">Sisa kuota {{ q.category }}: {{ q.remaining }}/{{ q.quota }}</p>
              }
              <p class="text-xs text-slate-600">{{ s.available ? 'Estimasi ' + s.estimated_next_time : s.unavailable_reason }}</p>
            </button>
          } @empty {
            <p class="col-span-full py-4 text-center text-sm text-slate-500">{{ sessionsLoading() ? 'Memuat...' : 'Pilih poliklinik untuk melihat sesi dokter hari ini' }}</p>
          }
        </div>
      }
      <ng-container footer>
        <app-button variant="secondary" [disabled]="saving()" (click)="formOpen.set(false)">Batal</app-button>
        <app-button type="submit" form="reg-form" [loading]="saving()">Daftarkan</app-button>
      </ng-container>
    </app-modal>

    <app-modal [(open)]="resultOpen" title="Registrasi Berhasil" size="sm">
      @if (result(); as r) {
        <div class="print-area mx-auto w-64 bg-white p-4 text-center text-black">
          <p class="text-xs uppercase">{{ visitLabel(r.registration.visit_type) }}</p>
          <p class="font-mono text-sm font-semibold">{{ r.registration.registration_no }}</p>
          <p class="mt-1 text-sm font-medium">{{ r.registration.patient_name }}</p>
          <p class="text-xs">No. RM {{ r.registration.medical_record_no }} - {{ r.registration.payer_name }}</p>
          @if (r.ticket) {
            <p class="mt-3 text-xs uppercase">Antrean {{ r.ticket.polyclinic_name }}</p>
            <p class="text-5xl font-bold">{{ r.ticket.ticket_no }}</p>
            <p class="text-xs">Menuju nurse station</p>
          }
          <p class="mt-2 text-[10px]">{{ fmt(r.registration.registration_at) }}</p>
        </div>
      }
      <ng-container footer>
        <app-button variant="secondary" (click)="resultOpen.set(false)">Tutup</app-button>
        <app-button (click)="print()">Cetak bukti</app-button>
      </ng-container>
    </app-modal>

    <app-modal [(open)]="updateOpen" title="Data Administrasi Kunjungan" [subtitle]="updateTarget()?.registration_no" [dismissible]="!saving()">
      <form [formGroup]="updateForm" (ngSubmit)="saveUpdate()" id="reg-update" class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <app-form-input label="No. SEP" formControlName="sep_no" />
        <app-form-input label="Hak kelas" formControlName="member_class" />
        <app-select-search label="Asal rujukan" formControlName="referral_type" [options]="referralOptions" [searchable]="false" />
        <app-form-input label="No. rujukan" formControlName="referral_no" />
        <app-form-input label="Faskes perujuk" formControlName="referral_from" class="sm:col-span-2" />
        <app-form-input label="Alasan kunjungan" type="textarea" formControlName="visit_reason" [rows]="2" class="sm:col-span-2" />
      </form>
      <ng-container footer>
        <app-button variant="secondary" [disabled]="saving()" (click)="updateOpen.set(false)">Batal</app-button>
        <app-button type="submit" form="reg-update" [loading]="saving()">Simpan</app-button>
      </ng-container>
    </app-modal>

    <app-modal [(open)]="cancelOpen" title="Batalkan Registrasi" [subtitle]="updateTarget()?.registration_no" size="sm">
      <app-form-input label="Alasan pembatalan" type="textarea" [rows]="2" [formControl]="cancelReason" [required]="true" />
      <ng-container footer>
        <app-button variant="secondary" (click)="cancelOpen.set(false)">Kembali</app-button>
        <app-button variant="danger" [loading]="saving()" (click)="cancel()">Batalkan</app-button>
      </ng-container>
    </app-modal>
  `,
})
export class RegistrationPage implements OnInit {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  protected readonly lookup = inject(FrontOfficeLookupService);
  private readonly table = viewChild.required<AppDataTableComponent<Registration>>('table');

  protected readonly columns: TableColumn<Registration>[] = [
    { key: 'registration_no', label: 'Registrasi', width: '190px' },
    { key: 'patient_name', label: 'Pasien', width: 'minmax(200px,1.5fr)' },
    { key: 'visit_type', label: 'Kunjungan', width: 'minmax(200px,1.5fr)' },
    { key: 'payer_name', label: 'Penjamin', width: 'minmax(150px,1fr)' },
    { key: 'status', label: 'Status', width: '160px' },
  ];
  protected readonly filters: TableFilter[] = [
    { key: 'visit_type', label: 'Jenis', options: ALL_VISIT_TYPES },
    { key: 'status', label: 'Status', options: REGISTRATION_STATUSES },
    { key: 'active', label: 'Aktif', options: [{ value: 'true', label: 'Belum selesai' }] },
  ];
  protected readonly visitOptions: SelectOption[] = VISIT_TYPES;
  protected readonly referralOptions: SelectOption[] = REFERRAL_TYPES;
  protected readonly priorityOptions: SelectOption[] = PRIORITIES;
  protected readonly payers = signal<Payer[]>([]);
  protected readonly payerOptions = computed<SelectOption[]>(() => this.payers().map((p) => ({ value: p.id, label: p.name, description: p.payer_type })));

  protected readonly dateFrom = this.fb.control(todayISO());
  protected readonly dateTo = this.fb.control(todayISO());
  protected readonly range = signal<Record<string, string>>({ date_from: todayISO(), date_to: todayISO() });

  protected readonly formOpen = signal(false);
  protected readonly saving = signal(false);
  protected readonly booking = signal<Booking | null>(null);
  protected readonly bookingCode = this.fb.control('');
  protected readonly insurances = signal<Insurance[]>([]);
  protected readonly sessions = signal<SessionAvailability[]>([]);
  protected readonly sessionsLoading = signal(false);
  protected readonly selectedSession = signal<SessionAvailability | null>(null);
  protected readonly form = this.fb.group({
    patient_id: [null as number | null, Validators.required],
    visit_type: ['RAWAT_JALAN', Validators.required],
    payer_id: [null as number | null, Validators.required],
    member_class: [''],
    priority: ['0'],
    polyclinic_id: [null as number | null],
    doctor_id: [null as number | null],
    referral_type: [null as string | null],
    referral_no: [''],
    referral_from: [''],
    sep_no: [''],
    queue_ticket_id: [null as number | null],
    visit_reason: [''],
  });
  private readonly visitType = signal('RAWAT_JALAN');
  private readonly payerId = signal<number | null>(null);
  private readonly poliId = signal<number | null>(null);
  protected readonly isOutpatient = computed(() => this.visitType() === 'RAWAT_JALAN');
  protected readonly isJkn = computed(() => this.payers().find((p) => p.id === this.payerId())?.payer_type === 'BPJS');

  protected readonly resultOpen = signal(false);
  protected readonly result = signal<RegistrationResult | null>(null);

  protected readonly updateOpen = signal(false);
  protected readonly cancelOpen = signal(false);
  protected readonly updateTarget = signal<Registration | null>(null);
  protected readonly cancelReason = this.fb.control('');
  protected readonly updateForm = this.fb.group({
    sep_no: [''],
    member_class: [''],
    referral_type: [null as string | null],
    referral_no: [''],
    referral_from: [''],
    visit_reason: [''],
  });

  protected readonly doctorFetcher = this.lookup.doctorFetcher(() => this.poliId());
  protected readonly ticketFetcher = (q: string): Observable<SelectOption[]> =>
    this.api
      .getPage<QueueTicket>('/queue/tickets', { page: 1, perPage: 30, search: q, extra: { stage: 'ADMISI', status: 'DIPANGGIL' } })
      .pipe(map((r) => r.items.map((t) => ({ value: t.id, label: `${t.ticket_no} - ${t.counter_name ?? ''}`, description: t.cluster_name }))));
  protected readonly load = (q: TableQuery) => this.api.getPage<Registration>('/registrations', q);
  protected readonly fmt = formatDateTime;
  protected readonly visitLabel = (v: string) => ALL_VISIT_TYPES.find((o) => o.value === v)?.label ?? v;

  constructor() {
    this.dateFrom.valueChanges.subscribe(() => this.updateRange());
    this.dateTo.valueChanges.subscribe(() => this.updateRange());
    this.form.controls.visit_type.valueChanges.subscribe((v) => this.visitType.set(v ?? 'RAWAT_JALAN'));
    this.form.controls.payer_id.valueChanges.subscribe((v) => this.payerId.set(v));
    this.form.controls.polyclinic_id.valueChanges.subscribe((v) => this.poliId.set(v));
  }

  ngOnInit(): void {
    this.lookup.payers().subscribe((list) => this.payers.set(list));
  }

  private updateRange(): void {
    const from = this.dateFrom.value || todayISO();
    const to = this.dateTo.value && this.dateTo.value >= from ? this.dateTo.value : from;
    this.range.set({ date_from: from, date_to: to });
  }

  protected quotaFor(s: SessionAvailability) {
    const type = this.payers().find((p) => p.id === this.payerId())?.payer_type ?? 'UMUM';
    const cat = type === 'BPJS' ? 'JKN' : ['ASURANSI', 'KORPORAT', 'TPA'].includes(type) ? 'ASURANSI' : 'UMUM';
    return s.quotas.find((q) => q.category === cat) ?? null;
  }

  protected openCreate(): void {
    const umum = this.payers().find((p) => p.payer_type === 'UMUM');
    this.form.reset({ visit_type: 'RAWAT_JALAN', payer_id: umum?.id ?? null, priority: '0' });
    this.booking.set(null);
    this.bookingCode.setValue('');
    this.insurances.set([]);
    this.sessions.set([]);
    this.selectedSession.set(null);
    this.formOpen.set(true);
  }

  protected findBooking(): void {
    const code = (this.bookingCode.value ?? '').trim();
    if (!code) return;
    this.api.get<Booking>(`/bookings/by-code/${encodeURIComponent(code)}`).subscribe({
      next: (b) => {
        if (!['DIBOOKING', 'CHECK_IN'].includes(b.status)) {
          this.toast.warning(`Booking berstatus ${b.status}`);
          return;
        }
        if (b.booking_date !== todayISO()) {
          this.toast.warning(`Booking untuk tanggal ${b.booking_date}`);
          return;
        }
        this.booking.set(b);
        this.form.patchValue({
          visit_type: 'RAWAT_JALAN', payer_id: b.payer_id, polyclinic_id: b.polyclinic_id,
          referral_type: b.bpjs_control_letter_no ? 'KONTROL' : b.bpjs_referral_no ? 'FKTP' : null,
          referral_no: b.bpjs_referral_no ?? b.bpjs_control_letter_no ?? '',
        });
        if (b.patient_id) {
          this.form.controls.patient_id.setValue(b.patient_id);
          this.loadInsurances(b.patient_id);
        }
      },
      error: (e: ApiError) => this.toast.error(e.status === 404 ? 'Kode booking tidak ditemukan' : e.message),
    });
  }

  protected clearBooking(): void {
    this.booking.set(null);
    this.bookingCode.setValue('');
    this.refreshSessions();
  }

  protected patientChanged(opt: SelectOption | null): void {
    this.insurances.set([]);
    const p = opt?.data as Patient | undefined;
    if (p?.is_deceased) this.toast.warning('Pasien tercatat meninggal dunia');
    if (opt) this.loadInsurances(Number(opt.value));
  }

  private loadInsurances(patientId: number): void {
    this.api.get<Insurance[]>(`/patients/${patientId}/insurances`).subscribe({
      next: (list) => {
        this.insurances.set(list);
        const primary = list.find((i) => i.is_primary && i.is_valid);
        if (primary && !this.booking()) this.useInsurance(primary);
      },
      error: () => this.insurances.set([]),
    });
  }

  protected useInsurance(i: Insurance): void {
    if (!i.payer) return;
    this.form.patchValue({ payer_id: i.payer.id, member_class: i.member_class ?? '' });
    this.refreshSessions();
  }

  protected refreshSessions(): void {
    queueMicrotask(() => {
      const v = this.form.getRawValue();
      this.selectedSession.set(null);
      if (v.visit_type !== 'RAWAT_JALAN' || this.booking() || !v.polyclinic_id) {
        this.sessions.set([]);
        return;
      }
      const payerType = this.payers().find((p) => p.id === v.payer_id)?.payer_type;
      this.sessionsLoading.set(true);
      this.api.get<SessionAvailability[]>('/doctor-schedules/availability', { date: todayISO(), polyclinic_id: v.polyclinic_id, payer_type: payerType }).subscribe({
        next: (list) => {
          this.sessionsLoading.set(false);
          this.sessions.set(list);
          const available = list.filter((s) => s.available);
          if (available.length === 1) this.selectedSession.set(available[0]);
        },
        error: (e: ApiError) => {
          this.sessionsLoading.set(false);
          this.toast.error(e.message);
        },
      });
    });
  }

  protected save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const b = this.booking();
    if (v.visit_type === 'RAWAT_JALAN' && !b && !this.selectedSession()) {
      this.toast.warning('Pilih sesi dokter untuk kunjungan rawat jalan');
      return;
    }
    const body = {
      patient_id: v.patient_id, visit_type: v.visit_type, booking_id: b?.id ?? null,
      schedule_id: !b && v.visit_type === 'RAWAT_JALAN' ? this.selectedSession()?.schedule_id ?? null : null,
      polyclinic_id: !b && v.visit_type !== 'RAWAT_JALAN' ? v.polyclinic_id : null,
      doctor_id: !b && v.visit_type !== 'RAWAT_JALAN' ? v.doctor_id : null,
      payer_id: v.payer_id, member_class: blank(v.member_class), referral_type: v.referral_type || null, referral_no: blank(v.referral_no),
      referral_from: blank(v.referral_from), visit_reason: blank(v.visit_reason), sep_no: blank(v.sep_no),
      priority: Number(v.priority ?? 0), queue_ticket_id: v.queue_ticket_id,
    };
    this.saving.set(true);
    this.api.post<RegistrationResult>('/registrations', body).subscribe({
      next: (r) => {
        this.saving.set(false);
        this.formOpen.set(false);
        this.result.set(r);
        this.resultOpen.set(true);
        this.table().reload();
      },
      error: (e: ApiError) => {
        this.saving.set(false);
        const rest = applyServerErrors(this.form, e);
        this.toast.error(rest.length ? rest.join('; ') : e.message);
        if (e.status === 409) this.refreshSessions();
      },
    });
  }

  protected openUpdate(r: Registration): void {
    this.updateTarget.set(r);
    this.updateForm.reset({
      sep_no: r.sep_no ?? '', member_class: r.member_class ?? '', referral_type: r.referral_type, referral_no: r.referral_no ?? '',
      referral_from: r.referral_from ?? '', visit_reason: r.visit_reason ?? '',
    });
    this.updateOpen.set(true);
  }

  protected saveUpdate(): void {
    const r = this.updateTarget();
    if (!r) return;
    const v = this.updateForm.getRawValue();
    this.saving.set(true);
    this.api
      .patch<Registration>(`/registrations/${r.id}`, {
        sep_no: v.sep_no ?? '', member_class: v.member_class ?? '', referral_type: v.referral_type || null, referral_no: v.referral_no ?? '',
        referral_from: v.referral_from ?? '', visit_reason: v.visit_reason ?? '',
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.updateOpen.set(false);
          this.toast.success('Data kunjungan diperbarui');
          this.table().reload();
        },
        error: (e: ApiError) => {
          this.saving.set(false);
          const rest = applyServerErrors(this.updateForm, e);
          this.toast.error(rest.length ? rest.join('; ') : e.message);
        },
      });
  }

  protected openCancel(r: Registration): void {
    this.updateTarget.set(r);
    this.cancelReason.setValue('');
    this.cancelOpen.set(true);
  }

  protected cancel(): void {
    const r = this.updateTarget();
    const reason = (this.cancelReason.value ?? '').trim();
    if (!r) return;
    if (reason.length < 3) {
      this.toast.warning('Isi alasan pembatalan');
      return;
    }
    this.saving.set(true);
    this.api.post(`/registrations/${r.id}/cancel`, { reason }).subscribe({
      next: () => {
        this.saving.set(false);
        this.cancelOpen.set(false);
        this.toast.success('Registrasi dibatalkan, antrean terkait ikut dibatalkan');
        this.table().reload();
      },
      error: (e: ApiError) => {
        this.saving.set(false);
        this.toast.error(e.message);
      },
    });
  }

  protected print(): void {
    window.print();
  }
}
