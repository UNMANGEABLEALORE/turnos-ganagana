/**
 * controllers/seguridad.controller.js — Panel "Seguridad y horario": exigir sesión de asesora, horario de servicio y red autorizada.
 *   GET  /api/seguridad   estado actual + la IP con la que el servidor ve a este administrador
 *   POST /api/seguridad   cambia una o varias cosas (con validación)
 */
const configModel = require('../models/configuracion.model');
const asesoraModel = require('../models/asesora.model');
const actividad = require('../models/actividad.model');
const tiempoReal = require('../services/tiempoReal.service');
const { entradaValida, normalizar, ipDeReq } = require('../utils/ip');
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const activas = () => asesoraModel.listar().filter(a => a.estado === 'activa').length;
function estado(req) {
  return {
    ok: true,
    asesorasObligatorio: configModel.asesorasObligatorio(),
    forzadoPorEntorno: configModel.asesorasObligatorioForzado(),
    asesorasActivas: activas(),
    horario: { ...configModel.getHorario(), abierto: configModel.servicioAbierto() },
    ip: configModel.getIps(),
    tuIp: ipDeReq(req),
    // Para comprobar que el servidor ve bien tu IP detrás del proxy de Render
    diagnostico: { forwardedFor: String(req.headers['x-forwarded-for'] || ''), cfConnectingIp: String(req.headers['cf-connecting-ip'] || '') }
  };
}
const obtener = (req, res) => res.json(estado(req));
const error = (res, msg) => res.status(400).json({ ok: false, error: msg });
async function guardar(req, res) {
  try {
    const { asesorasObligatorio, horario, ip } = req.body || {};
    const cambios = [];
    if (asesorasObligatorio !== undefined) {
      if (typeof asesorasObligatorio !== 'boolean') return error(res, 'Valor inválido para "exigir sesión".');
      if (configModel.asesorasObligatorioForzado()) return error(res, 'Esta opción está fijada por la variable ASESORAS_OBLIGATORIO en el servidor.');
      if (asesorasObligatorio && activas() < 1) return error(res, 'Antes de exigir sesión, aprueba al menos una asesora (si no, nadie podría abrir una caja).');
    }
    if (horario !== undefined) {
      if (typeof horario !== 'object' || horario === null || typeof horario.activo !== 'boolean') return error(res, 'Horario inválido.');
      if (!HHMM.test(horario.inicio) || !HHMM.test(horario.fin)) return error(res, 'Escribe las horas como HH:MM (por ejemplo 05:30 y 22:00).');
      if (horario.inicio >= horario.fin) return error(res, 'La hora de apertura debe ser menor que la de cierre (el mismo día).');
    }
    let lista = null;
    if (ip !== undefined) {
      if (typeof ip !== 'object' || ip === null || typeof ip.activa !== 'boolean' || !Array.isArray(ip.lista)) return error(res, 'Lista de IP inválida.');
      lista = [...new Set(ip.lista.map(x => normalizar(String(x))).filter(Boolean))];
      if (lista.length > 20) return error(res, 'Máximo 20 direcciones.');
      const mala = lista.find(x => !entradaValida(x));
      if (mala) return error(res, `"${String(mala).slice(0, 40)}" no es una IP válida (ejemplo: 190.1.2.3 o 190.1.2.0/24).`);
      if (ip.activa && lista.length === 0) return error(res, 'Agrega al menos una IP antes de activar la restricción.');
    }
    // Todo validado: ahora se guarda
    if (asesorasObligatorio !== undefined && asesorasObligatorio !== configModel.asesorasObligatorio()) {
      configModel.setAsesorasObligatorio(asesorasObligatorio);
      cambios.push(`exigir sesión de asesora: ${asesorasObligatorio ? 'sí' : 'no'}`);
      if (asesorasObligatorio) tiempoReal.expulsarSinSesion();     // las cajas abiertas sin sesión piden iniciarla
    }
    if (horario !== undefined) {
      configModel.setHorario(horario);
      cambios.push(`horario: ${horario.activo ? `${horario.inicio} a ${horario.fin}` : 'sin límite'}`);
    }
    if (ip !== undefined) {
      configModel.setIps({ activa: ip.activa, lista });
      cambios.push(`red autorizada: ${ip.activa ? `${lista.length} IP` : 'desactivada'}`);
    }
    if (cambios.length) await actividad.registrar(req.admin, 'Cambió la seguridad', cambios.join(' · '), req.ip);
    tiempoReal.emitir('config_actualizada', configModel.getConfigPublica());
    res.json(estado(req));
  } catch (e) {
    console.error('Error en seguridad:', e.message);
    res.status(500).json({ ok: false, error: 'No se pudo guardar. Inténtalo de nuevo.' });
  }
}
module.exports = { obtener, guardar };
