import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { interval } from 'rxjs';

import { HasPermissionDirective } from '../../../core/directives/has-permission.directive';
import { ApiError } from '../../../core/models/api.models';
import { ApiService } from '../../../core/services/api.service';
import { ToastService } from '../../../core/services/toast.service';
import {
  AppButtonComponent,
  AppCardWidgetComponent,
  AppCheckboxComponent,
  AppFormInputComponent,
  AppModalComponent,
  AppPageHeaderComponent,
  AppSelectSearchComponent,
  AppTabsComponent,
  SelectOption,
  TabItem,
  applyServerErrors,
} from '../../../shared';
import { AllergyRow, EmrContext, ageOf, fmtTime, nn, nz } from '../clinical.models';
import { CpptPanelComponent } from '../panels/cppt-panel/cppt-panel.component';
import { DiagnosisPanelComponent } from '../panels/diagnosis-panel/diagnosis-panel.component';
import { OrdersPanelComponent } from '../panels/orders-panel/orders-panel.component';
import { PatientBannerComponent } from '../panels/patient-banner/patient-banner.component';
import { RxPanelComponent } from '../panels/rx-panel/rx-panel.component';
import { VitalsPanelComponent } from '../panels/vitals-panel/vitals-panel.component';

interface BoardItem {
  registration_id: number;
  registration_no: string;
  registration_at: string;
  status: string;
  medical_record_no: string;
  patient_name: string;
  gender: string;
  birth_date: string;
  payer_name: string;
  doctor_name: string | null;
  level: number | null;
  color: string | null;
  chief_complaint: string | null;
  triaged_at: string | null;
  seen_by_doctor_at: string | null;
  response_minutes: number | null;
  waiting_minutes: number;
  target_minutes: number;
  is_overdue: boolean;
  active_code: string | null;
}

interface BoardSummary {
  items: BoardItem[];
  by_color: Record<string, number>;
  untriaged: number;
  avg_response_minutes: number;
}

interface Activation {
  id: number;
  registration_id: number | null;
  patient_name: string | null;
  code_type: string;
  location: string;
  activated_by_name: string | null;
  activated_at: string;
  team_arrived_at: string | null;
  response_seconds: number | null;
  ended_at: string | null;
  outcome: string | null;
}

const ZONES = [
  { key: 'MERAH', title: 'Zona Merah - Resusitasi', cls: 'zone-red' },
  { key: 'KUNING', title: 'Zona Kuning - Urgen', cls: 'zone-yellow' },
  { key: 'HIJAU', title: 'Zona Hijau - Non-urgen', cls: 'zone-green' },
  { key: 'HITAM', title: 'Hitam - DOA', cls: 'zone-black' },
  { key: 'BELUM', title: 'Belum ditriase', cls: 'zone-none' },
];

const CODES = ['CODE_BLUE', 'CODE_STROKE', 'CODE_STEMI', 'CODE_SEPSIS', 'CODE_TRAUMA', 'CODE_OBSTETRI', 'CODE_RED', 'CODE_PINK'];

