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
  claveSolicitada: r.clave_solicitada ? new Date(r.clave_solicitada).toISOString() : null,
  ultimoIngreso: r.ultimo_ingreso ? new Date(r.ultimo_ingreso).toISOString() : null,
  creadoEn: r.creado_en ? new Date(r.creado_en).toISOString() : null
});
async function iniciar() {
  if (db.configurado()) {
    try {
      await db.conectar();
      const r = await db.consulta('SELECT * FROM asesoras ORDER BY id');
      cache = r.rows.map(deFila); modo = 'postgres';
      await cargarSesiones();
      console.log(`🗄  Asesoras en la base de datos: ${cache.length}`);
      return;
    } catch (e) {
      console.error(`⚠  No se pudo usar la base de datos para las asesoras (${e.code || e.message}). Se usará el archivo JSON.`);
    }
  }
  modo = 'archivo'; listar();
  await cargarSesiones();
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
  const nuevo = { cedulaHash: h, cedulaFin: n.slice(-3), nombre, hash, estado: 'pendiente', debeCambiar: false, aprobadaPor: '', claveSolicitada: null, ultimoIngreso: null, creadoEn: new Date().toISOString() };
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
    aprobadaPor: cambios.aprobadaPor ?? a.aprobadaPor, ultimoIngreso: cambios.ultimoIngreso ?? a.ultimoIngreso,
    claveSolicitada: cambios.claveSolicitada !== undefined ? cambios.claveSolicitada : a.claveSolicitada
  };
  if (modo === 'postgres') {
    await db.consulta(
      'UPDATE asesoras SET estado = $1, clave_hash = $2, debe_cambiar = $3, aprobada_por = $4, ultimo_ingreso = $5, clave_solicitada = $6, actualizado_en = now() WHERE id = $7',
      [n.estado, n.hash, !!n.debeCambiar, n.aprobadaPor, n.ultimoIngreso, n.claveSolicitada, id]);
  }
  Object.assign(a, n);
  if (modo !== 'postgres') store.guardar();
  return a;
}
async function eliminar(id) {
  const lista = listar();
  const i = lista.findIndex(a => a.id === id);
  if (i < 0) return false;
  await cerrarSesionesDe(id);
  if (modo === 'postgres') await db.consulta('DELETE FROM asesoras WHERE id = $1', [id]);
  lista.splice(i, 1);
  if (modo !== 'postgres') store.guardar();
  return true;
}
// ── Sesiones ─────────────────────────────────────────────────────────────────
// Se guardan en la base de datos (tabla asesora_sesiones; en el archivo si no hay base): sobreviven a reinicios y despliegues.
// NO vencen por hora: se cierran solo con "Salir", al cambiar o restablecer la clave, al desactivar/eliminar a la asesora,
// o tras 180 días sin usarse. En la cookie viaja un código al azar; en la base solo queda su huella SHA-256.
const sesiones = new Map();   // huella del código → { asesoraId, creadaEn, ultimoUso, tocadaBd }
const SESION_INACTIVA_MS = 180 * 24 * 3600_000;
const huellaToken = t => crypto.createHash('sha256').update(String(t)).digest('hex');
async function cargarSesiones() {
  sesiones.clear();
  const ahora = Date.now();
  if (modo === 'postgres') {
    await db.consulta(`DELETE FROM asesora_sesiones WHERE ultimo_uso < now() - interval '180 days'`);
    const r = await db.consulta('SELECT token_hash, asesora_id, creada_en, ultimo_uso FROM asesora_sesiones');
    for (const f of r.rows) sesiones.set(f.token_hash, { asesoraId: f.asesora_id, creadaEn: new Date(f.creada_en).getTime(), ultimoUso: new Date(f.ultimo_uso).getTime(), tocadaBd: ahora });
  } else {
    for (const [h, s] of Object.entries(store.datos.asesora_sesiones || {})) if (ahora - s.ultimoUso < SESION_INACTIVA_MS) sesiones.set(h, { ...s, tocadaBd: ahora });
  }
  console.log(`🔐 Sesiones de asesoras guardadas: ${sesiones.size}`);
}
function guardarSesionesArchivo() {
  const o = {};
  for (const [h, s] of sesiones) o[h] = { asesoraId: s.asesoraId, creadaEn: s.creadaEn, ultimoUso: s.ultimoUso };
  store.datos.asesora_sesiones = o; store.guardar();
}
async function crearSesion(asesoraId, { ip = '', agente = '' } = {}) {
  const token = crypto.randomBytes(32).toString('base64url'), h = huellaToken(token), ahora = Date.now();
  if (modo === 'postgres') await db.consulta('INSERT INTO asesora_sesiones (token_hash, asesora_id, ip, agente) VALUES ($1, $2, $3, $4)', [h, asesoraId, String(ip).slice(0, 64), String(agente).slice(0, 120)]);
  sesiones.set(h, { asesoraId, creadaEn: ahora, ultimoUso: ahora, tocadaBd: ahora });
  if (modo !== 'postgres') guardarSesionesArchivo();
  return token;
}
function quitarSesion(h) {
  sesiones.delete(h);
  if (modo === 'postgres') db.consulta('DELETE FROM asesora_sesiones WHERE token_hash = $1', [h]).catch(() => {}); else guardarSesionesArchivo();
}
/** { asesora, huella } de un código de sesión (asesora ACTIVA y sesión vigente), o null. Anota el uso como máximo una vez por hora. */
function sesionDeToken(token) {
  if (!token || typeof token !== 'string') return null;
  const h = huellaToken(token), s = sesiones.get(h);
  if (!s) return null;
  const ahora = Date.now();
  if (ahora - s.ultimoUso > SESION_INACTIVA_MS) { quitarSesion(h); return null; }
  const a = buscarPorId(s.asesoraId);
  if (!a || a.estado !== 'activa') return null;
  s.ultimoUso = ahora;
  if (ahora - s.tocadaBd > 3600_000) {
    s.tocadaBd = ahora;
    if (modo === 'postgres') db.consulta('UPDATE asesora_sesiones SET ultimo_uso = to_timestamp($2 / 1000.0) WHERE token_hash = $1', [h, ahora]).catch(() => {}); else guardarSesionesArchivo();
  }
  return { asesora: a, huella: h };
}
async function cerrarSesionToken(token) {
  if (!token) return;
  const h = huellaToken(token); sesiones.delete(h);
  if (modo === 'postgres') await db.consulta('DELETE FROM asesora_sesiones WHERE token_hash = $1', [h]); else guardarSesionesArchivo();
}
/** Cierra todas las sesiones de una asesora (menos la indicada). */
async function cerrarSesionesDe(asesoraId, exceptoHuella = null) {
  for (const [h, s] of [...sesiones]) if (s.asesoraId === asesoraId && h !== exceptoHuella) sesiones.delete(h);
  if (modo === 'postgres') await db.consulta('DELETE FROM asesora_sesiones WHERE asesora_id = $1 AND token_hash <> $2', [asesoraId, exceptoHuella || '']); else guardarSesionesArchivo();
}
const totalSesiones = () => sesiones.size;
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
  id: a.id, nombre: a.nombre, cedulaFin: a.cedulaFin, estado: a.estado, debeCambiar: !!a.debeCambiar, claveSolicitada: a.claveSolicitada || null,
  aprobadaPor: a.aprobadaPor || '', ultimoIngreso: a.ultimoIngreso || null, creadoEn: a.creadoEn || null
});
module.exports = { crearSesion, sesionDeToken, cerrarSesionToken, cerrarSesionesDe, totalSesiones, huellaToken, iniciar, listar, buscarPorId, buscarPorCedula, crear, actualizar, eliminar, publico, normalizarCedula,
  bloqueada, registrarFallo, limpiarFallos, ESTADOS, modo: () => modo };
