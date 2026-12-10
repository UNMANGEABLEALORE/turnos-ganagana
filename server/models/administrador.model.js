/**
 * models/administrador.model.js — Administradores del sistema.
 *
 * Dónde se guardan:
 *   · Postgres / Supabase (tabla `administradores`) si existe DATABASE_URL  ← modo principal
 *   · server/data/store.json si no hay base de datos (por ejemplo en tu PC sin DATABASE_URL)
 * En ambos casos se mantiene una copia en memoria para responder rápido; cada cambio se escribe
 * PRIMERO en la base de datos y solo si se guardó bien se actualiza la memoria.
 *
 * Contraseñas: SIEMPRE cifradas con scrypt (columna clave_hash). Nunca se guarda la clave en texto plano.
 *
 * Los administradores iniciales NUNCA están en el código. Se leen de:
 *   1) credenciales/administradores.json  (local)
 *   2) variables ADMIN_PRINCIPAL_* (Render)
 *   3) si no hay nada, se crea el principal con una contraseña aleatoria y se guarda en credenciales/
 */
const crypto = require('crypto');
const store = require('./store');
const db    = require('../config/postgres');
const cred  = require('../config/credenciales');
const { hashPassword } = require('../utils/sesion');
const { validarNombreReal, formatearNombre } = require('../utils/validaciones');

// El nombre completo del dueño no se muestra: solo sus iniciales (se corrige también lo ya guardado).
const NOMBRE_COMPLETO = 'Juan David Porras';
const INICIALES = 'J.D.P.';
const esIniciales = n => /^([A-ZÁÉÍÓÚÑ]\.){2,4}$/.test(String(n || '').trim());

const AVATARES = ['👨‍💼', '👩‍💼', '🧑‍💼'];

// SEGURIDAD: antes existía aquí una cuenta fija "JUAN-PORRAS" cuyo hash (y la contraseña, en las pruebas) quedaron publicados
// en el repositorio. Ya no se crea. Si alguna cuenta guardada todavía tiene ESE hash, al arrancar se le pone una clave
// aleatoria imposible de adivinar y se marca para cambio (se recupera con Telegram, Google o "Restablecer clave").
// Solo se guarda la huella SHA-256 del hash público, para reconocerlo.
const HUELLAS_PUBLICAS = new Set(['5e21703ab72b25fa6a97ec2f3425099704f80141d6b26164383e905e6453e329']);
const esClavePublica = hash => HUELLAS_PUBLICAS.has(crypto.createHash('sha256').update(String(hash || '')).digest('hex'));

let cache = null;          // lista en memoria
let modo  = 'archivo';     // 'postgres' | 'archivo'

// ── Semilla (primer arranque) ────────────────────────────────────────────────
function semilla() {
  let entradas = cred.leerAdministradores();

  if (!entradas || entradas.length === 0) {
    const deEntorno = !!process.env.ADMIN_PRINCIPAL_PASSWORD;
    const clave = process.env.ADMIN_PRINCIPAL_PASSWORD || cred.claveAleatoria();
    entradas = [{
      usuario: process.env.ADMIN_PRINCIPAL_USER || 'Ganaadmin',
      clave,
      nombre: process.env.ADMIN_PRINCIPAL_NAME || 'J.D.P.',
      rol: 'Administrador Principal',
      saludo: 'Todo el sistema de turnos está listo para la jornada.',
      email: process.env.ADMIN_PRINCIPAL_EMAIL || '',
      github: process.env.ADMIN_PRINCIPAL_GITHUB || '',
      principal: true
    }];
    if (!deEntorno) {
      const ruta = cred.guardarAdministradores(entradas);
      console.log(`\n🔐 Se creó el administrador principal con una contraseña aleatoria.`);
      console.log(ruta ? `   Ábrela en: ${ruta}` : '   No se pudo guardar el archivo.');
      if (process.env.RENDER || !ruta) console.log(`   Usuario: ${entradas[0].usuario}  ·  Contraseña inicial: ${clave}\n   (define ADMIN_PRINCIPAL_PASSWORD en Render para fijarla)`);
    }
  }

  return entradas.map((e, i) => {
    const err = esIniciales(e.nombre) ? null : validarNombreReal(e.nombre);
    if (err) console.warn(`⚠️  Administrador "${e.usuario}": ${err}`);
    return {
      id: i + 1, usuario: String(e.usuario), nombre: esIniciales(e.nombre) ? String(e.nombre).trim() : formatearNombre(String(e.nombre || e.usuario)),
      rol: e.rol || 'Administrador', saludo: e.saludo || 'Tu acceso al panel está listo.',
      avatar: e.avatar || AVATARES[i % AVATARES.length],
      hash: hashPassword(String(e.clave)), principal: !!e.principal || i === 0,
      emails: e.email ? [String(e.email).toLowerCase()] : [], github: e.github || '',
      debeCambiar: !!e.debeCambiar
    };
  });
}

