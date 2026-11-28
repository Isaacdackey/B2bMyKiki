import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { B2bStateService } from './b2b-state.service';
import { UserRoleB2B } from './b2b.models';

function isJwtExpired(token: string): boolean {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return true;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(base64));
    if (typeof payload.exp !== 'number') return false;
    return payload.exp * 1000 <= Date.now();
  } catch {
    return true;
  }
}

export function b2bRoleGuard(allowedRoles: UserRoleB2B[]): CanActivateFn {
  return () => {
    const b2b = inject(B2bStateService);
    const router = inject(Router);
    const token = typeof localStorage !== 'undefined' ? localStorage.getItem('b2b_jwt_token') : null;

    if (!token || isJwtExpired(token)) {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem('b2b_jwt_token');
      }
      b2b.showToast('Session expirée ou non connectée. Veuillez vous authentifier.', 'error');
      return router.createUrlTree(['/b2b/login']);
    }

    const role = b2b.currentSession().role;
    if (!allowedRoles.includes(role)) {
      b2b.showToast('Accès refusé pour ce profil utilisateur.', 'error');
      return router.createUrlTree(['/b2b/login']);
    }

    return true;
  };
}
