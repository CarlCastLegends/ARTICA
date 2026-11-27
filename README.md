# ARTICA · Logística humanitaria y trazabilidad de donaciones

Angular 22 + TypeScript + CSS (página estática) · API en **funciones de Vercel** (Express) ·
base de datos **PostgreSQL en la nube (Neon o Supabase)** · fotos en **Vercel Blob** · mapa de **OpenStreetMap**.

```
src/app/      aplicación Angular (8 secciones)
api/          función de Vercel (todas las rutas /api/*)
server/       la API: rutas, base de datos y almacenamiento de fotos
database/postgres/   01_webapp.sql (tu base original) y 02_extensiones.sql
scripts/init-db.mjs  crea las tablas y datos iniciales en tu base
```

## 1. Base de datos (una sola vez)

1. Crea una base PostgreSQL gratuita: en tu proyecto de Vercel → **Storage → Create → Neon** (o usa Supabase).
2. Copia su cadena de conexión (la variable `DATABASE_URL`; en Neon usa la «pooled connection»).
3. En tu computador: `cp .env.example .env` y pega la cadena en `DATABASE_URL`.
4. Crea las tablas y los datos iniciales:
   ```bash
   npm install
   npm run db:init
   ```
   Es seguro repetirlo: si las tablas ya existen no toca tus datos. También crea el esquema `artica` (cuentas, permisos y actividad)
   con el usuario inicial **admin / Artica#2026** (id 1). Cámbiale la contraseña al ingresar por primera vez.
   Si tu base de Neon ya estaba creada, basta con ejecutar `database/postgres/03_usuarios.sql` en el SQL Editor de Neon.

## 2. Trabajar en local

```bash
npm start      # Angular en http://localhost:4200 + API en http://localhost:3000
```
Usa la misma base de la nube (no hay nada que instalar). Sin `BLOB_READ_WRITE_TOKEN`, las fotos subidas se guardan
en `img/reg`, `img/afe` e `img/aco` de tu computador.

## 3. Publicar en Vercel

1. Sube el proyecto a GitHub (la carpeta `node_modules`, `.env` y las fotos locales ya están en `.gitignore`).
2. En Vercel: **Add New → Project →** tu repositorio. Si te pide *Framework Preset*, elige **Other**
   (`vercel.json` ya define el comando de compilación y la carpeta de salida).
3. **Settings → Environment Variables:** añade `DATABASE_URL` (si usaste la integración de Neon, ya viene creada) y **`AUTH_SECRET`**
   (una cadena larga y secreta que firma las sesiones; genérala con `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`).
   Sin `AUTH_SECRET` nadie podrá iniciar sesión.
4. **Storage → Create → Blob**, conéctalo al proyecto: Vercel crea solo `BLOB_READ_WRITE_TOKEN`.
5. **Deployments → Redeploy.** Comprueba `https://tu-sitio.vercel.app/api/health` → debe responder `{"ok":true}`.

## Cuentas, permisos y administración

- **Ingresar** (arriba a la derecha): inicio de sesión, **crear cuenta** y **recuperar contraseña** por correo o teléfono.
- **Consultar** el sistema (panel, mapa, listas) es público. **Registrar o modificar** datos exige iniciar sesión **y** tener permiso.
- El **usuario con id 1** (administrador) autoriza cada cuenta nueva y decide, en una tabla, quién puede registrar o modificar datos.
  También verifica si las donaciones son auténticas: solo las verificadas aparecen en la lista pública.
- Menú **Usuario**: sus datos, sus contribuciones (registros e historial de actividad), editar nombre, correo, teléfono y contraseña,
  y solicitar la eliminación de la cuenta (la aprueba el administrador). Menú **Administración**: solo para el usuario 1.
- Tabla `artica.usuario` (columnas pedidas más `estado`, `puede_editar` y control de intentos). Las contraseñas se guardan **cifradas con bcrypt**
  (por eso la columna es de 60 caracteres, no de 20: la clave en sí se limita a 8–20 caracteres). Las tablas donde se registra información
  tienen la columna `usuario_id` que apunta a `artica.usuario(id)`.
- Seguridad: cookie de sesión `HttpOnly` + `SameSite=Strict`, bloqueo de 15 minutos tras 5 intentos fallidos, códigos de recuperación cifrados y con vencimiento.
- **Recuperación de contraseña:** para que el código llegue por correo o SMS hay que configurar un proveedor (variables `RESEND_*` o `TWILIO_*`).
  Sin proveedor, la solicitud queda marcada para el administrador, que puede crear una contraseña temporal.

## Fotos

Cada formulario (zonas afectadas, zonas de acopio, personas) pide una foto **opcional**: sin foto (se usa un enlace gris),
**enlace**, o **archivo** `.png` / `.jpg` / `.jpeg` (máx. **4 MB**, límite de Vercel). Los archivos se guardan separados por tabla:

| Tabla | Carpeta |
|---|---|
| `personas.registrados` | `reg/` |
| `zona.afectado` | `afe/` |
| `zona.acopio` | `aco/` |

En Vercel Blob son carpetas dentro del almacenamiento (`reg/…`, `afe/…`, `aco/…`) y en la base queda la dirección pública.
Cada tarjeta permite **cambiar la foto** (la anterior se borra si era un archivo propio).

## Mapa

Mosaicos de `tile.openstreetmap.org`. Las zonas sin coordenadas se ubican con la búsqueda de OpenStreetMap (Nominatim,
1 consulta por segundo) y las coordenadas se guardan en la base. Los despachos no entregados se dibujan como línea
entre el acopio y la zona afectada.

## Antes de publicar de verdad

- La API **no tiene autenticación**: cualquiera puede crear registros. Añade inicio de sesión.
- Reemplaza los datos de contacto en `src/app/pages/nosotros/nosotros.ts`.
- Cambia `placehold.co` por tus propias imágenes grises si no quieres depender de un servicio externo.
