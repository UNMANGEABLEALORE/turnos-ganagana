/**
 * config/postgres.js — Conexión a Postgres (Supabase).
 *
 * Se activa SOLO si existe DATABASE_URL (en credenciales/.env o en Environment de Render).
 * Si no está, el sistema sigue funcionando con el archivo JSON (server/data/store.json).
 *
 * Tablas:
 *   administradores  usuarios del panel (contraseña cifrada)
 *   contador         UNA fila con el número actual de turno. NUNCA se depura: así la numeración sigue al otro día.
 *   turnos           historial de turnos llamados. Se depura solo pasados 7 días.
 *   configuracion    UNA fila con los ajustes (nombre, volumen, cajas, etc.)
 *   actividad        reporte de lo que hace cada administrador
 *
 * Seguridad: todas las consultas son PARAMETRIZADAS ($1, $2…): la inyección SQL no es posible.
 * Todas las tablas tienen RLS activado y SIN políticas: la API pública de Supabase (clave "anon") no puede
 * leer ni escribir nada. Solo este servidor, que entra con el usuario "postgres", tiene acceso.
 */
let pool = null;
let cliente = null;      // 'pg' | 'pglite'

const configurado = () => !!process.env.DATABASE_URL;

const ESQUEMA = [
  `CREATE TABLE IF NOT EXISTS administradores (
     id             SERIAL PRIMARY KEY,
     usuario        VARCHAR(24)  NOT NULL,
     nombre         VARCHAR(60)  NOT NULL,
     clave_hash     VARCHAR(200) NOT NULL,
     rol            VARCHAR(40)  NOT NULL DEFAULT 'Administrador',
     saludo         VARCHAR(120) NOT NULL DEFAULT 'Tu acceso al panel está listo.',
     avatar         VARCHAR(16)  NOT NULL DEFAULT '🧑‍💼',
     principal      BOOLEAN      NOT NULL DEFAULT false,
     email          VARCHAR(120) NOT NULL DEFAULT '',
     github         VARCHAR(39)  NOT NULL DEFAULT '',
     debe_cambiar   BOOLEAN      NOT NULL DEFAULT false,
     creado_en      TIMESTAMPTZ  NOT NULL DEFAULT now(),
     actualizado_en TIMESTAMPTZ  NOT NULL DEFAULT now()
   )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_admin_usuario ON administradores (lower(usuario))`,
  `CREATE TABLE IF NOT EXISTS asesoras (
     id             SERIAL PRIMARY KEY,
     cedula_hash    VARCHAR(64)  NOT NULL,
     cedula_fin     VARCHAR(3)   NOT NULL,
     nombre         VARCHAR(60)  NOT NULL,
     clave_hash     VARCHAR(200) NOT NULL,
     estado         VARCHAR(12)  NOT NULL DEFAULT 'pendiente',
     debe_cambiar   BOOLEAN      NOT NULL DEFAULT false,
     aprobada_por   VARCHAR(60)  NOT NULL DEFAULT '',
     ultimo_ingreso TIMESTAMPTZ,
     creado_en      TIMESTAMPTZ  NOT NULL DEFAULT now(),
     actualizado_en TIMESTAMPTZ  NOT NULL DEFAULT now()
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_asesora_cedula ON asesoras (cedula_hash)`,
  `ALTER TABLE asesoras ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE asesoras ADD COLUMN IF NOT EXISTS caja_asignada INTEGER`,                         // su caja: la primera que abre (o la que le asigna el administrador)
  `ALTER TABLE asesoras ADD COLUMN IF NOT EXISTS clave_solicitada TIMESTAMPTZ`,                    // la asesora pulsó "¿Olvidaste tu clave?"
  `CREATE TABLE IF NOT EXISTS asesora_sesiones (
     token_hash VARCHAR(64) PRIMARY KEY,
     asesora_id INTEGER     NOT NULL,
     creada_en  TIMESTAMPTZ NOT NULL DEFAULT now(),
     ultimo_uso TIMESTAMPTZ NOT NULL DEFAULT now(),
     ip         VARCHAR(64) NOT NULL DEFAULT '',
     agente     VARCHAR(120) NOT NULL DEFAULT ''
  )`,
  `CREATE INDEX IF NOT EXISTS idx_asesora_sesiones_asesora ON asesora_sesiones (asesora_id)`,
  `ALTER TABLE asesora_sesiones ENABLE ROW LEVEL SECURITY`,
  `CREATE TABLE IF NOT EXISTS contador (
     id             SMALLINT PRIMARY KEY CHECK (id = 1),
     valor          INTEGER     NOT NULL DEFAULT 0,
     actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS turnos (
     id            BIGINT PRIMARY KEY,
     turno         INTEGER     NOT NULL,
     caja          INTEGER     NOT NULL,
     llamado_en    TIMESTAMPTZ NOT NULL DEFAULT now(),
     llamado_texto TEXT
   )`,
  `CREATE INDEX IF NOT EXISTS idx_turnos_llamado ON turnos (llamado_en)`,
  `CREATE TABLE IF NOT EXISTS configuracion (
     id             SMALLINT PRIMARY KEY CHECK (id = 1),
     datos          JSONB       NOT NULL,
     actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS actividad (
     id         BIGSERIAL PRIMARY KEY,
     cuando     TIMESTAMPTZ  NOT NULL DEFAULT now(),
     admin_id   INTEGER,
     usuario    VARCHAR(24),
     nombre     VARCHAR(60),
     accion     VARCHAR(60)  NOT NULL,
     detalle    TEXT         NOT NULL DEFAULT '',
     ip         VARCHAR(64)
   )`,
  `CREATE INDEX IF NOT EXISTS idx_actividad_cuando ON actividad (cuando DESC)`,
  // Novedades que reportan las asesoras (tabla nueva: no modifica nada existente)
  `CREATE TABLE IF NOT EXISTS novedades (
     id              BIGSERIAL PRIMARY KEY,
     turno           INTEGER      NOT NULL,
     turno_id        BIGINT,
     caja            INTEGER      NOT NULL,
     descripcion     TEXT         NOT NULL,
     estado          VARCHAR(20)  NOT NULL DEFAULT 'pendiente',
     creado_en       TIMESTAMPTZ  NOT NULL DEFAULT now(),
     actualizado_en  TIMESTAMPTZ  NOT NULL DEFAULT now(),
     solucion        TEXT         NOT NULL DEFAULT '',
     revisado_por    VARCHAR(24),
     resuelto_en     TIMESTAMPTZ,
     resuelto_por    VARCHAR(24),
     resuelto_nombre VARCHAR(60)
   )`,
  `CREATE INDEX IF NOT EXISTS idx_novedades_estado ON novedades (estado, caja)`,
  // Ayuda (v2.9): la novedad pasa a ser una petición de ayuda con categoría. Cambios que no borran nada y se pueden repetir.
  `ALTER TABLE novedades ALTER COLUMN turno DROP NOT NULL`,                                   // se puede pedir ayuda sin turno en atención
  `ALTER TABLE novedades ADD COLUMN IF NOT EXISTS categoria       VARCHAR(80) NOT NULL DEFAULT ''`,
  `ALTER TABLE novedades ADD COLUMN IF NOT EXISTS bloquea         BOOLEAN     NOT NULL DEFAULT true`,   // las antiguas retenían la caja
  `ALTER TABLE novedades ADD COLUMN IF NOT EXISTS atendida_por    VARCHAR(24)`,
  `ALTER TABLE novedades ADD COLUMN IF NOT EXISTS atendida_nombre VARCHAR(60)`,
  `ALTER TABLE novedades ADD COLUMN IF NOT EXISTS atendida_en     TIMESTAMPTZ`,
  `ALTER TABLE novedades ADD COLUMN IF NOT EXISTS glpi_ticket     VARCHAR(30) NOT NULL DEFAULT ''`,
  `ALTER TABLE novedades ADD COLUMN IF NOT EXISTS glpi_estado     VARCHAR(16) NOT NULL DEFAULT ''`,
  `ALTER TABLE novedades ADD COLUMN IF NOT EXISTS asesora         VARCHAR(60) NOT NULL DEFAULT ''`,   // quién pidió la ayuda
  `ALTER TABLE turnos    ADD COLUMN IF NOT EXISTS asesora         VARCHAR(60) NOT NULL DEFAULT ''`,   // quién llamó el turno
  // Chats de Telegram que reciben alertas (uno por administrador)
  `CREATE TABLE IF NOT EXISTS telegram_destinos (
     admin_id     INTEGER      PRIMARY KEY,
     chat_id      VARCHAR(32)  NOT NULL,
     nombre       VARCHAR(80),
     vinculado_en TIMESTAMPTZ  NOT NULL DEFAULT now()
   )`,
  // Seguridad por filas: sin políticas = la API pública de Supabase no puede tocar estas tablas
  `ALTER TABLE administradores ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE contador        ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE turnos          ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE configuracion   ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE actividad       ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE novedades       ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE telegram_destinos ENABLE ROW LEVEL SECURITY`
];

