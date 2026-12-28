import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, interval, map, of } from 'rxjs';

import { HasPermissionDirective } from '../../core/directives/has-permission.directive';
import { ApiError, TableQuery } from '../../core/models/api.models';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { ToastService } from '../../core/services/toast.service';
import {
  AppButtonComponent,
  AppCardWidgetComponent,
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
import { FrontOfficeLookupService } from './front-office-lookup.service';
import {
  ADMISSION_SOURCES,
  ADMISSION_STATUSES,
  Admission,
  BED_STATUS_CLASS,
  BED_STATUS_LABEL,
  BedItem,
  BedMap,
  DISCHARGE_CHECKLIST,
  DISCHARGE_TYPES,
  DischargePlan,
  Payer,
  Registration,
  Reservation,
  TRANSFER_REASONS,
  WardMap,
  blank,
  formatDateTime,
  nowLocalInput,
} from './front-office.models';

interface BedRef {
  bed: BedItem;
  ward: WardMap;
}

/** ADT rawat inap: peta bed real-time, reservasi, admisi, mutasi/naik-turun kelas/ICU, rencana pulang, dan pemulangan. */
@Component({
  selector: 'app-adt-page',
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
    AppCheckboxComponent,
    AppStatusBadgeComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="ADT & Peta Bed" subtitle="Admission, discharge, transfer pasien rawat inap dengan status bed real-time" [breadcrumbs]="[{ label: 'Front Office' }, { label: 'ADT' }]">
      <ng-container actions>
        <app-button *hasPermission="'adt.create'" variant="secondary" (click)="openReserve(null)">Reservasi Bed</app-button>
        <app-button *hasPermission="'adt.create'" (click)="openAdmit(null)">Admisi Baru</app-button>
      </ng-container>
    </app-page-header>

    <div class="mb-4 grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
      <app-card-widget title="Total bed" [value]="bedMap()?.total ?? '-'" icon="bed" tone="neutral" [loading]="!bedMap()" />
      <app-card-widget title="Kosong" [value]="bedMap()?.summary?.['AVAILABLE'] ?? 0" icon="check-circle" tone="success" [loading]="!bedMap()" />
      <app-card-widget title="Terisi" [value]="bedMap()?.summary?.['OCCUPIED'] ?? 0" icon="user" tone="primary" [loading]="!bedMap()" />
      <app-card-widget title="Dipesan" [value]="bedMap()?.summary?.['RESERVED'] ?? 0" icon="clock" tone="warning" [loading]="!bedMap()" />
      <app-card-widget title="Dibersihkan" [value]="bedMap()?.summary?.['CLEANING'] ?? 0" icon="refresh" tone="neutral" [loading]="!bedMap()" />
      <app-card-widget title="BOR" [value]="bor() + '%'" icon="chart" tone="primary" [loading]="!bedMap()" />
    </div>

    <app-tabs [tabs]="tabs" [(active)]="tab" class="mb-4" />

    @if (tab() === 'map') {
      <div class="mb-4 grid grid-cols-1 gap-3 md:grid-cols-[1fr_200px_auto] md:items-end">
        <app-select-search label="Bangsal" [options]="wardOptions()" [formControl]="wardFilter" placeholder="Semua bangsal" />
        <app-select-search label="Status bed" [options]="bedStatusOptions" [searchable]="false" [formControl]="statusFilter" placeholder="Semua status" />
        <app-button variant="secondary" [loading]="mapLoading()" (click)="loadMap()">Muat ulang</app-button>
      </div>
      <div class="mb-3 flex flex-wrap gap-2 text-xs">
        @for (s of legend; track s) {
          <span class="rounded-md border px-2 py-1" [class]="bedClass(s)">{{ bedLabel(s) }}</span>
        }
      </div>
      <div class="space-y-5">
        @for (w of bedMap()?.wards ?? []; track w.ward_id) {
          <section class="rounded-xl border border-slate-200 bg-white p-4">
            <header class="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 class="font-semibold text-slate-800">{{ w.ward_name }}</h3>
                <p class="text-xs text-slate-500">{{ w.ward_class.replace('_', ' ') }}{{ w.gender_policy !== 'CAMPUR' ? ' - khusus ' + w.gender_policy.toLowerCase() : '' }}{{ w.is_critical_care ? ' - critical care' : '' }}</p>
              </div>
              <p class="text-xs text-slate-600">{{ w.counts['AVAILABLE'] || 0 }} kosong dari {{ w.total }} - terisi {{ w.occupancy_pct }}%</p>
            </header>
            <div class="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6 2xl:grid-cols-8">
              @for (b of w.beds; track b.bed_id) {
                <button type="button" class="rounded-lg border p-2 text-left text-xs transition hover:shadow" [class]="bedClass(b.status)" (click)="selectBed(b, w)">
                  <p class="font-semibold">{{ b.bed_code }}</p>
                  <p class="truncate opacity-80">{{ b.room_name }}</p>
                  @if (b.patient_name) {
                    <p class="mt-1 truncate font-medium">{{ b.patient_gender === 'P' ? '♀' : '♂' }} {{ b.patient_name }}</p>
                  } @else if (b.reserved_for) {
                    <p class="mt-1 truncate">Untuk: {{ b.reserved_for }}</p>
                  } @else {
                    <p class="mt-1">{{ bedLabel(b.status) }}</p>
                  }
                </button>
              }
            </div>
          </section>
        } @empty {
          <p class="py-10 text-center text-sm text-slate-500">{{ mapLoading() ? 'Memuat peta bed...' : 'Tidak ada bed' }}</p>
        }
      </div>
    }

    @if (tab() === 'admissions') {
      <app-data-table #admTable [columns]="admColumns" [loader]="loadAdmissions" [filters]="admFilters" searchPlaceholder="Cari No. admisi, nama, No. RM, bed...">
        <ng-template appCell="patient_name" let-row>
          <div class="min-w-0">
            <p class="truncate font-medium">{{ row.patient_name }}</p>
            <p class="truncate text-xs text-slate-500">{{ row.medical_record_no }} - {{ row.admission_no }}</p>
          </div>
        </ng-template>
        <ng-template appCell="bed_code" let-row>
          <p class="text-sm">{{ row.bed_code || '-' }}</p>
          <p class="truncate text-xs text-slate-500">{{ row.ward_name }}</p>
        </ng-template>
        <ng-template appCell="admitted_at" let-row>
          <p class="text-sm">{{ fmt(row.admitted_at) }}</p>
          <p class="text-xs text-slate-500">LOS {{ row.los_days }} hari{{ row.planned_los_days ? ' / rencana ' + row.planned_los_days : '' }}</p>
        </ng-template>
        <ng-template appCell="status" let-row><app-status-badge [status]="row.status" size="sm" /></ng-template>
        <ng-template appRowActions let-row>
          <app-button size="sm" variant="ghost" (click)="openDetail(row.id)">Detail</app-button>
        </ng-template>
      </app-data-table>
    }

    @if (tab() === 'reservations') {
      <app-data-table #resTable [columns]="resColumns" [loader]="loadReservations" [filters]="resFilters" [searchable]="false" emptyText="Tidak ada reservasi">
        <ng-template appCell="status" let-row><app-status-badge [status]="row.status" size="sm" /></ng-template>
        <ng-template appRowActions let-row>
          @if (row.status === 'AKTIF') {
            <app-button *hasPermission="'adt.update'" size="sm" variant="ghost" (click)="cancelReservation(row.id)">Batalkan</app-button>
          }
        </ng-template>
      </app-data-table>
    }

    <!-- ================= Aksi bed ================= -->
    <app-modal [(open)]="bedOpen" [title]="'Bed ' + (selected()?.bed?.bed_code ?? '')" [subtitle]="selected() ? selected()!.ward.ward_name + ' - ' + selected()!.bed.room_name : ''" size="sm">
      @if (selected(); as s) {
        <p class="mb-3 text-sm">Status: <b>{{ bedLabel(s.bed.status) }}</b>
          @if (s.bed.patient_name) { - {{ s.bed.patient_name }} ({{ s.bed.medical_record_no }}) sejak {{ fmt(s.bed.occupied_since) }} }
          @if (s.bed.reserved_for) { - dipesan untuk {{ s.bed.reserved_for }} s.d. {{ fmt(s.bed.reserved_until) }} }
        </p>
        <div class="flex flex-col gap-2">
          @switch (s.bed.status) {
            @case ('OCCUPIED') {
              <app-button (click)="bedOpen.set(false); openDetail(s.bed.admission_id!)">Lihat admisi pasien</app-button>
            }
            @case ('AVAILABLE') {
              @if (auth.has('adt.create')) {
                <app-button (click)="openAdmit(s.bed)">Admisi ke bed ini</app-button>
                <app-button variant="secondary" (click)="openReserve(s.bed)">Reservasi bed ini</app-button>
              }
              @if (canBed()) {
                <app-button variant="ghost" (click)="setBedStatus(s.bed, 'MAINTENANCE')">Tandai perbaikan</app-button>
                <app-button variant="ghost" (click)="setBedStatus(s.bed, 'BLOCKED')">Blokir bed</app-button>
              }
            }
            @case ('RESERVED') {
              @if (auth.has('adt.create')) {
                <app-button (click)="openAdmit(s.bed)">Admisi pasien reservasi</app-button>
              }
              @if (s.bed.reservation_id && auth.has('adt.update')) {
                <app-button variant="secondary" (click)="cancelReservation(s.bed.reservation_id!)">Batalkan reservasi</app-button>
              }
            }
            @default {
              @if (canBed()) {
                <app-button (click)="setBedStatus(s.bed, 'AVAILABLE')">Siap dipakai (AVAILABLE)</app-button>
                @if (s.bed.status !== 'CLEANING') {
                  <app-button variant="ghost" (click)="setBedStatus(s.bed, 'CLEANING')">Tandai dibersihkan</app-button>
                }
              }
            }
          }
        </div>
      }
    </app-modal>

    <!-- ================= Admisi ================= -->
    <app-modal [(open)]="admitOpen" title="Admisi Rawat Inap" subtitle="Registrasi rawat inap, nomor admisi, dan penempatan bed dibuat sekaligus" size="xl" [dismissible]="!saving()">
      <form [formGroup]="admitForm" (ngSubmit)="admit()" id="admit-form" class="grid grid-cols-1 gap-4 md:grid-cols-3">
        <app-select-search label="Pasien" formControlName="patient_id" [fetcher]="lookup.searchPatients" [resolver]="lookup.resolvePatient" [required]="true" class="md:col-span-2" (selectionChange)="admitPatientChanged($event)" />
        <app-select-search label="Kunjungan asal (IGD/poli)" formControlName="parent_registration_id" [fetcher]="parentFetcher" placeholder="Opsional" />
        <app-select-search label="Bed" formControlName="bed_id" [options]="bedOptions()" [required]="true" class="md:col-span-2" />
        <app-select-search label="Asal admisi" formControlName="admission_source" [options]="sourceOptions" [searchable]="false" [clearable]="false" [required]="true" />
        <app-select-search label="DPJP" formControlName="dpjp_id" [fetcher]="doctorFetcher" [required]="true" class="md:col-span-2" />
        <app-select-search label="Penjamin" formControlName="payer_id" [options]="payerOptions()" [required]="true" [clearable]="false" />
        <app-form-input label="Hak kelas penjamin" formControlName="member_class" placeholder="1 / 2 / 3 / VIP" />
        <app-form-input label="Hak kelas rawat" formControlName="ward_class_right" placeholder="Otomatis dari hak kelas" />
        <app-form-input label="Rencana lama rawat (hari)" type="number" formControlName="planned_los_days" [min]="1" />
        <app-form-input label="No. SPRI" formControlName="spri_no" />
        <app-form-input label="No. SEP rawat inap" formControlName="sep_no" />
        <app-form-input label="No. rujukan" formControlName="referral_no" />
        <app-form-input label="Diagnosis masuk" type="textarea" formControlName="diagnosis_on_admit" [rows]="2" class="md:col-span-3" />
      </form>
      <ng-container footer>
        <app-button variant="secondary" [disabled]="saving()" (click)="admitOpen.set(false)">Batal</app-button>
        <app-button type="submit" form="admit-form" [loading]="saving()">Admisi</app-button>
      </ng-container>
    </app-modal>

    <!-- ================= Reservasi ================= -->
    <app-modal [(open)]="reserveOpen" title="Reservasi Bed" subtitle="Maksimal 72 jam; reservasi kedaluwarsa otomatis membebaskan bed" [dismissible]="!saving()">
      <form [formGroup]="reserveForm" (ngSubmit)="reserve()" id="reserve-form" class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <app-select-search label="Pasien" formControlName="patient_id" [fetcher]="lookup.searchPatients" [required]="true" class="sm:col-span-2" />
        <app-select-search label="Bed" formControlName="bed_id" [options]="availableBedOptions()" [required]="true" class="sm:col-span-2" />
        <app-form-input label="Mulai" type="datetime-local" formControlName="reserved_from" [required]="true" />
        <app-form-input label="Sampai" type="datetime-local" formControlName="reserved_until" [required]="true" />
        <app-form-input label="Catatan" formControlName="notes" class="sm:col-span-2" />
      </form>
      <ng-container footer>
        <app-button variant="secondary" [disabled]="saving()" (click)="reserveOpen.set(false)">Batal</app-button>
        <app-button type="submit" form="reserve-form" [loading]="saving()">Reservasi</app-button>
      </ng-container>
    </app-modal>

    <!-- ================= Detail admisi ================= -->
    <app-modal [(open)]="detailOpen" [title]="detail()?.patient_name ?? 'Admisi'" [subtitle]="detail() ? detail()!.admission_no + ' - ' + detail()!.medical_record_no : ''" size="xl">
      @if (detail(); as a) {
        <div class="grid grid-cols-1 gap-4 text-sm md:grid-cols-3">
          <div><p class="text-xs text-slate-500">Status</p><app-status-badge [status]="a.status" /></div>
          <div><p class="text-xs text-slate-500">Masuk</p><p>{{ fmt(a.admitted_at) }} ({{ a.admission_source }})</p></div>
          <div><p class="text-xs text-slate-500">Lama rawat</p><p>{{ a.los_days }} hari{{ a.planned_los_days ? ' dari rencana ' + a.planned_los_days : '' }}</p></div>
          <div><p class="text-xs text-slate-500">Bed saat ini</p><p>{{ a.bed_code || '-' }} - {{ a.ward_name }} ({{ a.ward_class }})</p></div>
          <div><p class="text-xs text-slate-500">Kelas hak / dirawat</p><p>{{ a.ward_class_right || '-' }} / {{ a.ward_class_actual || '-' }}</p></div>
          <div><p class="text-xs text-slate-500">DPJP</p><p>{{ a.dpjp_name || '-' }}</p></div>
          <div><p class="text-xs text-slate-500">Registrasi / penjamin</p><p>{{ a.registration_no }} - {{ a.payer_name }}</p></div>
          <div><p class="text-xs text-slate-500">SPRI</p><p>{{ a.spri_no || '-' }}</p></div>
          <div><p class="text-xs text-slate-500">Diagnosis masuk</p><p>{{ a.diagnosis_on_admit || '-' }}</p></div>
          @if (a.discharged_at) {
            <div class="md:col-span-3 rounded-lg bg-slate-50 p-3">Pulang {{ fmt(a.discharged_at) }} - {{ a.discharge_type }}{{ a.discharge_condition ? ' (' + a.discharge_condition + ')' : '' }}{{ a.death_at ? ' - meninggal ' + fmt(a.death_at) : '' }}</div>
          }
        </div>
        <h3 class="mb-2 mt-5 text-sm font-semibold text-slate-700">Riwayat penempatan bed</h3>
        <app-data-table [columns]="histColumns" [data]="a.history ?? []" [searchable]="false" [paginated]="false" [toolbar]="false" />
        @if (a.discharge_plan; as p) {
          <h3 class="mb-2 mt-5 text-sm font-semibold text-slate-700">Rencana pulang ({{ p.status }})</h3>
          <p class="text-sm">Tanggal rencana: {{ p.planned_date || '-' }} - {{ checklistDone(p) }}</p>
        }
      }
      <ng-container footer>
        @if (detail(); as a) {
          @if ((a.status === 'DIRAWAT' || a.status === 'PERSIAPAN_PULANG') && auth.has('adt.update')) {
            <app-button *hasPermission="'adt.delete'" variant="ghost" (click)="cancelAdmission(a)">Batalkan admisi</app-button>
            <app-button variant="secondary" (click)="openTransfer(a)">Mutasi / pindah bed</app-button>
            <app-button variant="secondary" (click)="openPlan(a)">Rencana pulang</app-button>
            <app-button (click)="openDischarge(a)">Pulangkan</app-button>
          }
        }
        <app-button variant="secondary" (click)="detailOpen.set(false)">Tutup</app-button>
      </ng-container>
    </app-modal>

    <!-- ================= Mutasi ================= -->
    <app-modal [(open)]="transferOpen" title="Mutasi Pasien" [subtitle]="detail()?.patient_name" [dismissible]="!saving()">
      <form [formGroup]="transferForm" (ngSubmit)="transfer()" id="transfer-form" class="grid grid-cols-1 gap-4">
        <app-select-search label="Alasan" formControlName="reason" [options]="transferOptions" [searchable]="false" [clearable]="false" [required]="true" />
        <app-select-search label="Bed tujuan" formControlName="bed_id" [options]="availableBedOptions()" [required]="true" />
        <app-form-input label="Catatan" formControlName="notes" />
      </form>
      <ng-container footer>
        <app-button variant="secondary" [disabled]="saving()" (click)="transferOpen.set(false)">Batal</app-button>
        <app-button type="submit" form="transfer-form" [loading]="saving()">Pindahkan</app-button>
      </ng-container>
    </app-modal>

    <!-- ================= Rencana pulang ================= -->
    <app-modal [(open)]="planOpen" title="Discharge Planning" [subtitle]="detail()?.patient_name" size="lg" [dismissible]="!saving()">
      <form [formGroup]="planForm" (ngSubmit)="savePlan()" id="plan-form" class="grid grid-cols-1 gap-4 md:grid-cols-2">
        <app-form-input label="Rencana tanggal pulang" type="date" formControlName="planned_date" />
        <app-form-input label="Rencana transportasi" formControlName="transport_plan" placeholder="Keluarga / ambulans / taksi" />
        <app-checkbox formControlName="needs_home_care" label="Butuh home care" variant="switch" />
        <app-checkbox formControlName="needs_equipment" label="Butuh alat medis di rumah" variant="switch" />
        <app-checkbox formControlName="education_given" label="Edukasi sudah diberikan" variant="switch" />
        <div></div>
        <app-form-input label="Rencana obat pulang" type="textarea" formControlName="medication_plan" [rows]="2" />
        <app-form-input label="Rencana kontrol / tindak lanjut" type="textarea" formControlName="follow_up_plan" [rows]="2" />
        <app-form-input label="Masalah sosial/ekonomi" type="textarea" formControlName="social_issues" [rows]="2" class="md:col-span-2" />
        <div class="md:col-span-2" formGroupName="checklist">
          <p class="mb-2 text-sm font-medium text-slate-700">Checklist kesiapan pulang</p>
          <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
            @for (c of checklistItems; track c.value) {
              <app-checkbox [formControlName]="c.value" [label]="c.label" />
            }
          </div>
        </div>
        <app-select-search label="Status" formControlName="status" [options]="planStatusOptions" [searchable]="false" [clearable]="false" />
      </form>
      <ng-container footer>
        <app-button variant="secondary" [disabled]="saving()" (click)="planOpen.set(false)">Batal</app-button>
        <app-button type="submit" form="plan-form" [loading]="saving()">Simpan</app-button>
      </ng-container>
    </app-modal>

    <!-- ================= Pulang ================= -->
    <app-modal [(open)]="dischargeOpen" title="Pemulangan Pasien" [subtitle]="detail()?.patient_name" [dismissible]="!saving()">
      <form [formGroup]="dischargeForm" (ngSubmit)="discharge()" id="discharge-form" class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <app-form-input label="Waktu pulang" type="datetime-local" formControlName="discharged_at" [required]="true" />
        <app-select-search label="Cara pulang" formControlName="discharge_type" [options]="dischargeOptions" [searchable]="false" [clearable]="false" [required]="true" />
        <app-form-input label="Kondisi saat pulang" formControlName="discharge_condition" [maxlength]="15" />
        @if (dischargeForm.controls.discharge_type.value === 'MENINGGAL') {
          <app-form-input label="Waktu meninggal" type="datetime-local" formControlName="death_at" [required]="true" />
        }
      </form>
      <p class="mt-3 text-xs text-slate-500">Bed otomatis berstatus "Dibersihkan" setelah pasien pulang. Pasien meninggal ditandai di data EMPI.</p>
      <ng-container footer>
        <app-button variant="secondary" [disabled]="saving()" (click)="dischargeOpen.set(false)">Batal</app-button>
        <app-button type="submit" form="discharge-form" [loading]="saving()">Pulangkan</app-button>
      </ng-container>
    </app-modal>
  `,
})
export class AdtPage implements OnInit {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly auth = inject(AuthService);
  protected readonly lookup = inject(FrontOfficeLookupService);
  private readonly admTable = viewChild<AppDataTableComponent<Admission>>('admTable');
  private readonly resTable = viewChild<AppDataTableComponent<Reservation>>('resTable');

  protected readonly tabs: TabItem[] = [
    { key: 'map', label: 'Peta Bed' },
    { key: 'admissions', label: 'Pasien Rawat Inap' },
    { key: 'reservations', label: 'Reservasi' },
  ];
  protected readonly tab = signal('map');
  protected readonly legend = ['AVAILABLE', 'OCCUPIED', 'RESERVED', 'CLEANING', 'MAINTENANCE', 'BLOCKED'];
  protected readonly bedStatusOptions: SelectOption[] = this.legend.map((s) => ({ value: s, label: BED_STATUS_LABEL[s] }));
  protected readonly sourceOptions: SelectOption[] = ADMISSION_SOURCES;
  protected readonly transferOptions: SelectOption[] = TRANSFER_REASONS;
  protected readonly dischargeOptions: SelectOption[] = DISCHARGE_TYPES;
  protected readonly checklistItems = DISCHARGE_CHECKLIST;
  protected readonly planStatusOptions: SelectOption[] = [
    { value: 'DRAFT', label: 'Draft' },
    { value: 'SIAP', label: 'Siap pulang (status admisi: persiapan pulang)' },
  ];

  protected readonly bedMap = signal<BedMap | null>(null);
  protected readonly mapLoading = signal(false);
  protected readonly wardOptions = signal<SelectOption[]>([]);
  protected readonly wardFilter = this.fb.control<number | null>(null);
  protected readonly statusFilter = this.fb.control<string | null>(null);
  protected readonly bor = computed(() => {
    const m = this.bedMap();
    if (!m || !m.total) return 0;
    return Math.round(((m.summary['OCCUPIED'] ?? 0) / m.total) * 1000) / 10;
  });
  protected readonly payers = signal<Payer[]>([]);
  protected readonly payerOptions = computed<SelectOption[]>(() => this.payers().map((p) => ({ value: p.id, label: p.name, description: p.payer_type })));

  /** Daftar bed lengkap (tanpa filter) untuk pilihan bed di form. */
  private readonly allBeds = signal<BedRef[]>([]);
  private readonly admitPatientId = signal<number | null>(null);
  protected readonly availableBedOptions = computed<SelectOption[]>(() =>
    this.allBeds()
      .filter((r) => r.bed.status === 'AVAILABLE')
      .map((r) => this.bedOption(r)),
  );
  protected readonly bedOptions = computed<SelectOption[]>(() => {
    const pid = this.admitPatientId();
    return this.allBeds()
      .filter((r) => r.bed.status === 'AVAILABLE' || (r.bed.status === 'RESERVED' && pid && r.bed.reserved_for))
      .map((r) => this.bedOption(r));
  });

  protected readonly admColumns: TableColumn<Admission>[] = [
    { key: 'patient_name', label: 'Pasien', width: 'minmax(220px,1.5fr)' },
    { key: 'bed_code', label: 'Bed', width: 'minmax(160px,1fr)' },
    { key: 'dpjp_name', label: 'DPJP', width: 'minmax(180px,1fr)' },
    { key: 'admitted_at', label: 'Masuk', width: 'minmax(170px,1fr)' },
    { key: 'payer_name', label: 'Penjamin', width: '140px' },
    { key: 'status', label: 'Status', width: '150px' },
  ];
  protected readonly admFilters: TableFilter[] = [{ key: 'status', label: 'Status', options: ADMISSION_STATUSES }];
  protected readonly resColumns: TableColumn<Reservation>[] = [
    { key: 'patient_name', label: 'Pasien', width: 'minmax(200px,1.5fr)' },
    { key: 'medical_record_no', label: 'No. RM', width: '120px' },
    { key: 'bed_code', label: 'Bed', width: '120px' },
    { key: 'ward_name', label: 'Bangsal', width: 'minmax(160px,1fr)' },
    { key: 'reserved_from', label: 'Mulai', type: 'datetime', width: '160px' },
    { key: 'reserved_until', label: 'Sampai', type: 'datetime', width: '160px' },
    { key: 'status', label: 'Status', width: '130px' },
  ];
  protected readonly resFilters: TableFilter[] = [
    { key: 'status', label: 'Status', options: [
      { value: 'AKTIF', label: 'Aktif' }, { value: 'DIGUNAKAN', label: 'Digunakan' }, { value: 'DIBATALKAN', label: 'Dibatalkan' }, { value: 'KEDALUWARSA', label: 'Kedaluwarsa' },
    ] },
  ];
  protected readonly histColumns: TableColumn[] = [
    { key: 'bed_code', label: 'Bed', width: '110px' },
    { key: 'ward_name', label: 'Bangsal', width: 'minmax(160px,1fr)' },
    { key: 'ward_class', label: 'Kelas', width: '110px' },
    { key: 'reason', label: 'Alasan', width: '120px' },
    { key: 'start_at', label: 'Mulai', type: 'datetime', width: '160px' },
    { key: 'end_at', label: 'Selesai', type: 'datetime', width: '160px' },
  ];

  protected readonly saving = signal(false);
  protected readonly bedOpen = signal(false);
  protected readonly selected = signal<BedRef | null>(null);

  protected readonly admitOpen = signal(false);
  protected readonly admitForm = this.fb.group({
    patient_id: [null as number | null, Validators.required],
    parent_registration_id: [null as number | null],
    bed_id: [null as number | null, Validators.required],
    admission_source: ['IGD', Validators.required],
    dpjp_id: [null as number | null, Validators.required],
    payer_id: [null as number | null, Validators.required],
    member_class: [''],
    ward_class_right: [''],
    planned_los_days: [null as number | null, Validators.min(1)],
    spri_no: [''],
    sep_no: [''],
    referral_no: [''],
    diagnosis_on_admit: [''],
  });

  protected readonly reserveOpen = signal(false);
  protected readonly reserveForm = this.fb.group({
    patient_id: [null as number | null, Validators.required],
    bed_id: [null as number | null, Validators.required],
    reserved_from: [nowLocalInput(), Validators.required],
    reserved_until: [nowLocalInput(240), Validators.required],
    notes: [''],
  });

  protected readonly detailOpen = signal(false);
  protected readonly detail = signal<Admission | null>(null);

  protected readonly transferOpen = signal(false);
  protected readonly transferForm = this.fb.group({
    reason: ['MUTASI', Validators.required],
    bed_id: [null as number | null, Validators.required],
    notes: [''],
  });

  protected readonly planOpen = signal(false);
  protected readonly planForm = this.fb.group({
    planned_date: [''],
    transport_plan: [''],
    needs_home_care: [false],
    needs_equipment: [false],
    education_given: [false],
    medication_plan: [''],
    follow_up_plan: [''],
    social_issues: [''],
    checklist: this.fb.group(Object.fromEntries(DISCHARGE_CHECKLIST.map((c) => [c.value, [false]]))),
    status: ['DRAFT'],
  });

  protected readonly dischargeOpen = signal(false);
  protected readonly dischargeForm = this.fb.group({
    discharged_at: [nowLocalInput(), Validators.required],
    discharge_type: ['MEMBAIK', Validators.required],
    discharge_condition: [''],
    death_at: [''],
  });

  protected readonly doctorFetcher = this.lookup.doctorFetcher();
  protected readonly parentFetcher = (q: string): Observable<SelectOption[]> => {
    const pid = this.admitPatientId();
    if (!pid) return of([]);
    return this.api
      .getPage<Registration>('/registrations', { page: 1, perPage: 10, search: q, extra: { patient_id: pid, active: 'true', date_from: this.daysAgo(3) } })
      .pipe(map((r) => r.items.filter((x) => x.visit_type !== 'RAWAT_INAP').map((x) => ({ value: x.id, label: `${x.registration_no} - ${x.visit_type.replace('_', ' ')}`, description: x.polyclinic_name ?? '' }))));
  };
  protected readonly loadAdmissions = (q: TableQuery) => this.api.getPage<Admission>('/adt/admissions', { ...q, filters: { status: 'AKTIF', ...q.filters } });
  protected readonly loadReservations = (q: TableQuery) => this.api.getPage<Reservation>('/adt/reservations', q);
  protected readonly fmt = formatDateTime;
  protected readonly bedClass = (s: string) => BED_STATUS_CLASS[s] ?? 'border-slate-200';
  protected readonly bedLabel = (s: string) => BED_STATUS_LABEL[s] ?? s;
  protected readonly canBed = () => this.auth.hasAny(['bed.update', 'adt.update']);

  constructor() {
    this.wardFilter.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.loadMap());
    this.statusFilter.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.loadMap());
  }

  ngOnInit(): void {
    this.lookup.wards().subscribe((list) => this.wardOptions.set(list.map((w) => ({ value: w.id, label: w.name, description: w.ward_class }))));
    this.lookup.payers().subscribe((list) => this.payers.set(list));
    this.loadMap();
    interval(30000).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.tab() === 'map' && this.loadMap());
  }

  private daysAgo(n: number): string {
    const d = new Date(Date.now() - n * 86400000);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  private bedOption(r: BedRef): SelectOption {
    return {
      value: r.bed.bed_id,
      label: `${r.bed.bed_code} - ${r.ward.ward_name}`,
      description: `${r.bed.room_name} - ${r.ward.ward_class.replace('_', ' ')}${r.ward.gender_policy !== 'CAMPUR' ? ' - ' + r.ward.gender_policy : ''}${r.bed.reserved_for ? ' - dipesan: ' + r.bed.reserved_for : ''}`,
    };
  }

  protected loadMap(): void {
    this.mapLoading.set(true);
    this.api.get<BedMap>('/adt/bed-map', { ward_id: this.wardFilter.value ?? undefined, status: this.statusFilter.value ?? undefined }).subscribe({
      next: (m) => {
        this.mapLoading.set(false);
        this.bedMap.set(m);
      },
      error: (e: ApiError) => {
        this.mapLoading.set(false);
        this.toast.error(e.message);
      },
    });
    // Daftar bed lengkap untuk form (tanpa filter tampilan).
    this.api.get<BedMap>('/adt/bed-map').subscribe({
      next: (m) => this.allBeds.set(m.wards.flatMap((w) => w.beds.map((b) => ({ bed: b, ward: w })))),
      error: () => undefined,
    });
  }

  private afterChange(): void {
    this.loadMap();
    this.admTable()?.reload();
    this.resTable()?.reload();
  }

  protected selectBed(bed: BedItem, ward: WardMap): void {
    this.selected.set({ bed, ward });
    this.bedOpen.set(true);
  }

  protected setBedStatus(bed: BedItem, status: string): void {
    this.api.patch(`/adt/beds/${bed.bed_id}/status`, { status }).subscribe({
      next: () => {
        this.bedOpen.set(false);
        this.toast.success(`Bed ${bed.bed_code}: ${BED_STATUS_LABEL[status]}`);
        this.afterChange();
      },
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  // ------------------------------------------------------------ Admisi

  protected openAdmit(bed: BedItem | null): void {
    this.bedOpen.set(false);
    const umum = this.payers().find((p) => p.payer_type === 'UMUM');
    this.admitForm.reset({ bed_id: bed?.bed_id ?? null, admission_source: 'IGD', payer_id: umum?.id ?? null });
    this.admitPatientId.set(null);
    this.admitOpen.set(true);
  }

  protected admitPatientChanged(opt: SelectOption | null): void {
    this.admitPatientId.set(opt ? Number(opt.value) : null);
    this.admitForm.controls.parent_registration_id.setValue(null);
  }

  protected admit(): void {
    if (this.admitForm.invalid) {
      this.admitForm.markAllAsTouched();
      return;
    }
    const v = this.admitForm.getRawValue();
    this.saving.set(true);
    this.api
      .post<Admission>('/adt/admissions', {
        patient_id: v.patient_id, parent_registration_id: v.parent_registration_id, payer_id: v.payer_id, member_class: blank(v.member_class),
        dpjp_id: v.dpjp_id, bed_id: v.bed_id, admission_source: v.admission_source, ward_class_right: blank(v.ward_class_right),
        diagnosis_on_admit: blank(v.diagnosis_on_admit), planned_los_days: v.planned_los_days, spri_no: blank(v.spri_no), sep_no: blank(v.sep_no),
        referral_no: blank(v.referral_no),
      })
      .subscribe({
        next: (a) => {
          this.saving.set(false);
          this.admitOpen.set(false);
          this.toast.success(`Pasien diterima: ${a.admission_no} di bed ${a.bed_code}`);
          this.afterChange();
          this.detail.set(a);
          this.detailOpen.set(true);
        },
        error: (e: ApiError) => {
          this.saving.set(false);
          const rest = applyServerErrors(this.admitForm, e);
          this.toast.error(rest.length ? rest.join('; ') : e.message);
          if (e.status === 409) this.loadMap();
        },
      });
  }

  // ------------------------------------------------------------ Reservasi

  protected openReserve(bed: BedItem | null): void {
    this.bedOpen.set(false);
    this.reserveForm.reset({ patient_id: null, bed_id: bed?.bed_id ?? null, reserved_from: nowLocalInput(), reserved_until: nowLocalInput(240), notes: '' });
    this.reserveOpen.set(true);
  }

  protected reserve(): void {
    if (this.reserveForm.invalid) {
      this.reserveForm.markAllAsTouched();
      return;
    }
    const v = this.reserveForm.getRawValue();
    this.saving.set(true);
    this.api.post('/adt/reservations', { ...v, notes: blank(v.notes) }).subscribe({
      next: () => {
        this.saving.set(false);
        this.reserveOpen.set(false);
        this.toast.success('Bed direservasi');
        this.afterChange();
      },
      error: (e: ApiError) => {
        this.saving.set(false);
        const rest = applyServerErrors(this.reserveForm, e);
        this.toast.error(rest.length ? rest.join('; ') : e.message);
      },
    });
  }

  protected async cancelReservation(id: number): Promise<void> {
    const ok = await this.confirm.ask({ title: 'Batalkan reservasi?', message: 'Bed akan kembali tersedia.', variant: 'warning' });
    if (!ok) return;
    this.api.post(`/adt/reservations/${id}/cancel`).subscribe({
      next: () => {
        this.bedOpen.set(false);
        this.toast.success('Reservasi dibatalkan');
        this.afterChange();
      },
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  // ------------------------------------------------------------ Detail & aksi admisi

  protected openDetail(id: number): void {
    this.api.get<Admission>(`/adt/admissions/${id}`).subscribe({
      next: (a) => {
        this.detail.set(a);
        this.detailOpen.set(true);
      },
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  private refreshDetail(a: Admission): void {
    this.detail.set(a);
    this.afterChange();
  }

  protected checklistDone(p: DischargePlan): string {
    const total = DISCHARGE_CHECKLIST.length;
    const done = DISCHARGE_CHECKLIST.filter((c) => p.checklist?.[c.value]).length;
    return `checklist ${done}/${total}`;
  }

  protected openTransfer(a: Admission): void {
    this.transferForm.reset({ reason: 'MUTASI', bed_id: null, notes: '' });
    this.detail.set(a);
    this.transferOpen.set(true);
  }

  protected transfer(): void {
    const a = this.detail();
    if (!a) return;
    if (this.transferForm.invalid) {
      this.transferForm.markAllAsTouched();
      return;
    }
    const v = this.transferForm.getRawValue();
    this.saving.set(true);
    this.api.post<Admission>(`/adt/admissions/${a.id}/transfer`, { ...v, notes: blank(v.notes) }).subscribe({
      next: (res) => {
        this.saving.set(false);
        this.transferOpen.set(false);
        this.toast.success(`Pasien dipindahkan ke bed ${res.bed_code}`);
        this.refreshDetail(res);
      },
      error: (e: ApiError) => {
        this.saving.set(false);
        const rest = applyServerErrors(this.transferForm, e);
        this.toast.error(rest.length ? rest.join('; ') : e.message);
      },
    });
  }

  protected openPlan(a: Admission): void {
    const p = a.discharge_plan;
    this.planForm.reset({
      planned_date: p?.planned_date ?? '', transport_plan: p?.transport_plan ?? '', needs_home_care: p?.needs_home_care ?? false,
      needs_equipment: p?.needs_equipment ?? false, education_given: p?.education_given ?? false, medication_plan: p?.medication_plan ?? '',
      follow_up_plan: p?.follow_up_plan ?? '', social_issues: p?.social_issues ?? '',
      checklist: Object.fromEntries(DISCHARGE_CHECKLIST.map((c) => [c.value, !!p?.checklist?.[c.value]])),
      status: p?.status === 'SIAP' ? 'SIAP' : 'DRAFT',
    });
    this.planOpen.set(true);
  }

  protected savePlan(): void {
    const a = this.detail();
    if (!a) return;
    const v = this.planForm.getRawValue();
    this.saving.set(true);
    this.api
      .put<DischargePlan>(`/adt/admissions/${a.id}/discharge-plan`, {
        planned_date: blank(v.planned_date), needs_home_care: !!v.needs_home_care, needs_equipment: !!v.needs_equipment,
        education_given: !!v.education_given, transport_plan: blank(v.transport_plan), medication_plan: blank(v.medication_plan),
        follow_up_plan: blank(v.follow_up_plan), social_issues: blank(v.social_issues), checklist: v.checklist, status: v.status,
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.planOpen.set(false);
          this.toast.success('Rencana pulang disimpan');
          this.openDetail(a.id);
          this.admTable()?.reload();
        },
        error: (e: ApiError) => {
          this.saving.set(false);
          const rest = applyServerErrors(this.planForm, e);
          this.toast.error(rest.length ? rest.join('; ') : e.message);
        },
      });
  }

  protected openDischarge(a: Admission): void {
    this.detail.set(a);
    this.dischargeForm.reset({ discharged_at: nowLocalInput(), discharge_type: 'MEMBAIK', discharge_condition: '', death_at: '' });
    this.dischargeOpen.set(true);
  }

  protected async discharge(): Promise<void> {
    const a = this.detail();
    if (!a) return;
    if (this.dischargeForm.invalid) {
      this.dischargeForm.markAllAsTouched();
      return;
    }
    const v = this.dischargeForm.getRawValue();
    if (v.discharge_type === 'MENINGGAL' && !v.death_at) {
      this.dischargeForm.controls.death_at.setErrors({ required: true });
      this.dischargeForm.controls.death_at.markAsTouched();
      return;
    }
    const ok = await this.confirm.ask({ title: 'Pulangkan pasien?', message: `${a.patient_name} - ${v.discharge_type?.replace('_', ' ')}`, variant: v.discharge_type === 'MENINGGAL' ? 'danger' : 'primary' });
    if (!ok) return;
    this.saving.set(true);
    this.api
      .post<Admission>(`/adt/admissions/${a.id}/discharge`, {
        discharged_at: v.discharged_at, discharge_type: v.discharge_type, discharge_condition: blank(v.discharge_condition),
        death_at: v.discharge_type === 'MENINGGAL' ? v.death_at : null,
      })
      .subscribe({
        next: (res) => {
          this.saving.set(false);
          this.dischargeOpen.set(false);
          this.toast.success('Pasien dipulangkan; bed menunggu dibersihkan');
          this.refreshDetail(res);
        },
        error: (e: ApiError) => {
          this.saving.set(false);
          const rest = applyServerErrors(this.dischargeForm, e);
          this.toast.error(rest.length ? rest.join('; ') : e.message);
        },
      });
  }

  protected async cancelAdmission(a: Admission): Promise<void> {
    const ok = await this.confirm.ask({ title: 'Batalkan admisi?', message: 'Hanya untuk admisi salah input (maks. 24 jam). Registrasi rawat inap ikut dibatalkan dan bed dikembalikan.', variant: 'danger', confirmText: 'Batalkan admisi' });
    if (!ok) return;
    this.api.post<Admission>(`/adt/admissions/${a.id}/cancel`, { reason: 'Salah input admisi' }).subscribe({
      next: (res) => {
        this.toast.success('Admisi dibatalkan');
        this.refreshDetail(res);
      },
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }
}
