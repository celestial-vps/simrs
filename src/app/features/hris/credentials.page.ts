import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal, viewChild } from '@angular/core';

import { HasPermissionDirective } from '../../core/directives/has-permission.directive';
import { ApiError, TableQuery } from '../../core/models/api.models';
import { ApiService } from '../../core/services/api.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { ToastService } from '../../core/services/toast.service';
import {
  AppButtonComponent,
  AppCardWidgetComponent,
  AppCellDirective,
  AppDataTableComponent,
  AppPageHeaderComponent,
  AppStatusBadgeComponent,
  TableColumn,
  TableFilter,
} from '../../shared';
import { credentialBadge } from './employees.page';
import { CREDENTIAL_TYPES, Credential, PROFESSIONS, labelOf } from './hris.models';

interface ExpirySummary {
  expired: number;
  within_30_days: number;
  within_90_days: number;
  within_180_days: number;
}

/** Peringatan izin (STR/SIP/SIK) yang kedaluwarsa atau habis kurang dari 6 bulan. */
@Component({
  selector: 'app-credentials-page',
  imports: [HasPermissionDirective, AppPageHeaderComponent, AppCardWidgetComponent, AppDataTableComponent, AppCellDirective, AppButtonComponent, AppStatusBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Peringatan Kredensial STR/SIP" subtitle="Izin yang kedaluwarsa memblokir jadwal praktik dan shift klinis secara otomatis" [breadcrumbs]="[{ label: 'HRIS' }, { label: 'Kredensial' }]">
      <app-button actions *hasPermission="'kredensial.approve'" variant="secondary" [loading]="running()" (click)="runCheck()">Jalankan pengecekan sekarang</app-button>
    </app-page-header>

    <div class="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <app-card-widget title="Kedaluwarsa" [value]="summary()?.expired ?? '-'" icon="x-circle" tone="danger" [loading]="!summary()" />
      <app-card-widget title="Habis ≤ 30 hari" [value]="summary()?.within_30_days ?? '-'" icon="warning" tone="warning" [loading]="!summary()" />
      <app-card-widget title="Habis ≤ 90 hari" [value]="summary()?.within_90_days ?? '-'" icon="clock" tone="warning" [loading]="!summary()" />
      <app-card-widget title="Habis ≤ 6 bulan" [value]="summary()?.within_180_days ?? '-'" icon="calendar" tone="primary" [loading]="!summary()" />
    </div>

    <app-data-table #table [columns]="columns" [loader]="load" [filters]="filters" [searchable]="false" [extraParams]="params()" emptyText="Tidak ada izin yang perlu diperhatikan">
      <div toolbar class="flex flex-wrap gap-1">
        @for (w of windows; track w.days) {
          <app-button size="sm" [variant]="withinDays() === w.days ? 'primary' : 'secondary'" (click)="withinDays.set(w.days)">{{ w.label }}</app-button>
        }
      </div>
      <ng-template appCell="computed_status" let-row>
        <app-status-badge [status]="badge(row).status" [label]="badge(row).label" size="sm" />
      </ng-template>
      <ng-template appCell="blocks_practice" let-row>
        @if (row.blocks_practice) {
          <app-status-badge status="MERAH" label="Diblokir" size="sm" />
        } @else {
          <span class="text-xs text-slate-500">-</span>
        }
      </ng-template>
    </app-data-table>
  `,
})
export class CredentialsPage implements OnInit {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly table = viewChild.required<AppDataTableComponent<Credential>>('table');

  protected readonly windows = [
    { days: 30, label: '30 hari' },
    { days: 90, label: '90 hari' },
    { days: 180, label: '6 bulan' },
    { days: 365, label: '1 tahun' },
  ];
  protected readonly withinDays = signal(180);
  protected readonly params = computed(() => ({ within_days: String(this.withinDays()) }));
  protected readonly summary = signal<ExpirySummary | null>(null);
  protected readonly running = signal(false);

  protected readonly columns: TableColumn<Credential>[] = [
    { key: 'employee_name', label: 'Pegawai', width: 'minmax(200px,1.5fr)' },
    { key: 'profession', label: 'Profesi', width: 'minmax(150px,1fr)', value: (r) => labelOf(PROFESSIONS, r.profession) },
    { key: 'credential_type', label: 'Jenis', width: '90px' },
    { key: 'credential_no', label: 'Nomor', width: 'minmax(160px,1fr)' },
    { key: 'expiry_date', label: 'Berlaku s.d.', type: 'date', width: '130px' },
    { key: 'computed_status', label: 'Status', width: '220px' },
    { key: 'blocks_practice', label: 'Praktik', width: '110px' },
  ];
  protected readonly filters: TableFilter[] = [
    { key: 'credential_type', label: 'Jenis', options: CREDENTIAL_TYPES.filter((c) => ['STR', 'SIP', 'SIK', 'SIPA', 'SIPP', 'SIKTTK'].includes(c.value)) },
    { key: 'include_expired', label: 'Kedaluwarsa', options: [{ value: 'false', label: 'Sembunyikan yang kedaluwarsa' }] },
  ];

  protected readonly load = (q: TableQuery) => this.api.getPage<Credential>('/hris/credentials/expiring', q);
  protected badge = credentialBadge;

  ngOnInit(): void {
    this.loadSummary();
  }

  private loadSummary(): void {
    this.api.get<ExpirySummary>('/hris/credentials/expiry-summary').subscribe({
      next: (s) => this.summary.set(s),
      error: (e: ApiError) => this.toast.error(e.message),
    });
  }

  protected async runCheck(): Promise<void> {
    const ok = await this.confirm.ask({
      title: 'Jalankan pengecekan?',
      message: 'Kredensial yang lewat tanggal ditandai kedaluwarsa dan jadwal praktik dokter terkait dinonaktifkan. Proses ini juga berjalan otomatis setiap hari pukul 00:05.',
      variant: 'warning',
      confirmText: 'Jalankan',
    });
    if (!ok) return;
    this.running.set(true);
    this.api.post<{ blocked_schedules: number; expired_marked: number }>('/hris/credentials/run-expiry-check').subscribe({
      next: (r) => {
        this.running.set(false);
        this.toast.success(`${r.blocked_schedules} jadwal praktik diblokir. Total ${r.expired_marked} izin berstatus kedaluwarsa.`);
        this.loadSummary();
        this.table().reload();
      },
      error: (e: ApiError) => {
        this.running.set(false);
        this.toast.error(e.message);
      },
    });
  }
}
