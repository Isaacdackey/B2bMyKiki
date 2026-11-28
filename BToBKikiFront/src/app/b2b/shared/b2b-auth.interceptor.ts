import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { B2bStateService } from './b2b-state.service';

let isRedirectingToLogin = false;

export const b2bAuthInterceptor: HttpInterceptorFn = (req, next) => {
  const router = inject(Router);
  const b2b = inject(B2bStateService);

  return next(req).pipe(
    catchError((err: HttpErrorResponse) => {
      const isAuthEndpoint = req.url.includes('/api/v1/auth/');
      if (!isAuthEndpoint && err.status === 401) {
        if (typeof localStorage !== 'undefined') {
          localStorage.removeItem('b2b_jwt_token');
        }
        if (!isRedirectingToLogin && !router.url.startsWith('/b2b/login')) {
          isRedirectingToLogin = true;
          b2b.showToast('Session expirée. Veuillez vous reconnecter.', 'error');
          router.navigate(['/b2b/login']).finally(() => {
            setTimeout(() => { isRedirectingToLogin = false; }, 1000);
          });
        }
      } else if (!isAuthEndpoint && err.status === 403) {
        b2b.showToast('Accès refusé pour cette action.', 'error');
      }
      return throwError(() => err);
    })
  );
};
