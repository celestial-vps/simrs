import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';

import { AppIconComponent } from '../app-icon/app-icon.component';

export interface UploadedFile {
  name: string;
  url: string;
  mimeType?: string;
  size?: number;
}

interface PendingFile {
  id: number;
  file: File;
  previewUrl: string | null;
  kind: 'image' | 'pdf' | 'other';
}

let seq = 0;

/**
 * Upload & preview berkas (PDF klaim, hasil penunjang, foto). Validasi tipe & ukuran di sisi klien;
 * pengiriman ke server dilakukan halaman pemakai melalui event `filesChange` (FormData).
 *   <app-file-uploader accept=".pdf,image/*" [maxSizeMb]="10" [multiple]="true" (filesChange)="files = $event" />
 */
@Component({
  selector: 'app-file-uploader',
  imports: [AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (label()) {
      <p class="mb-1 text-sm font-medium text-slate-700">{{ label() }}</p>
    }
    <label
      class="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors"
      [class]="dragging() ? 'border-primary-500 bg-primary-50' : 'border-slate-300 bg-slate-50 hover:border-primary-400'"
      [class.pointer-events-none]="disabled()"
      [class.opacity-60]="disabled()"
      (dragover)="onDragOver($event)"
      (dragleave)="dragging.set(false)"
      (drop)="onDrop($event)"
    >
      <app-icon name="upload" [size]="28" class="text-primary-600" />
      <span class="text-sm text-slate-700"><span class="font-semibold text-primary-700">Pilih berkas</span> atau seret ke sini</span>
      <span class="text-xs text-slate-500">{{ acceptLabel() }} - maks. {{ maxSizeMb() }} MB{{ multiple() ? ' per berkas' : '' }}</span>
      <input type="file" class="sr-only" [accept]="accept()" [multiple]="multiple()" [disabled]="disabled()" (change)="onPick($event)" />
    </label>

    @if (error()) {
      <p class="mt-2 text-xs text-red-600" role="alert">{{ error() }}</p>
    }

    @if (existing().length || pending().length) {
      <ul class="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        @for (f of existing(); track f.url) {
          <li class="flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-2">
            <span class="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md bg-slate-100 text-slate-500">
              @if (isImage(f.mimeType, f.name)) {
                <img [src]="f.url" [alt]="f.name" class="h-full w-full object-cover" />
              } @else {
                <app-icon name="file" [size]="22" />
              }
            </span>
            <div class="min-w-0 flex-1">
              <a [href]="f.url" target="_blank" rel="noopener" class="block truncate text-sm font-medium text-primary-700 hover:underline">{{ f.name }}</a>
              @if (f.size) {
                <p class="text-xs text-slate-500">{{ sizeLabel(f.size) }}</p>
              }
            </div>
            @if (!disabled()) {
              <button type="button" class="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600" [attr.aria-label]="'Hapus ' + f.name" (click)="removeExisting.emit(f)">
                <app-icon name="trash" [size]="16" />
              </button>
            }
          </li>
        }
        @for (p of pending(); track p.id) {
          <li class="flex items-center gap-3 rounded-lg border border-primary-200 bg-primary-50/40 p-2">
            <span class="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md bg-white text-slate-500">
              @if (p.kind === 'image' && p.previewUrl) {
                <img [src]="p.previewUrl" [alt]="p.file.name" class="h-full w-full object-cover" />
              } @else {
                <app-icon [name]="p.kind === 'pdf' ? 'file' : 'paperclip'" [size]="22" />
              }
            </span>
            <div class="min-w-0 flex-1">
              @if (p.previewUrl && p.kind === 'pdf') {
                <a [href]="p.previewUrl" target="_blank" rel="noopener" class="block truncate text-sm font-medium text-primary-700 hover:underline">{{ p.file.name }}</a>
              } @else {
                <p class="truncate text-sm font-medium text-slate-800">{{ p.file.name }}</p>
              }
              <p class="text-xs text-slate-500">{{ sizeLabel(p.file.size) }} - belum diunggah</p>
            </div>
            <button type="button" class="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600" [attr.aria-label]="'Batalkan ' + p.file.name" (click)="remove(p.id)">
              <app-icon name="x" [size]="16" />
            </button>
          </li>
        }
      </ul>
    }
  `,
})
export class AppFileUploaderComponent {
  private readonly destroyRef = inject(DestroyRef);

  readonly label = input<string>();
  readonly accept = input('.pdf,image/*');
  readonly maxSizeMb = input(10);
  readonly multiple = input(false);
  readonly maxFiles = input(10);
  readonly disabled = input(false);
  /** Berkas yang sudah tersimpan di server. */
  readonly existing = input<UploadedFile[]>([]);

  readonly filesChange = output<File[]>();
  readonly removeExisting = output<UploadedFile>();

  protected readonly pending = signal<PendingFile[]>([]);
  protected readonly dragging = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly acceptLabel = computed(() =>
    this.accept()
      .split(',')
      .map((a) => (a.trim() === 'image/*' ? 'Gambar' : a.trim().replace('.', '').toUpperCase()))
      .join(', '),
  );

  constructor() {
    this.destroyRef.onDestroy(() => this.pending().forEach((p) => p.previewUrl && URL.revokeObjectURL(p.previewUrl)));
  }

  /** Kosongkan daftar berkas tertunda (dipanggil setelah unggah berhasil). */
  clear(): void {
    this.pending().forEach((p) => p.previewUrl && URL.revokeObjectURL(p.previewUrl));
    this.pending.set([]);
    this.filesChange.emit([]);
  }

  protected onPick(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.addFiles(Array.from(input.files ?? []));
    input.value = '';
  }

  protected onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(true);
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    if (this.disabled()) return;
    this.addFiles(Array.from(event.dataTransfer?.files ?? []));
  }

  protected remove(id: number): void {
    const target = this.pending().find((p) => p.id === id);
    if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
    this.pending.update((list) => list.filter((p) => p.id !== id));
    this.filesChange.emit(this.pending().map((p) => p.file));
  }

  protected isImage(mime?: string, name?: string): boolean {
    return (mime ?? '').startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp)$/i.test(name ?? '');
  }

  protected sizeLabel(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }

  private addFiles(files: File[]): void {
    this.error.set(null);
    if (!files.length) return;
    const maxBytes = this.maxSizeMb() * 1024 * 1024;
    const errors: string[] = [];
    const accepted: PendingFile[] = [];
    for (const file of files) {
      if (!this.matchesAccept(file)) {
        errors.push(`${file.name}: tipe berkas tidak diizinkan`);
        continue;
      }
      if (file.size > maxBytes) {
        errors.push(`${file.name}: melebihi ${this.maxSizeMb()} MB`);
        continue;
      }
      const kind: PendingFile['kind'] = file.type.startsWith('image/') ? 'image' : file.type === 'application/pdf' ? 'pdf' : 'other';
      accepted.push({ id: ++seq, file, kind, previewUrl: kind === 'other' ? null : URL.createObjectURL(file) });
    }
    let next = this.multiple() ? [...this.pending(), ...accepted] : accepted.slice(0, 1);
    if (!this.multiple()) this.pending().forEach((p) => p.previewUrl && URL.revokeObjectURL(p.previewUrl));
    if (next.length > this.maxFiles()) {
      errors.push(`Maksimal ${this.maxFiles()} berkas`);
      next.slice(this.maxFiles()).forEach((p) => p.previewUrl && URL.revokeObjectURL(p.previewUrl));
      next = next.slice(0, this.maxFiles());
    }
    this.pending.set(next);
    if (errors.length) this.error.set(errors.join('; '));
    this.filesChange.emit(next.map((p) => p.file));
  }

  private matchesAccept(file: File): boolean {
    const rules = this.accept()
      .split(',')
      .map((r) => r.trim().toLowerCase())
      .filter(Boolean);
    if (!rules.length) return true;
    const name = file.name.toLowerCase();
    const type = file.type.toLowerCase();
    return rules.some((r) => (r.startsWith('.') ? name.endsWith(r) : r.endsWith('/*') ? type.startsWith(r.slice(0, -1)) : type === r));
  }
}
