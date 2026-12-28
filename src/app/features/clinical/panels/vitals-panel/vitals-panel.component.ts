import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';

import { ApiError } from '../../../../core/models/api.models';
import { ApiService } from '../../../../core/services/api.service';
import { ToastService } from '../../../../core/services/toast.service';
import { AppButtonComponent, AppFormInputComponent, AppLineChartComponent, ChartSeries, applyServerErrors } from '../../../../shared';
import { VitalRow, fmtDateTime, nn, num } from '../../clinical.models';

/** Input & riwayat tanda vital (skrining perawat, IGD, ranap). */
@Component({
  selector: 'app-vitals-panel',
  imports: [ReactiveFormsModule, AppButtonComponent, AppFormInputComponent, AppLineChartComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './vitals-panel.component.html',
  styleUrl: './vitals-panel.component.css',
})
export class VitalsPanelComponent {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  readonly registrationId = input.required<number>();
  readonly readonly = input(false);
  readonly saved = output<VitalRow>();

  protected readonly rows = signal<VitalRow[]>([]);
  protected readonly saving = signal(false);
  protected readonly fmt = fmtDateTime;
  protected readonly form = this.fb.group({
    systolic: this.fb.control<number | null>(null),
    diastolic: this.fb.control<number | null>(null),
    heart_rate: this.fb.control<number | null>(null),
    respiratory_rate: this.fb.control<number | null>(null),
    temperature_c: this.fb.control<number | null>(null),
    spo2: this.fb.control<number | null>(null),
    gcs_eye: this.fb.control<number | null>(null),
    gcs_verbal: this.fb.control<number | null>(null),
    gcs_motor: this.fb.control<number | null>(null),
    pain_score: this.fb.control<number | null>(null),
    weight_kg: this.fb.control<number | null>(null),
    height_cm: this.fb.control<number | null>(null),
    blood_glucose: this.fb.control<number | null>(null),
  });

  protected readonly chartLabels = computed(() => [...this.rows()].reverse().map((r) => this.fmt(r.measured_at)));
  protected readonly chartSeries = computed<ChartSeries[]>(() => {
    const list = [...this.rows()].reverse();
    return [
      { label: 'Sistolik', color: '#dc2626', values: list.map((r) => r.systolic) },
      { label: 'Diastolik', color: '#f97316', values: list.map((r) => r.diastolic) },
      { label: 'Nadi', color: '#2563eb', values: list.map((r) => r.heart_rate) },
      { label: 'SpO2', color: '#0d9488', values: list.map((r) => r.spo2) },
      { label: 'Suhu x2', color: '#7c3aed', values: list.map((r) => (num(r.temperature_c) === null ? null : (num(r.temperature_c) as number) * 2)), dashed: true },
    ];
  });

  constructor() {
    effect(() => {
      const id = this.registrationId();
      untracked(() => this.load(id));
    });
  }

  protected num = num;

  private load(id: number): void {
    this.api.get<VitalRow[]>(`/emr/registrations/${id}/vitals`).subscribe((r) => this.rows.set(r ?? []));
  }

  protected save(): void {
    const v = this.form.getRawValue();
    const body: Record<string, number | null> = {};
    let any = false;
    for (const [k, val] of Object.entries(v)) {
      body[k] = nn(val);
      if (body[k] !== null) any = true;
    }
    if (!any) {
      this.toast.warning('Isi minimal satu parameter tanda vital');
      return;
    }
    this.saving.set(true);
    this.api.post<VitalRow>(`/emr/registrations/${this.registrationId()}/vitals`, body).subscribe({
      next: (row) => {
        this.saving.set(false);
        this.form.reset();
        if (row.warnings?.length) this.toast.warning(row.warnings.join('; '), 'Peringatan tanda vital');
        else this.toast.success('Tanda vital tersimpan');
        this.load(this.registrationId());
        this.saved.emit(row);
      },
      error: (e: ApiError) => {
        this.saving.set(false);
        applyServerErrors(this.form, e).forEach((m) => this.toast.error(m));
        if (!Object.keys(e.fields).length) this.toast.error(e.message);
      },
    });
  }
}
