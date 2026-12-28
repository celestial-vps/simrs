import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { ApiError } from '../../../../core/models/api.models';
import { ApiService } from '../../../../core/services/api.service';
import { ToastService } from '../../../../core/services/toast.service';
import { AppButtonComponent, AppFormInputComponent, applyServerErrors } from '../../../../shared';
import { RefractionRow, nn, num, nz } from '../../clinical.models';

/** Refraksi & pemeriksaan mata (OD/OS): sferis, silinder, aksis, adisi, visus, TIO, PD; dapat dicetak sebagai resep kacamata. */
@Component({
  selector: 'app-refraction-panel',
  imports: [ReactiveFormsModule, AppButtonComponent, AppFormInputComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './refraction-panel.component.html',
  styleUrls: ['../panel-common.css', './refraction-panel.component.css'],
})
export class RefractionPanelComponent {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  readonly registrationId = input.required<number>();
  readonly patientName = input('');
  readonly readonly = input(false);
  readonly summary = output<string>();

  protected readonly saving = signal(false);
  protected readonly saved = signal<RefractionRow | null>(null);
  private readonly axis = [Validators.min(0), Validators.max(180)];
  protected readonly form = this.fb.group({
    od_sphere: this.fb.control<number | null>(null),
    od_cylinder: this.fb.control<number | null>(null),
    od_axis: this.fb.control<number | null>(null, this.axis),
    od_add: this.fb.control<number | null>(null),
    od_visus: this.fb.control<string | null>(null),
    od_iop: this.fb.control<number | null>(null),
    os_sphere: this.fb.control<number | null>(null),
    os_cylinder: this.fb.control<number | null>(null),
    os_axis: this.fb.control<number | null>(null, this.axis),
    os_add: this.fb.control<number | null>(null),
    os_visus: this.fb.control<string | null>(null),
    os_iop: this.fb.control<number | null>(null),
    pupillary_distance: this.fb.control<number | null>(null),
    colour_vision: this.fb.control<string | null>(null),
    slit_lamp_findings: this.fb.control<string | null>(null),
    fundus_findings: this.fb.control<string | null>(null),
  });

  private static readonly TEXT = new Set(['od_visus', 'os_visus', 'colour_vision', 'slit_lamp_findings', 'fundus_findings']);

  constructor() {
    effect(() => {
      const id = this.registrationId();
      untracked(() => this.load(id));
    });
    effect(() => {
      if (this.readonly()) this.form.disable({ emitEvent: false });
      else this.form.enable({ emitEvent: false });
    });
  }

  private load(id: number): void {
    this.api.get<RefractionRow | null>(`/emr/registrations/${id}/refraction`).subscribe((r) => this.apply(r));
  }

  private apply(r: RefractionRow | null): void {
    this.saved.set(r);
    if (!r) return;
    const patch: Record<string, unknown> = {};
    for (const k of Object.keys(this.form.controls)) {
      const v = (r as unknown as Record<string, unknown>)[k];
      patch[k] = RefractionPanelComponent.TEXT.has(k) ? (v ?? null) : num(v as string | number | null);
    }
    this.form.patchValue(patch);
    this.summary.emit(`OD ${r.od_visus ?? '-'} / OS ${r.os_visus ?? '-'}`);
  }

  protected fmtLens(s: unknown, c: unknown, a: unknown): string {
    const f = (v: unknown) => {
      const n = num(v as string | number | null);
      return n === null ? '' : (n > 0 ? '+' : '') + n.toFixed(2);
    };
    const sph = f(s) || 'plano';
    const cyl = f(c);
    return cyl ? `${sph} C ${cyl} x ${a ?? 0}°` : sph;
  }

  protected save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue() as Record<string, unknown>;
    const body: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v)) body[k] = RefractionPanelComponent.TEXT.has(k) ? nz(val) : nn(val);
    this.saving.set(true);
    this.api.put<RefractionRow>(`/emr/registrations/${this.registrationId()}/refraction`, body).subscribe({
      next: (r) => {
        this.saving.set(false);
        this.apply(r);
        this.toast.success('Pemeriksaan refraksi tersimpan');
      },
      error: (e: ApiError) => {
        this.saving.set(false);
        applyServerErrors(this.form, e).forEach((m) => this.toast.error(m));
        if (!Object.keys(e.fields).length) this.toast.error(e.message);
      },
    });
  }

  protected print(): void {
    window.print();
  }
}
