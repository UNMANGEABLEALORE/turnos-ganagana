/**
 * services/vigilancia.service.js — Vigilante INTERNO: revisa cada 30 s que todo funcione y avisa por Telegram.
 *
 * Revisa: base de datos (y cuánto tarda), tiempo real (Socket.IO), TV, cajas, memoria, bot de Telegram y ayudas de las cajas.
 * Avisa a los administradores vinculados en Telegram cuando algo FALLA y cuando se RECUPERA.
 * TV y cajas solo se vigilan en horario de atención: el horario de servicio del panel si está activo; si no, 6:00 a. m. – 11:00 p. m. (hora de Colombia).
 *
 * Si Render se cae, este vigilante se cae con él: para eso está el vigilante EXTERNO en Supabase
 * (server/database/vigilante.sql), que revisa /api/salud desde fuera.
 */
const db = require('../config/postgres');
const store = require('../models/store');
const configModel = require('../models/configuracion.model');
const novedadModel = require('../models/novedad.model');
const { calcularPresencia } = require('../models/presencia.model');
const { ahoraLocal } = require('./jornada.service');

const INTERVALO_MS = parseInt(process.env.VIGILANCIA_INTERVALO_MS) || 30_000;
const HORARIO_BASE = { desde: process.env.HORARIO_DESDE || '06:00', hasta: process.env.HORARIO_HASTA || '23:00' };
/** Horario de atención: el del panel (Seguridad y horario) si está activo; si no, HORARIO_DESDE/HASTA (6:00 – 23:00 por defecto). */
const horarioAtencion = () => { const h = require('../models/configuracion.model').getHorario(); return h.activo ? { desde: h.inicio, hasta: h.fin } : HORARIO_BASE; };
const HISTORIAL_MAX = Math.ceil(24 * 3600_000 / INTERVALO_MS);   // 24 horas
const LENTO_MS = 1500;                                            // base de datos lenta
const MEMORIA_ALTA_MB = 400;                                      // Render gratis tiene 512 MB

const INICIO = Date.now();
let io = null;
let ultima = null;                // última revisión completa
const historial = [];             // [{ t, estado: 'ok'|'aviso'|'falla', fallas: [...] }]
const eventos = [];               // últimos avisos y recuperaciones (para la página y el diagnóstico)
const estadoPrevio = {};          // componente → 'ok' | 'aviso' | 'falla'
const malasSeguidas = {};         // componente → revisiones seguidas en falla (para no avisar por un parpadeo)
let temporizador = null;

const enHorario = () => { const h = ahoraLocal().hora, w = horarioAtencion(); return h >= w.desde && h < w.hasta; };

async function revisarBaseDeDatos() {
  if (!db.configurado()) return { estado: 'aviso', detalle: 'Sin DATABASE_URL: los datos están solo en el archivo local (se pierden si Render reinicia).' };
  if (!db.conectado() || !store.enDb()) return { estado: 'falla', detalle: 'La base de datos (Supabase) no está conectada. El turnero sigue con el archivo local.' };
  const t0 = Date.now();
  try {
    await Promise.race([db.consulta('SELECT 1'), new Promise((_, rej) => setTimeout(() => rej(new Error('no respondió en 8 s')), 8000))]);
    const ms = Date.now() - t0;
    return ms > LENTO_MS ? { estado: 'aviso', ms, detalle: `Supabase responde lento (${ms} ms).` } : { estado: 'ok', ms, detalle: `Responde en ${ms} ms.` };
  } catch (e) {
    return { estado: 'falla', ms: Date.now() - t0, detalle: `Supabase no responde (${e.code || e.message}).` };
  }
}

