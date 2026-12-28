import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { interval, startWith } from 'rxjs';

import { ApiService } from '../../core/services/api.service';
import { AppButtonComponent } from '../../shared';
import { QueueBoard, QueueTicket } from './front-office.models';
import { announce, chime } from './queue-voice';

/**
 * Layar display antrean (TV ruang tunggu): nomor yang sedang dipanggil per loket, daftar menunggu,
 * dan pengumuman suara otomatis setiap ada panggilan baru. Diperbarui setiap 4 detik.
 * URL: /display/antrean?cluster=<id>&stage=<ADMISI|...>&poli=<id>
 */
@Component({
  selector: 'app-queue-display-page',
  imports: [AppButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-h-screen bg-slate-900 text-white' },
  template: `
    <header class="flex items-center justify-between px-8 py-5" [style.background]="color()">
      <div>
        <h1 class="text-3xl font-bold">{{ board()?.cluster?.name ?? 'Antrean' }}</h1>
        <p class="text-sm opacity-90">{{ stageLabel() }}</p>
      </div>
      <div class="text-right">
        <p class="text-4xl font-semibold tabular-nums">{{ clock() }}</p>
        <p class="text-sm opacity-90">{{ dateLabel() }}</p>
      </div>
    </header>

    @if (!soundOn()) {
      <div class="flex items-center justify-center gap-3 bg-amber-500 px-6 py-2 text-sm text-slate-900">
        Browser memerlukan interaksi sebelum memutar suara.
        <app-button size="sm" variant="secondary" (click)="enableSound()">Aktifkan suara</app-button>
      </div>
    }

    <main class="grid grid-cols-1 gap-6 p-8 lg:grid-cols-[2fr_1fr]">
      <section>
        @if (latest(); as t) {
          <div class="mb-6 rounded-3xl bg-white p-8 text-center text-slate-900 shadow-2xl" [class.animate-pulse]="flash()">
            <p class="text-2xl font-medium text-slate-500">Nomor antrean</p>
            <p class="my-3 text-[9rem] font-black leading-none tracking-wider" [style.color]="color()">{{ t.ticket_no }}</p>
            <p class="text-3xl font-semibold">{{ t.counter_name }}</p>
            @if (t.polyclinic_name) { <p class="mt-1 text-xl text-slate-500">{{ t.polyclinic_name }}</p> }
          </div>
        }
        <div class="grid grid-cols-2 gap-4 xl:grid-cols-3">
          @for (c of others(); track c.id) {
            <div class="rounded-2xl bg-slate-800 p-5 text-center">
              <p class="text-5xl font-bold">{{ c.ticket_no }}</p>
              <p class="mt-2 text-lg text-slate-300">{{ c.counter_name }}</p>
            </div>
          }
        </div>
      </section>
      <aside class="rounded-3xl bg-slate-800 p-6">
        <h2 class="mb-4 text-xl font-semibold text-slate-200">Menunggu ({{ board()?.counts?.['MENUNGGU'] ?? 0 }})</h2>
        <ul class="grid grid-cols-3 gap-3">
          @for (w of waiting(); track w.id) {
            <li class="rounded-xl bg-slate-700 py-3 text-center text-2xl font-semibold" [class.ring-2]="w.priority > 0" [class.ring-amber-400]="w.priority > 0">{{ w.ticket_no }}</li>
          } @empty {
            <li class="col-span-3 py-10 text-center text-slate-400">Tidak ada antrean menunggu</li>
          }
        </ul>
      </aside>
    </main>
    @if (error()) {
      <p class="fixed bottom-3 right-4 rounded bg-red-600 px-3 py-1 text-xs">{{ error() }}</p>
    }
  `,
})
export class QueueDisplayPage implements OnInit {
  private readonly api = inject(ApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly board = signal<QueueBoard | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly flash = signal(false);
  protected readonly soundOn = signal(false);
  protected readonly now = signal(new Date());
  private readonly seen = new Map<number, number>(); // ticket id -> call_count yang sudah diumumkan
  private initialized = false;

  private readonly cluster = Number(this.route.snapshot.queryParamMap.get('cluster') ?? 0);
  private readonly stage = this.route.snapshot.queryParamMap.get('stage') ?? '';
  private readonly poli = this.route.snapshot.queryParamMap.get('poli') ?? '';

  protected readonly color = computed(() => this.board()?.cluster?.display_color ?? '#0d9488');
  protected readonly latest = computed<QueueTicket | null>(() => this.board()?.calling?.[0] ?? null);
  protected readonly others = computed(() => (this.board()?.calling ?? []).slice(1, 7));
  protected readonly waiting = computed(() => (this.board()?.waiting ?? []).slice(0, 18));
  protected readonly clock = computed(() => this.now().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
  protected readonly dateLabel = computed(() => this.now().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
  protected readonly stageLabel = computed(() => {
    const map: Record<string, string> = { ADMISI: 'Loket pendaftaran', NURSE_STATION: 'Nurse station', DOKTER: 'Ruang periksa dokter', FARMASI: 'Farmasi', KASIR: 'Kasir' };
    return map[this.stage] ?? 'Semua tahap';
  });

  ngOnInit(): void {
    interval(1000).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.now.set(new Date()));
    if (!this.cluster) {
      this.error.set('Parameter cluster tidak diisi');
      return;
    }
    interval(4000)
      .pipe(startWith(0), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.poll());
  }

  protected enableSound(): void {
    this.soundOn.set(true);
    chime();
  }

  private poll(): void {
    this.api.get<QueueBoard>('/queue/board', { cluster_id: this.cluster, stage: this.stage || undefined, polyclinic_id: this.poli || undefined }).subscribe({
      next: (b) => {
        this.error.set(null);
        this.board.set(b);
        this.detectCalls(b.calling);
      },
      error: () => this.error.set('Koneksi ke server terputus, mencoba lagi...'),
    });
  }

  /** Umumkan tiket yang baru dipanggil atau dipanggil ulang (call_count bertambah). */
  private detectCalls(calling: QueueTicket[]): void {
    const fresh = calling.filter((t) => t.status === 'DIPANGGIL' && (this.seen.get(t.id) ?? 0) < t.call_count);
    for (const t of calling) this.seen.set(t.id, Math.max(this.seen.get(t.id) ?? 0, t.call_count));
    if (!this.initialized) {
      this.initialized = true; // panggilan yang sudah ada saat layar dibuka tidak diumumkan ulang
      return;
    }
    if (!fresh.length) return;
    this.flash.set(true);
    setTimeout(() => this.flash.set(false), 4000);
    if (!this.soundOn()) return;
    chime();
    fresh.forEach((t, i) => setTimeout(() => announce(t.announcement, 2), 700 + i * 6000));
  }
}
