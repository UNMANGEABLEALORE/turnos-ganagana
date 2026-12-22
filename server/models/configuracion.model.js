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
// ── Seguridad: exigir sesión de asesora, horario de servicio y red autorizada (los edita el administrador) ──
/** ¿Las cajas exigen una asesora con sesión? La variable ASESORAS_OBLIGATORIO (si/no) manda sobre lo guardado en el panel. */
function asesorasObligatorio() {
  const e = String(process.env.ASESORAS_OBLIGATORIO || '').trim();
  if (/^(si|sí|true|1)$/i.test(e)) return true;
  if (/^(no|false|0)$/i.test(e)) return false;
  return store.datos.config.asesoras_obligatorio === true;
}
const asesorasObligatorioForzado = () => /^(si|sí|true|1|no|false|0)$/i.test(String(process.env.ASESORAS_OBLIGATORIO || '').trim());
function setAsesorasObligatorio(v) { store.datos.config.asesoras_obligatorio = !!v; store.guardar(); }
const HORARIO_INICIAL = { activo: false, inicio: '05:30', fin: '22:00' };
function getHorario() { const h = store.datos.config.horario; return { ...HORARIO_INICIAL, ...(h && typeof h === 'object' ? h : {}) }; }
function setHorario(h) { store.datos.config.horario = { activo: !!h.activo, inicio: h.inicio, fin: h.fin }; store.guardar(); }
const aMinutos = s => { const [h, m] = String(s).split(':').map(Number); return h * 60 + m; };
/** Hora de Colombia (UTC-5, sin horario de verano) en minutos desde la medianoche. */
const minutosBogota = (ahora = Date.now()) => { const d = new Date(ahora - 5 * 3600_000); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
/** ¿El turnero está en horario de servicio? Sin horario activo, siempre. */
function servicioAbierto(ahora = Date.now()) {
  const h = getHorario();
  if (!h.activo) return true;
  const m = minutosBogota(ahora);
  return m >= aMinutos(h.inicio) && m < aMinutos(h.fin);
}
const hora12 = s => { const [h, m] = String(s).split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'a. m.' : 'p. m.'}`; };
function mensajeFueraDeServicio() { const h = getHorario(); return `Turnero fuera de servicio. Atendemos de ${hora12(h.inicio)} a ${hora12(h.fin)}`; }
// Cierre automático de las sesiones de las asesoras al cambio de turno (apagado por defecto: la sesión dura hasta que ella pulse Salir)
const CIERRE_INICIAL = { activo: false, hora: '14:00', ultimoDia: '' };
function getCierreSesiones() { const c = store.datos.config.cierre_sesiones; return { ...CIERRE_INICIAL, ...(c && typeof c === 'object' ? c : {}) }; }
function setCierreSesiones(c) { store.datos.config.cierre_sesiones = { activo: !!c.activo, hora: c.hora, ultimoDia: c.ultimoDia || '' }; store.guardar(); }
/** Día de Colombia (AAAA-MM-DD). */
const diaBogota = (ahora = Date.now()) => new Date(ahora - 5 * 3600_000).toISOString().slice(0, 10);
// Cuántas TV se esperan en la sala (para avisar si se apaga una). Por defecto 1.
const getPantallasEsperadas = () => { const n = parseInt(store.datos.config.pantallas_esperadas); return n >= 1 && n <= 4 ? n : 1; };
function setPantallasEsperadas(n) { store.datos.config.pantallas_esperadas = n; store.guardar(); }
// ── Modo actualización ("parche") ───────────────────────────────────────────
// Mientras está activo: las cajas y las TV muestran la pantalla de actualización y el servidor NO acepta turnos, ayudas
// ni registros (así nada se corrompe a mitad de un cambio). Se guarda con la configuración en Supabase: sobrevive al reinicio
// del despliegue. Se apaga solo al llegar al tope (por si se olvida), o con el panel / "node herramientas/parche.js off".
const UNIDAD_MS = () => parseInt(process.env.MANTENIMIENTO_UNIDAD_MS) || 60_000;   // 1 minuto (las pruebas lo acortan)
function getMantenimiento(ahora = Date.now()) {
  const m = store.datos.config.mantenimiento;
  if (!m || !m.activo || (m.hasta && ahora > m.hasta)) return { activo: false };
  return { activo: true, desde: m.desde, hasta: m.hasta, estimadoMin: m.estimadoMin, mensaje: m.mensaje || '', por: m.por || '' };
}
function setMantenimiento({ activo, estimadoMin = 10, maxMin = 60, mensaje = '', por = '' }) {
  const ahora = Date.now();
  store.datos.config.mantenimiento = activo
    ? { activo: true, desde: ahora, hasta: ahora + maxMin * UNIDAD_MS(), estimadoMin, mensaje, por }
    : { activo: false, hasta: ahora };
  store.guardar();
  return getMantenimiento();
}
/** Lo que ven las cajas y la TV (el tiempo transcurrido lo calcula el servidor: así no importa si el reloj de la TV está mal). */
function mantenimientoPublico() {
  const m = getMantenimiento();
  return m.activo ? { activo: true, estimadoMin: m.estimadoMin, mensaje: m.mensaje, transcurridoMs: Date.now() - m.desde, unidadMs: UNIDAD_MS() } : { activo: false };
}
const MENSAJE_MANTENIMIENTO = 'El turnero se está actualizando. Espera unos minutos: vuelve solo y no se pierde ningún turno.';
function getIps() { const v = store.datos.config.ip_permitidas; return { activa: !!(v && v.activa), lista: Array.isArray(v?.lista) ? v.lista : [] }; }
function setIps(v) { store.datos.config.ip_permitidas = { activa: !!v.activa, lista: v.lista }; store.guardar(); }
/** Sonidos de aviso disponibles (los mismos de client/src/controllers/sonidos.ts). */
const SONIDOS = ['dingdong', 'tres-tonos', 'campana', 'marimba', 'clasico', 'ninguno'];
const getSonido = () => (SONIDOS.includes(getConfig('sonido')) ? getConfig('sonido') : 'dingdong');
function getConfigPublica() {
  return {
    asesorasObligatorio: asesorasObligatorio(),
    mantenimiento: mantenimientoPublico(),
    servicio: { activo: getHorario().activo, inicio: getHorario().inicio, fin: getHorario().fin, abierto: servicioAbierto() },
    establecimiento: getConfig('establecimiento'),
    volumen:         parseFloat(getConfig('volumen')),
    silencio:        getConfig('silencio') === true || getConfig('silencio') === 'true',
    sonido:          getSonido(),                                     // sonido de aviso al llamar un turno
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
const MAX_CAJAS = 20;   // probado con 20 asesoras a la vez (server/tests/masiva.js)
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

module.exports = { SONIDOS, getMantenimiento, setMantenimiento, MENSAJE_MANTENIMIENTO, getPantallasEsperadas, setPantallasEsperadas, getCierreSesiones, setCierreSesiones, diaBogota, asesorasObligatorio, asesorasObligatorioForzado, setAsesorasObligatorio, getHorario, setHorario, servicioAbierto, mensajeFueraDeServicio, minutosBogota, getIps, setIps, getConfig, setConfig, getConfigPublica, getCategoriasAyuda, setCategoriasAyuda, CATEGORIAS_AYUDA_INICIALES, MAX_CATEGORIAS_AYUDA, getCajasEstado, setCajaEstado, getSessionSecret, dondeSeGuardanTurnos, getNumCajas, setNumCajas, MAX_CAJAS };
