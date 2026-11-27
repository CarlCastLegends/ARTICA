import { DatePipe } from '@angular/common';
import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { FormField, FormRoot, email, form, maxLength, minLength, pattern, required } from '@angular/forms/signals';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { HumanitarianService, mensajeError } from '../../core/humanitarian.service';
import { Actividad, RegistroPropio } from '../../core/models';
import { Badge, Tone } from '../../shared/badge';
import { PageHeader } from '../../shared/page-header';
import { ETIQUETAS_ROL } from '../ingresar/ingresar';

type Vista = 'datos' | 'contribuciones' | 'configuracion';

const ACCIONES: Record<string, string> = {
  registro: 'Cuenta creada',
  inicio_sesion: 'Inicio de sesión',
  crear: 'Registro creado',
  modificar: 'Modificación',
  modificar_foto: 'Cambio de foto',
  donar: 'Donación registrada',
  inscribirse_voluntario: 'Inscripción como voluntario',
  actualizar_perfil: 'Perfil actualizado',
  cambiar_contrasena: 'Contraseña cambiada',
  contrasena_restablecida: 'Contraseña restablecida',
  solicitar_eliminacion: 'Eliminación de cuenta solicitada',
  cancelar_eliminacion: 'Solicitud de eliminación cancelada',
  admin_usuario: 'Gestión de un usuario',
  admin_password_temporal: 'Contraseña temporal emitida',
  admin_eliminar_usuario: 'Usuario eliminado',
  admin_verificar_donacion: 'Verificación de donación',
};

const TIPOS: Record<RegistroPropio['tipo'], { plural: string; ruta: string | null; prefijo: string }> = {
  zona: { plural: 'Zonas afectadas', ruta: '/zonas', prefijo: 'afe-' },
  acopio: { plural: 'Zonas de acopio', ruta: '/acopio', prefijo: 'aco-' },
  persona: { plural: 'Personas reportadas', ruta: '/personas', prefijo: 'reg-' },
  despacho: { plural: 'Despachos', ruta: '/transporte', prefijo: 'ent-' },
  donacion: { plural: 'Donaciones', ruta: '/donar', prefijo: '' },
  voluntariado: { plural: 'Voluntariados', ruta: null, prefijo: '' },
};

const RE_CLAVE = /^(?=.*[A-Za-z])(?=.*\d).{8,20}$/;
const MSG_CLAVE = 'Entre 8 y 20 caracteres, con al menos una letra y un número.';

@Component({
  selector: 'app-mi-cuenta',
  imports: [FormField, FormRoot, RouterLink, DatePipe, Badge, PageHeader],
  templateUrl: './usuario.html',
})
export class MiCuenta {
  protected readonly auth = inject(AuthService);
  private readonly datos = inject(HumanitarianService);

  protected readonly usuario = this.auth.usuario;
  protected readonly vista = signal<Vista>('datos');
  protected readonly paises = computed(() => this.datos.catalogos()?.paisesUsuario ?? []);
  protected readonly rol = (r: string): string => ETIQUETAS_ROL[r] ?? r;
  protected readonly tonoEstado = (e: string): Tone => (e === 'activo' ? 'baja' : e === 'pendiente' ? 'media' : 'alta');

  /* ----- Contribuciones ----- */
  protected readonly registros = signal<readonly RegistroPropio[]>([]);
  protected readonly actividad = signal<readonly Actividad[]>([]);
  protected readonly cargandoContrib = signal(false);
  protected readonly errorContrib = signal<string | null>(null);
  protected readonly resumen = computed(() => {
    const regs = this.registros();
    return (Object.keys(TIPOS) as RegistroPropio['tipo'][]).map((t) => ({ tipo: t, plural: TIPOS[t].plural, total: regs.filter((r) => r.tipo === t).length }));
  });
  protected readonly etiquetaAccion = (a: string): string => ACCIONES[a] ?? a;
  protected readonly enlace = (r: RegistroPropio): { ruta: string; fragmento: string | undefined } | null => {
    const t = TIPOS[r.tipo];
    return t.ruta ? { ruta: t.ruta, fragmento: t.prefijo ? `${t.prefijo}${r.id}` : undefined } : null;
  };

  protected async abrir(v: Vista): Promise<void> {
    this.vista.set(v);
    this.avisoPerfil.set(null);
    if (v !== 'contribuciones') return;
    this.cargandoContrib.set(true);
    this.errorContrib.set(null);
    try {
      const r = await this.auth.contribuciones();
      this.registros.set(r.registros);
      this.actividad.set(r.actividad);
    } catch (err) {
      this.errorContrib.set(mensajeError(err));
    } finally {
      this.cargandoContrib.set(false);
    }
  }

