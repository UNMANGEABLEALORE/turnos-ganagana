/**
 * controllers/novedad.controller.js — Gestión de novedades (SOLO administradores; las rutas usan requireAdmin).
 *   GET  /api/novedades?estado=abiertas|pendiente|en_revision|solucionado|liberado&limite=
 *   POST /api/novedades/:id          { estado, solucion }   → pendiente / en_revision / solucionado
 *   POST /api/novedades/:id/liberar  { solucion }           → RESOLVER Y LIBERAR TURNO
 */
const novedadModel = require('../models/novedad.model');
const turnoModel   = require('../models/turno.model');
const actividad    = require('../models/actividad.model');
const tiempoReal   = require('../services/tiempoReal.service');
const { formatTurno } = require('../utils/turno');

const ETIQUETA = { pendiente: 'Pendiente de revisión', en_revision: 'En revisión', solucionado: 'Solucionado', liberado: 'Liberado' };
const STATUS = { VALIDACION: 400, NO_EXISTE: 404, CERRADA: 409, BD: 503 };

function fallo(res, e) {
  if (!STATUS[e.code]) console.error('Error en novedades:', e.message);
  return res.status(STATUS[e.code] || 500).json({ ok: false, error: STATUS[e.code] ? e.message : 'Error interno' });
}

/** Avisa a todos los paneles y actualiza la marca de "novedad" en cajas y panel. */
function difundir() {
  tiempoReal.emitirAdmins('novedades_actualizadas', { pendientes: novedadModel.pendientes() });
  tiempoReal.emitir('estado_actualizado', turnoModel.getEstado());
}

const idValido = v => { const n = Number(v); return Number.isInteger(n) && n > 0 && n < 1e12 ? n : null; };

/** GET /api/novedades */
function listar(req, res) {
  const estado = typeof req.query.estado === 'string' ? req.query.estado : '';
  res.json({ ok: true, novedades: novedadModel.listar({ estado, limite: req.query.limite }), pendientes: novedadModel.pendientes() });
}

/** POST /api/novedades/:id */
async function actualizar(req, res) {
  const id = idValido(req.params.id);
  if (!id) return res.status(400).json({ ok: false, error: 'Novedad inválida.' });
  const { estado, solucion } = req.body || {};
  if (typeof estado !== 'string' || (solucion !== undefined && typeof solucion !== 'string')) {
    return res.status(400).json({ ok: false, error: 'Datos inválidos.' });
  }
  try {
    const n = await novedadModel.actualizar(id, { estado, solucion }, req.admin);
    await actividad.registrar(req.admin, 'Gestionó una novedad', `Turno ${formatTurno(n.turno)} · Caja ${n.caja} → ${ETIQUETA[n.estado]}`, req.ip);
    difundir();
    tiempoReal.emitirACaja(n.caja, 'novedad_estado', { caja: n.caja, turno: n.turno, estado: n.estado });
    res.json({ ok: true, novedad: n });
  } catch (e) { fallo(res, e); }
}

/** POST /api/novedades/:id/liberar — guarda la solución, marca quién autorizó y suelta la caja (mismo número). */
async function liberar(req, res) {
  const id = idValido(req.params.id);
  if (!id) return res.status(400).json({ ok: false, error: 'Novedad inválida.' });
  const solucion = req.body?.solucion;
  if (typeof solucion !== 'string') return res.status(400).json({ ok: false, error: 'Escribe la solución administrativa.' });
  try {
    const n = await novedadModel.liberar(id, solucion, req.admin);
    await actividad.registrar(req.admin, 'Resolvió y liberó un turno', `Turno ${formatTurno(n.turno)} · Caja ${n.caja}: ${n.solucion.slice(0, 200)}`, req.ip);
    difundir();
    // Confirmación visual a la asesora de esa caja
    tiempoReal.emitirACaja(n.caja, 'novedad_resuelta', { caja: n.caja, turno: n.turno, solucion: n.solucion, resueltoPor: n.resueltoNombre || n.resueltoPor });
    require('../services/telegram.service').avisarResuelta(n);
    res.json({ ok: true, novedad: n });
  } catch (e) { fallo(res, e); }
}

module.exports = { listar, actualizar, liberar };
