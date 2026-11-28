import { randomInt } from 'node:crypto';
import { Router } from 'express';
import { COLS_USUARIO, aPublico, cerrarSesion, comprobarClave, emitirSesion, registrarActividad, requerirAdmin, requerirSesion } from './auth';
import { ErrorHttp, ejecutar, todas, una } from './db';
import { canalDisponible, enviarCorreo, enviarSms } from './notificaciones';
import { cuerpo, entero, enumValido, texto } from './util';

/* ---------- Validaciones de los datos de una cuenta ---------- */

const MSG_CLAVE = 'La contraseña debe tener entre 8 y 20 caracteres, con al menos una letra y un número.';

function normNombre(v: unknown): string {
  const t = texto(v, 'nombre de usuario', { max: 30 }) as string;
  if (!/^[A-Za-z0-9._-]{3,30}$/.test(t)) throw new ErrorHttp(400, 'El nombre de usuario debe tener de 3 a 30 caracteres: letras, números, punto, guion o guion bajo.');
  return t;
}

function normNombreCompleto(v: unknown): string {
  const t = texto(v, 'nombre completo', { max: 90 }) as string;
  if (t.length < 3) throw new ErrorHttp(400, 'Escribe tu nombre completo.');
  return t;
}

function normCedula(v: unknown): string {
  const t = (texto(v, 'cédula', { max: 20 }) as string).toUpperCase().replace(/[.\s]/g, '');
  const m = /^([VE])-?(\d{6,8})$/.exec(t);
  if (!m) throw new ErrorHttp(400, 'Cédula no válida (ejemplo: V-12345678).');
  return `${m[1]}-${m[2]}`;
}

function normTelefono(v: unknown): string {
  const t = (texto(v, 'teléfono', { max: 25 }) as string).replace(/[\s().-]/g, '');
  if (!/^\+?\d{7,14}$/.test(t)) throw new ErrorHttp(400, 'Teléfono no válido (ejemplo: +584141234567).');
  return t;
}

function normCorreo(v: unknown): string {
  const t = (texto(v, 'correo', { max: 100 }) as string).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t)) throw new ErrorHttp(400, 'Correo no válido.');
  return t;
}

function validarClave(v: unknown): string {
  if (typeof v !== 'string' || v.length < 8 || v.length > 20 || !/[A-Za-z]/.test(v) || !/\d/.test(v)) throw new ErrorHttp(400, MSG_CLAVE);
  return v;
}

function claveActual(v: unknown): string {
  if (typeof v !== 'string' || !v) throw new ErrorHttp(400, 'Escribe tu contraseña actual para confirmar el cambio.');
  return v;
}

async function exigirClave(usuarioId: number, v: unknown): Promise<void> {
  const r = await comprobarClave(usuarioId, claveActual(v));
  if (r === 'bloqueada') throw new ErrorHttp(429, 'Demasiados intentos fallidos. Inténtalo de nuevo en unos minutos.');
  if (r !== 'ok') throw new ErrorHttp(403, 'La contraseña actual no es correcta.');
}

async function comprobarDuplicados(nombre: string | null, correo: string | null, cedula: string | null, ignorarId: number | null): Promise<void> {
  const d = await una<{ n: boolean; c: boolean; d: boolean }>(
    `SELECT bool_or(lower(nombre) = lower($1)) AS n, bool_or(lower(correo) = lower($2)) AS c, bool_or(cedula = $3) AS d
     FROM artica.usuario WHERE id <> COALESCE($4, -1)`,
    [nombre, correo, cedula, ignorarId],
  );
  if (d?.n) throw new ErrorHttp(409, 'Ese nombre de usuario ya está en uso.');
  if (d?.c) throw new ErrorHttp(409, 'Ese correo ya está registrado.');
  if (d?.d) throw new ErrorHttp(409, 'Esa cédula ya está registrada.');
}

/* ---------- /api/auth: ingreso, registro y recuperación (públicas) ---------- */

export const authRouter = Router();

