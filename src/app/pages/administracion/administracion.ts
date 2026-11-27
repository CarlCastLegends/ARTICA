import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { AdminService } from '../../core/admin.service';
import { mensajeError } from '../../core/humanitarian.service';
import { DonacionAdmin, EstadoUsuario, UsuarioAdmin } from '../../core/models';
import { Badge, Tone } from '../../shared/badge';
import { PageHeader } from '../../shared/page-header';
import { ETIQUETAS_ROL } from '../ingresar/ingresar';

type Vista = 'usuarios' | 'donaciones';
type Filtro = '' | EstadoUsuario | 'solicitudes';

@Component({
  selector: 'app-administracion',
  imports: [DatePipe, DecimalPipe, Badge, PageHeader],
  templateUrl: './administracion.html',
})
export class Administracion implements OnInit {
  private readonly admin = inject(AdminService);

  protected readonly vista = signal<Vista>('usuarios');
  protected readonly filtro = signal<Filtro>('');
  protected readonly usuarios = signal<readonly UsuarioAdmin[]>([]);
  protected readonly donaciones = signal<readonly DonacionAdmin[]>([]);
  protected readonly cargando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly aviso = signal<string | null>(null);
  protected readonly temporal = signal<{ usuario: string; password: string } | null>(null);
  protected readonly confirmando = signal<number | null>(null);
  protected readonly ocupado = signal<number | null>(null);

  protected readonly rol = (r: string): string => ETIQUETAS_ROL[r] ?? r;
  protected readonly tonoEstado = (e: string): Tone => (e === 'activo' ? 'baja' : e === 'pendiente' ? 'media' : 'alta');
  protected readonly tonoVerificacion = (v: string): Tone => (v === 'verificada' ? 'baja' : v === 'pendiente' ? 'media' : 'alta');

  protected readonly pendientes = computed(() => this.usuarios().filter((u) => u.estado === 'pendiente').length);
  protected readonly solicitudes = computed(() => this.usuarios().filter((u) => u.eliminacionSolicitada || u.recuperacionPendiente).length);
  protected readonly donacionesPendientes = computed(() => this.donaciones().filter((d) => d.verificacion === 'pendiente').length);
  protected readonly visibles = computed(() => {
    const f = this.filtro();
    return this.usuarios().filter((u) => !f || (f === 'solicitudes' ? u.eliminacionSolicitada || u.recuperacionPendiente : u.estado === f));
  });

  ngOnInit(): void {
    void this.recargar();
  }

  protected cambiarFiltro(event: Event): void {
    this.filtro.set((event.target as HTMLSelectElement).value as Filtro);
  }

  protected async recargar(): Promise<void> {
    this.cargando.set(true);
    this.error.set(null);
    try {
      const [u, d] = await Promise.all([this.admin.usuarios(), this.admin.donaciones()]);
      this.usuarios.set(u);
      this.donaciones.set(d);
    } catch (err) {
      this.error.set(mensajeError(err));
    } finally {
      this.cargando.set(false);
    }
  }

  private async ejecutar(id: number, tarea: () => Promise<void>, mensaje: string): Promise<void> {
    this.ocupado.set(id);
    this.error.set(null);
    this.aviso.set(null);
    try {
      await tarea();
      await this.recargar();
      this.aviso.set(mensaje);
    } catch (err) {
      this.error.set(mensajeError(err));
    } finally {
      this.ocupado.set(null);
    }
  }

  protected estado(u: UsuarioAdmin, estado: EstadoUsuario): Promise<void> {
    const textos: Record<EstadoUsuario, string> = { activo: 'aprobada', rechazado: 'rechazada', suspendido: 'suspendida', pendiente: 'devuelta a pendiente' };
    return this.ejecutar(u.id, () => this.admin.cambiarUsuario(u.id, { estado }), `Cuenta de ${u.nombre} ${textos[estado]}.`);
  }

  protected alternarEdicion(u: UsuarioAdmin, event: Event): Promise<void> {
    const puedeEditar = (event.target as HTMLInputElement).checked;
    return this.ejecutar(u.id, () => this.admin.cambiarUsuario(u.id, { puedeEditar }), `${u.nombre}: ${puedeEditar ? 'ahora puede' : 'ya no puede'} registrar y modificar datos.`);
  }

  protected async claveTemporal(u: UsuarioAdmin): Promise<void> {
    this.temporal.set(null);
    await this.ejecutar(
      u.id,
      async () => {
        this.temporal.set({ usuario: u.nombre, password: await this.admin.passwordTemporal(u.id) });
      },
      `Contraseña temporal creada para ${u.nombre}.`,
    );
  }

  protected async eliminar(u: UsuarioAdmin): Promise<void> {
    this.confirmando.set(null);
    await this.ejecutar(u.id, () => this.admin.eliminarUsuario(u.id), `Cuenta de ${u.nombre} eliminada. Sus registros se conservan sin autor.`);
  }

  protected verificar(d: DonacionAdmin, verificacion: DonacionAdmin['verificacion']): Promise<void> {
    return this.ejecutar(d.id, () => this.admin.verificarDonacion(d.id, verificacion), `Donación de ${d.nombre}: ${verificacion}.`);
  }
}
