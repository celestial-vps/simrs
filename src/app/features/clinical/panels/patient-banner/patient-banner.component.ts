import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { ApiError } from '../../../../core/models/api.models';
import { ApiService } from '../../../../core/services/api.service';
import { ConfirmService } from '../../../../core/services/confirm.service';
import { ToastService } from '../../../../core/services/toast.service';
import { AppButtonComponent, AppFormInputComponent, AppModalComponent, AppSelectSearchComponent, AppStatusBadgeComponent, applyServerErrors } from '../../../../shared';
import { ClinicalLookupService } from '../../clinical-lookup.service';
import { ALLERGEN_TYPES, ALLERGY_SEVERITIES, AllergyRow, EmrContext, fmtDate, nz } from '../../clinical.models';

/** Identitas pasien di workspace klinis + alergi (dapat ditambah/dihapus). */
@Component({
  selector: 'app-patient-banner',
  imports: [ReactiveFormsModule, AppButtonComponent, AppModalComponent, AppFormInputComponent, AppSelectSearchComponent, AppStatusBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './patient-banner.component.html',
  styleUrl: './patient-banner.component.css',
})
export class PatientBannerComponent {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  protected readonly lookup = inject(ClinicalLookupService);

  readonly ctx = input.required<EmrContext>();
  readonly editable = input(true);
  readonly allergiesChange = output<AllergyRow[]>();

  protected readonly fmtDate = fmtDate;
  protected readonly typeOptions = ALLERGEN_TYPES;
  protected readonly severityOptions = ALLERGY_SEVERITIES;
  protected readonly open = signal(false);
  protected readonly saving = signal(false);
  protected readonly form = this.fb.group({
    allergen_type: this.fb.control<string | null>('OBAT', Validators.required),
    drug_id: this.fb.control<number | null>(null),
    allergen_name: this.fb.control<string | null>(null, [Validators.required, Validators.minLength(2)]),
    reaction: this.fb.control<string | null>(null),
    severity: this.fb.control<string | null>(null),
  });

  private get base(): string {
    return `/emr/patients/${this.ctx().registration.patient_id}/allergies`;
  }

  protected onDrug(label: string | null): void {
    if (label) this.form.controls.allergen_name.setValue(label);
  }

  protected openAdd(): void {
    this.form.reset({ allergen_type: 'OBAT', drug_id: null, allergen_name: null, reaction: null, severity: null });
    this.open.set(true);
  }

  protected save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    this.saving.set(true);
    const body = { allergen_type: v.allergen_type, drug_id: v.allergen_type === 'OBAT' ? v.drug_id : null, allergen_name: v.allergen_name, reaction: nz(v.reaction), severity: v.severity };
    this.api.post<AllergyRow>(this.base, body).subscribe({
      next: () => {
        this.saving.set(false);
        this.open.set(false);
        this.toast.success('Alergi tercatat');
        this.reload();
      },
      error: (e: ApiError) => {
        this.saving.set(false);
        applyServerErrors(this.form, e).forEach((m) => this.toast.error(m));
        if (!Object.keys(e.fields).length) this.toast.error(e.message);
      },
    });
  }

  protected async remove(a: AllergyRow): Promise<void> {
    if (!(await this.confirm.ask({ title: 'Hapus alergi?', message: `${a.allergen_name} akan dihapus dari daftar alergi pasien.`, variant: 'danger', confirmText: 'Hapus' }))) return;
    this.api.delete(`${this.base}/${a.id}`).subscribe({
      next: () => this.reload(),
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  private reload(): void {
    this.api.get<AllergyRow[]>(this.base).subscribe((rows) => this.allergiesChange.emit(rows ?? []));
  }
}
