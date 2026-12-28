import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';

/**
 * Tombol standar.
 *   <app-button variant="primary" [loading]="saving()" (click)="save()">Simpan</app-button>
 * Saat `loading` atau `disabled`, klik pada host tidak diteruskan.
 */
@Component({
  selector: 'app-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class]': 'hostClass()',
    '(click)': 'onHostClick($event)',
  },
  template: `
    <button
      class="inline-flex w-full items-center justify-center gap-2 rounded-lg font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
      [class]="buttonClass()"
      [type]="type()"
      [disabled]="disabled() || loading()"
      [attr.aria-busy]="loading()"
    >
      @if (loading()) {
        <svg class="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
          <path class="opacity-90" fill="currentColor" d="M4 12a8 8 0 0 1 8-8v4a4 4 0 0 0-4 4H4z"></path>
        </svg>
      }
      <ng-content />
    </button>
  `,
})
export class AppButtonComponent {
  readonly variant = input<ButtonVariant>('primary');
  readonly size = input<ButtonSize>('md');
  readonly type = input<'button' | 'submit' | 'reset'>('button');
  readonly loading = input(false);
  readonly disabled = input(false);
  readonly fullWidth = input(false);

  protected readonly hostClass = computed(() => {
    const block = this.fullWidth() ? 'block w-full' : 'inline-block';
    const blocked = this.disabled() || this.loading() ? ' pointer-events-none' : '';
    return block + blocked;
  });

  protected readonly buttonClass = computed(() => {
    const sizes: Record<ButtonSize, string> = {
      sm: 'px-3 py-1.5 text-xs',
      md: 'px-4 py-2 text-sm',
      lg: 'px-5 py-2.5 text-base',
    };
    const variants: Record<ButtonVariant, string> = {
      primary: 'bg-primary-600 text-white shadow-sm hover:bg-primary-700 focus-visible:outline-primary-600',
      secondary: 'border border-slate-300 bg-white text-slate-700 shadow-sm hover:bg-slate-50 focus-visible:outline-primary-600',
      danger: 'bg-red-600 text-white shadow-sm hover:bg-red-700 focus-visible:outline-red-600',
      ghost: 'text-slate-600 hover:bg-slate-100 focus-visible:outline-primary-600',
    };
    return `${sizes[this.size()]} ${variants[this.variant()]}`;
  });

  protected onHostClick(event: Event): void {
    if (this.disabled() || this.loading()) {
      event.stopImmediatePropagation();
      event.preventDefault();
    }
  }
}
