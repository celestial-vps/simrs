import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { ApiError } from '../../../../core/models/api.models';
import { ApiService } from '../../../../core/services/api.service';
import { ConfirmService } from '../../../../core/services/confirm.service';
import { ToastService } from '../../../../core/services/toast.service';
import {
  AppButtonComponent,
  AppCheckboxComponent,
  AppFormInputComponent,
  AppModalComponent,
  AppSelectSearchComponent,
  AppStatusBadgeComponent,
  SelectOption,
  applyServerErrors,
} from '../../../../shared';
import { AttachmentRow, FLAG_CLASS, LabOrderDetail, LabOrderRow, RadOrderDetail, RadOrderRow, resultText } from '../../../support/support.models';
import { ClinicalLookupService } from '../../clinical-lookup.service';
import { LabTest, PREGNANCY_OPTS, PRIORITY_OPTS, RadExam, fmtDateTime, nn, nz } from '../../clinical.models';

/** Order penunjang dari workspace klinis: laboratorium (multi-pemeriksaan) dan radiologi (skrining kontras/kehamilan). */
@Component({
  selector: 'app-orders-panel',
  imports: [ReactiveFormsModule, AppButtonComponent, AppCheckboxComponent, AppFormInputComponent, AppModalComponent, AppSelectSearchComponent, AppStatusBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './orders-panel.component.html',
  styleUrls: ['../panel-common.css', './orders-panel.component.css'],
})
export class OrdersPanelComponent {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly lookup = inject(ClinicalLookupService);

  readonly registrationId = input.required<number>();
  readonly gender = input<string>('L');
  readonly readonly = input(false);

  protected readonly fmt = fmtDateTime;
  protected readonly resultText = resultText;
  protected readonly flagClass = FLAG_CLASS;
  protected readonly priorityOptions = PRIORITY_OPTS;
  protected readonly pregnancyOptions = PREGNANCY_OPTS;

  // ---------------------------------------------------------------- lab
  protected readonly tests = signal<LabTest[]>([]);
  protected readonly testSearch = signal('');
  protected readonly selectedTests = signal<Set<number>>(new Set());
  protected readonly labOrders = signal<LabOrderRow[]>([]);
  protected readonly labDetail = signal<LabOrderDetail | null>(null);
  protected readonly labOpen = signal(false);
  protected readonly savingLab = signal(false);
  protected readonly groupedTests = computed(() => {
    const q = this.testSearch().toLowerCase();
    const groups = new Map<string, LabTest[]>();
    for (const t of this.tests()) {
      if (q && !`${t.name} ${t.code} ${t.category ?? ''}`.toLowerCase().includes(q)) continue;
      const key = t.discipline.replace(/_/g, ' ');
      groups.set(key, [...(groups.get(key) ?? []), t]);
    }
    return [...groups.entries()].map(([name, list]) => ({ name, list }));
  });
  protected readonly labForm = this.fb.group({
    priority: this.fb.control<string | null>('ROUTINE'),
    clinical_info: this.fb.control<string | null>(null),
    fasting: this.fb.control(false, { nonNullable: true }),
  });

  // ---------------------------------------------------------------- radiologi
  protected readonly exams = signal<RadExam[]>([]);
  protected readonly examOptions = computed<SelectOption<RadExam>[]>(() =>
    this.exams().map((x) => ({ value: x.id, label: `${x.name}`, description: `${x.modality} - ${x.body_part ?? ''}${x.contrast_required ? ' - KONTRAS' : ''}`, data: x })),
  );
  protected readonly radOrders = signal<RadOrderRow[]>([]);
  protected readonly radDetail = signal<RadOrderDetail | null>(null);
  protected readonly radAttachments = signal<AttachmentRow[]>([]);
  protected readonly radOpen = signal(false);
  protected readonly savingRad = signal(false);
  protected readonly chosenExam = signal<RadExam | null>(null);
  protected readonly needsPregnancy = computed(() => this.gender() === 'P' && !!this.chosenExam()?.is_ionizing);
  protected readonly needsCreatinine = computed(() => !!this.chosenExam()?.contrast_required);
  protected readonly radForm = this.fb.group({
    exam_id: this.fb.control<number | null>(null, Validators.required),
    priority: this.fb.control<string | null>('ROUTINE'),
    clinical_info: this.fb.control<string | null>(null, Validators.required),
    pregnancy_status: this.fb.control<string | null>(null),
    creatinine_value: this.fb.control<number | null>(null),
    justification: this.fb.control<string | null>(null),
  });

  constructor() {
    this.lookup.labTests().subscribe((t) => this.tests.set(t ?? []));
    this.lookup.radExams().subscribe((x) => this.exams.set(x ?? []));
    effect(() => {
      const id = this.registrationId();
      untracked(() => this.load(id));
    });
  }

  private load(id: number): void {
    this.api.get<LabOrderRow[]>('/lab/orders', { registration_id: id }).subscribe((r) => this.labOrders.set(r ?? []));
    this.api.get<RadOrderRow[]>('/rad/orders', { registration_id: id }).subscribe((r) => this.radOrders.set(r ?? []));
  }

  protected isSelected(id: number): boolean {
    return this.selectedTests().has(id);
  }

  protected toggleTest(id: number): void {
    const next = new Set(this.selectedTests());
    if (next.has(id)) next.delete(id);
    else next.add(id);
    this.selectedTests.set(next);
  }

  protected orderLab(): void {
    const ids = [...this.selectedTests()];
    if (!ids.length) {
      this.toast.warning('Pilih minimal satu pemeriksaan laboratorium');
      return;
    }
    const v = this.labForm.getRawValue();
    this.savingLab.set(true);
    this.api
      .post<LabOrderDetail>('/lab/orders', { registration_id: this.registrationId(), test_ids: ids, priority: v.priority, clinical_info: nz(v.clinical_info), fasting: v.fasting })
      .subscribe({
        next: (d) => {
          this.savingLab.set(false);
          this.selectedTests.set(new Set());
          this.labForm.reset({ priority: 'ROUTINE', clinical_info: null, fasting: false });
          this.toast.success(`Order lab ${d.order_no} dikirim`);
          this.load(this.registrationId());
        },
        error: (e: ApiError) => {
          this.savingLab.set(false);
          this.toast.error(e.message);
        },
      });
  }

  protected openLab(o: LabOrderRow): void {
    this.api.get<LabOrderDetail>(`/lab/orders/${o.id}`).subscribe((d) => {
      this.labDetail.set(d);
      this.labOpen.set(true);
    });
  }

  protected async cancelLab(o: LabOrderRow): Promise<void> {
    if (!(await this.confirm.ask({ title: 'Batalkan order lab?', message: `${o.order_no}: ${o.test_names}`, variant: 'danger', confirmText: 'Batalkan' }))) return;
    this.api.post(`/lab/orders/${o.id}/cancel`, { reason: 'Dibatalkan oleh pemesan' }).subscribe({
      next: () => this.load(this.registrationId()),
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  protected onExam(opt: SelectOption | null): void {
    this.chosenExam.set((opt?.data as RadExam | undefined) ?? null);
  }

  protected orderRad(): void {
    if (this.radForm.invalid) {
      this.radForm.markAllAsTouched();
      return;
    }
    const v = this.radForm.getRawValue();
    this.savingRad.set(true);
    const body = {
      registration_id: this.registrationId(),
      exam_ids: [v.exam_id],
      priority: v.priority,
      clinical_info: v.clinical_info,
      pregnancy_status: this.needsPregnancy() ? v.pregnancy_status : null,
      creatinine_value: this.needsCreatinine() ? nn(v.creatinine_value) : null,
      justification: nz(v.justification),
    };
    this.api.post<RadOrderRow[]>('/rad/orders', body).subscribe({
      next: (rows) => {
        this.savingRad.set(false);
        this.radForm.reset({ exam_id: null, priority: 'ROUTINE', clinical_info: null, pregnancy_status: null, creatinine_value: null, justification: null });
        this.chosenExam.set(null);
        this.toast.success(`Order radiologi ${rows[0]?.accession_no ?? ''} dikirim`);
        this.load(this.registrationId());
      },
      error: (e: ApiError) => {
        this.savingRad.set(false);
        applyServerErrors(this.radForm, e).forEach((m) => this.toast.error(m));
        if (!Object.keys(e.fields).length) this.toast.error(e.message);
      },
    });
  }

  protected openRad(o: RadOrderRow): void {
    this.api.get<RadOrderDetail>(`/rad/orders/${o.id}`).subscribe((d) => {
      this.radDetail.set(d);
      this.radOpen.set(true);
    });
    this.api.get<AttachmentRow[]>('/attachments', { owner_table: 'rad_orders', owner_id: o.id }).subscribe({
      next: (a) => this.radAttachments.set(a ?? []),
      error: () => this.radAttachments.set([]),
    });
  }

  protected async cancelRad(o: RadOrderRow): Promise<void> {
    if (!(await this.confirm.ask({ title: 'Batalkan order radiologi?', message: `${o.accession_no}: ${o.exam_name}`, variant: 'danger', confirmText: 'Batalkan' }))) return;
    this.api.post(`/rad/orders/${o.id}/cancel`, { reason: 'Dibatalkan oleh pemesan' }).subscribe({
      next: () => this.load(this.registrationId()),
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  protected openViewer(url: string): void {
    window.open(url, '_blank', 'noopener');
  }

  protected openAttachment(a: AttachmentRow): void {
    this.api.getBlob(`/attachments/${a.id}/download`).subscribe((b) => window.open(URL.createObjectURL(b), '_blank', 'noopener'));
  }
}
