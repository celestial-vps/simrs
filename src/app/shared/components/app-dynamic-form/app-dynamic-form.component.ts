import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Observable, Subscription } from 'rxjs';

import { ApiError } from '../../../core/models/api.models';
import { ApiService } from '../../../core/services/api.service';
import { AppButtonComponent } from '../app-button/app-button.component';
import { AppCheckboxComponent } from '../app-checkbox/app-checkbox.component';
import { AppFileUploaderComponent } from '../app-file-uploader/app-file-uploader.component';
import { AppFormInputComponent } from '../app-form-input/app-form-input.component';
import { AppSelectSearchComponent, SelectOption } from '../app-select-search/app-select-search.component';

export interface FormFieldDef {
  name: string;
  label: string;
  type: string;
  required?: boolean;
  options?: string[];
  min?: number;
  max?: number;
  multiple?: boolean;
  category?: string;
}

export interface FormSectionDef {
  key: string;
  title: string;
  fields: FormFieldDef[];
}

export interface FormSchema {
  sections: FormSectionDef[];
}

export interface StoredFile {
  id: number;
  name: string;
}

/** Tipe field yang diisi lewat widget khusus (tabel terpisah); form hanya menampilkan ringkasannya. */
export const SPECIALTY_TYPES = new Set(['odontogram', 'growth_chart', 'partograph', 'refraction']);

/** Regio tubuh untuk field bertipe bodymap (status lokalis). */
export const BODY_REGIONS = [
  'Kepala', 'Wajah', 'Leher', 'Dada kanan', 'Dada kiri', 'Punggung', 'Abdomen kanan atas', 'Abdomen kiri atas', 'Abdomen kanan bawah',
  'Abdomen kiri bawah', 'Genitalia', 'Bokong', 'Lengan atas kanan', 'Lengan atas kiri', 'Lengan bawah kanan', 'Lengan bawah kiri',
  'Tangan kanan', 'Tangan kiri', 'Paha kanan', 'Paha kiri', 'Tungkai bawah kanan', 'Tungkai bawah kiri', 'Kaki kanan', 'Kaki kiri',
];

type Value = Record<string, unknown>;

/**
 * Merender skema asesmen JSONB (assessment_templates.form_schema) menjadi form memakai komponen shared.
 *   <app-dynamic-form [schema]="tpl.form_schema" [value]="data" (valueChange)="data = $event" [icdFetcher]="lookup.icd10Text" />
 * Tipe: text, textarea, number, date, select, multiselect, bodymap, icd10, file, drawing, serta tipe widget khusus
 * (odontogram, growth_chart, partograph, refraction) yang nilainya diisi dari `specialtyNotes`.
 */
