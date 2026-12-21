/**
 * controllers/novedad.controller.js — Gestión de ayudas (antes "novedades"). SOLO administradores: las rutas usan requireAdmin.
 *   GET  /api/novedades?estado=abiertas|pendiente|en_revision|solucionado|liberado&limite=
 *   POST /api/novedades/:id          { estado, solucion }   → pendiente / en_revision (la toma) / solucionado
 *   POST /api/novedades/:id/tomar                            → "voy para allá"
 *   POST /api/novedades/:id/bloqueo  { bloquea: true|false } → retener o soltar la caja sin resolver
 *   POST /api/novedades/:id/liberar  { solucion }            → RESOLVER (suelta la caja)
 *   POST /api/ayuda/categorias       { categorias: [...] }   → categorías que ve la asesora y cuáles bloquean la caja
 * Las acciones pasan por ayuda.service (el mismo camino que usa Telegram), así todo queda igual venga de donde venga.
 */
const novedadModel = require('../models/novedad.model');
const ayudaService = require('../services/ayuda.service');
const configModel  = require('../models/configuracion.model');
const actividad    = require('../models/actividad.model');
const tiempoReal   = require('../services/tiempoReal.service');
const turnoModel   = require('../models/turno.model');
const { formatTurno } = require('../utils/turno');
const ETIQUETA = { pendiente: 'Esperando', en_revision: 'En camino', solucionado: 'Solucionada', liberado: 'Resuelta' };
const STATUS = { VALIDACION: 400, NO_EXISTE: 404, CERRADA: 409, YA_TOMADA: 409, BD: 503 };
function fallo(res, e) {
  if (!STATUS[e.code]) console.error('Error en ayudas:', e.message);
  return res.status(STATUS[e.code] || 500).json({ ok: false, error: STATUS[e.code] ? e.message : 'Error interno' });
}
const idValido = v => { const n = Number(v); return Number.isInteger(n) && n > 0 && n < 1e12 ? n : null; };
const turnoTxt = n => (n.turno != null ? `Turno ${formatTurno(n.turno)}` : 'Sin turno');

/** GET /api/novedades */
function listar(req, res) {
  const estado = typeof req.query.estado === 'string' ? req.query.estado : '';
  res.json({ ok: true, novedades: novedadModel.listar({ estado, limite: req.query.limite }), pendientes: novedadModel.pendientes() });
}

/** POST /api/novedades/:id */
async function actualizar(req, res) {
  const id = idValido(req.params.id);
  if (!id) return res.status(400).json({ ok: false, error: 'Ayuda inválida.' });
  const { estado, solucion } = req.body || {};
  if (typeof estado !== 'string' || (solucion !== undefined && typeof solucion !== 'string')) {
    return res.status(400).json({ ok: false, error: 'Datos inválidos.' });
  }
  try {
    if (estado === 'en_revision') return res.json({ ok: true, novedad: await ayudaService.tomar(id, req.admin) });
    const n = await novedadModel.actualizar(id, { estado, solucion }, req.admin);
    await actividad.registrar(req.admin, 'Gestionó una ayuda', `${turnoTxt(n)} · Caja ${n.caja} → ${ETIQUETA[n.estado]}`, req.ip);
    tiempoReal.emitirAdmins('novedades_actualizadas', { pendientes: novedadModel.pendientes() });
    tiempoReal.emitir('estado_actualizado', turnoModel.getEstado());
    tiempoReal.emitirACaja(n.caja, 'novedad_estado', { caja: n.caja, turno: n.turno, estado: n.estado });
    res.json({ ok: true, novedad: n });
  } catch (e) { fallo(res, e); }
}

/** POST /api/novedades/:id/tomar — "voy para allá". */
async function tomar(req, res) {
  const id = idValido(req.params.id);
  if (!id) return res.status(400).json({ ok: false, error: 'Ayuda inválida.' });
  try { res.json({ ok: true, novedad: await ayudaService.tomar(id, req.admin) }); } catch (e) { fallo(res, e); }
}

/** POST /api/novedades/:id/bloqueo — retener o soltar la caja sin resolver la ayuda. */
async function bloqueo(req, res) {
  const id = idValido(req.params.id);
  if (!id) return res.status(400).json({ ok: false, error: 'Ayuda inválida.' });
  if (typeof req.body?.bloquea !== 'boolean') return res.status(400).json({ ok: false, error: 'Indica si la caja se retiene o se suelta.' });
  try { res.json({ ok: true, novedad: await ayudaService.fijarBloqueo(id, req.body.bloquea, req.admin) }); } catch (e) { fallo(res, e); }
}

/** POST /api/novedades/:id/liberar — resuelve la ayuda (suelta la caja si estaba detenida). */
async function liberar(req, res) {
  const id = idValido(req.params.id);
  if (!id) return res.status(400).json({ ok: false, error: 'Ayuda inválida.' });
  const solucion = req.body?.solucion;
  if (typeof solucion !== 'string') return res.status(400).json({ ok: false, error: 'Escribe cómo se resolvió.' });
  if (solucion.trim().length < 3) return res.status(400).json({ ok: false, error: 'Escribe cómo se resolvió (mínimo 3 caracteres).' });
  try { res.json({ ok: true, novedad: await ayudaService.resolver(id, req.admin, solucion) }); } catch (e) { fallo(res, e); }
}

/** POST /api/ayuda/categorias — el administrador define las categorías y cuáles detienen la caja. */
async function guardarCategorias(req, res) {
  try { res.json({ ok: true, categorias: await ayudaService.guardarCategorias(req.body?.categorias, req.admin, req.ip) }); }
  catch (e) { fallo(res, e); }
}
/** GET /api/ayuda/categorias */
function categorias(_req, res) { res.json({ ok: true, categorias: configModel.getCategoriasAyuda(), glpi: require('../services/glpi.service').activo() }); }

/** POST /api/ayuda/glpi/prueba — prueba la conexión con GLPI creando un ticket de PRUEBA (no toca ninguna ayuda). */
async function probarGlpi(req, res) {
  try {
    res.locals.fallo?.();   // cuenta para el límite (3 por minuto)
    const r = await require('../services/glpi.service').probar();
    await require('../models/actividad.model').registrar(req.admin, 'Probó la conexión con GLPI', r.ok ? `Ticket de prueba #${r.ticket}` : `Falló: ${r.paso}`, req.ip);
    res.json(r);   // 200 también si falla: es el resultado del diagnóstico
  } catch (e) {
    console.error('Error al probar GLPI:', e.message);
    res.status(500).json({ ok: false, paso: 'servidor', error: 'No se pudo hacer la prueba.' });
  }
}
module.exports = { listar, actualizar, tomar, bloqueo, liberar, guardarCategorias, categorias, probarGlpi };