authRouter.get('/yo', (req, res) => {
  res.json({ usuario: req.usuario ?? null });
});

authRouter.post('/registro', async (req, res) => {
  const b = cuerpo(req);
  const nombre = normNombre(b['nombre']);
  const nombreCompleto = normNombreCompleto(b['nombreCompleto']);
  const cedula = normCedula(b['cedula']);
  const telefono = normTelefono(b['telefono']);
  const correo = normCorreo(b['correo']);
  const clave = validarClave(b['password']);
  const pais = await enumValido(b['pais'], 'artica.pais_enum', 'país');
  const rol = await enumValido(b['rol'], 'artica.rol_enum', 'rol');
  if (rol === 'administrador') throw new ErrorHttp(400, 'Ese rol no puede elegirse al registrarse.');
  await comprobarDuplicados(nombre, correo, cedula, null);
  const nuevo = await una<{ id: number }>(
    `INSERT INTO artica.usuario (nombre, nombre_completo, cedula, telefono, pais, rol, password, correo)
     VALUES ($1,$2,$3,$4,$5::artica.pais_enum,$6::artica.rol_enum,crypt($7, gen_salt('bf', 10)),$8) RETURNING id`,
    [nombre, nombreCompleto, cedula, telefono, pais, rol, clave, correo],
  );
  await ejecutar('INSERT INTO artica.actividad (usuario_id, accion, detalle) VALUES ($1,$2,$3)', [nuevo!.id, 'registro', 'Cuenta creada; acceso habilitado para pruebas. El permiso de edición se gestiona por separado.']);
  res.status(201).json({ mensaje: 'Cuenta creada correctamente. Ya puedes iniciar sesión. Para registrar o modificar información, el administrador debe concederte el permiso de edición.' });
});

authRouter.post('/login', async (req, res) => {
  const b = cuerpo(req);
  const identificador = (texto(b['nombre'], 'usuario', { max: 100 }) as string).trim();
  const clave = typeof b['password'] === 'string' ? b['password'] : '';
  if (!clave || clave.length > 100) throw new ErrorHttp(400, 'Escribe tu contraseña.');
  const u = await una<{ id: number; estado: string }>(
    'SELECT id, estado::text AS estado FROM artica.usuario WHERE lower(nombre) = lower($1) OR lower(correo) = lower($1)',
    [identificador],
  );
  if (!u) {
    await una(`SELECT crypt($1, '$2a$10$abcdefghijklmnopqrstuu') AS x`, [clave]); // mismo tiempo de respuesta
    throw new ErrorHttp(401, 'Usuario o contraseña incorrectos.');
  }
  const r = await comprobarClave(u.id, clave);
  if (r === 'bloqueada') throw new ErrorHttp(429, 'Demasiados intentos fallidos. Inténtalo de nuevo en unos minutos.');
  if (r !== 'ok') throw new ErrorHttp(401, 'Usuario o contraseña incorrectos.');
  // Las cuentas pendientes pueden ingresar durante las pruebas; editar sigue sujeto a puede_editar.
  if (u.estado === 'rechazado') throw new ErrorHttp(403, 'Tu solicitud de cuenta fue rechazada. Contacta al administrador.');
  if (u.estado === 'suspendido') throw new ErrorHttp(403, 'Tu cuenta está suspendida. Contacta al administrador.');
  await emitirSesion(req, res, u.id);
  const usuario = aPublico((await una(`SELECT ${COLS_USUARIO} FROM artica.usuario WHERE id = $1`, [u.id])) as Record<string, unknown>);
  req.usuario = usuario;
  await registrarActividad(req, 'inicio_sesion', null, null, null);
  res.json({ usuario });
});

authRouter.post('/logout', (req, res) => {
  cerrarSesion(req, res);
  res.json({ ok: true });
});

const MENSAJE_RECUPERACION =
  'Si los datos coinciden con una cuenta, enviaremos un código de recuperación. Si no lo recibes, tu solicitud queda registrada para que el administrador te ayude.';

