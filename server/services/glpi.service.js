/**
 * services/glpi.service.js — Crea el ticket en GLPI cuando una asesora pide ayuda (para que no reporte dos veces).
 *
 * Usa la API REST de GLPI (apirest.php):  initSession → POST /Ticket → killSession.
 * Variables de entorno (Render → Environment Group). Sin las tres primeras, la integración queda APAGADA y todo lo demás funciona igual:
 *   GLPI_URL          dirección de GLPI, ej. https://glpi.miempresa.com   (en producción debe ser https)
 *   GLPI_APP_TOKEN    "token de aplicación" (GLPI → Configuración → General → API → Clientes de la API)
 *   GLPI_USER_TOKEN   "token de API" del usuario de servicio (GLPI → Preferencias del usuario → Claves de acceso remoto)
 *   GLPI_ENTIDAD_ID   (opcional) entidad donde se crean los tickets
 *   GLPI_CATEGORIA_ID (opcional) categoría ITIL por defecto
 *   GLPI_TIPO         (opcional) 1 = incidente (por defecto), 2 = solicitud
 *
 * Seguridad: el texto de la asesora se escapa (no se puede inyectar HTML en GLPI); los tokens nunca se escriben en los logs;
 * cada llamada tiene un tope de 8 s para no colgar el turnero.
 */
const TIMEOUT_MS = 8000;
const entero = v => { const n = parseInt(v, 10); return Number.isInteger(n) && n > 0 ? n : null; };
const esc = t => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Configuración leída del entorno, o null si la integración está apagada o mal configurada. */
function config() {
  const url = String(process.env.GLPI_URL || '').trim().replace(/\/+$/, '');
  const app = String(process.env.GLPI_APP_TOKEN || '').trim();
  const user = String(process.env.GLPI_USER_TOKEN || '').trim();
  if (!url || !app || !user) return null;
  let u;
  try { u = new URL(url); } catch { return null; }
  const permitido = u.protocol === 'https:' || (process.env.NODE_ENV !== 'production' && u.protocol === 'http:');   // http solo en pruebas
  if (!permitido) return null;
  const base = /apirest\.php$/i.test(u.pathname) ? url : `${url}/apirest.php`;
  return { base, app, user, entidad: entero(process.env.GLPI_ENTIDAD_ID), categoria: entero(process.env.GLPI_CATEGORIA_ID), tipo: entero(process.env.GLPI_TIPO) || 1 };
}
const activo = () => !!config();

