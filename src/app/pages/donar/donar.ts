import { DecimalPipe, DOCUMENT } from '@angular/common';
import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { FormField, FormRoot, email, form, min, pattern, required } from '@angular/forms/signals';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { HumanitarianService, mensajeError } from '../../core/humanitarian.service';
import { Capacidad } from '../../core/models';
import { Badge, Tone } from '../../shared/badge';
import { Nivel } from '../../shared/nivel';
import { PageHeader } from '../../shared/page-header';
import { etiquetaCapacidad, toneDeCapacidad } from '../../shared/ui';

interface DonacionForm {
  nombre: string;
  correo: string;
  dinero: number | null;
  pais: string;
  idAcopio: string;
}

interface VoluntarioForm {
  nombreCompleto: string;
  cedula: string;
  idAcopio: string;
}

@Component({
  selector: 'app-donar',
  imports: [RouterLink, DecimalPipe, FormField, FormRoot, Badge, Nivel, PageHeader],
  templateUrl: './donar.html',
  styles: `
    /* Las tarjetas no se estiran: así no queda un hueco bajo el título cuando la columna vecina es más alta. */
    .sin-hueco { align-content: start; }
    .pasos { display: grid; gap: 1rem; grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr)); counter-reset: paso; }
    .paso { position: relative; padding-top: 3.4rem; align-content: start; }
    .paso::before {
      counter-increment: paso; content: counter(paso); position: absolute; top: 1.1rem; left: 1.25rem;
      display: grid; place-items: center; width: 1.9rem; height: 1.9rem; border-radius: 50%;
      background: var(--accent, #0b6f73); color: #fff; font-weight: 700;
    }
    .acopio { align-content: start; }
  `,
})
export class Donar {
  private readonly datos = inject(HumanitarianService);
  private readonly auth = inject(AuthService);
  private readonly doc = inject(DOCUMENT);

  /** Punto de acopio preseleccionado desde `?acopio=` */
  readonly acopio = input<string>();

  protected readonly acopios = this.datos.acopios;
  protected readonly donadores = computed(() => this.datos.donadores().slice(0, 6));
  protected readonly paises = computed(() => this.datos.catalogos()?.paises ?? []);
  protected readonly recursosDisponibles = computed(() => this.datos.catalogos()?.recursos ?? []);
  protected readonly etiquetaCapacidad = etiquetaCapacidad;
  protected readonly toneCapacidad = toneDeCapacidad;

  /** Insumos que reciben los acopios con pocas existencias o sin insumos (lo que más hace falta). */
  protected readonly acopiosCriticos = computed(() => this.acopios().filter((a) => a.capacidad === 'sin insumos' || a.capacidad === 'pocos').length);
  protected readonly necesidades = computed(() => {
    const conteo = new Map<string, number>();
    for (const a of this.acopios()) {
      if (a.capacidad !== 'sin insumos' && a.capacidad !== 'pocos') continue;
      for (const r of a.recursosComunes) conteo.set(r, (conteo.get(r) ?? 0) + 1);
    }
    return [...conteo.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).map(([recurso, puntos]) => ({ recurso, puntos }));
  });

  protected readonly recursos = signal<readonly string[]>([]);
  protected readonly errorDonacion = signal<string | null>(null);
  protected readonly confirmada = signal<{ codigo: string; nombre: string } | null>(null);
  protected readonly errorVoluntario = signal<string | null>(null);
  protected readonly voluntarioOk = signal<string | null>(null);

  private readonly modeloDonacion = linkedSignal<DonacionForm>(() => ({
    nombre: this.auth.usuario()?.nombreCompleto ?? '', correo: this.auth.usuario()?.correo ?? '', dinero: null, pais: 'Venezuela', idAcopio: this.acopio() ?? '',
  }));

