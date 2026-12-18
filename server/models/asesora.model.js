/**
 * models/asesora.model.js — Cuentas de las asesoras (cajas).
 *
 * · Usuario = cédula. La cédula NO se guarda: solo una huella HMAC-SHA256 (sirve para entrar, no se puede leer) y los
 *   3 últimos dígitos para reconocerla en el panel (Ley 1581 de 2012, Habeas Data).
 * · Clave: cifrada con scrypt, igual que los administradores.
 * · Estados: pendiente (se registró, espera aprobación) · activa · inactiva · (rechazar = borrar la solicitud).
 * · Se guarda en Postgres (tabla `asesoras`) o, sin base de datos, en store.json; en memoria siempre hay una copia.
 */
const crypto = require('crypto');
const store  = require('./store');
const db     = require('../config/postgres');
const { getSessionSecret } = require('./configuracion.model');
const ESTADOS = ['pendiente', 'activa', 'inactiva'];
let cache = null;
let modo  = 'archivo';
// ── Cédula ───────────────────────────────────────────────────────────────────
/** Deja solo los dígitos. Devuelve null si no parece una cédula (6 a 10 dígitos). */
function normalizarCedula(c) {
  const s = String(c ?? '').replace(/[\s.\-]/g, '');
  return /^\d{6,10}$/.test(s) ? s : null;
}
// Clave propia para la huella (derivada de la de sesión; con CEDULA_SECRET se puede fijar aparte).
const clave = () => crypto.createHmac('sha256', process.env.CEDULA_SECRET || getSessionSecret()).update('cedula-v1').digest();
const huellaCedula = cedula => crypto.createHmac('sha256', clave()).update(String(cedula)).digest('hex');
// ── Conversión fila ↔ objeto ─────────────────────────────────────────────────
const deFila = r => ({
  id: r.id, cedulaHash: r.cedula_hash, cedulaFin: r.cedula_fin, nombre: r.nombre, hash: r.clave_hash, estado: r.estado,
  debeCambiar: !!r.debe_cambiar, aprobadaPor: r.aprobada_por || '',
  ultimoIngreso: r.ultimo_ingreso ? new Date(r.ultimo_ingreso).toISOString() : null,
  creadoEn: r.creado_en ? new Date(r.creado_en).toISOString() : null
});
async function iniciar() {
  if (db.configurado()) {
    try {
      await db.conectar();
      const r = await db.consulta('SELECT * FROM asesoras ORDER BY id');
      cache = r.rows.map(deFila); modo = 'postgres';
      console.log(`🗄  Asesoras en la base de datos: ${cache.length}`);
      return;
    } catch (e) {
      console.error(`⚠  No se pudo usar la base de datos para las asesoras (${e.code || e.message}). Se usará el archivo JSON.`);
    }
  }
  modo = 'archivo'; listar();
}
function listar() {
  if (cache) return cache;
  if (!store.datos.asesoras) { store.datos.asesoras = []; store.guardar(); }
  cache = store.datos.asesoras;
  return cache;
}
const buscarPorId     = id => listar().find(a => a.id === id) || null;
const buscarPorCedula = ced => { const n = normalizarCedula(ced); if (!n) return null; const h = huellaCedula(n); return listar().find(a => a.cedulaHash === h) || null; };
// ── Escritura (primero la base de datos; luego la memoria) ───────────────────
/** Crea una solicitud (estado "pendiente"). Lanza error con code 'DUPLICADO' si la cédula ya está registrada. */
async function crear({ cedula, nombre, hash }) {
  const n = normalizarCedula(cedula);
  if (!n) { const e = new Error('Cédula inválida.'); e.code = 'CEDULA'; throw e; }
  const lista = listar();
  const h = huellaCedula(n);
  if (lista.some(a => a.cedulaHash === h)) { const e = new Error('Esa cédula ya está registrada.'); e.code = 'DUPLICADO'; throw e; }
  const nuevo = { cedulaHash: h, cedulaFin: n.slice(-3), nombre, hash, estado: 'pendiente', debeCambiar: false, aprobadaPor: '', ultimoIngreso: null, creadoEn: new Date().toISOString() };
  if (modo === 'postgres') {
    try {
      const r = await db.consulta(
        'INSERT INTO asesoras (cedula_hash, cedula_fin, nombre, clave_hash) VALUES ($1, $2, $3, $4) RETURNING *',
        [nuevo.cedulaHash, nuevo.cedulaFin, nuevo.nombre, nuevo.hash]);
      const g = deFila(r.rows[0]); lista.push(g); return g;
    } catch (e) { if (e.code === '23505') { const d = new Error('Esa cédula ya está registrada.'); d.code = 'DUPLICADO'; throw d; } throw e; }
  }
  nuevo.id = Math.max(0, ...lista.map(a => a.id)) + 1;
  lista.push(nuevo); store.guardar();
  return nuevo;
}
/** Cambia estado, clave, "debe cambiar", quién aprobó o el último ingreso. */
async function actualizar(id, cambios = {}) {
  const a = buscarPorId(id);
  if (!a) return null;
  if (cambios.estado !== undefined && !ESTADOS.includes(cambios.estado)) throw new Error('Estado inválido');
  const n = {
    estado: cambios.estado ?? a.estado, hash: cambios.hash ?? a.hash, debeCambiar: cambios.debeCambiar ?? a.debeCambiar,
    aprobadaPor: cambios.aprobadaPor ?? a.aprobadaPor, ultimoIngreso: cambios.ultimoIngreso ?? a.ultimoIngreso
  };
  if (modo === 'postgres') {
    await db.consulta(
      'UPDATE asesoras SET estado = $1, clave_hash = $2, debe_cambiar = $3, aprobada_por = $4, ultimo_ingreso = $5, actualizado_en = now() WHERE id = $6',
      [n.estado, n.hash, !!n.debeCambiar, n.aprobadaPor, n.ultimoIngreso, id]);
  }
  Object.assign(a, n);
  if (modo !== 'postgres') store.guardar();
  return a;
}
async function eliminar(id) {
  const lista = listar();
  const i = lista.findIndex(a => a.id === id);
  if (i < 0) return false;
  if (modo === 'postgres') await db.consulta('DELETE FROM asesoras WHERE id = $1', [id]);
  lista.splice(i, 1);
  if (modo !== 'postgres') store.guardar();
  return true;
}
// ── Bloqueo por cédula: 5 fallos seguidos → 5 minutos (además del límite por IP) ───────────────
const fallos = new Map();   // huella → { n, hasta }
const MAX_FALLOS = 5, BLOQUEO_MS = 5 * 60_000;
function bloqueada(ced) {
  const n = normalizarCedula(ced); if (!n) return 0;
  const f = fallos.get(huellaCedula(n));
  return f && f.hasta > Date.now() ? Math.ceil((f.hasta - Date.now()) / 1000) : 0;
}
function registrarFallo(ced) {
  const n = normalizarCedula(ced); if (!n) return;
  const h = huellaCedula(n), f = fallos.get(h) || { n: 0, hasta: 0 };
  if (f.hasta && f.hasta <= Date.now()) { f.n = 0; f.hasta = 0; }
  if (++f.n >= MAX_FALLOS) { f.hasta = Date.now() + BLOQUEO_MS; f.n = 0; }
  fallos.set(h, f);
}
const limpiarFallos = ced => { const n = normalizarCedula(ced); if (n) fallos.delete(huellaCedula(n)); };
setInterval(() => { const t = Date.now(); for (const [h, f] of fallos) if (f.hasta < t && f.n === 0) fallos.delete(h); }, 10 * 60_000).unref();
/** Datos que pueden viajar al navegador (nunca el hash ni la huella de la cédula). */
const publico = a => ({
  id: a.id, nombre: a.nombre, cedulaFin: a.cedulaFin, estado: a.estado, debeCambiar: !!a.debeCambiar,
  aprobadaPor: a.aprobadaPor || '', ultimoIngreso: a.ultimoIngreso || null, creadoEn: a.creadoEn || null
});
module.exports = { iniciar, listar, buscarPorId, buscarPorCedula, crear, actualizar, eliminar, publico, normalizarCedula,
  bloqueada, registrarFallo, limpiarFallos, ESTADOS, modo: () => modo };
