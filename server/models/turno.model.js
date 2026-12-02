/** models/turno.model.js — Contador de turnos, historial y estado general. */
const store = require('./store');
const configModel = require('./configuracion.model');

/** Asigna el siguiente turno a una caja. Atómico: Node ejecuta esto sin interrupciones. */
function asignarTurno(caja) {
  const cfg = store.datos.config;
  if (cfg.cajas_estado[caja] !== 'activa') {
    throw new Error(`Caja ${caja} está desactivada por el administrador`);
  }
  const historial = store.datos.historial;
  const turno = cfg.contador;
  cfg.contador = turno + 1;

  // El id nunca retrocede, aunque la depuración de 7 días deje el historial vacío
  const id = Math.max(cfg.ultimo_id || 0, historial.length ? historial[historial.length - 1].id : 0) + 1;
  cfg.ultimo_id = id;
  const ahora = new Date();
  historial.push({
    id, turno, caja,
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
function getEstado() {
  const { historial, config } = store.datos;
  const cajas = {};
  for (let i = 1; i <= configModel.getNumCajas(); i++) {
    const regs = historial.filter(r => r.caja === i);
    cajas[i] = regs.length > 0
      ? { turno: regs[regs.length - 1].turno, llamado_en: regs[regs.length - 1].llamado_en }
      : null;
  }
  const ultimos = [...historial].slice(-3).reverse().map(r => ({ turno: r.turno, caja: r.caja }));

  // Turnos atendidos HOY (día de Colombia). La numeración A/B/C no se reinicia; esto sí cambia cada día.
  const hoyBogota = diaBogota(Date.now());
  const hoyPorCaja = {};
  let turnosHoy = 0;
  for (const r of historial) {
    if (r.ts && diaBogota(r.ts) === hoyBogota) {
      turnosHoy++;
      hoyPorCaja[r.caja] = (hoyPorCaja[r.caja] || 0) + 1;
    }
  }

  // Cajas con una novedad abierta (solo turno y estado; la descripción la ve únicamente el administrador)
  const novedades = require('./novedad.model').resumenCajas();

  return { contador: config.contador, cajas, cajasEstado: config.cajas_estado, ultimos, turnosHoy, hoyPorCaja, novedades };
}

/** Turno que está atendiendo una caja ahora (el último que llamó), con su id del historial; o null. */
function turnoActualDeCaja(caja) {
  const h = store.datos.historial;
  for (let i = h.length - 1; i >= 0; i--) if (h[i].caja === caja) return { turno: h[i].turno, id: h[i].id };
  return null;
}

const diaBogota = ts => new Date(ts).toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });

/**
 * Deshace el último turno de una caja, solo si es el último de todos (si otra caja ya llamó, no se puede).
 * Devuelve { turno } o lanza Error con el motivo.
 */
function devolverTurno(caja) {
  const { historial, config } = store.datos;
  const ultimo = historial[historial.length - 1];
  if (!ultimo || ultimo.caja !== caja) throw new Error('Solo puedes devolver tu último turno si nadie más ha llamado después.');
  if (ultimo.turno !== config.contador - 1) throw new Error('El número fue cambiado por el administrador; no se puede devolver.');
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

module.exports = { turnoActualDeCaja, devolverTurno, fijarContador, asignarTurno, getHistorial, resetContador, getEstado };
