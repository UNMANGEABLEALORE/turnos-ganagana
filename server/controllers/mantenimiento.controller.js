/**
 * controllers/mantenimiento.controller.js — POST /api/mantenimiento: activa o apaga el modo actualización ("parche").
 * Lo puede usar: un administrador con sesión (panel → Seguridad y horario) o el comando "node herramientas/parche.js",
 * que manda la cabecera X-Mantenimiento-Token con el valor de MANTENIMIENTO_TOKEN (variable de entorno; si no existe, solo el panel).
 *   cuerpo: { activo: true|false, minutos?: 1-120 (duración estimada, para el porcentaje), tope?: 5-240 (se apaga solo), mensaje?: texto }
 */
const crypto = require('crypto');
const configModel = require('../models/configuracion.model');
const actividad = require('../models/actividad.model');
const tiempoReal = require('../services/tiempoReal.service');
const { adminDeCookie } = require('../middlewares/autenticacion');
function tokenValido(req) {
  const esperado = String(process.env.MANTENIMIENTO_TOKEN || '').trim();
  const dado = String(req.headers['x-mantenimiento-token'] || '');
  if (esperado.length < 24 || !dado) return false;
  const a = crypto.createHash('sha256').update(dado).digest(), b = crypto.createHash('sha256').update(esperado).digest();
  return crypto.timingSafeEqual(a, b);
}
async function cambiar(req, res) {
  const admin = adminDeCookie(req.headers.cookie);
  const porToken = !admin && tokenValido(req);
  if (!admin && !porToken) { res.locals.fallo?.(); return res.status(401).json({ ok: false, error: 'Necesitas sesión de administrador o el token de mantenimiento.' }); }
  const { activo, minutos = 10, tope = 60, mensaje = '' } = req.body || {};
  if (typeof activo !== 'boolean') return res.status(400).json({ ok: false, error: 'Indica activo: true o false.' });
  if (!Number.isInteger(minutos) || minutos < 1 || minutos > 120) return res.status(400).json({ ok: false, error: 'Los minutos estimados deben ser de 1 a 120.' });
  if (!Number.isInteger(tope) || tope < 5 || tope > 240 || tope < minutos) return res.status(400).json({ ok: false, error: 'El tope debe ser de 5 a 240 minutos y no menor que lo estimado.' });
  if (typeof mensaje !== 'string' || mensaje.length > 140 || /[<>]/.test(mensaje)) return res.status(400).json({ ok: false, error: 'El mensaje debe tener máximo 140 caracteres y sin < ni >.' });
  const quien = admin ? admin.nombre : 'comando parche';
  const m = configModel.setMantenimiento({ activo, estimadoMin: minutos, maxMin: tope, mensaje: mensaje.trim(), por: quien });
  tiempoReal.emitir('config_actualizada', configModel.getConfigPublica());   // cajas y TV cambian al instante
  await actividad.registrar(admin || null, activo ? 'Activó el modo actualización' : 'Apagó el modo actualización', activo ? `${minutos} min estimados · se apaga solo en ${tope} min · ${quien}` : quien, req.ip);
  require('../services/telegram.service').difundir(activo
    ? `🔧 <b>Modo actualización ACTIVADO</b> (${quien}).\nLas cajas y las TV muestran "actualizando" y no se llaman turnos. Estimado: ${minutos} min.`
    : `✅ <b>Modo actualización terminado</b> (${quien}). El turnero volvió a funcionar.`).catch(() => {});
  console.log(`🔧 Modo actualización ${activo ? 'ACTIVADO' : 'apagado'} por ${quien}`);
  res.json({ ok: true, mantenimiento: m });
}
module.exports = { cambiar };
