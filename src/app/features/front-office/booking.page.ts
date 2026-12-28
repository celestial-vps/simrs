import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { HasPermissionDirective } from '../../core/directives/has-permission.directive';
import { ApiError, TableQuery } from '../../core/models/api.models';
import { ApiService } from '../../core/services/api.service';
import { ConfirmService } from '../../core/services/confirm.service';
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
  AppTabsComponent,
  SelectOption,
  TabItem,
  TableColumn,
  TableFilter,
  applyServerErrors,
} from '../../shared';
import { addDaysISO, todayISO } from '../hris/hris.models';
import { FrontOfficeLookupService } from './front-office-lookup.service';
import { BOOKING_CHANNELS, BOOKING_STATUSES, Booking, CheckInResult, PRIORITIES, Payer, QueueTicket, SessionAvailability, blank, formatDateTime } from './front-office.models';

/** Booking rawat jalan omnichannel dengan kuota per penjamin, estimasi jam layanan, dan check-in kedatangan. */
@Component({
  selector: 'app-booking-page',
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
    AppStatusBadgeComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Booking Kunjungan" subtitle="APM, Mobile JKN, WhatsApp, web, call center, dan onsite dengan kuota per penjamin" [breadcrumbs]="[{ label: 'Front Office' }, { label: 'Booking' }]">
      <ng-container actions>
        <app-button *hasPermission="'booking.update'" variant="secondary" (click)="markNoShow()">Tandai tidak hadir</app-button>
        <app-button *hasPermission="'booking.create'" (click)="openCreate()">Booking Baru</app-button>
      </ng-container>
    </app-page-header>

    <div class="mb-4 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-[1fr_auto] md:items-end">
      <app-form-input label="Check-in cepat (scan / ketik kode booking)" [formControl]="quickCode" placeholder="BK-20261223-00001" (keydown.enter)="quickCheckIn()" />
      <app-button [loading]="checking()" (click)="quickCheckIn()">Check-in</app-button>
    </div>

    <div class="mb-3 grid max-w-xl grid-cols-2 gap-3">
      <app-form-input label="Tanggal dari" type="date" [formControl]="dateFrom" />
      <app-form-input label="Tanggal sampai" type="date" [formControl]="dateTo" />
    </div>

    <app-data-table #table [columns]="columns" [loader]="load" [filters]="filters" [extraParams]="range()" searchPlaceholder="Cari kode, nama, No. RM, telepon...">
      <ng-template appCell="booking_code" let-row>
        <p class="font-mono text-sm font-medium">{{ row.booking_code }}</p>
        <p class="text-xs text-slate-500">{{ row.channel.replace('_', ' ') }}</p>
      </ng-template>
      <ng-template appCell="display_name" let-row>
        <div class="min-w-0">
          <p class="truncate font-medium">{{ row.display_name }}</p>
          <p class="truncate text-xs text-slate-500">{{ row.medical_record_no || 'Pasien baru' }}{{ row.guest_phone ? ' - ' + row.guest_phone : '' }}</p>
        </div>
      </ng-template>
      <ng-template appCell="polyclinic_name" let-row>
        <div class="min-w-0">
          <p class="truncate text-sm">{{ row.polyclinic_name }}</p>
          <p class="truncate text-xs text-slate-500">{{ row.doctor_name }}</p>
        </div>
      </ng-template>
      <ng-template appCell="booking_date" let-row>
        <p class="text-sm">{{ row.booking_date }}</p>
        <p class="text-xs text-slate-500">Est. {{ row.estimated_time || '-' }} - No. {{ row.queue_no || '-' }}</p>
      </ng-template>
      <ng-template appCell="payer_name" let-row>
        <span class="text-sm">{{ row.payer_name }}</span>
      </ng-template>
      <ng-template appCell="status" let-row><app-status-badge [status]="row.status" size="sm" /></ng-template>
      <ng-template appRowActions let-row>
        @if (row.status === 'DIBOOKING' && row.booking_date === today) {
          <app-button size="sm" variant="ghost" (click)="checkIn(row)">Check-in</app-button>
        }
        @if (row.status === 'DIBOOKING' || row.status === 'CHECK_IN') {
          <app-button *hasPermission="'booking.update'" size="sm" variant="ghost" (click)="openCancel(row)">Batalkan</app-button>
        }
      </ng-template>
    </app-data-table>

    <app-modal [(open)]="formOpen" title="Booking Baru" subtitle="Pilih penjamin & tanggal, lalu pilih sesi dokter yang masih memiliki kuota" size="xl" [dismissible]="!saving()">
      <app-tabs [tabs]="patientTabs" [(active)]="patientMode" class="mb-4" />
      <form [formGroup]="form" (ngSubmit)="save()" id="booking-form" class="grid grid-cols-1 gap-4 md:grid-cols-3">
        @if (patientMode() === 'existing') {
          <app-select-search label="Pasien" formControlName="patient_id" [fetcher]="lookup.searchPatients" [required]="true" class="md:col-span-2" placeholder="Cari nama / No. RM / NIK" />
          <app-form-input label="No. HP konfirmasi" formControlName="guest_phone" />
        } @else {
          <app-form-input label="Nama calon pasien" formControlName="guest_name" [required]="true" />
          <app-form-input label="NIK" formControlName="guest_nik" [maxlength]="16" />
          <app-form-input label="No. HP" formControlName="guest_phone" [required]="true" />
        }
        <app-select-search label="Penjamin" formControlName="payer_id" [options]="payerOptions()" [required]="true" [clearable]="false" (selectionChange)="refreshSessions()" />
        <app-form-input label="Tanggal kunjungan" type="date" formControlName="booking_date" [min]="today" [max]="maxDate" [required]="true" (change)="refreshSessions()" />
        <app-select-search label="Kanal" formControlName="channel" [options]="channelOptions" [searchable]="false" [clearable]="false" [required]="true" />
        <app-select-search label="Poliklinik" formControlName="polyclinic_id" [fetcher]="lookup.searchPolyclinics" placeholder="Semua poliklinik" class="md:col-span-2" (selectionChange)="refreshSessions()" />
        @if (isJkn()) {
          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 md:col-span-1">
            <app-form-input label="No. rujukan FKTP" formControlName="bpjs_referral_no" />
            <app-form-input label="No. surat kontrol" formControlName="bpjs_control_letter_no" />
          </div>
        }
      </form>

      <h3 class="mb-2 mt-5 text-sm font-semibold text-slate-700">Pilih sesi praktik</h3>
      @if (sessionsLoading()) {
        <p class="py-6 text-center text-sm text-slate-500">Memuat jadwal...</p>
      } @else {
        <div class="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          @for (s of sessions(); track s.schedule_id) {
            <button
              type="button"
              class="rounded-xl border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60"
              [class]="selectedSession()?.schedule_id === s.schedule_id ? 'border-primary-500 bg-primary-50 ring-2 ring-primary-500/30' : 'border-slate-200 bg-white hover:border-primary-300'"
              [disabled]="!s.available"
              (click)="selectedSession.set(s)"
            >
              <p class="truncate font-medium text-slate-800">{{ s.acting_doctor.name }}</p>
              <p class="truncate text-xs text-slate-500">{{ s.polyclinic.name }} - {{ s.start_time }}-{{ s.end_time }}</p>
              @if (quotaFor(s); as q) {
                <p class="mt-1 text-xs" [class]="q.remaining > 0 ? 'text-green-700' : 'text-red-700'">Sisa kuota {{ q.category }}: {{ q.remaining }}/{{ q.quota }} (online {{ q.online_used }}/{{ q.online_quota }})</p>
              }
              <p class="text-xs text-slate-600">{{ s.available ? 'Estimasi dilayani ' + s.estimated_next_time : s.unavailable_reason }}</p>
            </button>
          } @empty {
            <p class="col-span-full py-6 text-center text-sm text-slate-500">Tidak ada sesi praktik pada tanggal/poli ini.</p>
          }
        </div>
      }
      <ng-container footer>
        <app-button variant="secondary" [disabled]="saving()" (click)="formOpen.set(false)">Batal</app-button>
        <app-button type="submit" form="booking-form" [loading]="saving()" [disabled]="!selectedSession()">Simpan Booking</app-button>
      </ng-container>
    </app-modal>

    <app-modal [(open)]="cancelOpen" title="Batalkan Booking" [subtitle]="cancelTarget()?.booking_code" size="sm">
      <app-form-input label="Alasan pembatalan" type="textarea" [rows]="2" [formControl]="cancelReason" [required]="true" />
      <ng-container footer>
        <app-button variant="secondary" (click)="cancelOpen.set(false)">Kembali</app-button>
        <app-button variant="danger" [loading]="cancelling()" (click)="cancel()">Batalkan booking</app-button>
      </ng-container>
    </app-modal>

    <app-modal [(open)]="checkInOpen" title="Check-in Booking" [subtitle]="checkInTarget()?.booking_code" size="sm">
      @if (checkInTarget(); as b) {
        <p class="mb-3 text-sm">{{ b.display_name }} - {{ b.polyclinic_name }} ({{ b.doctor_name }}), estimasi {{ b.estimated_time || '-' }}</p>
      }
      <app-select-search label="Prioritas antrean pendaftaran" [options]="priorityOptions" [searchable]="false" [clearable]="false" [formControl]="priority" />
      <ng-container footer>
        <app-button variant="secondary" (click)="checkInOpen.set(false)">Batal</app-button>
        <app-button [loading]="checking()" (click)="confirmCheckIn()">Check-in & ambil antrean</app-button>
      </ng-container>
    </app-modal>

    <app-modal [(open)]="ticketOpen" title="Tiket Antrean" size="sm">
      @if (ticket(); as t) {
        <div class="print-area mx-auto w-64 bg-white p-4 text-center text-black">
          <p class="text-xs uppercase tracking-wide">{{ t.cluster_name }} - Pendaftaran</p>
          <p class="my-2 text-5xl font-bold">{{ t.ticket_no }}</p>
          <p class="text-xs">{{ t.patient_name || checkInTarget()?.display_name }}</p>
          <p class="text-xs">{{ t.polyclinic_name }}</p>
          <p class="mt-2 text-[10px]">{{ fmt(t.issued_at) }}</p>
        </div>
      }
      <ng-container footer>
        <app-button variant="secondary" (click)="ticketOpen.set(false)">Tutup</app-button>
        <app-button (click)="print()">Cetak tiket</app-button>
      </ng-container>
    </app-modal>
  `,
})
export class BookingPage implements OnInit {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  protected readonly lookup = inject(FrontOfficeLookupService);
  private readonly table = viewChild.required<AppDataTableComponent<Booking>>('table');

  protected readonly today = todayISO();
  protected readonly maxDate = addDaysISO(todayISO(), 90);
  protected readonly columns: TableColumn<Booking>[] = [
    { key: 'booking_code', label: 'Kode', width: '190px' },
    { key: 'display_name', label: 'Pasien', width: 'minmax(200px,1.5fr)' },
    { key: 'polyclinic_name', label: 'Poli / Dokter', width: 'minmax(200px,1.5fr)' },
    { key: 'booking_date', label: 'Jadwal', width: 'minmax(170px,1fr)' },
    { key: 'payer_name', label: 'Penjamin', width: '150px' },
    { key: 'status', label: 'Status', width: '130px' },
  ];
  protected readonly filters: TableFilter[] = [
    { key: 'status', label: 'Status', options: BOOKING_STATUSES },
    { key: 'channel', label: 'Kanal', options: BOOKING_CHANNELS },
  ];
  protected readonly channelOptions: SelectOption[] = BOOKING_CHANNELS;
  protected readonly priorityOptions: SelectOption[] = PRIORITIES;
  protected readonly patientTabs: TabItem[] = [
    { key: 'existing', label: 'Pasien lama (punya No. RM)' },
    { key: 'guest', label: 'Pasien baru' },
  ];
  protected readonly patientMode = signal('existing');
  protected readonly payers = signal<Payer[]>([]);
  protected readonly payerOptions = computed<SelectOption[]>(() => this.payers().map((p) => ({ value: p.id, label: p.name, description: p.payer_type })));

  protected readonly dateFrom = this.fb.control(todayISO());
  protected readonly dateTo = this.fb.control(todayISO());
  protected readonly range = signal<Record<string, string>>({ date_from: todayISO(), date_to: todayISO() });

  protected readonly formOpen = signal(false);
  protected readonly saving = signal(false);
  protected readonly sessions = signal<SessionAvailability[]>([]);
  protected readonly sessionsLoading = signal(false);
  protected readonly selectedSession = signal<SessionAvailability | null>(null);
  protected readonly form = this.fb.group({
    patient_id: [null as number | null],
    guest_name: [''],
    guest_nik: ['', Validators.pattern(/^\d{16}$/)],
    guest_phone: [''],
    payer_id: [null as number | null, Validators.required],
    booking_date: [todayISO(), Validators.required],
    channel: ['ONSITE', Validators.required],
    polyclinic_id: [null as number | null],
    bpjs_referral_no: [''],
    bpjs_control_letter_no: [''],
  });
  private readonly payerId = signal<number | null>(null);
  protected readonly isJkn = computed(() => this.payers().find((p) => p.id === this.payerId())?.payer_type === 'BPJS');

  protected readonly quickCode = this.fb.control('');
  protected readonly checking = signal(false);
  protected readonly checkInOpen = signal(false);
  protected readonly checkInTarget = signal<Booking | null>(null);
  protected readonly priority = this.fb.control('0');
  protected readonly ticketOpen = signal(false);
  protected readonly ticket = signal<QueueTicket | null>(null);

  protected readonly cancelOpen = signal(false);
  protected readonly cancelling = signal(false);
  protected readonly cancelTarget = signal<Booking | null>(null);
  protected readonly cancelReason = this.fb.control('');

  protected readonly load = (q: TableQuery) => this.api.getPage<Booking>('/bookings', q);
  protected readonly fmt = formatDateTime;

  constructor() {
    this.dateFrom.valueChanges.subscribe(() => this.updateRange());
    this.dateTo.valueChanges.subscribe(() => this.updateRange());
    this.form.controls.payer_id.valueChanges.subscribe((v) => this.payerId.set(v));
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
    this.patientMode.set('existing');
    const umum = this.payers().find((p) => p.payer_type === 'UMUM');
    this.form.reset({ payer_id: umum?.id ?? null, booking_date: todayISO(), channel: 'ONSITE' });
    this.payerId.set(umum?.id ?? null);
    this.selectedSession.set(null);
    this.formOpen.set(true);
    this.refreshSessions();
  }

  protected refreshSessions(): void {
    // Nilai form diperbarui sebelum event selectionChange/change; baca di microtask berikutnya.
    queueMicrotask(() => {
      const v = this.form.getRawValue();
      this.selectedSession.set(null);
      if (!v.booking_date) return;
      const payerType = this.payers().find((p) => p.id === v.payer_id)?.payer_type;
      this.sessionsLoading.set(true);
      this.api
        .get<SessionAvailability[]>('/doctor-schedules/availability', { date: v.booking_date, polyclinic_id: v.polyclinic_id ?? undefined, payer_type: payerType })
        .subscribe({
          next: (list) => {
            this.sessionsLoading.set(false);
            this.sessions.set(list);
          },
          error: (e: ApiError) => {
            this.sessionsLoading.set(false);
            this.sessions.set([]);
            this.toast.error(e.message);
          },
        });
    });
  }

  protected save(): void {
    const v = this.form.getRawValue();
    const s = this.selectedSession();
    if (this.form.invalid || !s) {
      this.form.markAllAsTouched();
      if (!s) this.toast.warning('Pilih sesi praktik terlebih dahulu');
      return;
    }
    if (this.patientMode() === 'existing' && !v.patient_id) {
      this.form.controls.patient_id.setErrors({ required: true });
      this.form.controls.patient_id.markAsTouched();
      return;
    }
    if (this.patientMode() === 'guest' && (!blank(v.guest_name) || !blank(v.guest_phone))) {
      this.toast.warning('Nama dan No. HP calon pasien wajib diisi');
      return;
    }
    const body = {
      patient_id: this.patientMode() === 'existing' ? v.patient_id : null,
      guest_name: this.patientMode() === 'guest' ? blank(v.guest_name) : null,
      guest_nik: this.patientMode() === 'guest' ? blank(v.guest_nik) : null,
      guest_phone: blank(v.guest_phone),
      schedule_id: s.schedule_id, booking_date: v.booking_date, channel: v.channel, payer_id: v.payer_id,
      bpjs_referral_no: blank(v.bpjs_referral_no), bpjs_control_letter_no: blank(v.bpjs_control_letter_no),
    };
    this.saving.set(true);
    this.api.post<Booking>('/bookings', body).subscribe({
      next: (b) => {
        this.saving.set(false);
        this.formOpen.set(false);
        this.toast.success(`Booking ${b.booking_code} - estimasi ${b.estimated_time ?? '-'}, nomor ${b.queue_no ?? '-'}`);
        this.dateFrom.setValue(b.booking_date);
        this.dateTo.setValue(b.booking_date);
        this.table().reload();
      },
      error: (e: ApiError) => {
        this.saving.set(false);
        const rest = applyServerErrors(this.form, e);
        this.toast.error(rest.length ? rest.join('; ') : e.message);
        if (e.status === 409 || e.status === 422) this.refreshSessions();
      },
    });
  }

  protected quickCheckIn(): void {
    const code = (this.quickCode.value ?? '').trim();
    if (!code) return;
    this.checking.set(true);
    this.api.get<Booking>(`/bookings/by-code/${encodeURIComponent(code)}`).subscribe({
      next: (b) => {
        this.checking.set(false);
        this.checkIn(b);
      },
      error: (e: ApiError) => {
        this.checking.set(false);
        this.toast.error(e.status === 404 ? 'Kode booking tidak ditemukan' : e.message);
      },
    });
  }

  protected checkIn(b: Booking): void {
    if (b.status !== 'DIBOOKING') {
      this.toast.warning(`Booking berstatus ${b.status}`);
      return;
    }
    this.checkInTarget.set(b);
    this.priority.setValue('0');
    this.checkInOpen.set(true);
  }

  protected confirmCheckIn(): void {
    const b = this.checkInTarget();
    if (!b) return;
    this.checking.set(true);
    this.api.post<CheckInResult>(`/bookings/${b.id}/check-in`, { issue_ticket: true, priority: Number(this.priority.value ?? 0) }).subscribe({
      next: (r) => {
        this.checking.set(false);
        this.checkInOpen.set(false);
        this.quickCode.setValue('');
        this.toast.success('Check-in berhasil');
        this.table().reload();
        if (r.ticket) {
          this.ticket.set(r.ticket);
          this.ticketOpen.set(true);
        }
      },
      error: (e: ApiError) => {
        this.checking.set(false);
        this.toast.error(e.message);
      },
    });
  }

  protected openCancel(b: Booking): void {
    this.cancelTarget.set(b);
    this.cancelReason.setValue('');
    this.cancelOpen.set(true);
  }

  protected cancel(): void {
    const b = this.cancelTarget();
    const reason = (this.cancelReason.value ?? '').trim();
    if (!b) return;
    if (reason.length < 3) {
      this.toast.warning('Isi alasan pembatalan');
      return;
    }
    this.cancelling.set(true);
    this.api.post(`/bookings/${b.id}/cancel`, { reason }).subscribe({
      next: () => {
        this.cancelling.set(false);
        this.cancelOpen.set(false);
        this.toast.success('Booking dibatalkan, kuota dikembalikan');
        this.table().reload();
      },
      error: (e: ApiError) => {
        this.cancelling.set(false);
        this.toast.error(e.message);
      },
    });
  }

  protected async markNoShow(): Promise<void> {
    const ok = await this.confirm.ask({ title: 'Tandai tidak hadir?', message: 'Seluruh booking sebelum hari ini yang belum check-in akan ditandai TIDAK HADIR. Proses ini juga berjalan otomatis setiap hari.', variant: 'warning' });
    if (!ok) return;
    this.api.post<{ marked: number }>('/bookings/no-show').subscribe({
      next: (r) => {
        this.toast.success(`${r.marked} booking ditandai tidak hadir`);
        this.table().reload();
      },
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  protected print(): void {
    window.print();
  }
}