  protected readonly f = form(
    this.modeloDonacion,
    (p) => {
      required(p.nombre, { message: 'Indica tu nombre.' });
      required(p.correo, { message: 'Indica tu correo electrónico.' });
      email(p.correo, { message: 'Escribe un correo válido.' });
      required(p.idAcopio, { message: 'Elige un punto de acopio.' });
      min(p.dinero, 0, { message: 'El monto no puede ser negativo.' });
    },
    {
      submission: {
        action: async () => {
          this.errorDonacion.set(null);
          this.confirmada.set(null);
          const m = this.modeloDonacion();
          if (!this.recursos().length && !(m.dinero && m.dinero > 0)) {
            return void this.errorDonacion.set('Elige al menos un recurso o indica un monto en dinero.');
          }
          try {
            const r = await this.datos.crearDonador({
              nombre: m.nombre, correo: m.correo, recursos: [...this.recursos()],
              dinero: m.dinero ?? 0, pais: m.pais, idAcopio: Number(m.idAcopio),
            });
            this.confirmada.set({ codigo: r.codigo, nombre: m.nombre });
            this.modeloDonacion.set({ nombre: '', correo: '', dinero: null, pais: 'Venezuela', idAcopio: '' });
            this.recursos.set([]);
            this.f().reset();
          } catch (err) {
            this.errorDonacion.set(mensajeError(err));
          }
          return undefined;
        },
      },
    },
  );

  private readonly modeloVoluntario = signal<VoluntarioForm>({ nombreCompleto: '', cedula: '', idAcopio: '' });

  protected readonly v = form(
    this.modeloVoluntario,
    (p) => {
      required(p.nombreCompleto, { message: 'Indica tu nombre completo.' });
      required(p.cedula, { message: 'Indica tu cédula.' });
      pattern(p.cedula, /^[VvEe]?-?\d{1,2}\.?\d{3}\.?\d{3}$/, { message: 'Formato esperado: V-12.345.678' });
      required(p.idAcopio, { message: 'Elige un punto de acopio.' });
    },
    {
      submission: {
        action: async () => {
          this.errorVoluntario.set(null);
          this.voluntarioOk.set(null);
          const m = this.modeloVoluntario();
          try {
            await this.datos.crearVoluntario({ nombreCompleto: m.nombreCompleto, cedula: m.cedula, idAcopio: Number(m.idAcopio) });
            this.voluntarioOk.set(`¡Gracias, ${m.nombreCompleto}! Te contactaremos con el punto de acopio elegido.`);
            this.modeloVoluntario.set({ nombreCompleto: '', cedula: '', idAcopio: '' });
            this.v().reset();
          } catch (err) {
            this.errorVoluntario.set(mensajeError(err));
          }
          return undefined;
        },
      },
    },
  );

  /** Punto de acopio elegido en el formulario de donación. */
  protected readonly acopioElegido = computed(() => this.modeloDonacion().idAcopio);

  protected necesidad(c: Capacidad | null): { texto: string; tono: Tone } {
    switch (c) {
      case 'sin insumos': return { texto: 'Necesidad urgente', tono: 'alta' };
      case 'pocos': return { texto: 'Necesidad alta', tono: 'media' };
      case 'intermedio': return { texto: 'Necesidad moderada', tono: 'info' };
      case 'alto': return { texto: 'Existencias altas', tono: 'baja' };
      default: return { texto: 'Sin dato', tono: 'neutral' };
    }
  }

  /** Elige el punto en el formulario y lleva el foco hasta ese campo. */
  protected elegirAcopio(id: number): void {
    this.modeloDonacion.update((m) => ({ ...m, idAcopio: String(id) }));
    const campo = this.doc.getElementById('d-acopio');
    const reducir = this.doc.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches ?? false;
    campo?.scrollIntoView({ behavior: reducir ? 'auto' : 'smooth', block: 'center' });
    campo?.focus({ preventScroll: true });
  }

  protected alternarRecurso(recurso: string, event: Event): void {
    const marcado = (event.target as HTMLInputElement).checked;
    this.recursos.update((l) => (marcado ? [...l, recurso] : l.filter((r) => r !== recurso)));
  }
}
