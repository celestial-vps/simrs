import { Injectable, signal } from '@angular/core';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface Toast {
  id: number;
  type: ToastType;
  title: string;
  message: string;
}

@Injectable({ providedIn: 'root' })
export class ToastService {
  private seq = 0;
  readonly toasts = signal<Toast[]>([]);

  success(message: string, title = 'Berhasil', duration = 4000): void {
    this.push('success', title, message, duration);
  }

  error(message: string, title = 'Terjadi kesalahan', duration = 6000): void {
    this.push('error', title, message, duration);
  }

  warning(message: string, title = 'Perhatian', duration = 5000): void {
    this.push('warning', title, message, duration);
  }

  info(message: string, title = 'Informasi', duration = 4000): void {
    this.push('info', title, message, duration);
  }

  dismiss(id: number): void {
    this.toasts.update((list) => list.filter((t) => t.id !== id));
  }

  private push(type: ToastType, title: string, message: string, duration: number): void {
    const id = ++this.seq;
    // Maksimal 5 toast tampil bersamaan.
    this.toasts.update((list) => [...list.slice(-4), { id, type, title, message }]);
    if (duration > 0) {
      setTimeout(() => this.dismiss(id), duration);
    }
  }
}
