/**
 * services/tiempoReal.service.js — Socket.IO: difusión de eventos y exclusividad de caja.
 *
 * Exclusividad: una caja solo puede estar en uso por UN equipo a la vez.
 *  - Cada navegador genera un clientId (sessionStorage) y lo envía al identificarse.
 *  - Mismo clientId (recarga / reconexión)  → recupera su caja y expulsa la sesión vieja.
 *  - Otro clientId con la caja en uso        → se rechaza.
 *  - Si el dueño se desconecta, su caja queda reservada GRACIA_MS por si solo recarga.
 */
const { presencia, ocupacion, calcularPresencia } = require('../models/presencia.model');
const configModel = require('../models/configuracion.model');

const GRACIA_MS = parseInt(process.env.GRACIA_MS) || 15000;
let io = null;

function setIo(instancia) { io = instancia; }

function emitir(evento, datos) {
  // Se recuerda el último estado del modo actualización que se avisó: así su apagado automático (al llegar al tope) siempre se avisa
  if (evento === 'config_actualizada' && datos && datos.mantenimiento) estabaMant = !!datos.mantenimiento.activo;
  if (io) io.emit(evento, datos);
}

/** Solo a los paneles de administración conectados (sala "admins"). */
function emitirAdmins(evento, datos) { if (io) io.to('admins').emit(evento, datos); }

/** Solo al equipo que está usando una caja. */
function emitirACaja(caja, evento, datos) {
  const occ = ocupacion[caja];
  if (occ) io?.sockets.sockets.get(occ.socketId)?.emit(evento, datos);
}
// Presencia agrupada: si se conectan o desconectan muchos equipos a la vez, se envía UN solo aviso cada 300 ms
// (antes, cada conexión avisaba a todas las demás: con 400 conexiones eran ~160 000 mensajes y el servidor se saturaba).
const PRESENCIA_MS = 300;
let presenciaPendiente = null;
function emitirPresencia() {
  if (presenciaPendiente) return;
  presenciaPendiente = setTimeout(() => {
    presenciaPendiente = null;
    emitir('presencia_actualizada', calcularPresencia(configModel.getNumCajas()));
  }, PRESENCIA_MS);
  presenciaPendiente.unref?.();
}

const socketVivo = id => !!id && !!io && io.sockets.sockets.has(id);

