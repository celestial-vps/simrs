import { Injectable, inject, signal } from '@angular/core';
import { Observable, map, of, shareReplay } from 'rxjs';

import { ApiService } from '../../core/services/api.service';
import { SelectOption } from '../../shared';
import { Employee, RefItem, ShiftPattern } from './hris.models';

/** Lookup bersama halaman HRIS (unit, departemen, poli, pegawai, pola shift) dengan cache sederhana. */
@Injectable({ providedIn: 'root' })
export class HrisLookupService {
  private readonly api = inject(ApiService);
  private lookups$?: Observable<{ units: RefItem[]; departments: RefItem[] }>;
  readonly patterns = signal<ShiftPattern[]>([]);

  lookups(): Observable<{ units: RefItem[]; departments: RefItem[] }> {
    this.lookups$ ??= this.api.get<{ units: RefItem[]; departments: RefItem[] }>('/hris/lookups').pipe(shareReplay(1));
    return this.lookups$;
  }

  unitOptions(): Observable<SelectOption[]> {
    return this.lookups().pipe(map((l) => (l.units ?? []).map((u) => ({ value: u.id, label: u.name, description: u.code }))));
  }

  departmentOptions(): Observable<SelectOption[]> {
    return this.lookups().pipe(map((l) => (l.departments ?? []).map((d) => ({ value: d.id, label: d.name, description: d.code }))));
  }

  loadPatterns(): Observable<ShiftPattern[]> {
    return this.api.get<ShiftPattern[]>('/hris/shift-patterns').pipe(
      map((list) => {
        this.patterns.set(list);
        return list;
      }),
    );
  }

  /** Fetcher untuk app-select-search: cari poliklinik. */
  readonly searchPolyclinics = (q: string): Observable<SelectOption[]> =>
    this.api.get<RefItem[]>('/hris/polyclinics', { search: q }).pipe(map((list) => list.map((p) => ({ value: p.id, label: p.name, description: p.code }))));

  /** Fetcher pegawai; `doctorsOnly` membatasi ke dokter, `extra` menambah filter (mis. status). */
  employeeFetcher(doctorsOnly = false, extra: Record<string, string> = { status: 'AKTIF' }) {
    return (q: string): Observable<SelectOption[]> =>
      this.api
        .getPage<Employee>('/hris/employees', { page: 1, perPage: 20, search: q, extra: { ...extra, doctors_only: doctorsOnly ? 'true' : undefined } as Record<string, string> })
        .pipe(map((r) => r.items.map((e) => ({ value: e.id, label: e.display_name, description: `${e.employee_no} - ${e.profession.replace(/_/g, ' ')}`, data: e }))));
  }

  /** Resolver label pegawai berdasarkan id (mode edit). */
  readonly resolveEmployee = (id: string | number): Observable<SelectOption | null> =>
    id ? this.api.get<Employee>(`/hris/employees/${id}`).pipe(map((e) => ({ value: e.id, label: e.display_name, description: e.employee_no }))) : of(null);
}
