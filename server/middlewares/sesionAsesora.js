/**
 * middlewares/sesionAsesora.js — Sesión de la asesora (cookie HttpOnly firmada, distinta a la del administrador).
 * La sesión vence en el próximo CAMBIO DE TURNO (HORA_CAMBIO_TURNO, por defecto 14:00 hora de Colombia): la asesora que
 * sale no deja la caja abierta para la que llega. Máximo 16 h.
 */
const crypto = require('crypto');
const sesion = require('../utils/sesion');
const { getSessionSecret } = require('../models/configuracion.model');
const asesoraModel = require('../models/asesora.model');
const COOKIE_ASESORA = 'gg_as';
const MAX_SEG = 16 * 60 * 60;
const huellaClave = hash => crypto.createHash('sha256').update(String(hash || '')).digest('base64url').slice(0, 16);
const huellaToken = tok => crypto.createHash('sha256').update(String(tok)).digest('base64url');
const cerradas = new Map();   // sesiones cerradas con "Salir" → vence (ms)
setInterval(() => { const t = Date.now(); for (const [h, v] of cerradas) if (v < t) cerradas.delete(h); }, 10 * 60_000).unref();
/** Segundos que faltan para el próximo cambio de turno (Colombia es UTC-5 todo el año, sin horario de verano). */
function segundosHastaCambio(ahora = Date.now()) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(process.env.HORA_CAMBIO_TURNO || '14:00');
  const h = m ? Math.min(23, +m[1]) : 14, mi = m ? Math.min(59, +m[2]) : 0;
  const bogota = new Date(ahora - 5 * 3600_000);
  let objetivo = Date.UTC(bogota.getUTCFullYear(), bogota.getUTCMonth(), bogota.getUTCDate(), h, mi) + 5 * 3600_000;
  if (objetivo <= ahora + 60_000) objetivo += 24 * 3600_000;   // si falta menos de 1 min, vale hasta el cambio siguiente
  return Math.min(MAX_SEG, Math.floor((objetivo - ahora) / 1000));
}
/** Devuelve { asesora, exp } de una cabecera Cookie (asesora ACTIVA y sesión vigente), o null. */
function sesionDeCookie(cookieHeader) {
  const tok  = sesion.parseCookies(cookieHeader)[COOKIE_ASESORA];
  const data = sesion.verificar(tok, getSessionSecret());
  if (!data || data.t !== 'asesora') return null;
  if (cerradas.has(huellaToken(tok))) return null;
  const a = asesoraModel.buscarPorId(data.id);
  return a && a.estado === 'activa' && data.v === huellaClave(a.hash) ? { asesora: a, exp: data.exp } : null;
}
const asesoraDeCookie = cookieHeader => sesionDeCookie(cookieHeader)?.asesora ?? null;
function iniciarSesion(req, res, asesora) {
  const seg = segundosHastaCambio();
  const tok = sesion.firmar({ t: 'asesora', id: asesora.id, v: huellaClave(asesora.hash) }, getSessionSecret(), seg);
  sesion.setCookie(req, res, COOKIE_ASESORA, tok, { maxAgeSec: seg });
  return seg;
}
function cerrarSesion(req, res) {
  const tok = sesion.parseCookies(req.headers.cookie)[COOKIE_ASESORA];
  if (tok && sesion.verificar(tok, getSessionSecret())) cerradas.set(huellaToken(tok), Date.now() + MAX_SEG * 1000);
  sesion.clearCookie(req, res, COOKIE_ASESORA);
}
function requireAsesora(req, res, next) {
  const a = asesoraDeCookie(req.headers.cookie);
  if (!a) return res.status(401).json({ ok: false, error: 'Inicia sesión para continuar.' });
  req.asesora = a;
  next();
}
module.exports = { COOKIE_ASESORA, sesionDeCookie, asesoraDeCookie, iniciarSesion, cerrarSesion, requireAsesora, segundosHastaCambio };
