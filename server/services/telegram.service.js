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
async function enviar(adminId, chatId, html, teclado) {
  try {
    const r = await llamar('sendMessage', { chat_id: chatId, text: html, parse_mode: 'HTML', disable_web_page_preview: true, ...(teclado ? { reply_markup: teclado } : {}) });
    return (r && r.message_id) || true;
  } catch (e) {
    console.error(`⚠️  Telegram: no se pudo avisar al administrador ${adminId} (${e.status || ''} ${e.message})`);
    if (e.status === 403 && adminId) await telegramModel.desvincular(adminId);
    return false;
  }
}

/** A todos los administradores vinculados. */
async function difundir(html, teclado) {
  if (!activo()) return 0;
  const r = await Promise.all(telegramModel.todos().map(d => enviar(d.adminId, d.chatId, html, teclado)));
  return r.filter(Boolean).length;
}
/** Igual, pero devuelve [{ chatId, messageId }] para poder editar después cada copia del mensaje. */
async function difundirConId(html, teclado) {
  if (!activo()) return [];
  const r = await Promise.all(telegramModel.todos().map(async d => ({ chatId: d.chatId, messageId: await enviar(d.adminId, d.chatId, html, teclado) })));
  return r.filter(x => typeof x.messageId === 'number');
}
/** Cambia el texto y los botones de un mensaje ya enviado. Si no cambió nada, Telegram responde error y se ignora. */
async function editar(chatId, messageId, html, teclado) {
  try {
    await llamar('editMessageText', { chat_id: chatId, message_id: messageId, text: html, parse_mode: 'HTML', disable_web_page_preview: true, reply_markup: teclado || { inline_keyboard: [] } });
  } catch (e) { if (!/not modified/i.test(e.message)) console.error('⚠  Telegram (editar):', e.message); }
}