/** Devuelve las cuentas que todavía tienen la contraseña publicada, ya neutralizadas (en memoria). */
function neutralizarClavesPublicas(lista) {
  const afectadas = lista.filter(a => esClavePublica(a.hash));
  for (const a of afectadas) {
    a.hash = hashPassword(crypto.randomBytes(32).toString('base64url'));   // nadie la conoce
    a.debeCambiar = true;
    console.warn(`🔐 Seguridad: la cuenta "${a.usuario}" tenía una contraseña publicada en el repositorio; se bloqueó. ` +
      'Recupérala con "¿Olvidaste tu contraseña?" (Telegram), entrando con Google o con "Restablecer clave" de otro principal.');
  }
  return afectadas;
}

// ── Postgres: conversión fila ↔ objeto ───────────────────────────────────────
const deFila = r => ({
  id: r.id, usuario: r.usuario, nombre: r.nombre, hash: r.clave_hash, rol: r.rol, saludo: r.saludo,
  avatar: r.avatar, principal: !!r.principal, emails: r.email ? [r.email] : [], github: r.github || '',
  debeCambiar: !!r.debe_cambiar
});

/** Inserta un administrador (consulta parametrizada) y devuelve su id. */
async function insertarFila(a, conId = false) {
  const cols = ['usuario', 'nombre', 'clave_hash', 'rol', 'saludo', 'avatar', 'principal', 'email', 'github', 'debe_cambiar'];
  const vals = [a.usuario, a.nombre, a.hash, a.rol, a.saludo, a.avatar, !!a.principal,
                (a.emails && a.emails[0]) || '', a.github || '', !!a.debeCambiar];
  if (conId) { cols.unshift('id'); vals.unshift(a.id); }
  const r = await db.consulta(
    `INSERT INTO administradores (${cols.join(', ')}) VALUES (${cols.map((_, i) => '$' + (i + 1)).join(', ')}) RETURNING id`, vals);
  return r.rows[0].id;
}

async function leerTodos() {
  const r = await db.consulta('SELECT * FROM administradores ORDER BY id');
  return r.rows.map(deFila);
}

/** Después de insertar con id explícito (migración) la secuencia debe seguir desde el mayor. */
const ajustarSecuencia = () => db.consulta(
  `SELECT setval(pg_get_serial_sequence('administradores', 'id'), GREATEST((SELECT COALESCE(MAX(id), 0) FROM administradores), 1))`);

// ── Arranque ─────────────────────────────────────────────────────────────────
/** Se llama una vez al iniciar el servidor. Nunca lanza error: si la base de datos falla, se usa el archivo JSON. */
async function iniciar() {
  if (db.configurado()) {
    try {
      await db.conectar();
      await db.consulta('UPDATE administradores SET nombre = $1 WHERE nombre = $2', [INICIALES, NOMBRE_COMPLETO]);
      await db.consulta('UPDATE actividad SET nombre = $1 WHERE nombre = $2', [INICIALES, NOMBRE_COMPLETO]).catch(() => {});
      let lista = await leerTodos();
      if (lista.length === 0) {
        // Primera vez con la base de datos: se migran los administradores que ya existían en el archivo JSON
        const previos = store.datos.admins && store.datos.admins.length ? store.datos.admins : semilla();
        for (const a of previos) await insertarFila(a, true);
        await ajustarSecuencia();
        console.log(`🗄️  ${previos.length} administradores migrados a la tabla "administradores".`);
        lista = await leerTodos();
      }
      for (const a of neutralizarClavesPublicas(lista)) {
        await db.consulta('UPDATE administradores SET clave_hash = $1, debe_cambiar = true, actualizado_en = now() WHERE id = $2', [a.hash, a.id]);
      }
      cache = lista;
      modo = 'postgres';
      console.log(`🗄️  Administradores en la base de datos: ${lista.length}`);
      return;
    } catch (e) {
      console.error(`⚠️  No se pudo usar la base de datos para los administradores (${e.code || e.message}). Se usará el archivo JSON.`);
      await db.cerrar();
    }
  }
  modo = 'archivo';
  listar();
}

