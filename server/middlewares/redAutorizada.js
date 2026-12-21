/**
 * middlewares/redAutorizada.js — Si el administrador activó "solo desde la red de la oficina", las cajas y la pantalla
 * solo funcionan desde las IP de la lista. El panel de administración NO se bloquea (tiene su propio acceso con Google).
 */
const configModel = require('../models/configuracion.model');
const { permitida, ipDeReq } = require('../utils/ip');
const MENSAJE = 'Este equipo no está en la red autorizada de GanaGana.';
/** ¿Esta IP puede usar cajas y pantalla? */
function ipAutorizada(ip) { const c = configModel.getIps(); return !c.activa || permitida(ip, c.lista); }
function redAutorizada(req, res, next) {
  if (ipAutorizada(ipDeReq(req))) return next();
  res.status(403).json({ ok: false, ip: true, error: MENSAJE });
}
module.exports = { redAutorizada, ipAutorizada, MENSAJE };
