import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../core/auth.service';

/** Aviso en las secciones que modifican datos: explica por qué no se ven los botones de registro. */
@Component({
  selector: 'app-permiso-aviso',
  imports: [RouterLink],
  template: `
    @if (auth.listo() && !auth.puedeEditar()) {
      <p class="notice notice--info" role="note">
        @if (!auth.autenticado()) {
          Para registrar o modificar datos <a routerLink="/ingresar">inicia sesión</a> con una cuenta autorizada.
          Si quieres contribuir agregando datos, <a routerLink="/ingresar" [queryParams]="{ modo: 'registro' }">solicita una cuenta como voluntario</a>.
        } @else {
          Tu cuenta aún no tiene permiso para registrar o modificar datos. Solicítalo al administrador.
        }
      </p>
    }
  `,
})
export class PermisoAviso {
  protected readonly auth = inject(AuthService);
}
