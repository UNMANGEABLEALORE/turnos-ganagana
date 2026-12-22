/**
 * controllers/seguridad.controller.js — Panel "Seguridad y horario": exigir sesión de asesora, horario de servicio y red autorizada.
 *   GET  /api/seguridad   estado actual + la IP con la que el servidor ve a este administrador
 *   POST /api/seguridad   cambia una o varias cosas (con validación)
 */
const configModel = require('../models/configuracion.model');
const asesoraModel = require('../models/asesora.model');
const actividad = require('../models/actividad.model');
const tiempoReal = require('../services/tiempoReal.service');
const cierre = require('../services/cierreSesiones.service');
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
    cierreSesiones: (({ activo, hora }) => ({ activo, hora }))(configModel.getCierreSesiones()),
    pantallasEsperadas: configModel.getPantallasEsperadas(),
    mantenimiento: configModel.getMantenimiento(),
    tokenParche: String(process.env.MANTENIMIENTO_TOKEN || '').trim().length >= 24,   // ¿el comando "parche" puede activarlo desde fuera?
    tuIp: ipDeReq(req),
    // Para comprobar que el servidor ve bien tu IP detrás del proxy de Render
    diagnostico: { forwardedFor: String(req.headers['x-forwarded-for'] || ''), cfConnectingIp: String(req.headers['cf-connecting-ip'] || '') }
  };
}
const obtener = (req, res) => res.json(estado(req));
const error = (res, msg) => res.status(400).json({ ok: false, error: msg });
async function guardar(req, res) {
  try {
    const { asesorasObligatorio, horario, ip, cierreSesiones, pantallasEsperadas } = req.body || {};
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
    if (cierreSesiones !== undefined) {
      if (typeof cierreSesiones !== 'object' || cierreSesiones === null || typeof cierreSesiones.activo !== 'boolean') return error(res, 'Cierre de sesiones inválido.');
      if (!HHMM.test(cierreSesiones.hora)) return error(res, 'Escribe la hora del cierre como HH:MM (por ejemplo 14:00).');
    }
    if (pantallasEsperadas !== undefined && !(Number.isInteger(pantallasEsperadas) && pantallasEsperadas >= 1 && pantallasEsperadas <= 4)) return error(res, 'El número de pantallas debe ser de 1 a 4.');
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
    if (cierreSesiones !== undefined) {
      // Si se activa cuando la hora de hoy ya pasó, no se cierra de inmediato: empieza mañana
      const ya = configModel.minutosBogota() >= (h => h[0] * 60 + h[1])(cierreSesiones.hora.split(':').map(Number));
      configModel.setCierreSesiones({ activo: cierreSesiones.activo, hora: cierreSesiones.hora, ultimoDia: cierreSesiones.activo && ya ? configModel.diaBogota() : '' });
      cambios.push(`cierre de sesiones: ${cierreSesiones.activo ? `todos los días a las ${cierreSesiones.hora}` : 'apagado'}`);
    }
    if (pantallasEsperadas !== undefined && pantallasEsperadas !== configModel.getPantallasEsperadas()) {
      configModel.setPantallasEsperadas(pantallasEsperadas);
      cambios.push(`pantallas en la sala: ${pantallasEsperadas}`);
    }
    if (cambios.length) await actividad.registrar(req.admin, 'Cambió la seguridad', cambios.join(' · '), req.ip);
    tiempoReal.emitir('config_actualizada', configModel.getConfigPublica());
    res.json(estado(req));
  } catch (e) {
    console.error('Error en seguridad:', e.message);
    res.status(500).json({ ok: false, error: 'No se pudo guardar. Inténtalo de nuevo.' });
  }
}
/** POST /api/seguridad/cerrar-sesiones — cierra YA las sesiones de todas las asesoras (las cajas vuelven a pedir cédula y PIN). */
async function cerrarSesiones(req, res) {
  try {
    const r = await cierre.cerrarTodas('El administrador cerró las sesiones. Entra con tu cédula y PIN.');
    await actividad.registrar(req.admin, 'Cerró las sesiones de las asesoras', `${r.sesiones} sesión(es) · ${r.cajas} caja(s)`, req.ip);
    res.json({ ok: true, ...r });
  } catch (e) {
    console.error('Error al cerrar sesiones:', e.message);
    res.status(500).json({ ok: false, error: 'No se pudieron cerrar las sesiones.' });
  }
}
module.exports = { obtener, guardar, cerrarSesiones };
