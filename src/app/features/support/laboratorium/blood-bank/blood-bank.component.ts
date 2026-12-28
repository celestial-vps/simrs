import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, map } from 'rxjs';

import { HasPermissionDirective } from '../../../../core/directives/has-permission.directive';
import { ApiError } from '../../../../core/models/api.models';
import { ApiService } from '../../../../core/services/api.service';
import { ConfirmService } from '../../../../core/services/confirm.service';
import { ToastService } from '../../../../core/services/toast.service';
import {
  AppButtonComponent,
  AppCellDirective,
  AppDataTableComponent,
  AppFormInputComponent,
  AppModalComponent,
  AppRowActionsDirective,
  AppSelectSearchComponent,
  AppStatusBadgeComponent,
  AppTabsComponent,
  SelectOption,
  TabItem,
  TableColumn,
  applyServerErrors,
} from '../../../../shared';
import { fmtDate, fmtDateTime, nn, nowInput, nz, todayLocal } from '../../../clinical/clinical.models';
import {
  ABO,
  BAG_STATUSES,
  BLOOD_COMPONENTS,
  BLOOD_REQUEST_STATUSES,
  BLOOD_URGENCY,
  BagRow,
  BloodRequestDetail,
  BloodRequestRow,
  PatientLookup,
  RHESUS,
  SCREENING_KEYS,
  StockRow,
  nfmt,
} from '../../support.models';

