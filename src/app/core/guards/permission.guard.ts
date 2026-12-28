import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { AuthService } from '../services/auth.service';

/**
 * Memeriksa permission dari data rute:
 *   data: { permissions: ['user.view'] }            -> butuh salah satu
 *   data: { permissions: ['a.view','b.view'], permissionMode: 'all' }  -> butuh semua
 */
export const permissionGuard: CanActivateFn = (route) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const required = (route.data['permissions'] as string[] | undefined) ?? [];
  const mode = (route.data['permissionMode'] as 'any' | 'all' | undefined) ?? 'any';
  const ok = mode === 'all' ? auth.hasAll(required) : auth.hasAny(required);
  return ok ? true : router.createUrlTree(['/forbidden']);
};
