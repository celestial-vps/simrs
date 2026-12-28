import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, map } from 'rxjs';

import { HasPermissionDirective } from '../../../core/directives/has-permission.directive';
import { ApiError } from '../../../core/models/api.models';
import { ApiService } from '../../../core/services/api.service';
import { ConfirmService } from '../../../core/services/confirm.service';
import { ToastService } from '../../../core/services/toast.service';
import {
  AppButtonComponent,
  AppCheckboxComponent,
  AppFormInputComponent,
  AppModalComponent,
  AppPageHeaderComponent,
  AppSelectSearchComponent,
  AppStatusBadgeComponent,
  AppTabsComponent,
  SelectOption,
  TabItem,
  applyServerErrors,
} from '../../../shared';
import { ClinicalLookupService } from '../../clinical/clinical-lookup.service';
import { fmtDateTime, fmtTime, nn, nz, todayLocal } from '../../clinical/clinical.models';
import {
  CandidateRow,
  ChecklistPhaseDef,
  ImplantRow,
  OrRoom,
  OrScheduleDetail,
  OrScheduleRow,
  RoomBoard,
  SURGERY_CLASSES,
  TEAM_ROLES,
  URGENCIES,
  nfmt,
} from '../support.models';

const STATUS_LABEL: Record<string, string> = {
  PRA_OP: 'Pra-operasi (Sign In)',
  BERLANGSUNG: 'Mulai operasi',
  RECOVERY: 'Ke ruang pulih',
  SELESAI: 'Selesai',
  DITUNDA: 'Tunda',
  BATAL: 'Batalkan',
  TERJADWAL: 'Jadwalkan ulang',
};

