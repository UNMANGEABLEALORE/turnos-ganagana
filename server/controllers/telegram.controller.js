/**
 * controllers/telegram.controller.js — Vincular el Telegram de cada administrador (SOLO con sesión: requireAdmin).
 *   GET    /api/telegram          estado: ¿bot activo?, ¿estoy vinculado?
 *   POST   /api/telegram/codigo   código de un solo uso + enlace al bot
 *   POST   /api/telegram/prueba   me envía un mensaje de prueba
 *   DELETE /api/telegram          dejar de recibir alertas
 */
const telegram      = require('../services/telegram.service');
const telegramModel = require('../models/telegram.model');
const actividad     = require('../models/actividad.model');

const inactivo = res => res.status(503).json({ ok: false, error: 'Las alertas de Telegram no están activas: falta configurar TELEGRAM_BOT_TOKEN en el servidor.' });

function estado(req, res) {
  const d = telegramModel.deAdmin(req.admin.id);
  res.json({ ok: true, activo: telegram.activo(), bot: telegram.usuario(), vinculado: !!d, nombre: d?.nombre || '', desde: d?.vinculadoEn || null,
    total: telegramModel.todos().length });
}

function codigo(req, res) {
  if (!telegram.activo()) return inactivo(res);
  const { codigo: c, expiraMin } = telegramModel.crearCodigo(req.admin.id);
  res.json({ ok: true, codigo: c, expiraMin, enlace: `https://t.me/${telegram.usuario()}?start=${c}` });
}

async function prueba(req, res) {
  if (!telegram.activo()) return inactivo(res);
  const d = telegramModel.deAdmin(req.admin.id);
  if (!d) return res.status(409).json({ ok: false, error: 'Primero vincula tu Telegram.' });
  const ok = await telegram.enviar(req.admin.id, d.chatId,
    `🧪 <b>Prueba del turnero GanaGana</b>\nHola ${telegram.esc(req.admin.nombre)}: así te llegarán las novedades que reporten las asesoras.`);
  if (!ok) return res.status(502).json({ ok: false, error: 'Telegram no aceptó el mensaje. Vuelve a vincular tu cuenta.' });
  res.json({ ok: true });
}

async function desvincular(req, res) {
  const habia = await telegramModel.desvincular(req.admin.id);
  if (habia) await actividad.registrar(req.admin, 'Desvinculó Telegram', '', req.ip);
  res.json({ ok: true });
}

module.exports = { estado, codigo, prueba, desvincular };