@Component({
  selector: 'app-dynamic-form',
  imports: [ReactiveFormsModule, AppFormInputComponent, AppSelectSearchComponent, AppCheckboxComponent, AppFileUploaderComponent, AppButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './app-dynamic-form.component.html',
  styleUrl: './app-dynamic-form.component.css',
})
export class AppDynamicFormComponent {
  private readonly api = inject(ApiService);
  private readonly destroyRef = inject(DestroyRef);

  readonly schema = input<FormSchema | null>(null);
  readonly value = input<Value | null>(null);
  readonly readonly = input(false);
  /** Pencarian ICD-10 untuk field icd10; nilai disimpan sebagai teks "KODE - Nama". */
  readonly icdFetcher = input<(q: string) => Observable<SelectOption[]>>();
  /** Ringkasan widget khusus per tipe (mis. { odontogram: '3 gigi tercatat' }). */
  readonly specialtyNotes = input<Record<string, string>>({});
  /** Pemilik lampiran untuk field file (registrasi). */
  readonly registrationId = input<number | null>(null);
  readonly valueChange = output<Value>();

  protected form = new FormGroup<Record<string, FormGroup | FormControl>>({});
  protected readonly files = signal<Record<string, StoredFile[]>>({});
  protected readonly drawings = signal<Record<string, string | null>>({});
  protected readonly uploading = signal<string | null>(null);
  protected readonly uploadError = signal<string | null>(null);
  protected readonly bodyRegions = BODY_REGIONS;
  private sub?: Subscription;
  private drawingField: string | null = null;

  constructor() {
    effect(() => {
      const schema = this.schema();
      const value = this.value();
      const ro = this.readonly();
      const notes = this.specialtyNotes();
      untracked(() => this.build(schema, value ?? {}, ro, notes));
    });
    this.destroyRef.onDestroy(() => this.sub?.unsubscribe());
  }

  protected isSpecialty(f: FormFieldDef): boolean {
    return SPECIALTY_TYPES.has(f.type);
  }

  protected optionsOf(f: FormFieldDef): SelectOption[] {
    return (f.options ?? []).map((o) => ({ value: o, label: o }));
  }

  protected multiOptions(f: FormFieldDef): string[] {
    return f.type === 'bodymap' ? this.bodyRegions : (f.options ?? []);
  }

  protected group(name: string): FormGroup {
    return this.form.controls[name] as FormGroup;
  }

  protected control(name: string): FormControl {
    return this.form.controls[name] as FormControl;
  }

  protected optKey(i: number): string {
    return `o${i}`;
  }

  protected inputType(f: FormFieldDef): 'text' | 'number' | 'date' | 'textarea' {
    return f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : f.type === 'textarea' ? 'textarea' : 'text';
  }

  protected noteFor(f: FormFieldDef): string {
    return this.specialtyNotes()[f.type] ?? 'Belum diisi. Lengkapi pada tab pemeriksaan khusus.';
  }

  private build(schema: FormSchema | null, value: Value, ro: boolean, notes: Record<string, string>): void {
    this.sub?.unsubscribe();
    const controls: Record<string, FormGroup | FormControl> = {};
    const files: Record<string, StoredFile[]> = {};
    const drawings: Record<string, string | null> = {};
    for (const sec of schema?.sections ?? []) {
      for (const f of sec.fields) {
        const v = value[f.name];
        if (f.type === 'multiselect' || f.type === 'bodymap') {
          const chosen = new Set(Array.isArray(v) ? v.map(String) : []);
          const g: Record<string, FormControl<boolean>> = {};
          this.multiOptions(f).forEach((o, i) => (g[this.optKey(i)] = new FormControl(chosen.has(o), { nonNullable: true })));
          controls[f.name] = new FormGroup(g);
        } else if (f.type === 'file') {
          files[f.name] = Array.isArray(v) ? (v as StoredFile[]) : [];
        } else if (f.type === 'drawing') {
          drawings[f.name] = typeof v === 'string' ? v : null;
        } else if (SPECIALTY_TYPES.has(f.type)) {
          controls[f.name] = new FormControl(notes[f.type] ?? null);
        } else {
          controls[f.name] = new FormControl(v ?? null);
        }
      }
    }
    this.form = new FormGroup(controls);
    this.files.set(files);
    this.drawings.set(drawings);
    if (ro) this.form.disable({ emitEvent: false });
    this.sub = this.form.valueChanges.subscribe(() => this.emit());
    // Nilai widget khusus ikut terkirim walau user belum menyentuh form.
    if (Object.keys(notes).length) this.emit();
  }

  private emit(): void {
    const out: Value = {};
    for (const sec of this.schema()?.sections ?? []) {
      for (const f of sec.fields) {
        if (f.type === 'multiselect' || f.type === 'bodymap') {
          const raw = this.group(f.name).getRawValue() as Record<string, boolean>;
          out[f.name] = this.multiOptions(f).filter((_, i) => raw[this.optKey(i)]);
        } else if (f.type === 'file') {
          out[f.name] = this.files()[f.name] ?? [];
        } else if (f.type === 'drawing') {
          out[f.name] = this.drawings()[f.name] ?? null;
        } else {
          out[f.name] = this.control(f.name).value;
        }
      }
    }
    this.valueChange.emit(out);
  }

  // ------------------------------------------------------------ lampiran

  protected upload(f: FormFieldDef, list: File[]): void {
    const regId = this.registrationId();
    if (!list.length || !regId) return;
    this.uploading.set(f.name);
    this.uploadError.set(null);
    const file = list[0];
    const fd = new FormData();
    fd.append('owner_table', 'registrations');
    fd.append('owner_id', String(regId));
    fd.append('category', (f.category ?? 'ASESMEN_' + f.name).toUpperCase().replace(/[^A-Z0-9_]/g, '_').slice(0, 40));
    fd.append('file', file);
    this.api.upload<{ id: number; file_name: string }>('/attachments', fd).subscribe({
      next: (a) => {
        this.uploading.set(null);
        this.files.update((m) => ({ ...m, [f.name]: [...(m[f.name] ?? []), { id: a.id, name: a.file_name }] }));
        this.emit();
      },
      error: (e: ApiError) => {
        this.uploading.set(null);
        this.uploadError.set(e.message);
      },
    });
  }

  protected removeFile(f: FormFieldDef, id: number): void {
    this.files.update((m) => ({ ...m, [f.name]: (m[f.name] ?? []).filter((x) => x.id !== id) }));
    this.emit();
  }

  protected download(file: StoredFile): void {
    this.api.getBlob(`/attachments/${file.id}/download`).subscribe((blob) => window.open(URL.createObjectURL(blob), '_blank', 'noopener'));
  }

  // ------------------------------------------------------------ gambar/sketsa

  protected startDraw(name: string, e: PointerEvent): void {
    if (this.readonly()) return;
    const canvas = e.target as HTMLCanvasElement;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    this.drawingField = name;
    canvas.setPointerCapture(e.pointerId);
    const p = this.point(canvas, e);
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
  }

  protected moveDraw(name: string, e: PointerEvent): void {
    if (this.drawingField !== name) return;
    const canvas = e.target as HTMLCanvasElement;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const p = this.point(canvas, e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }

  protected endDraw(name: string, e: PointerEvent): void {
    if (this.drawingField !== name) return;
    this.drawingField = null;
    const canvas = e.target as HTMLCanvasElement;
    this.drawings.update((m) => ({ ...m, [name]: canvas.toDataURL('image/png') }));
    this.emit();
  }

  protected clearDrawing(name: string): void {
    this.drawings.update((m) => ({ ...m, [name]: null }));
    this.emit();
  }

  private point(canvas: HTMLCanvasElement, e: PointerEvent): { x: number; y: number } {
    const r = canvas.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * canvas.width) / r.width, y: ((e.clientY - r.top) * canvas.height) / r.height };
  }
}