function intentarOcupar(socket, caja, clientId, asesora = null) {
  const occ   = ocupacion[caja];
  const ahora = Date.now();

  if (occ) {
    const vivo = socketVivo(occ.socketId) && occ.socketId !== socket.id;
    const mismaAsesora = !!asesora && occ.asesoraId === asesora.id;   // la misma asesora puede cambiar de equipo
    if (vivo && occ.clientId !== clientId && !mismaAsesora) {
      const quien = occ.asesoraNombre ? `por ${occ.asesoraNombre}` : 'por otra persona o equipo';
      return { ok: false, error: `La Caja ${caja} ya está siendo usada ${quien}.` };
    }
    if (!vivo && occ.liberadaEn && occ.clientId !== clientId && !mismaAsesora && ahora - occ.liberadaEn < GRACIA_MS) {
      const seg = Math.ceil((GRACIA_MS - (ahora - occ.liberadaEn)) / 1000);
      return { ok: false, error: `La Caja ${caja} se acaba de liberar. Intenta de nuevo en ${seg}s.` };
    }
    if (vivo) {                       // mismo equipo en otra pestaña/conexión → desplaza la vieja
      io.sockets.sockets.get(occ.socketId)?.emit('caja_desplazada', {
        caja, motivo: 'Esta caja se abrió en otra ventana del mismo equipo.'
      });
      delete presencia[occ.socketId];
    }
  }
  ocupacion[caja] = { clientId, socketId: socket.id, liberadaEn: null, asesoraId: asesora?.id ?? null, asesoraNombre: asesora?.nombre ?? '' };
  return { ok: true };
}
/** Caja que ya tiene abierta esta asesora en otra conexión viva (distinta de `socketId`), o 0. Una asesora = una caja. */
function cajaDeAsesora(asesoraId, socketId) {
  for (const [caja, occ] of Object.entries(ocupacion)) {
    if (occ.asesoraId === asesoraId && occ.socketId !== socketId && socketVivo(occ.socketId)) return Number(caja);
  }
  return 0;
}
/** La asesora termina (Salir): su caja queda libre al instante, sin esperar la gracia. */
function soltarDeSocket(socketId) {
  for (const [caja, occ] of Object.entries(ocupacion)) {
    if (occ.socketId === socketId) { delete ocupacion[caja]; }
  }
  delete presencia[socketId];
  emitirPresencia();
}
/** Saca de su caja a una asesora (sesión vencida, cuenta desactivada o restablecida) y le avisa. */
function expulsarAsesora(asesoraId, motivo) {
  let alguna = false;
  for (const [caja, occ] of Object.entries(ocupacion)) {
    if (occ.asesoraId !== asesoraId) continue;
    io?.sockets.sockets.get(occ.socketId)?.emit('sesion_asesora_vencida', { motivo });
    delete presencia[occ.socketId]; delete ocupacion[caja]; alguna = true;
  }
  if (alguna) emitirPresencia();
  return alguna;
}
/** Se empezó a exigir sesión: las cajas abiertas sin asesora vuelven a la pantalla de acceso. */
function expulsarSinSesion() {
  let alguna = false;
  for (const [caja, occ] of Object.entries(ocupacion)) {
    if (occ.asesoraId) continue;
    io?.sockets.sockets.get(occ.socketId)?.emit('sesion_asesora_vencida', { motivo: 'Ahora se exige iniciar sesión con tu cédula.' });
    delete presencia[occ.socketId]; delete ocupacion[caja]; alguna = true;
  }
  if (alguna) emitirPresencia();
}
/** Saca de su caja a todas las asesoras con sesión (cambio de turno o cierre manual). Devuelve cuántas. */
function expulsarTodasLasAsesoras(motivo) {
  const ids = new Set(Object.values(ocupacion).map(o => o.asesoraId).filter(Boolean));
  let n = 0; for (const id of ids) if (expulsarAsesora(id, motivo)) n++;
  return n;
}
const cerrarSesionesDeAsesora = (asesoraId, motivo = 'Tu sesión terminó. Vuelve a entrar con tu cédula.') => expulsarAsesora(asesoraId, motivo);
// Horario de servicio: al abrir o cerrar, todos los equipos reciben la configuración nueva (revisa cada 20 s)
let estabaAbierto = configModel.servicioAbierto();
let estabaMant = configModel.getMantenimiento().activo;   // el modo actualización también se apaga solo al llegar al tope
setInterval(() => {
  const ahora = configModel.servicioAbierto();
  const mant = configModel.getMantenimiento().activo;
  if (ahora !== estabaAbierto || mant !== estabaMant) { estabaAbierto = ahora; estabaMant = mant; emitir('config_actualizada', configModel.getConfigPublica()); }
}, 20_000).unref();

/** Marca como "recién liberadas" las cajas de un socket que se desconectó. */
function liberarSocket(socketId) {
  for (const occ of Object.values(ocupacion)) {
    if (occ.socketId === socketId) occ.liberadaEn = Date.now();
  }
}

/** El administrador libera una caja a la fuerza. Devuelve true si estaba ocupada. */
function liberarCaja(caja, motivo = 'El administrador liberó esta caja.') {
  const occ = ocupacion[caja];
  if (!occ) return false;
  io?.sockets.sockets.get(occ.socketId)?.emit('caja_desplazada', { caja, motivo });
  delete presencia[occ.socketId];
  delete ocupacion[caja];
  emitirPresencia();
  return true;
}

/** Cierra al instante las sesiones abiertas de un administrador (cuando lo eliminan). */
function cerrarSesionesDeAdmin(adminId, motivo = 'Tu usuario fue eliminado por el administrador principal.') {
  for (const [socketId, p] of Object.entries(presencia)) {
    if (p.tipo === 'admin' && p.adminId === adminId) {
      const s = io?.sockets.sockets.get(socketId);
      s?.leave('admins');                               // deja de recibir avisos de administración
      s?.emit('sesion_cerrada', { motivo });
      delete presencia[socketId];
    }
  }
  emitirPresencia();
}

module.exports = { expulsarTodasLasAsesoras, expulsarSinSesion, cajaDeAsesora, soltarDeSocket, cerrarSesionesDeAsesora, emitirAdmins, emitirACaja, cerrarSesionesDeAdmin, setIo, emitir, emitirPresencia, intentarOcupar, liberarSocket, liberarCaja };
