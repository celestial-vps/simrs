import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AppButtonComponent, AppIconComponent } from '../../shared';

@Component({
  selector: 'app-forbidden-page',
  imports: [RouterLink, AppButtonComponent, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col items-center justify-center py-24 text-center">
      <span class="flex h-16 w-16 items-center justify-center rounded-full bg-red-50 text-red-600"><app-icon name="lock" [size]="30" /></span>
      <h1 class="mt-4 text-xl font-semibold text-slate-900">Akses ditolak</h1>
      <p class="mt-2 max-w-md text-sm text-slate-500">Role Anda tidak memiliki izin untuk halaman ini. Hubungi administrator bila Anda memerlukan akses.</p>
      <app-button class="mt-6" routerLink="/dashboard">Kembali ke dashboard</app-button>
    </div>
  `,
})
export class ForbiddenPage {}

@Component({
  selector: 'app-not-found-page',
  imports: [RouterLink, AppButtonComponent, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col items-center justify-center py-24 text-center">
      <span class="flex h-16 w-16 items-center justify-center rounded-full bg-slate-100 text-slate-500"><app-icon name="search" [size]="30" /></span>
      <h1 class="mt-4 text-xl font-semibold text-slate-900">Halaman belum tersedia</h1>
      <p class="mt-2 max-w-md text-sm text-slate-500">
        Alamat ini belum memiliki halaman. Modul klinis, farmasi, kasir, dan akuntansi dibangun bertahap pada fase berikutnya.
      </p>
      <app-button class="mt-6" routerLink="/dashboard">Kembali ke dashboard</app-button>
    </div>
  `,
})
export class NotFoundPage {}