async function buscarPorContacto(canal: unknown, valor: unknown): Promise<{ id: number; correo: string; telefono: string; estado: string } | undefined> {
  if (canal === 'correo') {
    return una('SELECT id, correo, telefono, estado::text AS estado FROM artica.usuario WHERE lower(correo) = lower($1)', [normCorreo(valor)]);
  }
  if (canal === 'telefono') {
    return una(
      `SELECT id, correo, telefono, estado::text AS estado FROM artica.usuario WHERE regexp_replace(telefono, '[^0-9+]', '', 'g') = $1`,
      [normTelefono(valor)],
    );
  }
  throw new ErrorHttp(400, 'Elige si recuperar por correo o por teléfono.');
}

authRouter.post('/recuperar', async (req, res) => {
  const b = cuerpo(req);
  const canal = b['canal'] === 'telefono' ? 'telefono' : b['canal'] === 'correo' ? 'correo' : null;
  const u = await buscarPorContacto(canal, b['contacto']);
  if (u && (u.estado === 'activo' || u.estado === 'pendiente' || u.estado === 'suspendido')) {
    const recientes = await una<{ n: number }>(
      `SELECT count(*)::int AS n FROM artica.recuperacion WHERE usuario_id = $1 AND creado > now() - interval '1 hour'`,
      [u.id],
    );
    if ((recientes?.n ?? 0) >= 3) throw new ErrorHttp(429, 'Demasiadas solicitudes. Inténtalo de nuevo en una hora.');
    const codigo = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const texto6 = `Tu código de recuperación de ARTICA es ${codigo}. Vence en 15 minutos. Si no lo pediste, ignora este mensaje.`;
    await ejecutar(
      `INSERT INTO artica.recuperacion (usuario_id, canal, codigo_hash, expira) VALUES ($1,$2,crypt($3, gen_salt('bf', 6)), now() + interval '15 minutes')`,
      [u.id, canal, codigo],
    );
    const enviado = canal === 'correo' ? await enviarCorreo(u.correo, 'Código de recuperación de ARTICA', texto6) : await enviarSms(u.telefono, texto6);
    if (!enviado) {
      await ejecutar('UPDATE artica.usuario SET recuperacion_pendiente = TRUE WHERE id = $1', [u.id]);
      if (!process.env['VERCEL'] && !canalDisponible(canal as 'correo' | 'telefono')) console.log(`[recuperación] (solo desarrollo) código para el usuario ${u.id}: ${codigo}`);
    }
  }
  res.json({ mensaje: MENSAJE_RECUPERACION });
});

authRouter.post('/restablecer', async (req, res) => {
  const b = cuerpo(req);
  const canal = b['canal'] === 'telefono' ? 'telefono' : 'correo';
  const u = await buscarPorContacto(canal, b['contacto']);
  const codigo = typeof b['codigo'] === 'string' ? b['codigo'].trim() : '';
  const clave = validarClave(b['password']);
  const fallo = new ErrorHttp(400, 'El código no es válido o ya venció.');
  if (!u || !/^\d{6}$/.test(codigo)) throw fallo;
  const r = await una<{ id: number; ok: boolean }>(
    `SELECT id, (codigo_hash = crypt($2, codigo_hash)) AS ok FROM artica.recuperacion
     WHERE usuario_id = $1 AND usado = FALSE AND expira > now() AND intentos < 5 ORDER BY id DESC LIMIT 1`,
    [u.id, codigo],
  );
  if (!r) throw fallo;
  if (!r.ok) {
    await ejecutar('UPDATE artica.recuperacion SET intentos = intentos + 1 WHERE id = $1', [r.id]);
    throw fallo;
  }
  await ejecutar('UPDATE artica.recuperacion SET usado = TRUE WHERE usuario_id = $1', [u.id]);
  await ejecutar(
    `UPDATE artica.usuario SET password = crypt($2, gen_salt('bf', 10)), recuperacion_pendiente = FALSE, intentos_fallidos = 0, bloqueado_hasta = NULL WHERE id = $1`,
    [u.id, clave],
  );
  await ejecutar('INSERT INTO artica.actividad (usuario_id, accion, detalle) VALUES ($1,$2,$3)', [u.id, 'contrasena_restablecida', `Canal: ${canal}`]);
  res.json({ mensaje: 'Contraseña actualizada. Ya puedes ingresar.' });
});

