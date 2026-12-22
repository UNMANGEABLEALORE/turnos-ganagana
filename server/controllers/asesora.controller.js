/**
 * controllers/asesora.controller.js — Registro, acceso y administración de las asesoras.
 *   Públicas:  POST registro · POST entrar · POST salir · GET yo · POST clave
 *   Admin:     GET listar · POST :id/aprobar · :id/estado · :id/restablecer · DELETE :id
 */
const crypto = require('crypto');
const sesion = require('../utils/sesion');
const asesoraModel = require('../models/asesora.model');
const actividad = require('../models/actividad.model');
const sesionAsesora = require('../middlewares/sesionAsesora');
const { validarNombreReal, formatearNombre } = require('../utils/validaciones');
const telegram = require('../services/telegram.service');
const configModel = require('../models/configuracion.model');
const cedulaDe = req => asesoraModel.normalizarCedula(req.body?.cedula);
/** POST /api/asesoras/registro — queda "pendiente" hasta que un administrador la apruebe. */
async function registrar(req, res) {
  const { nombre, clave, consentimiento } = req.body || {};
  if (consentimiento !== true) return res.status(400).json({ ok: false, error: 'Debes autorizar el tratamiento de tus datos personales.' });
  const cedula = cedulaDe(req);
  if (!cedula) return res.status(400).json({ ok: false, error: 'Escribe tu cédula solo con números (6 a 10 dígitos).' });
  const errNombre = validarNombreReal(nombre);
  if (errNombre) return res.status(400).json({ ok: false, error: errNombre });
  const errPin = asesoraModel.validarPin(clave, cedula);   // "clave" en la API = el PIN de 4 números
  if (errPin) return res.status(400).json({ ok: false, error: errPin });
  try {
    const a = await asesoraModel.crear({ cedula, nombre: formatearNombre(nombre), hash: asesoraModel.hashPin(clave) });
    res.locals.fallo?.();   // cuenta para el límite de registros por IP
    await actividad.registrar(null, 'Solicitud de asesora', `${a.nombre} (cédula ···${a.cedulaFin})`, req.ip);
    telegram.difundir(`🧾 <b>Nueva asesora por aprobar</b>\n${telegram.esc(a.nombre)} · cédula ···${a.cedulaFin}\nApruébala en el panel → Asesoras.`).catch(() => {});
    res.status(201).json({ ok: true, mensaje: 'Solicitud enviada. Un administrador debe aprobarla antes de que puedas entrar.' });
  } catch (e) {
    if (e.code === 'DUPLICADO') return res.status(409).json({ ok: false, error: 'Esa cédula ya está registrada. Si olvidaste tu PIN, usa "¿Olvidaste tu PIN?" o pide al administrador que lo restablezca.' });
    throw e;
  }
}
/** POST /api/asesoras/entrar */
async function entrar(req, res) {
  const { clave } = req.body || {};
  const cedula = cedulaDe(req);
  const MAL = 'Cédula o PIN incorrectos.';
  if (!cedula || typeof clave !== 'string') { res.locals.fallo(); return res.status(401).json({ ok: false, error: MAL }); }
  const espera = asesoraModel.bloqueada(cedula);
  if (espera) return res.status(429).json({ ok: false, error: `Demasiados intentos con esta cédula. Espera ${espera}s.`, espera });
  const a = asesoraModel.buscarPorCedula(cedula);
  const ok = asesoraModel.verificarPin(clave, a ? a.hash : 'x:00');   // se ejecuta aunque no exista, para no revelar cuentas por tiempo
  if (!a || !ok) {
    res.locals.fallo(); asesoraModel.registrarFallo(cedula);
    return res.status(401).json({ ok: false, error: MAL });
  }
  if (a.estado === 'pendiente') return res.status(403).json({ ok: false, pendiente: true, error: 'Tu registro está pendiente de aprobación por un administrador.' });
  if (a.estado !== 'activa') return res.status(403).json({ ok: false, error: 'Tu cuenta está desactivada. Habla con un administrador.' });
  res.locals.exito(); asesoraModel.limpiarFallos(cedula);
  await sesionAsesora.iniciarSesion(req, res, a);
  await asesoraModel.actualizar(a.id, { ultimoIngreso: new Date().toISOString() });
  res.json({ ok: true, asesora: asesoraModel.publico(a) });
}
/** POST /api/asesoras/salir */
async function salir(req, res) { await sesionAsesora.cerrarSesion(req, res); res.json({ ok: true }); }
/** GET /api/asesoras/yo */
function yo(req, res) {
  const a = sesionAsesora.asesoraDeCookie(req.headers.cookie);
  if (!a) return res.status(401).json({ ok: false });
  res.json({ ok: true, asesora: asesoraModel.publico(a) });
}
/** POST /api/asesoras/clave — la asesora cambia su propia clave (obligatorio tras un restablecimiento). */
async function cambiarClave(req, res) {
  const { actual, nueva } = req.body || {};
  const a = req.asesora;
  if (!asesoraModel.verificarPin(actual, a.hash)) { res.locals.fallo?.(); return res.status(401).json({ ok: false, error: 'El PIN actual no es correcto.' }); }
  const err = asesoraModel.validarPin(nueva);
  if (err) return res.status(400).json({ ok: false, error: err });
  await asesoraModel.actualizar(a.id, { hash: asesoraModel.hashPin(nueva), debeCambiar: false, claveSolicitada: null });
  await asesoraModel.cerrarSesionesDe(a.id, req.sesionHuella);   // las sesiones de otros equipos se cierran; esta sigue abierta
  res.json({ ok: true });
}
/** POST /api/asesoras/olvide — "¿Olvidaste tu clave?": avisa al administrador por el panel y Telegram. No revela si la cédula existe. */
async function olvide(req, res) {
  const cedula = cedulaDe(req);
  res.locals.fallo?.();   // cada petición cuenta para el límite por IP
  if (!cedula) return res.status(400).json({ ok: false, error: 'Escribe tu cédula (solo números).' });
  const a = asesoraModel.buscarPorCedula(cedula);
  if (a && a.estado === 'activa') {
    const reciente = a.claveSolicitada && Date.now() - new Date(a.claveSolicitada).getTime() < 10 * 60_000;   // no se repite el aviso en 10 min
    if (!reciente) {
      await asesoraModel.actualizar(a.id, { claveSolicitada: new Date().toISOString() });
      await actividad.registrar(null, 'Asesora olvidó su PIN', `${a.nombre} (cédula ···${a.cedulaFin})`, req.ip);
      telegram.difundir(`🔑 <b>${telegram.esc(a.nombre)}</b> (cédula ···${a.cedulaFin}) olvidó su PIN.\nConfirma que sea ella y usa <b>Restablecer PIN</b> en el panel → Asesoras.`)?.catch?.(() => {});
    }
  }
  res.json({ ok: true, mensaje: 'Listo. Si tu cédula está registrada, ya se avisó al administrador: te dará un PIN temporal.' });
}
// ── Administración ───────────────────────────────────────────────────────────
const idDe = req => { const n = parseInt(req.params.id); return Number.isInteger(n) ? n : 0; };
const noExiste = res => res.status(404).json({ ok: false, error: 'Esa asesora no existe.' });
function listar(_req, res) {
  const orden = { pendiente: 0, activa: 1, inactiva: 2 };
  const turnosHoy = require('../models/turno.model').turnosHoyPorAsesora();
  const tiempoReal = require('../services/tiempoReal.service');
  const lista = asesoraModel.listar().map(a => ({ ...asesoraModel.publico(a), turnosHoy: turnosHoy[a.nombre] || 0, caja: tiempoReal.cajaDeAsesora(a.id, '') || null })).sort((a, b) => orden[a.estado] - orden[b.estado] || a.nombre.localeCompare(b.nombre));
  res.json({ ok: true, asesoras: lista });
}
/** POST /api/asesoras/:id/caja { caja: n | null } — el administrador cambia (o quita) la caja de una asesora. */
async function asignarCaja(req, res) {
  const a = asesoraModel.buscarPorId(idDe(req)); if (!a) return noExiste(res);
  const v = req.body?.caja;
  const total = configModel.getNumCajas();
  if (v !== null && !(Number.isInteger(v) && v >= 1 && v <= total)) return res.status(400).json({ ok: false, error: `La caja debe ser un número de 1 a ${total}, o vacío para quitarla.` });
  // Una caja es de UNA sola asesora: si otra la tenía, se le quita (y si la tiene abierta, se le cierra con aviso)
  if (v !== null) {
    for (const otra of asesoraModel.listar().filter(o => o.id !== a.id && o.cajaAsignada === v)) {
      await asesoraModel.actualizar(otra.id, { cajaAsignada: null });
      if (require('../services/tiempoReal.service').cajaDeAsesora(otra.id, '') === v) require('../services/tiempoReal.service').cerrarSesionesDeAsesora(otra.id, `El administrador le asignó la Caja ${v} a otra asesora. Pídele que te asigne una caja.`);
      await actividad.registrar(req.admin, 'Cambió la caja de una asesora', `${otra.nombre} (···${otra.cedulaFin}): sin caja (la Caja ${v} pasó a ${a.nombre})`, req.ip);
    }
  }
  await asesoraModel.actualizar(a.id, { cajaAsignada: v });
  const abierta = require('../services/tiempoReal.service').cajaDeAsesora(a.id, '');
  if (abierta && abierta !== v) require('../services/tiempoReal.service').cerrarSesionesDeAsesora(a.id, 'El administrador cambió tu caja. Entra de nuevo con tu cédula y PIN.');
  await actividad.registrar(req.admin, 'Cambió la caja de una asesora', `${a.nombre} (···${a.cedulaFin}): ${v ? 'Caja ' + v : 'sin caja asignada'}`, req.ip);
  res.json({ ok: true, asesora: asesoraModel.publico(a) });
}
async function aprobar(req, res) {
  const a = asesoraModel.buscarPorId(idDe(req)); if (!a) return noExiste(res);
  await asesoraModel.actualizar(a.id, { estado: 'activa', aprobadaPor: req.admin.nombre });
  await actividad.registrar(req.admin, 'Aprobó una asesora', `${a.nombre} (···${a.cedulaFin})`, req.ip);
  res.json({ ok: true, asesora: asesoraModel.publico(a) });
}
async function cambiarEstado(req, res) {
  const a = asesoraModel.buscarPorId(idDe(req)); if (!a) return noExiste(res);
  const estado = req.body?.estado;
  if (!['activa', 'inactiva'].includes(estado)) return res.status(400).json({ ok: false, error: 'Estado inválido.' });
  await asesoraModel.actualizar(a.id, { estado });
  if (estado === 'inactiva') { await asesoraModel.cerrarSesionesDe(a.id); require('../services/tiempoReal.service').cerrarSesionesDeAsesora(a.id); }
  await actividad.registrar(req.admin, estado === 'activa' ? 'Activó una asesora' : 'Desactivó una asesora', `${a.nombre} (···${a.cedulaFin})`, req.ip);
  res.json({ ok: true, asesora: asesoraModel.publico(a) });
}
/** Genera una clave temporal (se muestra UNA vez) y obliga a cambiarla al entrar. */
async function restablecer(req, res) {
  const a = asesoraModel.buscarPorId(idDe(req)); if (!a) return noExiste(res);
  let temporal;
  do { temporal = String(crypto.randomInt(0, 10000)).padStart(4, '0'); } while (asesoraModel.validarPin(temporal));   // PIN temporal de 4 números, no trivial
  await asesoraModel.actualizar(a.id, { hash: asesoraModel.hashPin(temporal), debeCambiar: true, claveSolicitada: null });
  await asesoraModel.cerrarSesionesDe(a.id);
  require('../services/tiempoReal.service').cerrarSesionesDeAsesora(a.id);
  await actividad.registrar(req.admin, 'Restableció el PIN de una asesora', `${a.nombre} (···${a.cedulaFin})`, req.ip);
  res.json({ ok: true, temporal });
}
async function eliminar(req, res) {
  const a = asesoraModel.buscarPorId(idDe(req)); if (!a) return noExiste(res);
  await asesoraModel.eliminar(a.id);
  require('../services/tiempoReal.service').cerrarSesionesDeAsesora(a.id);
  await actividad.registrar(req.admin, a.estado === 'pendiente' ? 'Rechazó una solicitud de asesora' : 'Eliminó una asesora', `${a.nombre} (···${a.cedulaFin})`, req.ip);
  res.json({ ok: true });
}
module.exports = { asignarCaja, olvide, registrar, entrar, salir, yo, cambiarClave, listar, aprobar, cambiarEstado, restablecer, eliminar };
