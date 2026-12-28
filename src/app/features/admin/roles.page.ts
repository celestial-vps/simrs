import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { FormBuilder, FormControl, FormRecord, ReactiveFormsModule, Validators } from '@angular/forms';

import { HasPermissionDirective } from '../../core/directives/has-permission.directive';
import { ApiError, PermissionGroup, RoleItem, TableQuery } from '../../core/models/api.models';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { ToastService } from '../../core/services/toast.service';
import {
  AppButtonComponent,
  AppCellDirective,
  AppCheckboxComponent,
  AppDataTableComponent,
  AppFormInputComponent,
  AppModalComponent,
  AppPageHeaderComponent,
  AppRowActionsDirective,
  AppStatusBadgeComponent,
  TableColumn,
  applyServerErrors,
} from '../../shared';

@Component({
  selector: 'app-roles-page',
  imports: [
    ReactiveFormsModule,
    HasPermissionDirective,
    AppPageHeaderComponent,
    AppDataTableComponent,
    AppCellDirective,
    AppRowActionsDirective,
    AppButtonComponent,
    AppModalComponent,
    AppFormInputComponent,
    AppCheckboxComponent,
    AppStatusBadgeComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Role & Permission" subtitle="Hak akses granular per modul.aksi" [breadcrumbs]="[{ label: 'Administrasi Sistem' }, { label: 'Role' }]">
      <app-button actions *hasPermission="'role.create'" (click)="openCreate()">Tambah Role</app-button>
    </app-page-header>

    <app-data-table #table [columns]="columns" [loader]="load" searchPlaceholder="Cari kode atau nama role...">
      <ng-template appCell="is_active" let-row>
        <app-status-badge [status]="row.is_active" size="sm" />
        @if (row.is_system) {
          <app-status-badge status="SISTEM" label="Bawaan" tone="blue" size="sm" class="ml-1" />
        }
      </ng-template>
      <ng-template appRowActions let-row>
        <app-button *hasPermission="'role.update'" size="sm" variant="ghost" [disabled]="row.code === 'SUPERADMIN'" (click)="openMatrix(row)">Permission</app-button>
        <app-button *hasPermission="'role.update'" size="sm" variant="ghost" (click)="openEdit(row)">Ubah</app-button>
        <app-button *hasPermission="'role.delete'" size="sm" variant="ghost" [disabled]="row.is_system" (click)="remove(row)">Hapus</app-button>
      </ng-template>
    </app-data-table>

    <app-modal [(open)]="formOpen" [title]="editing() ? 'Ubah Role' : 'Tambah Role'" [dismissible]="!saving()">
      <form class="space-y-4" [formGroup]="form" (ngSubmit)="save()" id="role-form">
        <app-form-input label="Kode" formControlName="code" [required]="true" [readonly]="!!editing()" hint="Huruf besar, angka, underscore. Contoh: PERAWAT_ICU" />
        <app-form-input label="Nama" formControlName="name" [required]="true" />
        <app-form-input label="Deskripsi" type="textarea" formControlName="description" [rows]="3" />
        <app-checkbox formControlName="is_active" label="Role aktif" variant="switch" />
      </form>
      <ng-container footer>
        <app-button variant="secondary" [disabled]="saving()" (click)="formOpen.set(false)">Batal</app-button>
        <app-button type="submit" form="role-form" [loading]="saving()">Simpan</app-button>
      </ng-container>
    </app-modal>

    <app-modal [(open)]="matrixOpen" [title]="'Permission: ' + (matrixRole()?.name ?? '')" [subtitle]="selectedCount() + ' permission dipilih'" size="xl" [dismissible]="!saving()">
      <div class="mb-4">
        <app-form-input placeholder="Filter modul atau permission..." [formControl]="matrixFilter" />
      </div>
      @if (matrixLoading()) {
        <p class="py-8 text-center text-sm text-slate-500">Memuat permission...</p>
      } @else {
        <div class="grid grid-cols-1 gap-3 lg:grid-cols-2" [formGroup]="matrix">
          @for (g of visibleGroups(); track g.module) {
            <section class="rounded-lg border border-slate-200">
              <header class="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-3 py-2">
                <h3 class="text-sm font-semibold text-slate-800">{{ moduleLabel(g.module) }}</h3>
                <div class="flex gap-1">
                  <app-button size="sm" variant="ghost" (click)="setGroup(g, true)">Semua</app-button>
                  <app-button size="sm" variant="ghost" (click)="setGroup(g, false)">Kosongkan</app-button>
                </div>
              </header>
              <div class="grid grid-cols-2 gap-x-4 gap-y-2 p-3 sm:grid-cols-3">
                @for (p of g.permissions; track p.id) {
                  <app-checkbox [formControlName]="'p' + p.id" [label]="p.action" [hint]="canGrant(p.code) ? '' : 'Tidak dapat Anda berikan'" />
                }
              </div>
            </section>
          }
        </div>
      }
      <ng-container footer>
        <app-button variant="secondary" [disabled]="saving()" (click)="matrixOpen.set(false)">Batal</app-button>
        <app-button [loading]="saving()" (click)="saveMatrix()">Simpan permission</app-button>
      </ng-container>
    </app-modal>
  `,
})
export class RolesPage {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly auth = inject(AuthService);
  private readonly table = viewChild.required<AppDataTableComponent<RoleItem>>('table');

  protected readonly columns: TableColumn<RoleItem>[] = [
    { key: 'code', label: 'Kode', sortable: true, width: 'minmax(160px,1fr)' },
    { key: 'name', label: 'Nama', sortable: true, width: 'minmax(200px,1.5fr)' },
    { key: 'user_count', label: 'User', type: 'number', width: '90px' },
    { key: 'permission_count', label: 'Permission', type: 'number', width: '120px' },
    { key: 'is_active', label: 'Status', width: '170px' },
  ];

  protected readonly formOpen = signal(false);
  protected readonly saving = signal(false);
  protected readonly editing = signal<RoleItem | null>(null);
  protected readonly form = this.fb.nonNullable.group({
    code: ['', [Validators.required, Validators.pattern(/^[A-Z][A-Z0-9_]{1,49}$/)]],
    name: ['', [Validators.required, Validators.maxLength(100)]],
    description: [''],
    is_active: [true],
  });

  protected readonly matrixOpen = signal(false);
  protected readonly matrixLoading = signal(false);
  protected readonly matrixRole = signal<RoleItem | null>(null);
  protected readonly groups = signal<PermissionGroup[]>([]);
  protected readonly matrix = new FormRecord<FormControl<boolean>>({});
  protected readonly matrixFilter = new FormControl('', { nonNullable: true });
  private readonly filterText = signal('');
  private readonly selectedTick = signal(0);

  protected readonly visibleGroups = computed(() => {
    const q = this.filterText().trim().toLowerCase();
    if (!q) return this.groups();
    return this.groups()
      .map((g) => (g.module.includes(q) ? g : { ...g, permissions: g.permissions.filter((p) => p.code.includes(q)) }))
      .filter((g) => g.permissions.length);
  });

  protected readonly selectedCount = computed(() => {
    this.selectedTick();
    return Object.values(this.matrix.getRawValue()).filter(Boolean).length;
  });

  protected readonly load = (q: TableQuery) => this.api.getPage<RoleItem>('/roles', q);

  constructor() {
    this.matrixFilter.valueChanges.subscribe((v) => this.filterText.set(v));
    this.matrix.valueChanges.subscribe(() => this.selectedTick.update((n) => n + 1));
  }

  protected moduleLabel(m: string): string {
    return m.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  }

  protected canGrant(code: string): boolean {
    return this.auth.user()?.role.code === 'SUPERADMIN' || this.auth.has(code);
  }

  protected openCreate(): void {
    this.editing.set(null);
    this.form.reset({ code: '', name: '', description: '', is_active: true });
    this.formOpen.set(true);
  }

  protected openEdit(r: RoleItem): void {
    this.editing.set(r);
    this.form.reset({ code: r.code, name: r.name, description: r.description ?? '', is_active: r.is_active });
    this.formOpen.set(true);
  }

  protected save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const current = this.editing();
    const req$ = current
      ? this.api.put<RoleItem>(`/roles/${current.id}`, { name: v.name, description: v.description || null, is_active: v.is_active })
      : this.api.post<RoleItem>('/roles', { code: v.code, name: v.name, description: v.description || null, is_active: v.is_active });
    this.saving.set(true);
    req$.subscribe({
      next: () => {
        this.saving.set(false);
        this.formOpen.set(false);
        this.toast.success(current ? 'Role diperbarui' : 'Role ditambahkan');
        this.table().reload();
      },
      error: (e: ApiError) => {
        this.saving.set(false);
        const rest = applyServerErrors(this.form, e);
        this.toast.error(rest.length ? rest.join('; ') : e.message);
      },
    });
  }

  protected openMatrix(r: RoleItem): void {
    this.matrixRole.set(r);
    this.matrixFilter.setValue('');
    this.matrixOpen.set(true);
    this.matrixLoading.set(true);
    const ensureGroups = this.groups().length
      ? Promise.resolve(this.groups())
      : new Promise<PermissionGroup[]>((resolve, reject) =>
          this.api.get<PermissionGroup[]>('/permissions/grouped').subscribe({ next: resolve, error: reject }),
        );
    ensureGroups
      .then((groups) => {
        if (!this.groups().length) {
          this.groups.set(groups);
          for (const g of groups) {
            for (const p of g.permissions) this.matrix.addControl('p' + p.id, new FormControl(false, { nonNullable: true }));
          }
        }
        this.api.get<RoleItem>(`/roles/${r.id}`).subscribe({
          next: (detail) => {
            const selected = new Set(detail.permission_ids ?? []);
            const patch: Record<string, boolean> = {};
            for (const g of this.groups()) for (const p of g.permissions) patch['p' + p.id] = selected.has(p.id);
            this.matrix.setValue(patch);
            for (const g of this.groups()) {
              for (const p of g.permissions) {
                const c = this.matrix.controls['p' + p.id];
                if (this.canGrant(p.code)) c.enable({ emitEvent: false });
                else c.disable({ emitEvent: false });
              }
            }
            this.matrixLoading.set(false);
          },
          error: (e: ApiError) => {
            this.matrixLoading.set(false);
            this.toast.error(e.message);
          },
        });
      })
      .catch((e: ApiError) => {
        this.matrixLoading.set(false);
        this.toast.error(e.message);
      });
  }

  protected setGroup(g: PermissionGroup, value: boolean): void {
    for (const p of g.permissions) {
      const c = this.matrix.controls['p' + p.id];
      if (c.enabled) c.setValue(value);
    }
  }

  protected saveMatrix(): void {
    const role = this.matrixRole();
    if (!role) return;
    const ids = Object.entries(this.matrix.getRawValue())
      .filter(([, v]) => v)
      .map(([k]) => Number(k.slice(1)));
    this.saving.set(true);
    this.api.put<RoleItem>(`/roles/${role.id}/permissions`, { permission_ids: ids }).subscribe({
      next: () => {
        this.saving.set(false);
        this.matrixOpen.set(false);
        this.toast.success('Permission role disimpan dan langsung berlaku pada sesi aktif');
        this.table().reload();
      },
      error: (e: ApiError) => {
        this.saving.set(false);
        this.toast.error(e.message);
      },
    });
  }

  protected async remove(r: RoleItem): Promise<void> {
    const ok = await this.confirm.ask({ title: 'Hapus role?', message: `Role ${r.name} akan dihapus.`, variant: 'danger', confirmText: 'Hapus' });
    if (!ok) return;
    this.api.delete(`/roles/${r.id}`).subscribe({
      next: () => {
        this.toast.success('Role dihapus');
        this.table().reload();
      },
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }
}
