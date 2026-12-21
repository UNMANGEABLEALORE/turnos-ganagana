/**
 * middlewares/sesionAsesora.js — Sesión de la asesora (cookie HttpOnly con un código al azar; la sesión vive en la base de datos).
 * La sesión NO vence por hora ni al cambiar de turno: se queda abierta (aunque cierre el navegador o se apague el equipo)
 * hasta que la asesora pulse "Salir", cambie su clave, la administración la desactive o pasen 180 días sin usarla.
 */
const sesion = require('../utils/sesion');
const asesoraModel = require('../models/asesora.model');
const COOKIE_ASESORA = 'gg_as';
const COOKIE_SEG = 400 * 24 * 3600;   // 400 días: el máximo que aceptan los navegadores
const codigoDe = cookieHeader => sesion.parseCookies(cookieHeader)[COOKIE_ASESORA];
/** { asesora, huella } de una cabecera Cookie, o null. */
const sesionDeCookie = cookieHeader => asesoraModel.sesionDeToken(codigoDe(cookieHeader));
const asesoraDeCookie = cookieHeader => sesionDeCookie(cookieHeader)?.asesora ?? null;
async function iniciarSesion(req, res, asesora) {
  const token = await asesoraModel.crearSesion(asesora.id, { ip: req.ip, agente: req.headers['user-agent'] || '' });
  sesion.setCookie(req, res, COOKIE_ASESORA, token, { maxAgeSec: COOKIE_SEG });
}
async function cerrarSesion(req, res) {
  await asesoraModel.cerrarSesionToken(codigoDe(req.headers.cookie));
  sesion.clearCookie(req, res, COOKIE_ASESORA);
}
function requireAsesora(req, res, next) {
  const s = sesionDeCookie(req.headers.cookie);
  if (!s) return res.status(401).json({ ok: false, error: 'Inicia sesión para continuar.' });
  req.asesora = s.asesora; req.sesionHuella = s.huella;
  next();
}
module.exports = { COOKIE_ASESORA, sesionDeCookie, asesoraDeCookie, iniciarSesion, cerrarSesion, requireAsesora };
