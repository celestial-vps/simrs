import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';

import { MenuNode } from '../core/models/api.models';
import { MenuService } from '../core/services/menu.service';
import { AppIconComponent } from '../shared';
import { environment } from '../../environments/environment';

/** Sidebar bertingkat dinamis: pohon menu dari /auth/menus (sudah difilter RBAC di backend). */
@Component({
  selector: 'app-sidebar',
  imports: [RouterLink, RouterLinkActive, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <aside class="flex h-full w-72 flex-col border-r border-slate-200 bg-white">
      <div class="flex h-16 shrink-0 items-center gap-3 border-b border-slate-200 px-5">
        <span class="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-600 text-white">
          <app-icon name="heart" [size]="20" />
        </span>
        <div class="min-w-0">
          <p class="truncate text-sm font-bold text-slate-900">{{ appName }}</p>
          <p class="text-[11px] text-slate-500">SIMRS &amp; ERP Rumah Sakit</p>
        </div>
      </div>

      <div class="px-3 pt-3">
        <input
          type="search"
          class="block w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm placeholder:text-slate-400 focus:border-primary-500 focus:bg-white focus:outline-2 focus:outline-primary-500"
          placeholder="Cari menu..."
          [value]="filterText()"
          (input)="filterText.set($any($event.target).value)"
          aria-label="Cari menu"
        />
      </div>

      <nav class="scrollbar-thin flex-1 overflow-y-auto px-3 py-3" aria-label="Menu utama">
        @if (menu.loading() && !menu.menus().length) {
          @for (i of [1, 2, 3, 4, 5, 6]; track i) {
            <div class="mb-2 h-9 animate-pulse rounded-lg bg-slate-100"></div>
          }
        }
        @if (menu.error()) {
          <div class="rounded-lg bg-red-50 p-3 text-xs text-red-700">
            {{ menu.error() }}
            <button type="button" class="ml-1 font-semibold underline" (click)="menu.load()">Muat ulang</button>
          </div>
        }
        <ul class="space-y-1">
          @for (node of visible(); track node.id) {
            <li>
              @if (node.children?.length) {
                <button
                  type="button"
                  class="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                  [class.bg-primary-50]="containsActive(node)"
                  [class.text-primary-800]="containsActive(node)"
                  [attr.aria-expanded]="isOpen(node)"
                  (click)="toggle(node)"
                >
                  <app-icon [name]="node.icon ?? 'circle'" [size]="18" class="text-slate-500" />
                  <span class="flex-1 truncate text-left">{{ node.title }}</span>
                  <app-icon [name]="isOpen(node) ? 'chevron-up' : 'chevron-down'" [size]="14" class="text-slate-400" />
                </button>
                @if (isOpen(node)) {
                  <ul class="mt-1 ml-4 space-y-0.5 border-l border-slate-200 pl-3">
                    @for (child of node.children; track child.id) {
                      <li>
                        <a
                          [routerLink]="child.path"
                          routerLinkActive="bg-primary-600 !text-white hover:!bg-primary-700"
                          class="flex items-center gap-2 rounded-md px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                          (click)="navigate.emit()"
                        >
                          <span class="truncate">{{ child.title }}</span>
                        </a>
                      </li>
                    }
                  </ul>
                }
              } @else if (node.path) {
                <a
                  [routerLink]="node.path"
                  routerLinkActive="bg-primary-600 !text-white hover:!bg-primary-700"
                  class="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                  (click)="navigate.emit()"
                >
                  <app-icon [name]="node.icon ?? 'circle'" [size]="18" />
                  <span class="truncate">{{ node.title }}</span>
                </a>
              }
            </li>
          }
        </ul>
      </nav>
    </aside>
  `,
})
export class SidebarComponent {
  protected readonly menu = inject(MenuService);
  private readonly router = inject(Router);

  readonly collapsedInitially = input(false);
  readonly navigate = output<void>();

  protected readonly appName = environment.appName;
  protected readonly filterText = signal('');
  private readonly openCodes = signal<Set<string>>(new Set());

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  protected readonly visible = computed<MenuNode[]>(() => {
    const q = this.filterText().trim().toLowerCase();
    const tree = this.menu.menus();
    if (!q) return tree;
    return tree
      .map((n) => {
        const selfMatch = n.title.toLowerCase().includes(q);
        const children = (n.children ?? []).filter((c) => selfMatch || c.title.toLowerCase().includes(q));
        return { ...n, children };
      })
      .filter((n) => n.children.length > 0 || n.title.toLowerCase().includes(q));
  });

  constructor() {
    // Buka otomatis grup yang memuat halaman aktif.
    effect(() => {
      const current = this.url();
      const tree = this.menu.menus();
      const active = tree.find((n) => (n.children ?? []).some((c) => c.path && current.startsWith(c.path)));
      if (active) this.openCodes.update((s) => new Set(s).add(active.code));
    });
  }

  protected isOpen(node: MenuNode): boolean {
    return this.filterText().trim() !== '' || this.openCodes().has(node.code);
  }

  protected toggle(node: MenuNode): void {
    this.openCodes.update((s) => {
      const next = new Set(s);
      if (next.has(node.code)) next.delete(node.code);
      else next.add(node.code);
      return next;
    });
  }

  protected containsActive(node: MenuNode): boolean {
    const current = this.url();
    return (node.children ?? []).some((c) => !!c.path && current.startsWith(c.path));
  }
}