/** Hace una revisión completa. Devuelve el resultado (también lo guarda). */
async function revisar() {
  const ahora = Date.now();
  const horario = enHorario();
  const numCajas = configModel.getNumCajas();
  const p = calcularPresencia(numCajas);
  const telegram = require('./telegram.service');
  const mem = Math.round(process.memoryUsage().rss / 1048576);

  const componentes = {
    servidor: { nombre: 'Servidor (Render)', estado: 'ok', detalle: `Encendido hace ${formatoDuracion(process.uptime() * 1000)} · ${mem} MB de memoria` },
    baseDatos: { nombre: 'Base de datos (Supabase)', ...(await revisarBaseDeDatos()) },
    tiempoReal: { nombre: 'Tiempo real (sockets)', estado: io ? 'ok' : 'falla', detalle: io ? `${io.engine?.clientsCount ?? 0} equipos conectados` : 'Socket.IO no está activo' },
    pantalla: (() => {
      // Desconectada en horario = AVISO (el turnero funciona; solo falta abrir /pantalla). Igual llega el Telegram.
      // Con varias TV: aviso si falta alguna (en horario), si ninguna tiene voz o si dos o más hablan a la vez (se oye eco).
      const esperadas = configModel.getPantallasEsperadas(), { cantidad, conVoz } = p.pantalla;
      const nombre = esperadas > 1 ? `Pantallas de la TV (${esperadas})` : 'Pantalla de la TV';
      if (p.pantalla.falla) return { nombre, estado: 'falla', detalle: p.pantalla.detalle };
      if (!cantidad) return { nombre, estado: horario ? 'aviso' : 'apagado', detalle: horario ? 'No está conectada en horario de atención' : 'Fuera de horario' };
      const texto = `${cantidad} de ${esperadas} conectada${esperadas > 1 ? 's' : ''} · ${conVoz} con voz`;
      if (horario && cantidad < esperadas) return { nombre, estado: 'aviso', detalle: `Falta ${esperadas - cantidad} pantalla: ${texto}` };
      if (conVoz === 0) return { nombre, estado: 'aviso', detalle: `Ninguna TV tiene voz (todas con ?voz=no): ${texto}` };
      if (conVoz > 1) return { nombre, estado: 'aviso', detalle: `${conVoz} TV hablan a la vez y puede oírse eco: abre las demás con /pantalla?voz=no · ${texto}` };
      return { nombre, estado: 'ok', detalle: esperadas > 1 ? texto : 'Conectada' };
    })(),
    telegram: {
      nombre: 'Alertas por Telegram',
      estado: telegram.activo() ? 'ok' : 'aviso',
      detalle: telegram.activo() ? `Bot @${telegram.usuario()} activo · ${require('../models/telegram.model').todos().length} administradores vinculados` : 'Bot inactivo (falta TELEGRAM_BOT_TOKEN): no llegarán alertas al celular'
    }
  };
  if (mem > MEMORIA_ALTA_MB) { componentes.servidor.estado = 'aviso'; componentes.servidor.detalle += ' (memoria alta)'; }

  const cajas = {};
  for (let i = 1; i <= numCajas; i++) {
    const c = p.cajas[i];
    cajas[i] = { estado: c.falla ? 'falla' : c.conectada ? 'ok' : 'apagado', detalle: c.falla ? c.detalle : c.conectada ? 'En uso' : 'Sin abrir' };
  }
  const cajasConFalla = Object.entries(cajas).filter(([, c]) => c.estado === 'falla').map(([n]) => Number(n));
  componentes.cajas = {
    nombre: 'Cajas',
    estado: cajasConFalla.length && horario ? 'falla' : 'ok',
    detalle: `${Object.values(cajas).filter(c => c.estado === 'ok').length} de ${numCajas} en uso` + (cajasConFalla.length ? ` · sin respuesta: Caja ${cajasConFalla.join(', ')}` : '')
  };
  const abiertas = novedadModel.pendientes();
  componentes.novedades = { nombre: 'Ayudas de las cajas', estado: abiertas ? 'aviso' : 'ok', detalle: abiertas ? `${abiertas} sin resolver` : 'Ninguna pendiente' };

  // Estado general: falla > aviso > ok (lo "apagado" no cuenta)
  const lista = Object.values(componentes);
  const general = lista.some(c => c.estado === 'falla') ? 'falla' : lista.some(c => c.estado === 'aviso') ? 'aviso' : 'ok';

  ultima = { t: new Date(ahora).toISOString(), general, horario, componentes, cajas };
  // "Caído" de verdad = falla el núcleo (servidor, base de datos o sockets). La TV o una caja apagada no bajan la disponibilidad.
  const nucleoCaido = ['servidor', 'baseDatos', 'tiempoReal'].some(k => componentes[k]?.estado === 'falla');
  historial.push({ t: ahora, estado: nucleoCaido ? 'falla' : general === 'ok' ? 'ok' : 'aviso', fallas: Object.entries(componentes).filter(([, c]) => c.estado === 'falla').map(([k]) => k) });
  if (historial.length > HISTORIAL_MAX) historial.splice(0, historial.length - HISTORIAL_MAX);

  avisarCambios(componentes);
  return ultima;
}

/** Envía por Telegram los cambios importantes (falla confirmada en 2 revisiones seguidas, y recuperación). */
function avisarCambios(componentes) {
  const telegram = require('./telegram.service');
  for (const [clave, c] of Object.entries(componentes)) {
    if (clave === 'novedades' || clave === 'telegram') continue;           // las novedades ya avisan por su lado
    const antes = estadoPrevio[clave] || 'ok';
    // "Mala" = falla, o la TV desconectada en horario (es aviso, pero conviene saberlo)
    const mala = c.estado === 'falla' || (clave === 'pantalla' && c.estado === 'aviso');
    malasSeguidas[clave] = mala ? (malasSeguidas[clave] || 0) + 1 : 0;
    const confirmada = malasSeguidas[clave] >= 2;
    if (confirmada && antes !== 'mala') {
      estadoPrevio[clave] = 'mala';
      registrar(c.estado, c.nombre, c.detalle);
      const titulo = c.estado === 'falla' ? `🚨 <b>${telegram.esc(c.nombre)}: FALLA</b>` : `⚠️ <b>${telegram.esc(c.nombre)}: desconectada</b>`;
      telegram.alertarSistema?.(`${titulo}\n${telegram.esc(c.detalle)}\n\n${PRIMER_PASO[clave] || ''}`);
    } else if (!mala && antes === 'mala') {
      estadoPrevio[clave] = c.estado;
      registrar('recuperado', c.nombre, c.detalle);
      telegram.alertarSistema?.(`✅ <b>${telegram.esc(c.nombre)}: funcionando otra vez</b>\n${telegram.esc(c.detalle)}`);
    } else if (!mala) {
      estadoPrevio[clave] = c.estado;
    }
  }
}

