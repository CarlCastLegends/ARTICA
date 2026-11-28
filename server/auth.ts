import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { ErrorHttp, ejecutar, una } from './db';

export const COOKIE = 'artica_sesion';
const DURACION_SEG = 7 * 24 * 60 * 60;
const MAX_INTENTOS = 5;
const BLOQUEO_MIN = 15;

export interface UsuarioPublico {
  id: number;
  nombre: string;
  nombreCompleto: string;
  cedula: string;
  telefono: string;
  pais: string;
  rol: string;
  correo: string;
  estado: string;
  puedeEditar: boolean;
  esAdmin: boolean;
  eliminacionSolicitada: boolean;
  fechaRegistro: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      usuario?: UsuarioPublico;
    }
  }
}

/** Columnas públicas de artica.usuario (nunca incluye la contraseña). */
export const COLS_USUARIO = `id, nombre, nombre_completo AS "nombreCompleto", cedula, telefono, pais::text AS pais, rol::text AS rol,
  correo, estado::text AS estado, puede_editar AS "puedeEditar", eliminacion_solicitada AS "eliminacionSolicitada", fecha_registro AS "fechaRegistro"`;

export function aPublico(f: Record<string, unknown>): UsuarioPublico {
  return { ...(f as unknown as Omit<UsuarioPublico, 'esAdmin'>), esAdmin: Number(f['id']) === 1 };
}

/* ---------- Firma de la sesión (HMAC-SHA256) ---------- */

let avisoSecretoDerivadoMostrado = false;

function secreto(): string {
  const configurado = process.env['AUTH_SECRET']?.trim();

  // Si se configura AUTH_SECRET, siempre se prefiere y se valida estrictamente.
  // Una variable vacía equivale a no configurarla y activa el respaldo seguro.
  if (configurado) {
    if (configurado.length >= 16) return configurado;
    throw new ErrorHttp(503, 'La variable AUTH_SECRET debe tener al menos 16 caracteres.');
  }

  // Para facilitar pruebas en Vercel, deriva una clave estable de la cadena privada
  // de PostgreSQL. No se usa una clave fija/publicada y todas las instancias de
  // funciones comparten la misma clave mientras DATABASE_URL no cambie.
  const conexionDb = process.env['DATABASE_URL'] ?? process.env['POSTGRES_URL'];
  if (conexionDb && conexionDb.length >= 16) {
    if (!avisoSecretoDerivadoMostrado) {
      console.warn('[ARTICA] AUTH_SECRET no está configurada; se deriva una clave de sesión de la conexión privada de PostgreSQL. Para producción, configura AUTH_SECRET explícitamente.');
      avisoSecretoDerivadoMostrado = true;
    }
    return createHash('sha256').update('ARTICA_SESSION_SECRET_V1\0').update(conexionDb).digest('hex');
  }

  // En desarrollo local se permite una clave de prueba. En producción no se
  // inicia una sesión si tampoco existe una conexión de base de datos disponible.
  if (!process.env['VERCEL'] && process.env['NODE_ENV'] !== 'production') {
    return 'artica-solo-desarrollo-define-AUTH_SECRET-en-produccion';
  }

  throw new ErrorHttp(503, 'No se puede firmar la sesión: configura AUTH_SECRET o DATABASE_URL en el entorno del servidor.');
}

const b64 = (t: string | Buffer): string => Buffer.from(t).toString('base64url');
const firma = (datos: string): string => createHmac('sha256', secreto()).update(datos).digest('base64url');

/** Marca de versión: cambia al cambiar la contraseña e invalida las sesiones anteriores. */
export const versionClave = (hash: string): string => createHash('md5').update(hash).digest('hex').slice(0, 10);

function crearToken(id: number, version: string): string {
  const carga = b64(JSON.stringify({ u: id, e: Math.floor(Date.now() / 1000) + DURACION_SEG, v: version }));
  return `${carga}.${firma(carga)}`;
}

function leerToken(token: string): { u: number; e: number; v: string } | null {
  const [carga, f] = token.split('.');
  if (!carga || !f) return null;
  const esperada = Buffer.from(firma(carga));
  const recibida = Buffer.from(f);
  if (esperada.length !== recibida.length || !timingSafeEqual(esperada, recibida)) return null;
  try {
    const p = JSON.parse(Buffer.from(carga, 'base64url').toString('utf8')) as { u: number; e: number; v: string };
    return Number.isInteger(p.u) && p.e > Date.now() / 1000 ? p : null;
  } catch {
    return null;
  }
}

