/**
 * models/novedad.model.js — Novedades que reportan las asesoras sobre un turno.
 *
 * Flujo:  pendiente → en_revision → solucionado → liberado (lo hace SOLO un administrador).
 *  · Mientras una novedad NO está liberada, su caja queda retenida en ese mismo turno:
 *    no puede llamar otro (F9) ni devolverlo (F8). El número NO cambia ni avanza.
 *  · "Resolver y liberar" guarda la solución, la fecha y quién lo autorizó, y suelta la caja.
 *  · Nunca se borran: quedan como historial.
 *
 * Dónde se guarda: tabla `novedades` de Supabase (si hay DATABASE_URL) o el archivo local store.json.
 * En la base de datos se escribe PRIMERO; la memoria solo cambia si se guardó bien.
 */
const db    = require('../config/postgres');
const store = require('./store');

const ESTADOS = ['pendiente', 'en_revision', 'solucionado', 'liberado'];
const ABIERTOS = new Set(['pendiente', 'en_revision', 'solucionado']);   // retienen la caja
const MAX_DESCRIPCION = 500;
const MAX_SOLUCION    = 1000;

let lista = [];                 // todas las novedades en memoria (son pocas)
let modoDb = false;
const creando = new Set();      // candado por caja: evita duplicados por doble clic

/** Texto limpio: sin caracteres de control, espacios normalizados. */
const limpiar = (t, max) => String(t ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
  .replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);

const iso = v => (v ? new Date(v).toISOString() : null);

/** Fila de Postgres o del archivo → objeto uniforme. */
const normalizar = r => ({
  id: Number(r.id), turno: Number(r.turno), turnoId: r.turno_id != null ? Number(r.turno_id) : null, caja: Number(r.caja),
  descripcion: r.descripcion, estado: r.estado,
  creadoEn: iso(r.creado_en), actualizadoEn: iso(r.actualizado_en),
  solucion: r.solucion || '', revisadoPor: r.revisado_por || '',
  resueltoEn: iso(r.resuelto_en), resueltoPor: r.resuelto_por || '', resueltoNombre: r.resuelto_nombre || ''
});

const errorCon = (msg, code) => Object.assign(new Error(msg), { code });

async function iniciar() {
  modoDb = db.conectado();
  if (modoDb) {
    try {
      const r = await db.consulta('SELECT * FROM novedades ORDER BY id');
      lista = r.rows.map(normalizar);
      console.log(`📝 Novedades en la base de datos: ${lista.length} (${lista.filter(n => ABIERTOS.has(n.estado)).length} abiertas)`);
      return;
    } catch (e) {
      console.error('⚠️  No se pudieron leer las novedades de la base de datos:', e.code || e.message);
      modoDb = false;
    }
  }
  lista = (store.datos.novedades ||= []).map(normalizar);
}

/** Guarda la lista en el archivo (modo sin base de datos). */
function guardarArchivo() {
  store.datos.novedades = lista.map(n => ({
    id: n.id, turno: n.turno, turno_id: n.turnoId, caja: n.caja, descripcion: n.descripcion, estado: n.estado,
    creado_en: n.creadoEn, actualizado_en: n.actualizadoEn, solucion: n.solucion, revisado_por: n.revisadoPor,
    resuelto_en: n.resueltoEn, resuelto_por: n.resueltoPor, resuelto_nombre: n.resueltoNombre
  }));
  store.guardar();
}

/** Novedad abierta (no liberada) de una caja, o null. */
function abiertaDeCaja(caja) {
  for (let i = lista.length - 1; i >= 0; i--) if (lista[i].caja === caja && ABIERTOS.has(lista[i].estado)) return lista[i];
  return null;
}

/** Resumen público para cajas, TV y panel: qué caja tiene una novedad abierta (sin la descripción). */
function resumenCajas() {
  const r = {};
  for (const n of lista) if (ABIERTOS.has(n.estado)) r[n.caja] = { id: n.id, turno: n.turno, estado: n.estado };
  return r;
}

const pendientes = () => lista.filter(n => ABIERTOS.has(n.estado)).length;

/**
 * La asesora reporta una novedad del turno que tiene en atención.
 * Lanza Error con code: VALIDACION | DUPLICADO | BD
 */
