import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { AppIconComponent } from '../app-icon/app-icon.component';

export type CardTone = 'primary' | 'success' | 'warning' | 'danger' | 'neutral';

const TONES: Record<CardTone, { icon: string; trend: string }> = {
  primary: { icon: 'bg-primary-50 text-primary-600', trend: 'text-primary-700' },
  success: { icon: 'bg-green-50 text-green-600', trend: 'text-green-700' },
  warning: { icon: 'bg-amber-50 text-amber-600', trend: 'text-amber-700' },
  danger: { icon: 'bg-red-50 text-red-600', trend: 'text-red-700' },
  neutral: { icon: 'bg-slate-100 text-slate-600', trend: 'text-slate-600' },
};

/**
 * Kartu statistik dashboard / ringkasan header.
 *   <app-card-widget title="Pasien Hari Ini" [value]="128" icon="users" tone="primary" subtitle="+12% dari kemarin" />
 * Konten tambahan (mis. sparkline atau tombol) dapat diproyeksikan ke slot default.
 */
@Component({
  selector: 'app-card-widget',
  imports: [AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="h-full rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <p class="truncate text-sm font-medium text-slate-500">{{ title() }}</p>
          @if (loading()) {
            <div class="mt-2 h-8 w-24 animate-pulse rounded bg-slate-200"></div>
          } @else {
            <p class="mt-1 truncate text-2xl font-semibold tracking-tight text-slate-900">{{ value() }}</p>
          }
        </div>
        @if (icon()) {
          <span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg" [class]="toneClass().icon">
            <app-icon [name]="icon()!" [size]="22" />
          </span>
        }
      </div>
      @if (subtitle()) {
        <p class="mt-2 text-xs" [class]="toneClass().trend">{{ subtitle() }}</p>
      }
      <div class="empty:hidden"><ng-content /></div>
    </div>
  `,
})
export class AppCardWidgetComponent {
  readonly title = input.required<string>();
  readonly value = input<string | number>('-');
  readonly subtitle = input<string>();
  readonly icon = input<string>();
  readonly tone = input<CardTone>('primary');
  readonly loading = input(false);

  protected readonly toneClass = computed(() => TONES[this.tone()]);
}