  /* ----- Datos de la cuenta ----- */
  protected readonly avisoPerfil = signal<string | null>(null);
  protected readonly errorPerfil = signal<string | null>(null);
  private readonly modeloPerfil = linkedSignal(() => {
    const u = this.auth.usuario();
    return { nombre: u?.nombre ?? '', nombreCompleto: u?.nombreCompleto ?? '', telefono: u?.telefono ?? '', correo: u?.correo ?? '', pais: u?.pais ?? 'Venezuela', passwordActual: '' };
  });
  protected readonly fPerfil = form(
    this.modeloPerfil,
    (p) => {
      required(p.nombre, { message: 'El nombre de usuario es obligatorio.' });
      pattern(p.nombre, /^[A-Za-z0-9._-]{3,30}$/, { message: '3 a 30 caracteres: letras, números, punto, guion o guion bajo.' });
      required(p.nombreCompleto, { message: 'Escribe tu nombre completo.' });
      minLength(p.nombreCompleto, 3, { message: 'Escribe tu nombre completo.' });
      maxLength(p.nombreCompleto, 90, { message: 'Máximo 90 caracteres.' });
      required(p.telefono, { message: 'Escribe tu teléfono.' });
      pattern(p.telefono, /^\+?[\d\s().-]{7,20}$/, { message: 'Formato esperado: +584141234567' });
      required(p.correo, { message: 'Escribe tu correo.' });
      email(p.correo, { message: 'Escribe un correo válido.' });
    },
    {
      submission: {
        action: async () => {
          this.errorPerfil.set(null);
          this.avisoPerfil.set(null);
          try {
            const m = this.modeloPerfil();
            await this.auth.actualizarDatos({ ...m, passwordActual: m.passwordActual || undefined });
            this.avisoPerfil.set('Datos actualizados.');
          } catch (err) {
            this.errorPerfil.set(mensajeError(err));
          }
          return undefined;
        },
      },
    },
  );

  /* ----- Cambiar contraseña ----- */
  protected readonly avisoClave = signal<string | null>(null);
  protected readonly errorClave = signal<string | null>(null);
  private readonly modeloClave = signal({ actual: '', nueva: '', confirmar: '' });
  protected readonly fClave = form(
    this.modeloClave,
    (p) => {
      required(p.actual, { message: 'Escribe tu contraseña actual.' });
      required(p.nueva, { message: 'Elige una contraseña nueva.' });
      pattern(p.nueva, RE_CLAVE, { message: MSG_CLAVE });
      required(p.confirmar, { message: 'Repite la contraseña nueva.' });
    },
    {
      submission: {
        action: async () => {
          this.errorClave.set(null);
          this.avisoClave.set(null);
          const m = this.modeloClave();
          if (m.nueva !== m.confirmar) return void this.errorClave.set('Las contraseñas nuevas no coinciden.');
          try {
            await this.auth.cambiarPassword(m.actual, m.nueva);
            this.modeloClave.set({ actual: '', nueva: '', confirmar: '' });
            this.fClave().reset();
            this.avisoClave.set('Contraseña actualizada. Tus otras sesiones se cerraron.');
          } catch (err) {
            this.errorClave.set(mensajeError(err));
          }
          return undefined;
        },
      },
    },
  );

  /* ----- Eliminar cuenta ----- */
  protected readonly avisoElim = signal<string | null>(null);
  protected readonly errorElim = signal<string | null>(null);
  private readonly modeloElim = signal({ password: '' });
  protected readonly fElim = form(
    this.modeloElim,
    (p) => {
      required(p.password, { message: 'Escribe tu contraseña para confirmar.' });
    },
    {
      submission: {
        action: async () => {
          this.errorElim.set(null);
          this.avisoElim.set(null);
          try {
            await this.auth.solicitarEliminacion(this.modeloElim().password);
            this.modeloElim.set({ password: '' });
            this.fElim().reset();
            this.avisoElim.set('Solicitud enviada. El administrador revisará la eliminación de tu cuenta.');
          } catch (err) {
            this.errorElim.set(mensajeError(err));
          }
          return undefined;
        },
      },
    },
  );

  protected async cancelarEliminacion(): Promise<void> {
    this.errorElim.set(null);
    try {
      await this.auth.cancelarEliminacion();
      this.avisoElim.set('Solicitud cancelada.');
    } catch (err) {
      this.errorElim.set(mensajeError(err));
    }
  }
}
