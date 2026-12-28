import { ChangeDetectionStrategy, Component, OnInit, inject, signal, viewChild } from '@angular/core';
import { FormBuilder, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';

import { HasPermissionDirective } from '../../core/directives/has-permission.directive';
import { ApiError, TableQuery } from '../../core/models/api.models';
import { ApiService } from '../../core/services/api.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { ToastService } from '../../core/services/toast.service';
import {
  AppButtonComponent,
  AppCardWidgetComponent,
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
import {
  COMPLAINT_CATEGORIES,
  COMPLAINT_CHANNELS,
  COMPLAINT_STATUSES,
  Complaint,
  ComplaintSummary,
  IKMElement,
  IKMSummary,
  IKM_SCALE,
  REMINDER_CHANNELS,
  REMINDER_STATUSES,
  Reminder,
  SEVERITIES,
  Survey,
  blank,
  formatDateTime,
} from './front-office.models';

/** Customer care: pengaduan ber-SLA, survei IKM (9 unsur Permenpan RB 14/2017), dan pengingat kontrol. */
@Component({
  selector: 'app-customer-care-page',
  imports: [
    ReactiveFormsModule,
    HasPermissionDirective,
    AppPageHeaderComponent,
    AppCardWidgetComponent,
    AppTabsComponent,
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
    <app-page-header title="Customer Care" subtitle="Pengaduan pasien dengan SLA, survei kepuasan IKM, dan pengingat kontrol" [breadcrumbs]="[{ label: 'Front Office' }, { label: 'Customer Care' }]">
      <ng-container actions>
        @switch (tab()) {
          @case ('complaints') { <app-button *hasPermission="'customer_care.create'" (click)="openComplaint(null)">Catat Pengaduan</app-button> }
          @case ('ikm') { <app-button *hasPermission="'customer_care.create'" (click)="openSurvey()">Input Survei</app-button> }
          @case ('reminders') { <app-button *hasPermission="'customer_care.create'" (click)="openReminder()">Jadwalkan Pengingat</app-button> }
        }
      </ng-container>
    </app-page-header>

    <div class="mb-4 grid max-w-xl grid-cols-2 gap-3">
      <app-form-input label="Periode dari" type="date" [formControl]="dateFrom" />
      <app-form-input label="Periode sampai" type="date" [formControl]="dateTo" />
    </div>

    <app-tabs [tabs]="tabs" [(active)]="tab" class="mb-4" />

    @if (tab() === 'complaints') {
      <div class="mb-4 grid grid-cols-2 gap-4 md:grid-cols-4">
        <app-card-widget title="Baru" [value]="summary()?.by_status?.['BARU'] ?? '-'" icon="bell" tone="primary" [loading]="!summary()" />
        <app-card-widget title="Diproses / eskalasi" [value]="(summary()?.by_status?.['DIPROSES'] ?? 0) + (summary()?.by_status?.['DIESKALASI'] ?? 0)" icon="clock" tone="warning" [loading]="!summary()" />
        <app-card-widget title="Lewat SLA" [value]="summary()?.overdue ?? '-'" icon="warning" tone="danger" [loading]="!summary()" />
        <app-card-widget title="Kepatuhan SLA" [value]="(summary()?.sla_compliance_pct ?? 0) + '%'" [subtitle]="'Rata-rata selesai ' + (summary()?.avg_resolve_hours ?? 0) + ' jam'" icon="check-circle" tone="success" [loading]="!summary()" />
      </div>
      <app-data-table #complaintTable [columns]="complaintColumns" [loader]="loadComplaints" [filters]="complaintFilters" [extraParams]="period()" searchPlaceholder="Cari tiket, isi pengaduan, pelapor...">
        <ng-template appCell="ticket_no" let-row>
          <p class="font-mono text-sm font-medium">{{ row.ticket_no }}</p>
          <p class="text-xs text-slate-500">{{ row.channel }} - {{ fmt(row.created_at) }}</p>
        </ng-template>
        <ng-template appCell="description" let-row>
          <div class="min-w-0">
            <p class="truncate text-sm">{{ row.description }}</p>
            <p class="truncate text-xs text-slate-500">{{ row.category.replace('_', ' ') }}{{ row.unit_name ? ' - ' + row.unit_name : '' }} - {{ row.patient_name || row.reporter_name }}</p>
          </div>
        </ng-template>
        <ng-template appCell="severity" let-row><app-status-badge [status]="row.severity" size="sm" /></ng-template>
        <ng-template appCell="due_at" let-row>
          <p class="text-xs" [class.text-red-700]="row.is_overdue" [class.font-semibold]="row.is_overdue">{{ fmt(row.due_at) }}</p>
          @if (row.is_overdue) { <p class="text-[11px] text-red-700">Lewat SLA</p> }
        </ng-template>
        <ng-template appCell="status" let-row>
          <app-status-badge [status]="row.status" size="sm" />
          @if (row.assignee_name) { <p class="mt-1 truncate text-[11px] text-slate-500">{{ row.assignee_name }}</p> }
        </ng-template>
        <ng-template appRowActions let-row>
          <app-button size="sm" variant="ghost" (click)="openDetail(row)">Detail</app-button>
        </ng-template>
      </app-data-table>
    }

    @if (tab() === 'ikm') {
      @if (ikm(); as s) {
        <div class="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-[280px_1fr]">
          <div class="rounded-xl border border-slate-200 bg-white p-5 text-center">
            <p class="text-sm text-slate-500">Indeks Kepuasan Masyarakat</p>
            <p class="my-2 text-5xl font-bold text-primary-700">{{ s.ikm || '-' }}</p>
            <p class="text-sm font-medium">Mutu {{ s.grade }} - {{ s.grade_label }}</p>
            <p class="mt-1 text-xs text-slate-500">{{ s.respondents }} responden</p>
          </div>
          <div class="rounded-xl border border-slate-200 bg-white p-5">
            @for (e of s.elements; track e.code) {
              <div class="mb-2">
                <div class="flex justify-between text-xs"><span>{{ e.code }} - {{ e.label }}</span><span class="font-medium">{{ e.nrr }} ({{ e.converted }})</span></div>
                <div class="mt-1 h-2 overflow-hidden rounded-full bg-slate-100"><div class="h-full rounded-full bg-primary-500" [style.width.%]="e.converted"></div></div>
              </div>
            }
          </div>
        </div>
      }
      <app-data-table #surveyTable [columns]="surveyColumns" [loader]="loadSurveys" [searchable]="false" [extraParams]="period()" emptyText="Belum ada survei pada periode ini" />
    }

    @if (tab() === 'reminders') {
      <app-data-table #reminderTable [columns]="reminderColumns" [loader]="loadReminders" [filters]="reminderFilters" [searchable]="false" [extraParams]="reminderRange" emptyText="Tidak ada pengingat kontrol (hari ini s.d. 90 hari ke depan)">
        <ng-template appCell="patient_name" let-row>
          <p class="text-sm font-medium">{{ row.patient_name }}</p>
          <p class="text-xs text-slate-500">{{ row.medical_record_no }} - {{ row.phone || 'tanpa nomor' }}</p>
        </ng-template>
        <ng-template appCell="polyclinic_name" let-row>
          <p class="text-sm">{{ row.polyclinic_name || '-' }}</p>
          <p class="text-xs text-slate-500">{{ row.doctor_name || '' }}</p>
        </ng-template>
        <ng-template appCell="status" let-row><app-status-badge [status]="row.status" size="sm" /></ng-template>
        <ng-template appRowActions let-row>
          @if (row.status === 'TERJADWAL' || row.status === 'GAGAL') {
            <app-button *hasPermission="'customer_care.update'" size="sm" variant="ghost" (click)="setReminder(row, 'DIBATALKAN')">Batalkan</app-button>
          }
          @if (row.status !== 'DIBATALKAN' && row.status !== 'HADIR') {
            <app-button *hasPermission="'customer_care.update'" size="sm" variant="ghost" (click)="setReminder(row, 'HADIR')">Hadir</app-button>
          }
        </ng-template>
      </app-data-table>
    }

    <!-- ============ Form pengaduan ============ -->
    <app-modal [(open)]="complaintOpen" [title]="complaintEditing() ? 'Ubah Pengaduan ' + complaintEditing()!.ticket_no : 'Catat Pengaduan'" subtitle="SLA: Tinggi/Kritis 24 jam, Sedang 3 hari, Rendah 7 hari" size="lg" [dismissible]="!saving()">
      <form [formGroup]="complaintForm" (ngSubmit)="saveComplaint()" id="complaint-form" class="grid grid-cols-1 gap-4 md:grid-cols-2">
        <app-select-search label="Pasien (bila terdaftar)" formControlName="patient_id" [fetcher]="lookup.searchPatients" [resolver]="lookup.resolvePatient" class="md:col-span-2" />
        <app-form-input label="Nama pelapor" formControlName="reporter_name" hint="Wajib bila bukan pasien terdaftar" />
        <app-form-input label="Kontak pelapor" formControlName="reporter_contact" />
        <app-select-search label="Kanal" formControlName="channel" [options]="channelOptions" [searchable]="false" [clearable]="false" [required]="true" />
        <app-select-search label="Kategori" formControlName="category" [options]="categoryOptions" [clearable]="false" [required]="true" />
        <app-select-search label="Unit terkait" formControlName="unit_id" [fetcher]="lookup.searchUnits" [selectedLabel]="complaintEditing()?.unit_name ?? undefined" />
        <app-select-search label="Tingkat keparahan" formControlName="severity" [options]="severityOptions" [searchable]="false" [clearable]="false" [required]="true" />
        <app-form-input label="Isi pengaduan" type="textarea" formControlName="description" [rows]="4" [required]="true" class="md:col-span-2" />
      </form>
      <ng-container footer>
        <app-button variant="secondary" [disabled]="saving()" (click)="complaintOpen.set(false)">Batal</app-button>
        <app-button type="submit" form="complaint-form" [loading]="saving()">Simpan</app-button>
      </ng-container>
    </app-modal>

    <!-- ============ Detail pengaduan ============ -->
    <app-modal [(open)]="detailOpen" [title]="detail()?.ticket_no ?? ''" [subtitle]="detail() ? detail()!.category.replace('_', ' ') + ' - ' + detail()!.severity : ''" size="lg">
      @if (detail(); as c) {
        <div class="grid grid-cols-1 gap-3 text-sm md:grid-cols-2">
          <div><p class="text-xs text-slate-500">Pelapor</p><p>{{ c.patient_name || c.reporter_name }} {{ c.medical_record_no ? '(' + c.medical_record_no + ')' : '' }} {{ c.reporter_contact || '' }}</p></div>
          <div><p class="text-xs text-slate-500">Status</p><app-status-badge [status]="c.status" /> @if (c.is_overdue) { <span class="ml-2 text-xs font-semibold text-red-700">Lewat SLA</span> }</div>
          <div><p class="text-xs text-slate-500">Diterima</p><p>{{ fmt(c.created_at) }} via {{ c.channel }}</p></div>
          <div><p class="text-xs text-slate-500">Batas SLA</p><p>{{ fmt(c.due_at) }}</p></div>
          <div><p class="text-xs text-slate-500">Unit</p><p>{{ c.unit_name || '-' }}</p></div>
          <div><p class="text-xs text-slate-500">Petugas</p><p>{{ c.assignee_name || 'Belum ditugaskan' }}</p></div>
          <div class="md:col-span-2"><p class="text-xs text-slate-500">Isi pengaduan</p><p class="whitespace-pre-line">{{ c.description }}</p></div>
          @if (c.resolution) {
            <div class="rounded-lg bg-green-50 p-3 md:col-span-2"><p class="text-xs text-green-800">Penyelesaian ({{ fmt(c.resolved_at) }})</p><p class="whitespace-pre-line">{{ c.resolution }}</p></div>
          }
        </div>
        @if (['BARU', 'DIPROSES', 'DIESKALASI'].includes(c.status)) {
          <div class="mt-4 grid grid-cols-1 gap-3 border-t border-slate-200 pt-4 md:grid-cols-[1fr_auto] md:items-end" *hasPermission="'customer_care.update'">
            <app-select-search label="Tugaskan ke petugas" [fetcher]="lookup.searchUsers" [formControl]="assignee" />
            <app-button variant="secondary" (click)="assign()">Tugaskan</app-button>
            <app-form-input label="Penyelesaian / tindak lanjut" type="textarea" [rows]="3" [formControl]="resolution" class="md:col-span-2" />
          </div>
        }
      }
      <ng-container footer>
        @if (detail(); as c) {
          @if (['BARU', 'DIPROSES', 'DIESKALASI'].includes(c.status)) {
            <app-button *hasPermission="'customer_care.update'" variant="ghost" (click)="openComplaint(c)">Ubah</app-button>
            @if (c.status !== 'DIESKALASI') {
              <app-button *hasPermission="'customer_care.update'" variant="ghost" (click)="escalate(c)">Eskalasi</app-button>
            }
            <app-button *hasPermission="'customer_care.update'" (click)="resolve(c)">Selesaikan</app-button>
          }
          @if (c.status === 'SELESAI') {
            <app-button *hasPermission="'customer_care.approve'" (click)="close(c)">Tutup tiket</app-button>
          }
          @if (c.status === 'BARU') {
            <app-button *hasPermission="'customer_care.delete'" variant="ghost" (click)="removeComplaint(c)">Hapus</app-button>
          }
        }
        <app-button variant="secondary" (click)="detailOpen.set(false)">Tutup</app-button>
      </ng-container>
    </app-modal>

    <!-- ============ Survei IKM ============ -->
    <app-modal [(open)]="surveyOpen" title="Survei Kepuasan (IKM)" subtitle="Nilai 1 (tidak baik) sampai 4 (sangat baik) untuk setiap unsur" size="lg" [dismissible]="!saving()">
      <form [formGroup]="surveyForm" (ngSubmit)="saveSurvey()" id="survey-form" class="grid grid-cols-1 gap-4 md:grid-cols-2">
        <app-select-search label="Pasien (opsional)" formControlName="patient_id" [fetcher]="lookup.searchPatients" />
        <app-select-search label="Unit layanan" formControlName="unit_id" [fetcher]="lookup.searchUnits" />
        <app-form-input label="Tanggal survei" type="date" formControlName="survey_date" [max]="today" />
        <app-select-search label="Kanal" formControlName="channel" [options]="surveyChannels" [searchable]="false" [clearable]="false" />
        <div class="grid grid-cols-1 gap-3 md:col-span-2 md:grid-cols-3" formGroupName="answers">
          @for (e of elements(); track e.code) {
            <app-select-search [label]="e.code + ' - ' + e.label" [formControlName]="e.code" [options]="scaleOptions" [searchable]="false" [clearable]="false" [required]="true" />
          }
        </div>
        <app-form-input label="Saran / komentar" type="textarea" formControlName="comment" [rows]="2" class="md:col-span-2" />
      </form>
      <ng-container footer>
        <app-button variant="secondary" [disabled]="saving()" (click)="surveyOpen.set(false)">Batal</app-button>
        <app-button type="submit" form="survey-form" [loading]="saving()">Simpan</app-button>
      </ng-container>
    </app-modal>

    <!-- ============ Pengingat ============ -->
    <app-modal [(open)]="reminderOpen" title="Pengingat Kontrol" subtitle="Pengiriman WhatsApp/email otomatis aktif setelah integrasi Fase 6; jadwal tersimpan sekarang" [dismissible]="!saving()">
      <form [formGroup]="reminderForm" (ngSubmit)="saveReminder()" id="reminder-form" class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <app-select-search label="Pasien" formControlName="patient_id" [fetcher]="lookup.searchPatients" [required]="true" class="sm:col-span-2" />
        <app-select-search label="Poliklinik" formControlName="polyclinic_id" [fetcher]="lookup.searchPolyclinics" />
        <app-select-search label="Dokter" formControlName="doctor_id" [fetcher]="doctorFetcher" />
        <app-form-input label="Tanggal kontrol" type="date" formControlName="control_date" [min]="tomorrow" [required]="true" />
        <app-form-input label="Waktu pengingat" type="datetime-local" formControlName="remind_at" hint="Kosong = H-1 pukul 08:00" />
        <app-select-search label="Kanal" formControlName="channel" [options]="reminderChannels" [searchable]="false" [clearable]="false" [required]="true" />
      </form>
      <ng-container footer>
        <app-button variant="secondary" [disabled]="saving()" (click)="reminderOpen.set(false)">Batal</app-button>
        <app-button type="submit" form="reminder-form" [loading]="saving()">Simpan</app-button>
      </ng-container>
    </app-modal>
  `,
})
export class CustomerCarePage implements OnInit {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  protected readonly lookup = inject(FrontOfficeLookupService);
  private readonly complaintTable = viewChild<AppDataTableComponent<Complaint>>('complaintTable');
  private readonly surveyTable = viewChild<AppDataTableComponent<Survey>>('surveyTable');
  private readonly reminderTable = viewChild<AppDataTableComponent<Reminder>>('reminderTable');

  protected readonly today = todayISO();
  protected readonly tomorrow = addDaysISO(todayISO(), 1);
  protected readonly tabs: TabItem[] = [
    { key: 'complaints', label: 'Pengaduan' },
    { key: 'ikm', label: 'Survei IKM' },
    { key: 'reminders', label: 'Pengingat Kontrol' },
  ];
  protected readonly tab = signal('complaints');

  private readonly monthStart = todayISO().slice(0, 8) + '01';
  protected readonly dateFrom = this.fb.control(this.monthStart);
  protected readonly dateTo = this.fb.control(todayISO());
  protected readonly period = signal<Record<string, string>>({ date_from: this.monthStart, date_to: todayISO() });

  protected readonly channelOptions: SelectOption[] = COMPLAINT_CHANNELS;
  protected readonly categoryOptions: SelectOption[] = COMPLAINT_CATEGORIES;
  protected readonly severityOptions: SelectOption[] = SEVERITIES;
  protected readonly scaleOptions: SelectOption[] = IKM_SCALE;
  protected readonly reminderChannels: SelectOption[] = REMINDER_CHANNELS;
  protected readonly surveyChannels: SelectOption[] = ['KIOSK', 'WEB', 'WHATSAPP', 'PETUGAS'].map((v) => ({ value: v, label: v }));

  protected readonly summary = signal<ComplaintSummary | null>(null);
  protected readonly ikm = signal<IKMSummary | null>(null);
  protected readonly elements = signal<IKMElement[]>([]);
  protected readonly saving = signal(false);

  protected readonly complaintColumns: TableColumn<Complaint>[] = [
    { key: 'ticket_no', label: 'Tiket', width: '200px' },
    { key: 'description', label: 'Pengaduan', width: 'minmax(260px,2fr)' },
    { key: 'severity', label: 'Keparahan', width: '120px' },
    { key: 'due_at', label: 'Batas SLA', width: '160px' },
    { key: 'status', label: 'Status', width: 'minmax(140px,1fr)' },
  ];
  protected readonly complaintFilters: TableFilter[] = [
    { key: 'status', label: 'Status', options: COMPLAINT_STATUSES },
    { key: 'severity', label: 'Keparahan', options: SEVERITIES },
    { key: 'category', label: 'Kategori', options: COMPLAINT_CATEGORIES },
    { key: 'overdue', label: 'SLA', options: [{ value: 'true', label: 'Lewat SLA' }] },
  ];
  protected readonly surveyColumns: TableColumn<Survey>[] = [
    { key: 'survey_date', label: 'Tanggal', type: 'date', width: '130px' },
    { key: 'patient_name', label: 'Responden', width: 'minmax(180px,1fr)', value: (r) => r.patient_name ?? 'Anonim' },
    { key: 'unit_name', label: 'Unit', width: 'minmax(160px,1fr)' },
    { key: 'ikm_score', label: 'Skor', type: 'number', width: '100px' },
    { key: 'channel', label: 'Kanal', width: '110px' },
    { key: 'comment', label: 'Komentar', width: 'minmax(220px,2fr)' },
  ];
  protected readonly reminderColumns: TableColumn<Reminder>[] = [
    { key: 'control_date', label: 'Tgl kontrol', type: 'date', width: '130px' },
    { key: 'patient_name', label: 'Pasien', width: 'minmax(200px,1.5fr)' },
    { key: 'polyclinic_name', label: 'Poli / dokter', width: 'minmax(180px,1fr)' },
    { key: 'remind_at', label: 'Diingatkan', type: 'datetime', width: '160px' },
    { key: 'channel', label: 'Kanal', width: '110px' },
    { key: 'status', label: 'Status', width: '120px' },
  ];
  protected readonly reminderFilters: TableFilter[] = [{ key: 'status', label: 'Status', options: REMINDER_STATUSES }];

  protected readonly complaintOpen = signal(false);
  protected readonly complaintEditing = signal<Complaint | null>(null);
  protected readonly complaintForm = this.fb.group({
    patient_id: [null as number | null],
    reporter_name: [''],
    reporter_contact: [''],
    channel: ['LANGSUNG', Validators.required],
    category: ['PELAYANAN_MEDIS', Validators.required],
    unit_id: [null as number | null],
    severity: ['SEDANG', Validators.required],
    description: ['', [Validators.required, Validators.minLength(10)]],
  });
  protected readonly detailOpen = signal(false);
  protected readonly detail = signal<Complaint | null>(null);
  protected readonly assignee = this.fb.control<number | null>(null);
  protected readonly resolution = this.fb.control('');

  protected readonly surveyOpen = signal(false);
  protected readonly surveyForm = this.fb.group({
    patient_id: [null as number | null],
    unit_id: [null as number | null],
    survey_date: [todayISO()],
    channel: ['PETUGAS'],
    answers: new FormGroup<Record<string, FormControl<string | null>>>({}),
    comment: [''],
  });

  protected readonly reminderOpen = signal(false);
  protected readonly reminderForm = this.fb.group({
    patient_id: [null as number | null, Validators.required],
    polyclinic_id: [null as number | null],
    doctor_id: [null as number | null],
    control_date: [addDaysISO(todayISO(), 7), Validators.required],
    remind_at: [''],
    channel: ['WHATSAPP', Validators.required],
  });

  protected readonly doctorFetcher = this.lookup.doctorFetcher();
  protected readonly loadComplaints = (q: TableQuery) => this.api.getPage<Complaint>('/customer-care/complaints', q);
  protected readonly loadSurveys = (q: TableQuery) => this.api.getPage<Survey>('/customer-care/ikm', q);
  protected readonly loadReminders = (q: TableQuery) => this.api.getPage<Reminder>('/customer-care/reminders', q);
  protected readonly fmt = formatDateTime;
  /** Pengingat menampilkan jadwal kontrol mendatang, bukan periode laporan. */
  protected readonly reminderRange: Record<string, string> = { date_from: todayISO(), date_to: addDaysISO(todayISO(), 90) };

  constructor() {
    this.dateFrom.valueChanges.subscribe(() => this.updatePeriod());
    this.dateTo.valueChanges.subscribe(() => this.updatePeriod());
  }

  ngOnInit(): void {
    this.api.get<IKMElement[]>('/customer-care/ikm/elements').subscribe({
      next: (list) => {
        this.elements.set(list);
        const group = this.surveyForm.controls.answers;
        for (const e of list) group.addControl(e.code, new FormControl<string | null>(null, Validators.required));
      },
      error: (e: ApiError) => this.toast.error(e.message),
    });
    this.loadSummaries();
  }

  private updatePeriod(): void {
    const from = this.dateFrom.value || this.monthStart;
    const to = this.dateTo.value && this.dateTo.value >= from ? this.dateTo.value : from;
    this.period.set({ date_from: from, date_to: to });
    this.loadSummaries();
  }

  private loadSummaries(): void {
    const p = this.period();
    this.api.get<ComplaintSummary>('/customer-care/complaints/summary', p).subscribe({ next: (s) => this.summary.set(s), error: () => undefined });
    this.api.get<IKMSummary>('/customer-care/ikm/summary', p).subscribe({ next: (s) => this.ikm.set(s), error: () => undefined });
  }

  // ------------------------------------------------------------ Pengaduan

  protected openComplaint(c: Complaint | null): void {
    this.detailOpen.set(false);
    this.complaintEditing.set(c);
    this.complaintForm.reset({
      patient_id: c?.patient_id ?? null, reporter_name: c?.reporter_name ?? '', reporter_contact: c?.reporter_contact ?? '',
      channel: c?.channel ?? 'LANGSUNG', category: c?.category ?? 'PELAYANAN_MEDIS', unit_id: c?.unit_id ?? null,
      severity: c?.severity ?? 'SEDANG', description: c?.description ?? '',
    });
    this.complaintOpen.set(true);
  }

  protected saveComplaint(): void {
    if (this.complaintForm.invalid) {
      this.complaintForm.markAllAsTouched();
      return;
    }
    const v = this.complaintForm.getRawValue();
    const body = { ...v, reporter_name: blank(v.reporter_name), reporter_contact: blank(v.reporter_contact) };
    const cur = this.complaintEditing();
    const req$ = cur ? this.api.put<Complaint>(`/customer-care/complaints/${cur.id}`, body) : this.api.post<Complaint>('/customer-care/complaints', body);
    this.saving.set(true);
    req$.subscribe({
      next: (c) => {
        this.saving.set(false);
        this.complaintOpen.set(false);
        this.toast.success(cur ? 'Pengaduan diperbarui' : `Pengaduan ${c.ticket_no} dicatat, batas SLA ${formatDateTime(c.due_at)}`);
        this.complaintTable()?.reload();
        this.loadSummaries();
      },
      error: (e: ApiError) => {
        this.saving.set(false);
        const rest = applyServerErrors(this.complaintForm, e);
        this.toast.error(rest.length ? rest.join('; ') : e.message);
      },
    });
  }

  protected openDetail(c: Complaint): void {
    this.detail.set(c);
    this.assignee.setValue(null);
    this.resolution.setValue(c.resolution ?? '');
    this.detailOpen.set(true);
  }

  private afterAction(c: Complaint, msg: string): void {
    this.detail.set(c);
    this.toast.success(msg);
    this.complaintTable()?.reload();
    this.loadSummaries();
  }

  protected assign(): void {
    const c = this.detail();
    if (!c || !this.assignee.value) {
      this.toast.warning('Pilih petugas');
      return;
    }
    this.api.post<Complaint>(`/customer-care/complaints/${c.id}/assign`, { user_id: this.assignee.value }).subscribe({
      next: (r) => this.afterAction(r, 'Pengaduan ditugaskan'),
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  protected resolve(c: Complaint): void {
    const text = (this.resolution.value ?? '').trim();
    if (text.length < 10) {
      this.toast.warning('Isi penyelesaian minimal 10 karakter');
      return;
    }
    this.api.post<Complaint>(`/customer-care/complaints/${c.id}/resolve`, { resolution: text }).subscribe({
      next: (r) => this.afterAction(r, 'Pengaduan diselesaikan'),
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  protected escalate(c: Complaint): void {
    this.api.post<Complaint>(`/customer-care/complaints/${c.id}/escalate`).subscribe({
      next: (r) => this.afterAction(r, 'Pengaduan dieskalasi ke manajemen'),
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  protected close(c: Complaint): void {
    this.api.post<Complaint>(`/customer-care/complaints/${c.id}/close`).subscribe({
      next: (r) => this.afterAction(r, 'Tiket ditutup'),
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  protected async removeComplaint(c: Complaint): Promise<void> {
    const ok = await this.confirm.ask({ title: 'Hapus pengaduan?', message: `${c.ticket_no} (salah input)`, variant: 'danger', confirmText: 'Hapus' });
    if (!ok) return;
    this.api.delete(`/customer-care/complaints/${c.id}`).subscribe({
      next: () => {
        this.detailOpen.set(false);
        this.toast.success('Pengaduan dihapus');
        this.complaintTable()?.reload();
        this.loadSummaries();
      },
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  // ------------------------------------------------------------ IKM

  protected openSurvey(): void {
    const answers = Object.fromEntries(this.elements().map((e) => [e.code, null]));
    this.surveyForm.reset({ patient_id: null, unit_id: null, survey_date: todayISO(), channel: 'PETUGAS', answers, comment: '' });
    this.surveyOpen.set(true);
  }

  protected saveSurvey(): void {
    if (this.surveyForm.invalid) {
      this.surveyForm.markAllAsTouched();
      this.toast.warning('Isi seluruh unsur penilaian');
      return;
    }
    const v = this.surveyForm.getRawValue();
    const answers = Object.fromEntries(Object.entries(v.answers).map(([k, val]) => [k, Number(val)]));
    this.saving.set(true);
    this.api
      .post<Survey>('/customer-care/ikm', { patient_id: v.patient_id, unit_id: v.unit_id, survey_date: v.survey_date, channel: v.channel, answers, comment: blank(v.comment) })
      .subscribe({
        next: (s) => {
          this.saving.set(false);
          this.surveyOpen.set(false);
          this.toast.success(`Survei tersimpan, skor ${s.ikm_score}`);
          this.surveyTable()?.reload();
          this.loadSummaries();
        },
        error: (e: ApiError) => {
          this.saving.set(false);
          this.toast.error(e.message);
        },
      });
  }

  // ------------------------------------------------------------ Pengingat

  protected openReminder(): void {
    this.reminderForm.reset({ patient_id: null, polyclinic_id: null, doctor_id: null, control_date: addDaysISO(todayISO(), 7), remind_at: '', channel: 'WHATSAPP' });
    this.reminderOpen.set(true);
  }

  protected saveReminder(): void {
    if (this.reminderForm.invalid) {
      this.reminderForm.markAllAsTouched();
      return;
    }
    const v = this.reminderForm.getRawValue();
    this.saving.set(true);
    this.api.post<Reminder>('/customer-care/reminders', { ...v, remind_at: blank(v.remind_at) }).subscribe({
      next: (r) => {
        this.saving.set(false);
        this.reminderOpen.set(false);
        this.toast.success(`Pengingat dijadwalkan ${formatDateTime(r.remind_at)}`);
        this.reminderTable()?.reload();
      },
      error: (e: ApiError) => {
        this.saving.set(false);
        const rest = applyServerErrors(this.reminderForm, e);
        this.toast.error(rest.length ? rest.join('; ') : e.message);
      },
    });
  }

  protected setReminder(r: Reminder, status: string): void {
    this.api.patch(`/customer-care/reminders/${r.id}/status`, { status }).subscribe({
      next: () => {
        this.toast.success('Status pengingat diperbarui');
        this.reminderTable()?.reload();
      },
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }
}
