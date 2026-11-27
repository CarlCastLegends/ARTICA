-- ARTICA · usuarios, sesión y autorización (esquema «artica»).
-- Se ejecuta DESPUÉS de 01_webapp.sql y 02_extensiones.sql. Es idempotente: se puede repetir sin duplicar ni borrar datos.

CREATE EXTENSION IF NOT EXISTS pgcrypto;   -- contraseñas con bcrypt (crypt / gen_salt)
CREATE SCHEMA IF NOT EXISTS artica;

-- ---------- Tipos ----------
DO $$ BEGIN
  CREATE TYPE artica.pais_enum AS ENUM (
    'Afganistán',
    'Albania',
    'Alemania',
    'Andorra',
    'Angola',
    'Antigua y Barbuda',
    'Arabia Saudita',
    'Argelia',
    'Argentina',
    'Armenia',
    'Australia',
    'Austria',
    'Azerbaiyán',
    'Bahamas',
    'Bangladés',
    'Barbados',
    'Baréin',
    'Bélgica',
    'Belice',
    'Benín',
    'Bielorrusia',
    'Bolivia',
    'Bosnia y Herzegovina',
    'Botsuana',
    'Brasil',
    'Brunéi',
    'Bulgaria',
    'Burkina Faso',
    'Burundi',
    'Bután',
    'Cabo Verde',
    'Camboya',
    'Camerún',
    'Canadá',
    'Catar',
    'Chad',
    'Chile',
    'China',
    'Chipre',
    'Ciudad del Vaticano',
    'Colombia',
    'Comoras',
    'Corea del Norte',
    'Corea del Sur',
    'Costa de Marfil',
    'Costa Rica',
    'Croacia',
    'Cuba',
    'Dinamarca',
    'Dominica',
    'Ecuador',
    'Egipto',
    'El Salvador',
    'Emiratos Árabes Unidos',
    'Eritrea',
    'Eslovaquia',
    'Eslovenia',
    'España',
    'Estados Unidos',
    'Estonia',
    'Esuatini',
    'Etiopía',
    'Filipinas',
    'Finlandia',
    'Fiyi',
    'Francia',
    'Gabón',
    'Gambia',
    'Georgia',
    'Ghana',
    'Granada',
    'Grecia',
    'Guatemala',
    'Guinea',
    'Guinea Ecuatorial',
    'Guinea-Bisáu',
    'Guyana',
    'Haití',
    'Honduras',
    'Hungría',
    'India',
    'Indonesia',
    'Irak',
    'Irán',
    'Irlanda',
    'Islandia',
    'Islas Marshall',
    'Islas Salomón',
    'Israel',
    'Italia',
    'Jamaica',
    'Japón',
    'Jordania',
    'Kazajistán',
    'Kenia',
    'Kirguistán',
    'Kiribati',
    'Kosovo',
    'Kuwait',
    'Laos',
    'Lesoto',
    'Letonia',
    'Líbano',
    'Liberia',
    'Libia',
    'Liechtenstein',
    'Lituania',
    'Luxemburgo',
    'Macedonia del Norte',
    'Madagascar',
    'Malasia',
    'Malaui',
    'Maldivas',
    'Malí',
    'Malta',
    'Marruecos',
    'Mauricio',
    'Mauritania',
    'México',
    'Micronesia',
    'Moldavia',
    'Mónaco',
    'Mongolia',
    'Montenegro',
    'Mozambique',
    'Myanmar',
    'Namibia',
    'Nauru',
    'Nepal',
    'Nicaragua',
    'Níger',
    'Nigeria',
    'Noruega',
    'Nueva Zelanda',
    'Omán',
    'Países Bajos',
    'Pakistán',
    'Palaos',
    'Palestina',
    'Panamá',
    'Papúa Nueva Guinea',
    'Paraguay',
    'Perú',
    'Polonia',
    'Portugal',
    'Reino Unido',
    'República Centroafricana',
    'República Checa',
    'República del Congo',
    'República Democrática del Congo',
    'República Dominicana',
    'Ruanda',
    'Rumanía',
    'Rusia',
    'Samoa',
    'San Cristóbal y Nieves',
    'San Marino',
    'San Vicente y las Granadinas',
    'Santa Lucía',
    'Santo Tomé y Príncipe',
    'Senegal',
    'Serbia',
    'Seychelles',
    'Sierra Leona',
    'Singapur',
    'Siria',
    'Somalia',
    'Sri Lanka',
    'Sudáfrica',
    'Sudán',
    'Sudán del Sur',
    'Suecia',
    'Suiza',
    'Surinam',
    'Tailandia',
    'Taiwán',
    'Tanzania',
    'Tayikistán',
    'Timor Oriental',
    'Togo',
    'Tonga',
    'Trinidad y Tobago',
    'Túnez',
    'Turkmenistán',
    'Turquía',
    'Tuvalu',
    'Ucrania',
    'Uganda',
    'Uruguay',
    'Uzbekistán',
    'Vanuatu',
    'Venezuela',
    'Vietnam',
    'Yemen',
    'Yibuti',
    'Zambia',
    'Zimbabue'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE artica.rol_enum AS ENUM (
    'administrador',   -- gestiona usuarios, permisos y verifica donaciones (el usuario con id 1)
    'coordinador',     -- coordina zonas de acopio y la respuesta en terreno
    'logistica',       -- planifica y registra despachos
    'conductor',       -- transporta insumos
    'voluntario',      -- apoyo operativo en acopios
    'socorrista',      -- personal de rescate y atención en zonas afectadas
    'donante',         -- persona o institución que dona
    'observador'       -- consulta la información
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE artica.estado_usuario_enum AS ENUM ('pendiente', 'activo', 'rechazado', 'suspendido');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ---------- Tabla artica.usuario ----------
-- «password» guarda el hash bcrypt (60 caracteres), nunca la clave en texto plano.
-- La clave en sí se limita a 8-20 caracteres al registrarla.
CREATE TABLE IF NOT EXISTS artica.usuario (
  id                     SERIAL PRIMARY KEY,
  nombre                 VARCHAR(30) NOT NULL,
  nombre_completo        VARCHAR(90) NOT NULL,
  cedula                 VARCHAR(10) NOT NULL,
  telefono               VARCHAR(15) NOT NULL,
  pais                   artica.pais_enum NOT NULL,
  rol                    artica.rol_enum NOT NULL DEFAULT 'voluntario',
  password               VARCHAR(60) NOT NULL,
  correo                 VARCHAR(100) NOT NULL,
  -- Control de acceso:
  estado                 artica.estado_usuario_enum NOT NULL DEFAULT 'pendiente',  -- el usuario 1 autoriza los registros
  puede_editar           BOOLEAN NOT NULL DEFAULT FALSE,                          -- el usuario 1 autoriza quién puede hacer cambios
  eliminacion_solicitada BOOLEAN NOT NULL DEFAULT FALSE,
  recuperacion_pendiente BOOLEAN NOT NULL DEFAULT FALSE,
  intentos_fallidos      INTEGER NOT NULL DEFAULT 0,
  bloqueado_hasta        TIMESTAMPTZ,
  fecha_registro         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS usuario_nombre_uq ON artica.usuario (lower(nombre));
CREATE UNIQUE INDEX IF NOT EXISTS usuario_correo_uq ON artica.usuario (lower(correo));
CREATE UNIQUE INDEX IF NOT EXISTS usuario_cedula_uq ON artica.usuario (cedula);

-- Códigos de recuperación de contraseña (por correo o teléfono). Se guardan cifrados y vencen.
CREATE TABLE IF NOT EXISTS artica.recuperacion (
  id          SERIAL PRIMARY KEY,
  usuario_id  INTEGER NOT NULL REFERENCES artica.usuario(id) ON DELETE CASCADE,
  canal       VARCHAR(10) NOT NULL CHECK (canal IN ('correo', 'telefono')),
  codigo_hash VARCHAR(60) NOT NULL,
  expira      TIMESTAMPTZ NOT NULL,
  intentos    INTEGER NOT NULL DEFAULT 0,
  usado       BOOLEAN NOT NULL DEFAULT FALSE,
  creado      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Historial de contribuciones y modificaciones de cada usuario.
CREATE TABLE IF NOT EXISTS artica.actividad (
  id          BIGSERIAL PRIMARY KEY,
  usuario_id  INTEGER REFERENCES artica.usuario(id) ON DELETE SET NULL,
  accion      VARCHAR(40) NOT NULL,
  tabla       VARCHAR(60),
  registro_id INTEGER,
  detalle     VARCHAR(300),
  fecha       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS actividad_usuario_idx ON artica.actividad (usuario_id, fecha DESC);

-- ---------- usuario_id en las tablas donde se registra información ----------
ALTER TABLE zona.afectado        ADD COLUMN IF NOT EXISTS usuario_id INTEGER REFERENCES artica.usuario(id) ON DELETE SET NULL;
ALTER TABLE zona.acopio          ADD COLUMN IF NOT EXISTS usuario_id INTEGER REFERENCES artica.usuario(id) ON DELETE SET NULL;
ALTER TABLE zona.voluntario      ADD COLUMN IF NOT EXISTS usuario_id INTEGER REFERENCES artica.usuario(id) ON DELETE SET NULL;
ALTER TABLE personas.registrados ADD COLUMN IF NOT EXISTS usuario_id INTEGER REFERENCES artica.usuario(id) ON DELETE SET NULL;
ALTER TABLE personas.donador     ADD COLUMN IF NOT EXISTS usuario_id INTEGER REFERENCES artica.usuario(id) ON DELETE SET NULL;
ALTER TABLE entrega.entrega      ADD COLUMN IF NOT EXISTS usuario_id INTEGER REFERENCES artica.usuario(id) ON DELETE SET NULL;

-- Verificación de donaciones por el administrador (usuario 1).
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = 'personas' AND table_name = 'donador' AND column_name = 'verificacion') THEN
    ALTER TABLE personas.donador
      ADD COLUMN verificacion VARCHAR(10) NOT NULL DEFAULT 'pendiente'
      CHECK (verificacion IN ('pendiente', 'verificada', 'rechazada'));
    -- Las donaciones que ya estaban «activas» se consideran verificadas.
    UPDATE personas.donador SET verificacion = 'verificada' WHERE estado = 'activo';
  END IF;
END $$;

-- ---------- Usuario por defecto (id 1) para probar el ingreso ----------
-- Nombre de usuario: admin   ·   Contraseña: Artica#2026   (cámbiala al ingresar por primera vez)
INSERT INTO artica.usuario (id, nombre, nombre_completo, cedula, telefono, pais, rol, password, correo, estado, puede_editar)
VALUES (1, 'admin', 'Administrador ARTICA', 'V-00000001', '+580000000000', 'Venezuela', 'administrador',
        crypt('Artica#2026', gen_salt('bf', 10)), 'admin@artica.example', 'activo', TRUE)
ON CONFLICT (id) DO NOTHING;
SELECT setval(pg_get_serial_sequence('artica.usuario', 'id'), GREATEST((SELECT max(id) FROM artica.usuario), 1));
