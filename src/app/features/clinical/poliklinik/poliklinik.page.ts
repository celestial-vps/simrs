import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { HasPermissionDirective } from '../../../core/directives/has-permission.directive';
import { ApiError, TableQuery } from '../../../core/models/api.models';
import { ApiService } from '../../../core/services/api.service';
import { ToastService } from '../../../core/services/toast.service';
import {
  AppButtonComponent,
  AppCellDirective,
  AppDataTableComponent,
  AppFormInputComponent,
  AppModalComponent,
  AppPageHeaderComponent,
  AppRowActionsDirective,
  AppSelectSearchComponent,
  AppStatusBadgeComponent,
  AppTabsComponent,
  TabItem,
  TableColumn,
} from '../../../shared';
import { FrontOfficeLookupService } from '../../front-office/front-office-lookup.service';
import { AllergyRow, ConsultRow, EmrContext, WorklistItem, ageOf, fmtDateTime, todayLocal } from '../clinical.models';
import { AssessmentPanelComponent } from '../panels/assessment-panel/assessment-panel.component';
import { CpptPanelComponent } from '../panels/cppt-panel/cppt-panel.component';
import { DiagnosisPanelComponent } from '../panels/diagnosis-panel/diagnosis-panel.component';
import { GrowthPanelComponent } from '../panels/growth-panel/growth-panel.component';
import { LettersPanelComponent } from '../panels/letters-panel/letters-panel.component';
import { OdontogramPanelComponent } from '../panels/odontogram-panel/odontogram-panel.component';
import { OrdersPanelComponent } from '../panels/orders-panel/orders-panel.component';
import { PartographPanelComponent } from '../panels/partograph-panel/partograph-panel.component';
import { PatientBannerComponent } from '../panels/patient-banner/patient-banner.component';
import { RefractionPanelComponent } from '../panels/refraction-panel/refraction-panel.component';
import { RxPanelComponent } from '../panels/rx-panel/rx-panel.component';
import { VitalsPanelComponent } from '../panels/vitals-panel/vitals-panel.component';

const SPECIALTY_LABEL: Record<string, string> = { GIGI: 'Odontogram', MATA: 'Refraksi', ANAK: 'Kurva pertumbuhan', OBGYN: 'Partograf' };

