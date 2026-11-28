import { Component, computed, inject, input, signal } from '@angular/core';
import { FormField, FormRoot, email, form, maxLength, minLength, pattern, required } from '@angular/forms/signals';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { HumanitarianService, mensajeError } from '../../core/humanitarian.service';
import { PageHeader } from '../../shared/page-header';

type Modo = 'ingresar' | 'registro' | 'recuperar';

export const ETIQUETAS_ROL: Record<string, string> = {
  administrador: 'Administrador/a',
  coordinador: 'Coordinador/a de acopio',
  logistica: 'Logística y despachos',
  conductor: 'Conductor/a',
  voluntario: 'Voluntario/a',
  socorrista: 'Socorrista',
  donante: 'Donante',
  observador: 'Observador/a',
};

const RE_CLAVE = /^(?=.*[A-Za-z])(?=.*\d).{8,20}$/;
const MSG_CLAVE = 'Entre 8 y 20 caracteres, con al menos una letra y un número.';

@Component({
  selector: 'app-ingresar',
  imports: [FormField, FormRoot, RouterLink, PageHeader],
  templateUrl: './ingresar.html',
})
export class Ingresar {
  private readonly auth = inject(AuthService);
  private readonly datos = inject(HumanitarianService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  /** Ruta a la que volver tras ingresar (?volver=/zonas). */
  readonly volver = input<string>();

  protected readonly yaIngreso = this.auth.autenticado;
  protected readonly modo = signal<Modo>(this.route.snapshot.queryParamMap.get('modo') === 'registro' ? 'registro' : 'ingresar');
  protected readonly aviso = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly paises = computed(() => this.datos.catalogos()?.paisesUsuario ?? []);
  protected readonly roles = computed(() => (this.datos.catalogos()?.roles ?? []).map((r) => ({ valor: r, etiqueta: ETIQUETAS_ROL[r] ?? r })));

  protected cambiarModo(m: Modo): void {
    this.modo.set(m);
    this.error.set(null);
    this.aviso.set(null);
    this.paso.set(1);
  }

  /* ----- Ingresar ----- */
  private readonly modeloLogin = signal({ nombre: '', password: '' });
  protected readonly fLogin = form(
    this.modeloLogin,
    (p) => {
      required(p.nombre, { message: 'Escribe tu nombre de usuario o correo.' });
      required(p.password, { message: 'Escribe tu contraseña.' });
    },
    {
      submission: {
        action: async () => {
          this.error.set(null);
          try {
            await this.auth.login(this.modeloLogin().nombre.trim(), this.modeloLogin().password);
            const destino = this.volver();
            await this.router.navigateByUrl(destino && destino.startsWith('/') && !destino.startsWith('//') ? destino : '/');
          } catch (err) {
            this.error.set(mensajeError(err));
          }
          return undefined;
        },
      },
    },
  );

  /* ----- Crear cuenta ----- */
  private readonly vacioRegistro = { nombre: '', nombreCompleto: '', cedula: '', telefono: '', correo: '', pais: 'Venezuela', rol: 'voluntario', password: '', confirmar: '' };
  private readonly modeloRegistro = signal({ ...this.vacioRegistro });
  protected readonly fRegistro = form(
    this.modeloRegistro,
    (p) => {
      required(p.nombre, { message: 'Elige un nombre de usuario.' });
      pattern(p.nombre, /^[A-Za-z0-9._-]{3,30}$/, { message: '3 a 30 caracteres: letras, números, punto, guion o guion bajo.' });
      required(p.nombreCompleto, { message: 'Escribe tu nombre completo.' });
      minLength(p.nombreCompleto, 3, { message: 'Escribe tu nombre completo.' });
      maxLength(p.nombreCompleto, 90, { message: 'Máximo 90 caracteres.' });
      required(p.cedula, { message: 'Escribe tu cédula.' });
      pattern(p.cedula, /^[VvEe]-?\d{1,2}\.?\d{3}\.?\d{3}$/, { message: 'Formato esperado: V-12345678' });
      required(p.telefono, { message: 'Escribe tu teléfono.' });
      pattern(p.telefono, /^\+?[\d\s().-]{7,20}$/, { message: 'Formato esperado: +584141234567' });
      required(p.correo, { message: 'Escribe tu correo.' });
      email(p.correo, { message: 'Escribe un correo válido.' });
      required(p.pais, { message: 'Elige tu país.' });
      required(p.rol, { message: 'Elige un rol.' });
      required(p.password, { message: 'Elige una contraseña.' });
      pattern(p.password, RE_CLAVE, { message: MSG_CLAVE });
      required(p.confirmar, { message: 'Repite la contraseña.' });
    },
    {
      submission: {
        action: async () => {
          this.error.set(null);
          const m = this.modeloRegistro();
          if (m.password !== m.confirmar) return void this.error.set('Las contraseñas no coinciden.');
          try {
            const { confirmar: _c, ...datos } = m;
            const mensaje = await this.auth.registro({ ...datos, nombre: datos.nombre.trim(), correo: datos.correo.trim() });
            this.modeloRegistro.set({ ...this.vacioRegistro });
            this.fRegistro().reset();
            this.cambiarModo('ingresar');
            this.aviso.set(mensaje);
          } catch (err) {
            this.error.set(mensajeError(err));
          }
          return undefined;
        },
      },
    },
  );

  /* ----- Recuperar contraseña ----- */
  protected readonly paso = signal<1 | 2>(1);
  private readonly modeloContacto = signal<{ canal: 'correo' | 'telefono'; contacto: string }>({ canal: 'correo', contacto: '' });
  protected readonly fContacto = form(
    this.modeloContacto,
    (p) => {
      required(p.contacto, { message: 'Escribe el correo o teléfono registrado en tu cuenta.' });
    },
    {
      submission: {
        action: async () => {
          this.error.set(null);
          try {
            const m = this.modeloContacto();
            this.aviso.set(await this.auth.recuperar(m.canal, m.contacto.trim()));
            this.paso.set(2);
          } catch (err) {
            this.error.set(mensajeError(err));
          }
          return undefined;
        },
      },
    },
  );

  private readonly modeloCodigo = signal({ codigo: '', password: '', confirmar: '' });
  protected readonly fCodigo = form(
    this.modeloCodigo,
    (p) => {
      required(p.codigo, { message: 'Escribe el código de 6 dígitos.' });
      pattern(p.codigo, /^\d{6}$/, { message: 'Son 6 dígitos.' });
      required(p.password, { message: 'Elige una contraseña nueva.' });
      pattern(p.password, RE_CLAVE, { message: MSG_CLAVE });
      required(p.confirmar, { message: 'Repite la contraseña.' });
    },
    {
      submission: {
        action: async () => {
          this.error.set(null);
          const m = this.modeloCodigo();
          if (m.password !== m.confirmar) return void this.error.set('Las contraseñas no coinciden.');
          try {
            const c = this.modeloContacto();
            const mensaje = await this.auth.restablecer(c.canal, c.contacto.trim(), m.codigo, m.password);
            this.modeloCodigo.set({ codigo: '', password: '', confirmar: '' });
            this.fCodigo().reset();
            this.cambiarModo('ingresar');
            this.aviso.set(mensaje);
          } catch (err) {
            this.error.set(mensajeError(err));
          }
          return undefined;
        },
      },
    },
  );
}
