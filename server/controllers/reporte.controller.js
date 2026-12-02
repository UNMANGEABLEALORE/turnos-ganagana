/**
 * controllers/reporte.controller.js — Dashboard de reportes (SOLO administradores; la ruta usa requireAdmin).
 *   GET /api/reportes?periodo=dia|mes|anio&fecha=AAAA-MM-DD
 */
const estadistica = require('../models/estadistica.model');

async function obtener(req, res) {
  const periodo = typeof req.query.periodo === 'string' ? req.query.periodo : 'dia';
  const fecha   = typeof req.query.fecha === 'string' ? req.query.fecha : '';
  try {
    res.json(await estadistica.reporte({ periodo, fecha }));
  } catch (e) {
    if (e.code === 'VALIDACION') return res.status(400).json({ ok: false, error: e.message });
    console.error('Error en reportes:', e.code || e.message);
    res.status(503).json({ ok: false, error: 'No se pudo generar el reporte: la base de datos no respondió. Inténtalo de nuevo.' });
  }
}

module.exports = { obtener };