// ── Alertas de ayuda ───────────────────────────────────────────────────────
// Cada ayuda se envía a todos los administradores con botones. Cuando alguien la toma o la resuelve, se EDITA el mismo mensaje en
// todos los chats (así nadie la atiende dos veces). Si nadie la toma, se repite (ver ayuda.service).
const mensajesAyuda = new Map();          // ayuda → [{ chatId, messageId }]  (en memoria: si Render se reinicia se pierde, no pasa nada)
function textoAyuda(n) {
  const estado = n.estado === 'liberado'
    ? `✅ <b>Resuelta</b> por ${esc(n.resueltoNombre || n.resueltoPor || 'un administrador')}${n.solucion ? `\n💬 ${esc(n.solucion)}` : ''}`
    : n.estado === 'pendiente' ? '⏳ Esperando que un administrador la tome'
    : `🙋 La atiende <b>${esc(n.atendidaNombre || n.atendidaPor || 'un administrador')}</b>`;
  const caja = n.estado === 'liberado' ? '' : n.bloquea ? '🔒 La caja está <b>detenida</b> hasta que se resuelva o la sueltes.' : '▶ La caja puede seguir atendiendo.';
  const glpi = n.glpiTicket ? `🎫 Ticket GLPI <b>#${esc(n.glpiTicket)}</b>`
    : n.glpiEstado === 'error' ? '⚠️ No se pudo crear el ticket en GLPI (se reintenta solo)'
    : n.glpiEstado === 'pendiente' ? '🎫 Creando el ticket en GLPI…' : '';
  return [
    '🆘 <b>Ayuda pedida en el turnero</b>', '',
    `🖥 Caja <b>${n.caja}</b>${n.asesora ? ` · 👤 ${esc(n.asesora)}` : ''} · ${n.turno != null ? `🎟 Turno <b>${formatTurno(n.turno)}</b>` : 'sin turno en atención'}`,
    `📂 ${esc(n.categoria || 'Sin categoría')}`,
    `🕒 ${esc(horaCo(n.creadoEn))}`,
    ...(n.descripcion ? ['', `📝 <i>${esc(n.descripcion)}</i>`] : []),
    '', estado, ...(caja ? [caja] : []), ...(glpi ? [glpi] : []),
    ...(n.estado === 'liberado' ? [] : ['', `👉 ${esc(URL_PANEL())}`])
  ].join('\n');
}
function tecladoAyuda(n) {
  if (n.estado === 'liberado') return { inline_keyboard: [] };
  const fila1 = [];
  if (n.estado === 'pendiente') fila1.push({ text: '🙋 Voy para allá', callback_data: `ay:${n.id}:camino` });
  fila1.push({ text: '✅ Resuelto', callback_data: `ay:${n.id}:resuelto` });
  const fila2 = [n.bloquea ? { text: '🔓 Soltar caja', callback_data: `ay:${n.id}:soltar` } : { text: '🔒 Retener caja', callback_data: `ay:${n.id}:retener` }];
  return { inline_keyboard: [fila1, fila2] };
}
function guardarRefs(id, refs) {
  mensajesAyuda.set(id, [...(mensajesAyuda.get(id) || []), ...refs]);
  if (mensajesAyuda.size > 200) mensajesAyuda.delete(mensajesAyuda.keys().next().value);
}
function alertarAyuda(n) {
  if (!activo()) return;
  difundirConId(textoAyuda(n), tecladoAyuda(n)).then(refs => guardarRefs(n.id, refs)).catch(() => {});
}
/** La ayuda cambió (la tomaron, la resolvieron, retuvieron la caja, salió el ticket): se actualiza el mensaje en todos los chats. */
function refrescarAyuda(n) {
  if (!activo() || !n) return;
  const refs = mensajesAyuda.get(n.id);
  if (!refs || !refs.length) {
    // El servidor se reinició y ya no recuerda los mensajes: al resolverla se avisa con uno nuevo
    if (n.estado === 'liberado') difundir(textoAyuda(n)).catch(() => {});
    return;
  }
  const html = textoAyuda(n), teclado = tecladoAyuda(n);
  Promise.all(refs.map(r => editar(r.chatId, r.messageId, html, teclado))).catch(() => {});
  if (n.estado === 'liberado') mensajesAyuda.delete(n.id);
}
/** Nadie la tomó: se vuelve a avisar (con los mismos botones). */
function recordarAyuda(n, minutos) {
  if (!activo()) return;
  difundirConId(`⏰ <b>Nadie ha tomado esta ayuda</b> (hace ${minutos} min)\n\n` + textoAyuda(n), tecladoAyuda(n))
    .then(refs => guardarRefs(n.id, refs)).catch(() => {});
}
// ── Mensajes que llegan al bot ─────────────────────────────────────────────
async function responder(chatId, html) {
  try { await llamar('sendMessage', { chat_id: chatId, text: html, parse_mode: 'HTML', disable_web_page_preview: true }); }
  catch (e) { console.error('⚠️  Telegram (responder):', e.message); }
}

