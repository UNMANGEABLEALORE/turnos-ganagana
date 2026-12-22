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
const { sesionDeCookie } = require('../middlewares/sesionAsesora');
const asesoraModel = require('../models/asesora.model');
const { ipAutorizada, MENSAJE: MENSAJE_RED } = require('../middlewares/redAutorizada');
const { ipDeSocket } = require('../utils/ip');
const { formatTurno } = require('../utils/turno');
const { esCajaValida } = require('../utils/validaciones');

const novedadModel = require('../models/novedad.model');
const ayudaService = require('../services/ayuda.service');

const ANTIREBOTE_MS = 400;
// Tiempo mínimo entre dos "Volver a llamar" de la misma caja (en pruebas se puede acortar con REPETIR_ESPERA_MS)
const REPETIR_ESPERA_MS = parseInt(process.env.REPETIR_ESPERA_MS) || 5000;
// Tiempo mínimo entre dos peticiones de ayuda de la misma caja (evita que se llene Telegram)
const AYUDA_ESPERA_MS = parseInt(process.env.AYUDA_ESPERA_MS) || 30_000;
// En producción no se registra cada conexión/desconexión (llenaba los logs de Render); los turnos y novedades sí.
const logConexion = process.env.NODE_ENV === 'production' ? () => {} : (...a) => console.log(...a);
// "Devolver turno" está deshabilitado en las cajas; el servidor también lo bloquea (antes se podía usar enviando el evento a mano).
// Para volver a habilitarlo: variable DEVOLVER_HABILITADO=si en Render y la constante del mismo nombre en CajaPage.tsx.
const DEVOLVER_HABILITADO = /^(si|sí|true|1)$/i.test(process.env.DEVOLVER_HABILITADO || '');
/** Mensaje para la caja: los errores esperados (con código) se muestran; los inesperados, no (sin detalles internos). */
const mensajeError = (err, porDefecto) => (err && err.code === 'NEGOCIO' ? err.message : porDefecto);

