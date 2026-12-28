import { ChangeDetectionStrategy, Component, inject, input, output, signal, viewChild } from '@angular/core';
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
import { DuplicateCandidate, MergeLog, Patient } from './front-office.models';

/**
 * Pengelolaan duplikasi No. RM: kandidat hasil pemindaian, merge (No. RM sumber dilebur ke tujuan),
 * serta riwayat merge yang dapat dibatalkan.
 */
@Component({
  selector: 'app-patient-merge',
  imports: [
    ReactiveFormsModule,
    HasPermissionDirective,
    AppButtonComponent,
    AppCellDirective,
    AppDataTableComponent,
    AppFormInputComponent,
    AppModalComponent,
    AppRowActionsDirective,
    AppSelectSearchComponent,
    AppStatusBadgeComponent,
    AppTabsComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <app-tabs [tabs]="tabs" [(active)]="tab" />
      <div class="flex gap-2">
        <app-button *hasPermission="'pasien.merge'" size="sm" variant="secondary" [loading]="scanning()" (click)="scan()">Pindai duplikat</app-button>
        <app-button *hasPermission="'pasien.merge'" size="sm" (click)="openManual()">Merge manual</app-button>
      </div>
    </div>

    @if (tab() === 'candidates') {
      <app-data-table #candTable [columns]="candColumns" [loader]="loadCandidates" [filters]="candFilters" [searchable]="false" [extraParams]="{ patient_id: patientId() ? '' + patientId() : '' }" emptyText="Tidak ada kandidat duplikat">
        <ng-template appCell="patient_a" let-row>
          <div class="min-w-0 text-sm">
            <p class="truncate font-medium">{{ row.patient_a.full_name }}</p>
            <p class="truncate text-xs text-slate-500">{{ row.patient_a.medical_record_no }} - {{ row.patient_a.birth_date }} - {{ row.patient_a.nik || 'tanpa NIK' }}</p>
          </div>
        </ng-template>
        <ng-template appCell="patient_b" let-row>
          <div class="min-w-0 text-sm">
            <p class="truncate font-medium">{{ row.patient_b.full_name }}</p>
            <p class="truncate text-xs text-slate-500">{{ row.patient_b.medical_record_no }} - {{ row.patient_b.birth_date }} - {{ row.patient_b.nik || 'tanpa NIK' }}</p>
          </div>
        </ng-template>
        <ng-template appCell="similarity" let-row>
          <span class="font-semibold" [class]="row.similarity >= 90 ? 'text-red-700' : row.similarity >= 75 ? 'text-amber-700' : 'text-slate-700'">{{ row.similarity }}%</span>
          <p class="text-xs text-slate-500">{{ row.match_reason }}</p>
        </ng-template>
        <ng-template appCell="status" let-row><app-status-badge [status]="row.status" size="sm" /></ng-template>
        <ng-template appRowActions let-row>
          @if (row.status !== 'DI_MERGE') {
            <app-button *hasPermission="'pasien.merge'" size="sm" variant="ghost" (click)="openMerge(row)">Merge</app-button>
            <app-button *hasPermission="'pasien.merge'" size="sm" variant="ghost" (click)="setStatus(row, 'BUKAN_DUPLIKAT')">Bukan duplikat</app-button>
          }
        </ng-template>
      </app-data-table>
    } @else {
      <app-data-table #logTable [columns]="logColumns" [loader]="loadLogs" [searchable]="false" [extraParams]="{ patient_id: patientId() ? '' + patientId() : '' }" emptyText="Belum ada riwayat merge">
        <ng-template appCell="source" let-row>
          <span class="text-sm">{{ row.source?.medical_record_no }} - {{ row.source?.full_name }}</span>
        </ng-template>
        <ng-template appCell="target" let-row>
          <span class="text-sm font-medium">{{ row.target?.medical_record_no }} - {{ row.target?.full_name }}</span>
        </ng-template>
        <ng-template appCell="moved" let-row>
          <span class="text-xs text-slate-600">{{ movedText(row) }}</span>
        </ng-template>
        <ng-template appCell="is_reverted" let-row>
          <app-status-badge [status]="row.is_reverted ? 'BATAL' : 'SELESAI'" [label]="row.is_reverted ? 'Dibatalkan' : 'Aktif'" size="sm" />
        </ng-template>
        <ng-template appRowActions let-row>
          @if (!row.is_reverted) {
            <app-button *hasPermission="'pasien.merge'" size="sm" variant="ghost" (click)="revert(row)">Batalkan</app-button>
          }
        </ng-template>
      </app-data-table>
    }

    <app-modal [(open)]="mergeOpen" title="Merge No. RM" subtitle="Seluruh kunjungan, rekam medis, dan tagihan pasien sumber dipindahkan ke pasien tujuan" size="lg" [dismissible]="!merging()">
      <form [formGroup]="mergeForm" (ngSubmit)="merge()" id="merge-form" class="grid grid-cols-1 gap-4 md:grid-cols-2">
        <app-select-search label="Pasien sumber (dilebur)" formControlName="source_patient_id" [fetcher]="lookup.searchPatients" [resolver]="lookup.resolvePatient" [required]="true" (selectionChange)="sourceSel.set($event)" />
        <app-select-search label="Pasien tujuan (dipertahankan)" formControlName="target_patient_id" [fetcher]="lookup.searchPatients" [resolver]="lookup.resolvePatient" [required]="true" (selectionChange)="targetSel.set($event)" />
        @if (candidate()) {
          <div class="md:col-span-2">
            <app-button size="sm" variant="secondary" (click)="swap()">Tukar sumber/tujuan</app-button>
          </div>
        }
        <app-form-input label="Alasan merge" type="textarea" formControlName="reason" [rows]="2" [required]="true" class="md:col-span-2" hint="Contoh: pasien sama terdaftar dua kali (NIK identik), terverifikasi dengan KTP" />
      </form>
      <div class="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        Field kosong pada pasien tujuan dilengkapi dari pasien sumber. No. RM sumber berstatus MERGED dan tidak dapat dipakai registrasi.
        Merge dapat dibatalkan dari tab Riwayat Merge.
      </div>
      <ng-container footer>
        <app-button variant="secondary" [disabled]="merging()" (click)="mergeOpen.set(false)">Batal</app-button>
        <app-button type="submit" form="merge-form" variant="danger" [loading]="merging()">Merge</app-button>
      </ng-container>
    </app-modal>
  `,
})
export class PatientMergeComponent {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  protected readonly lookup = inject(FrontOfficeLookupService);
  private readonly candTable = viewChild<AppDataTableComponent<DuplicateCandidate>>('candTable');
  private readonly logTable = viewChild<AppDataTableComponent<MergeLog>>('logTable');

  /** Batasi tampilan ke satu pasien (opsional). */
  readonly patientId = input<number | null>(null);
  readonly merged = output<void>();

  protected readonly tabs: TabItem[] = [
    { key: 'candidates', label: 'Kandidat Duplikat' },
    { key: 'logs', label: 'Riwayat Merge' },
  ];
  protected readonly tab = signal('candidates');
  protected readonly scanning = signal(false);
  protected readonly mergeOpen = signal(false);
  protected readonly merging = signal(false);
  protected readonly candidate = signal<DuplicateCandidate | null>(null);
  protected readonly sourceSel = signal<SelectOption | null>(null);
  protected readonly targetSel = signal<SelectOption | null>(null);

  protected readonly candColumns: TableColumn<DuplicateCandidate>[] = [
    { key: 'patient_a', label: 'Pasien A', width: 'minmax(220px,1.5fr)' },
    { key: 'patient_b', label: 'Pasien B', width: 'minmax(220px,1.5fr)' },
    { key: 'similarity', label: 'Kemiripan', width: 'minmax(170px,1fr)' },
    { key: 'status', label: 'Status', width: '130px' },
  ];
  protected readonly candFilters: TableFilter[] = [
    { key: 'status', label: 'Status', options: [
      { value: 'BARU', label: 'Baru' }, { value: 'DITUNDA', label: 'Ditunda' }, { value: 'BUKAN_DUPLIKAT', label: 'Bukan duplikat' }, { value: 'DI_MERGE', label: 'Sudah merge' },
    ] },
  ];
  protected readonly logColumns: TableColumn<MergeLog>[] = [
    { key: 'merged_at', label: 'Waktu', type: 'datetime', width: '160px' },
    { key: 'source', label: 'Sumber', width: 'minmax(200px,1fr)' },
    { key: 'target', label: 'Tujuan', width: 'minmax(200px,1fr)' },
    { key: 'reason', label: 'Alasan', width: 'minmax(180px,1fr)' },
    { key: 'moved', label: 'Data dipindah', width: 'minmax(160px,1fr)' },
    { key: 'is_reverted', label: 'Status', width: '120px' },
  ];

  protected readonly mergeForm = this.fb.group({
    source_patient_id: [null as number | null, Validators.required],
    target_patient_id: [null as number | null, Validators.required],
    reason: ['', [Validators.required, Validators.minLength(5), Validators.maxLength(255)]],
  });

  protected readonly loadCandidates = (q: TableQuery) => this.api.getPage<DuplicateCandidate>('/patients/duplicates', q);
  protected readonly loadLogs = (q: TableQuery) => this.api.getPage<MergeLog>('/patients/merge-logs', q);

  protected movedText(m: MergeLog): string {
    const total = Object.values(m.moved_count).reduce((a, b) => a + b, 0);
    return total ? `${total} baris dari ${Object.keys(m.moved_count).length} tabel` : 'Tidak ada data klinis';
  }

  protected scan(): void {
    this.scanning.set(true);
    this.api.post<{ new_candidates: number }>('/patients/duplicates/scan').subscribe({
      next: (r) => {
        this.scanning.set(false);
        this.toast.success(`${r.new_candidates} kandidat duplikat baru ditemukan`);
        this.tab.set('candidates');
        this.candTable()?.reload();
      },
      error: (e: ApiError) => {
        this.scanning.set(false);
        this.toast.error(e.message);
      },
    });
  }

  protected openManual(): void {
    this.candidate.set(null);
    this.mergeForm.reset({ source_patient_id: null, target_patient_id: this.patientId(), reason: '' });
    this.mergeOpen.set(true);
  }

  /** Default: pasien yang lebih lama (No. RM lebih kecil/terdaftar lebih dulu) dipertahankan sebagai tujuan. */
  protected openMerge(c: DuplicateCandidate): void {
    this.candidate.set(c);
    const [older, newer] = c.patient_a.created_at <= c.patient_b.created_at ? [c.patient_a, c.patient_b] : [c.patient_b, c.patient_a];
    this.mergeForm.reset({ source_patient_id: newer.id, target_patient_id: older.id, reason: c.match_reason ? `Duplikat: ${c.match_reason}` : '' });
    this.mergeOpen.set(true);
  }

  protected swap(): void {
    const v = this.mergeForm.getRawValue();
    this.mergeForm.patchValue({ source_patient_id: v.target_patient_id, target_patient_id: v.source_patient_id });
  }

  protected async merge(): Promise<void> {
    if (this.mergeForm.invalid) {
      this.mergeForm.markAllAsTouched();
      return;
    }
    const v = this.mergeForm.getRawValue();
    if (v.source_patient_id === v.target_patient_id) {
      this.toast.warning('Pasien sumber dan tujuan harus berbeda');
      return;
    }
    const ok = await this.confirm.ask({
      title: 'Merge No. RM?',
      message: `${this.sourceSel()?.label ?? 'Pasien sumber'} akan dilebur ke ${this.targetSel()?.label ?? 'pasien tujuan'}.`,
      variant: 'danger',
      confirmText: 'Ya, merge',
    });
    if (!ok) return;
    this.merging.set(true);
    this.api.post<MergeLog>('/patients/merge', { ...v, candidate_id: this.candidate()?.id ?? null }).subscribe({
      next: () => {
        this.merging.set(false);
        this.mergeOpen.set(false);
        this.toast.success('No. RM berhasil di-merge');
        this.candTable()?.reload();
        this.logTable()?.reload();
        this.merged.emit();
      },
      error: (e: ApiError) => {
        this.merging.set(false);
        const rest = applyServerErrors(this.mergeForm, e);
        this.toast.error(rest.length ? rest.join('; ') : e.message);
      },
    });
  }

  protected setStatus(c: DuplicateCandidate, status: string): void {
    this.api.patch(`/patients/duplicates/${c.id}`, { status }).subscribe({
      next: () => {
        this.toast.success('Status kandidat diperbarui');
        this.candTable()?.reload();
      },
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  protected async revert(m: MergeLog): Promise<void> {
    const ok = await this.confirm.ask({
      title: 'Batalkan merge?',
      message: `Data yang dipindahkan dikembalikan ke ${m.source?.medical_record_no} dan No. RM tersebut aktif kembali.`,
      variant: 'warning',
      confirmText: 'Batalkan merge',
    });
    if (!ok) return;
    this.api.post(`/patients/merge-logs/${m.id}/revert`).subscribe({
      next: () => {
        this.toast.success('Merge dibatalkan');
        this.logTable()?.reload();
        this.merged.emit();
      },
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }
}

/** Ringkas identitas pasien untuk teks konfirmasi. */
export function patientLabel(p: Patient): string {
  return `${p.full_name} (${p.medical_record_no})`;
}
