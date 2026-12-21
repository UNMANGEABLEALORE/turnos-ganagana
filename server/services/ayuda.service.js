/**
 * services/ayuda.service.js — Todo lo que pasa con una petición de ayuda, venga de donde venga (caja, panel o Telegram).
 *
 *   pedir      la asesora elige una categoría (y, si quiere, escribe qué pasa)  → se guarda, avisa a Telegram y crea el ticket en GLPI
 *   tomar      un administrador dice "voy para allá"
 *   resolver   un administrador la resuelve (suelta la caja si estaba detenida)
 *   bloqueo    un administrador retiene o suelta la caja sin resolver
 *   recordatorio  si nadie la toma en 2 minutos, Telegram vuelve a avisar (máx. 5 veces)
 *   GLPI       si el ticket no se pudo crear, se reintenta solo cada minuto (máx. 5 veces)
 *
 * Cada acción: se guarda primero, luego se avisa a las cajas / paneles, a Telegram y a GLPI.
 */
const novedadModel = require('../models/novedad.model');
const configModel  = require('../models/configuracion.model');
const turnoModel   = require('../models/turno.model');
const actividad    = require('../models/actividad.model');
const tiempoReal   = require('./tiempoReal.service');
const glpi         = require('./glpi.service');
const { formatTurno } = require('../utils/turno');

const RECORDAR_MS = parseInt(process.env.AYUDA_RECORDAR_MS) || 120_000;
const REVISAR_MS  = parseInt(process.env.AYUDA_REVISAR_MS)  || 15_000;
const MAX_RECORDATORIOS = 5;
const GLPI_REINTENTO_MS = parseInt(process.env.GLPI_REINTENTO_MS) || 60_000;
const GLPI_MAX_INTENTOS = 5;

const telegram = () => require('./telegram.service');     // perezoso: Telegram también usa este servicio
const errorCon = (msg, code) => Object.assign(new Error(msg), { code });
const detalleTurno = n => (n.turno != null ? `turno ${formatTurno(n.turno)}` : 'sin turno');

/** Avisa a los paneles y a las cajas que el estado de las ayudas cambió. */
function difundir() {
  tiempoReal.emitirAdmins('novedades_actualizadas', { pendientes: novedadModel.pendientes() });
  tiempoReal.emitir('estado_actualizado', turnoModel.getEstado());
}

// ── Categorías ───────────────────────────────────────────────────────────────
/** Valida la lista que envía el panel. Devuelve { lista } o { error }. */
function validarCategorias(entrada) {
  if (!Array.isArray(entrada) || entrada.length < 1 || entrada.length > configModel.MAX_CATEGORIAS_AYUDA) {
    return { error: `Debe haber entre 1 y ${configModel.MAX_CATEGORIAS_AYUDA} categorías.` };
  }
  const usados = new Set(), lista = [];
  for (const c of entrada) {
    if (!c || typeof c !== 'object' || typeof c.nombre !== 'string') return { error: 'Categoría inválida.' };
    const nombre = novedadModel.limpiar(c.nombre, 61);
    if (nombre.length < 3 || nombre.length > 60) return { error: 'El nombre de cada categoría debe tener entre 3 y 60 caracteres.' };
    if (typeof c.bloquea !== 'boolean' || (c.exigeTexto !== undefined && typeof c.exigeTexto !== 'boolean')) return { error: 'Categoría inválida.' };
    let id = typeof c.id === 'string' && /^[a-z0-9_-]{2,24}$/.test(c.id) ? c.id
      : nombre.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'cat';
    for (let i = 2; usados.has(id); i++) id = `${id.slice(0, 20)}-${i}`;
    usados.add(id);
    lista.push({ id, nombre, bloquea: c.bloquea, exigeTexto: c.exigeTexto === true });
  }
  return { lista };
}
async function guardarCategorias(entrada, admin, ip = '') {
  const r = validarCategorias(entrada);
  if (r.error) throw errorCon(r.error, 'VALIDACION');
  configModel.setCategoriasAyuda(r.lista);
  tiempoReal.emitir('config_actualizada', configModel.getConfigPublica());     // las cajas ven la lista nueva al instante
  await actividad.registrar(admin, 'Cambió las categorías de ayuda', r.lista.map(c => `${c.nombre}${c.bloquea ? ' (bloquea)' : ''}`).join(' · ').slice(0, 300), ip);
  return r.lista;
}

// ── Pedir ayuda (asesora) ────────────────────────────────────────────────────
/** Lanza Error con code VALIDACION | DUPLICADO | BD. */
async function pedir({ caja, categoriaId, texto, asesora = '' }) {
  const cat = configModel.getCategoriasAyuda().find(c => c.id === categoriaId);
  if (!cat) throw errorCon('Elige qué tipo de ayuda necesitas.', 'VALIDACION');
  const t = novedadModel.limpiar(texto, novedadModel.MAX_DESCRIPCION + 1);
  if (cat.exigeTexto && t.length < 5) throw errorCon('Cuéntanos qué pasa (mínimo 5 caracteres).', 'VALIDACION');
  const actual = turnoModel.turnoActualDeCaja(caja);
  const n = await novedadModel.crear({ caja, turno: actual ? actual.turno : null, turnoId: actual ? actual.id : null,
    descripcion: t, categoria: cat.nombre, bloquea: cat.bloquea, asesora });
  difundir();
  tiempoReal.emitirAdmins('novedad_nueva', { id: n.id, turno: n.turno, caja: n.caja, pendientes: novedadModel.pendientes() });
  telegram().alertarAyuda?.(n);
  intentarGlpi(n);                                                              // sin esperar: la asesora no debe esperar a GLPI
  console.log(`🆘 Ayuda #${n.id}: caja ${n.caja} · ${detalleTurno(n)} · ${n.categoria}${n.bloquea ? ' (bloquea)' : ''}`);
  return n;
}

