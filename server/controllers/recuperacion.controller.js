/**
 * controllers/recuperacion.controller.js — "¿Olvidaste tu contraseña?"
 *
 *  A) Por Telegram (sin sesión):
 *     1. POST /api/auth/recuperar/solicitar  { usuario, captcha }       → llega un código de 6 dígitos al Telegram
 *     2. POST /api/auth/recuperar/confirmar  { usuario, codigo, nueva } → cambia la contraseña
 *  C) Por el administrador principal (con sesión):
 *     POST /api/auth/admins/:id/restablecer → crea una contraseña TEMPORAL que se debe cambiar al entrar
 *
 * La respuesta del paso 1 es SIEMPRE la misma, exista o no el usuario: así nadie puede averiguar qué usuarios hay.
 * Al cambiar la contraseña se cierran todas las sesiones abiertas de ese administrador.
 */
const crypto = require('crypto');
const sesion = require('../utils/sesion');
const v = require('../utils/validaciones');
const captcha = require('../services/captcha.service');
const adminModel = require('../models/administrador.model');
const recuperacion = require('../models/recuperacion.model');
const telegramModel = require('../models/telegram.model');
const actividad = require('../models/actividad.model');
const tiempoReal = require('../services/tiempoReal.service');

const MENSAJE_SOLICITUD = 'Si el usuario existe y tiene Telegram vinculado, te llegó un código de 6 dígitos (vale 10 minutos). ' +
  'Si no te llega, pide al administrador principal que te restablezca la contraseña.';
const CODIGO_INVALIDO = 'Código inválido o vencido.';

const error = (res, status, msg) => res.status(status).json({ ok: false, error: msg });
const telegram = () => require('../services/telegram.service');   // perezoso: evita dependencias circulares

/** Deja la contraseña nueva, anula códigos pendientes y saca a todas las sesiones abiertas. */
async function aplicarClave(admin, clave, { temporal }) {
  const a = await adminModel.actualizar(admin.id, { hash: sesion.hashPassword(clave), debeCambiar: temporal });
  recuperacion.anular(admin.id);
  tiempoReal.cerrarSesionesDeAdmin(admin.id);
  return a;
}

/** Aviso al Telegram del dueño de la cuenta (si lo tiene vinculado). No bloquea la respuesta. */
function avisarDueno(adminId, html) {
  const d = telegramModel.deAdmin(adminId);
  if (d && telegram().activo()) telegram().enviar(adminId, d.chatId, html).catch(() => {});
}

/** POST /api/auth/recuperar/solicitar */
async function solicitar(req, res) {
  const { usuario, captcha: token } = req.body || {};
  if (typeof usuario !== 'string' || !usuario.trim() || usuario.length > 24) return error(res, 400, 'Escribe tu usuario.');
  if (!(await captcha.verificar(token, req.ip))) return error(res, 400, 'CAPTCHA inválido o vencido. Inténtalo de nuevo.');

  res.locals.fallo();   // cada solicitud cuenta: máximo 5 por minuto desde la misma IP
  const admin = adminModel.buscarPorUsuario(usuario.trim());
  const destino = admin && telegramModel.deAdmin(admin.id);
  if (admin && destino && telegram().activo()) {
    const { codigo, vigenciaMin } = recuperacion.crear(admin.id);
    if (codigo) {
      // Sin "await": el tiempo de respuesta no delata si el usuario existe
      telegram().enviar(admin.id, destino.chatId,
        `🔐 <b>Código para recuperar tu contraseña</b>\n\n<code>${codigo}</code>\n\n` +
        `Vale ${vigenciaMin} minutos y sirve una sola vez.\n` +
        '⚠️ Si no lo pediste tú, ignora este mensaje y avisa al administrador principal.').catch(() => {});
      await actividad.registrar(admin, 'Pidió recuperar su contraseña', 'Código enviado por Telegram', req.ip);
    }
  } else if (admin) {
    await actividad.registrar(admin, 'Pidió recuperar su contraseña', 'Sin Telegram vinculado: no se envió código', req.ip);
  }
  res.json({ ok: true, mensaje: MENSAJE_SOLICITUD });
}

