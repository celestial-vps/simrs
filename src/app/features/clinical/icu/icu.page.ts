import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';

import { HasPermissionDirective } from '../../../core/directives/has-permission.directive';
import { ApiError } from '../../../core/models/api.models';
import { ApiService } from '../../../core/services/api.service';
import { ConfirmService } from '../../../core/services/confirm.service';
import { ToastService } from '../../../core/services/toast.service';
import {
  AppButtonComponent,
  AppCardWidgetComponent,
  AppFormInputComponent,
  AppLineChartComponent,
  AppPageHeaderComponent,
  AppSelectSearchComponent,
  AppStatusBadgeComponent,
  AppTabsComponent,
  ChartSeries,
  SelectOption,
  TabItem,
  applyServerErrors,
} from '../../../shared';
import {
  FLUID_INTAKE,
  FLUID_OUTPUT,
  FluidSummary,
  FlowsheetRow,
  IcuPatient,
  IcuWard,
  SCORE_DEFS,
  ScoreRow,
  VENT_MODES,
  VentilatorRow,
  n,
  nfmt,
} from '../../support/support.models';
import { ageOf, fmtDateTime, fmtTime, nn, nowInput, nz, todayLocal } from '../clinical.models';

/** Flowsheet ICU/NICU/PICU: tanda vital per jam (grafik), balans cairan, ventilator & AGD, skor klinis. */
@Component({
  selector: 'app-icu-page',
  imports: [
    ReactiveFormsModule,
    HasPermissionDirective,
    AppPageHeaderComponent,
    AppCardWidgetComponent,
    AppButtonComponent,
    AppFormInputComponent,
    AppLineChartComponent,
    AppSelectSearchComponent,
    AppStatusBadgeComponent,
    AppTabsComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './icu.page.html',
  styleUrls: ['../../page-common.css', './icu.page.css'],
})
export class IcuPage {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);

  protected readonly ageOf = ageOf;
  protected readonly fmt = fmtDateTime;
  protected readonly fmtTime = fmtTime;
  protected readonly nfmt = nfmt;
  protected readonly n = n;

  protected readonly wards = signal<IcuWard[]>([]);
  protected readonly wardOptions = computed<SelectOption[]>(() => this.wards().map((w) => ({ value: w.id, label: w.name, description: `${w.occupied}/${w.total_beds} bed` })));
  protected readonly wardCtl = this.fb.control<number | null>(null);
  protected readonly patients = signal<IcuPatient[]>([]);
  protected readonly selected = signal<IcuPatient | null>(null);
  protected readonly tab = signal('flowsheet');
  protected readonly tabs: TabItem[] = [
    { key: 'flowsheet', label: 'Flowsheet per jam' },
    { key: 'fluids', label: 'Balans cairan' },
    { key: 'vent', label: 'Ventilator & AGD' },
    { key: 'scores', label: 'Skor klinis' },
  ];
  protected readonly saving = signal(false);

  // ---------------------------------------------------------------- flowsheet
  protected readonly flows = signal<FlowsheetRow[]>([]);
  protected readonly flowLabels = computed(() => this.flows().map((f) => fmtTime(f.recorded_at)));
  protected readonly hemoSeries = computed<ChartSeries[]>(() => [
    { label: 'Sistolik', color: '#dc2626', values: this.flows().map((f) => f.systolic) },
    { label: 'Diastolik', color: '#f97316', values: this.flows().map((f) => f.diastolic) },
    { label: 'MAP', color: '#7c3aed', values: this.flows().map((f) => f.map_mmhg), dashed: true },
    { label: 'Nadi', color: '#2563eb', values: this.flows().map((f) => f.heart_rate) },
  ]);
  protected readonly respSeries = computed<ChartSeries[]>(() => [
    { label: 'SpO2', color: '#0d9488', values: this.flows().map((f) => f.spo2) },
    { label: 'Napas', color: '#0891b2', values: this.flows().map((f) => f.respiratory_rate) },
    { label: 'Suhu', color: '#be123c', values: this.flows().map((f) => n(f.temperature_c)) },
  ]);
  protected readonly flowForm = this.fb.group({
    recorded_at: this.fb.control<string | null>(nowInput()),
    heart_rate: this.fb.control<number | null>(null),
    systolic: this.fb.control<number | null>(null),
    diastolic: this.fb.control<number | null>(null),
    respiratory_rate: this.fb.control<number | null>(null),
    spo2: this.fb.control<number | null>(null),
    temperature_c: this.fb.control<number | null>(null),
    cvp_cmh2o: this.fb.control<number | null>(null),
    gcs_total: this.fb.control<number | null>(null),
    rass_score: this.fb.control<number | null>(null),
    pain_score: this.fb.control<number | null>(null),
    inotrope_drug: this.fb.control<string | null>(null),
    inotrope_dose: this.fb.control<string | null>(null),
    nursing_notes: this.fb.control<string | null>(null),
  });

  // ---------------------------------------------------------------- cairan
  protected readonly fluids = signal<FluidSummary | null>(null);
  protected readonly fluidDate = this.fb.control<string | null>(todayLocal());
  protected readonly fluidForm = this.fb.group({
    recorded_at: this.fb.control<string | null>(nowInput()),
    direction: this.fb.control<string | null>('INTAKE', Validators.required),
    fluid_type: this.fb.control<string | null>('INFUS', Validators.required),
    description: this.fb.control<string | null>(null),
    volume_ml: this.fb.control<number | null>(null, [Validators.required, Validators.min(1)]),
  });
  protected readonly directionOptions: SelectOption[] = [
    { value: 'INTAKE', label: 'Intake (masuk)' },
    { value: 'OUTPUT', label: 'Output (keluar)' },
  ];
  protected readonly fluidTypes = signal<SelectOption[]>(FLUID_INTAKE);
  protected readonly oliguria = computed(() => {
    const r = n(this.fluids()?.urine_ml_kg_h_6h ?? null);
    return r !== null && r < 0.5;
  });

  // ---------------------------------------------------------------- ventilator
  protected readonly vents = signal<VentilatorRow[]>([]);
  protected readonly ventModes = VENT_MODES;
  protected readonly ventForm = this.fb.group({
    recorded_at: this.fb.control<string | null>(nowInput()),
    mode: this.fb.control<string | null>('SIMV', Validators.required),
    fio2_pct: this.fb.control<number | null>(null),
    peep_cmh2o: this.fb.control<number | null>(null),
    tidal_volume_ml: this.fb.control<number | null>(null),
    rr_set: this.fb.control<number | null>(null),
    rr_total: this.fb.control<number | null>(null),
    pressure_support: this.fb.control<number | null>(null),
    peak_pressure: this.fb.control<number | null>(null),
    plateau_pressure: this.fb.control<number | null>(null),
    minute_volume: this.fb.control<number | null>(null),
    ett_size: this.fb.control<string | null>(null),
    ett_depth_cm: this.fb.control<number | null>(null),
    cuff_pressure: this.fb.control<number | null>(null),
    abg_ph: this.fb.control<number | null>(null),
    abg_pco2: this.fb.control<number | null>(null),
    abg_po2: this.fb.control<number | null>(null),
    abg_hco3: this.fb.control<number | null>(null),
    abg_be: this.fb.control<number | null>(null),
  });

  // ---------------------------------------------------------------- skor
  protected readonly scores = signal<ScoreRow[]>([]);
  protected readonly scoreTypes: SelectOption[] = Object.entries(SCORE_DEFS).map(([k, v]) => ({ value: k, label: v.label }));
  protected readonly scoreTypeCtl = this.fb.control<string | null>('GCS');
  protected readonly scoreType = signal('GCS');
  protected readonly scoreDef = computed(() => SCORE_DEFS[this.scoreType()]);
  protected readonly scoreForm = signal(this.buildScoreForm('GCS'));

  constructor() {
    this.api.get<IcuWard[]>('/icu/wards').subscribe((w) => this.wards.set(w ?? []));
    this.loadPatients();
    this.wardCtl.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.loadPatients());
    this.fluidDate.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.loadFluids());
    this.fluidForm.controls.direction.valueChanges.pipe(takeUntilDestroyed()).subscribe((d) => {
      const list = d === 'OUTPUT' ? FLUID_OUTPUT : FLUID_INTAKE;
      this.fluidTypes.set(list);
      this.fluidForm.controls.fluid_type.setValue(list[0].value);
    });
    this.scoreTypeCtl.valueChanges.pipe(takeUntilDestroyed()).subscribe((t) => {
      this.scoreType.set(t ?? 'GCS');
      this.scoreForm.set(this.buildScoreForm(t ?? 'GCS'));
    });
  }

  private buildScoreForm(type: string): FormGroup<Record<string, FormControl<number | null>>> {
    const g: Record<string, FormControl<number | null>> = {};
    for (const c of SCORE_DEFS[type].components) g[c.key] = new FormControl<number | null>(null, [Validators.required, Validators.min(c.min), Validators.max(c.max)]);
    return new FormGroup(g);
  }

  protected loadPatients(): void {
    this.api.get<IcuPatient[]>('/icu/patients', { ward_id: this.wardCtl.value ?? undefined }).subscribe((p) => this.patients.set(p ?? []));
  }

  protected select(p: IcuPatient): void {
    this.selected.set(p);
    this.loadAll();
  }

  private get regId(): number {
    return this.selected()?.registration_id ?? 0;
  }

  private loadAll(): void {
    this.loadFlows();
    this.loadFluids();
    this.api.get<VentilatorRow[]>(`/icu/registrations/${this.regId}/ventilator`).subscribe((v) => this.vents.set(v ?? []));
    this.api.get<ScoreRow[]>(`/icu/registrations/${this.regId}/scores`).subscribe((s) => this.scores.set(s ?? []));
  }

  private loadFlows(): void {
    this.api.get<FlowsheetRow[]>(`/icu/registrations/${this.regId}/flowsheet`).subscribe((f) => this.flows.set(f ?? []));
  }

  private loadFluids(): void {
    if (!this.regId) return;
    this.api.get<FluidSummary>(`/icu/registrations/${this.regId}/fluids`, { date: this.fluidDate.value ?? undefined }).subscribe((f) => this.fluids.set(f));
  }

  private fail(form: FormGroup, e: ApiError): void {
    this.saving.set(false);
    applyServerErrors(form, e).forEach((m) => this.toast.error(m));
    if (!Object.keys(e.fields).length) this.toast.error(e.message);
  }

  protected saveFlow(): void {
    const v = this.flowForm.getRawValue();
    const body: Record<string, unknown> = { recorded_at: v.recorded_at, nursing_notes: nz(v.nursing_notes) };
    for (const k of ['heart_rate', 'systolic', 'diastolic', 'respiratory_rate', 'spo2', 'temperature_c', 'cvp_cmh2o', 'gcs_total', 'rass_score', 'pain_score'] as const) body[k] = nn(v[k]);
    if (nz(v.inotrope_drug)) body['inotropes'] = [{ drug: nz(v.inotrope_drug), dose: nz(v.inotrope_dose) ?? '', unit: 'mcg/kg/mnt' }];
    this.saving.set(true);
    this.api.post<FlowsheetRow>(`/icu/registrations/${this.regId}/flowsheet`, body).subscribe({
      next: () => {
        this.saving.set(false);
        this.flowForm.reset({ recorded_at: nowInput() });
        this.toast.success('Flowsheet tersimpan');
        this.loadFlows();
      },
      error: (e: ApiError) => this.fail(this.flowForm, e),
    });
  }

  protected async deleteFlow(f: FlowsheetRow): Promise<void> {
    if (!(await this.confirm.ask({ title: 'Hapus baris flowsheet?', message: `Jam ${fmtTime(f.recorded_at)}`, variant: 'danger', confirmText: 'Hapus' }))) return;
    this.api.delete(`/icu/flowsheet/${f.id}`).subscribe({ next: () => this.loadFlows(), error: (e: ApiError) => this.toast.error(e.message) });
  }

  protected saveFluid(): void {
    if (this.fluidForm.invalid) {
      this.fluidForm.markAllAsTouched();
      return;
    }
    const v = this.fluidForm.getRawValue();
    this.saving.set(true);
    this.api.post<FluidSummary>(`/icu/registrations/${this.regId}/fluids`, { ...v, description: nz(v.description), volume_ml: Number(v.volume_ml) }).subscribe({
      next: (s) => {
        this.saving.set(false);
        this.fluids.set(s);
        this.fluidForm.patchValue({ recorded_at: nowInput(), volume_ml: null, description: null });
        this.toast.success('Cairan tercatat');
      },
      error: (e: ApiError) => this.fail(this.fluidForm, e),
    });
  }

  protected async deleteFluid(id: number): Promise<void> {
    if (!(await this.confirm.ask({ title: 'Hapus entri cairan?', message: 'Balans akan dihitung ulang.', variant: 'danger', confirmText: 'Hapus' }))) return;
    this.api.delete(`/icu/fluids/${id}`).subscribe({ next: () => this.loadFluids(), error: (e: ApiError) => this.toast.error(e.message) });
  }

  protected saveVent(): void {
    if (this.ventForm.invalid) {
      this.ventForm.markAllAsTouched();
      return;
    }
    const v = this.ventForm.getRawValue();
    const body: Record<string, unknown> = { recorded_at: v.recorded_at, mode: v.mode, ett_size: nz(v.ett_size) };
    for (const [k, val] of Object.entries(v)) if (!['recorded_at', 'mode', 'ett_size'].includes(k)) body[k] = nn(val);
    this.saving.set(true);
    this.api.post<VentilatorRow>(`/icu/registrations/${this.regId}/ventilator`, body).subscribe({
      next: (r) => {
        this.saving.set(false);
        if (r.alerts?.length) this.toast.warning(r.alerts.join('; '), 'Peringatan ventilator');
        else this.toast.success('Catatan ventilator tersimpan');
        this.ventForm.patchValue({ recorded_at: nowInput() });
        this.api.get<VentilatorRow[]>(`/icu/registrations/${this.regId}/ventilator`).subscribe((x) => this.vents.set(x ?? []));
      },
      error: (e: ApiError) => this.fail(this.ventForm, e),
    });
  }

  protected saveScore(): void {
    if (this.scoreForm().invalid) {
      this.scoreForm().markAllAsTouched();
      return;
    }
    const comps: Record<string, number> = {};
    for (const [k, v] of Object.entries(this.scoreForm().getRawValue())) comps[k] = Number(v);
    this.saving.set(true);
    this.api.post<ScoreRow>(`/icu/registrations/${this.regId}/scores`, { score_type: this.scoreType(), components: comps }).subscribe({
      next: (s) => {
        this.saving.set(false);
        this.toast.success(`${s.score_type} = ${nfmt(s.total_score)}: ${s.interpretation ?? ''}`);
        this.scoreForm().reset();
        this.api.get<ScoreRow[]>(`/icu/registrations/${this.regId}/scores`).subscribe((x) => this.scores.set(x ?? []));
      },
      error: (e: ApiError) => this.fail(this.scoreForm(), e),
    });
  }

  protected scoreText(s: ScoreRow): string {
    return Object.entries(s.components ?? {})
      .map(([k, v]) => `${k}:${v}`)
      .join(' ');
  }
}
