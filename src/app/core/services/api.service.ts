import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, throwError } from 'rxjs';

import { environment } from '../../../environments/environment';
import { ApiError, ApiResponse, PagedResult, TableQuery } from '../models/api.models';

type Params = Record<string, string | number | boolean | null | undefined>;

/** Pembungkus HttpClient: membuka envelope {success,data,meta} dan menormalkan error. */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiUrl;

  get<T>(path: string, params?: Params): Observable<T> {
    return this.http.get<ApiResponse<T>>(this.url(path), { params: this.toHttpParams(params) }).pipe(this.unwrap<T>());
  }

  getPage<T>(path: string, query: Partial<TableQuery> & { extra?: Params }): Observable<PagedResult<T>> {
    const params: Params = {
      page: query.page ?? 1,
      per_page: query.perPage ?? 20,
      search: query.search || undefined,
      sort_by: query.sortBy || undefined,
      sort_dir: query.sortBy ? (query.sortDir ?? 'asc') : undefined,
      ...(query.filters ?? {}),
      ...(query.extra ?? {}),
    };
    return this.http.get<ApiResponse<T[]>>(this.url(path), { params: this.toHttpParams(params) }).pipe(
      map((r) => ({
        items: r.data ?? [],
        total: r.meta?.total ?? 0,
        page: r.meta?.page ?? 1,
        perPage: r.meta?.per_page ?? params['per_page'] as number,
        totalPages: r.meta?.total_pages ?? 0,
      })),
      catchError((e) => throwError(() => ApiService.toApiError(e))),
    );
  }

  post<T>(path: string, body: unknown = {}): Observable<T> {
    return this.http.post<ApiResponse<T>>(this.url(path), body).pipe(this.unwrap<T>());
  }

  put<T>(path: string, body: unknown = {}): Observable<T> {
    return this.http.put<ApiResponse<T>>(this.url(path), body).pipe(this.unwrap<T>());
  }

  patch<T>(path: string, body: unknown = {}): Observable<T> {
    return this.http.patch<ApiResponse<T>>(this.url(path), body).pipe(this.unwrap<T>());
  }

  /** Unggah multipart/form-data (lampiran). */
  upload<T>(path: string, form: FormData): Observable<T> {
    return this.http.post<ApiResponse<T>>(this.url(path), form).pipe(this.unwrap<T>());
  }

  /** Unduh berkas terautentikasi sebagai Blob (header Authorization ikut lewat interceptor). */
  getBlob(path: string, params?: Params): Observable<Blob> {
    return this.http
      .get(this.url(path), { params: this.toHttpParams(params), responseType: 'blob' })
      .pipe(catchError((e) => throwError(() => ApiService.toApiError(e))));
  }

  delete<T = null>(path: string): Observable<T> {
    return this.http.delete<ApiResponse<T>>(this.url(path)).pipe(this.unwrap<T>());
  }

  static toApiError(err: unknown): ApiError {
    if (err instanceof HttpErrorResponse) {
      const body = err.error as Partial<ApiResponse<unknown>> | null;
      if (err.status === 0) {
        return { status: 0, message: 'Server tidak dapat dihubungi. Periksa koneksi atau pastikan backend berjalan.', fields: {} };
      }
      return {
        status: err.status,
        message: body?.message || err.statusText || 'Terjadi kesalahan',
        fields: body?.errors ?? {},
        data: body?.data,
      };
    }
    return { status: -1, message: err instanceof Error ? err.message : 'Terjadi kesalahan', fields: {} };
  }

  private unwrap<T>() {
    return (source: Observable<ApiResponse<T>>): Observable<T> =>
      source.pipe(
        map((r) => r.data),
        catchError((e) => throwError(() => ApiService.toApiError(e))),
      );
  }

  private url(path: string): string {
    return `${this.base}${path.startsWith('/') ? path : '/' + path}`;
  }

  private toHttpParams(params?: Params): HttpParams {
    let hp = new HttpParams();
    if (!params) return hp;
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') hp = hp.set(k, String(v));
    }
    return hp;
  }
}
