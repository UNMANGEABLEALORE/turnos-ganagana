/**
 * models/estadistica.model.js — Datos para el dashboard de reportes (día, mes o año).
 *
 * De dónde salen:
 *   · Turnos: tabla `turnos` de Supabase (se guarda 1 año). Sin base de datos, de la memoria (últimos 7 días).
 *   · Novedades: modelo de novedades (nunca se borran).
 *
 * Zona horaria: Colombia es UTC−5 todo el año (sin horario de verano), así que el día y la hora
 * se calculan restando 5 horas. Así funciona igual en Supabase, en PGlite (pruebas) y en memoria.
 */
const db    = require('../config/postgres');
const store = require('./store');
const novedadModel = require('./novedad.model');

const OFFSET_MS = 5 * 3_600_000;              // Colombia = UTC−5
const DIA_MS    = 86_400_000;
const PERIODOS  = ['dia', 'mes', 'anio'];
const MESES     = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS_SEM  = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const HORA_MIN = 6, HORA_MAX = 23;            // horario de operación (6 a.m. – 11 p.m.)
const TIPOS_NOVEDAD = [                        // las mismas frases sugeridas en la caja
  ['No se presentó', /no se present/i],
  ['Documentos', /document/i],
  ['Error en la atención', /error/i],
  ['Revisión administrativa', /revisi[oó]n/i],
  ['Impide continuar', /impide|continuar/i]
];

/** Hoy en Colombia como 'YYYY-MM-DD'. */
const hoyColombia = () => new Date(Date.now() - OFFSET_MS).toISOString().slice(0, 10);

/** Rango [inicio, fin) en milisegundos UTC de un periodo, y el periodo anterior de igual tamaño. */
function rango(periodo, fecha) {
  const [y, m, d] = fecha.split('-').map(Number);
  const utc = (yy, mm, dd) => Date.UTC(yy, mm, dd) + OFFSET_MS;     // medianoche de Colombia
  if (periodo === 'dia')  return { ini: utc(y, m - 1, d), fin: utc(y, m - 1, d + 1), antIni: utc(y, m - 1, d - 1) };
  if (periodo === 'mes')  return { ini: utc(y, m - 1, 1), fin: utc(y, m, 1),        antIni: utc(y, m - 2, 1) };
  return                         { ini: utc(y, 0, 1),     fin: utc(y + 1, 0, 1),    antIni: utc(y - 1, 0, 1) };
}

