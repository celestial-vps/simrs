import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';

import { ApiError } from '../../../../core/models/api.models';
import { ApiService } from '../../../../core/services/api.service';
import { ConfirmService } from '../../../../core/services/confirm.service';
import { ToastService } from '../../../../core/services/toast.service';
import { AppButtonComponent, AppFormInputComponent, AppStatusBadgeComponent } from '../../../../shared';
import { EmrContext, ResumeRow, fmtDateTime, nz } from '../../clinical.models';

/** Resume medis pulang: draf, finalisasi bertanda tangan elektronik DPJP, dan cetak. */
@Component({
  selector: 'app-resume-panel',
  imports: [ReactiveFormsModule, AppButtonComponent, AppFormInputComponent, AppStatusBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './resume-panel.component.html',
  styleUrls: ['../panel-common.css', './resume-panel.component.css'],
})
export class ResumePanelComponent {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);

  readonly ctx = input.required<EmrContext>();
  readonly readonly = input(false);
  readonly finalized = output<ResumeRow>();

  protected readonly resume = signal<ResumeRow | null>(null);
  protected readonly saving = signal(false);
  protected readonly fmt = fmtDateTime;
  protected readonly locked = computed(() => this.readonly() || this.resume()?.status === 'FINAL');
  protected readonly form = this.fb.group({
    anamnesis_summary: this.fb.control<string | null>(null),
    physical_findings: this.fb.control<string | null>(null),
    supporting_results: this.fb.control<string | null>(null),
    therapy_given: this.fb.control<string | null>(null),
    hospital_course: this.fb.control<string | null>(null),
    discharge_condition: this.fb.control<string | null>(null),
    discharge_medications: this.fb.control<string | null>(null),
    follow_up_plan: this.fb.control<string | null>(null),
    patient_education: this.fb.control<string | null>(null),
  });

  constructor() {
    effect(() => {
      const id = this.ctx().registration.registration_id;
      untracked(() => this.load(id));
    });
    effect(() => {
      if (this.locked()) this.form.disable({ emitEvent: false });
      else this.form.enable({ emitEvent: false });
    });
  }

  private load(id: number): void {
    this.api.get<ResumeRow>(`/emr/registrations/${id}/resume`).subscribe((r) => {
      this.resume.set(r);
      this.form.reset({
        anamnesis_summary: r.anamnesis_summary,
        physical_findings: r.physical_findings,
        supporting_results: r.supporting_results,
        therapy_given: r.therapy_given,
        hospital_course: r.hospital_course,
        discharge_condition: r.discharge_condition,
        discharge_medications: r.discharge_medications,
        follow_up_plan: r.follow_up_plan,
        patient_education: r.patient_education,
      });
    });
  }

  protected async save(finalize: boolean): Promise<void> {
    if (finalize && !(await this.confirm.ask({ title: 'Finalisasi resume medis?', message: 'Resume akan ditandatangani elektronik dan tidak dapat diubah lagi.', confirmText: 'Finalisasi' })))
      return;
    const v = this.form.getRawValue();
    const body: Record<string, unknown> = { finalize };
    for (const [k, val] of Object.entries(v)) body[k] = nz(val);
    this.saving.set(true);
    this.api.put<ResumeRow>(`/emr/registrations/${this.ctx().registration.registration_id}/resume`, body).subscribe({
      next: (r) => {
        this.saving.set(false);
        this.resume.set(r);
        this.toast.success(finalize ? 'Resume medis difinalisasi' : 'Draf resume tersimpan');
        if (finalize) this.finalized.emit(r);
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
