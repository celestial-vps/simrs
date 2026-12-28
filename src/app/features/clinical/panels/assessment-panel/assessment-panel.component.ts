import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';

import { ApiError } from '../../../../core/models/api.models';
import { ApiService } from '../../../../core/services/api.service';
import { ToastService } from '../../../../core/services/toast.service';
import { AppButtonComponent, AppDynamicFormComponent, AppStatusBadgeComponent } from '../../../../shared';
import { ClinicalLookupService } from '../../clinical-lookup.service';
import { AssessmentRow, TemplateRow, fmtDateTime } from '../../clinical.models';

/** Asesmen dinamis berbasis template JSONB; draf dapat disimpan, wajib lengkap saat finalisasi. */
@Component({
  selector: 'app-assessment-panel',
  imports: [AppDynamicFormComponent, AppButtonComponent, AppStatusBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './assessment-panel.component.html',
  styleUrl: './assessment-panel.component.css',
})
export class AssessmentPanelComponent {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  protected readonly lookup = inject(ClinicalLookupService);

  readonly registrationId = input.required<number>();
  readonly template = input<TemplateRow | null>(null);
  readonly specialtyNotes = input<Record<string, string>>({});
  readonly readonly = input(false);
  readonly saved = output<AssessmentRow>();

  protected readonly history = signal<AssessmentRow[]>([]);
  protected readonly current = computed(() => this.history().find((a) => a.template_code === this.template()?.code && a.status !== 'DIKOREKSI') ?? null);
  protected readonly editing = signal(false);
  protected readonly saving = signal(false);
  protected readonly errors = signal<string[]>([]);
  protected readonly fmt = fmtDateTime;
  protected readonly locked = computed(() => this.readonly() || (this.current()?.status === 'FINAL' && !this.editing()));
  private data: Record<string, unknown> = {};

  constructor() {
    effect(() => {
      const id = this.registrationId();
      this.template();
      untracked(() => this.load(id));
    });
  }

  private load(id: number): void {
    this.api.get<AssessmentRow[]>(`/emr/registrations/${id}/assessments`).subscribe((rows) => {
      this.history.set(rows ?? []);
      this.data = { ...(this.current()?.data ?? {}) };
      this.editing.set(false);
    });
  }

  protected onChange(v: Record<string, unknown>): void {
    this.data = v;
  }

  protected save(finalize: boolean): void {
    const tpl = this.template();
    if (!tpl) return;
    this.saving.set(true);
    this.errors.set([]);
    this.api.post<AssessmentRow>(`/emr/registrations/${this.registrationId()}/assessments`, { template_code: tpl.code, data: this.data, finalize }).subscribe({
      next: (row) => {
        this.saving.set(false);
        this.toast.success(finalize ? 'Asesmen difinalisasi' : 'Draf asesmen tersimpan');
        this.load(this.registrationId());
        this.saved.emit(row);
      },
      error: (e: ApiError) => {
        this.saving.set(false);
        const list = Object.values(e.fields ?? {});
        this.errors.set(list);
        this.toast.error(e.message);
      },
    });
  }
}
