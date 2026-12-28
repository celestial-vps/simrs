import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { HasPermissionDirective } from '../../core/directives/has-permission.directive';
import { AppButtonComponent, AppCardWidgetComponent, AppPageHeaderComponent } from '../../shared';

interface ExpirySummary {
  expired: number;
  within_30_days: number;
  within_90_days: number;
  within_180_days: number;
}

@Component({
  selector: 'app-dashboard-page',
  imports: [RouterLink, HasPermissionDirective, AppPageHeaderComponent, AppCardWidgetComponent, AppButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [title]="'Selamat datang, ' + (auth.user()?.full_name ?? '')" [subtitle]="'Role: ' + (auth.user()?.role?.name ?? '-')" />

    <div *hasPermission="'kredensial.view'" class="mb-6">
      <h2 class="mb-3 text-sm font-semibold tracking-wide text-slate-500 uppercase">Masa berlaku izin praktik (STR/SIP)</h2>
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <app-card-widget title="Kedaluwarsa" [value]="expiry()?.expired ?? '-'" icon="x-circle" tone="danger" [loading]="loading()" subtitle="Jadwal praktik diblokir otomatis" />
        <app-card-widget title="Habis ≤ 30 hari" [value]="expiry()?.within_30_days ?? '-'" icon="warning" tone="warning" [loading]="loading()" />
        <app-card-widget title="Habis ≤ 90 hari" [value]="expiry()?.within_90_days ?? '-'" icon="clock" tone="warning" [loading]="loading()" />
        <app-card-widget title="Habis ≤ 6 bulan" [value]="expiry()?.within_180_days ?? '-'" icon="calendar" tone="primary" [loading]="loading()">
          <a routerLink="/hris/kredensial" class="mt-3 inline-block text-xs font-medium text-primary-700 hover:underline">Lihat daftar</a>
        </app-card-widget>
      </div>
    </div>

    <div class="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <h2 class="text-base font-semibold text-slate-900">Akses cepat</h2>
      <div class="mt-4 flex flex-wrap gap-2">
        <app-button *hasPermission="'pegawai.view'" variant="secondary" routerLink="/hris/pegawai">Data Pegawai</app-button>
        <app-button *hasPermission="'shift.view'" variant="secondary" routerLink="/hris/shift">Jadwal Shift</app-button>
        <app-button *hasPermission="'gaji_dokter.view'" variant="secondary" routerLink="/hris/gaji-dokter">Gaji Dokter</app-button>
        <app-button *hasPermission="'remunerasi.view'" variant="secondary" routerLink="/hris/remunerasi">Remunerasi</app-button>
        <app-button *hasPermission="'user.view'" variant="secondary" routerLink="/admin/user">Manajemen User</app-button>
      </div>
    </div>
  `,
})
export class DashboardPage implements OnInit {
  protected readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  protected readonly expiry = signal<ExpirySummary | null>(null);
  protected readonly loading = signal(false);

  ngOnInit(): void {
    if (!this.auth.has('kredensial.view')) return;
    this.loading.set(true);
    this.api.get<ExpirySummary>('/hris/credentials/expiry-summary').subscribe({
      next: (s) => {
        this.expiry.set(s);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }
}
