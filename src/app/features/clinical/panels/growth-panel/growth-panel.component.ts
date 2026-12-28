import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';

import { ApiError } from '../../../../core/models/api.models';
import { ApiService } from '../../../../core/services/api.service';
import { ToastService } from '../../../../core/services/toast.service';
import { AppButtonComponent, AppFormInputComponent, AppLineChartComponent, AppSelectSearchComponent, AppTabsComponent, ChartSeries, TabItem, applyServerErrors } from '../../../../shared';
import { GrowthRow, fmtDate, nn, num, todayLocal } from '../../clinical.models';

/** Pengukuran antropometri anak + kurva pertumbuhan (BB/U, TB/U, LK/U) dan z-score WHO/CDC. */
@Component({
  selector: 'app-growth-panel',
  imports: [ReactiveFormsModule, AppButtonComponent, AppFormInputComponent, AppSelectSearchComponent, AppLineChartComponent, AppTabsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './growth-panel.component.html',
  styleUrls: ['../panel-common.css', './growth-panel.component.css'],
})
export class GrowthPanelComponent {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  readonly registrationId = input.required<number>();
  readonly readonly = input(false);
  readonly summary = output<string>();

  protected readonly rows = signal<GrowthRow[]>([]);
  protected readonly saving = signal(false);
  protected readonly chart = signal('weight');
  protected readonly tabs: TabItem[] = [
    { key: 'weight', label: 'BB/Umur' },
    { key: 'height', label: 'TB-PB/Umur' },
    { key: 'head', label: 'Lingkar kepala' },
    { key: 'z', label: 'Z-score' },
  ];
  protected readonly standards = [
    { value: 'WHO', label: 'WHO (0-5 tahun)' },
    { value: 'CDC', label: 'CDC (2-20 tahun)' },
  ];
  protected readonly fmtDate = fmtDate;
  protected readonly num = num;

  protected readonly form = this.fb.group({
    measured_at: this.fb.control<string | null>(todayLocal()),
    weight_kg: this.fb.control<number | null>(null),
    length_height_cm: this.fb.control<number | null>(null),
    head_circumference_cm: this.fb.control<number | null>(null),
    z_weight_for_age: this.fb.control<number | null>(null),
    z_height_for_age: this.fb.control<number | null>(null),
    z_weight_for_height: this.fb.control<number | null>(null),
    reference_standard: this.fb.control<string | null>('WHO'),
  });

  private readonly sorted = computed(() => [...this.rows()].sort((a, b) => (num(a.age_months) ?? 0) - (num(b.age_months) ?? 0)));
  protected readonly labels = computed(() => this.sorted().map((r) => `${(num(r.age_months) ?? 0).toFixed(1)} bl`));
  protected readonly series = computed<ChartSeries[]>(() => {
    const s = this.sorted();
    switch (this.chart()) {
      case 'height':
        return [{ label: 'TB/PB (cm)', color: '#2563eb', values: s.map((r) => num(r.length_height_cm)) }];
      case 'head':
        return [{ label: 'Lingkar kepala (cm)', color: '#7c3aed', values: s.map((r) => num(r.head_circumference_cm)) }];
      case 'z':
        return [
          { label: 'BB/U', color: '#0d9488', values: s.map((r) => num(r.z_weight_for_age)) },
          { label: 'TB/U', color: '#2563eb', values: s.map((r) => num(r.z_height_for_age)) },
          { label: 'BB/TB', color: '#dc2626', values: s.map((r) => num(r.z_weight_for_height)) },
          { label: '+2 SD', color: '#94a3b8', values: s.map(() => 2), dashed: true },
          { label: '-2 SD', color: '#94a3b8', values: s.map(() => -2), dashed: true },
          { label: '-3 SD', color: '#f87171', values: s.map(() => -3), dashed: true },
        ];
      default:
        return [{ label: 'Berat (kg)', color: '#0d9488', values: s.map((r) => num(r.weight_kg)) }];
    }
  });

  constructor() {
    effect(() => {
      const id = this.registrationId();
      untracked(() => this.load(id));
    });
  }

  private load(id: number): void {
    this.api.get<GrowthRow[]>(`/emr/registrations/${id}/growth`).subscribe((r) => this.setRows(r ?? []));
  }

  private setRows(rows: GrowthRow[]): void {
    this.rows.set(rows);
    const last = [...rows].sort((a, b) => b.measured_at.localeCompare(a.measured_at))[0];
    this.summary.emit(last ? `${fmtDate(last.measured_at)}: BB ${num(last.weight_kg) ?? '-'} kg, TB ${num(last.length_height_cm) ?? '-'} cm${last.nutrition_status ? ' - ' + last.nutrition_status : ''}` : '');
  }

  protected save(): void {
    const v = this.form.getRawValue();
    if (v.weight_kg === null && v.length_height_cm === null && v.head_circumference_cm === null) {
      this.toast.warning('Isi minimal berat, tinggi/panjang, atau lingkar kepala');
      return;
    }
    const body = {
      measured_at: v.measured_at,
      weight_kg: nn(v.weight_kg),
      length_height_cm: nn(v.length_height_cm),
      head_circumference_cm: nn(v.head_circumference_cm),
      z_weight_for_age: nn(v.z_weight_for_age),
      z_height_for_age: nn(v.z_height_for_age),
      z_weight_for_height: nn(v.z_weight_for_height),
      reference_standard: v.reference_standard,
    };
    this.saving.set(true);
    this.api.post<GrowthRow[]>(`/emr/registrations/${this.registrationId()}/growth`, body).subscribe({
      next: (r) => {
        this.saving.set(false);
        this.setRows(r ?? []);
        this.form.reset({ measured_at: todayLocal(), reference_standard: v.reference_standard });
        this.toast.success('Pengukuran tersimpan');
      },
      error: (e: ApiError) => {
        this.saving.set(false);
        applyServerErrors(this.form, e).forEach((m) => this.toast.error(m));
        if (!Object.keys(e.fields).length) this.toast.error(e.message);
      },
    });
  }
}
