import { Directive, TemplateRef, ViewContainerRef, effect, inject, input } from '@angular/core';

import { AuthService } from '../services/auth.service';

/**
 * Menampilkan elemen hanya jika user punya permission.
 *   <button *hasPermission="'user.create'">Tambah</button>
 *   <div *hasPermission="['user.update','user.delete']">...</div>             (salah satu)
 *   <div *hasPermission="['a.view','b.view']; mode: 'all'">...</div>          (semua)
 *   <p *hasPermission="'user.delete'; else noAccess">...</p>
 */
@Directive({ selector: '[hasPermission]' })
export class HasPermissionDirective {
  private readonly auth = inject(AuthService);
  private readonly tpl = inject(TemplateRef<unknown>);
  private readonly vcr = inject(ViewContainerRef);

  readonly hasPermission = input.required<string | readonly string[]>();
  readonly hasPermissionMode = input<'any' | 'all'>('any');
  readonly hasPermissionElse = input<TemplateRef<unknown> | null>(null);

  private current: 'main' | 'else' | 'none' = 'none';

  constructor() {
    effect(() => {
      const raw = this.hasPermission();
      const codes = typeof raw === 'string' ? [raw] : raw;
      const allowed = this.hasPermissionMode() === 'all' ? this.auth.hasAll(codes) : this.auth.hasAny(codes);
      const elseTpl = this.hasPermissionElse();

      const next: 'main' | 'else' | 'none' = allowed ? 'main' : elseTpl ? 'else' : 'none';
      if (next === this.current) return;
      this.vcr.clear();
      if (next === 'main') this.vcr.createEmbeddedView(this.tpl);
      else if (next === 'else' && elseTpl) this.vcr.createEmbeddedView(elseTpl);
      this.current = next;
    });
  }
}
