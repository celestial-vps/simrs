import { A11yModule } from '@angular/cdk/a11y';
import { ChangeDetectionStrategy, Component, computed, effect, input, model, output } from '@angular/core';

import { AppIconComponent } from '../app-icon/app-icon.component';

export type ModalSize = 'sm' | 'md' | 'lg' | 'xl' | 'fullscreen';

let nextId = 0;

/**
 * Dialog modal reusable.
 *   <app-modal [(open)]="formOpen" title="Tambah User" size="lg">
 *     ...isi form...
 *     <ng-container footer>
 *       <app-button variant="secondary" (click)="formOpen.set(false)">Batal</app-button>
 *       <app-button (click)="save()">Simpan</app-button>
 *     </ng-container>
 *   </app-modal>
 * Escape dan klik latar menutup modal kecuali `dismissible` = false (mis. saat menyimpan).
 */
@Component({
  selector: 'app-modal',
  imports: [A11yModule, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'onEscape()' },
  template: `
    @if (open()) {
      <div class="fixed inset-0 z-50 flex items-end justify-center sm:items-center" [class.sm:p-4]="size() !== 'fullscreen'">
        <div class="absolute inset-0 bg-slate-900/50 backdrop-blur-[1px]" aria-hidden="true" (click)="onBackdrop()"></div>
        <div
          cdkTrapFocus
          [cdkTrapFocusAutoCapture]="true"
          role="dialog"
          aria-modal="true"
          [attr.aria-labelledby]="titleId"
          class="relative flex w-full flex-col bg-white shadow-xl"
          [class]="panelClass()"
        >
          <header class="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
            <div class="min-w-0">
              <h2 [id]="titleId" class="truncate text-base font-semibold text-slate-900">{{ title() }}</h2>
              @if (subtitle()) {
                <p class="mt-0.5 text-xs text-slate-500">{{ subtitle() }}</p>
              }
            </div>
            @if (dismissible()) {
              <button type="button" class="-m-1 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600" aria-label="Tutup" (click)="close()">
                <app-icon name="x" [size]="18" />
              </button>
            }
          </header>
          <div class="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <ng-content />
          </div>
          <footer class="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 empty:hidden">
            <ng-content select="[footer]" />
          </footer>
        </div>
      </div>
    }
  `,
})
export class AppModalComponent {
  readonly open = model(false);
  readonly title = input.required<string>();
  readonly subtitle = input<string>();
  readonly size = input<ModalSize>('md');
  readonly dismissible = input(true);
  readonly closeOnBackdrop = input(true);
  readonly closed = output<void>();

  protected readonly titleId = `app-modal-title-${++nextId}`;

  protected readonly panelClass = computed(() => {
    const sizes: Record<ModalSize, string> = {
      sm: 'max-h-[90vh] rounded-t-xl sm:max-w-sm sm:rounded-xl',
      md: 'max-h-[90vh] rounded-t-xl sm:max-w-lg sm:rounded-xl',
      lg: 'max-h-[90vh] rounded-t-xl sm:max-w-3xl sm:rounded-xl',
      xl: 'max-h-[92vh] rounded-t-xl sm:max-w-6xl sm:rounded-xl',
      fullscreen: 'h-full max-h-full',
    };
    return sizes[this.size()];
  });

  constructor() {
    // Kunci scroll halaman selama modal terbuka.
    effect((onCleanup) => {
      if (!this.open()) return;
      const prev = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      onCleanup(() => (document.body.style.overflow = prev));
    });
  }

  close(): void {
    if (!this.open()) return;
    this.open.set(false);
    this.closed.emit();
  }

  protected onBackdrop(): void {
    if (this.dismissible() && this.closeOnBackdrop()) this.close();
  }

  protected onEscape(): void {
    if (this.open() && this.dismissible()) this.close();
  }
}
