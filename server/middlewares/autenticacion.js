/**
 * middlewares/autenticacion.js — Sesión del administrador (cookie HttpOnly firmada).
 */
const crypto = require('crypto');
const sesion = require('../utils/sesion');
const { getSessionSecret } = require('../models/configuracion.model');
const adminModel = require('../models/administrador.model');

const COOKIE_SESION = 'gg_sid';
const SESION_SEG    = 8 * 60 * 60;   // 8 horas
/** Huella corta de la contraseña: si la contraseña cambia, las sesiones abiertas con la anterior dejan de valer. */
const huellaClave = hash => crypto.createHash('sha256').update(String(hash || '')).digest('base64url').slice(0, 16);

// Sesiones cerradas con "Salir": aunque alguien haya copiado la cookie, deja de servir al instante.
// Se guarda solo la huella del token hasta que vence (8 h). Si Render se reinicia la lista se vacía.
const cerradas = new Map();   // huella del token → vence (ms)
const huellaToken = tok => crypto.createHash('sha256').update(String(tok)).digest('base64url');
setInterval(() => { const ahora = Date.now(); for (const [h, vence] of cerradas) if (vence < ahora) cerradas.delete(h); }, 10 * 60_000).unref();

/** Devuelve el administrador de una cabecera Cookie, o null si no hay sesión válida. */
function adminDeCookie(cookieHeader) {
  const tok  = sesion.parseCookies(cookieHeader)[COOKIE_SESION];
  const data = sesion.verificar(tok, getSessionSecret());
  if (!data || data.t !== 'sesion') return null;
  if (cerradas.has(huellaToken(tok))) return null;
  const a = adminModel.buscarPorId(data.id);
  return a && data.v === huellaClave(a.hash) ? a : null;
}

function iniciarSesion(req, res, admin, via) {
  const tok = sesion.firmar({ t: 'sesion', id: admin.id, via, v: huellaClave(admin.hash) }, getSessionSecret(), SESION_SEG);
  sesion.setCookie(req, res, COOKIE_SESION, tok, { maxAgeSec: SESION_SEG });
}

function cerrarSesion(req, res) {
  const tok = sesion.parseCookies(req.headers.cookie)[COOKIE_SESION];
  if (tok && sesion.verificar(tok, getSessionSecret())) cerradas.set(huellaToken(tok), Date.now() + SESION_SEG * 1000);
  sesion.clearCookie(req, res, COOKIE_SESION);
}

/** Middleware: exige un administrador con sesión; si no, responde 401. */
function requireAdmin(req, res, next) {
  const a = adminDeCookie(req.headers.cookie);
  if (!a) return res.status(401).json({ ok: false, error: 'Sesión no válida' });
  req.admin = a;
  next();
}

module.exports = { adminDeCookie, iniciarSesion, cerrarSesion, requireAdmin };
