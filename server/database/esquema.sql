-- ═══════════════════════════════════════════════════════════════════════════
--  Base de datos del turnero GanaGana (Supabase / Postgres)
--  El servidor crea estas tablas SOLO al arrancar. Este archivo es para verlas o,
--  si prefieres, pegarlas en Supabase → SQL Editor → Run.
--  RLS activado y sin políticas: la API pública de Supabase no puede leer nada.
-- ═══════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS administradores (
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
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_admin_usuario ON administradores (lower(usuario));
CREATE TABLE IF NOT EXISTS asesoras (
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
  );
CREATE UNIQUE INDEX IF NOT EXISTS uq_asesora_cedula ON asesoras (cedula_hash);
ALTER TABLE asesoras ENABLE ROW LEVEL SECURITY;
ALTER TABLE asesoras ADD COLUMN IF NOT EXISTS clave_solicitada TIMESTAMPTZ;
ALTER TABLE asesoras ADD COLUMN IF NOT EXISTS caja_asignada INTEGER;
CREATE TABLE IF NOT EXISTS asesora_sesiones (
  token_hash VARCHAR(64) PRIMARY KEY,
  asesora_id INTEGER      NOT NULL,
  creada_en  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  ultimo_uso TIMESTAMPTZ  NOT NULL DEFAULT now(),
  ip         VARCHAR(64)  NOT NULL DEFAULT '',
  agente     VARCHAR(120) NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_asesora_sesiones_asesora ON asesora_sesiones (asesora_id);
ALTER TABLE asesora_sesiones ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS contador (
id             SMALLINT PRIMARY KEY CHECK (id = 1),
valor          INTEGER     NOT NULL DEFAULT 0,
actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS turnos (
id            BIGINT PRIMARY KEY,
turno         INTEGER     NOT NULL,
caja          INTEGER     NOT NULL,
llamado_en    TIMESTAMPTZ NOT NULL DEFAULT now(),
llamado_texto TEXT
);

CREATE INDEX IF NOT EXISTS idx_turnos_llamado ON turnos (llamado_en);

CREATE TABLE IF NOT EXISTS configuracion (
id             SMALLINT PRIMARY KEY CHECK (id = 1),
datos          JSONB       NOT NULL,
actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS actividad (
id         BIGSERIAL PRIMARY KEY,
cuando     TIMESTAMPTZ  NOT NULL DEFAULT now(),
admin_id   INTEGER,
usuario    VARCHAR(24),
nombre     VARCHAR(60),
accion     VARCHAR(60)  NOT NULL,
detalle    TEXT         NOT NULL DEFAULT '',
ip         VARCHAR(64)
);

CREATE INDEX IF NOT EXISTS idx_actividad_cuando ON actividad (cuando DESC);

ALTER TABLE administradores ENABLE ROW LEVEL SECURITY;

ALTER TABLE contador        ENABLE ROW LEVEL SECURITY;

ALTER TABLE turnos          ENABLE ROW LEVEL SECURITY;

ALTER TABLE configuracion   ENABLE ROW LEVEL SECURITY;

ALTER TABLE actividad       ENABLE ROW LEVEL SECURITY;

-- Novedades que reportan las asesoras sobre un turno (el servidor la crea sola al arrancar)
CREATE TABLE IF NOT EXISTS novedades (
id              BIGSERIAL PRIMARY KEY,
turno           INTEGER      NOT NULL,
turno_id        BIGINT,
caja            INTEGER      NOT NULL,
descripcion     TEXT         NOT NULL,
estado          VARCHAR(20)  NOT NULL DEFAULT 'pendiente',   -- pendiente | en_revision | solucionado | liberado
creado_en       TIMESTAMPTZ  NOT NULL DEFAULT now(),
actualizado_en  TIMESTAMPTZ  NOT NULL DEFAULT now(),
solucion        TEXT         NOT NULL DEFAULT '',
revisado_por    VARCHAR(24),
resuelto_en     TIMESTAMPTZ,
resuelto_por    VARCHAR(24),
resuelto_nombre VARCHAR(60)
);

CREATE INDEX IF NOT EXISTS idx_novedades_estado ON novedades (estado, caja);

-- Ayuda (v2.9): la novedad pasa a ser una petición de ayuda con categoría (el servidor aplica esto solo; es seguro repetirlo)
ALTER TABLE novedades ALTER COLUMN turno DROP NOT NULL;
ALTER TABLE novedades ADD COLUMN IF NOT EXISTS categoria       VARCHAR(80) NOT NULL DEFAULT '';
ALTER TABLE novedades ADD COLUMN IF NOT EXISTS bloquea         BOOLEAN     NOT NULL DEFAULT true;
ALTER TABLE novedades ADD COLUMN IF NOT EXISTS atendida_por    VARCHAR(24);
ALTER TABLE novedades ADD COLUMN IF NOT EXISTS atendida_nombre VARCHAR(60);
ALTER TABLE novedades ADD COLUMN IF NOT EXISTS atendida_en     TIMESTAMPTZ;
ALTER TABLE novedades ADD COLUMN IF NOT EXISTS glpi_ticket     VARCHAR(30) NOT NULL DEFAULT '';
ALTER TABLE novedades ADD COLUMN IF NOT EXISTS glpi_estado     VARCHAR(16) NOT NULL DEFAULT '';
ALTER TABLE novedades ADD COLUMN IF NOT EXISTS asesora         VARCHAR(60) NOT NULL DEFAULT '';
ALTER TABLE turnos    ADD COLUMN IF NOT EXISTS asesora         VARCHAR(60) NOT NULL DEFAULT '';

ALTER TABLE novedades       ENABLE ROW LEVEL SECURITY;

-- Chats de Telegram que reciben las alertas de novedades (uno por administrador)
CREATE TABLE IF NOT EXISTS telegram_destinos (
admin_id     INTEGER      PRIMARY KEY,
chat_id      VARCHAR(32)  NOT NULL,
nombre       VARCHAR(80),
vinculado_en TIMESTAMPTZ  NOT NULL DEFAULT now()
);

ALTER TABLE telegram_destinos ENABLE ROW LEVEL SECURITY;

-- Ver lo guardado:
-- SELECT valor FROM contador;                         -- número actual (nunca se depura)
-- SELECT count(*) FROM turnos;                        -- historial (se depura a los 7 días)
-- SELECT usuario, nombre, rol FROM administradores;