// ── Acciones de los administradores (panel o Telegram) ──────────────────────
const via = v => (v === 'telegram' ? ' (desde Telegram)' : '');
async function tomar(id, admin, origen = 'panel') {
  const n = await novedadModel.tomar(id, admin);
  await actividad.registrar(admin, 'Tomó una ayuda', `Caja ${n.caja} · ${n.categoria}${via(origen)}`, '');
  difundir(); telegram().refrescarAyuda?.(n);
  glpi.seguimiento(n, `${admin.nombre} va para la caja ${n.caja} (turnero).`);
  return n;
}
async function resolver(id, admin, solucion = '', origen = 'panel') {
  const texto = (typeof solucion === 'string' && solucion.trim()) || `Resuelta por ${admin.nombre}${via(origen)}.`;
  const n = await novedadModel.liberar(id, texto, admin);
  await actividad.registrar(admin, 'Resolvió una ayuda', `Caja ${n.caja} · ${n.categoria}: ${n.solucion.slice(0, 200)}`, '');
  difundir();
  tiempoReal.emitirACaja(n.caja, 'novedad_resuelta', { caja: n.caja, turno: n.turno, solucion: n.solucion, resueltoPor: n.resueltoNombre || n.resueltoPor });
  telegram().refrescarAyuda?.(n);
  glpi.seguimiento(n, `Resuelta por ${admin.nombre}: ${n.solucion}`);
  return n;
}
async function fijarBloqueo(id, bloquea, admin, origen = 'panel') {
  const n = await novedadModel.cambiarBloqueo(id, bloquea);
  await actividad.registrar(admin, bloquea ? 'Retuvo una caja' : 'Soltó una caja', `Caja ${n.caja} · ${n.categoria}${via(origen)}`, '');
  difundir(); telegram().refrescarAyuda?.(n);
  return n;
}

// ── GLPI ─────────────────────────────────────────────────────────────────────
const intentosGlpi = new Map();    // ayuda → { n, ultimo }
const creandoGlpi = new Set();     // candado: nunca dos tickets para la misma ayuda
async function intentarGlpi(n) {
  if (!glpi.activo() || n.glpiTicket || creandoGlpi.has(n.id)) return;
  const k = intentosGlpi.get(n.id) || { n: 0, ultimo: 0 };
  if (k.n >= GLPI_MAX_INTENTOS) return;
  creandoGlpi.add(n.id);
  k.n++; k.ultimo = Date.now(); intentosGlpi.set(n.id, k);
  try {
    if (n.glpiEstado === '') await novedadModel.registrarGlpi(n.id, { estado: 'pendiente' });
    const ticket = await glpi.crearTicket(n);
    const m = await novedadModel.registrarGlpi(n.id, { ticket, estado: 'creado' });
    intentosGlpi.delete(n.id);
    console.log(`🎫 GLPI: ticket #${ticket} creado para la ayuda ${n.id}`);
    difundir(); telegram().refrescarAyuda?.(m);
    if (m && m.estado === 'liberado') glpi.seguimiento(m, `Resuelta: ${m.solucion}`);
  } catch (e) {
    await novedadModel.registrarGlpi(n.id, { ticket: '', estado: 'error' }).catch(() => {});
    console.error(`⚠  GLPI (ayuda ${n.id}, intento ${k.n} de ${GLPI_MAX_INTENTOS}): ${e.message}`);
    difundir();
  } finally {
    creandoGlpi.delete(n.id);
  }
}

// ── Recordatorios y reintentos ───────────────────────────────────────────────
const recordados = new Map();      // ayuda → { n, ultimo }
let timer = null;
function revisar() {
  const ahora = Date.now();
  for (const n of novedadModel.listar({ limite: 300 })) {
    if (n.estado === 'pendiente') {
      const r = recordados.get(n.id) || { n: 0, ultimo: Date.parse(n.creadoEn) };
      if (r.n < MAX_RECORDATORIOS && ahora - r.ultimo >= RECORDAR_MS) {
        r.n++; r.ultimo = ahora; recordados.set(n.id, r);
        telegram().recordarAyuda?.(n, Math.max(1, Math.round((ahora - Date.parse(n.creadoEn)) / 60_000)));
      }
    } else recordados.delete(n.id);
    if (!n.glpiTicket && (n.glpiEstado === 'error' || n.glpiEstado === 'pendiente') && glpi.activo()) {
      const k = intentosGlpi.get(n.id);
      if (!k || (k.n < GLPI_MAX_INTENTOS && ahora - k.ultimo >= GLPI_REINTENTO_MS)) intentarGlpi(n);
    }
  }
}
function iniciarRecordatorios() {
  if (timer) return;
  timer = setInterval(revisar, REVISAR_MS);
  timer.unref();
}
function detener() { clearInterval(timer); timer = null; }

module.exports = { pedir, tomar, resolver, fijarBloqueo, guardarCategorias, validarCategorias, iniciarRecordatorios, detener, intentarGlpi, revisar };
