import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

export interface TabItem {
  key: string;
  label: string;
  badge?: string | number | null;
  disabled?: boolean;
}

/**
 * Navigasi tab standar. Konten ditampilkan halaman pemakai berdasarkan nilai `active`.
 *   <app-tabs [tabs]="tabs" [(active)]="tab" />
 *   @switch (tab()) { @case ('roster') { ... } }
 */
@Component({
  selector: 'app-tabs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="scrollbar-thin -mb-px flex gap-1 overflow-x-auto border-b border-slate-200" role="tablist">
      @for (t of tabs(); track t.key) {
        <button
          type="button"
          role="tab"
          class="inline-flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-40"
          [class]="active() === t.key ? 'border-primary-600 text-primary-700' : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-700'"
          [attr.aria-selected]="active() === t.key"
          [disabled]="t.disabled"
          (click)="active.set(t.key)"
        >
          {{ t.label }}
          @if (t.badge !== undefined && t.badge !== null && t.badge !== '') {
            <span class="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">{{ t.badge }}</span>
          }
        </button>
      }
    </div>
  `,
})
export class AppTabsComponent {
  readonly tabs = input.required<TabItem[]>();
  readonly active = model.required<string>();
}
