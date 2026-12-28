import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router } from '@angular/router';

import { ApiError } from '../../core/models/api.models';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { AppButtonComponent, AppFormInputComponent, AppPageHeaderComponent, applyServerErrors } from '../../shared';

function passwordPolicy(c: AbstractControl): ValidationErrors | null {
  const v = String(c.value ?? '');
  if (!v) return null;
  return v.length >= 8 && /[A-Z]/.test(v) && /[a-z]/.test(v) && /\d/.test(v)
    ? null
    : { message: 'Minimal 8 karakter dengan huruf besar, huruf kecil, dan angka' };
}

@Component({
  selector: 'app-change-password-page',
  imports: [ReactiveFormsModule, AppPageHeaderComponent, AppFormInputComponent, AppButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Ubah Password" [breadcrumbs]="[{ label: 'Akun' }, { label: 'Ubah Password' }]" />
    @if (auth.mustChangePassword()) {
      <div class="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        Anda memakai password sementara. Silakan ganti sebelum melanjutkan.
      </div>
    }
    <form class="max-w-md space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm" [formGroup]="form" (ngSubmit)="submit()">
      <app-form-input label="Password saat ini" type="password" formControlName="current_password" autocomplete="current-password" [required]="true" />
      <app-form-input label="Password baru" type="password" formControlName="new_password" autocomplete="new-password" [required]="true" hint="Minimal 8 karakter, huruf besar, huruf kecil, dan angka" />
      <app-form-input label="Ulangi password baru" type="password" formControlName="confirm_password" autocomplete="new-password" [required]="true" [error]="mismatch()" />
      <app-button type="submit" [loading]="saving()">Simpan password</app-button>
    </form>
  `,
})
export class ChangePasswordPage {
  private readonly fb = inject(FormBuilder);
  private readonly api = inject(ApiService);
  protected readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  protected readonly saving = signal(false);
  protected readonly mismatch = signal('');

  protected readonly form = this.fb.nonNullable.group({
    current_password: ['', Validators.required],
    new_password: ['', [Validators.required, passwordPolicy]],
    confirm_password: ['', Validators.required],
  });

  protected submit(): void {
    this.mismatch.set('');
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    if (v.new_password !== v.confirm_password) {
      this.mismatch.set('Konfirmasi password tidak sama');
      return;
    }
    this.saving.set(true);
    this.api.post('/auth/change-password', { current_password: v.current_password, new_password: v.new_password }).subscribe({
      next: () => {
        this.saving.set(false);
        this.toast.success('Password berhasil diubah');
        this.auth.loadProfile().subscribe(() => void this.router.navigateByUrl('/dashboard'));
      },
      error: (e: ApiError) => {
        this.saving.set(false);
        applyServerErrors(this.form, e);
        this.toast.error(e.message);
      },
    });
  }
}
