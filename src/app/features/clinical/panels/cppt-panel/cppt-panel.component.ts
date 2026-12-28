import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';

import { ApiError } from '../../../../core/models/api.models';
import { ApiService } from '../../../../core/services/api.service';
import { ToastService } from '../../../../core/services/toast.service';
import { AppButtonComponent, AppCheckboxComponent, AppFormInputComponent, AppSelectSearchComponent, AppStatusBadgeComponent, SelectOption } from '../../../../shared';
import { CPPT_TYPES, CpptRow, EmrContext, fmtDateTime, nz } from '../../clinical.models';

/** CPPT terintegrasi (SOAP) lintas profesi; PPDS/Koas tersimpan draf hingga diverifikasi DPJP. */
@Component({
  selector: 'app-cppt-panel',
  imports: [ReactiveFormsModule, AppButtonComponent, AppFormInputComponent, AppSelectSearchComponent, AppCheckboxComponent, AppStatusBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './cppt-panel.component.html',
  styleUrl: './cppt-panel.component.css',
})
export class CpptPanelComponent {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  readonly ctx = input.required<EmrContext>();
  /** Jenis entri yang ditawarkan (rawat jalan: CPPT/KONSUL; ranap: + VISITE/SERAH_TERIMA). */
  readonly entryTypes = input<string[]>(['CPPT', 'KONSUL']);
  readonly readonly = input(false);
  readonly changed = output<void>();

  protected readonly rows = signal<CpptRow[]>([]);
  protected readonly filter = signal('');
  protected readonly editingId = signal<number | null>(null);
  protected readonly saving = signal(false);
  protected readonly fmt = fmtDateTime;
  protected readonly typeOptions = computed<SelectOption[]>(() => CPPT_TYPES.filter((t) => this.entryTypes().includes(t.value)));
  protected readonly filterOptions = CPPT_TYPES;
  protected readonly visible = computed(() => (this.filter() ? this.rows().filter((r) => r.entry_type === this.filter()) : this.rows()));
  protected readonly filterCtl = this.fb.control<string | null>(null);

  protected readonly form = this.fb.group({
    entry_type: this.fb.control<string | null>('CPPT'),
    subjective: this.fb.control<string | null>(null),
    objective: this.fb.control<string | null>(null),
    assessment: this.fb.control<string | null>(null),
    plan: this.fb.control<string | null>(null),
    instruction: this.fb.control<string | null>(null),
    draft: this.fb.control(false, { nonNullable: true }),
  });

  constructor() {
    effect(() => {
      const id = this.ctx().registration.registration_id;
      untracked(() => this.load(id));
    });
    this.filterCtl.valueChanges.subscribe((v) => this.filter.set(v ?? ''));
  }

  private load(id: number): void {
    this.api.get<CpptRow[]>(`/emr/registrations/${id}/cppt`).subscribe((r) => this.rows.set(r ?? []));
  }

  protected isMine(r: CpptRow): boolean {
    return r.author_id === this.ctx().staff.employee_id;
  }

  protected canEdit(r: CpptRow): boolean {
    return this.isMine(r) && r.status === 'DRAFT' && !this.readonly();
  }

  protected edit(r: CpptRow): void {
    this.editingId.set(r.id);
    this.form.setValue({ entry_type: r.entry_type, subjective: r.subjective, objective: r.objective, assessment: r.assessment, plan: r.plan, instruction: r.instruction, draft: true });
  }

  protected cancelEdit(): void {
    this.editingId.set(null);
    this.form.reset({ entry_type: this.entryTypes()[0] ?? 'CPPT', draft: false });
  }

  protected save(): void {
    const v = this.form.getRawValue();
    if (![v.subjective, v.objective, v.assessment, v.plan].some((x) => nz(x))) {
      this.toast.warning('Isi minimal salah satu komponen SOAP');
      return;
    }
    const body = {
      entry_type: v.entry_type ?? 'CPPT',
      subjective: nz(v.subjective),
      objective: nz(v.objective),
      assessment: nz(v.assessment),
      plan: nz(v.plan),
      instruction: nz(v.instruction),
      draft: v.draft,
      supervisor_id: this.ctx().supervisor_id,
    };
    const id = this.editingId();
    const req = id ? this.api.put<CpptRow>(`/emr/cppt/${id}`, body) : this.api.post<CpptRow>(`/emr/registrations/${this.ctx().registration.registration_id}/cppt`, body);
    this.saving.set(true);
    req.subscribe({
      next: (row) => {
        this.saving.set(false);
        this.toast.success(row.status === 'DRAFT' ? (this.ctx().staff.is_trainee ? 'CPPT tersimpan, menunggu verifikasi DPJP' : 'Draf CPPT tersimpan') : 'CPPT ditandatangani');
        this.cancelEdit();
        this.load(this.ctx().registration.registration_id);
        this.changed.emit();
      },
      error: (e: ApiError) => {
        this.saving.set(false);
        this.toast.error(e.message);
      },
    });
  }

  protected sign(r: CpptRow): void {
    this.api.post<CpptRow>(`/emr/cppt/${r.id}/sign`).subscribe({
      next: () => {
        this.toast.success('CPPT ditandatangani');
        this.load(this.ctx().registration.registration_id);
        this.changed.emit();
      },
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }
}
