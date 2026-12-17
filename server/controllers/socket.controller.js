/**
 * controllers/socket.controller.js — Eventos en tiempo real (Socket.IO).
 *   identificar  → el equipo dice si es caja / pantalla / admin (y ocupa la caja si corresponde)
 *   heartbeat    → "sigo conectado"
 *   llamar_turno → solo el equipo que ocupa la caja puede llamar un turno
 * Todo payload se valida: nada de lo que llegue puede tumbar el servidor.
 */
const turnoModel  = require('../models/turno.model');
const configModel = require('../models/configuracion.model');
const { presencia, ocupacion } = require('../models/presencia.model');
const tiempoReal  = require('../services/tiempoReal.service');
const { adminDeCookie } = require('../middlewares/autenticacion');
const { formatTurno } = require('../utils/turno');
const { esCajaValida } = require('../utils/validaciones');

const novedadModel = require('../models/novedad.model');

const ANTIREBOTE_MS = 400;
// Tiempo mínimo entre dos "Volver a llamar" de la misma caja (en pruebas se puede acortar con REPETIR_ESPERA_MS)
const REPETIR_ESPERA_MS = parseInt(process.env.REPETIR_ESPERA_MS) || 5000;
// En producción no se registra cada conexión/desconexión (llenaba los logs de Render); los turnos y novedades sí.
const logConexion = process.env.NODE_ENV === 'production' ? () => {} : (...a) => console.log(...a);
// "Devolver turno" está deshabilitado en las cajas; el servidor también lo bloquea (antes se podía usar enviando el evento a mano).
// Para volver a habilitarlo: variable DEVOLVER_HABILITADO=si en Render y la constante del mismo nombre en CajaPage.tsx.
const DEVOLVER_HABILITADO = /^(si|sí|true|1)$/i.test(process.env.DEVOLVER_HABILITADO || '');
/** Mensaje para la caja: los errores esperados (con código) se muestran; los inesperados, no (sin detalles internos). */
const mensajeError = (err, porDefecto) => (err && err.code === 'NEGOCIO' ? err.message : porDefecto);

/** Mensaje si la caja está retenida por una novedad sin resolver (o null si puede seguir). */
function bloqueoPorNovedad(caja) {
  const n = novedadModel.abiertaDeCaja(caja);
  return n ? `El turno ${formatTurno(n.turno)} tiene una novedad pendiente de revisión. Espera a que el administrador la resuelva y libere el turno.` : null;
}

