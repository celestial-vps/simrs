import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

export interface Breadcrumb {
  label: string;
  link?: string | readonly string[];
}

/**
 * Header halaman standar: breadcrumb, judul, subjudul, dan tombol aksi utama.
 *   <app-page-header title="Manajemen User" [breadcrumbs]="[{label:'Administrasi'},{label:'User'}]">
 *     <app-button actions (click)="create()">Tambah User</app-button>
 *   </app-page-header>
 */
@Component({
  selector: 'app-page-header',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'mb-6 block' },
  template: `
    @if (breadcrumbs().length) {
      <nav aria-label="Breadcrumb" class="mb-2">
        <ol class="flex flex-wrap items-center gap-1 text-xs text-slate-500">
          <li><a routerLink="/dashboard" class="hover:text-primary-700">Beranda</a></li>
          @for (b of breadcrumbs(); track $index; let last = $last) {
            <li class="flex items-center gap-1">
              <span aria-hidden="true">/</span>
              @if (b.link && !last) {
                <a [routerLink]="b.link" class="hover:text-primary-700">{{ b.label }}</a>
              } @else {
                <span [class.font-medium]="last" [class.text-slate-700]="last" [attr.aria-current]="last ? 'page' : null">{{ b.label }}</span>
              }
            </li>
          }
        </ol>
      </nav>
    }
    <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div class="min-w-0">
        <h1 class="truncate text-xl font-semibold text-slate-900 sm:text-2xl">{{ title() }}</h1>
        @if (subtitle()) {
          <p class="mt-1 text-sm text-slate-500">{{ subtitle() }}</p>
        }
      </div>
      <div class="flex flex-wrap items-center gap-2 empty:hidden">
        <ng-content select="[actions]" />
      </div>
    </div>
  `,
})
export class AppPageHeaderComponent {
  readonly title = input.required<string>();
  readonly subtitle = input<string>();
  readonly breadcrumbs = input<Breadcrumb[]>([]);
}
