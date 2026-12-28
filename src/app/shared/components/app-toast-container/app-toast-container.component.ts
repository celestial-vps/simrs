import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { ToastService, ToastType } from '../../../core/services/toast.service';
import { AppIconComponent } from '../app-icon/app-icon.component';

const STYLE: Record<ToastType, { icon: string; color: string }> = {
  success: { icon: 'check-circle', color: 'text-green-600' },
  error: { icon: 'x-circle', color: 'text-red-600' },
  warning: { icon: 'warning', color: 'text-amber-500' },
  info: { icon: 'info', color: 'text-sky-600' },
};

/** Penampung notifikasi toast global (dipasang sekali di AppComponent). */
@Component({
  selector: 'app-toast-container',
  imports: [AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pointer-events-none fixed inset-x-0 top-4 z-[60] flex flex-col items-center gap-2 px-4 sm:items-end sm:pr-6" aria-live="polite">
      @for (t of toast.toasts(); track t.id) {
        <div class="pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-lg" role="status">
          <app-icon [name]="style(t.type).icon" [size]="20" [class]="style(t.type).color" />
          <div class="min-w-0 flex-1">
            <p class="text-sm font-semibold text-slate-900">{{ t.title }}</p>
            <p class="mt-0.5 text-sm break-words text-slate-600">{{ t.message }}</p>
          </div>
          <button type="button" class="-m-1 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600" aria-label="Tutup notifikasi" (click)="toast.dismiss(t.id)">
            <app-icon name="x" [size]="16" />
          </button>
        </div>
      }
    </div>
  `,
})
export class AppToastContainerComponent {
  protected readonly toast = inject(ToastService);
  protected style(type: ToastType) {
    return STYLE[type];
  }
}