/* ---------- /api/usuario: la cuenta de quien ingresó ---------- */

export const usuarioRouter = Router();
usuarioRouter.use(requerirSesion);

usuarioRouter.get('/contribuciones', async (req, res) => {
  const id = req.usuario!.id;
  const registros = await todas(
    `SELECT tipo, id, titulo, fecha FROM (
       SELECT 'zona' AS tipo, id, titulo::text AS titulo, fecha_reporte AS fecha FROM zona.afectado WHERE usuario_id = $1
       UNION ALL SELECT 'acopio', id_acopio, titulo::text, NULL::timestamptz FROM zona.acopio WHERE usuario_id = $1
       UNION ALL SELECT 'persona', id, nombre_completo::text, fecha_reporte FROM personas.registrados WHERE usuario_id = $1
       UNION ALL SELECT 'despacho', id_entrega, COALESCE(codigo, 'Sin código')::text, fecha_salida FROM entrega.entrega WHERE usuario_id = $1
       UNION ALL SELECT 'donacion', id, (nombre || ' · ' || verificacion)::text, NULL::timestamptz FROM personas.donador WHERE usuario_id = $1
       UNION ALL SELECT 'voluntariado', id_voluntario, nombre_completo::text, NULL::timestamptz FROM zona.voluntario WHERE usuario_id = $1
     ) t ORDER BY fecha DESC NULLS LAST, id DESC LIMIT 200`,
    [id],
  );
  const actividad = await todas(
    `SELECT id, accion, tabla, registro_id AS "registroId", detalle, fecha FROM artica.actividad WHERE usuario_id = $1 ORDER BY fecha DESC, id DESC LIMIT 100`,
    [id],
  );
  res.json({ registros, actividad });
});

usuarioRouter.patch('/datos', async (req, res) => {
  const b = cuerpo(req);
  const actual = req.usuario!;
  const cambios: { col: string; valor: string; tipo?: string }[] = [];
  if (b['nombre'] !== undefined && normNombre(b['nombre']) !== actual.nombre) cambios.push({ col: 'nombre', valor: normNombre(b['nombre']) });
  if (b['nombreCompleto'] !== undefined && normNombreCompleto(b['nombreCompleto']) !== actual.nombreCompleto) cambios.push({ col: 'nombre_completo', valor: normNombreCompleto(b['nombreCompleto']) });
  if (b['telefono'] !== undefined && normTelefono(b['telefono']) !== actual.telefono) cambios.push({ col: 'telefono', valor: normTelefono(b['telefono']) });
  if (b['correo'] !== undefined && normCorreo(b['correo']) !== actual.correo) cambios.push({ col: 'correo', valor: normCorreo(b['correo']) });
  if (b['pais'] !== undefined && (b['pais'] as string) !== actual.pais) cambios.push({ col: 'pais', valor: await enumValido(b['pais'], 'artica.pais_enum', 'país'), tipo: 'artica.pais_enum' });
  if (!cambios.length) return void res.json({ usuario: actual });
  if (cambios.some((c) => c.col === 'correo' || c.col === 'telefono')) await exigirClave(actual.id, b['passwordActual']);
  await comprobarDuplicados(cambios.find((c) => c.col === 'nombre')?.valor ?? null, cambios.find((c) => c.col === 'correo')?.valor ?? null, null, actual.id);
  const sets = cambios.map((c, i) => `${c.col} = $${i + 2}${c.tipo ? `::${c.tipo}` : ''}`).join(', ');
  await ejecutar(`UPDATE artica.usuario SET ${sets} WHERE id = $1`, [actual.id, ...cambios.map((c) => c.valor)]);
  const usuario = aPublico((await una(`SELECT ${COLS_USUARIO} FROM artica.usuario WHERE id = $1`, [actual.id])) as Record<string, unknown>);
  req.usuario = usuario;
  await registrarActividad(req, 'actualizar_perfil', 'artica.usuario', actual.id, `Campos: ${cambios.map((c) => c.col).join(', ')}`);
  res.json({ usuario });
});

