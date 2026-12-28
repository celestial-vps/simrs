import { CdkConnectedOverlay, CdkOverlayOrigin } from '@angular/cdk/overlay';
import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AuthService } from '../core/services/auth.service';
import { AppIconComponent } from '../shared';

/** Topbar: tombol menu (mobile), info user & role, logout. */
@Component({
  selector: 'app-topbar',
  imports: [CdkConnectedOverlay, CdkOverlayOrigin, RouterLink, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="flex h-16 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 lg:px-6">
      <div class="flex items-center gap-3">
        <button type="button" class="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden" aria-label="Buka menu" (click)="toggleSidebar.emit()">
          <app-icon name="menu" [size]="20" />
        </button>
        <p class="hidden text-sm text-slate-500 sm:block">{{ today }}</p>
      </div>

      <button
        type="button"
        cdkOverlayOrigin
        #origin="cdkOverlayOrigin"
        class="flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-slate-100"
        [attr.aria-expanded]="menuOpen()"
        (click)="menuOpen.set(!menuOpen())"
      >
        <span class="flex h-9 w-9 items-center justify-center rounded-full bg-primary-100 text-sm font-semibold text-primary-800">{{ initials() }}</span>
        <span class="hidden text-left sm:block">
          <span class="block max-w-48 truncate text-sm font-medium text-slate-800">{{ auth.user()?.full_name }}</span>
          <span class="block text-xs text-slate-500">{{ auth.user()?.role?.name }}</span>
        </span>
        <app-icon name="chevron-down" [size]="16" class="text-slate-400" />
      </button>

      <ng-template
        cdkConnectedOverlay
        [cdkConnectedOverlayOrigin]="origin"
        [cdkConnectedOverlayOpen]="menuOpen()"
        [cdkConnectedOverlayPositions]="[{ originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 6 }]"
        (overlayOutsideClick)="menuOpen.set(false)"
        (detach)="menuOpen.set(false)"
      >
        <div class="w-56 rounded-xl border border-slate-200 bg-white py-1 shadow-lg" role="menu">
          <div class="border-b border-slate-100 px-4 py-3">
            <p class="truncate text-sm font-semibold text-slate-800">{{ auth.user()?.username }}</p>
            <p class="truncate text-xs text-slate-500">{{ auth.user()?.email ?? '-' }}</p>
          </div>
          <a routerLink="/akun/password" role="menuitem" class="flex items-center gap-2 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50" (click)="menuOpen.set(false)">
            <app-icon name="lock" [size]="16" /> Ubah password
          </a>
          <button type="button" role="menuitem" class="flex w-full items-center gap-2 px-4 py-2 text-sm text-red-600 hover:bg-red-50" (click)="logout()">
            <app-icon name="logout" [size]="16" /> Keluar
          </button>
        </div>
      </ng-template>
    </header>
  `,
})
export class TopbarComponent {
  protected readonly auth = inject(AuthService);
  readonly toggleSidebar = output<void>();
  protected readonly menuOpen = signal(false);
  protected readonly today = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());

  protected readonly initials = computed(() =>
    (this.auth.user()?.full_name ?? '?')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]!.toUpperCase())
      .join(''),
  );

  protected logout(): void {
    this.menuOpen.set(false);
    this.auth.logout().subscribe();
  }
}