function registrar(io) {
  io.on('connection', (socket) => {
    logConexion(`[+] ${socket.id}`);
    let ultimoLlamado = 0;

    // Anti-inundación: un equipo legítimo envía ~1 evento cada 10 s (heartbeat). Más de 300 en 10 s es un abuso.
    const ventana = { n: 0, desde: Date.now() };
    socket.use((_paquete, next) => {
      const ahora = Date.now();
      if (ahora - ventana.desde > 10_000) { ventana.n = 0; ventana.desde = ahora; }
      if (++ventana.n > 300) { console.warn(`[!] ${socket.id} desconectado por inundación de eventos`); socket.disconnect(true); return; }
      next();
    });

    socket.on('identificar', (datos, cb) => {
      const responder = typeof cb === 'function' ? cb : () => {};
      try {
        const tipo     = datos?.tipo;
        const caja     = parseInt(datos?.caja);
        const clientId = typeof datos?.clientId === 'string' ? datos.clientId.slice(0, 64) : '';

        if (!['caja', 'pantalla', 'admin'].includes(tipo)) return responder({ ok: false, error: 'Tipo inválido' });
        const admin = tipo === 'admin' ? adminDeCookie(socket.handshake.headers.cookie) : null;
        if (tipo === 'admin' && !admin) {
          return responder({ ok: false, error: 'Sesión de administrador requerida' });
        }
        tiempoReal.liberarSocket(socket.id);   // si antes tenía otra caja, la suelta

        if (tipo === 'caja') {
          if (!esCajaValida(caja, configModel.getNumCajas())) return responder({ ok: false, error: `Esa caja no existe: hay ${configModel.getNumCajas()} cajas.` });
          if (!clientId) return responder({ ok: false, error: 'Falta identificador del equipo' });
          const r = tiempoReal.intentarOcupar(socket, caja, clientId);
          if (!r.ok) return responder(r);
        }
        presencia[socket.id] = { tipo, caja: tipo === 'caja' ? caja : null, lastHB: Date.now(), adminId: admin ? admin.id : null };
        if (tipo === 'admin') socket.join('admins'); else socket.leave('admins');   // avisos de novedades: solo administradores
        tiempoReal.emitirPresencia();
        responder({ ok: true });
      } catch (err) {
        console.error('Error en identificar:', err.message);
        responder({ ok: false, error: 'Error interno' });
      }
    });

    socket.on('heartbeat', () => {
      if (presencia[socket.id]) presencia[socket.id].lastHB = Date.now();
    });

    // Estado inicial para el cliente que se conecta
    socket.emit('estado_actualizado', turnoModel.getEstado());
    socket.emit('config_actualizada', configModel.getConfigPublica());

    socket.on('llamar_turno', (payload, callback) => {
      const responder = typeof callback === 'function' ? callback : () => {};
      try {
        const caja = parseInt(payload?.caja);
        if (!esCajaValida(caja, configModel.getNumCajas())) return responder({ ok: false, error: `Esa caja no existe: hay ${configModel.getNumCajas()} cajas.` });

        // Solo el equipo que ocupa la caja puede llamar turnos desde ella
        const occ = ocupacion[caja];
        if (!occ || occ.socketId !== socket.id) {
          return responder({ ok: false, error: `Este equipo no tiene asignada la Caja ${caja}.` });
        }
        const retenida = bloqueoPorNovedad(caja);
        if (retenida) return responder({ ok: false, error: retenida, novedad: true });
        // Anti-rebote en el servidor (además del cliente)
        const ahora = Date.now();
        if (ahora - ultimoLlamado < ANTIREBOTE_MS) return responder({ ok: false, error: 'Espera un momento antes de llamar otro turno.' });
        ultimoLlamado = ahora;

        const resultado = turnoModel.asignarTurno(caja);
        io.emit('nuevo_turno', { ...resultado, estado: turnoModel.getEstado() });
        responder({ ok: true, ...resultado });
        console.log(`Turno ${formatTurno(resultado.turno)} → Caja ${caja}`);
      } catch (err) {
        if (err.code !== 'NEGOCIO') console.error('Error al asignar turno:', err.message);
        responder({ ok: false, error: mensajeError(err, 'No se pudo llamar el turno. Inténtalo de nuevo.') });
      }
    });

    // "Volver a llamar": la asesora tiene un turno en atención y el usuario no se presentó o no escuchó.
    // Se anuncia OTRA VEZ en la TV el mismo turno; no se gasta un número nuevo.
    let ultimaRepeticion = 0;
    socket.on('repetir_turno', (payload, callback) => {
      const responder = typeof callback === 'function' ? callback : () => {};
      try {
        const caja = parseInt(payload?.caja);
        if (!esCajaValida(caja, configModel.getNumCajas())) return responder({ ok: false, error: `Esa caja no existe: hay ${configModel.getNumCajas()} cajas.` });
        const occ = ocupacion[caja];
        if (!occ || occ.socketId !== socket.id) return responder({ ok: false, error: `Este equipo no tiene asignada la Caja ${caja}.` });
        const retenida = bloqueoPorNovedad(caja);
        if (retenida) return responder({ ok: false, error: retenida, novedad: true });
        // Espera entre repeticiones: la TV tarda ~10 s en decir un turno; sin esto se podía llenar de avisos
        const ahora = Date.now();
        if (ahora - ultimaRepeticion < REPETIR_ESPERA_MS) {
          return responder({ ok: false, error: `Espera ${Math.ceil((REPETIR_ESPERA_MS - (ahora - ultimaRepeticion)) / 1000)} s antes de volver a llamar.` });
        }
        const { turno } = turnoModel.repetirTurno(caja);
        ultimaRepeticion = ahora;
        io.emit('turno_repetido', { turno, caja });       // solo lo anuncia la TV; no cambia contador, historial ni reportes
        responder({ ok: true, turno, caja });
        console.log(`🔁 Turno ${formatTurno(turno)} llamado otra vez → Caja ${caja}`);
      } catch (err) {
        if (err.code !== 'NEGOCIO') console.error('Error al repetir turno:', err.message);
        responder({ ok: false, error: mensajeError(err, 'No se pudo volver a llamar el turno.') });
      }
    });

    // La asesora deshace su último turno (el cliente ya pidió confirmación)
    socket.on('devolver_turno', (payload, callback) => {
      const responder = typeof callback === 'function' ? callback : () => {};
      if (!DEVOLVER_HABILITADO) return responder({ ok: false, error: 'La opción de devolver turno está deshabilitada.' });
      try {
        const caja = parseInt(payload?.caja);
        if (!esCajaValida(caja, configModel.getNumCajas())) return responder({ ok: false, error: `Esa caja no existe: hay ${configModel.getNumCajas()} cajas.` });
        const occ = ocupacion[caja];
        if (!occ || occ.socketId !== socket.id) {
          return responder({ ok: false, error: `Este equipo no tiene asignada la Caja ${caja}.` });
        }
        const retenida = bloqueoPorNovedad(caja);
        if (retenida) return responder({ ok: false, error: retenida, novedad: true });
        const ahora = Date.now();
        if (ahora - ultimoLlamado < ANTIREBOTE_MS) return responder({ ok: false, error: 'Espera un momento.' });
        ultimoLlamado = ahora;

        const { turno } = turnoModel.devolverTurno(caja);
        const estado = turnoModel.getEstado();
        io.emit('turno_devuelto', { turno, caja, estado });
        io.emit('estado_actualizado', estado);
        responder({ ok: true, turno, caja });
        console.log(`Turno ${formatTurno(turno)} devuelto por Caja ${caja}`);
      } catch (err) {
        responder({ ok: false, error: mensajeError(err, 'No se pudo devolver el turno.') });
      }
    });

    // La asesora reporta una novedad del turno que tiene en atención. Caja y turno los decide el SERVIDOR.
    let ultimoReporte = 0;
    socket.on('reportar_novedad', async (payload, callback) => {
      const responder = typeof callback === 'function' ? callback : () => {};
      try {
        const caja = parseInt(payload?.caja);
        if (!esCajaValida(caja, configModel.getNumCajas())) return responder({ ok: false, error: `Esa caja no existe: hay ${configModel.getNumCajas()} cajas.` });
        const occ = ocupacion[caja];
        if (!occ || occ.socketId !== socket.id) return responder({ ok: false, error: `Este equipo no tiene asignada la Caja ${caja}.` });
        if (typeof payload?.descripcion !== 'string') return responder({ ok: false, error: 'Describe qué sucedió.' });
        const ahora = Date.now();
        if (ahora - ultimoReporte < 1500) return responder({ ok: false, error: 'El reporte ya se está enviando.' });
        ultimoReporte = ahora;

        const actual = turnoModel.turnoActualDeCaja(caja);
        if (!actual) return responder({ ok: false, error: 'Esta caja todavía no ha llamado ningún turno.' });

        const n = await novedadModel.crear({ caja, turno: actual.turno, turnoId: actual.id, descripcion: payload.descripcion });
        responder({ ok: true, novedad: { id: n.id, turno: n.turno, caja: n.caja, estado: n.estado, creadoEn: n.creadoEn } });
        // Aviso inmediato al panel (sin la descripción: el panel la pide con su sesión)
        tiempoReal.emitirAdmins('novedad_nueva', { id: n.id, turno: n.turno, caja: n.caja, pendientes: novedadModel.pendientes() });
        require('../services/telegram.service').alertarNovedad(n);   // al celular de los administradores (si está activo)
        tiempoReal.emitir('estado_actualizado', turnoModel.getEstado());
        console.log(`📝 Novedad #${n.id}: turno ${formatTurno(n.turno)} · Caja ${caja}`);
      } catch (err) {
        if (!['VALIDACION', 'DUPLICADO', 'BD'].includes(err.code)) console.error('Error al reportar novedad:', err.message);
        responder({ ok: false, error: err.code ? err.message : 'No se pudo enviar el reporte.' });
      }
    });

    socket.on('disconnect', () => {
      tiempoReal.liberarSocket(socket.id);
      delete presencia[socket.id];
      tiempoReal.emitirPresencia();
      logConexion(`[-] ${socket.id}`);
    });
  });

  // Revisar timeouts de heartbeat cada 12 s y re-emitir presencia
  setInterval(tiempoReal.emitirPresencia, 12000).unref();
}

module.exports = { registrar };
