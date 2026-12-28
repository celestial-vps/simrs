import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { ApiError, TableQuery } from '../../../core/models/api.models';
import { ApiService } from '../../../core/services/api.service';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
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
  TableColumn,
  TableFilter,
} from '../../../shared';
import { SupervisionRow, fmtDateTime, num, nz } from '../clinical.models';

/** Verifikasi & tanda tangan DPJP atas draf CPPT / e-Resep PPDS-Koas. */
@Component({
  selector: 'app-supervisi-ppds-page',
  imports: [
    ReactiveFormsModule,
    AppPageHeaderComponent,
    AppDataTableComponent,
    AppCellDirective,
    AppRowActionsDirective,
    AppButtonComponent,
    AppCheckboxComponent,
    AppFormInputComponent,
    AppModalComponent,
    AppSelectSearchComponent,
    AppStatusBadgeComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './supervisi-ppds.page.html',
  styleUrls: ['../../page-common.css', './supervisi-ppds.page.css'],
})
export class SupervisiPpdsPage {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  protected readonly auth = inject(AuthService);
  private readonly table = viewChild<AppDataTableComponent<SupervisionRow>>('table');

  protected readonly fmt = fmtDateTime;
  protected readonly num = num;
  protected readonly allCtl = this.fb.control(false, { nonNullable: true });
  private readonly all = signal(false);
  protected readonly params = computed<Record<string, string>>(() => ({ all: this.all() ? 'true' : '' }));
  protected readonly columns: TableColumn<SupervisionRow>[] = [
    { key: 'created_at', label: 'Diajukan', type: 'datetime', width: '150px' },
    { key: 'patient_name', label: 'Pasien', width: 'minmax(180px,1.5fr)' },
    { key: 'trainee_name', label: 'PPDS / Koas', width: 'minmax(160px,1fr)' },
    { key: 'supervisor_name', label: 'DPJP', width: 'minmax(160px,1fr)' },
    { key: 'scope', label: 'Lingkup', width: '150px' },
    { key: 'status', label: 'Status', width: '120px' },
  ];
  protected readonly filters: TableFilter[] = [
    { key: 'status', label: 'Status', options: ['MENUNGGU', 'REVISI', 'DISETUJUI', 'DITOLAK'].map((v) => ({ value: v, label: v.charAt(0) + v.slice(1).toLowerCase() })) },
  ];
  protected readonly load = (q: TableQuery) => this.api.getPage<SupervisionRow>('/emr/supervisions', q);

  protected readonly target = signal<SupervisionRow | null>(null);
  protected readonly open = signal(false);
  protected readonly saving = signal(false);
  protected readonly decisions = [
    { value: 'DISETUJUI', label: 'Setujui & tanda tangan' },
    { value: 'REVISI', label: 'Minta revisi' },
    { value: 'DITOLAK', label: 'Tolak' },
  ];
  protected readonly form = this.fb.group({
    decision: this.fb.control<string | null>('DISETUJUI', Validators.required),
    notes: this.fb.control<string | null>(null),
    assessment: this.fb.control<string | null>(null),
    plan: this.fb.control<string | null>(null),
  });

  constructor() {
    this.allCtl.valueChanges.pipe(takeUntilDestroyed()).subscribe((v) => this.all.set(v));
  }

  protected review(row: SupervisionRow): void {
    this.target.set(row);
    this.form.reset({ decision: 'DISETUJUI', notes: null, assessment: row.cppt?.assessment ?? null, plan: row.cppt?.plan ?? null });
    this.open.set(true);
  }

  protected submit(): void {
    const t = this.target();
    if (!t) return;
    const v = this.form.getRawValue();
    if (v.decision !== 'DISETUJUI' && !nz(v.notes)) {
      this.toast.warning('Catatan wajib diisi untuk revisi/penolakan');
      return;
    }
    const body: Record<string, unknown> = { decision: v.decision, notes: nz(v.notes) };
    if (t.cppt && v.decision === 'DISETUJUI') {
      if (nz(v.assessment) !== (t.cppt.assessment ?? null)) body['assessment'] = nz(v.assessment);
      if (nz(v.plan) !== (t.cppt.plan ?? null)) body['plan'] = nz(v.plan);
    }
    this.saving.set(true);
    this.api.post<SupervisionRow>(`/emr/supervisions/${t.id}/verify`, body).subscribe({
      next: () => {
        this.saving.set(false);
        this.open.set(false);
        this.toast.success(v.decision === 'DISETUJUI' ? 'Disetujui & ditandatangani' : 'Keputusan tersimpan');
        this.table()?.reload();
      },
      error: (e: ApiError) => {
        this.saving.set(false);
        this.toast.error(e.message);
      },
    });
  }
}
