import { Component } from '@angular/core';
import { PageHeader } from '../../shared/page-header';

/** Datos del artículo «ARTICA: Articulación y Trazabilidad para la Intervención en Contingencias y Asistencia». */
const ARTICULO = {
  titulo: 'ARTICA: Articulación y Trazabilidad para la Intervención en Contingencias y Asistencia',
  institucion: 'Universidad Dr. José Gregorio Hernández',
  ciudad: 'Maracaibo, Venezuela',
  palabrasClave: ['Trazabilidad de donaciones', 'Logística humanitaria', 'Gestión de contingencias', 'Scrum', 'Angular', 'Geolocalización'],
  autores: [
    { nombre: 'Carlos Castillo', correo: 'carloscarlos838@ujgh.edu.ve' },
    { nombre: 'Andrés Eduardo Ferrer León', correo: 'andresferrer573@ujgh.edu.ve' },
    { nombre: 'Wilson José Gonzalez Villalobos', correo: 'wilsongonzalez230@ujgh.edu.ve' },
    { nombre: 'Saúl Bermúdez Villasmil', correo: 'saulbermudez638@ujgh.edu.ve' },
  ],
} as const;

@Component({
  selector: 'app-nosotros',
  imports: [PageHeader],
  template: `
    <div class="page">
      <app-page-header titulo="Sobre nosotros" descripcion="Quiénes creamos ARTICA, para qué existe y cómo contactarnos." />

      <section class="card stack" aria-labelledby="h-prop">
        <h2 id="h-prop">Propósito</h2>
        <p>
          ARTICA articula la logística, la trazabilidad de donaciones y la gestión distribuida de la ayuda humanitaria
          ante contingencias y vulnerabilidad social regional en Venezuela. Conecta a donantes, puntos de acopio,
          transporte y comunidades afectadas en un solo lugar, para que cada aporte se pueda seguir desde que se
          entrega hasta que llega.
        </p>
      </section>

      <section class="card stack" aria-labelledby="h-art">
        <h2 id="h-art">El artículo</h2>
        <p><strong>{{ articulo.titulo }}</strong></p>
        <p class="meta">{{ articulo.institucion }} · {{ articulo.ciudad }}</p>
        <ul class="chips" aria-label="Palabras clave">
          @for (k of articulo.palabrasClave; track k) { <li class="chip">{{ k }}</li> }
        </ul>
      </section>

      <section class="stack" aria-labelledby="h-equipo">
        <h2 id="h-equipo">Quiénes lo creamos</h2>
        <ul class="grid grid--2">
          @for (a of articulo.autores; track a.correo) {
            <li class="card stack">
              <h3>{{ a.nombre }}</h3>
              <p class="meta">{{ articulo.institucion }}<br />{{ articulo.ciudad }}</p>
              <p><a class="link" [href]="'mailto:' + a.correo">{{ a.correo }}</a></p>
            </li>
          }
        </ul>
      </section>

      <section class="card stack" aria-labelledby="h-contacto">
        <h2 id="h-contacto">Contacto</h2>
        <p>Escríbenos a cualquiera de los correos institucionales de los autores. Estamos en {{ articulo.ciudad }}.</p>
      </section>
    </div>
  `,
})
export class Nosotros {
  protected readonly articulo = ARTICULO;
}
