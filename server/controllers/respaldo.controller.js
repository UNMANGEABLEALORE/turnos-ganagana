/** controllers/respaldo.controller.js — GET /api/respaldo: el administrador descarga una copia de los datos (JSON). */
const respaldo = require('../models/respaldo.model');
const actividad = require('../models/actividad.model');
async function descargar(req, res) {
  try {
    res.locals.fallo?.();   // cuenta para el límite (3 por minuto): generar el respaldo es una consulta pesada
    const r = await respaldo.generar();
    const fecha = new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10);   // día de Colombia
    await actividad.registrar(req.admin, 'Descargó un respaldo', `${r.tablas.turnos.length} turnos · ${r.tablas.novedades.length} ayudas`, req.ip);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="respaldo-turnero-${fecha}.json"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(JSON.stringify(r));
  } catch (e) {
    console.error('Error en respaldo:', e.message);
    if (!res.headersSent) res.status(500).json({ ok: false, error: 'No se pudo generar el respaldo. Inténtalo de nuevo.' });
  }
}
module.exports = { descargar };
