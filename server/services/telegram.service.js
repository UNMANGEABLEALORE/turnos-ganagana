/**
 * services/telegram.service.js — Bot de Telegram: alertas de novedades al celular de los administradores.
 *
 * Se activa SOLO si existe la variable TELEGRAM_BOT_TOKEN (Render → Environment). Sin ella no hace nada.
 * El bot escucha con "long polling" (getUpdates): no hace falta configurar webhooks ni abrir puertos.
 *
 * Comandos del bot (solo para chats vinculados):
 *   /pendientes  novedades sin liberar      /hoy    resumen del día
 *   /salir       dejar de recibir alertas   /ayuda  lista de comandos
 *
 * Seguridad: el token nunca se escribe en el log; los textos van escapados (HTML); un chat que no se
 * vinculó con un código del panel no recibe información.
 */
const telegramModel = require('../models/telegram.model');
const { formatTurno } = require('../utils/turno');

const TOKEN    = String(process.env.TELEGRAM_BOT_TOKEN || '').trim();
const API      = (process.env.TELEGRAM_API || 'https://api.telegram.org').replace(/\/+$/, '');
const POLL_SEG = Math.max(1, Math.min(50, parseInt(process.env.TELEGRAM_POLL_SEG) || 25));
const URL_PANEL = () => `${String(process.env.PUBLIC_URL || '').replace(/\/+$/, '')}/admin`;

let botUsuario = '';
let corriendo = false;
let abortar = null;
let desplazamiento = 0;

const activo = () => !!TOKEN && !!botUsuario;
const esc = t => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const horaCo = iso => new Date(iso).toLocaleString('es-CO', { timeZone: 'America/Bogota', hour12: true, hour: 'numeric', minute: '2-digit', day: '2-digit', month: 'short' });

