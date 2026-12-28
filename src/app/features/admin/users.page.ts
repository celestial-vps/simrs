import { ChangeDetectionStrategy, Component, OnInit, inject, signal, viewChild } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { map } from 'rxjs';

import { HasPermissionDirective } from '../../core/directives/has-permission.directive';
import { ApiError, RoleItem, TableQuery, UserItem } from '../../core/models/api.models';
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
  AppSelectSearchComponent,
  AppStatusBadgeComponent,
  SelectOption,
  TableColumn,
  TableFilter,
  applyServerErrors,
} from '../../shared';

@Component({
  selector: 'app-users-page',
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
    AppSelectSearchComponent,
    AppCheckboxComponent,
    AppStatusBadgeComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Manajemen User" subtitle="Akun pengguna, role, dan status akses" [breadcrumbs]="[{ label: 'Administrasi Sistem' }, { label: 'User' }]">
      <app-button actions *hasPermission="'user.create'" (click)="openCreate()">Tambah User</app-button>
    </app-page-header>

    <app-data-table #table [columns]="columns" [loader]="load" [filters]="filters()" searchPlaceholder="Cari username, nama, email...">
      <ng-template appCell="is_active" let-row>
        <app-status-badge [status]="row.is_active" size="sm" />
        @if (row.locked_until) {
          <app-status-badge status="TERKUNCI" size="sm" class="ml-1" />
        }
      </ng-template>
      <ng-template appRowActions let-row>
        <app-button *hasPermission="'user.update'" size="sm" variant="ghost" (click)="openEdit(row)">Ubah</app-button>
        <app-button *hasPermission="'user.update'" size="sm" variant="ghost" (click)="resetPassword(row)">Reset</app-button>
        <app-button *hasPermission="'user.update'" size="sm" variant="ghost" (click)="toggleStatus(row)">{{ row.is_active ? 'Nonaktifkan' : 'Aktifkan' }}</app-button>
        <app-button *hasPermission="'user.delete'" size="sm" variant="ghost" (click)="remove(row)">Hapus</app-button>
      </ng-template>
    </app-data-table>

    <app-modal [(open)]="formOpen" [title]="editing() ? 'Ubah User' : 'Tambah User'" size="lg" [dismissible]="!saving()">
      <form class="grid grid-cols-1 gap-4 md:grid-cols-2" [formGroup]="form" (ngSubmit)="save()" id="user-form">
        <app-form-input label="Username" formControlName="username" [required]="true" [readonly]="!!editing()" hint="3-60 karakter" />
        <app-form-input label="Nama lengkap" formControlName="full_name" [required]="true" />
        <app-form-input label="Email" type="email" formControlName="email" />
        <app-form-input label="No. telepon" type="tel" formControlName="phone" />
        <app-select-search label="Role" formControlName="role_id" [options]="roleOptions()" [required]="true" placeholder="Pilih role" />
        @if (!editing()) {
          <app-form-input label="Password awal" type="password" formControlName="password" [required]="true" hint="Min. 8 karakter, huruf besar, kecil, dan angka" autocomplete="new-password" />
        }
        <div class="space-y-3 md:col-span-2">
          <app-checkbox formControlName="is_active" label="Akun aktif" variant="switch" />
          <app-checkbox formControlName="must_change_password" label="Wajib ganti password saat login berikutnya" />
        </div>
      </form>
      <ng-container footer>
        <app-button variant="secondary" [disabled]="saving()" (click)="formOpen.set(false)">Batal</app-button>
        <app-button type="submit" form="user-form" [loading]="saving()">Simpan</app-button>
      </ng-container>
    </app-modal>

    <app-modal [(open)]="tempPasswordOpen" title="Password sementara" size="sm">
      <p class="text-sm text-slate-600">Sampaikan password ini kepada <b>{{ tempFor() }}</b>. Password hanya ditampilkan sekali dan wajib diganti saat login.</p>
      <p class="mt-4 rounded-lg bg-slate-100 px-4 py-3 text-center font-mono text-lg font-semibold tracking-wider text-slate-900 select-all">{{ tempPassword() }}</p>
      <ng-container footer>
        <app-button (click)="tempPasswordOpen.set(false)">Selesai</app-button>
      </ng-container>
    </app-modal>
  `,
})
export class UsersPage implements OnInit {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly auth = inject(AuthService);
  private readonly table = viewChild.required<AppDataTableComponent<UserItem>>('table');

  protected readonly columns: TableColumn<UserItem>[] = [
    { key: 'username', label: 'Username', sortable: true, width: 'minmax(140px,1fr)' },
    { key: 'full_name', label: 'Nama', sortable: true, width: 'minmax(180px,1.5fr)' },
    { key: 'role.name', label: 'Role', width: 'minmax(160px,1fr)' },
    { key: 'email', label: 'Email', sortable: true, width: 'minmax(180px,1fr)' },
    { key: 'is_active', label: 'Status', width: '150px' },
    { key: 'last_login_at', label: 'Login terakhir', type: 'datetime', sortable: true, width: '170px' },
  ];

  protected readonly roleOptions = signal<SelectOption[]>([]);
  protected readonly filters = signal<TableFilter[]>([
    { key: 'is_active', label: 'Status', options: [{ value: 'true', label: 'Aktif' }, { value: 'false', label: 'Nonaktif' }] },
  ]);

  protected readonly formOpen = signal(false);
  protected readonly saving = signal(false);
  protected readonly editing = signal<UserItem | null>(null);
  protected readonly tempPasswordOpen = signal(false);
  protected readonly tempPassword = signal('');
  protected readonly tempFor = signal('');

  protected readonly form = this.fb.group({
    username: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(60)]],
    full_name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(150)]],
    email: ['', [Validators.email, Validators.maxLength(150)]],
    phone: ['', Validators.maxLength(30)],
    role_id: [null as number | null, Validators.required],
    password: [''],
    is_active: [true],
    must_change_password: [true],
  });

  protected readonly load = (q: TableQuery) => this.api.getPage<UserItem>('/users', q);

  ngOnInit(): void {
    this.api
      .getPage<RoleItem>('/roles', { page: 1, perPage: 200, filters: { is_active: 'true' } })
      .pipe(map((r) => r.items.map((x) => ({ value: x.id, label: x.name, description: x.code }))))
      .subscribe((opts) => {
        this.roleOptions.set(opts);
        this.filters.update((f) => [
          { key: 'role_id', label: 'Role', options: opts.map((o) => ({ value: String(o.value), label: o.label })) },
          ...f.filter((x) => x.key !== 'role_id'),
        ]);
      });
  }

  protected openCreate(): void {
    this.editing.set(null);
    this.form.reset({ username: '', full_name: '', email: '', phone: '', role_id: null, password: '', is_active: true, must_change_password: true });
    this.form.controls.username.enable();
    this.form.controls.password.setValidators([Validators.required, Validators.minLength(8)]);
    this.form.controls.password.updateValueAndValidity();
    this.formOpen.set(true);
  }

  protected openEdit(u: UserItem): void {
    this.editing.set(u);
    this.form.reset({
      username: u.username, full_name: u.full_name, email: u.email ?? '', phone: u.phone ?? '', role_id: u.role?.id ?? null,
      password: '', is_active: u.is_active, must_change_password: u.must_change_password,
    });
    this.form.controls.password.clearValidators();
    this.form.controls.password.updateValueAndValidity();
    this.formOpen.set(true);
  }

  protected save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const body = {
      full_name: v.full_name, email: v.email || null, phone: v.phone || null, role_id: v.role_id,
      is_active: v.is_active, must_change_password: v.must_change_password,
    };
    const current = this.editing();
    const req$ = current
      ? this.api.put<UserItem>(`/users/${current.id}`, body)
      : this.api.post<UserItem>('/users', { ...body, username: v.username, password: v.password });
    this.saving.set(true);
    req$.subscribe({
      next: () => {
        this.saving.set(false);
        this.formOpen.set(false);
        this.toast.success(current ? 'User diperbarui' : 'User ditambahkan');
        this.table().reload();
      },
      error: (e: ApiError) => {
        this.saving.set(false);
        const rest = applyServerErrors(this.form, e);
        this.toast.error(rest.length ? rest.join('; ') : e.message);
      },
    });
  }

  protected async resetPassword(u: UserItem): Promise<void> {
    const ok = await this.confirm.ask({
      title: 'Reset password?', message: `Password ${u.username} akan diganti dengan password sementara dan semua sesinya dicabut.`,
      variant: 'warning', confirmText: 'Reset password',
    });
    if (!ok) return;
    this.api.post<{ temporary_password: string }>(`/users/${u.id}/reset-password`, {}).subscribe({
      next: (r) => {
        this.tempFor.set(u.username);
        this.tempPassword.set(r.temporary_password);
        this.tempPasswordOpen.set(true);
      },
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  protected async toggleStatus(u: UserItem): Promise<void> {
    if (u.id === this.auth.user()?.id) {
      this.toast.warning('Anda tidak dapat mengubah status akun sendiri');
      return;
    }
    const ok = await this.confirm.ask({
      title: u.is_active ? 'Nonaktifkan user?' : 'Aktifkan user?',
      message: u.is_active ? `${u.username} tidak dapat login dan sesi aktifnya dicabut.` : `${u.username} dapat login kembali.`,
      variant: u.is_active ? 'warning' : 'primary',
    });
    if (!ok) return;
    this.api.patch(`/users/${u.id}/status`, { is_active: !u.is_active }).subscribe({
      next: () => {
        this.toast.success('Status user diperbarui');
        this.table().reload();
      },
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  protected async remove(u: UserItem): Promise<void> {
    const ok = await this.confirm.ask({ title: 'Hapus user?', message: `Akun ${u.username} akan dihapus (soft delete).`, variant: 'danger', confirmText: 'Hapus' });
    if (!ok) return;
    this.api.delete(`/users/${u.id}`).subscribe({
      next: () => {
        this.toast.success('User dihapus');
        this.table().reload();
      },
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }
}
