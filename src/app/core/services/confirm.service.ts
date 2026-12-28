import { Injectable, signal } from '@angular/core';

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  variant?: 'danger' | 'warning' | 'primary';
}

interface ConfirmState extends Required<ConfirmOptions> {
  resolve: (value: boolean) => void;
}

/**
 * Dialog konfirmasi terprogram. Satu <app-confirm-dialog> global di MainLayout membaca `state`.
 * Pemakaian: `if (await this.confirm.ask({ title: 'Hapus user?', message: '...', variant: 'danger' })) { ... }`
 */
@Injectable({ providedIn: 'root' })
export class ConfirmService {
  readonly state = signal<ConfirmState | null>(null);

  ask(options: ConfirmOptions): Promise<boolean> {
    // Jika ada dialog yang masih terbuka, anggap dibatalkan.
    this.state()?.resolve(false);
    return new Promise<boolean>((resolve) => {
      this.state.set({
        confirmText: 'Ya, lanjutkan',
        cancelText: 'Batal',
        variant: 'primary',
        ...options,
        resolve,
      });
    });
  }

  answer(value: boolean): void {
    const current = this.state();
    if (!current) return;
    this.state.set(null);
    current.resolve(value);
  }
}