/** Bank Darah RS: stok per golongan/komponen, penerimaan kantong (skrining IMLTD), permintaan, crossmatch, pengeluaran & transfusi. */
@Component({
  selector: 'app-blood-bank',
  imports: [
    ReactiveFormsModule,
    HasPermissionDirective,
    AppButtonComponent,
    AppDataTableComponent,
    AppCellDirective,
    AppRowActionsDirective,
    AppFormInputComponent,
    AppModalComponent,
    AppSelectSearchComponent,
    AppStatusBadgeComponent,
    AppTabsComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './blood-bank.component.html',
  styleUrls: ['../../../page-common.css', './blood-bank.component.css'],
})
export class BloodBankComponent {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);

  protected readonly fmt = fmtDateTime;
  protected readonly fmtDate = fmtDate;
  protected readonly nfmt = nfmt;
  protected readonly abo = ABO;
  protected readonly rhesus = RHESUS;
  protected readonly components = BLOOD_COMPONENTS;
  protected readonly urgencies = BLOOD_URGENCY;
  protected readonly screeningKeys = SCREENING_KEYS;
  protected readonly compatOptions: SelectOption[] = [
    { value: 'COMPATIBLE', label: 'Compatible' },
    { value: 'INCOMPATIBLE', label: 'Incompatible' },
  ];
  protected readonly autoOptions: SelectOption[] = [
    { value: 'NEGATIF', label: 'Negatif' },
    { value: 'POSITIF', label: 'Positif' },
  ];
  protected readonly nrOptions: SelectOption[] = [
    { value: 'NR', label: 'Non-reaktif' },
    { value: 'R', label: 'Reaktif' },
  ];

  protected readonly tab = signal('requests');
  protected readonly tabs: TabItem[] = [
    { key: 'requests', label: 'Permintaan darah' },
    { key: 'stock', label: 'Stok & kantong' },
  ];
  protected readonly saving = signal(false);

  // ---------------------------------------------------------------- stok
  protected readonly stock = signal<StockRow[]>([]);
  protected readonly bags = signal<BagRow[]>([]);
  protected readonly bagStatusCtl = this.fb.control<string | null>('TERSEDIA');
  protected readonly bagStatuses = BAG_STATUSES;
  protected readonly bagColumns: TableColumn<BagRow>[] = [
    { key: 'bag_no', label: 'No. kantong', width: '150px' },
    { key: 'group', label: 'Gol.', width: '80px', value: (b) => `${b.abo_group}${b.rhesus}` },
    { key: 'component', label: 'Komponen', width: '110px' },
    { key: 'volume_ml', label: 'Vol (mL)', type: 'number', width: '90px' },
    { key: 'expiry_date', label: 'Kedaluwarsa', type: 'date', width: '130px' },
    { key: 'days_to_expiry', label: 'Sisa hari', type: 'number', width: '100px' },
    { key: 'source_name', label: 'Sumber', width: '130px' },
    { key: 'status', label: 'Status', width: '130px' },
  ];
  protected readonly bagOpen = signal(false);
  protected readonly bagForm = this.fb.group({
    bag_no: this.fb.control<string | null>(null, Validators.required),
    abo_group: this.fb.control<string | null>('O', Validators.required),
    rhesus: this.fb.control<string | null>('+', Validators.required),
    component: this.fb.control<string | null>('PRC', Validators.required),
    volume_ml: this.fb.control<number | null>(250, [Validators.required, Validators.min(10)]),
    source_name: this.fb.control<string | null>('UTD PMI'),
    collected_date: this.fb.control<string | null>(todayLocal(), Validators.required),
    expiry_date: this.fb.control<string | null>(todayLocal(35), Validators.required),
    storage_location: this.fb.control<string | null>(null),
    unit_price: this.fb.control<number | null>(null),
    HIV: this.fb.control<string | null>('NR'),
    HBSAG: this.fb.control<string | null>('NR'),
    HCV: this.fb.control<string | null>('NR'),
    SIFILIS: this.fb.control<string | null>('NR'),
  });

  // ---------------------------------------------------------------- permintaan
  protected readonly requests = signal<BloodRequestRow[]>([]);
  protected readonly reqStatusCtl = this.fb.control<string | null>(null);
  protected readonly reqStatuses = BLOOD_REQUEST_STATUSES;
  protected readonly reqOpen = signal(false);
  /** Kunjungan aktif (rawat inap tanpa batas tanggal, RJ/IGD 7 hari) via endpoint lab agar petugas BDRS tanpa akses RME tetap bisa mencari. */
  protected readonly patientFetcher = (q: string): Observable<SelectOption<PatientLookup>[]> =>
    this.api.get<PatientLookup[]>('/lab/patients', { search: q }).pipe(
      map((rows) =>
        (rows ?? []).map((p) => ({
          value: p.registration_id,
          label: `${p.patient_name} (${p.medical_record_no})`,
          description: `${p.registration_no} - ${p.location ?? p.visit_type}${p.blood_type ? ' - gol. ' + p.blood_type + (p.rhesus ?? '') : ''}`,
          data: p,
        })),
      ),
    );

  /** Isi golongan darah pasien otomatis bila sudah tercatat (hasil GOLDA tervalidasi). */
  protected onPatient(opt: SelectOption | null): void {
    const p = opt?.data as PatientLookup | undefined;
    this.reqForm.patchValue({ patient_abo: p?.blood_type ?? null, patient_rhesus: p?.rhesus ?? null });
  }
  protected readonly reqForm = this.fb.group({
    registration_id: this.fb.control<number | null>(null, Validators.required),
    component: this.fb.control<string | null>('PRC', Validators.required),
    qty_bags: this.fb.control<number | null>(1, [Validators.required, Validators.min(1)]),
    urgency: this.fb.control<string | null>('ROUTINE', Validators.required),
    indication: this.fb.control<string | null>(null),
    hb_value: this.fb.control<number | null>(null),
    patient_abo: this.fb.control<string | null>(null),
    patient_rhesus: this.fb.control<string | null>(null),
  });

  protected readonly detail = signal<BloodRequestDetail | null>(null);
  protected readonly detailOpen = signal(false);
  protected readonly compatible = signal<BagRow[]>([]);
  protected readonly compatError = signal<string | null>(null);
  protected readonly xmForm = this.fb.group({
    blood_bag_id: this.fb.control<number | null>(null, Validators.required),
    major_result: this.fb.control<string | null>('COMPATIBLE', Validators.required),
    minor_result: this.fb.control<string | null>('COMPATIBLE', Validators.required),
    auto_control: this.fb.control<string | null>('NEGATIF'),
  });
  protected readonly bagOptions = computed<SelectOption[]>(() =>
    this.compatible().map((b) => ({ value: b.id, label: `${b.bag_no} - ${b.abo_group}${b.rhesus} ${b.component}`, description: `ED ${b.expiry_date.slice(0, 10)} (${b.days_to_expiry} hari) - ${b.volume_ml} mL` })),
  );
  protected readonly issuable = computed(() => (this.detail()?.crossmatches ?? []).filter((c) => c.is_compatible && c.bag_status === 'DICADANGKAN'));
  protected readonly transfusable = computed<SelectOption[]>(() =>
    (this.detail()?.crossmatches ?? []).filter((c) => c.bag_status === 'DIKELUARKAN').map((c) => ({ value: c.blood_bag_id, label: `${c.bag_no} - ${c.abo_group}${c.rhesus} ${c.component}` })),
  );
  protected readonly issueSel = signal<Set<number>>(new Set());
  protected readonly txForm = this.fb.group({
    blood_bag_id: this.fb.control<number | null>(null, Validators.required),
    started_at: this.fb.control<string | null>(nowInput(), Validators.required),
    ended_at: this.fb.control<string | null>(null),
    volume_given_ml: this.fb.control<number | null>(null),
    reaction: this.fb.control<string | null>(null),
  });

  constructor() {
    this.loadRequests();
    this.loadStock();
    this.bagStatusCtl.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.loadBags());
    this.reqStatusCtl.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.loadRequests());
  }

  protected loadRequests(): void {
    this.api.get<BloodRequestRow[]>('/blood/requests', { status: this.reqStatusCtl.value ?? undefined }).subscribe((r) => this.requests.set(r ?? []));
  }

  protected loadStock(): void {
    this.api.get<StockRow[]>('/blood/stock').subscribe((s) => this.stock.set(s ?? []));
    this.loadBags();
  }

  private loadBags(): void {
    this.api.get<BagRow[]>('/blood/bags', { status: this.bagStatusCtl.value ?? undefined }).subscribe({ next: (b) => this.bags.set(b ?? []), error: () => this.bags.set([]) });
  }

  private fail(e: ApiError, form?: Parameters<typeof applyServerErrors>[0]): void {
    this.saving.set(false);
    const left = form ? applyServerErrors(form, e) : [];
    left.forEach((m) => this.toast.error(m));
    if (!form || !Object.keys(e.fields).length) this.toast.error(e.message);
  }

  // ---------------------------------------------------------------- kantong
  protected openBag(): void {
    this.bagForm.reset({ abo_group: 'O', rhesus: '+', component: 'PRC', volume_ml: 250, source_name: 'UTD PMI', collected_date: todayLocal(), expiry_date: todayLocal(35), HIV: 'NR', HBSAG: 'NR', HCV: 'NR', SIFILIS: 'NR' });
    this.bagOpen.set(true);
  }

  protected saveBag(): void {
    if (this.bagForm.invalid) {
      this.bagForm.markAllAsTouched();
      return;
    }
    const v = this.bagForm.getRawValue();
    const screening: Record<string, string> = {};
    for (const k of SCREENING_KEYS) screening[k] = (v as Record<string, unknown>)[k] as string;
    const body = {
      bag_no: v.bag_no,
      abo_group: v.abo_group,
      rhesus: v.rhesus,
      component: v.component,
      volume_ml: Number(v.volume_ml),
      source_name: nz(v.source_name) ?? '',
      collected_date: v.collected_date,
      expiry_date: v.expiry_date,
      storage_location: nz(v.storage_location),
      unit_price: nn(v.unit_price),
      screening,
    };
    this.saving.set(true);
    this.api.post<BagRow>('/blood/bags', body).subscribe({
      next: (b) => {
        this.saving.set(false);
        this.bagOpen.set(false);
        this.toast.success(`Kantong ${b.bag_no} masuk stok`);
        this.loadStock();
      },
      error: (e: ApiError) => this.fail(e, this.bagForm),
    });
  }

  protected async discard(b: BagRow): Promise<void> {
    if (!(await this.confirm.ask({ title: 'Musnahkan kantong?', message: `${b.bag_no} (${b.abo_group}${b.rhesus} ${b.component})`, variant: 'danger', confirmText: 'Musnahkan' }))) return;
    this.api.post(`/blood/bags/${b.id}/discard`, { status: b.days_to_expiry < 0 ? 'KEDALUWARSA' : 'DIBUANG', reason: b.days_to_expiry < 0 ? 'Kedaluwarsa' : 'Rusak / tidak layak' }).subscribe({
      next: () => this.loadStock(),
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  // ---------------------------------------------------------------- permintaan
  protected openRequest(): void {
    this.reqForm.reset({ component: 'PRC', qty_bags: 1, urgency: 'ROUTINE' });
    this.reqOpen.set(true);
  }

  protected createRequest(): void {
    if (this.reqForm.invalid) {
      this.reqForm.markAllAsTouched();
      return;
    }
    const v = this.reqForm.getRawValue();
    this.saving.set(true);
    this.api.post<BloodRequestDetail>('/blood/requests', { ...v, qty_bags: Number(v.qty_bags), indication: nz(v.indication), hb_value: nn(v.hb_value) }).subscribe({
      next: (d) => {
        this.saving.set(false);
        this.reqOpen.set(false);
        this.toast.success(`Permintaan ${d.request_no} diajukan`);
        this.loadRequests();
        this.show(d);
      },
      error: (e: ApiError) => this.fail(e, this.reqForm),
    });
  }

  protected open(r: BloodRequestRow): void {
    this.api.get<BloodRequestDetail>(`/blood/requests/${r.id}`).subscribe({ next: (d) => this.show(d), error: (e: ApiError) => this.toast.error(e.message) });
  }

  private show(d: BloodRequestDetail): void {
    this.detail.set(d);
    this.issueSel.set(new Set());
    this.xmForm.reset({ major_result: 'COMPATIBLE', minor_result: 'COMPATIBLE', auto_control: 'NEGATIF' });
    this.txForm.reset({ started_at: nowInput() });
    this.detailOpen.set(true);
    this.compatible.set([]);
    this.compatError.set(null);
    if (['DIAJUKAN', 'CROSSMATCH', 'SIAP'].includes(d.status)) {
      this.api.get<BagRow[]>(`/blood/requests/${d.id}/compatible`).subscribe({ next: (b) => this.compatible.set(b ?? []), error: (e: ApiError) => this.compatError.set(e.message) });
    }
  }

  private after(d: BloodRequestDetail, msg: string): void {
    this.saving.set(false);
    this.toast.success(msg);
    this.show(d);
    this.loadRequests();
    this.loadStock();
  }

  protected crossmatch(): void {
    const d = this.detail();
    if (!d || this.xmForm.invalid) {
      this.xmForm.markAllAsTouched();
      return;
    }
    const v = this.xmForm.getRawValue();
    this.saving.set(true);
    this.api.post<BloodRequestDetail>(`/blood/requests/${d.id}/crossmatch`, v).subscribe({
      next: (r) => this.after(r, v.major_result === 'COMPATIBLE' && v.minor_result === 'COMPATIBLE' ? 'Compatible - kantong dicadangkan' : 'Inkompatibel - pilih kantong lain'),
      error: (e: ApiError) => this.fail(e),
    });
  }

  protected toggleIssue(id: number): void {
    const next = new Set(this.issueSel());
    if (next.has(id)) next.delete(id);
    else next.add(id);
    this.issueSel.set(next);
  }

  protected issue(): void {
    const d = this.detail();
    const ids = [...this.issueSel()];
    if (!d || !ids.length) {
      this.toast.warning('Pilih kantong yang akan dikeluarkan');
      return;
    }
    this.saving.set(true);
    this.api.post<BloodRequestDetail>(`/blood/requests/${d.id}/issue`, { blood_bag_ids: ids }).subscribe({ next: (r) => this.after(r, 'Kantong dikeluarkan'), error: (e: ApiError) => this.fail(e) });
  }

  protected transfuse(): void {
    const d = this.detail();
    if (!d || this.txForm.invalid) {
      this.txForm.markAllAsTouched();
      return;
    }
    const v = this.txForm.getRawValue();
    this.saving.set(true);
    this.api
      .post<BloodRequestDetail>(`/blood/requests/${d.id}/transfusions`, { blood_bag_id: v.blood_bag_id, started_at: v.started_at, ended_at: nz(v.ended_at), volume_given_ml: nn(v.volume_given_ml), reaction: nz(v.reaction) })
      .subscribe({ next: (r) => this.after(r, 'Transfusi tercatat'), error: (e: ApiError) => this.fail(e, this.txForm) });
  }

  protected async cancel(): Promise<void> {
    const d = this.detail();
    if (!d) return;
    if (!(await this.confirm.ask({ title: 'Batalkan permintaan?', message: 'Kantong yang dicadangkan dikembalikan ke stok.', variant: 'danger', confirmText: 'Batalkan' }))) return;
    this.api.post<BloodRequestDetail>(`/blood/requests/${d.id}/cancel`).subscribe({ next: (r) => this.after(r, 'Permintaan dibatalkan'), error: (e: ApiError) => this.fail(e) });
  }
}