/** Llama a un método de la API de Telegram. Lanza Error con code TELEGRAM y status si falla. */
async function llamar(metodo, params = {}, timeoutMs = 15000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(`${API}/bot${TOKEN}/${metodo}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(params), signal: ctl.signal
    });
    const j = await r.json().catch(() => ({}));
    if (!j.ok) throw Object.assign(new Error(j.description || `HTTP ${r.status}`), { code: 'TELEGRAM', status: j.error_code || r.status });
    return j.result;
  } finally { clearTimeout(t); }
}

/** Envía un mensaje. Si el usuario bloqueó el bot (403), se desvincula solo. Nunca lanza error. */
async function enviar(adminId, chatId, html) {
  try {
    await llamar('sendMessage', { chat_id: chatId, text: html, parse_mode: 'HTML', disable_web_page_preview: true });
    return true;
  } catch (e) {
    console.error(`⚠️  Telegram: no se pudo avisar al administrador ${adminId} (${e.status || ''} ${e.message})`);
    if (e.status === 403 && adminId) await telegramModel.desvincular(adminId);
    return false;
  }
}

/** A todos los administradores vinculados. */
async function difundir(html) {
  if (!activo()) return 0;
  const r = await Promise.all(telegramModel.todos().map(d => enviar(d.adminId, d.chatId, html)));
  return r.filter(Boolean).length;
}

// ── Alertas ────────────────────────────────────────────────────────────────
function alertarNovedad(n) {
  if (!activo()) return;
  difundir(
    `🔔 <b>Nueva novedad en el turnero</b>\n\n` +
    `🎟️ Turno <b>${formatTurno(n.turno)}</b> · 🖥️ Caja <b>${n.caja}</b>\n` +
    `🕒 ${esc(horaCo(n.creadoEn))}\n\n` +
    `📝 <i>${esc(n.descripcion)}</i>\n\n` +
    `La caja queda retenida hasta que un administrador la resuelva.\n👉 ${esc(URL_PANEL())}`
  ).catch(() => {});
}

function avisarResuelta(n) {
  if (!activo()) return;
  difundir(
    `✅ <b>Novedad resuelta</b>\n\n🎟️ Turno <b>${formatTurno(n.turno)}</b> · 🖥️ Caja <b>${n.caja}</b>\n` +
    `👤 Liberó: ${esc(n.resueltoNombre || n.resueltoPor)}\n💬 ${esc(n.solucion)}`
  ).catch(() => {});
}

// ── Mensajes que llegan al bot ─────────────────────────────────────────────
async function responder(chatId, html) {
  try { await llamar('sendMessage', { chat_id: chatId, text: html, parse_mode: 'HTML', disable_web_page_preview: true }); }
  catch (e) { console.error('⚠️  Telegram (responder):', e.message); }
}

const AYUDA = '📋 <b>Comandos</b>\n/pendientes — novedades sin liberar\n/hoy — resumen del día\n/salir — dejar de recibir alertas';

async function procesar(mensaje) {
  const chatId = mensaje?.chat?.id;
  const texto  = String(mensaje?.text || '').trim();
  if (!chatId || !texto || mensaje.chat.type !== 'private') return;     // solo chats privados
  const [cmd, arg] = texto.split(/\s+/, 2);
  const adminModel = require('../models/administrador.model');

  if (cmd === '/start' && arg) {
    const adminId = telegramModel.usarCodigo(arg);
    const admin = adminId ? adminModel.buscarPorId(adminId) : null;
    if (!admin) return responder(chatId, '⚠️ El código no es válido o ya venció. Genera uno nuevo en el panel: <b>Mi cuenta → Vincular Telegram</b>.');
    const nombre = [mensaje.from?.first_name, mensaje.from?.last_name].filter(Boolean).join(' ') || mensaje.from?.username || '';
    await telegramModel.vincular(admin.id, chatId, nombre);
    await require('../models/actividad.model').registrar(admin, 'Vinculó Telegram', `Alertas al chat de ${nombre || 'Telegram'}`, '');
    return responder(chatId, `✅ ¡Listo, <b>${esc(admin.nombre)}</b>! Desde ahora recibirás aquí las novedades que reporten las asesoras.\n\n${AYUDA}`);
  }

  const adminId = telegramModel.adminDeChat(chatId);
  if (!adminId) {
    return responder(chatId, '🔒 Este bot es privado del turnero GanaGana.\nSi eres administrador, vincúlalo desde el panel: <b>Mi cuenta → Vincular Telegram</b>.');
  }

  if (cmd === '/pendientes') {
    const abiertas = require('../models/novedad.model').listar({ estado: 'abiertas', limite: 20 });
    if (!abiertas.length) return responder(chatId, '✅ No hay novedades sin liberar.');
    return responder(chatId, `🔔 <b>${abiertas.length} novedad(es) sin liberar</b>\n\n` + abiertas.map(n =>
      `• <b>${formatTurno(n.turno)}</b> · Caja ${n.caja} · ${esc(horaCo(n.creadoEn))}\n  <i>${esc(n.descripcion.slice(0, 120))}</i>`).join('\n') + `\n\n👉 ${esc(URL_PANEL())}`);
  }
  if (cmd === '/hoy') {
    const e = require('../models/turno.model').getEstado();
    const porCaja = Object.entries(e.hoyPorCaja || {}).map(([c, n]) => `Caja ${c}: ${n}`).join(' · ') || 'sin turnos';
    return responder(chatId, `📊 <b>Resumen de hoy</b>\n\n🎟️ Turnos atendidos: <b>${e.turnosHoy}</b>\n🖥️ ${esc(porCaja)}\n⏭️ Próximo turno: <b>${formatTurno(e.contador)}</b>\n🔔 Novedades abiertas: <b>${Object.keys(e.novedades || {}).length}</b>`);
  }
  if (cmd === '/salir') {
    await telegramModel.desvincular(adminId);
    return responder(chatId, '👋 Listo: ya no recibirás alertas. Puedes volver a vincularte desde el panel.');
  }
  return responder(chatId, AYUDA);
}

async function bucle() {
  while (corriendo) {
    try {
      abortar = new AbortController();
      const r = await fetch(`${API}/bot${TOKEN}/getUpdates`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ offset: desplazamiento, timeout: POLL_SEG, allowed_updates: ['message'] }), signal: abortar.signal
      });
      const j = await r.json();
      if (!j.ok) throw new Error(j.description || `HTTP ${r.status}`);
      for (const u of j.result) {
        desplazamiento = u.update_id + 1;
        await procesar(u.message).catch(e => console.error('⚠️  Telegram (mensaje):', e.message));
      }
    } catch (e) {
      if (!corriendo) break;
      console.error('⚠️  Telegram (escuchar):', e.message);
      await new Promise(res => setTimeout(res, 5000));
    }
  }
}

/** Arranca el bot si hay token. Nunca lanza error (el turnero funciona igual sin Telegram). */
async function iniciar() {
  if (!TOKEN) { console.log('📱 Telegram: desactivado (falta TELEGRAM_BOT_TOKEN).'); return false; }
  try {
    const yo = await llamar('getMe');
    botUsuario = yo.username;
    await llamar('deleteWebhook', { drop_pending_updates: false }).catch(() => {});
    corriendo = true;
    bucle();
    console.log(`📱 Telegram: bot @${botUsuario} activo (${telegramModel.todos().length} administradores vinculados).`);
    return true;
  } catch (e) {
    console.error(`⚠️  Telegram: no se pudo activar el bot (${e.message}). Revisa TELEGRAM_BOT_TOKEN.`);
    return false;
  }
}

function detener() { corriendo = false; abortar?.abort(); }

/** Aviso del vigilante (algo falló o se recuperó) a todos los administradores vinculados. */
function alertarSistema(html) {
  if (!activo()) return;
  difundir(`🩺 <b>Estado del turnero</b>\n\n${html}\n\n🔎 ${esc(URL_PANEL())}/estado`).catch(() => {});
}

module.exports = { iniciar, detener, activo, usuario: () => botUsuario, alertarNovedad, avisarResuelta, alertarSistema, enviar, esc };