async function crear({ caja, turno, turnoId, descripcion }) {
  const texto = limpiar(descripcion, MAX_DESCRIPCION + 1);
  if (texto.length < 5) throw errorCon('Describe qué sucedió (mínimo 5 caracteres).', 'VALIDACION');
  if (texto.length > MAX_DESCRIPCION) throw errorCon(`La descripción no puede pasar de ${MAX_DESCRIPCION} caracteres.`, 'VALIDACION');
  const ya = abiertaDeCaja(caja);
  if (ya) throw Object.assign(errorCon(`Ya hay una novedad abierta para el turno de esta caja. Espera a que el administrador la resuelva.`, 'DUPLICADO'), { novedad: ya });
  if (creando.has(caja)) throw errorCon('El reporte ya se está enviando.', 'DUPLICADO');

  creando.add(caja);
  try {
    const ahora = new Date().toISOString();
    let nueva;
    if (modoDb) {
      try {
        const r = await db.consulta(
          `INSERT INTO novedades (turno, turno_id, caja, descripcion, estado, creado_en, actualizado_en)
           VALUES ($1, $2, $3, $4, 'pendiente', $5, $5) RETURNING *`, [turno, turnoId ?? null, caja, texto, ahora]);
        nueva = normalizar(r.rows[0]);
      } catch (e) {
        console.error('⚠️  Novedad (guardar):', e.code || e.message);
        throw errorCon('No se pudo guardar el reporte: la base de datos no respondió. Inténtalo de nuevo.', 'BD');
      }
    } else {
      nueva = normalizar({ id: (lista.length ? lista[lista.length - 1].id : 0) + 1, turno, turno_id: turnoId, caja,
        descripcion: texto, estado: 'pendiente', creado_en: ahora, actualizado_en: ahora });
    }
    lista.push(nueva);
    if (!modoDb) guardarArchivo();
    return nueva;
  } finally {
    creando.delete(caja);
  }
}

const buscar = id => lista.find(n => n.id === id) || null;

/** Escribe los cambios (primero en la base de datos) y los aplica en memoria. */
async function aplicar(n, cambios) {
  const nuevo = { ...n, ...cambios, actualizadoEn: new Date().toISOString() };
  if (modoDb) {
    try {
      await db.consulta(
        `UPDATE novedades SET estado = $2, solucion = $3, revisado_por = $4, resuelto_en = $5, resuelto_por = $6,
                resuelto_nombre = $7, actualizado_en = $8 WHERE id = $1`,
        [n.id, nuevo.estado, nuevo.solucion, nuevo.revisadoPor, nuevo.resueltoEn, nuevo.resueltoPor, nuevo.resueltoNombre, nuevo.actualizadoEn]);
    } catch (e) {
      console.error('⚠️  Novedad (actualizar):', e.code || e.message);
      throw errorCon('No se pudo guardar: la base de datos no respondió. Inténtalo de nuevo.', 'BD');
    }
  }
  Object.assign(n, nuevo);
  if (!modoDb) guardarArchivo();
  return n;
}

/** El administrador cambia el estado (pendiente / en revisión / solucionado) y escribe un comentario. */
async function actualizar(id, { estado, solucion }, admin) {
  const n = buscar(id);
  if (!n) throw errorCon('Esa novedad no existe.', 'NO_EXISTE');
  if (n.estado === 'liberado') throw errorCon('Esta novedad ya fue resuelta y el turno liberado.', 'CERRADA');
  if (!['pendiente', 'en_revision', 'solucionado'].includes(estado)) {
    throw errorCon('Estado inválido. Para liberar el turno usa "Resolver y liberar turno".', 'VALIDACION');
  }
  const texto = solucion === undefined ? n.solucion : limpiar(solucion, MAX_SOLUCION + 1);
  if (texto.length > MAX_SOLUCION) throw errorCon(`La solución no puede pasar de ${MAX_SOLUCION} caracteres.`, 'VALIDACION');
  if (estado === 'solucionado' && texto.length < 3) throw errorCon('Escribe la solución antes de marcarla como solucionada.', 'VALIDACION');
  return aplicar(n, { estado, solucion: texto, revisadoPor: admin?.usuario || '' });
}

/** RESOLVER Y LIBERAR TURNO: solo administradores. Conserva el mismo número de turno. */
async function liberar(id, solucion, admin) {
  const n = buscar(id);
  if (!n) throw errorCon('Esa novedad no existe.', 'NO_EXISTE');
  if (n.estado === 'liberado') throw errorCon('Esta novedad ya fue resuelta y el turno liberado.', 'CERRADA');
  const texto = limpiar(solucion, MAX_SOLUCION + 1);
  if (texto.length < 3) throw errorCon('Escribe la solución administrativa (mínimo 3 caracteres).', 'VALIDACION');
  if (texto.length > MAX_SOLUCION) throw errorCon(`La solución no puede pasar de ${MAX_SOLUCION} caracteres.`, 'VALIDACION');
  return aplicar(n, {
    estado: 'liberado', solucion: texto, revisadoPor: admin?.usuario || n.revisadoPor,
    resueltoEn: new Date().toISOString(), resueltoPor: admin?.usuario || '', resueltoNombre: admin?.nombre || ''
  });
}

/** Historial: de la más nueva a la más vieja. `estado`: 'abiertas' | uno de ESTADOS | '' (todas). */
function listar({ estado = '', limite = 200 } = {}) {
  const n = Math.min(Math.max(parseInt(limite) || 200, 1), 1000);
  const filtro = estado === 'abiertas' ? x => ABIERTOS.has(x.estado) : ESTADOS.includes(estado) ? x => x.estado === estado : () => true;
  return lista.filter(filtro).slice(-n).reverse();
}

/** Solo para pruebas. */
function _reiniciarMemoria() { lista = []; creando.clear(); }

module.exports = {
  iniciar, crear, actualizar, liberar, listar, buscar, abiertaDeCaja, resumenCajas, pendientes,
  ESTADOS, MAX_DESCRIPCION, MAX_SOLUCION, _reiniciarMemoria
};