/** Workspace pemeriksaan dokter semua poli: asesmen dinamis, CPPT SOAP, ICD-10/ICD-9-CM, order penunjang, e-Resep, widget spesialistik. */
@Component({
  selector: 'app-poliklinik-page',
  imports: [
    ReactiveFormsModule,
    HasPermissionDirective,
    AppPageHeaderComponent,
    AppDataTableComponent,
    AppCellDirective,
    AppRowActionsDirective,
    AppButtonComponent,
    AppFormInputComponent,
    AppModalComponent,
    AppSelectSearchComponent,
    AppStatusBadgeComponent,
    AppTabsComponent,
    PatientBannerComponent,
    VitalsPanelComponent,
    AssessmentPanelComponent,
    CpptPanelComponent,
    DiagnosisPanelComponent,
    OrdersPanelComponent,
    RxPanelComponent,
    LettersPanelComponent,
    OdontogramPanelComponent,
    RefractionPanelComponent,
    GrowthPanelComponent,
    PartographPanelComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './poliklinik.page.html',
  styleUrls: ['../../page-common.css', './poliklinik.page.css'],
})
export class PoliklinikPage {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  protected readonly fo = inject(FrontOfficeLookupService);
  private readonly table = viewChild<AppDataTableComponent<WorklistItem>>('table');

  // ---------------------------------------------------------------- worklist
  protected readonly listTab = signal('worklist');
  protected readonly listTabs = computed<TabItem[]>(() => [
    { key: 'worklist', label: 'Worklist pasien' },
    { key: 'inbox', label: 'Konsul masuk', badge: this.inbox().filter((c) => ['DIAJUKAN','DITERIMA'].includes(c.status)).length || null },
  ]);
  protected readonly dateCtl = this.fb.control<string | null>(todayLocal());
  protected readonly poliCtl = this.fb.control<number | null>(null);
  protected readonly doctorCtl = this.fb.control<number | null>(null);
  private readonly date = signal(todayLocal());
  private readonly poli = signal<number | null>(null);
  private readonly doctor = signal<number | null>(null);
  protected readonly doctorFetcher = this.fo.doctorFetcher(() => this.poli());
  protected readonly params = computed<Record<string, string>>(() => ({
    mode: 'DOKTER',
    date: this.date(),
    polyclinic_id: this.poli() ? String(this.poli()) : '',
    doctor_id: this.doctor() ? String(this.doctor()) : '',
  }));
  protected readonly columns: TableColumn<WorklistItem>[] = [
    { key: 'ticket_no', label: 'Antrean', width: '100px' },
    { key: 'patient_name', label: 'Pasien', width: 'minmax(200px,2fr)' },
    { key: 'polyclinic_name', label: 'Poli', width: 'minmax(140px,1fr)' },
    { key: 'doctor_name', label: 'Dokter', width: 'minmax(140px,1fr)' },
    { key: 'last_vital_at', label: 'TTV', type: 'datetime', width: '130px' },
    { key: 'status', label: 'Status', width: '160px' },
  ];
  protected readonly load = (q: TableQuery) => this.api.getPage<WorklistItem>('/emr/worklist', q);
  protected readonly inbox = signal<ConsultRow[]>([]);
  protected readonly answerTarget = signal<ConsultRow | null>(null);
  protected readonly answerOpen = signal(false);
  protected readonly answerForm = this.fb.group({
    decision: this.fb.control<string | null>('DIJAWAB', Validators.required),
    answer: this.fb.control<string | null>(null, [Validators.required, Validators.minLength(5)]),
  });
  protected readonly decisions = [
    { value: 'DIJAWAB', label: 'Jawab konsul' },
    { value: 'DITOLAK', label: 'Tolak (alihkan)' },
  ];

  // ---------------------------------------------------------------- workspace
  protected readonly ctx = signal<EmrContext | null>(null);
  protected readonly tab = signal('asesmen');
  protected readonly specialtyNotes = signal<Record<string, string>>({});
  protected readonly busy = signal(false);
  protected readonly finishOpen = signal(false);
  protected readonly finishCtl = this.fb.control<string | null>('FARMASI');
  protected readonly finishOptions = [
    { value: 'FARMASI', label: 'Ke farmasi (ada e-Resep)' },
    { value: 'KASIR', label: 'Langsung ke kasir' },
    { value: 'SELESAI', label: 'Selesai tanpa farmasi/kasir' },
  ];
  protected readonly ageOf = ageOf;
  protected readonly fmt = fmtDateTime;
  protected readonly tabs = computed<TabItem[]>(() => {
    const c = this.ctx();
    const sp = c ? SPECIALTY_LABEL[c.specialty] : undefined;
    const list: TabItem[] = [
      { key: 'asesmen', label: 'Asesmen' },
      { key: 'ttv', label: 'Tanda vital' },
      { key: 'cppt', label: 'CPPT' },
      { key: 'diagnosis', label: 'Diagnosis & tindakan' },
      { key: 'penunjang', label: 'Order penunjang' },
      { key: 'resep', label: 'e-Resep' },
      { key: 'surat', label: 'Surat & konsul' },
      { key: 'riwayat', label: 'Riwayat', badge: c?.previous_visits.length || null },
    ];
    if (sp) list.splice(1, 0, { key: 'khusus', label: sp });
    return list;
  });
  protected readonly canWrite = computed(() => this.ctx()?.registration.status === 'DIPERIKSA_DOKTER');

  constructor() {
    this.dateCtl.valueChanges.pipe(takeUntilDestroyed()).subscribe((v) => this.date.set(v || todayLocal()));
    this.poliCtl.valueChanges.pipe(takeUntilDestroyed()).subscribe((v) => this.poli.set(v));
    this.doctorCtl.valueChanges.pipe(takeUntilDestroyed()).subscribe((v) => this.doctor.set(v));
    this.loadInbox();
  }

  protected loadInbox(): void {
    this.api.get<ConsultRow[]>('/emr/consults/inbox').subscribe({ next: (r) => this.inbox.set(r ?? []), error: () => this.inbox.set([]) });
  }

  protected open(row: { registration_id: number }): void {
    this.api.get<EmrContext>(`/emr/registrations/${row.registration_id}/context`).subscribe({
      next: (c) => {
        if (this.ctx()?.registration.registration_id !== c.registration.registration_id) {
          this.tab.set('asesmen');
          this.specialtyNotes.set({});
        }
        this.ctx.set(c);
      },
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  protected back(): void {
    this.ctx.set(null);
    this.table()?.reload();
  }

  protected onAllergies(list: AllergyRow[]): void {
    const c = this.ctx();
    if (c) this.ctx.set({ ...c, allergies: list });
  }

  protected setNote(type: string, text: string): void {
    this.specialtyNotes.update((m) => ({ ...m, [type]: text }));
  }

  protected startExam(): void {
    const c = this.ctx();
    if (!c) return;
    this.busy.set(true);
    this.api.post(`/emr/registrations/${c.registration.registration_id}/start-exam`).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.success('Pemeriksaan dimulai');
        this.open(c.registration);
      },
      error: (e: ApiError) => {
        this.busy.set(false);
        this.toast.error(e.message);
      },
    });
  }

  protected finish(): void {
    const c = this.ctx();
    if (!c) return;
    this.busy.set(true);
    this.api.post(`/emr/registrations/${c.registration.registration_id}/finish-exam`, { next: this.finishCtl.value }).subscribe({
      next: () => {
        this.busy.set(false);
        this.finishOpen.set(false);
        this.toast.success('Pemeriksaan selesai');
        this.back();
      },
      error: (e: ApiError) => {
        this.busy.set(false);
        this.toast.error(e.message);
      },
    });
  }

  protected openAnswer(c: ConsultRow): void {
    this.answerTarget.set(c);
    this.answerForm.reset({ decision: 'DIJAWAB', answer: null });
    this.answerOpen.set(true);
  }

  protected answer(): void {
    const t = this.answerTarget();
    if (!t || this.answerForm.invalid) {
      this.answerForm.markAllAsTouched();
      return;
    }
    this.busy.set(true);
    this.api.post(`/emr/consults/${t.id}/answer`, this.answerForm.getRawValue()).subscribe({
      next: () => {
        this.busy.set(false);
        this.answerOpen.set(false);
        this.toast.success('Jawaban konsul terkirim');
        this.loadInbox();
      },
      error: (e: ApiError) => {
        this.busy.set(false);
        this.toast.error(e.message);
      },
    });
  }
}