const AYUDA = '📋 <b>Comandos</b>\n/pendientes — ayudas sin resolver\n/hoy — resumen del día\n/salir — dejar de recibir alertas';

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
    return responder(chatId, `✅ ¡Listo, <b>${esc(admin.nombre)}</b>! Desde ahora recibirás aquí las ayudas que pidan las asesoras (con botones para atenderlas).\n\n${AYUDA}`);
  }

  const adminId = telegramModel.adminDeChat(chatId);
  if (!adminId) {
    return responder(chatId, '🔒 Este bot es privado del turnero GanaGana.\nSi eres administrador, vincúlalo desde el panel: <b>Mi cuenta → Vincular Telegram</b>.');
  }

  if (cmd === '/pendientes') {
    const abiertas = require('../models/novedad.model').listar({ estado: 'abiertas', limite: 20 });
    if (!abiertas.length) return responder(chatId, '✅ No hay ayudas sin resolver.');
    return responder(chatId, `🆘 <b>${abiertas.length} ayuda(s) sin resolver</b>\n\n` + abiertas.map(n =>
      `• Caja <b>${n.caja}</b>${n.turno != null ? ` · ${formatTurno(n.turno)}` : ''} · ${esc(n.categoria || 'Sin categoría')} · ${n.estado === 'pendiente' ? '⏳ esperando' : `🙋 la atiende ${esc(n.atendidaNombre || n.atendidaPor)}`} · ${esc(horaCo(n.creadoEn))}${n.descripcion ? `\n  <i>${esc(n.descripcion.slice(0, 120))}</i>` : ''}`).join('\n') + `\n\n👉 ${esc(URL_PANEL())}`);
  }
  if (cmd === '/hoy') {
    const e = require('../models/turno.model').getEstado();
    const porCaja = Object.entries(e.hoyPorCaja || {}).map(([c, n]) => `Caja ${c}: ${n}`).join(' · ') || 'sin turnos';
    return responder(chatId, `📊 <b>Resumen de hoy</b>\n\n🎟️ Turnos atendidos: <b>${e.turnosHoy}</b>\n🖥️ ${esc(porCaja)}\n⏭️ Próximo turno: <b>${formatTurno(e.contador)}</b>\n🆘 Ayudas abiertas: <b>${Object.keys(e.novedades || {}).length}</b>`);
  }
  if (cmd === '/salir') {
    await telegramModel.desvincular(adminId);
    return responder(chatId, '👋 Listo: ya no recibirás alertas. Puedes volver a vincularte desde el panel.');
  }
  return responder(chatId, AYUDA);
}

/** Un administrador tocó un botón del mensaje de ayuda. Solo los chats vinculados pueden usarlos. */
async function procesarCallback(cb) {
  const chatId = cb?.message?.chat?.id;
  const contestar = (texto, alerta = false) => llamar('answerCallbackQuery', { callback_query_id: cb.id, text: String(texto).slice(0, 190), show_alert: alerta }).catch(() => {});
  const adminId = chatId && cb.message.chat.type === 'private' ? telegramModel.adminDeChat(chatId) : null;
  const admin = adminId ? require('../models/administrador.model').buscarPorId(adminId) : null;
  if (!admin) return contestar('🔒 No autorizado.', true);
  const m = /^ay:(\d{1,12}):(camino|resuelto|retener|soltar)$/.exec(String(cb.data || ''));
  if (!m) return contestar('Opción no válida.');
  const id = Number(m[1]), accion = m[2], ayuda = require('./ayuda.service');
  try {
    const n = accion === 'camino' ? await ayuda.tomar(id, admin, 'telegram')
      : accion === 'resuelto' ? await ayuda.resolver(id, admin, '', 'telegram')
      : await ayuda.fijarBloqueo(id, accion === 'retener', admin, 'telegram');
    await contestar({ camino: '🙋 Quedó asignada a ti.', resuelto: '✅ Marcada como resuelta.', retener: '🔒 Caja retenida.', soltar: '🔓 Caja suelta.' }[accion]);
    await editar(chatId, cb.message.message_id, textoAyuda(n), tecladoAyuda(n));     // también este mensaje, por si el servidor se reinició
  } catch (e) {
    if (!e.code) console.error('⚠  Telegram (botón):', e.message);
    await contestar(e.code ? e.message : 'No se pudo. Inténtalo desde el panel.', true);
  }
}
async function bucle() {
  while (corriendo) {
    try {
      abortar = new AbortController();
      const r = await fetch(`${API}/bot${TOKEN}/getUpdates`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ offset: desplazamiento, timeout: POLL_SEG, allowed_updates: ['message', 'callback_query'] }), signal: abortar.signal
      });
      const j = await r.json();
      if (!j.ok) throw new Error(j.description || `HTTP ${r.status}`);
      for (const u of j.result) {
        desplazamiento = u.update_id + 1;
        if (u.callback_query) await procesarCallback(u.callback_query).catch(e => console.error('Telegram (boton):', e.message));
        else await procesar(u.message).catch(e => console.error('Telegram (mensaje):', e.message));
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

module.exports = { iniciar, detener, activo, usuario: () => botUsuario, alertarAyuda, refrescarAyuda, recordarAyuda, alertarSistema, enviar, esc, difundir };
