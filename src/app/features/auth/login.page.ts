import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';

import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { AppButtonComponent, AppFormInputComponent, AppIconComponent } from '../../shared';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-login-page',
  imports: [ReactiveFormsModule, AppFormInputComponent, AppButtonComponent, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex min-h-screen">
      <div class="relative hidden flex-1 flex-col justify-between overflow-hidden bg-primary-700 p-12 text-white lg:flex">
        <div class="flex items-center gap-3">
          <span class="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15"><app-icon name="heart" [size]="24" /></span>
          <span class="text-lg font-semibold">{{ appName }}</span>
        </div>
        <div class="max-w-md">
          <h1 class="text-3xl leading-tight font-bold">Sistem Informasi Manajemen Rumah Sakit Terintegrasi</h1>
          <p class="mt-4 text-primary-100">Pelayanan klinis, farmasi, keuangan, SDM, dan interoperabilitas dalam satu platform.</p>
        </div>
        <p class="text-xs text-primary-200">Akses hanya untuk petugas berwenang. Seluruh aktivitas tercatat di audit trail.</p>
        <div class="pointer-events-none absolute -right-24 -bottom-24 h-96 w-96 rounded-full bg-primary-500/40"></div>
      </div>

      <div class="flex flex-1 items-center justify-center bg-slate-50 p-6">
        <form class="w-full max-w-sm space-y-5 rounded-2xl border border-slate-200 bg-white p-8 shadow-sm" [formGroup]="form" (ngSubmit)="submit()" novalidate>
          <div>
            <h2 class="text-xl font-semibold text-slate-900">Masuk</h2>
            <p class="mt-1 text-sm text-slate-500">Gunakan akun SIMRS Anda.</p>
          </div>

          @if (error()) {
            <div class="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{{ error() }}</div>
          }

          <app-form-input label="Username" formControlName="username" autocomplete="username" [required]="true" />
          <app-form-input label="Password" type="password" formControlName="password" autocomplete="current-password" [required]="true" />

          <app-button type="submit" [fullWidth]="true" [loading]="loading()">Masuk</app-button>
        </form>
      </div>
    </div>
  `,
})
export class LoginPage {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly appName = environment.appName;
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly form = this.fb.nonNullable.group({
    username: ['', [Validators.required, Validators.minLength(3)]],
    password: ['', [Validators.required]],
  });

  protected submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.loading.set(true);
    this.error.set(null);
    const { username, password } = this.form.getRawValue();
    this.auth.login(username.trim(), password).subscribe({
      next: (res) => {
        this.loading.set(false);
        const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl');
        const target = res.user.must_change_password ? '/akun/password' : returnUrl && returnUrl.startsWith('/') ? returnUrl : '/dashboard';
        void this.router.navigateByUrl(target);
      },
      error: (e) => {
        this.loading.set(false);
        this.error.set(ApiService.toApiError(e).message);
      },
    });
  }
}
