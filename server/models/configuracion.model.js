/** models/configuracion.model.js — Ajustes del sistema, estado de las cajas y clave de sesión. */
const crypto = require('crypto');
const store  = require('./store');
const cred   = require('../config/credenciales');

function getConfig(key) { return store.datos.config[key]; }

function setConfig(key, value) {
  store.datos.config[key] = value;
  store.guardar();
}

// ── Categorías de ayuda (las edita el administrador desde el panel) ──────────
// bloquea:    true = la caja no puede llamar otro turno hasta que un administrador la resuelva o la suelte.
// exigeTexto: true = la asesora tiene que escribir qué pasa (en las demás es opcional).
const CATEGORIAS_AYUDA_INICIALES = [
  { id: 'sistema',    nombre: 'Falla del sistema / no puedo atender',          bloquea: true,  exigeTexto: false },
  { id: 'documentos', nombre: 'Problema con documentos o datos del cliente',   bloquea: false, exigeTexto: false },
  { id: 'apoyo',      nombre: 'Necesito apoyo presencial',                     bloquea: false, exigeTexto: false },
  { id: 'otro',       nombre: 'Otro (cuéntanos qué pasa)',                     bloquea: false, exigeTexto: true }
];
const MAX_CATEGORIAS_AYUDA = 8;
function getCategoriasAyuda() {
  const c = store.datos.config.ayuda_categorias;
  return Array.isArray(c) && c.length ? c : CATEGORIAS_AYUDA_INICIALES;
}
function setCategoriasAyuda(lista) {
  store.datos.config.ayuda_categorias = lista;
  store.guardar();
}
/** Configuración pública que se envía a los clientes (pantalla, cajas, admin). */
/** ¿Las cajas exigen una asesora con sesión? Solo con ASESORAS_OBLIGATORIO=si (se activa cuando ya hay asesoras aprobadas). */
const asesorasObligatorio = () => /^(si|sí|true|1)$/i.test(String(process.env.ASESORAS_OBLIGATORIO || '').trim());
function getConfigPublica() {
  return {
    asesorasObligatorio: asesorasObligatorio(),
    establecimiento: getConfig('establecimiento'),
    volumen:         parseFloat(getConfig('volumen')),
    silencio:        getConfig('silencio') === true || getConfig('silencio') === 'true',
    numCajas:        getNumCajas(),
    reinicioDiario:  getConfig('reinicio_diario') === true,           // por defecto: NO (los turnos son de papel y siguen al otro día)
    horaReinicio:    getConfig('hora_reinicio') || '06:00',
    ayudaCategorias: getCategoriasAyuda()                             // lo que la asesora ve al pedir ayuda
  };
}

// ── Estado de cada caja (activa / inactiva) ──────────────────────────────────
function getCajasEstado() { return store.datos.config.cajas_estado; }

function setCajaEstado(caja, estado) {
  store.datos.config.cajas_estado[caja] = estado;
  store.guardar();
}

// ── Cantidad de cajas (el administrador puede agregar o quitar desde el panel) ──
const MAX_CAJAS = 12;
function getNumCajas() { return Number(store.datos.config.num_cajas) || 4; }

function setNumCajas(n) {
  const cfg = store.datos.config, antes = getNumCajas();
  cfg.num_cajas = n;
  cfg.cajas_estado = cfg.cajas_estado || {};
  for (let i = antes + 1; i <= n; i++) cfg.cajas_estado[i] = 'activa';
  for (let i = n + 1; i <= antes; i++) delete cfg.cajas_estado[i];
  store.guardar();
}

// ── Clave para firmar sesiones ───────────────────────────────────────────────
function getSessionSecret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  // En Render el disco se borra al reiniciar: la clave va en el almacén (que se copia a Supabase) para no cerrar sesiones
  if (!process.env.RENDER) {
    const deCredenciales = cred.claveSesion();       // credenciales/sesion.secret (equipo local)
    if (deCredenciales) return deCredenciales;
  }
  if (!store.datos.sessionSecret) {                  // último recurso: se guarda en el almacén
    store.datos.sessionSecret = crypto.randomBytes(48).toString('hex');
    store.guardar();
  }
  return store.datos.sessionSecret;
}

/** 'postgres' si turnos y contador tienen copia permanente en Supabase; 'archivo' si solo están en disco. */
const dondeSeGuardanTurnos = () => store.dondeGuarda();

module.exports = { asesorasObligatorio, getConfig, setConfig, getConfigPublica, getCategoriasAyuda, setCategoriasAyuda, CATEGORIAS_AYUDA_INICIALES, MAX_CATEGORIAS_AYUDA, getCajasEstado, setCajaEstado, getSessionSecret, dondeSeGuardanTurnos, getNumCajas, setNumCajas, MAX_CAJAS };
