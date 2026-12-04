/**
 * controllers/sistema.controller.js — Estado de la operación diaria (solo administradores).
 * Muestra en el panel: tiempo encendido, si los datos son permanentes, el reinicio diario y la dirección pública.
 */
const configModel = require('../models/configuracion.model');
const adminModel  = require('../models/administrador.model');
const { direccionPublica } = require('../utils/direccion');
const { ahoraLocal } = require('../services/jornada.service');

const vigilancia = require('../services/vigilancia.service');
const INICIO = new Date();

/** GET /api/sistema (admin) */
function estado(req, res) {
  const proto = req.headers['x-forwarded-proto'] || (req.secure ? 'https' : 'http');
  res.json({
    encendidoDesde: INICIO.toISOString(),
    segundosEncendido: Math.round(process.uptime()),
    enRender: !!process.env.RENDER,
    direccion: direccionPublica(req),
    numCajas: configModel.getNumCajas(),
    turnosPermanentes: configModel.dondeSeGuardanTurnos() === 'postgres',
    almacenamiento: adminModel.dondeSeGuarda(),
    reinicioDiario: configModel.getConfig('reinicio_diario') === true,
    horaReinicio: configModel.getConfig('hora_reinicio') || '06:00',
    ultimoReinicio: configModel.getConfig('ultimo_reinicio') || null,
    horaColombia: ahoraLocal().hora
  });
}

/**
 * GET /api/salud (pública) — la usan Render y el vigilante externo de Supabase para saber si el servicio responde.
 * Siempre responde 200 si el servidor está vivo (si respondiera error cuando falla Supabase, Render lo reiniciaría
 * sin necesidad: el turnero sigue funcionando con el archivo local). Solo datos generales, nada sensible.
 */
function salud(_req, res) {
  res.json({ ok: true, turnos: configModel.dondeSeGuardanTurnos(), administradores: adminModel.modo(), ...vigilancia.saludPublica() });
}

/** GET /api/estado-sistema (admin) — página de estado. */
function estadoCompleto(_req, res) { res.json(vigilancia.estado()); }

/** GET /api/estado-sistema/diagnostico (admin) — texto para copiar y pegar en el chat de soporte. */
function diagnostico(_req, res) { res.type('text/plain; charset=utf-8').send(vigilancia.diagnostico()); }

/** POST /api/estado-sistema/revisar (admin) — revisar ahora mismo (botón "Revisar ahora"). */
async function revisarAhora(_req, res) { await vigilancia.revisar(); res.json(vigilancia.estado()); }

module.exports = { estado, salud, estadoCompleto, diagnostico, revisarAhora };
