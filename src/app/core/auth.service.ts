import { HttpClient } from '@angular/common/http';
import { Service, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Actividad, RegistroPropio, Usuario } from './models';

export interface DatosRegistro {
  nombre: string;
  nombreCompleto: string;
  cedula: string;
  telefono: string;
  pais: string;
  rol: string;
  correo: string;
  password: string;
}

export interface CambiosPerfil {
  nombre?: string;
  nombreCompleto?: string;
  telefono?: string;
  correo?: string;
  pais?: string;
  passwordActual?: string;
}

@Service()
export class AuthService {
  private readonly http = inject(HttpClient);
  private carga: Promise<void> | null = null;

  readonly usuario = signal<Usuario | null>(null);
  /** true cuando ya se consultó si hay una sesión abierta. */
  readonly listo = signal(false);
  readonly autenticado = computed(() => this.usuario() !== null);
  readonly puedeEditar = computed(() => this.usuario()?.puedeEditar === true);
  readonly esAdmin = computed(() => this.usuario()?.esAdmin === true);

  /** Consulta la sesión una sola vez (las rutas protegidas esperan a este resultado). */
  cargar(): Promise<void> {
    this.carga ??= firstValueFrom(this.http.get<{ usuario: Usuario | null }>('/api/auth/yo'))
      .then((r) => this.usuario.set(r.usuario))
      .catch(() => this.usuario.set(null))
      .finally(() => this.listo.set(true));
    return this.carga;
  }

  async login(nombre: string, password: string): Promise<Usuario> {
    const r = await firstValueFrom(this.http.post<{ usuario: Usuario }>('/api/auth/login', { nombre, password }));
    this.usuario.set(r.usuario);
    return r.usuario;
  }

  async logout(): Promise<void> {
    await firstValueFrom(this.http.post('/api/auth/logout', {})).catch(() => undefined);
    this.usuario.set(null);
  }

  async registro(datos: DatosRegistro): Promise<string> {
    return (await firstValueFrom(this.http.post<{ mensaje: string }>('/api/auth/registro', datos))).mensaje;
  }

  async recuperar(canal: 'correo' | 'telefono', contacto: string): Promise<string> {
    return (await firstValueFrom(this.http.post<{ mensaje: string }>('/api/auth/recuperar', { canal, contacto }))).mensaje;
  }

  async restablecer(canal: 'correo' | 'telefono', contacto: string, codigo: string, password: string): Promise<string> {
    return (await firstValueFrom(this.http.post<{ mensaje: string }>('/api/auth/restablecer', { canal, contacto, codigo, password }))).mensaje;
  }

  contribuciones(): Promise<{ registros: RegistroPropio[]; actividad: Actividad[] }> {
    return firstValueFrom(this.http.get<{ registros: RegistroPropio[]; actividad: Actividad[] }>('/api/usuario/contribuciones'));
  }

  async actualizarDatos(cambios: CambiosPerfil): Promise<void> {
    const r = await firstValueFrom(this.http.patch<{ usuario: Usuario }>('/api/usuario/datos', cambios));
    this.usuario.set(r.usuario);
  }

  async cambiarPassword(passwordActual: string, passwordNueva: string): Promise<void> {
    await firstValueFrom(this.http.patch('/api/usuario/password', { passwordActual, passwordNueva }));
  }

  async solicitarEliminacion(passwordActual: string): Promise<void> {
    await firstValueFrom(this.http.post('/api/usuario/eliminacion', { passwordActual }));
    this.usuario.update((u) => (u ? { ...u, eliminacionSolicitada: true } : u));
  }

  async cancelarEliminacion(): Promise<void> {
    await firstValueFrom(this.http.delete('/api/usuario/eliminacion'));
    this.usuario.update((u) => (u ? { ...u, eliminacionSolicitada: false } : u));
  }
}