usuarioRouter.patch('/password', async (req, res) => {
  const b = cuerpo(req);
  const nueva = validarClave(b['passwordNueva']);
  await exigirClave(req.usuario!.id, b['passwordActual']);
  await ejecutar(`UPDATE artica.usuario SET password = crypt($2, gen_salt('bf', 10)), recuperacion_pendiente = FALSE WHERE id = $1`, [req.usuario!.id, nueva]);
  await emitirSesion(req, res, req.usuario!.id); // las demás sesiones quedan invalidadas
  await registrarActividad(req, 'cambiar_contrasena', 'artica.usuario', req.usuario!.id, null);
  res.json({ mensaje: 'Contraseña actualizada.' });
});

usuarioRouter.post('/eliminacion', async (req, res) => {
  if (req.usuario!.esAdmin) throw new ErrorHttp(400, 'La cuenta del administrador no puede eliminarse.');
  await exigirClave(req.usuario!.id, cuerpo(req)['passwordActual']);
  await ejecutar('UPDATE artica.usuario SET eliminacion_solicitada = TRUE WHERE id = $1', [req.usuario!.id]);
  await registrarActividad(req, 'solicitar_eliminacion', 'artica.usuario', req.usuario!.id, null);
  res.json({ mensaje: 'Solicitud enviada. El administrador revisará la eliminación de tu cuenta.' });
});

usuarioRouter.delete('/eliminacion', async (req, res) => {
  await ejecutar('UPDATE artica.usuario SET eliminacion_solicitada = FALSE WHERE id = $1', [req.usuario!.id]);
  await registrarActividad(req, 'cancelar_eliminacion', 'artica.usuario', req.usuario!.id, null);
  res.json({ ok: true });
});

/* ---------- /api/admin: exclusivo del usuario 1 ---------- */

export const adminRouter = Router();
adminRouter.use(requerirAdmin);

adminRouter.get('/usuarios', async (_req, res) => {
  const filas = await todas(
      `SELECT ${COLS_USUARIO}, recuperacion_pendiente AS "recuperacionPendiente",
              ((SELECT count(*) FROM zona.afectado WHERE usuario_id = u.id) + (SELECT count(*) FROM zona.acopio WHERE usuario_id = u.id)
               + (SELECT count(*) FROM personas.registrados WHERE usuario_id = u.id) + (SELECT count(*) FROM entrega.entrega WHERE usuario_id = u.id)
               + (SELECT count(*) FROM personas.donador WHERE usuario_id = u.id) + (SELECT count(*) FROM zona.voluntario WHERE usuario_id = u.id))::int AS contribuciones
       FROM artica.usuario u
       ORDER BY (estado = 'pendiente') DESC, eliminacion_solicitada DESC, recuperacion_pendiente DESC, id`,
  );
  res.json(filas.map((f) => ({ ...aPublico(f), recuperacionPendiente: f['recuperacionPendiente'], contribuciones: f['contribuciones'] })));
});

function idUsuarioObjetivo(valor: unknown): number {
  const id = entero(valor, 'id', 1, 2147483647) as number;
  if (id === 1) throw new ErrorHttp(400, 'La cuenta del administrador no se puede modificar desde aquí.');
  return id;
}