// Primer paso a seguir según qué falló (el detalle completo está en el README, sección "Guía de emergencia")
const PRIMER_PASO = {
  baseDatos: '👉 Abre supabase.com → tu proyecto: revisa que no esté en pausa. El turnero sigue funcionando con el archivo local.',
  tiempoReal: '👉 Reinicia el servicio en Render (Manual Deploy → Restart).',
  pantalla: '👉 Revisa que la TV esté encendida, con internet y con /pantalla abierta (se activa sola; si sale el aviso 🔇, toca la pantalla una vez).',
  cajas: '👉 Revisa el internet de esa caja y recarga la página (F5).',
  servidor: '👉 Revisa los Logs en Render.'
};

function registrar(tipo, componente, detalle) {
  eventos.unshift({ t: new Date().toISOString(), tipo, componente, detalle });
  if (eventos.length > 50) eventos.length = 50;
  console.log(`${tipo === 'falla' ? '🚨' : tipo === 'aviso' ? '⚠️' : '✅'} Vigilancia: ${componente} — ${detalle}`);
}

function formatoDuracion(ms) {
  const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d ? `${d} d ${h} h` : h ? `${h} h ${m} min` : `${m} min`;
}

/** Disponibilidad de las últimas 24 h y franjas de 10 minutos (para la línea de tiempo). */
function resumen() {
  const total = historial.length;
  const okN = historial.filter(h => h.estado !== 'falla').length;
  const franjas = [];
  const FRANJA = 10 * 60_000;
  for (const h of historial) {
    const k = Math.floor(h.t / FRANJA) * FRANJA;
    const f = franjas[franjas.length - 1];
    if (f && f.t === k) { f.n++; if (h.estado === 'falla') f.fallas++; else if (h.estado === 'aviso') f.avisos++; }
    else franjas.push({ t: k, n: 1, fallas: h.estado === 'falla' ? 1 : 0, avisos: h.estado === 'aviso' ? 1 : 0 });
  }
  return { disponibilidad: total ? +(okN / total * 100).toFixed(2) : null, revisiones: total, franjas };
}

/** Todo junto para la página /admin/estado. */
function estado() {
  return {
    ok: true, ultima, eventos, ...resumen(),
    intervaloSeg: INTERVALO_MS / 1000, horario: horarioAtencion(), encendidoDesde: new Date(INICIO).toISOString(),
    version: require('../package.json').version
  };
}

/** Texto para copiar y pegar en el chat de soporte. */
function diagnostico() {
  const e = ultima || {};
  const lineas = [
    `DIAGNÓSTICO TURNERO GANAGANA — ${new Date().toLocaleString('es-CO', { timeZone: 'America/Bogota', hour12: true })}`,
    `Estado general: ${String(e.general || 'sin datos').toUpperCase()} · horario de atención: ${e.horario ? 'sí' : 'no'}`,
    `Encendido desde: ${new Date(INICIO).toISOString()} · en Render: ${process.env.RENDER ? 'sí' : 'no'} · Node ${process.version}`,
    ''
  ];
  for (const c of Object.values(e.componentes || {})) lineas.push(`[${c.estado.toUpperCase()}] ${c.nombre}: ${c.detalle}`);
  lineas.push('', 'Cajas: ' + Object.entries(e.cajas || {}).map(([n, c]) => `${n}=${c.estado}`).join(' · '));
  const r = resumen();
  lineas.push(`Disponibilidad 24 h: ${r.disponibilidad ?? '—'} % (${r.revisiones} revisiones)`, '', 'Últimos eventos:');
  for (const ev of eventos.slice(0, 10)) lineas.push(`  ${ev.t} · ${ev.tipo} · ${ev.componente}: ${ev.detalle}`);
  if (!eventos.length) lineas.push('  (ninguno)');
  return lineas.join('\n');
}

function iniciar(instanciaIo) {
  io = instanciaIo;
  revisar().catch(e => console.error('⚠️  Vigilancia:', e.message));
  temporizador = setInterval(() => revisar().catch(e => console.error('⚠️  Vigilancia:', e.message)), INTERVALO_MS);
  temporizador.unref();
  console.log(`🩺 Vigilancia interna: revisa cada ${INTERVALO_MS / 1000} s.`);
}

function detener() { clearInterval(temporizador); }

/** Resumen corto y público para /api/salud (lo lee el vigilante externo de Supabase). */
function saludPublica() {
  const c = ultima?.componentes || {};
  return { general: ultima?.general || 'iniciando', db: c.baseDatos?.estado || 'iniciando', tv: c.pantalla?.estado || 'iniciando', cajas: c.cajas?.estado || 'iniciando' };
}

module.exports = { iniciar, detener, revisar, estado, diagnostico, saludPublica };
