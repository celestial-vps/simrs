import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { ApiError } from '../../../../core/models/api.models';
import { ApiService } from '../../../../core/services/api.service';
import { ConfirmService } from '../../../../core/services/confirm.service';
import { ToastService } from '../../../../core/services/toast.service';
import { AppButtonComponent, AppCheckboxComponent, AppFormInputComponent, AppSelectSearchComponent, AppStatusBadgeComponent, applyServerErrors } from '../../../../shared';
import { ClinicalLookupService } from '../../clinical-lookup.service';
import { CASE_TYPES, DIAGNOSIS_TYPES, DiagnosisRow, ProcedureRow, fmtDateTime, nn, num, nz } from '../../clinical.models';

/** Diagnosis ICD-10 (primer/sekunder) dan tindakan ICD-9-CM satu kunjungan. */
@Component({
  selector: 'app-diagnosis-panel',
  imports: [ReactiveFormsModule, AppButtonComponent, AppSelectSearchComponent, AppFormInputComponent, AppCheckboxComponent, AppStatusBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './diagnosis-panel.component.html',
  styleUrls: ['../panel-common.css', './diagnosis-panel.component.css'],
})
export class DiagnosisPanelComponent {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  protected readonly lookup = inject(ClinicalLookupService);

  readonly registrationId = input.required<number>();
  readonly readonly = input(false);
  /** Tampilkan bagian tindakan ICD-9-CM. */
  readonly withProcedures = input(true);
  readonly changed = output<DiagnosisRow[]>();

  protected readonly diagnoses = signal<DiagnosisRow[]>([]);
  protected readonly procedures = signal<ProcedureRow[]>([]);
  protected readonly savingDx = signal(false);
  protected readonly savingPx = signal(false);
  protected readonly dxTypes = DIAGNOSIS_TYPES;
  protected readonly caseTypes = CASE_TYPES;
  protected readonly fmt = fmtDateTime;
  protected readonly num = num;

  protected readonly dxForm = this.fb.group({
    icd10_id: this.fb.control<number | null>(null, Validators.required),
    diagnosis_type: this.fb.control<string | null>('PRIMER', Validators.required),
    case_type: this.fb.control<string | null>('BARU'),
    notes: this.fb.control<string | null>(null),
  });

  protected readonly pxForm = this.fb.group({
    icd9cm_id: this.fb.control<number | null>(null, Validators.required),
    quantity: this.fb.control<number | null>(1),
    is_cito: this.fb.control(false, { nonNullable: true }),
    findings: this.fb.control<string | null>(null),
    notes: this.fb.control<string | null>(null),
  });

  constructor() {
    effect(() => {
      const id = this.registrationId();
      untracked(() => this.load(id));
    });
  }

  private load(id: number): void {
    this.api.get<DiagnosisRow[]>(`/emr/registrations/${id}/diagnoses`).subscribe((r) => {
      this.diagnoses.set(r ?? []);
      if ((r ?? []).some((d) => d.diagnosis_type === 'PRIMER')) this.dxForm.controls.diagnosis_type.setValue('SEKUNDER');
    });
    if (this.withProcedures()) this.api.get<ProcedureRow[]>(`/emr/registrations/${id}/procedures`).subscribe((r) => this.procedures.set(r ?? []));
  }

  protected addDiagnosis(): void {
    if (this.dxForm.invalid) {
      this.dxForm.markAllAsTouched();
      return;
    }
    const v = this.dxForm.getRawValue();
    this.savingDx.set(true);
    this.api.post<DiagnosisRow[]>(`/emr/registrations/${this.registrationId()}/diagnoses`, { ...v, notes: nz(v.notes) }).subscribe({
      next: (rows) => {
        this.savingDx.set(false);
        this.diagnoses.set(rows ?? []);
        this.dxForm.reset({ icd10_id: null, diagnosis_type: 'SEKUNDER', case_type: 'BARU', notes: null });
        this.changed.emit(rows ?? []);
      },
      error: (e: ApiError) => {
        this.savingDx.set(false);
        applyServerErrors(this.dxForm, e).forEach((m) => this.toast.error(m));
        if (!Object.keys(e.fields).length) this.toast.error(e.message);
      },
    });
  }

  protected async removeDiagnosis(d: DiagnosisRow): Promise<void> {
    if (!(await this.confirm.ask({ title: 'Hapus diagnosis?', message: `${d.code} ${d.name}`, variant: 'danger', confirmText: 'Hapus' }))) return;
    this.api.delete(`/emr/registrations/${this.registrationId()}/diagnoses/${d.id}`).subscribe({
      next: () => {
        const rest = this.diagnoses().filter((x) => x.id !== d.id);
        this.diagnoses.set(rest);
        this.changed.emit(rest);
      },
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  protected addProcedure(): void {
    if (this.pxForm.invalid) {
      this.pxForm.markAllAsTouched();
      return;
    }
    const v = this.pxForm.getRawValue();
    this.savingPx.set(true);
    const body = { icd9cm_id: v.icd9cm_id, quantity: nn(v.quantity) ?? 1, is_cito: v.is_cito, findings: nz(v.findings), notes: nz(v.notes) };
    this.api.post<ProcedureRow[]>(`/emr/registrations/${this.registrationId()}/procedures`, body).subscribe({
      next: (rows) => {
        this.savingPx.set(false);
        this.procedures.set(rows ?? []);
        this.pxForm.reset({ icd9cm_id: null, quantity: 1, is_cito: false, findings: null, notes: null });
      },
      error: (e: ApiError) => {
        this.savingPx.set(false);
        applyServerErrors(this.pxForm, e).forEach((m) => this.toast.error(m));
        if (!Object.keys(e.fields).length) this.toast.error(e.message);
      },
    });
  }

  protected async cancelProcedure(p: ProcedureRow): Promise<void> {
    if (!(await this.confirm.ask({ title: 'Batalkan tindakan?', message: `${p.code ?? ''} ${p.name ?? ''}`, variant: 'danger', confirmText: 'Batalkan' }))) return;
    this.api.post(`/emr/registrations/${this.registrationId()}/procedures/${p.id}/cancel`).subscribe({
      next: () => this.load(this.registrationId()),
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }
}
