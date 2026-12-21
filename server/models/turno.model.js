/** models/turno.model.js — Contador de turnos, historial y estado general. */
const store = require('./store');
const configModel = require('./configuracion.model');

/** Asigna el siguiente turno a una caja. Atómico: Node ejecuta esto sin interrupciones. */
function asignarTurno(caja, asesora = '') {
  const cfg = store.datos.config;
  if (cfg.cajas_estado[caja] !== 'activa') {
    throw Object.assign(new Error(`Caja ${caja} está desactivada por el administrador`), { code: 'NEGOCIO' });
  }
  const historial = store.datos.historial;
  const turno = cfg.contador;
  cfg.contador = turno + 1;

  // El id nunca retrocede, aunque la depuración de 7 días deje el historial vacío
  const id = Math.max(cfg.ultimo_id || 0, historial.length ? historial[historial.length - 1].id : 0) + 1;
  cfg.ultimo_id = id;
  const ahora = new Date();
  historial.push({
    id, turno, caja, asesora: String(asesora || '').slice(0, 60),
    llamado_en: ahora.toLocaleString('es-CO', { hour12: false, timeZone: 'America/Bogota' }),
    ts: ahora.getTime()                              // hora exacta: sirve para depurar a los 7 días
  });
  if (historial.length > 2000) historial.splice(0, historial.length - 2000);    // últimos 2000 turnos: el guardado sigue liviano
  store.guardar();
  return { turno, caja };
}

function getHistorial(limit = 100) {
  return [...store.datos.historial].reverse().slice(0, limit);
}

function resetContador() {
  store.datos.config.contador = 0;
  store.guardar();
}

/** Estado que ven las cajas y la pantalla pública. */
// Rendimiento: se llama en cada conexión y en cada turno. Antes recorría el historial una vez por caja y convertía
// cada fecha con toLocaleDateString (2000 turnos → miles de conversiones): con 400 conexiones saturaba el CPU.
// Ahora es UNA sola pasada de atrás hacia adelante, con el día calculado con aritmética.
function getEstado() {
  const { historial, config } = store.datos;
  const numCajas = configModel.getNumCajas();
  const cajas = {};
  for (let i = 1; i <= numCajas; i++) cajas[i] = null;
  // Turnos atendidos HOY (día de Colombia). La numeración A/B/C no se reinicia; esto sí cambia cada día.
  const hoy = diaBogota(Date.now());
  const hoyPorCaja = {};
  let turnosHoy = 0, faltan = numCajas;
  for (let k = historial.length - 1; k >= 0; k--) {
    const r = historial[k];
    if (faltan > 0 && r.caja in cajas && cajas[r.caja] === null) { cajas[r.caja] = { turno: r.turno, llamado_en: r.llamado_en }; faltan--; }
    const esHoy = !!r.ts && diaBogota(r.ts) === hoy;
    if (esHoy) { turnosHoy++; hoyPorCaja[r.caja] = (hoyPorCaja[r.caja] || 0) + 1; }
    // El historial va en orden: si este ya no es de hoy y ya se conocen todas las cajas, no hace falta seguir
    if (!esHoy && r.ts && faltan === 0) break;
  }
  const ultimos = historial.slice(-3).reverse().map(r => ({ turno: r.turno, caja: r.caja }));

  // Cajas con una novedad abierta (solo turno y estado; la descripción la ve únicamente el administrador)
  const novedades = require('./novedad.model').resumenCajas();

  return { contador: config.contador, cajas, cajasEstado: config.cajas_estado, ultimos, turnosHoy, hoyPorCaja, novedades };
}

/**
 * "Volver a llamar": el turno que esta caja tiene en atención se anuncia otra vez en la TV.
 * NO gasta un número nuevo: no toca el contador ni el historial ni los reportes.
 * Devuelve { turno, caja } o lanza un error previsto (code 'NEGOCIO') con el motivo.
 */
function repetirTurno(caja) {
  if (store.datos.config.cajas_estado[caja] !== 'activa') {
    throw Object.assign(new Error(`Caja ${caja} está desactivada por el administrador`), { code: 'NEGOCIO' });
  }
  const actual = turnoActualDeCaja(caja);
  if (!actual) throw Object.assign(new Error('Esta caja todavía no ha llamado ningún turno.'), { code: 'NEGOCIO' });
  return { turno: actual.turno, caja };
}
/** Turno que está atendiendo una caja ahora (el último que llamó), con su id del historial; o null. */
function turnoActualDeCaja(caja) {
  const h = store.datos.historial;
  for (let i = h.length - 1; i >= 0; i--) if (h[i].caja === caja) return { turno: h[i].turno, id: h[i].id };
  return null;
}

// Número de día en Colombia (UTC−5 todo el año: Colombia no tiene horario de verano). Igual que la fecha local, pero sin Intl.
const DESFASE_BOGOTA_MS = 5 * 3_600_000;
const diaBogota = ts => Math.floor((Number(ts) - DESFASE_BOGOTA_MS) / 86_400_000);

/**
 * Deshace el último turno de una caja, solo si es el último de todos (si otra caja ya llamó, no se puede).
 * Devuelve { turno } o lanza Error con el motivo.
 */
function devolverTurno(caja) {
  const { historial, config } = store.datos;
  const ultimo = historial[historial.length - 1];
  if (!ultimo || ultimo.caja !== caja) throw Object.assign(new Error('Solo puedes devolver tu último turno si nadie más ha llamado después.'), { code: 'NEGOCIO' });
  if (ultimo.turno !== config.contador - 1) throw Object.assign(new Error('El número fue cambiado por el administrador; no se puede devolver.'), { code: 'NEGOCIO' });
  historial.pop();
  config.contador = ultimo.turno;
  store.quitarTurno(ultimo.id);
  store.guardar();
  return { turno: ultimo.turno };
}

/** Fija el PRÓXIMO turno que se va a llamar (para coincidir con el rollo de papel). */
function fijarContador(n) {
  store.datos.config.contador = n;
  store.guardar();
}

/** Turnos llamados HOY (día de Colombia) por cada asesora: { 'Ana Torres': 12, ... } */
function turnosHoyPorAsesora() {
  const dia = t => Math.floor((t - 5 * 3600_000) / 86_400_000), hoy = dia(Date.now());
  const r = {};
  for (const h of store.datos.historial) if (h.asesora && h.ts && dia(h.ts) === hoy) r[h.asesora] = (r[h.asesora] || 0) + 1;
  return r;
}
module.exports = { turnosHoyPorAsesora, turnoActualDeCaja, repetirTurno, devolverTurno, fijarContador, asignarTurno, getHistorial, resetContador, getEstado };
