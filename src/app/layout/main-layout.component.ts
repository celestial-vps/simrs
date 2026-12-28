import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { AuthService } from '../core/services/auth.service';
import { MenuService } from '../core/services/menu.service';
import { AppConfirmDialogComponent } from '../shared';
import { SidebarComponent } from './sidebar.component';
import { TopbarComponent } from './topbar.component';

/** Kerangka halaman setelah login: sidebar dinamis RBAC + topbar + konten. */
@Component({
  selector: 'app-main-layout',
  imports: [RouterOutlet, SidebarComponent, TopbarComponent, AppConfirmDialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex h-screen overflow-hidden bg-slate-50">
      <!-- Sidebar desktop -->
      <div class="hidden lg:block"><app-sidebar /></div>

      <!-- Sidebar mobile (drawer) -->
      @if (mobileOpen()) {
        <div class="fixed inset-0 z-40 lg:hidden">
          <div class="absolute inset-0 bg-slate-900/40" (click)="mobileOpen.set(false)" aria-hidden="true"></div>
          <div class="relative h-full w-72"><app-sidebar (navigate)="mobileOpen.set(false)" /></div>
        </div>
      }

      <div class="flex min-w-0 flex-1 flex-col">
        <app-topbar (toggleSidebar)="mobileOpen.set(!mobileOpen())" />
        <main class="scrollbar-thin flex-1 overflow-y-auto">
          <div class="mx-auto max-w-[1600px] p-4 lg:p-6">
            <router-outlet />
          </div>
        </main>
      </div>
    </div>
    <app-confirm-dialog />
  `,
})
export class MainLayoutComponent implements OnInit {
  private readonly menu = inject(MenuService);
  private readonly auth = inject(AuthService);
  protected readonly mobileOpen = signal(false);

  ngOnInit(): void {
    this.menu.load();
    // Sinkronkan profil & permission terbaru (mis. setelah admin mengubah role).
    this.auth.loadProfile().subscribe();
  }
}
