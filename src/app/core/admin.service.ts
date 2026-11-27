import { HttpClient } from '@angular/common/http';
import { Service, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { DonacionAdmin, EstadoUsuario, UsuarioAdmin } from './models';

/** Operaciones exclusivas del administrador (usuario 1). */
@Service()
export class AdminService {
  private readonly http = inject(HttpClient);

  usuarios(): Promise<UsuarioAdmin[]> {
    return firstValueFrom(this.http.get<UsuarioAdmin[]>('/api/admin/usuarios'));
  }

  async cambiarUsuario(id: number, cambios: { estado?: EstadoUsuario; puedeEditar?: boolean }): Promise<void> {
    await firstValueFrom(this.http.patch(`/api/admin/usuarios/${id}`, cambios));
  }

  async passwordTemporal(id: number): Promise<string> {
    return (await firstValueFrom(this.http.post<{ password: string }>(`/api/admin/usuarios/${id}/password-temporal`, {}))).password;
  }

  async eliminarUsuario(id: number): Promise<void> {
    await firstValueFrom(this.http.delete(`/api/admin/usuarios/${id}`));
  }

  donaciones(): Promise<DonacionAdmin[]> {
    return firstValueFrom(this.http.get<DonacionAdmin[]>('/api/admin/donaciones'));
  }

  async verificarDonacion(id: number, verificacion: DonacionAdmin['verificacion']): Promise<void> {
    await firstValueFrom(this.http.patch(`/api/admin/donaciones/${id}`, { verificacion }));
  }
}
