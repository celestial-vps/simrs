import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormArray, FormBuilder, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';

import { HasPermissionDirective } from '../../../core/directives/has-permission.directive';
import { ApiError } from '../../../core/models/api.models';
import { ApiService } from '../../../core/services/api.service';
import { ConfirmService } from '../../../core/services/confirm.service';
import { ToastService } from '../../../core/services/toast.service';
import {
  AppBarcodeComponent,
  AppButtonComponent,
  AppCellDirective,
  AppCheckboxComponent,
  AppDataTableComponent,
  AppFormInputComponent,
  AppModalComponent,
  AppPageHeaderComponent,
  AppRowActionsDirective,
  AppSelectSearchComponent,
  AppStatusBadgeComponent,
  AppTabsComponent,
  SelectOption,
  TabItem,
  TableColumn,
} from '../../../shared';
import { ageOf, fmtDateTime, nz, todayLocal } from '../../clinical/clinical.models';
import { FLAG_CLASS, GROWTH_STATUSES, LAB_STATUSES, LabItemRow, LabOrderDetail, LabOrderRow, SIR, SpecimenRow, nfmt } from '../support.models';
import { BloodBankComponent } from './blood-bank/blood-bank.component';

/** Laboratorium (LIS): worklist, spesimen berbarcode, input hasil + flag otomatis, nilai kritis, validasi, kultur & PA; tab Bank Darah. */
@Component({
  selector: 'app-laboratorium-page',
  imports: [
    ReactiveFormsModule,
    HasPermissionDirective,
    AppPageHeaderComponent,
    AppBarcodeComponent,
    AppButtonComponent,
    AppCheckboxComponent,
    AppDataTableComponent,
    AppCellDirective,
    AppRowActionsDirective,
    AppFormInputComponent,
    AppModalComponent,
    AppSelectSearchComponent,
    AppStatusBadgeComponent,
    AppTabsComponent,
    BloodBankComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './laboratorium.page.html',
  styleUrls: ['../../page-common.css', './laboratorium.page.css'],
})
export class LaboratoriumPage {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);

  protected readonly fmt = fmtDateTime;
  protected readonly ageOf = ageOf;
  protected readonly nfmt = nfmt;
  protected readonly flagClass = FLAG_CLASS;
  protected readonly growthStatuses = GROWTH_STATUSES;
  protected readonly sirOptions = SIR;

  protected readonly mainTab = signal('lab');
  protected readonly mainTabs: TabItem[] = [
    { key: 'lab', label: 'Worklist laboratorium' },
    { key: 'blood', label: 'Bank darah (BDRS)' },
  ];

  // ---------------------------------------------------------------- worklist
  protected readonly statusCtl = this.fb.control<string | null>(null);
  protected readonly dateCtl = this.fb.control<string | null>(todayLocal());
  protected readonly activeCtl = this.fb.control(true, { nonNullable: true });
  protected readonly statusOptions = LAB_STATUSES;
  protected readonly orders = signal<LabOrderRow[]>([]);
  protected readonly columns: TableColumn<LabOrderRow>[] = [
    { key: 'order_no', label: 'No. order', width: '170px' },
    { key: 'patient_name', label: 'Pasien', width: 'minmax(180px,1.5fr)' },
    { key: 'test_names', label: 'Pemeriksaan', width: 'minmax(220px,2fr)' },
    { key: 'priority', label: 'Prioritas', width: '100px' },
    { key: 'ordered_at', label: 'Order', type: 'datetime', width: '150px' },
    { key: 'status', label: 'Status', width: '150px' },
  ];
  protected readonly barcodeCtl = this.fb.control<string | null>(null);

  // ---------------------------------------------------------------- detail
  protected readonly detail = signal<LabOrderDetail | null>(null);
  protected readonly detailOpen = signal(false);
  protected readonly saving = signal(false);
  protected readonly resultForm = signal(new FormGroup<Record<string, FormControl<string | null>>>({}));
  protected readonly printSpecimens = signal<SpecimenRow[]>([]);
  protected readonly canEnter = computed(() => ['DITERIMA_LAB', 'DIPROSES', 'HASIL_TERSEDIA'].includes(this.detail()?.status ?? ''));
  protected readonly hasCritical = computed(() => (this.detail()?.items ?? []).some((i) => i.results.some((r) => r.is_critical && !r.critical_notified_at)));

  // kultur & PA
  protected readonly cultureItem = signal<LabItemRow | null>(null);
  protected readonly cultureOpen = signal(false);
  protected readonly cultureForm = this.fb.group({
    specimen_source: this.fb.control<string | null>(null),
    gram_stain: this.fb.control<string | null>(null),
    organism: this.fb.control<string | null>(null),
    colony_count: this.fb.control<string | null>(null),
    growth_status: this.fb.control<string | null>('BELUM_FINAL', Validators.required),
    is_mdro: this.fb.control(false, { nonNullable: true }),
    sensitivities: this.fb.array<FormGroup>([]),
  });
  protected readonly paItem = signal<LabItemRow | null>(null);
  protected readonly paOpen = signal(false);
  protected readonly paForm = this.fb.group({
    specimen_site: this.fb.control<string | null>(null),
    macroscopic: this.fb.control<string | null>(null),
    microscopic: this.fb.control<string | null>(null),
    conclusion: this.fb.control<string | null>(null),
  });

  // spesimen ditolak
  protected readonly rejectTarget = signal<SpecimenRow | null>(null);
  protected readonly rejectOpen = signal(false);
  protected readonly rejectCtl = this.fb.control<string | null>(null);
  protected readonly rejectReasons: SelectOption[] = ['Hemolisis', 'Lipemik', 'Volume kurang', 'Salah tabung', 'Identitas tidak sesuai', 'Bekuan', 'Kedaluwarsa kirim'].map((v) => ({ value: v, label: v }));

  constructor() {
    this.loadOrders();
    this.statusCtl.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.loadOrders());
    this.dateCtl.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.loadOrders());
    this.activeCtl.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.loadOrders());
  }

  protected loadOrders(): void {
    const active = this.activeCtl.value;
    this.api
      .get<LabOrderRow[]>('/lab/orders', { status: this.statusCtl.value ?? undefined, date: active ? undefined : (this.dateCtl.value ?? undefined), active: active || undefined })
      .subscribe((r) => this.orders.set(r ?? []));
  }

  protected open(o: { id: number }): void {
    this.api.get<LabOrderDetail>(`/lab/orders/${o.id}`).subscribe({ next: (d) => this.show(d), error: (e: ApiError) => this.toast.error(e.message) });
  }

  private show(d: LabOrderDetail): void {
    this.detail.set(d);
    const g: Record<string, FormControl<string | null>> = {};
    for (const it of d.items) for (const r of it.results) g[`${it.id}_${r.parameter_id}`] = new FormControl<string | null>(r.result_value);
    this.resultForm.set(new FormGroup(g));
    this.detailOpen.set(true);
  }

  private done(d: LabOrderDetail, msg: string): void {
    this.saving.set(false);
    this.toast.success(msg);
    this.show(d);
    this.loadOrders();
  }

  private fail(e: ApiError): void {
    this.saving.set(false);
    this.toast.error(e.message);
  }

  protected key(it: LabItemRow, paramId: number): string {
    return `${it.id}_${paramId}`;
  }

  protected optionList(opts: string[]): SelectOption[] {
    return opts.map((o) => ({ value: o, label: o }));
  }

  protected collect(): void {
    const d = this.detail();
    if (!d) return;
    this.saving.set(true);
    this.api.post<LabOrderDetail>(`/lab/orders/${d.id}/collect`).subscribe({
      next: (r) => {
        this.done(r, 'Spesimen diambil; label siap dicetak');
        this.printLabels(r.specimens.filter((s) => s.status === 'DIAMBIL'));
      },
      error: (e: ApiError) => this.fail(e),
    });
  }

  protected printLabels(list: SpecimenRow[]): void {
    this.printSpecimens.set(list);
    setTimeout(() => window.print(), 200);
  }

  protected receive(): void {
    const code = nz(this.barcodeCtl.value);
    if (!code) return;
    this.saving.set(true);
    this.api.post<LabOrderDetail>('/lab/specimens/receive', { barcode: code }).subscribe({
      next: (r) => {
        this.barcodeCtl.reset();
        this.done(r, `Spesimen ${code} diterima`);
      },
      error: (e: ApiError) => {
        this.fail(e);
        this.barcodeCtl.reset();
      },
    });
  }

  protected receiveSpecimen(s: SpecimenRow): void {
    this.barcodeCtl.setValue(s.specimen_barcode);
    this.receive();
  }

  protected openReject(s: SpecimenRow): void {
    this.rejectTarget.set(s);
    this.rejectCtl.reset();
    this.rejectOpen.set(true);
  }

  protected reject(): void {
    const s = this.rejectTarget();
    if (!s || !nz(this.rejectCtl.value)) {
      this.toast.warning('Pilih alasan penolakan');
      return;
    }
    this.api.post<LabOrderDetail>(`/lab/specimens/${s.id}/reject`, { reason: this.rejectCtl.value }).subscribe({
      next: (r) => {
        this.rejectOpen.set(false);
        this.done(r, 'Spesimen ditolak; ambil ulang');
      },
      error: (e: ApiError) => this.fail(e),
    });
  }

  protected saveResults(): void {
    const d = this.detail();
    if (!d) return;
    const raw = this.resultForm().getRawValue();
    const results: { order_item_id: number; parameter_id: number; value: string }[] = [];
    for (const it of d.items) {
      if (it.kind !== 'PARAMETER' || it.status === 'BATAL') continue;
      for (const r of it.results) {
        const v = raw[`${it.id}_${r.parameter_id}`];
        if (v !== null && v !== undefined && String(v).trim() !== '' && String(v) !== (r.result_value ?? '')) {
          results.push({ order_item_id: it.id, parameter_id: r.parameter_id, value: String(v) });
        }
      }
    }
    if (!results.length) {
      this.toast.info('Tidak ada perubahan hasil');
      return;
    }
    this.saving.set(true);
    this.api.put<LabOrderDetail>(`/lab/orders/${d.id}/results`, { results }).subscribe({
      next: (r) => {
        const crit = r.items.flatMap((i) => i.results).filter((x) => x.is_critical && !x.critical_notified_at).length;
        this.done(r, 'Hasil tersimpan');
        if (crit) this.toast.warning(`${crit} nilai kritis: laporkan ke DPJP/perawat ruangan`, 'Nilai kritis');
      },
      error: (e: ApiError) => this.fail(e),
    });
  }

  protected notify(resultId: number | null): void {
    if (!resultId) return;
    this.api.post<LabOrderDetail>(`/lab/results/${resultId}/notify`).subscribe({ next: (r) => this.done(r, 'Pelaporan nilai kritis tercatat'), error: (e: ApiError) => this.fail(e) });
  }

  protected async validate(): Promise<void> {
    const d = this.detail();
    if (!d) return;
    if (!(await this.confirm.ask({ title: 'Validasi hasil?', message: 'Hasil akan dikirim ke RME dan tidak dapat diubah tanpa koreksi.', confirmText: 'Validasi' }))) return;
    this.saving.set(true);
    this.api.post<LabOrderDetail>(`/lab/orders/${d.id}/validate`).subscribe({ next: (r) => this.done(r, 'Hasil divalidasi'), error: (e: ApiError) => this.fail(e) });
  }

  // ---------------------------------------------------------------- kultur
  protected get sensitivities(): FormArray<FormGroup> {
    return this.cultureForm.controls.sensitivities;
  }

  private sensRow(antibiotic = '', mic: string | null = null, zone: number | null = null, interp = 'S'): FormGroup {
    return this.fb.group({
      antibiotic: this.fb.control<string | null>(antibiotic, Validators.required),
      mic_value: this.fb.control<string | null>(mic),
      zone_mm: this.fb.control<number | null>(zone),
      interpretation: this.fb.control<string | null>(interp, Validators.required),
    });
  }

  protected openCulture(it: LabItemRow): void {
    this.cultureItem.set(it);
    const c = it.culture;
    this.sensitivities.clear();
    for (const s of c?.sensitivities ?? []) this.sensitivities.push(this.sensRow(s.antibiotic, s.mic_value, s.zone_mm === null ? null : Number(s.zone_mm), s.interpretation));
    this.cultureForm.patchValue({
      specimen_source: c?.specimen_source ?? null,
      gram_stain: c?.gram_stain ?? null,
      organism: c?.organism ?? null,
      colony_count: c?.colony_count ?? null,
      growth_status: c?.growth_status ?? 'BELUM_FINAL',
      is_mdro: c?.is_mdro ?? false,
    });
    this.cultureOpen.set(true);
  }

  protected addSens(): void {
    this.sensitivities.push(this.sensRow());
  }

  protected removeSens(i: number): void {
    this.sensitivities.removeAt(i);
  }

  protected saveCulture(): void {
    const it = this.cultureItem();
    if (!it || this.cultureForm.invalid) {
      this.cultureForm.markAllAsTouched();
      return;
    }
    const v = this.cultureForm.getRawValue();
    const growing = v.growth_status === 'TUMBUH';
    const body = {
      specimen_source: nz(v.specimen_source),
      gram_stain: nz(v.gram_stain),
      organism: growing ? nz(v.organism) : null,
      colony_count: nz(v.colony_count),
      growth_status: v.growth_status,
      is_mdro: growing && v.is_mdro,
      sensitivities: growing
        ? (v.sensitivities as { antibiotic: string; mic_value: string | null; zone_mm: number | null; interpretation: string }[]).map((s) => ({
            antibiotic: s.antibiotic,
            mic_value: nz(s.mic_value),
            zone_mm: s.zone_mm,
            interpretation: s.interpretation,
          }))
        : [],
    };
    this.saving.set(true);
    this.api.put<LabOrderDetail>(`/lab/items/${it.id}/culture`, body).subscribe({
      next: (r) => {
        this.cultureOpen.set(false);
        this.done(r, 'Hasil kultur tersimpan');
      },
      error: (e: ApiError) => this.fail(e),
    });
  }

  // ---------------------------------------------------------------- PA
  protected openPa(it: LabItemRow): void {
    this.paItem.set(it);
    const p = it.pathology;
    this.paForm.reset({ specimen_site: p?.specimen_site ?? null, macroscopic: p?.macroscopic ?? null, microscopic: p?.microscopic ?? null, conclusion: p?.conclusion ?? null });
    if (p?.status === 'FINAL') this.paForm.disable();
    else this.paForm.enable();
    this.paOpen.set(true);
  }

  protected savePa(sign: boolean): void {
    const it = this.paItem();
    if (!it) return;
    const v = this.paForm.getRawValue();
    this.saving.set(true);
    this.api.put<LabOrderDetail>(`/lab/items/${it.id}/pathology`, { specimen_site: nz(v.specimen_site), macroscopic: nz(v.macroscopic), microscopic: nz(v.microscopic), conclusion: nz(v.conclusion) }).subscribe({
      next: (r) => {
        if (!sign) {
          this.paOpen.set(false);
          this.done(r, 'Draf laporan PA tersimpan');
          return;
        }
        this.api.post<LabOrderDetail>(`/lab/items/${it.id}/pathology/sign`).subscribe({
          next: (s) => {
            this.paOpen.set(false);
            this.done(s, 'Laporan PA ditandatangani');
          },
          error: (e: ApiError) => this.fail(e),
        });
      },
      error: (e: ApiError) => this.fail(e),
    });
  }
}
