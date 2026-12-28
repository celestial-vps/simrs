import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { interval } from 'rxjs';

import { HasPermissionDirective } from '../../core/directives/has-permission.directive';
import { ApiError, TableQuery } from '../../core/models/api.models';
import { ApiService } from '../../core/services/api.service';
import { ToastService } from '../../core/services/toast.service';
import {
  AppButtonComponent,
  AppCardWidgetComponent,
  AppCellDirective,
  AppDataTableComponent,
  AppModalComponent,
  AppPageHeaderComponent,
  AppRowActionsDirective,
  AppSelectSearchComponent,
  AppStatusBadgeComponent,
  SelectOption,
  TableColumn,
  TableFilter,
} from '../../shared';
import { FrontOfficeLookupService } from './front-office-lookup.service';
import { PRIORITIES, QUEUE_STAGES, QUEUE_STATUSES, QueueBoard, QueueCluster, QueueTicket, formatDateTime } from './front-office.models';
import { announce, chime } from './queue-voice';

const STORAGE_KEY = 'simrs.queue.operator';

/** Operator antrean: pilih cluster/tahap/loket, panggil berikutnya (berprioritas), panggil ulang, layani, lanjut tahap. */
@Component({
  selector: 'app-queue-page',
  imports: [
    ReactiveFormsModule,
    HasPermissionDirective,
    AppPageHeaderComponent,
    AppCardWidgetComponent,
    AppDataTableComponent,
    AppCellDirective,
    AppRowActionsDirective,
    AppButtonComponent,
    AppModalComponent,
    AppSelectSearchComponent,
    AppStatusBadgeComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header title="Antrean Multi-Cluster" subtitle="Pendaftaran, nurse station, dokter, farmasi, dan kasir dengan pemanggilan suara" [breadcrumbs]="[{ label: 'Front Office' }, { label: 'Antrean' }]">
      <ng-container actions>
        <app-button variant="secondary" [disabled]="!clusterId()" (click)="openDisplay()">Buka layar display</app-button>
        <app-button *hasPermission="'antrean.create'" (click)="issueOpen.set(true)">Ambil Tiket</app-button>
      </ng-container>
    </app-page-header>

    <div class="mb-4 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-4">
      <app-select-search label="Cluster" [options]="clusterOptions()" [searchable]="false" [clearable]="false" [formControl]="clusterCtl" />
      <app-select-search label="Tahap" [options]="stageOptions" [searchable]="false" [clearable]="false" [formControl]="stageCtl" />
      <app-select-search label="Poliklinik" [fetcher]="lookup.searchPolyclinics" [formControl]="poliCtl" [placeholder]="needsPoli() ? 'Wajib untuk tahap ini' : 'Semua poli'" />
      <app-select-search label="Loket / ruang" [options]="counterOptions()" [searchable]="false" [formControl]="counterCtl" placeholder="Pilih loket pemanggil" />
    </div>

    <div class="mb-4 grid grid-cols-2 gap-4 md:grid-cols-4">
      <app-card-widget title="Menunggu" [value]="board()?.counts?.['MENUNGGU'] ?? '-'" icon="clock" tone="warning" />
      <app-card-widget title="Dipanggil / dilayani" [value]="(board()?.counts?.['DIPANGGIL'] ?? 0) + (board()?.counts?.['DILAYANI'] ?? 0)" icon="bell" tone="primary" />
      <app-card-widget title="Dilewati" [value]="board()?.counts?.['DILEWATI'] ?? '-'" icon="warning" tone="danger" />
      <app-card-widget title="Selesai" [value]="board()?.counts?.['SELESAI'] ?? '-'" icon="check-circle" tone="success" />
    </div>

    <div class="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-[1fr_1.2fr]">
      <div class="rounded-xl border border-slate-200 bg-white p-5">
        <p class="text-sm font-medium text-slate-500">Sedang dilayani di loket ini</p>
        @if (current(); as t) {
          <p class="my-2 text-5xl font-bold tracking-wide text-primary-700">{{ t.ticket_no }}</p>
          <p class="text-sm text-slate-700">{{ t.patient_name || 'Pasien belum terdaftar' }}{{ t.medical_record_no ? ' - ' + t.medical_record_no : '' }}</p>
          <p class="text-xs text-slate-500">{{ t.polyclinic_name || t.cluster_name }} - dipanggil {{ t.call_count }}x - menunggu {{ t.waiting_minutes }} menit</p>
          <div class="mt-2"><app-status-badge [status]="t.status" /></div>
        } @else {
          <p class="my-6 text-sm text-slate-500">Belum ada antrean yang dipanggil.</p>
        }
        <div class="mt-4 flex flex-wrap gap-2">
          <app-button *hasPermission="'antrean.call'" [loading]="busy()" (click)="callNext()">Panggil berikutnya</app-button>
          @if (current(); as t) {
            <app-button variant="secondary" [disabled]="busy()" (click)="act(t, 'recall')">Panggil ulang</app-button>
            @if (t.status === 'DIPANGGIL') {
              <app-button variant="secondary" [disabled]="busy()" (click)="act(t, 'serve')">Layani</app-button>
              <app-button variant="ghost" [disabled]="busy()" (click)="act(t, 'skip')">Lewati</app-button>
            }
            @if (t.status === 'DIPANGGIL' || t.status === 'DILAYANI') {
              <app-button variant="ghost" [disabled]="busy()" (click)="act(t, 'finish')">Selesai</app-button>
              @if (nextStages(t).length) {
                <app-button variant="secondary" [disabled]="busy()" (click)="openAdvance(t)">Lanjut tahap</app-button>
              }
            }
          }
        </div>
      </div>

      <div class="rounded-xl border border-slate-200 bg-white p-5">
        <p class="mb-2 text-sm font-medium text-slate-500">Panggilan terakhir per loket</p>
        <ul class="divide-y divide-slate-100">
          @for (c of board()?.calling ?? []; track c.id) {
            <li class="flex items-center justify-between py-2 text-sm">
              <span class="font-semibold text-slate-800">{{ c.ticket_no }}</span>
              <span class="text-slate-600">{{ c.counter_name }}</span>
              <app-status-badge [status]="c.status" size="sm" />
            </li>
          } @empty {
            <li class="py-4 text-center text-sm text-slate-500">Belum ada panggilan</li>
          }
        </ul>
      </div>
    </div>

    <app-data-table #table [columns]="columns" [loader]="load" [filters]="filters" [extraParams]="params()" searchPlaceholder="Cari nomor tiket, nama, No. RM..." emptyText="Tidak ada antrean">
      <ng-template appCell="ticket_no" let-row>
        <span class="font-mono text-base font-semibold">{{ row.ticket_no }}</span>
        @if (row.priority > 0) { <span class="ml-1 rounded bg-red-100 px-1 text-[10px] font-semibold text-red-700">P{{ row.priority }}</span> }
      </ng-template>
      <ng-template appCell="patient_name" let-row>
        <div class="min-w-0">
          <p class="truncate text-sm">{{ row.patient_name || '-' }}</p>
          <p class="truncate text-xs text-slate-500">{{ row.medical_record_no || '' }} {{ row.polyclinic_name ? '- ' + row.polyclinic_name : '' }}</p>
        </div>
      </ng-template>
      <ng-template appCell="status" let-row><app-status-badge [status]="row.status" size="sm" /></ng-template>
      <ng-template appRowActions let-row>
        @if (row.status === 'MENUNGGU' || row.status === 'DILEWATI') {
          <app-button *hasPermission="'antrean.call'" size="sm" variant="ghost" (click)="act(row, 'recall')">Panggil</app-button>
        }
        @if (row.status === 'MENUNGGU' || row.status === 'DIPANGGIL' || row.status === 'DILEWATI') {
          <app-button *hasPermission="'antrean.update'" size="sm" variant="ghost" (click)="act(row, 'cancel')">Batal</app-button>
        }
      </ng-template>
    </app-data-table>

    <app-modal [(open)]="issueOpen" title="Ambil Tiket Antrean" size="sm">
      <div class="grid grid-cols-1 gap-4">
        <app-select-search label="Cluster" [options]="clusterCodeOptions()" [searchable]="false" [clearable]="false" [formControl]="issueCluster" />
        <app-select-search label="Prioritas" [options]="priorityOptions" [searchable]="false" [clearable]="false" [formControl]="issuePriority" />
      </div>
      @if (issued(); as t) {
        <div class="print-area mx-auto mt-4 w-64 bg-white p-4 text-center text-black">
          <p class="text-xs uppercase tracking-wide">{{ t.cluster_name }}</p>
          <p class="my-2 text-5xl font-bold">{{ t.ticket_no }}</p>
          <p class="text-xs">Silakan menunggu panggilan di loket pendaftaran</p>
          <p class="mt-2 text-[10px]">{{ fmt(t.issued_at) }}</p>
        </div>
      }
      <ng-container footer>
        <app-button variant="secondary" (click)="closeIssue()">Tutup</app-button>
        <app-button [loading]="issuing()" (click)="issue()">{{ issued() ? 'Tiket berikutnya' : 'Ambil tiket' }}</app-button>
      </ng-container>
    </app-modal>

    <app-modal [(open)]="advanceOpen" title="Lanjut ke tahap berikutnya" [subtitle]="advanceTarget()?.ticket_no" size="sm">
      <div class="grid grid-cols-1 gap-4">
        <app-select-search label="Tahap berikutnya" [options]="advanceStages()" [searchable]="false" [clearable]="false" [formControl]="advanceStage" />
        <app-select-search label="Poliklinik tujuan" [fetcher]="lookup.searchPolyclinics" [formControl]="advancePoli" placeholder="Sama dengan saat ini" />
      </div>
      <ng-container footer>
        <app-button variant="secondary" (click)="advanceOpen.set(false)">Batal</app-button>
        <app-button [loading]="busy()" (click)="advance()">Terbitkan tiket</app-button>
      </ng-container>
    </app-modal>
  `,
})
export class QueuePage implements OnInit {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly lookup = inject(FrontOfficeLookupService);
  private readonly table = viewChild.required<AppDataTableComponent<QueueTicket>>('table');

  protected readonly clusters = signal<QueueCluster[]>([]);
  protected readonly clusterOptions = computed<SelectOption[]>(() => this.clusters().map((c) => ({ value: c.id, label: c.name, description: `Prefix ${c.prefix}` })));
  protected readonly clusterCodeOptions = computed<SelectOption[]>(() =>
    this.clusters().filter((c) => !['FARMASI', 'KASIR'].includes(c.code)).map((c) => ({ value: c.code, label: c.name })),
  );
  protected readonly stageOptions: SelectOption[] = QUEUE_STAGES;
  protected readonly priorityOptions: SelectOption[] = PRIORITIES;

  protected readonly clusterCtl = this.fb.control<number | null>(null);
  protected readonly stageCtl = this.fb.control('ADMISI');
  protected readonly poliCtl = this.fb.control<number | null>(null);
  protected readonly counterCtl = this.fb.control<number | null>(null);
  protected readonly clusterId = signal<number | null>(null);
  private readonly stage = signal('ADMISI');
  private readonly poliId = signal<number | null>(null);
  protected readonly needsPoli = computed(() => this.stage() === 'NURSE_STATION' || this.stage() === 'DOKTER');
  protected readonly counterOptions = computed<SelectOption[]>(
    () => this.clusters().find((c) => c.id === this.clusterId())?.counters.map((k) => ({ value: k.id, label: k.name, description: k.code })) ?? [],
  );
  protected readonly params = computed<Record<string, string>>(() => ({
    cluster_id: this.clusterId() ? String(this.clusterId()) : '',
    stage: this.stage(),
    polyclinic_id: this.poliId() ? String(this.poliId()) : '',
  }));

  protected readonly board = signal<QueueBoard | null>(null);
  protected readonly current = signal<QueueTicket | null>(null);
  protected readonly busy = signal(false);

  protected readonly columns: TableColumn<QueueTicket>[] = [
    { key: 'ticket_no', label: 'Tiket', width: '130px' },
    { key: 'patient_name', label: 'Pasien', width: 'minmax(200px,2fr)' },
    { key: 'issued_at', label: 'Diambil', type: 'datetime', width: '160px' },
    { key: 'waiting_minutes', label: 'Tunggu (mnt)', type: 'number', width: '120px' },
    { key: 'counter_name', label: 'Loket', width: '150px' },
    { key: 'status', label: 'Status', width: '120px' },
  ];
  protected readonly filters: TableFilter[] = [{ key: 'status', label: 'Status', options: QUEUE_STATUSES }];

  protected readonly issueOpen = signal(false);
  protected readonly issuing = signal(false);
  protected readonly issued = signal<QueueTicket | null>(null);
  protected readonly issueCluster = this.fb.control('POLI_REGULER');
  protected readonly issuePriority = this.fb.control('0');

  protected readonly advanceOpen = signal(false);
  protected readonly advanceTarget = signal<QueueTicket | null>(null);
  protected readonly advanceStage = this.fb.control('NURSE_STATION');
  protected readonly advancePoli = this.fb.control<number | null>(null);
  protected readonly advanceStages = computed<SelectOption[]>(() => {
    const t = this.advanceTarget();
    return t ? this.nextStages(t) : [];
  });

  protected readonly load = (q: TableQuery) => this.api.getPage<QueueTicket>('/queue/tickets', q);
  protected readonly fmt = formatDateTime;

  constructor() {
    const saved = this.restore();
    this.stageCtl.setValue(saved.stage ?? 'ADMISI', { emitEvent: false });
    this.stage.set(saved.stage ?? 'ADMISI');
    this.clusterCtl.valueChanges.pipe(takeUntilDestroyed()).subscribe((v) => {
      this.clusterId.set(v);
      this.counterCtl.setValue(null);
      this.persist();
      this.refreshBoard();
    });
    this.stageCtl.valueChanges.pipe(takeUntilDestroyed()).subscribe((v) => {
      this.stage.set(v ?? 'ADMISI');
      this.persist();
      this.refreshBoard();
    });
    this.poliCtl.valueChanges.pipe(takeUntilDestroyed()).subscribe((v) => {
      this.poliId.set(v);
      this.refreshBoard();
    });
    this.counterCtl.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.persist());
  }

  ngOnInit(): void {
    const saved = this.restore();
    this.lookup.clusters().subscribe((list) => {
      this.clusters.set(list);
      const cluster = list.find((c) => c.id === saved.clusterId) ?? list[0];
      if (cluster) {
        this.clusterCtl.setValue(cluster.id);
        if (saved.counterId && cluster.counters.some((k) => k.id === saved.counterId)) this.counterCtl.setValue(saved.counterId);
      }
    });
    // Sinkron dengan loket lain setiap 10 detik.
    interval(10000)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.refreshBoard();
        this.table().reload();
      });
  }

  private restore(): { clusterId?: number; stage?: string; counterId?: number } {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    } catch {
      return {};
    }
  }

  private persist(): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ clusterId: this.clusterCtl.value, stage: this.stageCtl.value, counterId: this.counterCtl.value }));
  }

  private refreshBoard(): void {
    const id = this.clusterId();
    if (!id) return;
    this.api.get<QueueBoard>('/queue/board', { cluster_id: id, stage: this.stage(), polyclinic_id: this.poliId() ?? undefined }).subscribe({
      next: (b) => {
        this.board.set(b);
        const counter = this.counterCtl.value;
        const mine = b.calling.find((c) => c.counter_id === counter);
        const cur = this.current();
        if (mine) this.current.set(mine);
        else if (cur && ['SELESAI', 'BATAL', 'DILEWATI'].includes(cur.status)) this.current.set(null);
      },
      error: () => undefined,
    });
  }

  protected nextStages(t: QueueTicket): SelectOption[] {
    const order = ['ADMISI', 'NURSE_STATION', 'DOKTER', 'FARMASI', 'KASIR'];
    const idx = order.indexOf(t.stage);
    return QUEUE_STAGES.filter((s) => order.indexOf(s.value) > idx);
  }

  protected callNext(): void {
    const counter = this.counterCtl.value;
    if (!counter) {
      this.toast.warning('Pilih loket pemanggil terlebih dahulu');
      return;
    }
    if (this.needsPoli() && !this.poliId()) {
      this.toast.warning('Pilih poliklinik untuk tahap ini');
      return;
    }
    this.busy.set(true);
    this.api.post<QueueTicket>('/queue/call-next', { counter_id: counter, stage: this.stage(), polyclinic_id: this.poliId() }).subscribe({
      next: (t) => {
        this.busy.set(false);
        this.current.set(t);
        chime();
        setTimeout(() => announce(t.announcement), 700);
        this.refreshBoard();
        this.table().reload();
      },
      error: (e: ApiError) => {
        this.busy.set(false);
        if (e.status === 404) this.toast.info(e.message, 'Antrean kosong');
        else this.toast.error(e.message);
      },
    });
  }

  protected act(t: QueueTicket, action: 'recall' | 'serve' | 'skip' | 'finish' | 'cancel'): void {
    const counter = this.counterCtl.value;
    if (action === 'recall' && !counter && !t.counter_id) {
      this.toast.warning('Pilih loket pemanggil terlebih dahulu');
      return;
    }
    this.busy.set(true);
    const body = action === 'recall' ? { counter_id: counter ?? t.counter_id } : {};
    this.api.post<QueueTicket>(`/queue/tickets/${t.id}/${action}`, body).subscribe({
      next: (res) => {
        this.busy.set(false);
        if (action === 'recall') {
          this.current.set(res);
          chime();
          setTimeout(() => announce(res.announcement), 700);
        } else if (this.current()?.id === res.id) {
          this.current.set(['SELESAI', 'BATAL', 'DILEWATI'].includes(res.status) ? null : res);
        }
        this.refreshBoard();
        this.table().reload();
      },
      error: (e: ApiError) => {
        this.busy.set(false);
        this.toast.error(e.message);
      },
    });
  }

  protected openAdvance(t: QueueTicket): void {
    this.advanceTarget.set(t);
    this.advanceStage.setValue(this.nextStages(t)[0]?.value as string);
    this.advancePoli.setValue(null);
    this.advanceOpen.set(true);
  }

  protected advance(): void {
    const t = this.advanceTarget();
    if (!t) return;
    this.busy.set(true);
    this.api.post<QueueTicket>(`/queue/tickets/${t.id}/advance`, { next_stage: this.advanceStage.value, polyclinic_id: this.advancePoli.value }).subscribe({
      next: (nt) => {
        this.busy.set(false);
        this.advanceOpen.set(false);
        this.current.set(null);
        this.toast.success(`Tiket ${nt.stage.replace('_', ' ').toLowerCase()} diterbitkan: ${nt.ticket_no}`);
        this.refreshBoard();
        this.table().reload();
      },
      error: (e: ApiError) => {
        this.busy.set(false);
        this.toast.error(e.message);
      },
    });
  }

  protected issue(): void {
    this.issuing.set(true);
    this.api.post<QueueTicket>('/queue/tickets', { cluster_code: this.issueCluster.value, stage: 'ADMISI', priority: Number(this.issuePriority.value ?? 0) }).subscribe({
      next: (t) => {
        this.issuing.set(false);
        this.issued.set(t);
        this.table().reload();
        setTimeout(() => window.print(), 150);
      },
      error: (e: ApiError) => {
        this.issuing.set(false);
        this.toast.error(e.message);
      },
    });
  }

  protected closeIssue(): void {
    this.issued.set(null);
    this.issueOpen.set(false);
  }

  protected openDisplay(): void {
    const params = new URLSearchParams({ cluster: String(this.clusterId() ?? ''), stage: this.stage() });
    if (this.poliId()) params.set('poli', String(this.poliId()));
    window.open(`/display/antrean?${params.toString()}`, '_blank', 'noopener');
  }
}
