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
          Para registrar o modificar datos debes iniciar sesión y contar con el permiso de edición. <a routerLink="/ingresar">Inicia sesión</a> o <a routerLink="/ingresar" [queryParams]="{ modo: 'registro' }">crea una cuenta como voluntario</a>.
        } @else {
          Ya iniciaste sesión, pero tu cuenta todavía no tiene permiso para registrar o modificar datos. Solicítalo al administrador.
        }
      </p>
    }
  `,
})
export class PermisoAviso {
  protected readonly auth = inject(AuthService);
}
