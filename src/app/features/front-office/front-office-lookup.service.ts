import { Injectable, inject } from '@angular/core';
import { Observable, map, of, shareReplay } from 'rxjs';

import { ApiService } from '../../core/services/api.service';
import { SelectOption } from '../../shared';
import { DoctorLookup, Patient, Payer, PolyclinicLookup, QueueCluster, WardLookup } from './front-office.models';

/** Lookup bersama halaman Front Office (pasien, poli, dokter, penjamin, cluster antrean, bangsal). */
@Injectable({ providedIn: 'root' })
export class FrontOfficeLookupService {
  private readonly api = inject(ApiService);
  private payers$?: Observable<Payer[]>;
  private clusters$?: Observable<QueueCluster[]>;
  private wards$?: Observable<WardLookup[]>;

  payers(): Observable<Payer[]> {
    this.payers$ ??= this.api.get<Payer[]>('/payers').pipe(shareReplay(1));
    return this.payers$;
  }

  payerOptions(): Observable<SelectOption<Payer>[]> {
    return this.payers().pipe(map((list) => list.map((p) => ({ value: p.id, label: p.name, description: p.payer_type, data: p }))));
  }

  clusters(): Observable<QueueCluster[]> {
    this.clusters$ ??= this.api.get<QueueCluster[]>('/queue/clusters').pipe(shareReplay(1));
    return this.clusters$;
  }

  wards(): Observable<WardLookup[]> {
    this.wards$ ??= this.api.get<WardLookup[]>('/adt/wards').pipe(shareReplay(1));
    return this.wards$;
  }

  /** Fetcher pasien aktif: cari nama, No. RM, NIK, No. BPJS, telepon, barcode gelang. */
  readonly searchPatients = (q: string): Observable<SelectOption<Patient>[]> =>
    this.api.getPage<Patient>('/patients', { page: 1, perPage: 20, search: q, extra: { status: 'AKTIF' } }).pipe(
      map((r) =>
        r.items.map((p) => ({
          value: p.id,
          label: `${p.full_name} (${p.medical_record_no})`,
          description: `${p.gender === 'L' ? 'L' : 'P'} - ${p.birth_date} - ${p.age}${p.nik ? ' - NIK ' + p.nik : ''}${p.is_deceased ? ' - MENINGGAL' : ''}`,
          data: p,
        })),
      ),
    );

  readonly resolvePatient = (id: string | number): Observable<SelectOption | null> =>
    id ? this.api.get<Patient>(`/patients/${id}`).pipe(map((p) => ({ value: p.id, label: `${p.full_name} (${p.medical_record_no})`, data: p }))) : of(null);

  readonly searchPolyclinics = (q: string): Observable<SelectOption<PolyclinicLookup>[]> =>
    this.api
      .get<PolyclinicLookup[]>('/front-office/polyclinics', { search: q })
      .pipe(map((list) => list.map((p) => ({ value: p.id, label: p.name, description: `${p.code} - ${p.queue_cluster.replace(/_/g, ' ')}`, data: p }))));

  /** Fetcher dokter; opsional dibatasi poliklinik. */
  doctorFetcher(polyclinicId: () => number | null = () => null) {
    return (q: string): Observable<SelectOption<DoctorLookup>[]> =>
      this.api
        .get<DoctorLookup[]>('/front-office/doctors', { search: q, polyclinic_id: polyclinicId() ?? undefined })
        .pipe(map((list) => list.map((d) => ({ value: d.id, label: d.name, description: d.specialization ?? d.employee_no, data: d }))));
  }

  readonly searchUsers = (q: string): Observable<SelectOption[]> =>
    this.api
      .get<{ id: number; username: string; full_name: string }[]>('/customer-care/assignees', { search: q })
      .pipe(map((list) => list.map((u) => ({ value: u.id, label: u.full_name, description: u.username }))));

  readonly searchUnits = (q: string): Observable<SelectOption[]> =>
    this.api
      .get<{ id: number; code: string; name: string }[]>('/customer-care/units', { search: q })
      .pipe(map((list) => list.map((u) => ({ value: u.id, label: u.name, description: u.code }))));
}