function leerCookie(req: Request, nombre: string): string | undefined {
  for (const par of (req.headers.cookie ?? '').split(';')) {
    const i = par.indexOf('=');
    if (i > 0 && par.slice(0, i).trim() === nombre) return decodeURIComponent(par.slice(i + 1).trim());
  }
  return undefined;
}

const esHttps = (req: Request): boolean => req.headers['x-forwarded-proto'] === 'https' || req.secure;

/** Inicia la sesión: cookie HttpOnly, SameSite=Strict y Secure en https. */
export async function emitirSesion(req: Request, res: Response, usuarioId: number): Promise<void> {
  const f = await una<{ password: string }>('SELECT password FROM artica.usuario WHERE id = $1', [usuarioId]);
  if (!f) throw new ErrorHttp(404, 'No existe el usuario.');
  const token = crearToken(usuarioId, versionClave(f.password));
  res.append('Set-Cookie', `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${DURACION_SEG}${esHttps(req) ? '; Secure' : ''}`);
}

export function cerrarSesion(req: Request, res: Response): void {
  res.append('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${esHttps(req) ? '; Secure' : ''}`);
}

/* ---------- Middleware ---------- */

export async function cargarSesion(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const token = leerCookie(req, COOKIE);
    const p = token ? leerToken(token) : null;
    if (p) {
      const f = await una(`SELECT ${COLS_USUARIO}, substr(md5(password), 1, 10) AS v FROM artica.usuario WHERE id = $1`, [p.u]);
      // En pruebas, las cuentas nuevas quedan en estado pendiente pero pueden iniciar sesión.
      // El permiso para modificar datos sigue controlado por puedeEditar.
      if (f && f['v'] === p.v && (f['estado'] === 'activo' || f['estado'] === 'pendiente')) req.usuario = aPublico(f);
    }
    next();
  } catch (e) {
    next(e);
  }
}

export function requerirSesion(req: Request, _res: Response, next: NextFunction): void {
  next(req.usuario ? undefined : new ErrorHttp(401, 'Inicia sesión para continuar.'));
}

export function requerirEditor(req: Request, _res: Response, next: NextFunction): void {
  if (!req.usuario) return next(new ErrorHttp(401, 'Inicia sesión para continuar. El permiso para registrar o modificar datos se concede por separado.'));
  if (!req.usuario.puedeEditar) {
    return next(new ErrorHttp(403, 'Tu cuenta no tiene permiso para registrar o modificar datos. Solicítalo al administrador.'));
  }
  next();
}

export function requerirAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (!req.usuario) return next(new ErrorHttp(401, 'Inicia sesión para continuar.'));
  next(req.usuario.esAdmin ? undefined : new ErrorHttp(403, 'Esta sección es exclusiva del administrador.'));
}

/* ---------- Verificación de contraseña con límite de intentos ---------- */

export type ResultadoClave = 'ok' | 'mala' | 'bloqueada';

export async function comprobarClave(usuarioId: number, clave: string): Promise<ResultadoClave> {
  const f = await una<{ ok: boolean; bloqueado: boolean }>(
    `SELECT (password = crypt($2, password)) AS ok, (bloqueado_hasta IS NOT NULL AND bloqueado_hasta > now()) AS bloqueado
     FROM artica.usuario WHERE id = $1`,
    [usuarioId, clave],
  );
  if (!f) return 'mala';
  if (f.bloqueado) return 'bloqueada';
  if (f.ok) {
    await ejecutar('UPDATE artica.usuario SET intentos_fallidos = 0, bloqueado_hasta = NULL WHERE id = $1', [usuarioId]);
    return 'ok';
  }
  await ejecutar(
    `UPDATE artica.usuario
     SET intentos_fallidos = CASE WHEN intentos_fallidos + 1 >= $2 THEN 0 ELSE intentos_fallidos + 1 END,
         bloqueado_hasta = CASE WHEN intentos_fallidos + 1 >= $2 THEN now() + ($3 || ' minutes')::interval ELSE bloqueado_hasta END
     WHERE id = $1`,
    [usuarioId, MAX_INTENTOS, String(BLOQUEO_MIN)],
  );
  return 'mala';
}

/** Historial de contribuciones: no interrumpe la operación si falla. */
export async function registrarActividad(req: Request, accion: string, tabla: string | null, registroId: number | null, detalle: string | null): Promise<void> {
  try {
    await ejecutar('INSERT INTO artica.actividad (usuario_id, accion, tabla, registro_id, detalle) VALUES ($1,$2,$3,$4,$5)', [
      req.usuario?.id ?? null,
      accion,
      tabla,
      registroId,
      detalle ? detalle.slice(0, 300) : null,
    ]);
  } catch (e) {
    console.error('[actividad]', e);
  }
}