/** POST /api/auth/recuperar/confirmar */
async function confirmar(req, res) {
  const { usuario, codigo, nueva } = req.body || {};
  // Primero la contraseña nueva: si no sirve, el código NO se gasta
  const problema = v.validarClave(nueva, 'La nueva contraseña');
  if (problema) return error(res, 400, problema);

  const admin = typeof usuario === 'string' ? adminModel.buscarPorUsuario(usuario.trim()) : null;
  const resultado = admin ? recuperacion.verificar(admin.id, codigo) : 'invalido';
  if (resultado !== 'ok') {
    res.locals.fallo();
    if (admin) await actividad.registrar(admin, 'Recuperación de contraseña fallida', resultado === 'bloqueado' ? 'Demasiados intentos: código anulado' : 'Código incorrecto', req.ip);
    return error(res, 400, resultado === 'bloqueado' ? 'Demasiados intentos: el código quedó anulado. Pide uno nuevo.' : CODIGO_INVALIDO);
  }
  try {
    await aplicarClave(admin, nueva, { temporal: false });
  } catch (e) {
    console.error('Error guardando la contraseña recuperada:', e.code || e.message);
    return error(res, 503, 'No se pudo guardar: la base de datos no respondió. Pide un código nuevo en unos segundos.');
  }
  res.locals.exito();
  await actividad.registrar(admin, 'Recuperó su contraseña', 'Con código de Telegram', req.ip);
  avisarDueno(admin.id, '✅ <b>Tu contraseña del turnero se cambió.</b>\nSi no fuiste tú, avisa ya al administrador principal.');
  res.json({ ok: true, mensaje: 'Listo: tu contraseña fue cambiada. Ya puedes entrar con la nueva.' });
}

/** Contraseña temporal de 12 caracteres, sin letras confusas (0/O, 1/l/I), con letras y números. */
function claveTemporal() {
  const letras = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ', numeros = '23456789', todos = letras + numeros;
  const c = [letras[crypto.randomInt(letras.length)], numeros[crypto.randomInt(numeros.length)]];
  while (c.length < 12) c.push(todos[crypto.randomInt(todos.length)]);
  for (let i = c.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [c[i], c[j]] = [c[j], c[i]]; }
  return c.join('');
}

/** POST /api/auth/admins/:id/restablecer — solo el principal, y no sobre sí mismo ni sobre otro principal. */
async function restablecer(req, res) {
  if (!req.admin.principal) return error(res, 403, 'Solo el administrador principal puede restablecer contraseñas.');
  const id = parseInt(req.params.id, 10);
  const obj = Number.isInteger(id) ? adminModel.buscarPorId(id) : null;
  if (!obj) return error(res, 404, 'Ese administrador no existe.');
  if (obj.id === req.admin.id || obj.principal) return error(res, 400, 'Tu propia contraseña se cambia en "Mi cuenta".');
  const temporal = claveTemporal();
  try {
    await aplicarClave(obj, temporal, { temporal: true });
  } catch (e) {
    console.error('Error restableciendo contraseña:', e.code || e.message);
    return error(res, 503, 'No se pudo guardar: la base de datos no respondió. Inténtalo de nuevo.');
  }
  await actividad.registrar(req.admin, 'Restableció una contraseña', `${obj.nombre} (usuario ${obj.usuario})`, req.ip);
  avisarDueno(obj.id, '🔐 <b>El administrador principal restableció tu contraseña.</b>\nTe la entregará en persona; al entrar debes cambiarla.');
  // La temporal se muestra UNA sola vez al principal; no se guarda en ningún registro
  res.json({ ok: true, temporal, admin: adminModel.publico(obj), guardadoEn: adminModel.dondeSeGuarda() });
}

module.exports = { solicitar, confirmar, restablecer, claveTemporal };
