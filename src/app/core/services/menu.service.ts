import { Injectable, inject, signal } from '@angular/core';

import { MenuNode } from '../models/api.models';
import { ApiService } from './api.service';

/** Memuat pohon menu sidebar yang sudah difilter backend berdasarkan RBAC user. */
@Injectable({ providedIn: 'root' })
export class MenuService {
  private readonly api = inject(ApiService);

  readonly menus = signal<MenuNode[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api.get<MenuNode[]>('/auth/menus').subscribe({
      next: (tree) => {
        this.menus.set(tree ?? []);
        this.loading.set(false);
      },
      error: (e: { message?: string }) => {
        this.error.set(e.message ?? 'Gagal memuat menu');
        this.loading.set(false);
      },
    });
  }

  reset(): void {
    this.menus.set([]);
  }
}
