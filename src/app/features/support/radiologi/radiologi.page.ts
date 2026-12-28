import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { HasPermissionDirective } from '../../../core/directives/has-permission.directive';
import { ApiError } from '../../../core/models/api.models';
import { ApiService } from '../../../core/services/api.service';
import { ConfirmService } from '../../../core/services/confirm.service';
import { ToastService } from '../../../core/services/toast.service';
import {
  AppButtonComponent,
  AppCellDirective,
  AppCheckboxComponent,
  AppDataTableComponent,
  AppFileUploaderComponent,
  AppFormInputComponent,
  AppModalComponent,
  AppPageHeaderComponent,
  AppRowActionsDirective,
  AppSelectSearchComponent,
  AppStatusBadgeComponent,
  TableColumn,
} from '../../../shared';
import { ageOf, fmtDateTime, nn, nowInput, nz, todayLocal } from '../../clinical/clinical.models';
import { AttachmentRow, MODALITIES, RAD_STATUSES, RadOrderDetail, RadOrderRow, nfmt } from '../support.models';

/** Radiologi (RIS): worklist modalitas, penjadwalan worklist DICOM, studi PACS + viewer, ekspertise bertanda tangan & addendum. */
@Component({
  selector: 'app-radiologi-page',
  imports: [
    ReactiveFormsModule,
    HasPermissionDirective,
    AppPageHeaderComponent,
    AppButtonComponent,
    AppCheckboxComponent,
    AppDataTableComponent,
    AppCellDirective,
    AppRowActionsDirective,
    AppFileUploaderComponent,
    AppFormInputComponent,
    AppModalComponent,
    AppSelectSearchComponent,
    AppStatusBadgeComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './radiologi.page.html',
  styleUrls: ['../../page-common.css', './radiologi.page.css'],
})
export class RadiologiPage {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);

  protected readonly fmt = fmtDateTime;
  protected readonly ageOf = ageOf;
  protected readonly nfmt = nfmt;
  protected readonly statusOptions = RAD_STATUSES;
  protected readonly modalityOptions = MODALITIES;

  protected readonly statusCtl = this.fb.control<string | null>(null);
  protected readonly modalityCtl = this.fb.control<string | null>(null);
  protected readonly dateCtl = this.fb.control<string | null>(todayLocal());
  protected readonly activeCtl = this.fb.control(true, { nonNullable: true });
  protected readonly orders = signal<RadOrderRow[]>([]);
  protected readonly columns: TableColumn<RadOrderRow>[] = [
    { key: 'accession_no', label: 'Aksesi', width: '140px' },
    { key: 'patient_name', label: 'Pasien', width: 'minmax(180px,1.5fr)' },
    { key: 'exam_name', label: 'Pemeriksaan', width: 'minmax(200px,1.5fr)' },
    { key: 'priority', label: 'Prioritas', width: '100px' },
    { key: 'scheduled_at', label: 'Jadwal', type: 'datetime', width: '150px' },
    { key: 'status', label: 'Status', width: '150px' },
  ];

  protected readonly detail = signal<RadOrderDetail | null>(null);
  protected readonly open = signal(false);
  protected readonly saving = signal(false);
  protected readonly attachments = signal<AttachmentRow[]>([]);
  protected readonly can = (a: string) => computed(() => this.detail()?.next_actions.includes(a) ?? false);
  protected readonly canSchedule = this.can('SCHEDULE');
  protected readonly canStart = this.can('START');
  protected readonly canPerform = this.can('PERFORM');
  protected readonly canReport = this.can('REPORT');
  protected readonly canSign = this.can('SIGN');
  protected readonly canAddendum = this.can('ADDENDUM');
  protected readonly canCancel = this.can('CANCEL');

  protected readonly scheduleForm = this.fb.group({
    scheduled_at: this.fb.control<string | null>(nowInput(30), Validators.required),
    modality_aet: this.fb.control<string | null>(null),
  });
  protected readonly performForm = this.fb.group({
    study_instance_uid: this.fb.control<string | null>(null),
    series_count: this.fb.control<number | null>(1),
    image_count: this.fb.control<number | null>(1),
    pacs_viewer_url: this.fb.control<string | null>(null),
    dose_dlp_mgycm: this.fb.control<number | null>(null),
  });
  protected readonly reportForm = this.fb.group({
    findings: this.fb.control<string | null>(null, Validators.required),
    impression: this.fb.control<string | null>(null, Validators.required),
    recommendation: this.fb.control<string | null>(null),
    is_critical: this.fb.control(false, { nonNullable: true }),
  });
  protected readonly addendumCtl = this.fb.control<string | null>(null);
  protected readonly cancelCtl = this.fb.control<string | null>(null);

  constructor() {
    this.load();
    for (const c of [this.statusCtl, this.modalityCtl, this.dateCtl]) c.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.load());
    this.activeCtl.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.load());
  }

  protected load(): void {
    const active = this.activeCtl.value;
    this.api
      .get<RadOrderRow[]>('/rad/orders', {
        status: this.statusCtl.value ?? undefined,
        modality: this.modalityCtl.value ?? undefined,
        date: active ? undefined : (this.dateCtl.value ?? undefined),
        active: active || undefined,
      })
      .subscribe((r) => this.orders.set(r ?? []));
  }

  protected openOrder(o: { id: number }): void {
    this.api.get<RadOrderDetail>(`/rad/orders/${o.id}`).subscribe({ next: (d) => this.show(d), error: (e: ApiError) => this.toast.error(e.message) });
    this.loadAttachments(o.id);
  }

  private loadAttachments(id: number): void {
    this.api.get<AttachmentRow[]>('/attachments', { owner_table: 'rad_orders', owner_id: id }).subscribe({ next: (a) => this.attachments.set(a ?? []), error: () => this.attachments.set([]) });
  }

  private show(d: RadOrderDetail): void {
    this.detail.set(d);
    const r = d.report;
    this.reportForm.reset({ findings: r?.findings ?? null, impression: r?.impression ?? null, recommendation: r?.recommendation ?? null, is_critical: r?.is_critical ?? false });
    this.scheduleForm.reset({ scheduled_at: d.scheduled_at ? d.scheduled_at.slice(0, 16) : nowInput(30), modality_aet: d.modality_aet });
    this.performForm.reset({ series_count: 1, image_count: 1 });
    this.addendumCtl.reset();
    this.cancelCtl.reset();
    this.open.set(true);
  }

  private done(d: RadOrderDetail, msg: string): void {
    this.saving.set(false);
    this.toast.success(msg);
    this.show(d);
    this.load();
  }

  private fail(e: ApiError): void {
    this.saving.set(false);
    this.toast.error(e.message);
  }

  private post(path: string, body: unknown, msg: string): void {
    const d = this.detail();
    if (!d) return;
    this.saving.set(true);
    this.api.post<RadOrderDetail>(`/rad/orders/${d.id}/${path}`, body).subscribe({ next: (r) => this.done(r, msg), error: (e: ApiError) => this.fail(e) });
  }

  protected schedule(): void {
    if (this.scheduleForm.invalid) return;
    const v = this.scheduleForm.getRawValue();
    this.post('schedule', { scheduled_at: v.scheduled_at, modality_aet: nz(v.modality_aet) }, 'Dijadwalkan & dikirim ke modality worklist');
  }

  protected start(): void {
    this.post('start', {}, 'Pemeriksaan dimulai');
  }

  protected perform(): void {
    const v = this.performForm.getRawValue();
    this.post(
      'perform',
      { study_instance_uid: nz(v.study_instance_uid), series_count: nn(v.series_count) ?? 0, image_count: nn(v.image_count) ?? 0, pacs_viewer_url: nz(v.pacs_viewer_url), dose_dlp_mgycm: nn(v.dose_dlp_mgycm) },
      'Studi tersimpan; menunggu ekspertise',
    );
  }

  protected saveReport(): void {
    const d = this.detail();
    if (!d || this.reportForm.invalid) {
      this.reportForm.markAllAsTouched();
      return;
    }
    const v = this.reportForm.getRawValue();
    this.saving.set(true);
    this.api.put<RadOrderDetail>(`/rad/orders/${d.id}/report`, { ...v, recommendation: nz(v.recommendation) }).subscribe({ next: (r) => this.done(r, 'Draf ekspertise tersimpan'), error: (e: ApiError) => this.fail(e) });
  }

  protected async sign(): Promise<void> {
    if (!(await this.confirm.ask({ title: 'Tanda tangani ekspertise?', message: 'Ekspertise menjadi FINAL; perubahan berikutnya hanya lewat addendum.', confirmText: 'Tanda tangan' }))) return;
    this.post('report/sign', {}, 'Ekspertise FINAL');
  }

  protected addendum(): void {
    const t = nz(this.addendumCtl.value);
    if (!t) {
      this.toast.warning('Isi addendum');
      return;
    }
    this.post('report/addendum', { text: t }, 'Addendum ditambahkan');
  }

  protected async cancel(): Promise<void> {
    const r = nz(this.cancelCtl.value);
    if (!r) {
      this.toast.warning('Isi alasan pembatalan');
      return;
    }
    if (!(await this.confirm.ask({ title: 'Batalkan order?', message: r, variant: 'danger', confirmText: 'Batalkan' }))) return;
    this.post('cancel', { reason: r }, 'Order dibatalkan');
  }

  protected openViewer(url: string): void {
    window.open(url, '_blank', 'noopener');
  }

  protected upload(files: File[]): void {
    const d = this.detail();
    if (!d || !files.length) return;
    const fd = new FormData();
    fd.append('owner_table', 'rad_orders');
    fd.append('owner_id', String(d.id));
    fd.append('category', 'KEY_IMAGE');
    fd.append('file', files[0]);
    this.api.upload<AttachmentRow>('/attachments', fd).subscribe({
      next: () => {
        this.toast.success('Key image diunggah');
        this.loadAttachments(d.id);
      },
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  protected openAttachment(a: AttachmentRow): void {
    this.api.getBlob(`/attachments/${a.id}/download`).subscribe((b) => window.open(URL.createObjectURL(b), '_blank', 'noopener'));
  }

  protected print(): void {
    window.print();
  }
}
