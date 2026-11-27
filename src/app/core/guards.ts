import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

export const soloAutenticados: CanActivateFn = async (_ruta, estado) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.cargar();
  return auth.autenticado() ? true : router.createUrlTree(['/ingresar'], { queryParams: { volver: estado.url } });
};

export const soloAdmin: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.cargar();
  return auth.esAdmin() ? true : router.createUrlTree(auth.autenticado() ? ['/'] : ['/ingresar']);
};
