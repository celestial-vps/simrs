import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

import { ApiError } from '../../../../core/models/api.models';
import { ApiService } from '../../../../core/services/api.service';
import { ConfirmService } from '../../../../core/services/confirm.service';
import { ToastService } from '../../../../core/services/toast.service';
import { AppButtonComponent, AppCheckboxComponent, AppFormInputComponent, AppSelectSearchComponent, AppStatusBadgeComponent, SelectOption } from '../../../../shared';
import { ClinicalLookupService } from '../../clinical-lookup.service';
import { CdssAlert, DrugRow, EmrContext, RX_FREQUENCIES, RX_ROUTES, RxRow, fmtDateTime, nn, num, nz } from '../../clinical.models';

interface DraftItem {
  key: number;
  drug: DrugRow;
  qty: number;
  dose_value: number | null;
  dose_unit: string | null;
  frequency: string | null;
  route: string | null;
  duration_days: number | null;
  instruction: string | null;
  is_prn: boolean;
}

const RX_TYPES = [
  { value: 'RAWAT_JALAN', label: 'Rawat jalan' },
  { value: 'IGD', label: 'IGD' },
  { value: 'RAWAT_INAP', label: 'Rawat inap (UDD)' },
  { value: 'PULANG', label: 'Obat pulang' },
  { value: 'PRB', label: 'Kronis / PRB' },
  { value: 'KEMOTERAPI', label: 'Kemoterapi' },
  { value: 'OPERASI', label: 'Kamar operasi' },
];

let seq = 0;

