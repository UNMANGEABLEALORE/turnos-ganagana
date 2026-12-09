/**
 * controllers/auth.controller.js — Acceso de administradores.
 *  - Login usuario/contraseña + CAPTCHA (verificado en el servidor)
 *  - Login con Google (solo correos vinculados a un administrador)
 *  - Recuperación de contraseña con código por Telegram (ver recuperacion.model.js)
 *  - Sesión en cookie HttpOnly firmada
 */
const crypto  = require('crypto');
const sesion  = require('../utils/sesion');
const captcha = require('../services/captcha.service');
const oauth   = require('../services/oauth.service');
const { esComprometida } = require('../utils/clavesComprometidas');
const adminModel = require('../models/administrador.model');
const actividad  = require('../models/actividad.model');
const { getSessionSecret } = require('../models/configuracion.model');
const { adminDeCookie, iniciarSesion, cerrarSesion } = require('../middlewares/autenticacion');

const COOKIE_OAUTH = 'gg_oauth';
const aLogin = msg => '/admin?error=' + encodeURIComponent(msg);

/** GET /api/auth/config — qué opciones de acceso están disponibles. */
function configuracion(_req, res) {
  res.json({
    captchaSitekey:   captcha.SITEKEY,       // Google reCAPTCHA v2
    captchaPrueba:    captcha.MODO_PRUEBA,
    captchaRequerido: captcha.REQUERIDO,
    google: oauth.configurado(oauth.PROVEEDORES.google)
  });
}

/** GET /api/auth/me — administrador de la sesión actual. */
function yo(req, res) {
  const a = adminDeCookie(req.headers.cookie);
  if (!a) return res.status(401).json({ ok: false });
  res.json({ ok: true, admin: adminModel.publico(a) });
}

/** POST /api/auth/login */
async function login(req, res) {
  const { usuario, clave, captcha: token, consentimiento } = req.body || {};
  if (consentimiento !== true) {
    return res.status(400).json({ ok: false, error: 'Debes autorizar el tratamiento de tus datos personales.' });
  }
  if (!(await captcha.verificar(token, req.ip))) {
    return res.status(400).json({ ok: false, error: 'CAPTCHA inválido o vencido. Inténtalo de nuevo.' });
  }
  const a = adminModel.buscarPorUsuario(usuario);
  // Se ejecuta scrypt aunque el usuario no exista, para no revelar cuentas por tiempo
  const ok = sesion.checkPassword(clave, a ? a.hash : 'x:00');
  if (!a || !ok) {
    res.locals.fallo();
    if (a) await actividad.registrar(a, 'Intento de acceso fallido', 'Contraseña incorrecta', req.ip);
    return res.status(401).json({ ok: false, error: 'Usuario o contraseña incorrectos.' });
  }
  // Contraseña correcta pero PUBLICADA: no se deja entrar y la cuenta se bloquea al instante
  if (esComprometida(clave)) {
    await adminModel.actualizar(a.id, { hash: sesion.hashPassword(crypto.randomBytes(32).toString('base64url')), debeCambiar: true });
    require('../services/tiempoReal.service').cerrarSesionesDeAdmin(a.id);
    await actividad.registrar(a, 'Cuenta bloqueada por seguridad', 'Se usó una contraseña que quedó publicada', req.ip);
    console.warn(`🔐 Seguridad: se intentó entrar a "${a.usuario}" con una contraseña publicada; la cuenta quedó bloqueada.`);
    return res.status(403).json({ ok: false, error: 'Esa contraseña quedó publicada y se bloqueó por seguridad. ' +
      'Entra con Google o usa "¿Olvidaste tu contraseña?", y luego pon una contraseña nueva.' });
  }
  res.locals.exito();
  iniciarSesion(req, res, a, 'clave');
  await actividad.registrar(a, 'Inicio de sesión', 'Con usuario y contraseña', req.ip);
  res.json({ ok: true, admin: adminModel.publico(a) });
}

/** POST /api/auth/logout */
async function logout(req, res) {
  const quien = adminDeCookie(req.headers.cookie);
  if (quien) await actividad.registrar(quien, 'Cierre de sesión', '', req.ip);
  cerrarSesion(req, res);
  res.json({ ok: true });
}

/** GET /api/auth/oauth/:prov — paso 1: redirige a Google. */
function oauthInicio(req, res) {
  const nombre = req.params.prov;
  const p = oauth.proveedor(nombre);
  if (!oauth.configurado(p)) return res.redirect(aLogin('Proveedor no configurado'));
  if (req.query.consent !== '1') return res.redirect(aLogin('Debes autorizar el tratamiento de datos personales'));

  const state = crypto.randomBytes(24).toString('hex');
  sesion.setCookie(req, res, COOKIE_OAUTH, sesion.firmar({ t: 'oauth', state }, getSessionSecret(), 600), { maxAgeSec: 600 });
  const url = new URL(p.auth);
  url.search = new URLSearchParams({
    client_id: p.id, redirect_uri: oauth.urlCallback(req, nombre),
    response_type: 'code', scope: p.scope, state, prompt: 'select_account'
  }).toString();
  res.redirect(url.toString());
}

/** GET /api/auth/oauth/:prov/callback — paso 2. */
async function oauthCallback(req, res) {
  const nombre = req.params.prov, p = oauth.proveedor(nombre);
  try {
    if (!oauth.configurado(p)) return res.redirect(aLogin('Proveedor no configurado'));
    // La persona pulsó "Cancelar" en Google (o Google no la dejó seguir)
    if (req.query.error) {
      sesion.clearCookie(req, res, COOKIE_OAUTH);
      return res.redirect(aLogin(req.query.error === 'access_denied'
        ? 'Cancelaste el acceso con Google. Puedes entrar con tu usuario y contraseña.'
        : 'Google no permitió el acceso. Entra con tu usuario y contraseña.'));
    }
    const c = sesion.verificar(sesion.parseCookies(req.headers.cookie)[COOKIE_OAUTH], getSessionSecret());
    if (!c || c.state !== req.query.state || !req.query.code) return res.redirect(aLogin('Solicitud de acceso inválida'));
    sesion.clearCookie(req, res, COOKIE_OAUTH);

    const token = await oauth.canjearCodigo(req, nombre, req.query.code);
    if (!token) return res.redirect(aLogin('No se pudo validar la cuenta'));
    const datos = await oauth.perfil(nombre, token);
    if (!datos.email) return res.redirect(aLogin('Tu correo de Google no está verificado. Entra con tu usuario y contraseña.'));
    const admin = oauth.buscarAdmin(nombre, datos);
    if (!admin) {
      return res.redirect(aLogin(`El correo ${datos.email} no está vinculado a ningún administrador. ` +
        'Entra con tu usuario y contraseña y vincúlalo en "Mi cuenta → Correo de Google".'));
    }
    iniciarSesion(req, res, admin, nombre);
    await actividad.registrar(admin, 'Inicio de sesión', 'Con Google', req.ip);
    res.redirect('/admin');
  } catch (e) {
    console.error('Error OAuth:', e.message);
    res.redirect(aLogin('Error al iniciar sesión con Google'));
  }
}

module.exports = { configuracion, yo, login, logout, oauthInicio, oauthCallback };
