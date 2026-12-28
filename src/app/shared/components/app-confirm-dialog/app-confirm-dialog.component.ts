import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';

import { ConfirmService } from '../../../core/services/confirm.service';
import { AppButtonComponent } from '../app-button/app-button.component';
import { AppIconComponent } from '../app-icon/app-icon.component';
import { AppModalComponent } from '../app-modal/app-modal.component';

/**
 * Dialog konfirmasi (hapus / approve / batal). Dipasang sekali di MainLayout dan dikendalikan ConfirmService:
 *   const ok = await this.confirm.ask({ title: 'Hapus pegawai?', message: '...', variant: 'danger', confirmText: 'Hapus' });
 */
@Component({
  selector: 'app-confirm-dialog',
  imports: [AppModalComponent, AppButtonComponent, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal [open]="!!state()" (openChange)="!$event && confirm.answer(false)" [title]="state()?.title ?? ''" size="sm">
      <div class="flex gap-3">
        <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full" [class]="iconWrap()">
          <app-icon [name]="icon()" [size]="20" />
        </span>
        <p class="pt-2 text-sm whitespace-pre-line text-slate-600">{{ state()?.message }}</p>
      </div>
      <ng-container footer>
        <app-button variant="secondary" (click)="confirm.answer(false)">{{ state()?.cancelText }}</app-button>
        <app-button [variant]="state()?.variant === 'danger' ? 'danger' : 'primary'" (click)="confirm.answer(true)">
          {{ state()?.confirmText }}
        </app-button>
      </ng-container>
    </app-modal>
  `,
})
export class AppConfirmDialogComponent {
  protected readonly confirm = inject(ConfirmService);
  protected readonly state = this.confirm.state;

  protected readonly icon = computed(() => (this.state()?.variant === 'primary' ? 'info' : 'warning'));
  protected readonly iconWrap = computed(() => {
    switch (this.state()?.variant) {
      case 'danger':
        return 'bg-red-100 text-red-600';
      case 'warning':
        return 'bg-amber-100 text-amber-600';
      default:
        return 'bg-primary-100 text-primary-700';
    }
  });
}
