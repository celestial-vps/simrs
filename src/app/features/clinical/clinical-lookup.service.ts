import { Injectable, inject } from '@angular/core';
import { Observable, map, shareReplay } from 'rxjs';

import { ApiService } from '../../core/services/api.service';
import { SelectOption } from '../../shared';
import { CodeRow, DrugRow, LabTest, RadExam } from './clinical.models';

/** Lookup bersama halaman klinis & penunjang (ICD, obat, pemeriksaan lab/radiologi, staf). */
@Injectable({ providedIn: 'root' })
export class ClinicalLookupService {
  private readonly api = inject(ApiService);
  private labTests$?: Observable<LabTest[]>;
  private radExams$?: Observable<RadExam[]>;

  private static codeLabel(c: CodeRow): string {
    return `${c.code} - ${c.name_id || c.name_en}`;
  }

  /** ICD-10; nilai = id. */
  readonly icd10 = (q: string): Observable<SelectOption<CodeRow>[]> =>
    this.api.get<CodeRow[]>('/emr/icd10', { search: q }).pipe(map((l) => l.map((c) => ({ value: c.id, label: ClinicalLookupService.codeLabel(c), description: c.name_en, data: c }))));

  /** ICD-10 untuk form dinamis; nilai = teks "KODE - Nama". */
  readonly icd10Text = (q: string): Observable<SelectOption[]> =>
    this.api.get<CodeRow[]>('/emr/icd10', { search: q }).pipe(map((l) => l.map((c) => ({ value: ClinicalLookupService.codeLabel(c), label: ClinicalLookupService.codeLabel(c) }))));

  readonly icd9 = (q: string): Observable<SelectOption<CodeRow>[]> =>
    this.api.get<CodeRow[]>('/emr/icd9', { search: q }).pipe(map((l) => l.map((c) => ({ value: c.id, label: ClinicalLookupService.codeLabel(c), description: c.name_en, data: c }))));

  readonly drugs = (q: string): Observable<SelectOption<DrugRow>[]> =>
    this.api.get<DrugRow[]>('/emr/drugs', { search: q }).pipe(
      map((l) =>
        l.map((d) => ({
          value: d.id,
          label: d.name,
          description: [d.generic_name, d.formulary_type.replace(/_/g, ' '), d.is_high_alert ? 'HIGH ALERT' : '', d.is_lasa ? 'LASA' : '', `per ${d.base_unit}`]
            .filter(Boolean)
            .join(' - '),
          data: d,
        })),
      ),
    );

  /** Staf IBS: role SURGEON | ANESTHESIOLOGIST | CLINICAL; nilai = employee_id. */
  staff(role: string, valueKey: 'employee_id' | 'doctor_id' = 'employee_id') {
    return (q: string): Observable<SelectOption[]> =>
      this.api
        .get<{ employee_id: number; doctor_id: number | null; full_name: string; profession: string; specialization: string | null }[]>('/ok/staff', { search: q, role })
        .pipe(
          map((l) =>
            l
              .filter((s) => valueKey === 'employee_id' || s.doctor_id)
              .map((s) => ({ value: (valueKey === 'doctor_id' ? s.doctor_id : s.employee_id) as number, label: s.full_name, description: s.specialization ?? s.profession.replace(/_/g, ' ') })),
          ),
        );
  }

  labTests(): Observable<LabTest[]> {
    this.labTests$ ??= this.api.get<LabTest[]>('/lab/tests').pipe(shareReplay(1));
    return this.labTests$;
  }

  radExams(): Observable<RadExam[]> {
    this.radExams$ ??= this.api.get<RadExam[]>('/rad/exams').pipe(shareReplay(1));
    return this.radExams$;
  }
}