/** Mensaje si la caja está DETENIDA por una ayuda sin resolver (o null si puede seguir). Las ayudas que no bloquean no cuentan. */
function bloqueoPorNovedad(caja) {
  const n = novedadModel.abiertaDeCaja(caja);
  return n ? `Tu caja está detenida: hay una ayuda pendiente (${n.categoria || 'ayuda'}). Espera a que un administrador la resuelva o la suelte.` : null;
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

        if ((tipo === 'caja' || tipo === 'pantalla') && !ipAutorizada(ipDeSocket(socket))) return responder({ ok: false, ip: true, error: MENSAJE_RED });
        if (tipo === 'caja' && !configModel.servicioAbierto()) return responder({ ok: false, fuera: true, error: configModel.mensajeFueraDeServicio() });
        let sesionAs = null;
        if (tipo === 'caja' && configModel.asesorasObligatorio()) {
          sesionAs = sesionDeCookie(socket.handshake.headers.cookie);
          if (!sesionAs) return responder({ ok: false, sesion: true, error: 'Inicia sesión con tu cédula para usar la caja.' });
          // Cada asesora tiene SU caja (la primera que abre, o la que le asigna el administrador): no puede usar otra, ni saliendo y volviendo a entrar
          const suCaja = sesionAs.asesora.cajaAsignada;
          if (suCaja && suCaja !== caja) return responder({ ok: false, cajaAsignada: suCaja, error: `Tu caja es la Caja ${suCaja}. No puedes usar otra: si necesitas cambiar de caja, pídeselo al administrador.` });
          // Sin caja todavía: no puede quedarse con la caja de OTRA asesora activa (aunque esté libre); así nunca hay dos asesoras con la misma caja
          // (si la caja está ocupada, más abajo intentarOcupar responde con el nombre de quién la usa)
          const duena = !suCaja && !ocupacion[caja] && asesoraModel.listar().find(o => o.id !== sesionAs.asesora.id && o.estado === 'activa' && o.cajaAsignada === caja);
          if (duena) return responder({ ok: false, error: `La Caja ${caja} es de otra asesora. Pídele al administrador que te asigne una caja (Asesoras → Su caja).` });
          const otra = tiempoReal.cajaDeAsesora(sesionAs.asesora.id, socket.id);
          if (otra && otra !== caja) return responder({ ok: false, error: `Ya tienes abierta la Caja ${otra}. Ciérrala (Salir) antes de abrir otra.` });
        }
        if (tipo === 'caja') {
          if (!esCajaValida(caja, configModel.getNumCajas())) return responder({ ok: false, error: `Esa caja no existe: hay ${configModel.getNumCajas()} cajas.` });
          if (!clientId) return responder({ ok: false, error: 'Falta identificador del equipo' });
          const r = tiempoReal.intentarOcupar(socket, caja, clientId, sesionAs?.asesora ?? null);
          if (!r.ok) return responder(r);
          if (sesionAs && !sesionAs.asesora.cajaAsignada) asesoraModel.actualizar(sesionAs.asesora.id, { cajaAsignada: caja }).catch(e => console.error('No se pudo fijar la caja de la asesora:', e.message));
        }
        presencia[socket.id] = { tipo, caja: tipo === 'caja' ? caja : null, lastHB: Date.now(), adminId: admin ? admin.id : null, asesora: sesionAs ? sesionAs.asesora.nombre : '',
          voz: tipo === 'pantalla' ? datos?.voz !== false : undefined };   // TV con voz o "solo pantalla" (/pantalla?voz=no)
        if (tipo === 'admin') socket.join('admins'); else socket.leave('admins');   // avisos de novedades: solo administradores
        tiempoReal.emitirPresencia();
        responder({ ok: true });
      } catch (err) {
        console.error('Error en identificar:', err.message);
        responder({ ok: false, error: 'Error interno' });
      }
    });

    // La pantalla se monta cuando el socket ya estaba conectado (p. ej. tras iniciar sesión): pide el estado otra vez
    socket.on('pedir_estado', () => {
      socket.emit('estado_actualizado', turnoModel.getEstado());
      socket.emit('config_actualizada', configModel.getConfigPublica());
    });
    // "Salir" de la asesora: su caja queda libre al instante
    socket.on('liberar_caja', (_p, cb) => {
      tiempoReal.soltarDeSocket(socket.id);
      if (typeof cb === 'function') cb({ ok: true });
    });
    socket.on('heartbeat', () => {
      if (presencia[socket.id]) presencia[socket.id].lastHB = Date.now();
    });

    // Estado inicial para el cliente que se conecta
    socket.emit('estado_actualizado', turnoModel.getEstado());
    socket.emit('config_actualizada', configModel.getConfigPublica());

    socket.on('llamar_turno', (payload, callback) => {
      const responder = typeof callback === 'function' ? callback : () => {};
      if (configModel.getMantenimiento().activo) return responder({ ok: false, mantenimiento: true, error: configModel.MENSAJE_MANTENIMIENTO });   // modo actualización
      if (!configModel.servicioAbierto()) return responder({ ok: false, fuera: true, error: configModel.mensajeFueraDeServicio() });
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

        const resultado = turnoModel.asignarTurno(caja, occ.asesoraNombre || '');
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
      if (configModel.getMantenimiento().activo) return responder({ ok: false, mantenimiento: true, error: configModel.MENSAJE_MANTENIMIENTO });   // modo actualización
      if (!configModel.servicioAbierto()) return responder({ ok: false, fuera: true, error: configModel.mensajeFueraDeServicio() });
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
      if (configModel.getMantenimiento().activo) return responder({ ok: false, mantenimiento: true, error: configModel.MENSAJE_MANTENIMIENTO });   // modo actualización
      if (!configModel.servicioAbierto()) return responder({ ok: false, fuera: true, error: configModel.mensajeFueraDeServicio() });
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

    // La asesora pide AYUDA: elige una categoría (y, si quiere, escribe qué pasa). Caja y turno los decide el SERVIDOR.
    // Reemplaza al antiguo "Reportar novedad": un solo paso, llega a Telegram y se registra (y se crea el ticket en GLPI si está activo).
    let ultimaAyuda = 0;
    socket.on('pedir_ayuda', async (payload, callback) => {
      const responder = typeof callback === 'function' ? callback : () => {};
      if (configModel.getMantenimiento().activo) return responder({ ok: false, mantenimiento: true, error: configModel.MENSAJE_MANTENIMIENTO });   // modo actualización
      if (!configModel.servicioAbierto()) return responder({ ok: false, fuera: true, error: configModel.mensajeFueraDeServicio() });
      try {
        const caja = parseInt(payload?.caja);
        if (!esCajaValida(caja, configModel.getNumCajas())) return responder({ ok: false, error: `Esa caja no existe: hay ${configModel.getNumCajas()} cajas.` });
        const occ = ocupacion[caja];
        if (!occ || occ.socketId !== socket.id) return responder({ ok: false, error: `Este equipo no tiene asignada la Caja ${caja}.` });
        if (typeof payload?.categoria !== 'string') return responder({ ok: false, error: 'Elige qué tipo de ayuda necesitas.' });
        if (payload.texto !== undefined && payload.texto !== null && typeof payload.texto !== 'string') return responder({ ok: false, error: 'El mensaje no es válido.' });
        const ahora = Date.now();
        if (ahora - ultimaAyuda < AYUDA_ESPERA_MS) {
          return responder({ ok: false, error: `Ya pediste ayuda hace un momento. Espera ${Math.ceil((AYUDA_ESPERA_MS - (ahora - ultimaAyuda)) / 1000)} s.` });
        }
        const n = await ayudaService.pedir({ caja, categoriaId: payload.categoria, texto: payload.texto, asesora: ocupacion[caja]?.asesoraNombre || '' });
        ultimaAyuda = ahora;
        responder({ ok: true, ayuda: { id: n.id, turno: n.turno, caja: n.caja, categoria: n.categoria, bloquea: n.bloquea, estado: n.estado, creadoEn: n.creadoEn } });
      } catch (err) {
        if (!['VALIDACION', 'DUPLICADO', 'BD'].includes(err.code)) console.error('Error al pedir ayuda:', err.message);
        responder({ ok: false, error: err.code ? err.message : 'No se pudo enviar la ayuda. Inténtalo de nuevo.' });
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
