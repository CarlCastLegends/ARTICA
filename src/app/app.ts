import { DOCUMENT, NgOptimizedImage, isPlatformBrowser } from '@angular/common';
import { Component, ElementRef, PLATFORM_ID, computed, effect, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { AuthService } from './core/auth.service';
import { HumanitarianService } from './core/humanitarian.service';
import { Icon, IconName } from './shared/icon';

interface ItemMenu {
  readonly ruta: string;
  readonly etiqueta: string;
  readonly icono: IconName;
}

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, NgOptimizedImage, Icon],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  private readonly router = inject(Router);
  private readonly esNavegador = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly documento = inject(DOCUMENT);
  protected readonly tema = signal<'light' | 'dark'>(this.leerTema());
  private readonly principal = viewChild.required<ElementRef<HTMLElement>>('principal');

  private readonly datos = inject(HumanitarianService);
  protected readonly resumen = this.datos.resumen;
  protected readonly errorApi = this.datos.error;
  private readonly itemsBase: readonly ItemMenu[] = [
    { ruta: '/', etiqueta: 'Dashboard', icono: 'dashboard' },
    { ruta: '/donar', etiqueta: 'Donar', icono: 'heart' },
    { ruta: '/seguimiento', etiqueta: 'Seguimiento y trazado', icono: 'map' },
    { ruta: '/zonas', etiqueta: 'Zonas afectadas', icono: 'alert' },
    { ruta: '/transporte', etiqueta: 'Transporte', icono: 'truck' },
    { ruta: '/acopio', etiqueta: 'Zonas de acopio', icono: 'box' },
    { ruta: '/personas', etiqueta: 'Desaparecidos y encontrados', icono: 'users' },
    { ruta: '/nosotros', etiqueta: 'Sobre nosotros', icono: 'info' },
  ];

  protected readonly auth = inject(AuthService);
  protected readonly menu = computed<readonly ItemMenu[]>(() => [
    ...this.itemsBase,
    ...(this.auth.autenticado() ? [{ ruta: '/usuario', etiqueta: 'Usuario', icono: 'user' as const }] : []),
    ...(this.auth.esAdmin() ? [{ ruta: '/administracion', etiqueta: 'Administración', icono: 'shield' as const }] : []),
  ]);

  constructor() {
    effect(() => {
      const tema = this.tema();
      if (!this.esNavegador) return;
      this.documento.documentElement.dataset['theme'] = tema;
      try {
        window.localStorage.setItem('artica-theme', tema);
      } catch {
        // El tema sigue funcionando durante esta sesión aunque el navegador bloquee el almacenamiento.
      }
    });

    void this.auth.cargar();
    void this.datos.cargarTodo();
    let primera = true;
    this.router.events
      .pipe(filter((e) => e instanceof NavigationEnd), takeUntilDestroyed())
      .subscribe(() => {
        // Gestión de foco: tras navegar, el foco pasa al contenido principal.
        if (primera) { primera = false; return; }
        if (this.esNavegador) this.principal().nativeElement.focus({ preventScroll: true });
      });
  }

  private leerTema(): 'light' | 'dark' {
    if (!this.esNavegador) return 'light';
    try {
      return window.localStorage.getItem('artica-theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  }

  protected alternarTema(): void {
    this.tema.update((actual) => actual === 'dark' ? 'light' : 'dark');
  }

  protected async salir(): Promise<void> {
    await this.auth.logout();
    await this.router.navigateByUrl('/');
  }

  protected reintentar(): void {
    void this.auth.cargar();
    void this.datos.cargarTodo();
  }

  protected saltar(event: Event): void {
    event.preventDefault();
    this.principal().nativeElement.focus();
  }
}
