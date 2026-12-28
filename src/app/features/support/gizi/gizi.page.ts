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
  AppCardWidgetComponent,
  AppCellDirective,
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
  applyServerErrors,
} from '../../../shared';
import { ageOf, fmtDate, fmtDateTime, nn, nz, todayLocal } from '../../clinical/clinical.models';
import { DietOrderRow, DietType, MEAL_STATUSES, MEAL_TIMES, MealList, MealRow, NutritionPatient, NutritionWard, TEXTURES } from '../support.models';

/** Instalasi Gizi: order diet pasien rawat inap, jadwal saji & rekap produksi dapur, distribusi dan pencatatan sisa makanan. */
@Component({
  selector: 'app-gizi-page',
  imports: [
    ReactiveFormsModule,
    HasPermissionDirective,
    AppPageHeaderComponent,
    AppButtonComponent,
    AppCardWidgetComponent,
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
  templateUrl: './gizi.page.html',
  styleUrls: ['../../page-common.css', './gizi.page.css'],
})
export class GiziPage {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);

  protected readonly ageOf = ageOf;
  protected readonly fmtDate = fmtDate;
  protected readonly fmt = fmtDateTime;
  protected readonly textures = TEXTURES;
  protected readonly mealTimes = MEAL_TIMES;
  protected readonly mealStatuses = MEAL_STATUSES;

  protected readonly tab = signal('diet');
  protected readonly tabs: TabItem[] = [
    { key: 'diet', label: 'Order diet pasien' },
    { key: 'meals', label: 'Jadwal saji & distribusi' },
  ];
  protected readonly saving = signal(false);

  // ---------------------------------------------------------------- diet
  protected readonly wards = signal<NutritionWard[]>([]);
  protected readonly wardOptions = computed<SelectOption[]>(() => this.wards().map((w) => ({ value: w.id, label: w.name, description: `${w.patients} pasien - ${w.without_diet} tanpa diet` })));
  protected readonly wardCtl = this.fb.control<number | null>(null);
  protected readonly withoutDiet = computed(() => this.wards().reduce((a, w) => a + w.without_diet, 0));
  protected readonly totalPatients = computed(() => this.wards().reduce((a, w) => a + w.patients, 0));
  protected readonly patients = signal<NutritionPatient[]>([]);
  protected readonly dietTypes = signal<DietType[]>([]);
  protected readonly dietOptions = computed<SelectOption[]>(() => this.dietTypes().map((d) => ({ value: d.id, label: d.name, description: [d.code, d.kcal_target ? `${d.kcal_target} kkal` : '', d.restrictions ?? ''].filter(Boolean).join(' - ') })));
  protected readonly columns: TableColumn<NutritionPatient>[] = [
    { key: 'bed_code', label: 'Bed', width: '110px' },
    { key: 'patient_name', label: 'Pasien', width: 'minmax(190px,1.6fr)' },
    { key: 'ward_name', label: 'Bangsal', width: 'minmax(130px,1fr)' },
    { key: 'diet_name', label: 'Diet aktif', width: 'minmax(170px,1.3fr)' },
    { key: 'food_allergies', label: 'Alergi makanan', width: 'minmax(130px,1fr)' },
  ];
  protected readonly target = signal<NutritionPatient | null>(null);
  protected readonly history = signal<DietOrderRow[]>([]);
  protected readonly orderOpen = signal(false);
  protected readonly orderForm = this.fb.group({
    diet_type_id: this.fb.control<number | null>(null, Validators.required),
    texture: this.fb.control<string | null>('BIASA', Validators.required),
    food_allergies: this.fb.control<string | null>(null),
    start_date: this.fb.control<string | null>(todayLocal()),
    end_date: this.fb.control<string | null>(null),
  });

  // ---------------------------------------------------------------- saji
  protected readonly mealDate = this.fb.control<string | null>(todayLocal());
  protected readonly mealTimeCtl = this.fb.control<string | null>(null);
  protected readonly mealWardCtl = this.fb.control<number | null>(null);
  protected readonly meals = signal<MealList | null>(null);
  protected readonly selectedMeals = signal<Set<number>>(new Set());
  protected readonly mealColumns: TableColumn<MealRow>[] = [
    { key: 'pick', label: '', width: '48px' },
    { key: 'meal_time', label: 'Waktu', width: '100px' },
    { key: 'bed', label: 'Bed', width: '120px', value: (m) => `${m.ward_name ?? ''} ${m.bed_code ?? ''}` },
    { key: 'patient_name', label: 'Pasien', width: 'minmax(170px,1.4fr)' },
    { key: 'diet_name', label: 'Diet / tekstur', width: 'minmax(170px,1.3fr)' },
    { key: 'menu_text', label: 'Menu', width: 'minmax(150px,1fr)' },
    { key: 'portion_eaten_pct', label: 'Dimakan', width: '110px' },
    { key: 'status', label: 'Status', width: '130px' },
  ];
  protected readonly portionOpen = signal(false);
  protected readonly portionTarget = signal<MealRow | null>(null);
  protected readonly portionCtl = this.fb.control<string | null>('100');
  protected readonly portionOptions: SelectOption[] = ['100', '75', '50', '25', '0'].map((v) => ({ value: v, label: v === '0' ? 'Tidak dimakan (0%)' : `${v}%` }));

  constructor() {
    this.api.get<DietType[]>('/gizi/diet-types').subscribe((d) => this.dietTypes.set(d ?? []));
    this.loadWards();
    this.loadPatients();
    this.loadMeals();
    this.wardCtl.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.loadPatients());
    this.mealDate.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.loadMeals());
    this.mealTimeCtl.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.loadMeals());
    this.mealWardCtl.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.loadMeals());
  }

  private loadWards(): void {
    this.api.get<NutritionWard[]>('/gizi/wards').subscribe((w) => this.wards.set(w ?? []));
  }

  protected loadPatients(): void {
    this.api.get<NutritionPatient[]>('/gizi/patients', { ward_id: this.wardCtl.value ?? undefined }).subscribe((p) => this.patients.set(p ?? []));
  }

  protected loadMeals(): void {
    this.selectedMeals.set(new Set());
    this.api
      .get<MealList>('/gizi/meals', { date: this.mealDate.value ?? undefined, meal_time: this.mealTimeCtl.value ?? undefined, ward_id: this.mealWardCtl.value ?? undefined })
      .subscribe({ next: (m) => this.meals.set(m), error: () => this.meals.set(null) });
  }

  private fail(e: ApiError, form?: Parameters<typeof applyServerErrors>[0]): void {
    this.saving.set(false);
    const left = form ? applyServerErrors(form, e) : [];
    left.forEach((m) => this.toast.error(m));
    if (!form || !Object.keys(e.fields).length) this.toast.error(e.message);
  }

  protected openOrder(p: NutritionPatient): void {
    this.target.set(p);
    this.orderForm.reset({
      diet_type_id: p.diet_type_id,
      texture: p.texture ?? 'BIASA',
      food_allergies: p.food_allergies ?? p.allergy_summary,
      start_date: todayLocal(),
      end_date: null,
    });
    this.api.get<DietOrderRow[]>(`/gizi/registrations/${p.registration_id}/diet-orders`).subscribe((h) => this.history.set(h ?? []));
    this.orderOpen.set(true);
  }

  protected saveOrder(): void {
    const p = this.target();
    if (!p || this.orderForm.invalid) {
      this.orderForm.markAllAsTouched();
      return;
    }
    const v = this.orderForm.getRawValue();
    this.saving.set(true);
    this.api
      .post<NutritionPatient>('/gizi/diet-orders', { registration_id: p.registration_id, diet_type_id: v.diet_type_id, texture: v.texture, food_allergies: nz(v.food_allergies), start_date: nz(v.start_date), end_date: nz(v.end_date) })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.orderOpen.set(false);
          this.toast.success('Order diet tersimpan; order lama otomatis diselesaikan');
          this.loadPatients();
          this.loadWards();
        },
        error: (e: ApiError) => this.fail(e, this.orderForm),
      });
  }

  protected async stopOrder(p: NutritionPatient): Promise<void> {
    if (!p.diet_order_id) return;
    if (!(await this.confirm.ask({ title: 'Hentikan diet?', message: `${p.diet_name} untuk ${p.patient_name}. Jadwal saji mulai besok dihapus.`, variant: 'warning', confirmText: 'Hentikan' }))) return;
    this.api.post(`/gizi/diet-orders/${p.diet_order_id}/stop`, { status: 'SELESAI' }).subscribe({
      next: () => {
        this.orderOpen.set(false);
        this.loadPatients();
        this.loadWards();
      },
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  protected generate(): void {
    const date = this.mealDate.value ?? todayLocal();
    this.saving.set(true);
    this.api.post<{ orders: number; created: number; skipped_existing: number; fasting: number }>('/gizi/meals/generate', { date }).subscribe({
      next: (r) => {
        this.saving.set(false);
        this.toast.success(`${r.created} porsi dibuat dari ${r.orders} order (${r.skipped_existing} sudah ada, ${r.fasting} puasa)`);
        this.loadMeals();
      },
      error: (e: ApiError) => this.fail(e),
    });
  }

  protected isPicked(id: number): boolean {
    return this.selectedMeals().has(id);
  }

  protected togglePick(id: number): void {
    const s = new Set(this.selectedMeals());
    if (s.has(id)) s.delete(id);
    else s.add(id);
    this.selectedMeals.set(s);
  }

  protected pickAll(status: string): void {
    this.selectedMeals.set(new Set((this.meals()?.items ?? []).filter((m) => m.status === status).map((m) => m.id)));
  }

  protected bulk(status: 'DISIAPKAN' | 'DIANTAR'): void {
    const ids = [...this.selectedMeals()];
    if (!ids.length) {
      this.toast.warning('Pilih porsi terlebih dahulu');
      return;
    }
    this.saving.set(true);
    this.api.post<{ updated: number }>('/gizi/meals/bulk-status', { ids, status }).subscribe({
      next: (r) => {
        this.saving.set(false);
        this.toast.success(`${r.updated} porsi ${status.toLowerCase()}`);
        this.loadMeals();
      },
      error: (e: ApiError) => this.fail(e),
    });
  }

  protected setStatus(m: MealRow, status: string): void {
    this.api.patch<MealRow>(`/gizi/meals/${m.id}`, { status }).subscribe({ next: () => this.loadMeals(), error: (e: ApiError) => this.toast.error(e.message) });
  }

  protected openPortion(m: MealRow): void {
    this.portionTarget.set(m);
    this.portionCtl.setValue(m.portion_eaten_pct === null ? '100' : String(m.portion_eaten_pct));
    this.portionOpen.set(true);
  }

  protected savePortion(): void {
    const m = this.portionTarget();
    if (!m) return;
    this.api.patch<MealRow>(`/gizi/meals/${m.id}`, { portion_eaten_pct: nn(this.portionCtl.value) }).subscribe({
      next: () => {
        this.portionOpen.set(false);
        this.loadMeals();
      },
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  protected print(): void {
    window.print();
  }
}
