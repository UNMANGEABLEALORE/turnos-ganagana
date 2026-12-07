/**
 * models/recuperacion.model.js — Códigos para recuperar la contraseña (llegan por Telegram).
 *
 * Reglas de seguridad:
 *  - Código de 6 dígitos al azar (crypto.randomInt), de UN SOLO USO, vigente 10 minutos.
 *  - Solo se guarda la huella (SHA-256) del código, nunca el código.
 *  - Máximo 5 intentos por código: al 5.º error se anula y hay que pedir otro.
 *  - Un código nuevo por administrador cada 60 s como máximo (evita llenar el Telegram de mensajes).
 *  - Pedir un código nuevo anula el anterior.
 *
 * Se guardan en memoria: si Render se reinicia, los códigos pendientes se pierden y basta con pedir otro.
 */
const crypto = require('crypto');

const VIGENCIA_MIN = 10;
const MAX_INTENTOS = 5;
const ESPERA_REENVIO_MS = 60_000;

const pendientes = new Map();   // adminId → { huella: Buffer, expira, intentos, creado }

const huella = codigo => crypto.createHash('sha256').update(String(codigo)).digest();

/**
 * Crea un código para ese administrador.
 * Devuelve { codigo, vigenciaMin } o { codigo: null, esperaSeg } si pidió otro hace menos de 60 s.
 */
function crear(adminId, ahora = Date.now()) {
  const previo = pendientes.get(adminId);
  if (previo && previo.expira > ahora && ahora - previo.creado < ESPERA_REENVIO_MS) {
    return { codigo: null, esperaSeg: Math.ceil((ESPERA_REENVIO_MS - (ahora - previo.creado)) / 1000) };
  }
  const codigo = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  pendientes.set(adminId, { huella: huella(codigo), expira: ahora + VIGENCIA_MIN * 60_000, intentos: 0, creado: ahora });
  return { codigo, vigenciaMin: VIGENCIA_MIN };
}

/**
 * Revisa el código. Devuelve:
 *  'ok'        correcto (y queda usado: no sirve otra vez)
 *  'invalido'  no existe, venció o está mal
 *  'bloqueado' se pasó de intentos: el código quedó anulado
 */
function verificar(adminId, codigo, ahora = Date.now()) {
  const p = pendientes.get(adminId);
  if (!p) return 'invalido';
  if (p.expira < ahora) { pendientes.delete(adminId); return 'invalido'; }
  const texto = String(codigo ?? '').trim();
  // timingSafeEqual compara en tiempo constante: no se puede adivinar el código midiendo cuánto tarda
  const correcto = /^\d{6}$/.test(texto) && crypto.timingSafeEqual(p.huella, huella(texto));
  if (correcto) { pendientes.delete(adminId); return 'ok'; }
  p.intentos += 1;
  if (p.intentos >= MAX_INTENTOS) { pendientes.delete(adminId); return 'bloqueado'; }
  return 'invalido';
}

/** Anula el código pendiente (por ejemplo, si el principal le restablece la contraseña). */
const anular = adminId => pendientes.delete(adminId);

/** Solo para pruebas y diagnóstico. */
const hayPendiente = adminId => pendientes.has(adminId);

// Limpieza de códigos vencidos cada 5 minutos
setInterval(() => {
  const ahora = Date.now();
  for (const [id, p] of pendientes) if (p.expira < ahora) pendientes.delete(id);
}, 5 * 60_000).unref();

module.exports = { crear, verificar, anular, hayPendiente, VIGENCIA_MIN, MAX_INTENTOS };
