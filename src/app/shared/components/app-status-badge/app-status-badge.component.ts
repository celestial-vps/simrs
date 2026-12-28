import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export type BadgeTone = 'green' | 'amber' | 'red' | 'blue' | 'slate' | 'teal' | 'black';

const TONE_BY_STATUS: Record<string, BadgeTone> = {
  // Umum
  AKTIF: 'green', ACTIVE: 'green', YA: 'green', SUKSES: 'green', BERHASIL: 'green', SELESAI: 'green', LUNAS: 'green',
  DISETUJUI: 'green', TERKIRIM: 'green', FINAL: 'green', TERSEDIA: 'green', HADIR: 'green', POSTED: 'green', DIBAYAR: 'green',
  PENDING: 'amber', MENUNGGU: 'amber', DRAFT: 'amber', SEBAGIAN: 'amber', DIAJUKAN: 'amber', DIPROSES: 'blue',
  DIORDER: 'amber', TERJADWAL: 'blue', BARU: 'blue', TERBIT: 'blue', OPEN: 'blue', DIRAWAT: 'blue', DIPERIKSA: 'blue',
  NONAKTIF: 'slate', TIDAK: 'slate', BATAL: 'red', DIBATALKAN: 'red', DITOLAK: 'red', GAGAL: 'red', KEDALUWARSA: 'red',
  JATUH_TEMPO: 'red', DISPUTE: 'red', TERKUNCI: 'red', REVERSED: 'red',
  // Triase & level risiko
  MERAH: 'red', KUNING: 'amber', HIJAU: 'green', HITAM: 'black', BIRU: 'blue',
  RENDAH: 'green', SEDANG: 'amber', TINGGI: 'red', KRITIS: 'red',
};

const TONE_CLASS: Record<BadgeTone, { wrap: string; dot: string }> = {
  green: { wrap: 'bg-green-50 text-green-700 ring-green-600/20', dot: 'bg-green-500' },
  amber: { wrap: 'bg-amber-50 text-amber-800 ring-amber-600/25', dot: 'bg-amber-500' },
  red: { wrap: 'bg-red-50 text-red-700 ring-red-600/20', dot: 'bg-red-500' },
  blue: { wrap: 'bg-sky-50 text-sky-700 ring-sky-600/20', dot: 'bg-sky-500' },
  slate: { wrap: 'bg-slate-100 text-slate-600 ring-slate-500/20', dot: 'bg-slate-400' },
  teal: { wrap: 'bg-primary-50 text-primary-700 ring-primary-600/20', dot: 'bg-primary-500' },
  black: { wrap: 'bg-slate-900 text-white ring-slate-900/30', dot: 'bg-white' },
};

/**
 * Badge status standar (Aktif, Lunas, Pending, Triase Merah/Kuning/Hijau, dst.).
 *   <app-status-badge status="LUNAS" />   <app-status-badge status="MERAH" label="Triase Merah" />
 */
@Component({
  selector: 'app-status-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex' },
  template: `
    <span
      class="inline-flex items-center gap-1.5 rounded-full font-medium ring-1 ring-inset"
      [class]="classes()"
    >
      @if (dot()) {
        <span class="h-1.5 w-1.5 rounded-full" [class]="dotClass()"></span>
      }
      {{ text() }}
    </span>
  `,
})
export class AppStatusBadgeComponent {
  /** Kode status; dinormalisasi ke huruf besar. */
  readonly status = input.required<string | boolean | null | undefined>();
  readonly label = input<string>();
  /** Memaksa warna tertentu menimpa pemetaan otomatis. */
  readonly tone = input<BadgeTone>();
  readonly size = input<'sm' | 'md'>('md');
  readonly dot = input(true);

  private readonly key = computed(() => {
    const s = this.status();
    if (typeof s === 'boolean') return s ? 'AKTIF' : 'NONAKTIF';
    return (s ?? '').toString().trim().toUpperCase().replace(/\s+/g, '_');
  });

  protected readonly resolvedTone = computed<BadgeTone>(() => this.tone() ?? TONE_BY_STATUS[this.key()] ?? 'slate');
  protected readonly classes = computed(
    () => `${TONE_CLASS[this.resolvedTone()].wrap} ${this.size() === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'}`,
  );
  protected readonly dotClass = computed(() => TONE_CLASS[this.resolvedTone()].dot);
  protected readonly text = computed(() => {
    const l = this.label();
    if (l) return l;
    const raw = this.key().replace(/_/g, ' ').toLowerCase();
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  });
}
