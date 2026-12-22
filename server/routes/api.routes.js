/** routes/api.routes.js — /api/* : turnos, configuración y cajas. */
const { Router } = require('express');
const turnos = require('../controllers/turno.controller');
const config = require('../controllers/config.controller');
const cajas  = require('../controllers/caja.controller');
const sistema = require('../controllers/sistema.controller');
const actividad = require('../controllers/actividad.controller');
const novedades = require('../controllers/novedad.controller');
const reportes  = require('../controllers/reporte.controller');
const telegram  = require('../controllers/telegram.controller');
const { requireAdmin } = require('../middlewares/autenticacion');
const seguridad = require('../controllers/seguridad.controller');
const respaldo = require('../controllers/respaldo.controller');
const { limitador: limitadorRespaldo } = require('../middlewares/seguridad');
const { redAutorizada } = require('../middlewares/redAutorizada');

const router = Router();

// Públicas
router.get('/estado', redAutorizada, turnos.estado);
router.get('/config', config.obtener);
router.get('/cajas/estado', redAutorizada, cajas.estados);
router.get ('/seguridad', requireAdmin, seguridad.obtener);
router.post('/seguridad', requireAdmin, seguridad.guardar);
router.post('/mantenimiento', limitadorRespaldo({ max: 10, ventanaMs: 60_000, bloqueoMs: 5 * 60_000, grupo: 'mantenimiento' }), require('../controllers/mantenimiento.controller').cambiar);
router.post('/seguridad/cerrar-sesiones', requireAdmin, seguridad.cerrarSesiones);
router.get ('/respaldo', requireAdmin, limitadorRespaldo({ max: 3, ventanaMs: 60_000, bloqueoMs: 60_000, grupo: 'respaldo' }), respaldo.descargar);
router.get('/salud', sistema.salud);

// Solo administradores
router.get ('/presencia', requireAdmin, cajas.presencia);
router.get ('/historial', requireAdmin, turnos.historial);
router.post('/reset', requireAdmin, turnos.reiniciar);
router.post('/config', requireAdmin, config.actualizar);
router.post('/caja/:id/estado', requireAdmin, cajas.cambiarEstado);
router.post('/caja/:id/liberar', requireAdmin, cajas.liberar);
router.get ('/sistema', requireAdmin, sistema.estado);
router.get ('/estado-sistema', requireAdmin, sistema.estadoCompleto);
router.get ('/estado-sistema/diagnostico', requireAdmin, sistema.diagnostico);
router.post('/estado-sistema/revisar', requireAdmin, sistema.revisarAhora);
router.post('/contador', requireAdmin, turnos.fijar);
router.post('/cajas', requireAdmin, cajas.cambiarCantidad);
router.get ('/actividad', requireAdmin, actividad.listar);
router.get ('/reportes', requireAdmin, reportes.obtener);
router.get   ('/telegram', requireAdmin, telegram.estado);
router.post  ('/telegram/codigo', requireAdmin, telegram.codigo);
router.post  ('/telegram/prueba', requireAdmin, telegram.prueba);
router.delete('/telegram', requireAdmin, telegram.desvincular);
router.get ('/novedades', requireAdmin, novedades.listar);
router.post('/novedades/:id', requireAdmin, novedades.actualizar);
router.post('/novedades/:id/tomar', requireAdmin, novedades.tomar);
router.post('/novedades/:id/bloqueo', requireAdmin, novedades.bloqueo);
router.post('/novedades/:id/liberar', requireAdmin, novedades.liberar);
router.get ('/ayuda/categorias', requireAdmin, novedades.categorias);
router.post('/ayuda/glpi/prueba', requireAdmin, limitadorRespaldo({ max: 3, ventanaMs: 60_000, bloqueoMs: 60_000, grupo: 'glpi-prueba' }), novedades.probarGlpi);
router.post('/ayuda/categorias', requireAdmin, novedades.guardarCategorias);

module.exports = router;
