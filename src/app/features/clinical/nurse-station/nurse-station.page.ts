import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';

import { HasPermissionDirective } from '../../../core/directives/has-permission.directive';
import { ApiError, TableQuery } from '../../../core/models/api.models';
import { ApiService } from '../../../core/services/api.service';
import { ToastService } from '../../../core/services/toast.service';
import {
  AppButtonComponent,
  AppCellDirective,
  AppDataTableComponent,
  AppFormInputComponent,
  AppPageHeaderComponent,
  AppRowActionsDirective,
  AppSelectSearchComponent,
  AppStatusBadgeComponent,
  TableColumn,
} from '../../../shared';
import { FrontOfficeLookupService } from '../../front-office/front-office-lookup.service';
import { AllergyRow, EmrContext, WorklistItem, ageOf, todayLocal } from '../clinical.models';
import { AssessmentPanelComponent } from '../panels/assessment-panel/assessment-panel.component';
import { PatientBannerComponent } from '../panels/patient-banner/patient-banner.component';
import { VitalsPanelComponent } from '../panels/vitals-panel/vitals-panel.component';

/** Nurse Station rawat jalan: skrining awal perawat (tanda vital + asesmen keperawatan) lalu teruskan ke antrean dokter. */
@Component({
  selector: 'app-nurse-station-page',
  imports: [
    ReactiveFormsModule,
    HasPermissionDirective,
    AppPageHeaderComponent,
    AppDataTableComponent,
    AppCellDirective,
    AppRowActionsDirective,
    AppButtonComponent,
    AppFormInputComponent,
    AppSelectSearchComponent,
    AppStatusBadgeComponent,
    PatientBannerComponent,
    VitalsPanelComponent,
    AssessmentPanelComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './nurse-station.page.html',
  styleUrls: ['../../page-common.css', './nurse-station.page.css'],
})
export class NurseStationPage {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  protected readonly fo = inject(FrontOfficeLookupService);
  private readonly table = viewChild<AppDataTableComponent<WorklistItem>>('table');

  protected readonly dateCtl = this.fb.control<string | null>(todayLocal());
  protected readonly poliCtl = this.fb.control<number | null>(null);
  private readonly date = signal(todayLocal());
  private readonly poli = signal<number | null>(null);
  protected readonly params = computed<Record<string, string>>(() => ({ mode: 'NURSE', date: this.date(), polyclinic_id: this.poli() ? String(this.poli()) : '' }));

  protected readonly ctx = signal<EmrContext | null>(null);
  protected readonly busy = signal(false);
  protected readonly ageOf = ageOf;
  protected readonly columns: TableColumn<WorklistItem>[] = [
    { key: 'ticket_no', label: 'Antrean', width: '100px' },
    { key: 'patient_name', label: 'Pasien', width: 'minmax(200px,2fr)' },
    { key: 'polyclinic_name', label: 'Poli', width: 'minmax(140px,1fr)' },
    { key: 'payer_name', label: 'Penjamin', width: '130px' },
    { key: 'status', label: 'Status', width: '160px' },
  ];
  protected readonly load = (q: TableQuery) => this.api.getPage<WorklistItem>('/emr/worklist', q);

  constructor() {
    this.dateCtl.valueChanges.pipe(takeUntilDestroyed()).subscribe((v) => this.date.set(v || todayLocal()));
    this.poliCtl.valueChanges.pipe(takeUntilDestroyed()).subscribe((v) => this.poli.set(v));
  }

  protected open(row: WorklistItem): void {
    this.api.get<EmrContext>(`/emr/registrations/${row.registration_id}/context`).subscribe({
      next: (c) => this.ctx.set(c),
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  private refresh(): void {
    const c = this.ctx();
    if (c) this.open(c.registration);
    this.table()?.reload();
  }

  protected onAllergies(list: AllergyRow[]): void {
    const c = this.ctx();
    if (c) this.ctx.set({ ...c, allergies: list });
  }

  protected flow(action: 'start-nurse' | 'nurse-done'): void {
    const c = this.ctx();
    if (!c) return;
    this.busy.set(true);
    this.api.post(`/emr/registrations/${c.registration.registration_id}/${action}`).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.success(action === 'start-nurse' ? 'Skrining dimulai' : 'Pasien diteruskan ke antrean dokter');
        if (action === 'nurse-done') {
          this.ctx.set(null);
          this.table()?.reload();
        } else this.refresh();
      },
      error: (e: ApiError) => {
        this.busy.set(false);
        this.toast.error(e.message);
      },
    });
  }
}