/** e-Resep non-racikan dengan CDSS (alergi, interaksi, duplikasi, high-alert) sebelum dikirim ke farmasi. */
@Component({
  selector: 'app-rx-panel',
  imports: [ReactiveFormsModule, AppButtonComponent, AppCheckboxComponent, AppFormInputComponent, AppSelectSearchComponent, AppStatusBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './rx-panel.component.html',
  styleUrls: ['../panel-common.css', './rx-panel.component.css'],
})
export class RxPanelComponent {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  protected readonly lookup = inject(ClinicalLookupService);

  readonly ctx = input.required<EmrContext>();
  readonly defaultRxType = input('RAWAT_JALAN');
  readonly readonly = input(false);
  readonly changed = output<RxRow[]>();

  protected readonly rxTypes = RX_TYPES;
  protected readonly frequencies = RX_FREQUENCIES;
  protected readonly routes = RX_ROUTES;
  protected readonly fmt = fmtDateTime;
  protected readonly num = num;

  protected readonly items = signal<DraftItem[]>([]);
  protected readonly alerts = signal<CdssAlert[]>([]);
  protected readonly checked = signal(false);
  protected readonly checking = signal(false);
  protected readonly sending = signal(false);
  protected readonly history = signal<RxRow[]>([]);
  protected readonly blocking = computed(() => this.alerts().some((a) => a.blocking));
  private chosenDrug: DrugRow | null = null;

  protected readonly head = this.fb.group({
    rx_type: this.fb.control<string | null>('RAWAT_JALAN'),
    is_cito: this.fb.control(false, { nonNullable: true }),
    weight_kg: this.fb.control<number | null>(null),
    notes: this.fb.control<string | null>(null),
    override_reason: this.fb.control<string | null>(null),
  });

  protected readonly itemForm = this.fb.group({
    drug_id: this.fb.control<number | null>(null, Validators.required),
    qty: this.fb.control<number | null>(null, [Validators.required, Validators.min(0.01)]),
    dose_value: this.fb.control<number | null>(null),
    dose_unit: this.fb.control<string | null>(null),
    frequency: this.fb.control<string | null>(null),
    route: this.fb.control<string | null>('ORAL'),
    duration_days: this.fb.control<number | null>(null),
    instruction: this.fb.control<string | null>(null),
    is_prn: this.fb.control(false, { nonNullable: true }),
  });

  constructor() {
    effect(() => {
      const t = this.defaultRxType();
      untracked(() => this.head.controls.rx_type.setValue(t));
    });
    effect(() => {
      const c = this.ctx();
      untracked(() => {
        const w = num(c.latest_vital?.weight_kg);
        if (w) this.head.controls.weight_kg.setValue(w);
        this.load(c.registration.registration_id);
      });
    });
  }

  private load(id: number): void {
    this.api.get<RxRow[]>(`/emr/registrations/${id}/prescriptions`).subscribe((r) => {
      this.history.set(r ?? []);
      this.changed.emit(r ?? []);
    });
  }

  protected onDrug(opt: SelectOption | null): void {
    this.chosenDrug = (opt?.data as DrugRow | undefined) ?? null;
    if (this.chosenDrug) this.itemForm.controls.dose_unit.setValue(this.chosenDrug.strength_unit ?? this.chosenDrug.base_unit);
  }

  protected addItem(): void {
    if (this.itemForm.invalid || !this.chosenDrug) {
      this.itemForm.markAllAsTouched();
      return;
    }
    const v = this.itemForm.getRawValue();
    if (this.items().some((i) => i.drug.id === v.drug_id)) {
      this.toast.warning('Obat sudah ada di resep');
      return;
    }
    this.items.update((l) => [
      ...l,
      {
        key: ++seq,
        drug: this.chosenDrug as DrugRow,
        qty: Number(v.qty),
        dose_value: nn(v.dose_value),
        dose_unit: nz(v.dose_unit),
        frequency: v.frequency,
        route: v.route,
        duration_days: nn(v.duration_days),
        instruction: nz(v.instruction),
        is_prn: v.is_prn,
      },
    ]);
    this.itemForm.reset({ route: 'ORAL', is_prn: false });
    this.chosenDrug = null;
    this.invalidate();
  }

  protected removeItem(key: number): void {
    this.items.update((l) => l.filter((i) => i.key !== key));
    this.invalidate();
  }

  private invalidate(): void {
    this.checked.set(false);
    this.alerts.set([]);
  }

  private body(): Record<string, unknown> {
    const h = this.head.getRawValue();
    return {
      rx_type: h.rx_type,
      is_cito: h.is_cito,
      weight_kg: nn(h.weight_kg),
      notes: nz(h.notes),
      override_reason: nz(h.override_reason),
      supervisor_id: this.ctx().supervisor_id,
      items: this.items().map((i) => ({
        drug_id: i.drug.id,
        qty: i.qty,
        dose_value: i.dose_value,
        dose_unit: i.dose_unit,
        frequency: i.frequency,
        route: i.route,
        duration_days: i.duration_days,
        instruction: i.instruction,
        is_prn: i.is_prn,
      })),
    };
  }

  protected check(): void {
    if (!this.items().length) {
      this.toast.warning('Tambahkan obat terlebih dahulu');
      return;
    }
    this.checking.set(true);
    this.api.post<CdssAlert[]>(`/emr/registrations/${this.ctx().registration.registration_id}/prescriptions/check`, this.body()).subscribe({
      next: (a) => {
        this.checking.set(false);
        this.alerts.set(a ?? []);
        this.checked.set(true);
        if (!a?.length) this.toast.success('Tidak ada peringatan CDSS');
      },
      error: (e: ApiError) => {
        this.checking.set(false);
        this.toast.error(e.message);
      },
    });
  }

  protected send(): void {
    if (!this.checked()) {
      this.check();
      return;
    }
    if (this.blocking() && !nz(this.head.controls.override_reason.value)) {
      this.toast.warning('Isi alasan override untuk peringatan berat sebelum mengirim resep');
      return;
    }
    this.sending.set(true);
    this.api.post<RxRow>(`/emr/registrations/${this.ctx().registration.registration_id}/prescriptions`, this.body()).subscribe({
      next: (rx) => {
        this.sending.set(false);
        this.items.set([]);
        this.invalidate();
        this.head.patchValue({ notes: null, override_reason: null, is_cito: false });
        this.toast.success(rx.status === 'DRAFT' ? `Resep ${rx.rx_no} menunggu verifikasi DPJP` : `Resep ${rx.rx_no} dikirim ke farmasi`);
        this.load(this.ctx().registration.registration_id);
      },
      error: (e: ApiError) => {
        this.sending.set(false);
        if (e.status === 409 && e.fields?.['override_reason']) this.check();
        this.toast.error(e.message);
      },
    });
  }

  protected canCancel(rx: RxRow): boolean {
    return !this.readonly() && (rx.status === 'DRAFT' || rx.status === 'DIORDER');
  }

  protected async cancel(rx: RxRow): Promise<void> {
    if (!(await this.confirm.ask({ title: 'Batalkan resep?', message: `${rx.rx_no} (${rx.items.length} obat)`, variant: 'danger', confirmText: 'Batalkan' }))) return;
    this.api.post(`/emr/prescriptions/${rx.id}/cancel`).subscribe({
      next: () => this.load(this.ctx().registration.registration_id),
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  protected rxTypeLabel(v: string): string {
    return RX_TYPES.find((t) => t.value === v)?.label ?? v;
  }
}