adminRouter.patch('/usuarios/:id', async (req, res) => {
  const id = idUsuarioObjetivo(req.params['id']);
  const b = cuerpo(req);
  const sets: string[] = [];
  const params: (string | boolean | number)[] = [id];
  if (b['estado'] !== undefined) {
    if (!['pendiente', 'activo', 'rechazado', 'suspendido'].includes(b['estado'] as string)) throw new ErrorHttp(400, 'Estado no válido.');
    params.push(b['estado'] as string);
    sets.push(`estado = $${params.length}::artica.estado_usuario_enum`);
  }
  if (b['puedeEditar'] !== undefined) {
    params.push(b['puedeEditar'] === true);
    sets.push(`puede_editar = $${params.length}`);
  }
  if (!sets.length) throw new ErrorHttp(400, 'No hay cambios que aplicar.');
  const n = await ejecutar(`UPDATE artica.usuario SET ${sets.join(', ')} WHERE id = $1`, params);
  if (!n) throw new ErrorHttp(404, 'No existe ese usuario.');
  await registrarActividad(req, 'admin_usuario', 'artica.usuario', id, `estado=${b['estado'] ?? '-'} puedeEditar=${b['puedeEditar'] ?? '-'}`);
  res.json(await una(`SELECT ${COLS_USUARIO} FROM artica.usuario WHERE id = $1`, [id]));
});

function claveTemporal(): string {
  const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz';
  const digitos = '23456789';
  const car = [...Array.from({ length: 8 }, () => letras[randomInt(letras.length)]), ...Array.from({ length: 2 }, () => digitos[randomInt(digitos.length)])];
  for (let i = car.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [car[i], car[j]] = [car[j], car[i]];
  }
  return car.join('');
}

adminRouter.post('/usuarios/:id/password-temporal', async (req, res) => {
  const id = idUsuarioObjetivo(req.params['id']);
  const clave = claveTemporal();
  const n = await ejecutar(
    `UPDATE artica.usuario SET password = crypt($2, gen_salt('bf', 10)), recuperacion_pendiente = FALSE, intentos_fallidos = 0, bloqueado_hasta = NULL WHERE id = $1`,
    [id, clave],
  );
  if (!n) throw new ErrorHttp(404, 'No existe ese usuario.');
  await registrarActividad(req, 'admin_password_temporal', 'artica.usuario', id, null);
  res.json({ password: clave });
});

adminRouter.delete('/usuarios/:id', async (req, res) => {
  const id = idUsuarioObjetivo(req.params['id']);
  const u = await una<{ nombre: string }>('SELECT nombre FROM artica.usuario WHERE id = $1', [id]);
  if (!u) throw new ErrorHttp(404, 'No existe ese usuario.');
  await ejecutar('DELETE FROM artica.usuario WHERE id = $1', [id]);
  await registrarActividad(req, 'admin_eliminar_usuario', 'artica.usuario', id, `Usuario «${u.nombre}» eliminado`);
  res.json({ ok: true });
});

adminRouter.get('/donaciones', async (_req, res) => {
  res.json(
    await todas(
      `SELECT d.id, d.nombre, d.correo, COALESCE(d.recurso_donado::text[], '{}') AS recursos, d.dinero_donado::float8 AS dinero,
              d.pais::text AS pais, d.estado, d.verificacion, c.titulo AS acopio, u.nombre AS usuario
       FROM personas.donador d
       LEFT JOIN zona.acopio c ON c.id_acopio = d.id_acopio_donado
       LEFT JOIN artica.usuario u ON u.id = d.usuario_id
       ORDER BY (d.verificacion = 'pendiente') DESC, d.id DESC`,
    ),
  );
});

adminRouter.patch('/donaciones/:id', async (req, res) => {
  const id = entero(req.params['id'], 'id', 1, 2147483647) as number;
  const v = cuerpo(req)['verificacion'];
  if (v !== 'pendiente' && v !== 'verificada' && v !== 'rechazada') throw new ErrorHttp(400, 'Verificación no válida.');
  const n = await ejecutar('UPDATE personas.donador SET verificacion = $2 WHERE id = $1', [id, v]);
  if (!n) throw new ErrorHttp(404, 'No existe esa donación.');
  await registrarActividad(req, 'admin_verificar_donacion', 'personas.donador', id, `verificacion=${v}`);
  res.json({ ok: true });
});
