import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormArray, FormBuilder, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, map } from 'rxjs';

import { HasPermissionDirective } from '../../core/directives/has-permission.directive';
import { ApiError, TableQuery } from '../../core/models/api.models';
import { ApiService } from '../../core/services/api.service';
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
import { Attendance, BulkShiftResult, SHIFT_TYPES, Shift, ShiftPattern, ShiftSwap, addDaysISO, labelOf, todayISO } from './hris.models';

const WEEKDAYS = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
const timeFmt = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit' });

function mondayOf(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  const wd = (d.getDay() + 6) % 7;
  return addDaysISO(iso, -wd);
}

@Component({
  selector: 'app-shift-page',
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
    <app-page-header title="Jadwal Shift & Presensi" subtitle="Roster 24 jam pegawai & dokter, presensi biometrik/GPS, dan tukar shift" [breadcrumbs]="[{ label: 'HRIS' }, { label: 'Shift & Presensi' }]" />

    <app-tabs [tabs]="tabs" [(active)]="tab" class="mb-4" />

    @if (tab() === 'roster' || tab() === 'attendance') {
      <form class="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end" [formGroup]="range">
        <app-form-input label="Dari tanggal" type="date" formControlName="date_from" class="sm:w-48" />
        <app-form-input label="Sampai tanggal" type="date" formControlName="date_to" class="sm:w-48" />
        <div class="flex gap-2">
          <app-button variant="secondary" (click)="shiftWeek(-7)">Minggu lalu</app-button>
          <app-button variant="secondary" (click)="thisWeek()">Minggu ini</app-button>
          <app-button variant="secondary" (click)="shiftWeek(7)">Minggu depan</app-button>
        </div>
      </form>
    }

    @switch (tab()) {
      @case ('roster') {
        <app-data-table #rosterTable [columns]="rosterColumns" [loader]="loadRoster" [filters]="rosterFilters()" [extraParams]="rangeParams()" searchPlaceholder="Cari nama/NIP pegawai...">
          <div toolbar class="flex gap-2">
            <app-button *hasPermission="'shift.create'" variant="secondary" (click)="openBulk()">Buat Roster Massal</app-button>
            <app-button *hasPermission="'shift.create'" (click)="openShift(null)">Tambah Jadwal</app-button>
          </div>
          <ng-template appCell="pattern" let-row>
            <div class="min-w-0">
              <p class="truncate font-medium">{{ row.pattern?.name }}</p>
              <p class="text-xs text-slate-500">{{ row.pattern?.shift_type === 'OFF' ? 'Libur' : row.pattern?.start_time + ' - ' + row.pattern?.end_time }}</p>
            </div>
          </ng-template>
          <ng-template appCell="status" let-row><app-status-badge [status]="row.status" size="sm" /></ng-template>
          <ng-template appRowActions let-row>
            <app-button *hasPermission="'shift.update'" size="sm" variant="ghost" [disabled]="row.status === 'HADIR'" (click)="openShift(row)">Ubah</app-button>
            <app-button *hasPermission="'shift.delete'" size="sm" variant="ghost" [disabled]="row.status === 'HADIR'" (click)="removeShift(row)">Hapus</app-button>
          </ng-template>
        </app-data-table>
      }
      @case ('attendance') {
        <app-data-table #attendanceTable [columns]="attendanceColumns" [loader]="loadAttendance" [filters]="attendanceFilters" [extraParams]="rangeParams()" searchPlaceholder="Cari nama/NIP pegawai...">
          <div toolbar class="flex gap-2">
            <app-button *hasPermission="'presensi.create'" variant="secondary" (click)="openManual(null)">Presensi Manual</app-button>
            <app-button *hasPermission="'presensi.create'" (click)="openCheck()">Check-in / Check-out</app-button>
          </div>
          <ng-template appCell="status" let-row><app-status-badge [status]="row.status" size="sm" /></ng-template>
          <ng-template appCell="late_minutes" let-row>
            @if (row.late_minutes > 0) {
              <span class="font-medium text-amber-700">{{ row.late_minutes }} mnt</span>
            } @else {
              <span class="text-slate-400">-</span>
            }
          </ng-template>
          <ng-template appRowActions let-row>
            <app-button *hasPermission="'presensi.update'" size="sm" variant="ghost" (click)="openManual(row)">Koreksi</app-button>
          </ng-template>
        </app-data-table>
      }
      @case ('swap') {
        <app-data-table #swapTable [columns]="swapColumns" [loader]="loadSwaps" [filters]="swapFilters" [searchable]="false">
          <div toolbar>
            <app-button *hasPermission="['shift.create', 'shift.update']" (click)="openSwap()">Ajukan Tukar Shift</app-button>
          </div>
          <ng-template appCell="requester" let-row>
            <div class="min-w-0">
              <p class="truncate font-medium">{{ row.requester_shift?.employee?.full_name }}</p>
              <p class="truncate text-xs text-slate-500">{{ shiftLabel(row.requester_shift) }}</p>
            </div>
          </ng-template>
          <ng-template appCell="target" let-row>
            <div class="min-w-0">
              <p class="truncate font-medium">{{ row.target_shift?.employee?.full_name }}</p>
              <p class="truncate text-xs text-slate-500">{{ shiftLabel(row.target_shift) }}</p>
            </div>
          </ng-template>
          <ng-template appCell="status" let-row><app-status-badge [status]="row.status" size="sm" /></ng-template>
          <ng-template appRowActions let-row>
            @if (row.status === 'DIAJUKAN') {
              <app-button *hasPermission="'shift.approve'" size="sm" variant="ghost" (click)="swapAction(row, 'approve')">Setujui</app-button>
              <app-button *hasPermission="'shift.approve'" size="sm" variant="ghost" (click)="swapAction(row, 'reject')">Tolak</app-button>
              <app-button size="sm" variant="ghost" (click)="swapAction(row, 'cancel')">Batalkan</app-button>
            }
          </ng-template>
        </app-data-table>
      }
      @case ('patterns') {
        <app-data-table [columns]="patternColumns" [data]="lookup.patterns()" [paginated]="false" searchPlaceholder="Cari pola shift...">
          <div toolbar>
            <app-button *hasPermission="'shift.create'" (click)="openPattern(null)">Tambah Pola Shift</app-button>
          </div>
          <ng-template appCell="is_active" let-row><app-status-badge [status]="row.is_active" size="sm" /></ng-template>
          <ng-template appCell="is_overnight" let-row>{{ row.is_overnight ? 'Lewat tengah malam' : '-' }}</ng-template>
          <ng-template appRowActions let-row>
            <app-button *hasPermission="'shift.update'" size="sm" variant="ghost" (click)="openPattern(row)">Ubah</app-button>
            <app-button *hasPermission="'shift.delete'" size="sm" variant="ghost" (click)="removePattern(row)">Hapus</app-button>
          </ng-template>
        </app-data-table>
      }
    }

    <!-- Jadwal tunggal -->
    <app-modal [(open)]="shiftOpen" [title]="shiftEditing() ? 'Ubah Jadwal Shift' : 'Tambah Jadwal Shift'" [dismissible]="!saving()">
      <form class="grid grid-cols-1 gap-4" [formGroup]="shiftForm" (ngSubmit)="saveShift()" id="shift-form">
        <app-select-search label="Pegawai" formControlName="employee_id" [fetcher]="employeeFetcher" [selectedLabel]="shiftEditing()?.employee?.full_name" [required]="true" placeholder="Cari pegawai..." />
        <app-form-input label="Tanggal" type="date" formControlName="shift_date" [required]="true" />
        <app-select-search label="Pola shift" formControlName="shift_pattern_id" [options]="patternOptions()" [required]="true" />
        <app-select-search label="Unit / ruang tugas" formControlName="unit_id" [options]="unitOptions()" hint="Kosongkan untuk memakai unit pegawai" />
        @if (shiftEditing()) {
          <app-select-search label="Status" formControlName="status" [options]="shiftStatusOptions" [searchable]="false" [clearable]="false" />
        }
        <app-form-input label="Catatan" formControlName="notes" />
      </form>
      <ng-container footer>
        <app-button variant="secondary" [disabled]="saving()" (click)="shiftOpen.set(false)">Batal</app-button>
        <app-button type="submit" form="shift-form" [loading]="saving()">Simpan</app-button>
      </ng-container>
    </app-modal>

    <!-- Roster massal -->
    <app-modal [(open)]="bulkOpen" title="Buat Roster Massal" subtitle="Pegawai dengan STR/SIP mati, sedang cuti, atau bentrok jadwal dilewati otomatis" size="lg" [dismissible]="!saving()">
      <form class="grid grid-cols-1 gap-4 md:grid-cols-2" [formGroup]="bulkForm" (ngSubmit)="saveBulk()" id="bulk-form">
        <div class="md:col-span-2">
          <div class="flex items-end gap-2">
            <app-select-search label="Tambah pegawai" [formControl]="bulkPicker" [fetcher]="employeeFetcher" placeholder="Cari lalu pilih pegawai..." class="flex-1" (selectionChange)="addBulkEmployee($event)" />
          </div>
          <div class="mt-2 flex min-h-10 flex-wrap gap-2 rounded-lg border border-dashed border-slate-300 p-2">
            @for (e of bulkEmployees(); track e.value) {
              <span class="inline-flex items-center gap-1 rounded-full bg-primary-50 py-1 pr-1 pl-3 text-xs font-medium text-primary-800">
                {{ e.label }}
                <app-button size="sm" variant="ghost" (click)="removeBulkEmployee(e.value)">x</app-button>
              </span>
            } @empty {
              <span class="px-1 py-1 text-xs text-slate-400">Belum ada pegawai dipilih</span>
            }
          </div>
        </div>
        <app-form-input label="Dari tanggal" type="date" formControlName="date_from" [required]="true" />
        <app-form-input label="Sampai tanggal" type="date" formControlName="date_to" [required]="true" hint="Maksimal 62 hari" />
        <app-select-search label="Pola shift" formControlName="shift_pattern_id" [options]="patternOptions()" [required]="true" />
        <app-select-search label="Unit / ruang tugas" formControlName="unit_id" [options]="unitOptions()" />
        <div class="md:col-span-2">
          <p class="mb-2 text-sm font-medium text-slate-700">Hari dijadwalkan</p>
          <div class="grid grid-cols-2 gap-2 sm:grid-cols-4" formArrayName="weekdays">
            @for (c of weekdayControls.controls; track $index) {
              <app-checkbox [formControlName]="$index" [label]="weekdays[$index]" />
            }
          </div>
        </div>
      </form>
      @if (bulkResult(); as r) {
        <div class="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
          <p class="font-medium text-slate-800">{{ r.created }} jadwal dibuat, {{ r.skipped.length }} dilewati.</p>
          @if (r.skipped.length) {
            <ul class="scrollbar-thin mt-2 max-h-40 space-y-1 overflow-y-auto text-xs text-slate-600">
              @for (s of r.skipped; track $index) {
                <li>{{ employeeName(s.employee_id) }} {{ s.shift_date ? '(' + s.shift_date + ')' : '' }}: {{ s.reason }}</li>
              }
            </ul>
          }
        </div>
      }
      <ng-container footer>
        <app-button variant="secondary" [disabled]="saving()" (click)="bulkOpen.set(false)">Tutup</app-button>
        <app-button type="submit" form="bulk-form" [loading]="saving()" [disabled]="!bulkEmployees().length">Buat roster</app-button>
      </ng-container>
    </app-modal>

    <!-- Check-in / out -->
    <app-modal [(open)]="checkOpen" title="Check-in / Check-out" [dismissible]="!saving()">
      <form class="grid grid-cols-1 gap-4" [formGroup]="checkForm" id="check-form">
        <app-select-search label="Pegawai" formControlName="employee_id" [fetcher]="employeeFetcher" [required]="true" placeholder="Cari pegawai..." />
        <app-select-search label="Metode" formControlName="method" [options]="methodOptions" [searchable]="false" [clearable]="false" />
        @if (checkForm.controls.method.value === 'GPS') {
          <div class="grid grid-cols-2 gap-3">
            <app-form-input label="Latitude" type="number" formControlName="latitude" [step]="0.0000001" />
            <app-form-input label="Longitude" type="number" formControlName="longitude" [step]="0.0000001" />
          </div>
          <app-button variant="secondary" size="sm" (click)="useLocation()">Pakai lokasi perangkat ini</app-button>
        }
        <app-form-input label="ID perangkat" formControlName="device_id" />
        <app-form-input label="Catatan" formControlName="notes" />
      </form>
      <ng-container footer>
        <app-button variant="secondary" [disabled]="saving()" (click)="checkOpen.set(false)">Batal</app-button>
        <app-button variant="secondary" [loading]="saving()" (click)="submitCheck('check-out')">Check-out</app-button>
        <app-button [loading]="saving()" (click)="submitCheck('check-in')">Check-in</app-button>
      </ng-container>
    </app-modal>

    <!-- Presensi manual / koreksi -->
    <app-modal [(open)]="manualOpen" [title]="manualEditing() ? 'Koreksi Presensi' : 'Presensi Manual'" [dismissible]="!saving()">
      <form class="grid grid-cols-1 gap-4 sm:grid-cols-2" [formGroup]="manualForm" (ngSubmit)="saveManual()" id="manual-form">
        <app-select-search label="Pegawai" formControlName="employee_id" [fetcher]="employeeFetcher" [selectedLabel]="manualEditing()?.employee?.full_name" [required]="true" class="sm:col-span-2" />
        <app-form-input label="Tanggal" type="date" formControlName="attendance_date" [required]="true" />
        <app-select-search label="Status" formControlName="status" [options]="attendanceStatusOptions" [searchable]="false" [clearable]="false" />
        <app-form-input label="Jam masuk" type="datetime-local" formControlName="check_in_at" />
        <app-form-input label="Jam pulang" type="datetime-local" formControlName="check_out_at" />
        <app-form-input label="ID jadwal shift (opsional)" type="number" formControlName="employee_shift_id" hint="Isi untuk menghitung keterlambatan" />
        <app-form-input label="Alasan / keterangan" formControlName="notes" [required]="true" class="sm:col-span-2" />
      </form>
      <ng-container footer>
        <app-button variant="secondary" [disabled]="saving()" (click)="manualOpen.set(false)">Batal</app-button>
        <app-button type="submit" form="manual-form" [loading]="saving()">Simpan</app-button>
      </ng-container>
    </app-modal>

    <!-- Tukar shift -->
    <app-modal [(open)]="swapOpen" title="Ajukan Tukar Shift" subtitle="Kedua jadwal harus berstatus terjadwal dan belum lewat" [dismissible]="!saving()">
      <form class="grid grid-cols-1 gap-4" [formGroup]="swapForm" (ngSubmit)="saveSwap()" id="swap-form">
        <app-select-search label="Jadwal pemohon" formControlName="requester_shift_id" [fetcher]="shiftFetcher" [required]="true" placeholder="Cari nama pegawai..." />
        <app-select-search label="Ditukar dengan jadwal" formControlName="target_shift_id" [fetcher]="shiftFetcher" [required]="true" placeholder="Cari nama pegawai..." />
        <app-form-input label="Alasan" type="textarea" formControlName="reason" [rows]="2" />
      </form>
      <ng-container footer>
        <app-button variant="secondary" [disabled]="saving()" (click)="swapOpen.set(false)">Batal</app-button>
        <app-button type="submit" form="swap-form" [loading]="saving()">Ajukan</app-button>
      </ng-container>
    </app-modal>

    <!-- Pola shift -->
    <app-modal [(open)]="patternOpen" [title]="patternEditing() ? 'Ubah Pola Shift' : 'Tambah Pola Shift'" [dismissible]="!saving()">
      <form class="grid grid-cols-1 gap-4 sm:grid-cols-2" [formGroup]="patternForm" (ngSubmit)="savePattern()" id="pattern-form">
        <app-form-input label="Kode" formControlName="code" [required]="true" />
        <app-form-input label="Nama" formControlName="name" [required]="true" />
        <app-select-search label="Jenis" formControlName="shift_type" [options]="shiftTypeOptions" [searchable]="false" [clearable]="false" class="sm:col-span-2" />
        <app-form-input label="Jam mulai" type="time" formControlName="start_time" [required]="true" />
        <app-form-input label="Jam selesai" type="time" formControlName="end_time" [required]="true" hint="Lebih kecil dari jam mulai = lewat tengah malam" />
        <app-checkbox formControlName="is_active" label="Aktif" variant="switch" class="sm:col-span-2" />
      </form>
      <ng-container footer>
        <app-button variant="secondary" [disabled]="saving()" (click)="patternOpen.set(false)">Batal</app-button>
        <app-button type="submit" form="pattern-form" [loading]="saving()">Simpan</app-button>
      </ng-container>
    </app-modal>
  `,
})
export class ShiftPage implements OnInit {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  protected readonly lookup = inject(HrisLookupService);

  private readonly rosterTable = viewChild<AppDataTableComponent<Shift>>('rosterTable');
  private readonly attendanceTable = viewChild<AppDataTableComponent<Attendance>>('attendanceTable');
  private readonly swapTable = viewChild<AppDataTableComponent<ShiftSwap>>('swapTable');

  protected readonly tabs: TabItem[] = [
    { key: 'roster', label: 'Roster Shift' },
    { key: 'attendance', label: 'Presensi' },
    { key: 'swap', label: 'Tukar Shift' },
    { key: 'patterns', label: 'Pola Shift' },
  ];
  protected readonly tab = signal('roster');
  protected readonly weekdays = WEEKDAYS;
  protected readonly saving = signal(false);

  // ---- rentang tanggal
  protected readonly range = this.fb.nonNullable.group({ date_from: mondayOf(todayISO()), date_to: addDaysISO(mondayOf(todayISO()), 6) });
  private readonly rangeValue = toSignal(this.range.valueChanges, { initialValue: this.range.getRawValue() });
  protected readonly rangeParams = computed(() => {
    const v = this.rangeValue();
    return { date_from: v.date_from ?? '', date_to: v.date_to ?? '' };
  });

  // ---- opsi
  protected readonly unitOptions = signal<SelectOption[]>([]);
  protected readonly patternOptions = computed<SelectOption[]>(() =>
    this.lookup
      .patterns()
      .filter((p) => p.is_active)
      .map((p) => ({ value: p.id, label: p.name, description: p.shift_type === 'OFF' ? 'Libur' : `${p.start_time}-${p.end_time} (${p.work_hours} jam)` })),
  );
  protected readonly rosterFilters = computed<TableFilter[]>(() => [
    { key: 'shift_pattern_id', label: 'Pola', options: this.patternOptions().map((o) => ({ value: String(o.value), label: o.label })) },
    { key: 'status', label: 'Status', options: ['TERJADWAL', 'HADIR', 'ABSEN', 'CUTI', 'DIBATALKAN'].map((s) => ({ value: s, label: s })) },
    { key: 'unit_id', label: 'Unit', options: this.unitOptions().map((o) => ({ value: String(o.value), label: o.label })) },
  ]);
  protected readonly attendanceFilters: TableFilter[] = [
    { key: 'status', label: 'Status', options: ['HADIR', 'TERLAMBAT', 'ALPA', 'IZIN', 'SAKIT', 'CUTI', 'DINAS_LUAR'].map((s) => ({ value: s, label: s })) },
  ];
  protected readonly swapFilters: TableFilter[] = [
    { key: 'status', label: 'Status', options: ['DIAJUKAN', 'DISETUJUI', 'DITOLAK', 'DIBATALKAN'].map((s) => ({ value: s, label: s })) },
  ];
  protected readonly shiftStatusOptions: SelectOption[] = ['TERJADWAL', 'ABSEN', 'CUTI', 'DIBATALKAN'].map((s) => ({ value: s, label: s }));
  protected readonly methodOptions: SelectOption[] = ['BIOMETRIK', 'RFID', 'GPS', 'MANUAL'].map((s) => ({ value: s, label: s }));
  protected readonly attendanceStatusOptions: SelectOption[] = ['HADIR', 'TERLAMBAT', 'ALPA', 'IZIN', 'SAKIT', 'CUTI', 'DINAS_LUAR'].map((s) => ({ value: s, label: s.replace('_', ' ') }));
  protected readonly shiftTypeOptions: SelectOption[] = SHIFT_TYPES;

  // ---- kolom
  protected readonly rosterColumns: TableColumn<Shift>[] = [
    { key: 'shift_date', label: 'Tanggal', type: 'date', width: '130px' },
    { key: 'employee.full_name', label: 'Pegawai', width: 'minmax(200px,1.5fr)' },
    { key: 'employee.profession', label: 'Profesi', width: 'minmax(140px,1fr)', value: (r) => r.employee?.profession.replace(/_/g, ' ') },
    { key: 'pattern', label: 'Shift', width: 'minmax(170px,1fr)' },
    { key: 'unit.name', label: 'Unit', width: 'minmax(150px,1fr)' },
    { key: 'status', label: 'Status', width: '130px' },
  ];
  protected readonly attendanceColumns: TableColumn<Attendance>[] = [
    { key: 'attendance_date', label: 'Tanggal', type: 'date', width: '130px' },
    { key: 'employee.full_name', label: 'Pegawai', width: 'minmax(200px,1.5fr)' },
    { key: 'shift_name', label: 'Shift', width: 'minmax(130px,1fr)' },
    { key: 'check_in_at', label: 'Masuk', width: '90px', value: (r) => (r.check_in_at ? timeFmt.format(new Date(r.check_in_at)) : '-') },
    { key: 'check_out_at', label: 'Pulang', width: '90px', value: (r) => (r.check_out_at ? timeFmt.format(new Date(r.check_out_at)) : '-') },
    { key: 'check_in_method', label: 'Metode', width: '110px' },
    { key: 'late_minutes', label: 'Terlambat', width: '110px' },
    { key: 'status', label: 'Status', width: '130px' },
  ];
  protected readonly swapColumns: TableColumn<ShiftSwap>[] = [
    { key: 'created_at', label: 'Diajukan', type: 'datetime', width: '160px' },
    { key: 'requester', label: 'Pemohon', width: 'minmax(220px,1.5fr)' },
    { key: 'target', label: 'Ditukar dengan', width: 'minmax(220px,1.5fr)' },
    { key: 'reason', label: 'Alasan', width: 'minmax(160px,1fr)' },
    { key: 'status', label: 'Status', width: '130px' },
  ];
  protected readonly patternColumns: TableColumn<ShiftPattern>[] = [
    { key: 'code', label: 'Kode', sortable: true, width: '110px' },
    { key: 'name', label: 'Nama', sortable: true, width: 'minmax(160px,1.5fr)' },
    { key: 'shift_type', label: 'Jenis', width: '140px', value: (r) => labelOf(SHIFT_TYPES, r.shift_type) },
    { key: 'start_time', label: 'Mulai', width: '90px' },
    { key: 'end_time', label: 'Selesai', width: '90px' },
    { key: 'work_hours', label: 'Jam kerja', type: 'number', width: '110px' },
    { key: 'is_overnight', label: 'Overnight', width: '170px' },
    { key: 'is_active', label: 'Status', width: '110px' },
  ];

  // ---- loader
  protected readonly loadRoster = (q: TableQuery) => this.api.getPage<Shift>('/hris/shifts', q);
  protected readonly loadAttendance = (q: TableQuery) => this.api.getPage<Attendance>('/hris/attendances', q);
  protected readonly loadSwaps = (q: TableQuery) => this.api.getPage<ShiftSwap>('/hris/shift-swaps', q);
  protected readonly employeeFetcher = this.lookup.employeeFetcher(false);
  protected readonly shiftFetcher = (q: string): Observable<SelectOption[]> =>
    this.api
      .getPage<Shift>('/hris/shifts', { page: 1, perPage: 30, search: q, filters: { status: 'TERJADWAL', date_from: todayISO(), date_to: addDaysISO(todayISO(), 60) } })
      .pipe(map((r) => r.items.map((s) => ({ value: s.id, label: `${s.employee?.full_name} - ${s.shift_date}`, description: this.shiftLabel(s) }))));

  // ---- form jadwal
  protected readonly shiftOpen = signal(false);
  protected readonly shiftEditing = signal<Shift | null>(null);
  protected readonly shiftForm = this.fb.group({
    employee_id: [null as number | null, Validators.required],
    shift_date: [todayISO(), Validators.required],
    shift_pattern_id: [null as number | null, Validators.required],
    unit_id: [null as number | null],
    status: ['TERJADWAL'],
    notes: [''],
  });

  // ---- roster massal
  protected readonly bulkOpen = signal(false);
  protected readonly bulkEmployees = signal<SelectOption[]>([]);
  protected readonly bulkResult = signal<BulkShiftResult | null>(null);
  protected readonly bulkPicker = new FormControl<number | null>(null);
  protected readonly weekdayControls = new FormArray(WEEKDAYS.map(() => new FormControl(true, { nonNullable: true })));
  protected readonly bulkForm = this.fb.group({
    date_from: [todayISO(), Validators.required],
    date_to: [addDaysISO(todayISO(), 6), Validators.required],
    shift_pattern_id: [null as number | null, Validators.required],
    unit_id: [null as number | null],
    weekdays: this.weekdayControls,
  });

  // ---- presensi
  protected readonly checkOpen = signal(false);
  protected readonly checkForm = this.fb.group({
    employee_id: [null as number | null, Validators.required],
    method: ['BIOMETRIK'],
    latitude: [null as number | null],
    longitude: [null as number | null],
    device_id: [''],
    notes: [''],
  });
  protected readonly manualOpen = signal(false);
  protected readonly manualEditing = signal<Attendance | null>(null);
  protected readonly manualForm = this.fb.group({
    employee_id: [null as number | null, Validators.required],
    attendance_date: [todayISO(), Validators.required],
    status: ['HADIR'],
    check_in_at: [''],
    check_out_at: [''],
    employee_shift_id: [null as number | null],
    notes: ['', [Validators.required, Validators.minLength(3)]],
  });

  // ---- tukar shift
  protected readonly swapOpen = signal(false);
  protected readonly swapForm = this.fb.group({
    requester_shift_id: [null as number | null, Validators.required],
    target_shift_id: [null as number | null, Validators.required],
    reason: [''],
  });

  // ---- pola
  protected readonly patternOpen = signal(false);
  protected readonly patternEditing = signal<ShiftPattern | null>(null);
  protected readonly patternForm = this.fb.nonNullable.group({
    code: ['', [Validators.required, Validators.maxLength(20)]],
    name: ['', [Validators.required, Validators.maxLength(60)]],
    shift_type: ['PAGI'],
    start_time: ['07:00', Validators.required],
    end_time: ['14:00', Validators.required],
    is_active: [true],
  });

  ngOnInit(): void {
    this.lookup.loadPatterns().subscribe();
    this.lookup.unitOptions().subscribe((o) => this.unitOptions.set(o));
  }

  protected shiftLabel(s: Shift | null): string {
    if (!s) return '-';
    const p = s.pattern;
    return `${s.shift_date} - ${p?.name ?? ''}${p && p.shift_type !== 'OFF' ? ` (${p.start_time}-${p.end_time})` : ''}`;
  }

  protected employeeName(id: number): string {
    return this.bulkEmployees().find((e) => e.value === id)?.label ?? `#${id}`;
  }

  protected thisWeek(): void {
    const m = mondayOf(todayISO());
    this.range.setValue({ date_from: m, date_to: addDaysISO(m, 6) });
  }

  protected shiftWeek(days: number): void {
    const v = this.range.getRawValue();
    this.range.setValue({ date_from: addDaysISO(v.date_from, days), date_to: addDaysISO(v.date_to, days) });
  }

  private fail(form: Parameters<typeof applyServerErrors>[0] | null, e: ApiError): void {
    this.saving.set(false);
    const rest = form ? applyServerErrors(form, e) : [];
    this.toast.error(rest.length ? rest.join('; ') : e.message);
  }

  // ---------------- jadwal tunggal
  protected openShift(s: Shift | null): void {
    this.shiftEditing.set(s);
    this.shiftForm.reset({
      employee_id: s?.employee?.id ?? null, shift_date: s?.shift_date ?? this.range.getRawValue().date_from,
      shift_pattern_id: s?.pattern?.id ?? null, unit_id: s?.unit?.id ?? null, status: s?.status ?? 'TERJADWAL', notes: s?.notes ?? '',
    });
    if (s) {
      this.shiftForm.controls.employee_id.disable();
      this.shiftForm.controls.shift_date.disable();
    } else {
      this.shiftForm.controls.employee_id.enable();
      this.shiftForm.controls.shift_date.enable();
    }
    this.shiftOpen.set(true);
  }

  protected saveShift(): void {
    if (this.shiftForm.invalid) {
      this.shiftForm.markAllAsTouched();
      return;
    }
    const v = this.shiftForm.getRawValue();
    const current = this.shiftEditing();
    const req$ = current
      ? this.api.put<Shift>(`/hris/shifts/${current.id}`, { shift_pattern_id: v.shift_pattern_id, unit_id: v.unit_id, status: v.status, notes: v.notes || null })
      : this.api.post<Shift>('/hris/shifts', { employee_id: v.employee_id, shift_date: v.shift_date, shift_pattern_id: v.shift_pattern_id, unit_id: v.unit_id, notes: v.notes || null });
    this.saving.set(true);
    req$.subscribe({
      next: () => {
        this.saving.set(false);
        this.shiftOpen.set(false);
        this.toast.success('Jadwal shift disimpan');
        this.rosterTable()?.reload();
      },
      error: (e: ApiError) => this.fail(this.shiftForm, e),
    });
  }

  protected async removeShift(s: Shift): Promise<void> {
    const ok = await this.confirm.ask({ title: 'Hapus jadwal?', message: `${s.employee?.full_name} - ${this.shiftLabel(s)}`, variant: 'danger', confirmText: 'Hapus' });
    if (!ok) return;
    this.api.delete(`/hris/shifts/${s.id}`).subscribe({
      next: () => {
        this.toast.success('Jadwal dihapus');
        this.rosterTable()?.reload();
      },
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  // ---------------- roster massal
  protected openBulk(): void {
    this.bulkEmployees.set([]);
    this.bulkResult.set(null);
    this.bulkPicker.reset();
    const v = this.range.getRawValue();
    this.bulkForm.reset({ date_from: v.date_from, date_to: v.date_to, shift_pattern_id: null, unit_id: null, weekdays: WEEKDAYS.map(() => true) });
    this.bulkOpen.set(true);
  }

  protected addBulkEmployee(opt: SelectOption | null): void {
    if (!opt) return;
    if (!this.bulkEmployees().some((e) => e.value === opt.value)) this.bulkEmployees.update((list) => [...list, opt]);
    queueMicrotask(() => this.bulkPicker.reset());
  }

  protected removeBulkEmployee(value: string | number): void {
    this.bulkEmployees.update((list) => list.filter((e) => e.value !== value));
  }

  protected saveBulk(): void {
    if (this.bulkForm.invalid || !this.bulkEmployees().length) {
      this.bulkForm.markAllAsTouched();
      return;
    }
    const v = this.bulkForm.getRawValue();
    const weekdays = v.weekdays.map((on, i) => (on ? i + 1 : 0)).filter((d) => d > 0);
    if (!weekdays.length) {
      this.toast.warning('Pilih minimal satu hari');
      return;
    }
    this.saving.set(true);
    this.api
      .post<BulkShiftResult>('/hris/shifts/bulk', {
        employee_ids: this.bulkEmployees().map((e) => e.value), date_from: v.date_from, date_to: v.date_to,
        shift_pattern_id: v.shift_pattern_id, unit_id: v.unit_id, weekdays: weekdays.length === 7 ? [] : weekdays,
      })
      .subscribe({
        next: (r) => {
          this.saving.set(false);
          this.bulkResult.set(r);
          this.toast.success(`${r.created} jadwal dibuat${r.skipped.length ? `, ${r.skipped.length} dilewati` : ''}`);
          this.rosterTable()?.reload();
        },
        error: (e: ApiError) => this.fail(this.bulkForm, e),
      });
  }

  // ---------------- presensi
  protected openCheck(): void {
    this.checkForm.reset({ employee_id: null, method: 'BIOMETRIK', latitude: null, longitude: null, device_id: '', notes: '' });
    this.checkOpen.set(true);
  }

  protected useLocation(): void {
    if (!navigator.geolocation) {
      this.toast.warning('Perangkat tidak mendukung geolokasi');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => this.checkForm.patchValue({ latitude: +pos.coords.latitude.toFixed(7), longitude: +pos.coords.longitude.toFixed(7) }),
      () => this.toast.error('Lokasi tidak dapat dibaca. Izinkan akses lokasi di browser.'),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  protected submitCheck(kind: 'check-in' | 'check-out'): void {
    if (this.checkForm.invalid) {
      this.checkForm.markAllAsTouched();
      return;
    }
    const v = this.checkForm.getRawValue();
    this.saving.set(true);
    this.api
      .post<Attendance>(`/hris/attendances/${kind}`, {
        employee_id: v.employee_id, method: v.method, latitude: v.latitude, longitude: v.longitude, device_id: v.device_id || null, notes: v.notes || null,
      })
      .subscribe({
        next: (a) => {
          this.saving.set(false);
          this.checkOpen.set(false);
          const late = kind === 'check-in' && a.late_minutes > 0 ? ` (terlambat ${a.late_minutes} menit)` : '';
          this.toast.success(`${kind === 'check-in' ? 'Check-in' : 'Check-out'} ${a.employee?.full_name ?? ''} tercatat${late}`);
          this.attendanceTable()?.reload();
          this.rosterTable()?.reload();
        },
        error: (e: ApiError) => this.fail(this.checkForm, e),
      });
  }

  protected openManual(a: Attendance | null): void {
    const local = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '');
    this.manualEditing.set(a);
    this.manualForm.reset({
      employee_id: a?.employee?.id ?? null, attendance_date: a?.attendance_date ?? todayISO(), status: a?.status ?? 'HADIR',
      check_in_at: local(a?.check_in_at ?? null), check_out_at: local(a?.check_out_at ?? null),
      employee_shift_id: a?.employee_shift_id ?? null, notes: a?.notes ?? '',
    });
    if (a) this.manualForm.controls.employee_id.disable();
    else this.manualForm.controls.employee_id.enable();
    this.manualOpen.set(true);
  }

  protected saveManual(): void {
    if (this.manualForm.invalid) {
      this.manualForm.markAllAsTouched();
      return;
    }
    const v = this.manualForm.getRawValue();
    const body = {
      employee_id: v.employee_id, attendance_date: v.attendance_date, status: v.status, check_in_at: v.check_in_at || null,
      check_out_at: v.check_out_at || null, employee_shift_id: v.employee_shift_id || null, notes: v.notes,
    };
    const current = this.manualEditing();
    const req$ = current ? this.api.put<Attendance>(`/hris/attendances/${current.id}`, body) : this.api.post<Attendance>('/hris/attendances', body);
    this.saving.set(true);
    req$.subscribe({
      next: () => {
        this.saving.set(false);
        this.manualOpen.set(false);
        this.toast.success('Presensi disimpan');
        this.attendanceTable()?.reload();
      },
      error: (e: ApiError) => this.fail(this.manualForm, e),
    });
  }

  // ---------------- tukar shift
  protected openSwap(): void {
    this.swapForm.reset({ requester_shift_id: null, target_shift_id: null, reason: '' });
    this.swapOpen.set(true);
  }

  protected saveSwap(): void {
    if (this.swapForm.invalid) {
      this.swapForm.markAllAsTouched();
      return;
    }
    const v = this.swapForm.getRawValue();
    this.saving.set(true);
    this.api.post<ShiftSwap>('/hris/shift-swaps', { requester_shift_id: v.requester_shift_id, target_shift_id: v.target_shift_id, reason: v.reason || null }).subscribe({
      next: () => {
        this.saving.set(false);
        this.swapOpen.set(false);
        this.toast.success('Permohonan tukar shift diajukan');
        this.swapTable()?.reload();
      },
      error: (e: ApiError) => this.fail(this.swapForm, e),
    });
  }

  protected async swapAction(s: ShiftSwap, action: 'approve' | 'reject' | 'cancel'): Promise<void> {
    const text = { approve: 'Setujui', reject: 'Tolak', cancel: 'Batalkan' }[action];
    const ok = await this.confirm.ask({
      title: `${text} tukar shift?`,
      message: `${s.requester_shift?.employee?.full_name} (${this.shiftLabel(s.requester_shift)})\n<-> ${s.target_shift?.employee?.full_name} (${this.shiftLabel(s.target_shift)})`,
      variant: action === 'approve' ? 'primary' : 'warning',
      confirmText: text,
    });
    if (!ok) return;
    this.api.post<ShiftSwap>(`/hris/shift-swaps/${s.id}/${action}`).subscribe({
      next: () => {
        this.toast.success(`Permohonan ${action === 'approve' ? 'disetujui; jadwal sudah ditukar' : action === 'reject' ? 'ditolak' : 'dibatalkan'}`);
        this.swapTable()?.reload();
      },
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  // ---------------- pola shift
  protected openPattern(p: ShiftPattern | null): void {
    this.patternEditing.set(p);
    this.patternForm.reset({
      code: p?.code ?? '', name: p?.name ?? '', shift_type: p?.shift_type ?? 'PAGI',
      start_time: p?.start_time ?? '07:00', end_time: p?.end_time ?? '14:00', is_active: p?.is_active ?? true,
    });
    this.patternOpen.set(true);
  }

  protected savePattern(): void {
    if (this.patternForm.invalid) {
      this.patternForm.markAllAsTouched();
      return;
    }
    const v = this.patternForm.getRawValue();
    const current = this.patternEditing();
    const req$ = current ? this.api.put<ShiftPattern>(`/hris/shift-patterns/${current.id}`, v) : this.api.post<ShiftPattern>('/hris/shift-patterns', v);
    this.saving.set(true);
    req$.subscribe({
      next: () => {
        this.saving.set(false);
        this.patternOpen.set(false);
        this.toast.success('Pola shift disimpan');
        this.lookup.loadPatterns().subscribe();
      },
      error: (e: ApiError) => this.fail(this.patternForm, e),
    });
  }

  protected async removePattern(p: ShiftPattern): Promise<void> {
    const ok = await this.confirm.ask({ title: 'Hapus pola shift?', message: `${p.code} - ${p.name}`, variant: 'danger', confirmText: 'Hapus' });
    if (!ok) return;
    this.api.delete(`/hris/shift-patterns/${p.id}`).subscribe({
      next: () => {
        this.toast.success('Pola shift dihapus');
        this.lookup.loadPatterns().subscribe();
      },
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }
}