/** Texto bonito del periodo: "martes 2 de diciembre de 2026", "diciembre de 2026", "2026". */
function etiqueta(periodo, fecha) {
  const [y, m, d] = fecha.split('-').map(Number);
  if (periodo === 'anio') return String(y);
  if (periodo === 'mes')  return `${MESES[m - 1]} de ${y}`;
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${DIAS_SEM[dow]} ${d} de ${MESES[m - 1]} de ${y}`;
}

/** Valida y normaliza la consulta. Devuelve { periodo, fecha } o lanza Error code VALIDACION. */
function validar(periodo = 'dia', fecha = '') {
  const p = PERIODOS.includes(periodo) ? periodo : null;
  if (!p) throw Object.assign(new Error('Periodo inválido: usa dia, mes o anio.'), { code: 'VALIDACION' });
  let f = String(fecha || '').trim() || hoyColombia();
  if (/^\d{4}$/.test(f)) f += '-01-01';
  if (/^\d{4}-\d{2}$/.test(f)) f += '-01';
  const ok = /^(\d{4})-(\d{2})-(\d{2})$/.exec(f);
  if (!ok) throw Object.assign(new Error('Fecha inválida: usa AAAA-MM-DD.'), { code: 'VALIDACION' });
  const [y, m, d] = [Number(ok[1]), Number(ok[2]), Number(ok[3])];
  const real = new Date(Date.UTC(y, m - 1, d));
  if (y < 2020 || y > 2100 || real.getUTCMonth() !== m - 1 || real.getUTCDate() !== d) {
    throw Object.assign(new Error('Fecha inválida.'), { code: 'VALIDACION' });
  }
  return { periodo: p, fecha: f };
}

/**
 * Turnos de un rango como lista { ts, caja } (ms UTC). Base de datos si está conectada; si no, memoria.
 * Para un año completo son ~100 mil filas pequeñas: se piden solo 2 columnas.
 */
async function turnosEntre(ini, fin) {
  if (store.enDb() && db.conectado()) {
    const r = await db.consulta(
      `SELECT (extract(epoch FROM llamado_en) * 1000)::bigint AS ts, caja
         FROM turnos WHERE llamado_en >= to_timestamp($1 / 1000.0) AND llamado_en < to_timestamp($2 / 1000.0)
        ORDER BY llamado_en`, [ini, fin]);
    return { fuente: 'postgres', filas: r.rows.map(x => ({ ts: Number(x.ts), caja: Number(x.caja) })) };
  }
  return { fuente: 'archivo', filas: store.datos.historial.filter(x => x.ts >= ini && x.ts < fin).map(x => ({ ts: x.ts, caja: x.caja })) };
}

/** Hora (0–23), día del mes (1–31), mes (0–11) y día de la semana (0=domingo) en Colombia. */
function partes(ts) {
  const d = new Date(ts - OFFSET_MS);
  return { hora: d.getUTCHours(), dia: d.getUTCDate(), mes: d.getUTCMonth(), dow: d.getUTCDay(), clave: d.toISOString().slice(0, 10) };
}

/** Promedio de minutos entre llamados seguidos de una misma caja (mismo día; ignora pausas de más de 1 hora). */
function minutosEntreLlamados(filas) {
  const ultimo = new Map(); let suma = 0, n = 0;
  for (const f of filas) {
    const k = `${f.caja}|${partes(f.ts).clave}`;
    const prev = ultimo.get(k);
    if (prev != null) { const gap = (f.ts - prev) / 60000; if (gap > 0 && gap <= 60) { suma += gap; n++; } }
    ultimo.set(k, f.ts);
  }
  return n ? +(suma / n).toFixed(1) : null;
}

const variacion = (actual, anterior) => (anterior > 0 ? +(((actual - anterior) / anterior) * 100).toFixed(1) : null);

/** Construye el reporte completo del periodo. */
async function reporte(consulta = {}) {
  const { periodo, fecha } = validar(consulta.periodo, consulta.fecha);
  const { ini, fin, antIni } = rango(periodo, fecha);
  const { fuente, filas: todas } = await turnosEntre(antIni, fin);
  const actual   = todas.filter(f => f.ts >= ini);
  const anterior = todas.filter(f => f.ts < ini);

  // ── Serie principal: por hora (día), por día (mes) o por mes (año) ──
  let etiquetas, idx;
  if (periodo === 'dia') {
    etiquetas = Array.from({ length: HORA_MAX - HORA_MIN + 1 }, (_, i) => {
      const h = HORA_MIN + i; return `${h % 12 || 12} ${h < 12 ? 'a. m.' : 'p. m.'}`;
    });
    idx = ts => { const h = partes(ts).hora; return h >= HORA_MIN && h <= HORA_MAX ? h - HORA_MIN : null; };
  } else if (periodo === 'mes') {
    const [y, m] = fecha.split('-').map(Number);
    const dias = new Date(Date.UTC(y, m, 0)).getUTCDate();
    etiquetas = Array.from({ length: dias }, (_, i) => String(i + 1));
    idx = ts => partes(ts).dia - 1;
  } else {
    etiquetas = MESES.map(x => x.slice(0, 3));
    idx = ts => partes(ts).mes;
  }
  const serieDe = filas => { const s = etiquetas.map(() => 0); for (const f of filas) { const i = idx(f.ts); if (i != null && i < s.length) s[i]++; } return s; };

  // ── Perfiles: por hora del día y por día de la semana ──
  const porHora = Array(24).fill(0), porDiaSemana = Array(7).fill(0);
  const diasConTurnos = new Set();
  for (const f of actual) { const p = partes(f.ts); porHora[p.hora]++; porDiaSemana[p.dow]++; diasConTurnos.add(p.clave); }
  let horaPico = null;
  porHora.forEach((n, h) => { if (n > 0 && (!horaPico || n > horaPico.n)) horaPico = { hora: h, n }; });

  // ── Por caja ──
  const cajas = new Map();
  for (const f of actual) {
    const c = cajas.get(f.caja) || { caja: f.caja, turnos: 0, filas: [] };
    c.turnos++; c.filas.push(f); cajas.set(f.caja, c);
  }

  // ── Novedades del periodo ──
  const novs = novedadModel.listar({ limite: 1000 }).filter(n => { const t = Date.parse(n.creadoEn); return t >= ini && t < fin; });
  const porEstado = { pendiente: 0, en_revision: 0, solucionado: 0, liberado: 0 };
  const novPorCaja = {};
  const tipos = new Map();   // categoría de la ayuda (o, en las antiguas, el tipo deducido del texto)
  let sumaRes = 0, nRes = 0;
  for (const n of novs) {
    porEstado[n.estado] = (porEstado[n.estado] || 0) + 1;
    novPorCaja[n.caja] = (novPorCaja[n.caja] || 0) + 1;
    // Las ayudas nuevas traen su categoría; las antiguas (sin categoría) se clasifican por las frases de antes
    const tipo = n.categoria || (TIPOS_NOVEDAD.find(([, re]) => re.test(n.descripcion)) || ['Otra'])[0];
    tipos.set(tipo, (tipos.get(tipo) || 0) + 1);
    if (n.resueltoEn) { sumaRes += (Date.parse(n.resueltoEn) - Date.parse(n.creadoEn)) / 60000; nRes++; }
  }

  const porCaja = [...cajas.values()].sort((a, b) => a.caja - b.caja).map(c => ({
    caja: c.caja, turnos: c.turnos, minutosEntreLlamados: minutosEntreLlamados(c.filas), novedades: novPorCaja[c.caja] || 0
  }));
  // Cajas que solo tienen novedades (sin turnos en el periodo)
  for (const c of Object.keys(novPorCaja).map(Number)) if (!cajas.has(c)) porCaja.push({ caja: c, turnos: 0, minutosEntreLlamados: null, novedades: novPorCaja[c] });
  porCaja.sort((a, b) => a.caja - b.caja);
  const cajaTop = porCaja.reduce((m, c) => (!m || c.turnos > m.turnos ? c : m), null);

  return {
    ok: true, periodo, fecha, etiqueta: etiqueta(periodo, fecha), fuente,
    diasGuardados: fuente === 'postgres' ? store.RETENER_DB_DIAS : store.RETENER_DIAS,
    generadoEn: new Date().toISOString(),
    resumen: {
      turnos: actual.length, anterior: anterior.length, variacion: variacion(actual.length, anterior.length),
      promedioDiario: diasConTurnos.size ? +(actual.length / diasConTurnos.size).toFixed(1) : 0,
      diasConTurnos: diasConTurnos.size,
      horaPico, cajaTop: cajaTop && cajaTop.turnos > 0 ? { caja: cajaTop.caja, turnos: cajaTop.turnos } : null,
      minutosEntreLlamados: minutosEntreLlamados(actual),
      novedades: novs.length, novedadesAbiertas: novs.filter(n => n.estado !== 'liberado').length,
      resolucionMin: nRes ? +(sumaRes / nRes).toFixed(1) : null
    },
    serie: { etiquetas, actual: serieDe(actual), anterior: serieDe(anterior) },
    porHora, porDiaSemana, porCaja,
    novedades: { porEstado, porTipo: [...tipos.entries()].map(([tipo, n]) => ({ tipo, n })).filter(x => x.n > 0) }
  };
}

module.exports = { reporte, validar, rango, PERIODOS, hoyColombia };