/** IGD: papan triase Merah/Kuning/Hijau/Hitam, response time, aktivasi Code Blue/Stroke, dan workspace pasien. */
@Component({
  selector: 'app-igd-page',
  imports: [
    ReactiveFormsModule,
    HasPermissionDirective,
    AppPageHeaderComponent,
    AppCardWidgetComponent,
    AppButtonComponent,
    AppCheckboxComponent,
    AppFormInputComponent,
    AppModalComponent,
    AppSelectSearchComponent,
    AppTabsComponent,
    PatientBannerComponent,
    VitalsPanelComponent,
    CpptPanelComponent,
    DiagnosisPanelComponent,
    OrdersPanelComponent,
    RxPanelComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './igd.page.html',
  styleUrls: ['../../page-common.css', './igd.page.css'],
})
export class IgdPage implements OnInit {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly zones = ZONES;
  protected readonly ageOf = ageOf;
  protected readonly fmtTime = fmtTime;
  protected readonly board = signal<BoardSummary | null>(null);
  protected readonly activations = signal<Activation[]>([]);
  protected readonly search = signal('');
  protected readonly byZone = computed(() => {
    const m: Record<string, BoardItem[]> = { MERAH: [], KUNING: [], HIJAU: [], HITAM: [], BELUM: [] };
    for (const it of this.board()?.items ?? []) m[it.color ?? 'BELUM'].push(it);
    return m;
  });

  // ---------------------------------------------------------------- triase
  protected readonly triageOpen = signal(false);
  protected readonly triageTarget = signal<BoardItem | null>(null);
  protected readonly saving = signal(false);
  protected readonly levels: SelectOption[] = [
    { value: 1, label: 'ESI 1 - Resusitasi (Merah)' },
    { value: 2, label: 'ESI 2 - Emergensi (Merah)' },
    { value: 3, label: 'ESI 3 - Urgen (Kuning)' },
    { value: 4, label: 'ESI 4 - Kurang urgen (Hijau)' },
    { value: 5, label: 'ESI 5 - Tidak urgen (Hijau)' },
  ];
  protected readonly arrivals: SelectOption[] = ['JALAN', 'KURSI_RODA', 'BRANKAR', 'AMBULANS', 'RUJUKAN'].map((v) => ({ value: v, label: v.replace('_', ' ').toLowerCase() }));
  protected readonly triageForm = this.fb.group({
    level: this.fb.control<number | null>(3, Validators.required),
    death_on_arrival: this.fb.control(false, { nonNullable: true }),
    chief_complaint: this.fb.control<string | null>(null, [Validators.required, Validators.minLength(3)]),
    mechanism_of_injury: this.fb.control<string | null>(null),
    arrival_mode: this.fb.control<string | null>(null),
    needs_resources: this.fb.control<number | null>(null),
    systolic: this.fb.control<number | null>(null),
    diastolic: this.fb.control<number | null>(null),
    heart_rate: this.fb.control<number | null>(null),
    respiratory_rate: this.fb.control<number | null>(null),
    spo2: this.fb.control<number | null>(null),
    temperature_c: this.fb.control<number | null>(null),
    gcs_eye: this.fb.control<number | null>(null),
    gcs_verbal: this.fb.control<number | null>(null),
    gcs_motor: this.fb.control<number | null>(null),
    pain_score: this.fb.control<number | null>(null),
  });

  // ---------------------------------------------------------------- kode darurat
  protected readonly codeOpen = signal(false);
  protected readonly codeOptions: SelectOption[] = CODES.map((c) => ({ value: c, label: c.replace('_', ' ') }));
  protected readonly codeForm = this.fb.group({
    code_type: this.fb.control<string | null>('CODE_BLUE', Validators.required),
    location: this.fb.control<string | null>('IGD - Zona Merah', [Validators.required, Validators.minLength(2)]),
    registration_id: this.fb.control<number | null>(null),
    notes: this.fb.control<string | null>(null),
  });
  protected readonly patientOptions = computed<SelectOption[]>(() => (this.board()?.items ?? []).map((i) => ({ value: i.registration_id, label: i.patient_name, description: i.medical_record_no })));
  protected readonly endOpen = signal(false);
  protected readonly endTarget = signal<Activation | null>(null);
  protected readonly endForm = this.fb.group({
    outcome: this.fb.control<string | null>(null, Validators.required),
    door_to_needle_minutes: this.fb.control<number | null>(null),
    notes: this.fb.control<string | null>(null),
  });

  // ---------------------------------------------------------------- workspace
  protected readonly ctx = signal<EmrContext | null>(null);
  protected readonly tab = signal('ttv');
  protected readonly tabs: TabItem[] = [
    { key: 'ttv', label: 'Tanda vital' },
    { key: 'cppt', label: 'CPPT' },
    { key: 'diagnosis', label: 'Diagnosis & tindakan' },
    { key: 'penunjang', label: 'Order penunjang' },
    { key: 'resep', label: 'e-Resep IGD' },
  ];

  ngOnInit(): void {
    this.refresh();
    interval(30000)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if (!this.ctx()) this.refresh();
      });
  }

  protected refresh(): void {
    this.api.get<BoardSummary>('/igd/board', { active: true, search: this.search() || undefined }).subscribe((b) => this.board.set(b));
    this.api.get<Activation[]>('/igd/activations', { active: true }).subscribe((a) => this.activations.set(a ?? []));
  }

  protected onSearch(v: string): void {
    this.search.set(v.trim());
    this.refresh();
  }

  protected openTriage(it: BoardItem): void {
    this.triageTarget.set(it);
    this.triageForm.reset({ level: it.level ?? 3, death_on_arrival: it.color === 'HITAM', chief_complaint: it.chief_complaint });
    this.triageOpen.set(true);
  }

  protected saveTriage(): void {
    const t = this.triageTarget();
    if (!t || this.triageForm.invalid) {
      this.triageForm.markAllAsTouched();
      return;
    }
    const v = this.triageForm.getRawValue();
    const body: Record<string, unknown> = { method: 'ESI', level: v.level, death_on_arrival: v.death_on_arrival, chief_complaint: v.chief_complaint };
    body['mechanism_of_injury'] = nz(v.mechanism_of_injury);
    body['arrival_mode'] = v.arrival_mode;
    for (const k of ['needs_resources', 'systolic', 'diastolic', 'heart_rate', 'respiratory_rate', 'spo2', 'temperature_c', 'gcs_eye', 'gcs_verbal', 'gcs_motor', 'pain_score'] as const) body[k] = nn(v[k]);
    this.saving.set(true);
    this.api.put<BoardItem>(`/igd/registrations/${t.registration_id}/triage`, body).subscribe({
      next: (r) => {
        this.saving.set(false);
        this.triageOpen.set(false);
        this.toast.success(`Triase ${r.color}`);
        this.refresh();
      },
      error: (e: ApiError) => {
        this.saving.set(false);
        applyServerErrors(this.triageForm, e).forEach((m) => this.toast.error(m));
        if (!Object.keys(e.fields).length) this.toast.error(e.message);
      },
    });
  }

  protected seen(it: BoardItem): void {
    this.api.post<BoardItem>(`/igd/registrations/${it.registration_id}/seen`).subscribe({
      next: (r) => {
        this.toast.success(`Response time ${r.response_minutes ?? 0} menit`);
        this.refresh();
      },
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  protected openCode(it?: BoardItem): void {
    this.codeForm.reset({ code_type: 'CODE_BLUE', location: 'IGD - Zona Merah', registration_id: it?.registration_id ?? null, notes: null });
    this.codeOpen.set(true);
  }

  protected activate(): void {
    if (this.codeForm.invalid) {
      this.codeForm.markAllAsTouched();
      return;
    }
    const v = this.codeForm.getRawValue();
    this.saving.set(true);
    this.api.post<Activation>('/igd/activations', { ...v, notes: nz(v.notes) }).subscribe({
      next: (a) => {
        this.saving.set(false);
        this.codeOpen.set(false);
        this.toast.warning(`${a.code_type.replace('_', ' ')} diaktifkan di ${a.location}`, 'Kode darurat');
        this.refresh();
      },
      error: (e: ApiError) => {
        this.saving.set(false);
        this.toast.error(e.message);
      },
    });
  }

  protected teamArrived(a: Activation): void {
    this.api.post(`/igd/activations/${a.id}`, { action: 'TEAM_ARRIVED' }).subscribe({
      next: () => this.refresh(),
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  protected openEnd(a: Activation): void {
    this.endTarget.set(a);
    this.endForm.reset();
    this.endOpen.set(true);
  }

  protected endCode(): void {
    const a = this.endTarget();
    if (!a || this.endForm.invalid) {
      this.endForm.markAllAsTouched();
      return;
    }
    const v = this.endForm.getRawValue();
    this.api.post(`/igd/activations/${a.id}`, { action: 'END', outcome: v.outcome, door_to_needle_minutes: nn(v.door_to_needle_minutes), notes: nz(v.notes) }).subscribe({
      next: () => {
        this.endOpen.set(false);
        this.toast.success('Aktivasi diakhiri');
        this.refresh();
      },
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  protected elapsed(iso: string): number {
    return Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  }

  protected openWorkspace(it: BoardItem): void {
    this.api.get<EmrContext>(`/emr/registrations/${it.registration_id}/context`).subscribe({
      next: (c) => {
        this.ctx.set(c);
        this.tab.set('ttv');
      },
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  protected closeWorkspace(): void {
    this.ctx.set(null);
    this.refresh();
  }

  protected onAllergies(list: AllergyRow[]): void {
    const c = this.ctx();
    if (c) this.ctx.set({ ...c, allergies: list });
  }
}