/** Instalasi Bedah Sentral: papan kamar operasi, penjadwalan, tim, WHO Surgical Safety Checklist, laporan operasi & pelacakan implan. */
@Component({
  selector: 'app-kamar-operasi-page',
  imports: [
    ReactiveFormsModule,
    HasPermissionDirective,
    AppPageHeaderComponent,
    AppButtonComponent,
    AppCheckboxComponent,
    AppFormInputComponent,
    AppModalComponent,
    AppSelectSearchComponent,
    AppStatusBadgeComponent,
    AppTabsComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './kamar-operasi.page.html',
  styleUrls: ['../../page-common.css', './kamar-operasi.page.css'],
})
export class KamarOperasiPage {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  protected readonly lookup = inject(ClinicalLookupService);

  protected readonly fmt = fmtDateTime;
  protected readonly fmtTime = fmtTime;
  protected readonly nfmt = nfmt;
  protected readonly statusLabel = STATUS_LABEL;
  protected readonly classes = SURGERY_CLASSES;
  protected readonly urgencies = URGENCIES;
  protected readonly roles = TEAM_ROLES;
  protected readonly answerOptions: SelectOption[] = [
    { value: 'YA', label: 'Ya' },
    { value: 'TIDAK', label: 'Tidak' },
    { value: 'NA', label: 'N/A' },
  ];

  protected readonly mainTab = signal('board');
  protected readonly mainTabs: TabItem[] = [
    { key: 'board', label: 'Papan kamar operasi' },
    { key: 'implants', label: 'Pelacakan implan' },
  ];
  protected readonly dateCtl = this.fb.control<string | null>(todayLocal());
  protected readonly board = signal<RoomBoard[]>([]);
  protected readonly rooms = signal<OrRoom[]>([]);
  protected readonly roomOptions = computed<SelectOption[]>(() => this.rooms().filter((r) => r.is_active).map((r) => ({ value: r.id, label: `${r.code} - ${r.name}` })));
  protected readonly template = signal<ChecklistPhaseDef[]>([]);
  protected readonly saving = signal(false);

  // ---------------------------------------------------------------- jadwal baru
  protected readonly createOpen = signal(false);
  protected readonly surgeons = this.lookup.staff('SURGEON', 'doctor_id');
  protected readonly anesthesiologists = this.lookup.staff('ANESTHESIOLOGIST', 'doctor_id');
  protected readonly clinicalStaff = this.lookup.staff('CLINICAL');
  protected readonly candidates = (q: string): Observable<SelectOption<CandidateRow>[]> =>
    this.api.get<CandidateRow[]>('/ok/candidates', { search: q }).pipe(
      map((l) => (l ?? []).map((c) => ({ value: c.registration_id, label: `${c.patient_name} (${c.medical_record_no})`, description: `${c.registration_no} - ${c.location ?? c.visit_type}`, data: c }))),
    );
  protected readonly createForm = this.fb.group({
    registration_id: this.fb.control<number | null>(null, Validators.required),
    operating_room_id: this.fb.control<number | null>(null, Validators.required),
    icd9cm_id: this.fb.control<number | null>(null),
    procedure_name: this.fb.control<string | null>(null, Validators.required),
    surgery_class: this.fb.control<string | null>('SEDANG', Validators.required),
    urgency: this.fb.control<string | null>('ELEKTIF', Validators.required),
    planned_start: this.fb.control<string | null>(null, Validators.required),
    planned_end: this.fb.control<string | null>(null, Validators.required),
    operator_id: this.fb.control<number | null>(null, Validators.required),
    anesthesiologist_id: this.fb.control<number | null>(null),
    pre_diagnosis: this.fb.control<string | null>(null),
  });

  // ---------------------------------------------------------------- detail
  protected readonly detail = signal<OrScheduleDetail | null>(null);
  protected readonly detailOpen = signal(false);
  protected readonly detailTab = signal('checklist');
  protected readonly detailTabs = computed<TabItem[]>(() => {
    const d = this.detail();
    return [
      { key: 'checklist', label: 'WHO Safety Checklist', badge: d ? `${d.checklist_done}/3` : null },
      { key: 'team', label: 'Tim operasi', badge: d?.team.length ?? null },
      { key: 'report', label: 'Laporan operasi', badge: d?.report?.status ?? null },
      { key: 'implant', label: 'Implan', badge: d?.implants.length || null },
    ];
  });
  protected readonly phaseForms = signal<Record<string, FormGroup>>({});
  protected readonly reasonOpen = signal(false);
  protected readonly pendingStatus = signal<string | null>(null);
  protected readonly reasonCtl = this.fb.control<string | null>(null);
  protected readonly teamForm = this.fb.group({
    employee_id: this.fb.control<number | null>(null, Validators.required),
    role_type: this.fb.control<string | null>('ASISTEN_1', Validators.required),
  });
  protected readonly reportForm = this.fb.group({
    post_diagnosis: this.fb.control<string | null>(null),
    procedure_performed: this.fb.control<string | null>(null, Validators.required),
    findings: this.fb.control<string | null>(null),
    technique: this.fb.control<string | null>(null),
    blood_loss_ml: this.fb.control<number | null>(null),
    duration_minutes: this.fb.control<number | null>(null),
    specimen_sent: this.fb.control(false, { nonNullable: true }),
    specimen_description: this.fb.control<string | null>(null),
    complications: this.fb.control<string | null>(null),
    post_op_orders: this.fb.control<string | null>(null),
  });
  protected readonly implantForm = this.fb.group({
    implant_name: this.fb.control<string | null>(null, Validators.required),
    manufacturer: this.fb.control<string | null>(null),
    brand: this.fb.control<string | null>(null),
    model_no: this.fb.control<string | null>(null),
    serial_number: this.fb.control<string | null>(null, Validators.required),
    lot_number: this.fb.control<string | null>(null),
    size_spec: this.fb.control<string | null>(null),
    expiry_date: this.fb.control<string | null>(null),
    body_site: this.fb.control<string | null>(null),
    unit_price: this.fb.control<number | null>(null),
    is_consignment: this.fb.control(false, { nonNullable: true }),
  });

  // ---------------------------------------------------------------- pelacakan implan
  protected readonly implantSearch = this.fb.control<string | null>(null);
  protected readonly implantResults = signal<ImplantRow[]>([]);

  constructor() {
    this.api.get<OrRoom[]>('/ok/rooms').subscribe((r) => this.rooms.set(r ?? []));
    this.api.get<ChecklistPhaseDef[]>('/ok/checklist-template').subscribe((t) => this.template.set(t ?? []));
    this.loadBoard();
    this.dateCtl.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.loadBoard());
  }

  protected loadBoard(): void {
    this.api.get<RoomBoard[]>('/ok/board', { date: this.dateCtl.value ?? undefined }).subscribe((b) => this.board.set(b ?? []));
  }

  private fail(e: ApiError, form?: FormGroup): void {
    this.saving.set(false);
    const left = form ? applyServerErrors(form, e) : [];
    left.forEach((m) => this.toast.error(m));
    if (!Object.keys(e.fields).length || !form) this.toast.error(e.message);
  }

  protected openCreate(room?: OrRoom): void {
    const d = this.dateCtl.value ?? todayLocal();
    this.createForm.reset({ surgery_class: 'SEDANG', urgency: 'ELEKTIF', operating_room_id: room?.id ?? null, planned_start: `${d}T08:00`, planned_end: `${d}T10:00` });
    this.createOpen.set(true);
  }

  protected create(): void {
    if (this.createForm.invalid) {
      this.createForm.markAllAsTouched();
      return;
    }
    const v = this.createForm.getRawValue();
    this.saving.set(true);
    this.api.post<OrScheduleDetail>('/ok/schedules', { ...v, pre_diagnosis: nz(v.pre_diagnosis), team: [] }).subscribe({
      next: (d) => {
        this.saving.set(false);
        this.createOpen.set(false);
        this.toast.success(`Jadwal ${d.schedule_no} dibuat`);
        this.loadBoard();
        this.showDetail(d);
      },
      error: (e: ApiError) => this.fail(e, this.createForm),
    });
  }

  protected open(s: OrScheduleRow): void {
    this.api.get<OrScheduleDetail>(`/ok/schedules/${s.id}`).subscribe({ next: (d) => this.showDetail(d), error: (e: ApiError) => this.toast.error(e.message) });
  }

  private showDetail(d: OrScheduleDetail): void {
    this.detail.set(d);
    const forms: Record<string, FormGroup> = {};
    for (const c of d.checklists) {
      const g: Record<string, FormControl<string | null>> = {};
      for (const it of c.items) g[it.key] = new FormControl<string | null>(it.value || null);
      forms[c.phase] = new FormGroup(g);
      if (c.is_complete) forms[c.phase].disable();
    }
    this.phaseForms.set(forms);
    const r = d.report;
    this.reportForm.reset({
      post_diagnosis: r?.post_diagnosis ?? null,
      procedure_performed: r?.procedure_performed ?? d.procedure_name,
      findings: r?.findings ?? null,
      technique: r?.technique ?? null,
      blood_loss_ml: r?.blood_loss_ml === null || r?.blood_loss_ml === undefined ? null : Number(r.blood_loss_ml),
      duration_minutes: r?.duration_minutes ?? null,
      specimen_sent: r?.specimen_sent ?? false,
      specimen_description: r?.specimen_description ?? null,
      complications: r?.complications ?? null,
      post_op_orders: r?.post_op_orders ?? null,
    });
    if (r?.status === 'FINAL') this.reportForm.disable();
    else this.reportForm.enable();
    if (!this.detailOpen()) this.detailTab.set('checklist');
    this.detailOpen.set(true);
  }

  private afterSave(d: OrScheduleDetail, msg: string): void {
    this.saving.set(false);
    this.toast.success(msg);
    this.showDetail(d);
    this.loadBoard();
  }

  protected phaseTitle(phase: string): string {
    return this.template().find((t) => t.phase === phase)?.title ?? phase;
  }

  protected phaseDesc(phase: string): string {
    return this.template().find((t) => t.phase === phase)?.description ?? '';
  }

  protected allowNA(phase: string, key: string): boolean {
    return !!this.template().find((t) => t.phase === phase)?.items.find((i) => i.key === key)?.allow_na;
  }

  protected optionsFor(phase: string, key: string): SelectOption[] {
    return this.allowNA(phase, key) ? this.answerOptions : this.answerOptions.slice(0, 2);
  }

  protected saveChecklist(phase: string, complete: boolean): void {
    const d = this.detail();
    const form = this.phaseForms()[phase];
    if (!d || !form) return;
    const answers: Record<string, string> = {};
    for (const [k, v] of Object.entries(form.getRawValue() as Record<string, string | null>)) answers[k] = v ?? '';
    this.saving.set(true);
    this.api.put<OrScheduleDetail>(`/ok/schedules/${d.id}/checklists/${phase}`, { answers, notes: {}, complete }).subscribe({
      next: (r) => this.afterSave(r, complete ? `${this.phaseTitle(phase)} lengkap & dikunci` : 'Checklist tersimpan'),
      error: (e: ApiError) => {
        this.saving.set(false);
        this.toast.error(e.message);
        const fields = Object.keys(e.fields ?? {}).map((k) => k.replace('answers.', ''));
        for (const k of fields) form.get(k)?.setErrors({ server: 'Wajib YA' });
        form.markAllAsTouched();
      },
    });
  }

  protected async changeStatus(status: string): Promise<void> {
    if (status === 'DITUNDA' || status === 'BATAL') {
      this.pendingStatus.set(status);
      this.reasonCtl.reset();
      this.reasonOpen.set(true);
      return;
    }
    if (!(await this.confirm.ask({ title: STATUS_LABEL[status] ?? status, message: `Ubah status operasi menjadi ${status.replace('_', ' ')}?`, confirmText: 'Ya' }))) return;
    this.postStatus(status, null);
  }

  protected confirmReason(): void {
    const s = this.pendingStatus();
    if (!s) return;
    if (!nz(this.reasonCtl.value)) {
      this.toast.warning('Alasan wajib diisi');
      return;
    }
    this.reasonOpen.set(false);
    this.postStatus(s, nz(this.reasonCtl.value));
  }

  private postStatus(status: string, reason: string | null): void {
    const d = this.detail();
    if (!d) return;
    this.saving.set(true);
    this.api.post<OrScheduleDetail>(`/ok/schedules/${d.id}/status`, { status, reason }).subscribe({
      next: (r) => this.afterSave(r, `Status: ${status.replace('_', ' ')}`),
      error: (e: ApiError) => this.fail(e),
    });
  }

  protected addTeam(): void {
    const d = this.detail();
    if (!d || this.teamForm.invalid) {
      this.teamForm.markAllAsTouched();
      return;
    }
    const v = this.teamForm.getRawValue();
    const team = [...d.team.map((t) => ({ employee_id: t.employee_id, role_type: t.role_type })), { employee_id: v.employee_id as number, role_type: v.role_type as string }];
    this.putTeam(team);
  }

  protected removeTeam(id: number): void {
    const d = this.detail();
    if (!d) return;
    this.putTeam(d.team.filter((t) => t.id !== id).map((t) => ({ employee_id: t.employee_id, role_type: t.role_type })));
  }

  private putTeam(team: { employee_id: number; role_type: string }[]): void {
    const d = this.detail();
    if (!d) return;
    this.saving.set(true);
    this.api.put<OrScheduleDetail>(`/ok/schedules/${d.id}/team`, { team }).subscribe({
      next: (r) => {
        this.teamForm.reset({ role_type: 'ASISTEN_1' });
        this.afterSave(r, 'Tim diperbarui');
      },
      error: (e: ApiError) => this.fail(e),
    });
  }

  protected saveReport(): void {
    const d = this.detail();
    if (!d || this.reportForm.invalid) {
      this.reportForm.markAllAsTouched();
      return;
    }
    const v = this.reportForm.getRawValue();
    const body = {
      post_diagnosis: nz(v.post_diagnosis),
      procedure_performed: v.procedure_performed,
      findings: nz(v.findings),
      technique: nz(v.technique),
      blood_loss_ml: nn(v.blood_loss_ml),
      duration_minutes: nn(v.duration_minutes),
      specimen_sent: v.specimen_sent,
      specimen_description: nz(v.specimen_description),
      complications: nz(v.complications),
      post_op_orders: nz(v.post_op_orders),
    };
    this.saving.set(true);
    this.api.put<OrScheduleDetail>(`/ok/schedules/${d.id}/report`, body).subscribe({
      next: (r) => this.afterSave(r, 'Draf laporan tersimpan'),
      error: (e: ApiError) => this.fail(e, this.reportForm),
    });
  }

  protected async signReport(): Promise<void> {
    const d = this.detail();
    if (!d) return;
    if (!(await this.confirm.ask({ title: 'Tanda tangani laporan operasi?', message: 'Laporan menjadi FINAL dan tidak dapat diubah.', confirmText: 'Tanda tangan' }))) return;
    this.saving.set(true);
    this.api.post<OrScheduleDetail>(`/ok/schedules/${d.id}/report/sign`).subscribe({
      next: (r) => this.afterSave(r, 'Laporan operasi ditandatangani'),
      error: (e: ApiError) => this.fail(e),
    });
  }

  protected addImplant(): void {
    const d = this.detail();
    if (!d || this.implantForm.invalid) {
      this.implantForm.markAllAsTouched();
      return;
    }
    const v = this.implantForm.getRawValue();
    const body: Record<string, unknown> = { implant_name: v.implant_name, serial_number: v.serial_number, is_consignment: v.is_consignment, unit_price: nn(v.unit_price) };
    for (const k of ['manufacturer', 'brand', 'model_no', 'lot_number', 'size_spec', 'expiry_date', 'body_site'] as const) body[k] = nz(v[k]);
    this.saving.set(true);
    this.api.post<OrScheduleDetail>(`/ok/schedules/${d.id}/implants`, body).subscribe({
      next: (r) => {
        this.implantForm.reset({ is_consignment: false });
        this.afterSave(r, 'Implan tercatat');
      },
      error: (e: ApiError) => this.fail(e, this.implantForm),
    });
  }

  protected explant(i: ImplantRow): void {
    this.api.post(`/ok/implants/${i.id}/explant`).subscribe({
      next: () => {
        const d = this.detail();
        if (d) this.open(d);
        if (this.implantResults().length) this.searchImplants();
      },
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  protected async deleteImplant(i: ImplantRow): Promise<void> {
    if (!(await this.confirm.ask({ title: 'Hapus catatan implan?', message: `${i.implant_name} SN ${i.serial_number}`, variant: 'danger', confirmText: 'Hapus' }))) return;
    this.api.delete(`/ok/implants/${i.id}`).subscribe({
      next: () => {
        const d = this.detail();
        if (d) this.open(d);
      },
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  protected searchImplants(): void {
    const q = (this.implantSearch.value ?? '').trim();
    if (q.length < 2) {
      this.toast.warning('Masukkan minimal 2 karakter');
      return;
    }
    this.api.get<ImplantRow[]>('/ok/implants', { search: q }).subscribe({ next: (r) => this.implantResults.set(r ?? []), error: (e: ApiError) => this.toast.error(e.message) });
  }
}
