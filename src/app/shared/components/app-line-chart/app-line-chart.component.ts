import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export interface ChartSeries {
  label: string;
  color: string;
  /** Satu nilai per label sumbu-x; null = tidak diukur (garis diputus). */
  values: (number | null)[];
  dashed?: boolean;
}

interface Plotted {
  label: string;
  color: string;
  dashed: boolean;
  paths: string[];
  dots: { x: number; y: number; v: number }[];
}

const W = 720;
const PAD_L = 44;
const PAD_R = 12;
const PAD_T = 12;
const PAD_B = 28;

/**
 * Grafik garis SVG multi-seri (tanda vital per jam ICU, kurva pertumbuhan, partograf).
 *   <app-line-chart [labels]="jam" [series]="[{ label: 'HR', color: '#dc2626', values: hr }]" unit="x/mnt" />
 */
@Component({
  selector: 'app-line-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './app-line-chart.component.html',
  styleUrl: './app-line-chart.component.css',
})
export class AppLineChartComponent {
  readonly labels = input.required<string[]>();
  readonly series = input.required<ChartSeries[]>();
  readonly height = input(240);
  readonly yMin = input<number>();
  readonly yMax = input<number>();
  readonly unit = input('');
  readonly emptyText = input('Belum ada data untuk digrafikkan');

  protected readonly width = W;
  protected readonly padLeft = PAD_L;
  protected readonly padTop = PAD_T;

  protected readonly hasData = computed(() => this.series().some((s) => s.values.some((v) => v !== null && Number.isFinite(v))));

  private readonly range = computed(() => {
    const all = this.series().flatMap((s) => s.values.filter((v): v is number => v !== null && Number.isFinite(v)));
    let lo = this.yMin() ?? Math.min(...all);
    let hi = this.yMax() ?? Math.max(...all);
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) return { lo: 0, hi: 1 };
    if (lo === hi) {
      lo -= 1;
      hi += 1;
    }
    const pad = this.yMin() === undefined || this.yMax() === undefined ? (hi - lo) * 0.08 : 0;
    return { lo: this.yMin() ?? lo - pad, hi: this.yMax() ?? hi + pad };
  });

  protected readonly plotH = computed(() => this.height() - PAD_T - PAD_B);
  private readonly plotW = W - PAD_L - PAD_R;

  private x(i: number): number {
    const n = this.labels().length;
    return PAD_L + (n <= 1 ? this.plotW / 2 : (i * this.plotW) / (n - 1));
  }

  private y(v: number): number {
    const { lo, hi } = this.range();
    return PAD_T + this.plotH() - ((v - lo) / (hi - lo)) * this.plotH();
  }

  protected readonly gridLines = computed(() => {
    const { lo, hi } = this.range();
    return Array.from({ length: 5 }, (_, i) => {
      const v = lo + ((hi - lo) * i) / 4;
      return { y: this.y(v), label: Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1) };
    });
  });

  protected readonly xTicks = computed(() => {
    const labels = this.labels();
    const step = Math.max(1, Math.ceil(labels.length / 12));
    return labels.map((l, i) => ({ x: this.x(i), label: l, show: i % step === 0 || i === labels.length - 1 }));
  });

  protected readonly plotted = computed<Plotted[]>(() =>
    this.series().map((s) => {
      const paths: string[] = [];
      const dots: Plotted['dots'] = [];
      let seg = '';
      s.values.forEach((v, i) => {
        if (v === null || !Number.isFinite(v)) {
          if (seg) paths.push(seg);
          seg = '';
          return;
        }
        const px = this.x(i);
        const py = this.y(v);
        seg += `${seg ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)} `;
        dots.push({ x: px, y: py, v });
      });
      if (seg) paths.push(seg);
      return { label: s.label, color: s.color, dashed: !!s.dashed, paths, dots };
    }),
  );
}
