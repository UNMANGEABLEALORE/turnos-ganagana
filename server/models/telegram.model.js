/**
 * models/telegram.model.js — Qué administrador recibe alertas en qué chat de Telegram.
 *
 * Vincular: el administrador (con su sesión) pide un CÓDIGO de un solo uso (10 min) y lo abre en el bot.
 * Solo los chats vinculados así reciben alertas; cualquier otro chat es ignorado.
 *
 * Dónde se guarda: tabla `telegram_destinos` de Supabase, o el archivo store.json sin base de datos.
 */
const crypto = require('crypto');
const db     = require('../config/postgres');
const store  = require('./store');

const CODIGO_MIN = 10;
let destinos = new Map();          // adminId → { adminId, chatId, nombre, vinculadoEn }
let modoDb = false;
const codigos = new Map();         // código → { adminId, expira }

async function iniciar() {
  modoDb = db.conectado();
  if (modoDb) {
    try {
      const r = await db.consulta('SELECT admin_id, chat_id, nombre, vinculado_en FROM telegram_destinos');
      destinos = new Map(r.rows.map(x => [Number(x.admin_id), { adminId: Number(x.admin_id), chatId: String(x.chat_id), nombre: x.nombre || '', vinculadoEn: new Date(x.vinculado_en).toISOString() }]));
      return;
    } catch (e) { console.error('⚠️  Telegram (leer destinos):', e.code || e.message); modoDb = false; }
  }
  destinos = new Map(Object.values(store.datos.telegram || {}).map(d => [Number(d.adminId), d]));
}

function guardarArchivo() {
  store.datos.telegram = Object.fromEntries([...destinos.values()].map(d => [d.adminId, d]));
  store.guardar();
}

/** Código de un solo uso para vincular (8 letras/números, sin caracteres confusos). */
function crearCodigo(adminId) {
  for (const [c, v] of codigos) if (v.adminId === adminId || v.expira < Date.now()) codigos.delete(c);   // uno vigente por admin
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let codigo = '';
  for (const b of crypto.randomBytes(8)) codigo += abc[b % abc.length];
  codigos.set(codigo, { adminId, expira: Date.now() + CODIGO_MIN * 60_000 });
  return { codigo, expiraMin: CODIGO_MIN };
}

/** Usa el código (una sola vez). Devuelve el adminId o null si no existe o venció. */
function usarCodigo(codigo) {
  const c = String(codigo || '').trim().toUpperCase();
  const v = codigos.get(c);
  codigos.delete(c);
  return v && v.expira >= Date.now() ? v.adminId : null;
}

async function vincular(adminId, chatId, nombre = '') {
  const d = { adminId, chatId: String(chatId), nombre: String(nombre).slice(0, 80), vinculadoEn: new Date().toISOString() };
  if (modoDb) {
    await db.consulta(
      `INSERT INTO telegram_destinos (admin_id, chat_id, nombre, vinculado_en) VALUES ($1, $2, $3, $4)
       ON CONFLICT (admin_id) DO UPDATE SET chat_id = EXCLUDED.chat_id, nombre = EXCLUDED.nombre, vinculado_en = EXCLUDED.vinculado_en`,
      [adminId, d.chatId, d.nombre, d.vinculadoEn]);
  }
  // Un chat solo puede estar vinculado a un administrador
  for (const [id, x] of destinos) if (x.chatId === d.chatId && id !== adminId) await desvincular(id);
  destinos.set(adminId, d);
  if (!modoDb) guardarArchivo();
  return d;
}

async function desvincular(adminId) {
  if (!destinos.has(adminId)) return false;
  if (modoDb) {
    try { await db.consulta('DELETE FROM telegram_destinos WHERE admin_id = $1', [adminId]); }
    catch (e) { console.error('⚠️  Telegram (desvincular):', e.code || e.message); }
  }
  destinos.delete(adminId);
  if (!modoDb) guardarArchivo();
  return true;
}

const deAdmin = adminId => destinos.get(adminId) || null;
const adminDeChat = chatId => { for (const d of destinos.values()) if (d.chatId === String(chatId)) return d.adminId; return null; };
const todos = () => [...destinos.values()];

module.exports = { iniciar, crearCodigo, usarCodigo, vincular, desvincular, deAdmin, adminDeChat, todos };
