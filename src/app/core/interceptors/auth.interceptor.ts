import { HttpErrorResponse, HttpHandlerFn, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { Observable, catchError, finalize, map, shareReplay, switchMap, throwError } from 'rxjs';

import { environment } from '../../../environments/environment';
import { AuthService, SKIP_AUTH } from '../services/auth.service';

/** Satu refresh yang sedang berjalan dibagi ke semua request yang kena 401 (single-flight). */
let inflightRefresh$: Observable<string> | null = null;

function withToken(req: HttpRequest<unknown>, token: string | null): HttpRequest<unknown> {
  return token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;
}

/**
 * - Menyisipkan `Authorization: Bearer <access_token>` ke seluruh request API.
 * - Saat 401, memanggil /auth/refresh (token dirotasi di Redis oleh backend) lalu mengulang
 *   request yang tertunda. Request paralel menunggu satu refresh yang sama.
 */
export const authInterceptor: HttpInterceptorFn = (req: HttpRequest<unknown>, next: HttpHandlerFn) => {
  const auth = inject(AuthService);

  if (!req.url.startsWith(environment.apiUrl) || req.context.get(SKIP_AUTH)) {
    return next(req);
  }

  return next(withToken(req, auth.accessToken())).pipe(
    catchError((err: unknown) => {
      if (err instanceof HttpErrorResponse && err.status === 401 && auth.refreshToken()) {
        if (!inflightRefresh$) {
          inflightRefresh$ = auth.refresh().pipe(
            map((r) => r.access_token),
            finalize(() => (inflightRefresh$ = null)),
            shareReplay({ bufferSize: 1, refCount: false }),
          );
        }
        return inflightRefresh$.pipe(switchMap((token) => next(withToken(req, token))));
      }
      return throwError(() => err);
    }),
  );
};
