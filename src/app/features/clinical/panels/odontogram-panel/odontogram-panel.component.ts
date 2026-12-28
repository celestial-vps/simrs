import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { ApiError } from '../../../../core/models/api.models';
import { ApiService } from '../../../../core/services/api.service';
import { ToastService } from '../../../../core/services/toast.service';
import { AppButtonComponent, AppFormInputComponent, AppModalComponent, AppSelectSearchComponent } from '../../../../shared';
import { FDI_ROWS, OdontogramRow, TOOTH_COLOR, TOOTH_CONDITIONS, TOOTH_SURFACES, nz } from '../../clinical.models';

/** Odontogram notasi FDI (gigi tetap & sulung) dengan kondisi per permukaan; riwayat melekat ke pasien. */
@Component({
  selector: 'app-odontogram-panel',
  imports: [ReactiveFormsModule, AppButtonComponent, AppFormInputComponent, AppModalComponent, AppSelectSearchComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './odontogram-panel.component.html',
  styleUrls: ['../panel-common.css', './odontogram-panel.component.css'],
})
export class OdontogramPanelComponent {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  readonly registrationId = input.required<number>();
  readonly readonly = input(false);
  /** Ringkasan untuk field odontogram pada asesmen dinamis. */
  readonly summary = output<string>();

  protected readonly rows = FDI_ROWS;
  protected readonly conditions = TOOTH_CONDITIONS;
  protected readonly surfaces = TOOTH_SURFACES;
  protected readonly entries = signal<OdontogramRow[]>([]);
  protected readonly selected = signal<number | null>(null);
  protected readonly open = signal(false);
  protected readonly saving = signal(false);
  protected readonly byTooth = computed(() => {
    const m = new Map<number, OdontogramRow[]>();
    for (const e of this.entries()) m.set(e.tooth_number, [...(m.get(e.tooth_number) ?? []), e]);
    return m;
  });
  protected readonly toothEntries = computed(() => this.byTooth().get(this.selected() ?? 0) ?? []);

  protected readonly form = this.fb.group({
    surface: this.fb.control<string | null>('WHOLE'),
    condition_code: this.fb.control<string | null>('CARIES', Validators.required),
    treatment_planned: this.fb.control<string | null>(null),
    treatment_done: this.fb.control<string | null>(null),
    notes: this.fb.control<string | null>(null),
  });

  constructor() {
    effect(() => {
      const id = this.registrationId();
      untracked(() => this.load(id));
    });
  }

  private load(id: number): void {
    this.api.get<OdontogramRow[]>(`/emr/registrations/${id}/odontogram`).subscribe((r) => this.setEntries(r ?? []));
  }

  private setEntries(rows: OdontogramRow[]): void {
    this.entries.set(rows);
    const abnormal = rows.filter((r) => r.condition_code !== 'SOUND');
    const missing = abnormal.filter((r) => r.condition_code === 'MISSING').length;
    const caries = abnormal.filter((r) => r.condition_code === 'CARIES').length;
    const filled = abnormal.filter((r) => r.condition_code === 'FILLING').length;
    this.summary.emit(rows.length ? `${new Set(abnormal.map((r) => r.tooth_number)).size} gigi bermasalah - D:${caries} M:${missing} F:${filled}` : '');
  }

  /** Kelas warna gigi dari kondisi permukaan utama (WHOLE) atau kondisi terburuk. */
  protected toothClass(n: number): string {
    const list = this.byTooth().get(n);
    if (!list?.length) return 'tooth-empty';
    const whole = list.find((e) => !e.surface || e.surface === 'WHOLE');
    return TOOTH_COLOR[(whole ?? list[0]).condition_code] ?? 'tooth-empty';
  }

  protected label(code: string): string {
    return TOOTH_CONDITIONS.find((c) => c.value === code)?.label ?? code;
  }

  protected surfaceLabel(s: string | null): string {
    return TOOTH_SURFACES.find((x) => x.value === (s ?? 'WHOLE'))?.label ?? s ?? '-';
  }

  protected pick(n: number): void {
    this.selected.set(n);
    this.form.reset({ surface: 'WHOLE', condition_code: 'CARIES' });
    this.open.set(true);
  }

  protected save(): void {
    const tooth = this.selected();
    if (!tooth || this.form.invalid) return;
    const v = this.form.getRawValue();
    this.saving.set(true);
    const body = {
      tooth_number: tooth,
      surface: v.surface === 'WHOLE' ? null : v.surface,
      condition_code: v.condition_code,
      treatment_planned: nz(v.treatment_planned),
      treatment_done: nz(v.treatment_done),
      notes: nz(v.notes),
    };
    this.api.post<OdontogramRow[]>(`/emr/registrations/${this.registrationId()}/odontogram`, body).subscribe({
      next: (r) => {
        this.saving.set(false);
        this.setEntries(r ?? []);
        this.toast.success(`Gigi ${tooth} tercatat`);
        this.form.reset({ surface: 'WHOLE', condition_code: 'CARIES' });
      },
      error: (e: ApiError) => {
        this.saving.set(false);
        this.toast.error(e.message);
      },
    });
  }
}