// ── Lectura (desde memoria, síncrona) ────────────────────────────────────────
function listar() {
  if (cache) return cache;
  // Modo archivo: la lista vive dentro de store.json
  let lista = store.datos.admins;
  if (!lista) { lista = semilla(); store.datos.admins = lista; store.guardar(); }
  let cambio = neutralizarClavesPublicas(lista).length > 0;
  for (const a of lista) if (a.nombre === NOMBRE_COMPLETO) { a.nombre = INICIALES; cambio = true; }
  if (cambio) store.guardar();
  cache = lista;
  return cache;
}

const buscarPorId      = id => listar().find(a => a.id === id) || null;
const buscarPorUsuario = u  => listar().find(a => a.usuario.toLowerCase() === String(u || '').toLowerCase()) || null;
const dondeSeGuarda    = () => (modo === 'postgres' ? 'la base de datos Supabase' : 'el archivo de datos');

// ── Escritura (primero la base de datos; luego la memoria) ──────────────────
/** Crea un administrador. Lanza un error con code 'DUPLICADO' si el usuario ya existe. */
async function crear(datos) {
  const lista = listar();
  if (lista.some(a => a.usuario.toLowerCase() === datos.usuario.toLowerCase())) {
    const e = new Error('Ese usuario ya existe.'); e.code = 'DUPLICADO'; throw e;
  }
  const nuevo = { emails: [], github: '', debeCambiar: false, principal: false, ...datos };
  if (modo === 'postgres') {
    try { nuevo.id = await insertarFila(nuevo); }
    catch (e) { if (e.code === '23505') { const d = new Error('Ese usuario ya existe.'); d.code = 'DUPLICADO'; throw d; } throw e; }
    // Comprobación: se vuelve a leer de la base de datos lo que quedó guardado
    const r = await db.consulta('SELECT * FROM administradores WHERE id = $1', [nuevo.id]);
    if (!r.rows.length) throw new Error('La base de datos no confirmó el guardado.');
    const guardado = deFila(r.rows[0]);
    lista.push(guardado);
    return guardado;
  }
  nuevo.id = Math.max(0, ...lista.map(a => a.id)) + 1;
  lista.push(nuevo);
  store.guardar();
  return nuevo;
}

async function eliminar(id) {
  const lista = listar();
  if (modo === 'postgres') {
    const r = await db.consulta('DELETE FROM administradores WHERE id = $1 AND principal = false', [id]);
    if (!r.rowCount) return false;
  }
  const i = lista.findIndex(a => a.id === id);
  if (i < 0) return false;
  lista.splice(i, 1);
  if (modo !== 'postgres') store.guardar();
  return true;
}

/** Cambia la contraseña (hash), si debe cambiarla y/o el correo de Google. (La columna github ya no se usa; se conserva.) */
async function actualizar(id, { hash, debeCambiar, emails, github } = {}) {
  const a = buscarPorId(id);
  if (!a) return null;
  const nuevo = {
    hash: hash ?? a.hash, debeCambiar: debeCambiar ?? a.debeCambiar,
    emails: emails ?? a.emails, github: github ?? a.github
  };
  if (modo === 'postgres') {
    await db.consulta(
      'UPDATE administradores SET clave_hash = $1, debe_cambiar = $2, email = $3, github = $4, actualizado_en = now() WHERE id = $5',
      [nuevo.hash, !!nuevo.debeCambiar, (nuevo.emails && nuevo.emails[0]) || '', nuevo.github || '', id]);
  }
  Object.assign(a, nuevo);
  if (modo !== 'postgres') store.guardar();
  return a;
}

/** Datos del administrador que pueden viajar al navegador (sin el hash de la contraseña). */
const publico = a => ({
  id: a.id, usuario: a.usuario, nombre: a.nombre, rol: a.rol, avatar: a.avatar,
  saludo: a.saludo, principal: !!a.principal, emails: a.emails || [],
  debeCambiar: !!a.debeCambiar
});

module.exports = { iniciar, listar, buscarPorId, buscarPorUsuario, crear, eliminar, actualizar, publico, dondeSeGuarda,
  modo: () => modo };