/** Llamada a la API. Nunca incluye los tokens en el error. */
async function llamar(cfg, ruta, { metodo = 'GET', sesion = '', cuerpo } = {}) {
  const headers = { 'App-Token': cfg.app, 'Content-Type': 'application/json' };
  if (sesion) headers['Session-Token'] = sesion; else headers.Authorization = `user_token ${cfg.user}`;
  let r;
  try {
    r = await fetch(`${cfg.base}${ruta}`, { method: metodo, headers, body: cuerpo ? JSON.stringify(cuerpo) : undefined, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (e) {
    throw new Error(e.name === 'TimeoutError' ? 'GLPI no respondió a tiempo' : 'No se pudo conectar con GLPI');
  }
  let datos = null;
  try { datos = await r.json(); } catch { /* sin cuerpo */ }
  if (!r.ok) {
    const motivo = Array.isArray(datos) ? String(datos[0] || '') : '';
    throw new Error(`GLPI respondió ${r.status}${motivo ? ' (' + motivo.slice(0, 60) + ')' : ''}`);
  }
  return datos;
}

/** Abre una sesión, ejecuta `fn` y siempre la cierra. */
async function conSesion(fn) {
  const cfg = config();
  if (!cfg) throw new Error('La integración con GLPI no está configurada');
  const r = await llamar(cfg, '/initSession');
  const sesion = r && r.session_token;
  if (!sesion) throw new Error('GLPI no entregó una sesión (revisa los tokens)');
  try { return await fn(cfg, sesion); }
  finally { llamar(cfg, '/killSession', { sesion }).catch(() => {}); }
}

const horaCo = iso => new Date(iso).toLocaleString('es-CO', { timeZone: 'America/Bogota', hour12: true, hour: 'numeric', minute: '2-digit', day: '2-digit', month: 'short' });

/** Texto del ticket a partir de la ayuda. */
function armarTicket(n, cfg) {
  const turno = n.turno != null ? `Turno ${n.turno}` : 'Sin turno en atención';
  const lineas = [
    `<p><b>Ayuda pedida desde el turnero</b></p>`,
    `<p>Caja: <b>${esc(n.caja)}</b> · ${esc(turno)}<br>Categoría: <b>${esc(n.categoria || 'Sin categoría')}</b><br>Hora: ${esc(horaCo(n.creadoEn))}<br>` +
      `${n.bloquea ? 'La caja está <b>detenida</b> hasta que se resuelva.' : 'La caja puede seguir atendiendo.'}</p>`
  ];
  if (n.descripcion) lineas.push(`<p>Mensaje de la asesora:<br><i>${esc(n.descripcion)}</i></p>`);
  const input = {
    name: `[Turnero] Caja ${n.caja} · ${n.categoria || 'Ayuda'}`.slice(0, 200),
    content: lineas.join(''),
    type: cfg.tipo,
    urgency: n.bloquea ? 4 : 3
  };
  if (cfg.entidad) input.entities_id = cfg.entidad;
  if (cfg.categoria) input.itilcategories_id = cfg.categoria;
  return input;
}

/** Crea el ticket y devuelve su número (texto). Lanza Error con un mensaje legible si falla. */
async function crearTicket(n) {
  return conSesion(async (cfg, sesion) => {
    const r = await llamar(cfg, '/Ticket', { metodo: 'POST', sesion, cuerpo: { input: armarTicket(n, cfg) } });
    const id = r && (Array.isArray(r) ? r[0]?.id : r.id);
    if (!id) throw new Error('GLPI no devolvió el número del ticket');
    return String(id);
  });
}

/** Agrega un seguimiento al ticket (por ejemplo, quién atiende o que se resolvió). Mejor esfuerzo: nunca lanza error. */
async function seguimiento(n, texto) {
  if (!n || !n.glpiTicket || !activo()) return false;
  try {
    await conSesion((cfg, sesion) => llamar(cfg, '/ITILFollowup', { metodo: 'POST', sesion,
      cuerpo: { input: { itemtype: 'Ticket', items_id: Number(n.glpiTicket), content: `<p>${esc(texto)}</p>` } } }));
    return true;
  } catch (e) {
    console.error(`⚠  GLPI (seguimiento del ticket ${n.glpiTicket}): ${e.message}`);
    return false;
  }
}

/**
 * Prueba de conexión desde el panel: abre sesión y crea UN ticket de PRUEBA (no toca ninguna ayuda).
 * Dice en qué paso falló. Los errores nunca incluyen los tokens.
 */
async function probar() {
  const cfg = config();
  if (!cfg) return { ok: false, paso: 'configuración', error: 'Faltan GLPI_URL, GLPI_APP_TOKEN o GLPI_USER_TOKEN en Render (o la dirección no es https).' };
  let sesion;
  try {
    const r = await llamar(cfg, '/initSession');
    sesion = r && r.session_token;
    if (!sesion) throw new Error('GLPI no entregó una sesión (revisa los tokens)');
  } catch (e) { return { ok: false, paso: 'conexión y tokens', error: e.message }; }
  try {
    const input = { name: '[Turnero] PRUEBA de conexión (puedes cerrar este ticket)', content: '<p>Ticket de prueba creado desde el panel del turnero GanaGana para comprobar la conexión con GLPI. Puedes cerrarlo.</p>', type: cfg.tipo, urgency: 1 };
    if (cfg.entidad) input.entities_id = cfg.entidad;
    if (cfg.categoria) input.itilcategories_id = cfg.categoria;
    const r = await llamar(cfg, '/Ticket', { metodo: 'POST', sesion, cuerpo: { input } });
    const id = r && (Array.isArray(r) ? r[0]?.id : r.id);
    if (!id) throw new Error('GLPI no devolvió el número del ticket');
    return { ok: true, ticket: String(id) };
  } catch (e) { return { ok: false, paso: 'crear el ticket', error: e.message }; }
  finally { llamar(cfg, '/killSession', { sesion }).catch(() => {}); }
}
module.exports = { activo, crearTicket, seguimiento, armarTicket, config, probar };
