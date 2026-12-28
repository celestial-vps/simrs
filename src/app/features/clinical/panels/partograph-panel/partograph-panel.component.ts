import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';

import { ApiError } from '../../../../core/models/api.models';
import { ApiService } from '../../../../core/services/api.service';
import { ToastService } from '../../../../core/services/toast.service';
import { AppButtonComponent, AppFormInputComponent, AppLineChartComponent, AppSelectSearchComponent, ChartSeries, applyServerErrors } from '../../../../shared';
import { PartographRow, fmtTime, nn, num, nowInput } from '../../clinical.models';

/** Partograf WHO: pembukaan serviks vs garis waspada (mulai 4 cm, 1 cm/jam) & garis bertindak (+4 jam), DJJ, kontraksi, TTV ibu. */
@Component({
  selector: 'app-partograph-panel',
  imports: [ReactiveFormsModule, AppButtonComponent, AppFormInputComponent, AppSelectSearchComponent, AppLineChartComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './partograph-panel.component.html',
  styleUrls: ['../panel-common.css', './partograph-panel.component.css'],
})
export class PartographPanelComponent {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  readonly registrationId = input.required<number>();
  readonly readonly = input(false);
  readonly summary = output<string>();

  protected readonly rows = signal<PartographRow[]>([]);
  protected readonly saving = signal(false);
  protected readonly fmtTime = fmtTime;
  protected readonly num = num;
  protected readonly fluids = [
    { value: 'I', label: 'U - selaput utuh' },
    { value: 'C', label: 'J - jernih' },
    { value: 'M', label: 'M - bercampur mekonium' },
    { value: 'B', label: 'D - bercampur darah' },
    { value: 'A', label: 'K - kering' },
  ];

  protected readonly form = this.fb.group({
    observed_at: this.fb.control<string | null>(nowInput()),
    fetal_heart_rate: this.fb.control<number | null>(null),
    amniotic_fluid: this.fb.control<string | null>(null),
    cervical_dilatation_cm: this.fb.control<number | null>(null),
    head_descent: this.fb.control<number | null>(null),
    contractions_per_10min: this.fb.control<number | null>(null),
    contraction_duration_sec: this.fb.control<number | null>(null),
    maternal_pulse: this.fb.control<number | null>(null),
    maternal_bp_sys: this.fb.control<number | null>(null),
    maternal_bp_dia: this.fb.control<number | null>(null),
    maternal_temp_c: this.fb.control<number | null>(null),
  });

  private readonly sorted = computed(() => [...this.rows()].sort((a, b) => a.observed_at.localeCompare(b.observed_at)));
  /** Titik awal fase aktif: observasi pertama dengan pembukaan >= 4 cm. */
  private readonly activeStart = computed(() => this.sorted().find((r) => (num(r.cervical_dilatation_cm) ?? 0) >= 4) ?? null);
  protected readonly labels = computed(() => this.sorted().map((r) => fmtTime(r.observed_at)));
  protected readonly dilatation = computed<ChartSeries[]>(() => {
    const s = this.sorted();
    const start = this.activeStart();
    const t0 = start ? new Date(start.observed_at).getTime() : null;
    const d0 = start ? (num(start.cervical_dilatation_cm) ?? 4) : null;
    const line = (offsetH: number) =>
      s.map((r) => {
        if (t0 === null || d0 === null) return null;
        const h = (new Date(r.observed_at).getTime() - t0) / 3600000 - offsetH;
        return h < 0 ? null : Math.min(10, d0 + h);
      });
    return [
      { label: 'Pembukaan (cm)', color: '#dc2626', values: s.map((r) => num(r.cervical_dilatation_cm)) },
      { label: 'Penurunan kepala (per 5)', color: '#2563eb', values: s.map((r) => r.head_descent) },
      { label: 'Garis waspada', color: '#f59e0b', values: line(0), dashed: true },
      { label: 'Garis bertindak', color: '#7f1d1d', values: line(4), dashed: true },
    ];
  });
  protected readonly fetal = computed<ChartSeries[]>(() => [
    { label: 'DJJ', color: '#0d9488', values: this.sorted().map((r) => r.fetal_heart_rate) },
    { label: 'Batas 160', color: '#94a3b8', values: this.sorted().map(() => 160), dashed: true },
    { label: 'Batas 120', color: '#94a3b8', values: this.sorted().map(() => 120), dashed: true },
  ]);
  /** Melewati garis waspada: pembukaan terakhir di bawah garis waspada. */
  protected readonly crossedAlert = computed(() => {
    const series = this.dilatation();
    const actual = series[0].values;
    const alert = series[2].values;
    const i = actual.length - 1;
    return i >= 0 && actual[i] !== null && alert[i] !== null && (actual[i] as number) < (alert[i] as number);
  });
  protected readonly crossedAction = computed(() => {
    const series = this.dilatation();
    const i = series[0].values.length - 1;
    const a = series[0].values[i];
    const act = series[3].values[i];
    return i >= 0 && a !== null && act !== null && a < act;
  });

  constructor() {
    effect(() => {
      const id = this.registrationId();
      untracked(() => this.load(id));
    });
  }

  private load(id: number): void {
    this.api.get<PartographRow[]>(`/emr/registrations/${id}/partograph`).subscribe((r) => this.setRows(r ?? []));
  }

  private setRows(rows: PartographRow[]): void {
    this.rows.set(rows);
    const last = [...rows].sort((a, b) => b.observed_at.localeCompare(a.observed_at))[0];
    this.summary.emit(last ? `${fmtTime(last.observed_at)}: pembukaan ${num(last.cervical_dilatation_cm) ?? '-'} cm, DJJ ${last.fetal_heart_rate ?? '-'}` : '');
  }

  protected save(): void {
    const v = this.form.getRawValue();
    const body: Record<string, unknown> = { observed_at: v.observed_at, amniotic_fluid: v.amniotic_fluid };
    for (const k of Object.keys(v) as (keyof typeof v)[]) if (k !== 'observed_at' && k !== 'amniotic_fluid') body[k] = nn(v[k]);
    this.saving.set(true);
    this.api.post<PartographRow[]>(`/emr/registrations/${this.registrationId()}/partograph`, body).subscribe({
      next: (r) => {
        this.saving.set(false);
        this.setRows(r ?? []);
        this.form.reset({ observed_at: nowInput() });
        this.toast.success('Observasi partograf tersimpan');
      },
      error: (e: ApiError) => {
        this.saving.set(false);
        applyServerErrors(this.form, e).forEach((m) => this.toast.error(m));
        if (!Object.keys(e.fields).length) this.toast.error(e.message);
      },
    });
  }
}
