import { HttpClient, HttpContext, HttpContextToken } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, catchError, finalize, map, of, tap, throwError } from 'rxjs';

import { environment } from '../../../environments/environment';
import { ApiResponse, AuthResponse, Profile } from '../models/api.models';

/** Request dengan token ini bernilai true tidak disentuh AuthInterceptor (login & refresh). */
export const SKIP_AUTH = new HttpContextToken<boolean>(() => false);

interface StoredSession {
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: string;
  refreshExpiresAt: string;
  user: Profile;
}

const STORAGE_KEY = 'simrs.auth.v1';

/**
 * State autentikasi berbasis Signals: access token, refresh token, profil, dan daftar permission.
 * Sesi dipersistenkan di localStorage agar tetap login setelah reload; refresh token dirotasi
 * server setiap kali /auth/refresh dipanggil.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly base = environment.apiUrl;

  private readonly session = signal<StoredSession | null>(this.restore());

  readonly accessToken = computed(() => this.session()?.accessToken ?? null);
  readonly refreshToken = computed(() => this.session()?.refreshToken ?? null);
  readonly user = computed(() => this.session()?.user ?? null);
  readonly permissions = computed<ReadonlySet<string>>(() => new Set(this.session()?.user.permissions ?? []));
  readonly isAuthenticated = computed(() => !!this.session()?.accessToken);
  readonly mustChangePassword = computed(() => this.session()?.user.must_change_password ?? false);

  login(username: string, password: string): Observable<AuthResponse> {
    return this.http
      .post<ApiResponse<AuthResponse>>(
        `${this.base}/auth/login`,
        { username, password },
        { context: new HttpContext().set(SKIP_AUTH, true) },
      )
      .pipe(
        map((r) => r.data),
        tap((data) => this.setSession(data)),
      );
  }

  /** Dipanggil AuthInterceptor saat menerima 401. Gagal refresh = sesi dibersihkan dan diarahkan ke login. */
  refresh(): Observable<AuthResponse> {
    const refreshToken = this.refreshToken();
    if (!refreshToken) {
      this.clearAndRedirect();
      return throwError(() => new Error('Tidak ada refresh token'));
    }
    return this.http
      .post<ApiResponse<AuthResponse>>(
        `${this.base}/auth/refresh`,
        { refresh_token: refreshToken },
        { context: new HttpContext().set(SKIP_AUTH, true) },
      )
      .pipe(
        map((r) => r.data),
        tap((data) => this.setSession(data)),
        catchError((err) => {
          this.clearAndRedirect();
          return throwError(() => err);
        }),
      );
  }

  /** Muat ulang profil & permission dari server (juga memvalidasi sesi). */
  loadProfile(): Observable<Profile | null> {
    return this.http.get<ApiResponse<Profile>>(`${this.base}/auth/profile`).pipe(
      map((r) => r.data),
      tap((profile) => {
        const s = this.session();
        if (s) this.persist({ ...s, user: profile });
      }),
      catchError(() => of(null)),
    );
  }

  logout(): Observable<void> {
    const hadSession = this.isAuthenticated();
    const call$ = hadSession
      ? this.http.post<ApiResponse<null>>(`${this.base}/auth/logout`, {}).pipe(
          map(() => undefined),
          catchError(() => of(undefined)),
        )
      : of(undefined);
    return call$.pipe(finalize(() => this.clearAndRedirect()));
  }

  clearAndRedirect(): void {
    this.clear();
    void this.router.navigate(['/login']);
  }

  clear(): void {
    this.session.set(null);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* penyimpanan tidak tersedia */
    }
  }

  /** True jika user memiliki permission. */
  has(code: string): boolean {
    return this.permissions().has(code);
  }

  hasAny(codes: readonly string[]): boolean {
    if (codes.length === 0) return true;
    const perms = this.permissions();
    return codes.some((c) => perms.has(c));
  }

  hasAll(codes: readonly string[]): boolean {
    const perms = this.permissions();
    return codes.every((c) => perms.has(c));
  }

  private setSession(data: AuthResponse): void {
    this.persist({
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      accessExpiresAt: data.access_expires_at,
      refreshExpiresAt: data.refresh_expires_at,
      user: data.user,
    });
  }

  private persist(s: StoredSession): void {
    this.session.set(s);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    } catch {
      /* penyimpanan tidak tersedia */
    }
  }

  private restore(): StoredSession | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const s = JSON.parse(raw) as StoredSession;
      if (!s.accessToken || !s.refreshToken || !s.user) return null;
      // Refresh token yang sudah kedaluwarsa tidak berguna lagi.
      if (new Date(s.refreshExpiresAt).getTime() <= Date.now()) return null;
      return s;
    } catch {
      return null;
    }
  }
}
