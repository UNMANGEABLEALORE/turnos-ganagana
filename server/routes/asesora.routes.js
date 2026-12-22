/** routes/asesora.routes.js — /api/asesoras/* : registro y acceso de asesoras + su administración. */
const { Router } = require('express');
const c = require('../controllers/asesora.controller');
const { requireAdmin } = require('../middlewares/autenticacion');
const { requireAsesora } = require('../middlewares/sesionAsesora');
const { limitador } = require('../middlewares/seguridad');
const { redAutorizada } = require('../middlewares/redAutorizada');
const router = Router();
// Modo actualización: no se registran ni entran asesoras mientras dura (la pantalla de la caja ya lo muestra)
const enMantenimiento = (req, res, next) => (require('../models/configuracion.model').getMantenimiento().activo
  ? res.status(503).json({ ok: false, mantenimiento: true, error: require('../models/configuracion.model').MENSAJE_MANTENIMIENTO }) : next());
// Express 4 no captura los errores de funciones async: se envuelven para responder 500 sin traza y sin tumbar nada.
const w = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(e => {
  console.error('Error en asesoras:', e.message);
  if (!res.headersSent) res.status(500).json({ ok: false, error: 'No se pudo completar la operación. Intenta de nuevo.' });
});
// Toda la oficina comparte una IP: los límites por IP son holgados; el freno fuerte es por cédula (5 fallos = 5 min).
// Por IP solo frena a quien prueba MUCHAS cédulas: toda la oficina sale por la misma IP, así que el tope es alto.
// Quien intenta adivinar el PIN de una asesora lo frena el bloqueo POR CÉDULA (5 fallos → 5 min, y se alarga).
const limiteEntrar   = limitador({ max: 60, ventanaMs: 60_000, bloqueoMs: 60_000, grupo: 'asesora-entrar' });
const limiteRegistro = limitador({ max: 40, ventanaMs: 10 * 60_000, bloqueoMs: 10 * 60_000, grupo: 'asesora-registro' });   // 20 cajas: toda la planta puede registrarse el primer día desde la oficina
const limiteOlvide   = limitador({ max: 15, ventanaMs: 10 * 60_000, bloqueoMs: 10 * 60_000, grupo: 'asesora-olvide' });
const limiteClave    = limitador({ max: 5, ventanaMs: 60_000, bloqueoMs: 5 * 60_000, grupo: 'asesora-clave' });
// Públicas
router.post('/registro', enMantenimiento, redAutorizada, limiteRegistro, w(c.registrar));
router.post('/entrar',   enMantenimiento, redAutorizada, limiteEntrar,   w(c.entrar));
router.post('/olvide',   enMantenimiento, redAutorizada, limiteOlvide, w(c.olvide));
router.post('/salir',    w(c.salir));
router.get ('/yo',       c.yo);
router.post('/clave',    limiteClave, requireAsesora, w(c.cambiarClave));
// Administración
router.get   ('/',                 requireAdmin, c.listar);
router.post  ('/:id/aprobar',      requireAdmin, w(c.aprobar));
router.post  ('/:id/estado',       requireAdmin, w(c.cambiarEstado));
router.post  ('/:id/caja',         requireAdmin, w(c.asignarCaja));
router.post  ('/:id/restablecer',  requireAdmin, w(c.restablecer));
router.delete('/:id',              requireAdmin, w(c.eliminar));
module.exports = router;
