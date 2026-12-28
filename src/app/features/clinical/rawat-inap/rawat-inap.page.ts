import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';

import { ApiError, TableQuery } from '../../../core/models/api.models';
import { ApiService } from '../../../core/services/api.service';
import { ToastService } from '../../../core/services/toast.service';
import {
  AppButtonComponent,
  AppCellDirective,
  AppDataTableComponent,
  AppPageHeaderComponent,
  AppRowActionsDirective,
  AppSelectSearchComponent,
  AppTabsComponent,
  SelectOption,
  TabItem,
  TableColumn,
} from '../../../shared';
import { FrontOfficeLookupService } from '../../front-office/front-office-lookup.service';
import { AllergyRow, EmrContext, WorklistItem, ageOf, todayLocal } from '../clinical.models';
import { AssessmentPanelComponent } from '../panels/assessment-panel/assessment-panel.component';
import { CpptPanelComponent } from '../panels/cppt-panel/cppt-panel.component';
import { DiagnosisPanelComponent } from '../panels/diagnosis-panel/diagnosis-panel.component';
import { LettersPanelComponent } from '../panels/letters-panel/letters-panel.component';
import { OrdersPanelComponent } from '../panels/orders-panel/orders-panel.component';
import { PatientBannerComponent } from '../panels/patient-banner/patient-banner.component';
import { ResumePanelComponent } from '../panels/resume-panel/resume-panel.component';
import { RxPanelComponent } from '../panels/rx-panel/rx-panel.component';
import { VitalsPanelComponent } from '../panels/vitals-panel/vitals-panel.component';

/** Rawat inap: daftar pasien per bangsal, CPPT harian & visite, order, e-Resep UDD, dan resume medis pulang. */
@Component({
  selector: 'app-rawat-inap-page',
  imports: [
    ReactiveFormsModule,
    AppPageHeaderComponent,
    AppDataTableComponent,
    AppCellDirective,
    AppRowActionsDirective,
    AppButtonComponent,
    AppSelectSearchComponent,
    AppTabsComponent,
    PatientBannerComponent,
    VitalsPanelComponent,
    AssessmentPanelComponent,
    CpptPanelComponent,
    DiagnosisPanelComponent,
    OrdersPanelComponent,
    RxPanelComponent,
    LettersPanelComponent,
    ResumePanelComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './rawat-inap.page.html',
  styleUrls: ['../../page-common.css', './rawat-inap.page.css'],
})
export class RawatInapPage {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  private readonly fo = inject(FrontOfficeLookupService);
  private readonly table = viewChild<AppDataTableComponent<WorklistItem>>('table');

  protected readonly wardOptions = signal<SelectOption[]>([]);
  protected readonly wardCtl = this.fb.control<number | null>(null);
  private readonly ward = signal<number | null>(null);
  protected readonly params = computed<Record<string, string>>(() => ({ mode: 'RANAP', date: todayLocal(), ward_id: this.ward() ? String(this.ward()) : '' }));
  protected readonly columns: TableColumn<WorklistItem>[] = [
    { key: 'bed_code', label: 'Bed', width: '120px' },
    { key: 'patient_name', label: 'Pasien', width: 'minmax(200px,2fr)' },
    { key: 'ward_name', label: 'Bangsal', width: 'minmax(140px,1fr)' },
    { key: 'doctor_name', label: 'DPJP', width: 'minmax(150px,1fr)' },
    { key: 'registration_at', label: 'Masuk', type: 'date', width: '120px' },
    { key: 'last_vital_at', label: 'TTV terakhir', type: 'datetime', width: '150px' },
  ];
  protected readonly load = (q: TableQuery) => this.api.getPage<WorklistItem>('/emr/worklist', q);
  protected readonly ageOf = ageOf;

  protected readonly ctx = signal<EmrContext | null>(null);
  protected readonly tab = signal('cppt');
  protected readonly tabs: TabItem[] = [
    { key: 'cppt', label: 'CPPT & visite' },
    { key: 'ttv', label: 'Tanda vital' },
    { key: 'asesmen', label: 'Asesmen' },
    { key: 'diagnosis', label: 'Diagnosis & tindakan' },
    { key: 'penunjang', label: 'Order penunjang' },
    { key: 'resep', label: 'e-Resep UDD' },
    { key: 'surat', label: 'Surat & konsul' },
    { key: 'resume', label: 'Resume medis pulang' },
  ];
  protected readonly entryTypes = ['CPPT', 'VISITE', 'SERAH_TERIMA', 'KONSUL'];

  constructor() {
    this.fo.wards().subscribe((w) => this.wardOptions.set((w ?? []).map((x) => ({ value: x.id, label: x.name, description: x.ward_class.replace('_', ' ') }))));
    this.wardCtl.valueChanges.pipe(takeUntilDestroyed()).subscribe((v) => this.ward.set(v));
  }

  protected open(row: WorklistItem): void {
    this.api.get<EmrContext>(`/emr/registrations/${row.registration_id}/context`).subscribe({
      next: (c) => {
        this.ctx.set(c);
        this.tab.set('cppt');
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
}