/** Ejecuta una consulta parametrizada. Devuelve { rows, rowCount }. */
async function consulta(texto, params = []) {
  if (!pool) throw new Error('La base de datos no está conectada.');
  const r = await pool.query(texto, params);
  return { rows: r.rows, rowCount: r.rowCount ?? r.affectedRows ?? 0 };
}

/** Abre la conexión y crea las tablas que falten. Devuelve true, o false si no hay DATABASE_URL. */
async function conectar() {
  if (!configurado()) return false;
  if (pool) return true;
  const url = process.env.DATABASE_URL;
  if (/\[YOUR|PON_AQUI|\[TU-CLAVE|<password>/i.test(url)) {
    throw new Error('DATABASE_URL todavía tiene la contraseña de ejemplo: reemplázala por la contraseña real de tu base de datos.');
  }

  if (url.startsWith('pglite:')) {
    // Solo para PRUEBAS: Postgres de laboratorio dentro de Node (no hace falta instalar nada)
    const { PGlite } = require('@electric-sql/pglite');
    pool = new PGlite(url.slice('pglite:'.length) || undefined);
    await pool.waitReady;
    cliente = 'pglite';
  } else {
    const { Pool } = require('pg');
    const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
    const ssl = local || process.env.DATABASE_SSL === 'false' ? false
      : process.env.DATABASE_SSL_CA
        ? { rejectUnauthorized: true, ca: process.env.DATABASE_SSL_CA.replace(/\\n/g, '\n') }   // verificado con el certificado de Supabase
        : { rejectUnauthorized: false };                                                         // cifrado (sin verificar el certificado)
    pool = new Pool({ connectionString: url, ssl, max: 5, connectionTimeoutMillis: 8000, idleTimeoutMillis: 30000 });
    // Sin este manejador, un corte de red en una conexión inactiva tumbaría el servidor entero
    pool.on('error', e => console.error('⚠️  Conexión con la base de datos:', e.code || e.message));
    cliente = 'pg';
  }

  // Cada cambio de tablas espera como máximo 15 s un bloqueo: antes, si la versión anterior (o el vigilante de Supabase) tenía la tabla
  // ocupada, el ALTER esperaba para siempre, el servidor nunca abría el puerto y Render cancelaba el despliegue ("no open ports").
  for (const sql of ESQUEMA) await pool.query(cliente === 'pg' ? `SET LOCAL lock_timeout = '15s'; ${sql}` : sql);
  return true;
}

const conectado = () => !!pool;

async function cerrar() {
  if (!pool) return;
  const p = pool; pool = null;
  await (cliente === 'pglite' ? p.close() : p.end()).catch(() => {});
}

module.exports = { configurado, conectar, conectado, consulta, cerrar, ESQUEMA };
