import { AbstractControl, FormGroup } from '@angular/forms';

import { ApiError } from '../core/models/api.models';

/**
 * Menempelkan error validasi 422 dari backend ({ errors: { field: pesan } }) ke FormControl terkait
 * sebagai error `server`, sehingga app-form-input / app-currency-input / app-select-search menampilkannya.
 * Mengembalikan pesan untuk field yang tidak ada di form (ditampilkan lewat toast).
 */
export function applyServerErrors(form: FormGroup, err: ApiError): string[] {
  const leftovers: string[] = [];
  for (const [field, message] of Object.entries(err.fields ?? {})) {
    const control = findControl(form, field);
    if (control) {
      control.setErrors({ ...(control.errors ?? {}), server: message });
      control.markAsTouched();
    } else {
      leftovers.push(`${field}: ${message}`);
    }
  }
  return leftovers;
}

function findControl(form: FormGroup, field: string): AbstractControl | null {
  return form.get(field) ?? form.get(field.replace(/\./g, '_')) ?? null;
}
