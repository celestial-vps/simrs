import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Pola lebar bar/spasi Code 128 (indeks = nilai simbol 0..106). */
const PATTERNS = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];
const START_B = 104;
const START_C = 105;
const STOP = 106;
const QUIET = 10;

/** Mengubah teks menjadi deret nilai simbol Code 128 (Code C untuk angka genap, selain itu Code B). */
export function encodeCode128(text: string): number[] {
  const useC = /^\d+$/.test(text) && text.length >= 4 && text.length % 2 === 0;
  const codes: number[] = [useC ? START_C : START_B];
  if (useC) {
    for (let i = 0; i < text.length; i += 2) codes.push(Number(text.slice(i, i + 2)));
  } else {
    for (const ch of text) {
      const c = ch.charCodeAt(0);
      codes.push(c >= 32 && c <= 127 ? c - 32 : 31); // karakter di luar ASCII dicetak sebagai '?'
    }
  }
  let sum = codes[0];
  for (let i = 1; i < codes.length; i++) sum += codes[i] * i;
  codes.push(sum % 103, STOP);
  return codes;
}

/**
 * Barcode Code 128 dalam SVG (tajam saat dicetak di gelang pasien / label).
 *   <app-barcode [value]="patient.medical_record_no" [height]="40" />
 */
@Component({
  selector: 'app-barcode',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-block' },
  template: `
    @if (value()) {
      <svg
        [attr.viewBox]="'0 0 ' + totalWidth() + ' ' + svgHeight()"
        [attr.width]="totalWidth() * moduleWidth()"
        [attr.height]="svgHeight()"
        preserveAspectRatio="none"
        role="img"
        [attr.aria-label]="'Barcode ' + value()"
        shape-rendering="crispEdges"
      >
        <rect x="0" y="0" [attr.width]="totalWidth()" [attr.height]="svgHeight()" fill="#fff" />
        @for (b of bars(); track $index) {
          <rect [attr.x]="b.x" y="0" [attr.width]="b.w" [attr.height]="height()" fill="#000" />
        }
        @if (showText()) {
          <text [attr.x]="totalWidth() / 2" [attr.y]="height() + 11" text-anchor="middle" font-family="monospace" font-size="11" fill="#000">{{ value() }}</text>
        }
      </svg>
    }
  `,
})
export class AppBarcodeComponent {
  readonly value = input.required<string>();
  /** Tinggi bar (px). */
  readonly height = input(48);
  /** Lebar satu modul saat dirender (px). */
  readonly moduleWidth = input(1.6);
  readonly showText = input(true);

  private readonly modules = computed(() => {
    const widths: number[] = [];
    for (const code of encodeCode128(this.value() ?? '')) {
      for (const d of PATTERNS[code]) widths.push(Number(d));
    }
    return widths;
  });

  protected readonly totalWidth = computed(() => this.modules().reduce((a, b) => a + b, 0) + QUIET * 2);
  protected readonly svgHeight = computed(() => this.height() + (this.showText() ? 14 : 0));

  /** Elemen ganjil (indeks genap) adalah bar hitam, sisanya spasi. */
  protected readonly bars = computed(() => {
    const out: { x: number; w: number }[] = [];
    let x = QUIET;
    this.modules().forEach((w, i) => {
      if (i % 2 === 0) out.push({ x, w });
      x += w;
    });
    return out;
  });
}
