import { useEffect, useState, useRef, useCallback } from 'react';
import socket from './socket';
import type {
AckSocket,ConfigSistema,EstadoCaja,EstadoSistema,Presencia
} from '../models/types';
import { validarCaja } from '../models/validaciones';
import { MAX_CAJAS } from '../models/cajas';

// Identificador del equipo/pestaña: sobrevive a recargas (sessionStorage) pero NO se
// comparte entre equipos ni entre pestañas distintas. Sirve para que el servidor
// distinga "la misma cajera que recargó" de "otra persona que quiere entrar".
function obtenerClientId(): string {
  let id = sessionStorage.getItem('gg_cid');
  if (!id) {
    id = crypto.randomUUID?.() || String(Math.random()).slice(2) + Date.now();
    sessionStorage.setItem('gg_cid', id);
  }
  return id;
}

type TipoCliente = 'caja' | 'pantalla' | 'admin';

interface OpcionesSocket {
  tipo?: TipoCliente; caja?: number | null;
  /** Pantalla: false si esta TV no habla (/pantalla?voz=no). El panel lo usa para avisar de eco o falta de voz. */
  vozTV?: boolean;
  /** Caja: false mientras la asesora no ha iniciado sesión (no se ocupa la caja hasta que sea true). */
  habilitado?: boolean;
  /** Caja: la sesión de la asesora terminó (cambio de turno, cuenta desactivada o sin iniciar sesión). */
  alSesionAsesoraVencida?: (motivo: string) => void;
  /** Se llama por CADA turno que llega (aunque lleguen dos seguidos). La pantalla pública lo usa para anunciar en orden. */
  alNuevoTurno?: (t: { turno: number; caja: number }) => void;
  /** La asesora deshizo su último turno: la pantalla debe dejar de anunciarlo. */
  alTurnoDevuelto?: (t: { turno: number; caja: number }) => void;
  /** La asesora pulsó "Volver a llamar": la pantalla vuelve a anunciar ese mismo turno (no es un turno nuevo). */
  alTurnoRepetido?: (t: { turno: number; caja: number }) => void;
  /** El administrador eliminó esta sesión de admin. */
  alSesionCerrada?: (motivo: string) => void;
  /** Caja: el administrador resolvió la novedad y liberó el turno. */
  alNovedadResuelta?: (d: { caja: number; turno: number; solucion: string; resueltoPor?: string }) => void;
  /** Panel admin: llegó una novedad nueva o cambió alguna. */
  alNovedades?: (d: { nueva?: { id: number; turno: number; caja: number }; pendientes?: number }) => void;
}

type AckAyuda = AckSocket & { ayuda?: { id: number; turno: number | null; caja: number; categoria: string; bloquea: boolean; estado: string; creadoEn: string } };

interface NuevoTurnoEvento { turno: number; caja: number; estado?: EstadoSistema; }

/**
 * useSocket({ tipo, caja })
 *   tipo: 'caja' | 'pantalla' | 'admin'
 *   caja: 1-4 (solo cuando tipo='caja')
 * bloqueoCaja: texto con el motivo si la caja está en uso por otro equipo (o se perdió).
 */
export function useSocket({ tipo = 'caja', caja = null, vozTV = true, habilitado = true, alSesionAsesoraVencida, alNuevoTurno, alTurnoDevuelto, alTurnoRepetido, alSesionCerrada, alNovedadResuelta, alNovedades }: OpcionesSocket = {}) {
  const turnoRef = useRef(alNuevoTurno);
  turnoRef.current = alNuevoTurno;
  const devueltoRef = useRef(alTurnoDevuelto);
  devueltoRef.current = alTurnoDevuelto;
  const repetidoRef = useRef(alTurnoRepetido);
  repetidoRef.current = alTurnoRepetido;
  const asesoraVencidaRef = useRef(alSesionAsesoraVencida);
  asesoraVencidaRef.current = alSesionAsesoraVencida;
  const sesionRef = useRef(alSesionCerrada);
  sesionRef.current = alSesionCerrada;
  const resueltaRef = useRef(alNovedadResuelta);
  resueltaRef.current = alNovedadResuelta;
  const novedadesRef = useRef(alNovedades);
  novedadesRef.current = alNovedades;
  const [connected,   setConnected]   = useState<boolean>(socket.connected);
  const [estado,      setEstado]      = useState<EstadoSistema | null>(null);
  const [config,      setConfig]      = useState<ConfigSistema | null>(null);
  const [presencia,   setPresencia]   = useState<Presencia | null>(null);
  const [cajasEstado, setCajasEstado] = useState<Record<number, EstadoCaja>>({ 1: 'activa', 2: 'activa', 3: 'activa', 4: 'activa' });
  const [bloqueoCaja, setBloqueoCaja] = useState<string>('');
  const [cajaAsignada, setCajaAsignada] = useState<number>(0);   // la caja de esta asesora, si intentó usar otra
  // Internet del propio equipo (distinto de "conectado al servidor": el servidor puede caerse con internet y viceversa)
  const [sinInternet, setSinInternet] = useState<boolean>(typeof navigator !== 'undefined' && navigator.onLine === false);

  const hbRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const desplazadaRef = useRef(false);
  const fueraRef = useRef(false);   // la caja quedó bloqueada por estar fuera del horario de servicio   // si me quitaron la caja, no la recupero sola al reconectar

  const identificar = useCallback(() => {
    if (tipo === 'caja' && !habilitado) return;   // todavía no inició sesión: no se ocupa la caja
    socket.emit('identificar', { tipo, caja, clientId: obtenerClientId(), ...(tipo === 'pantalla' ? { voz: vozTV } : {}) }, (resp?: AckSocket) => {
      fueraRef.current = !!(resp as { fuera?: boolean } | undefined)?.fuera;
      setCajaAsignada(resp?.cajaAsignada ?? 0);
      if (resp?.ok) setBloqueoCaja('');
      else if (tipo === 'caja' && resp?.sesion) asesoraVencidaRef.current?.(resp.error || 'Inicia sesión para usar la caja.');
      else if (tipo === 'caja') setBloqueoCaja(resp?.error || 'No se pudo ocupar la caja');
    });
  }, [tipo, caja, habilitado, vozTV]);

  useEffect(() => {
    function arrancar() {
      if (!desplazadaRef.current) identificar();
      clearInterval(hbRef.current);
      hbRef.current = setInterval(() => socket.emit('heartbeat'), 10000);
    }

    const alVolverInternet = () => { setSinInternet(false); if (!socket.connected) socket.connect(); };
    const alPerderInternet = () => setSinInternet(true);
    // Si la red se corta, se avisa en cuanto el navegador lo detecta (sin esperar a que el socket expire)
    window.addEventListener('online',  alVolverInternet);
    window.addEventListener('offline', alPerderInternet);

    function onConnect()    { setConnected(true); arrancar(); }
    function onDisconnect() { setConnected(false); clearInterval(hbRef.current); }

    function onEstado(data: EstadoSistema) {
      setEstado(data);
      if (data.cajasEstado) setCajasEstado(data.cajasEstado);
    }

    function onNuevoTurno(data: NuevoTurnoEvento) {
      if (typeof data.turno === 'number' && typeof data.caja === 'number') turnoRef.current?.({ turno: data.turno, caja: data.caja });
      if (data.estado) {
        setEstado(data.estado);
        if (data.estado.cajasEstado) setCajasEstado(data.estado.cajasEstado);
      }
    }

    function onConfig(data: ConfigSistema)    {
      setConfig(data);
      // Abrió el horario de servicio: la caja que estaba bloqueada por horario se vuelve a ocupar sola
      if (tipo === 'caja' && fueraRef.current && data?.servicio?.abierto && !desplazadaRef.current) { fueraRef.current = false; socket.disconnect(); socket.connect(); }   // reconexión completa: al conectar se vuelve a ocupar la caja
    }
    function onPresencia(data: Presencia)     { setPresencia(data); }
    function onCajaEstado(data: { caja: number; estado: EstadoCaja }) {
      setCajasEstado(prev => ({ ...prev, [data.caja]: data.estado }));
    }
    // Otro equipo/pestaña tomó la caja, o el admin la liberó
    function onDesplazada(data: { caja: number; motivo?: string }) {
      if (tipo === 'caja' && data?.caja === caja) {
        desplazadaRef.current = true;
        setBloqueoCaja(data.motivo || 'Esta caja fue cerrada en este equipo.');
      }
    }

    function onDevuelto(data: NuevoTurnoEvento) {
      if (typeof data.turno === 'number' && typeof data.caja === 'number') devueltoRef.current?.({ turno: data.turno, caja: data.caja });
      if (data.estado) setEstado(data.estado);
    }
    function onRepetido(data: { turno?: number; caja?: number }) {
      if (typeof data?.turno === 'number' && typeof data?.caja === 'number') repetidoRef.current?.({ turno: data.turno, caja: data.caja });
    }
    function onAsesoraVencida(data: { motivo?: string }) { if (tipo === 'caja') asesoraVencidaRef.current?.(data?.motivo || 'Tu sesión terminó.'); }
    function onSesionCerrada(data: { motivo?: string }) { sesionRef.current?.(data?.motivo || 'Tu sesión fue cerrada.'); }
    function onNovedadResuelta(d: { caja: number; turno: number; solucion: string; resueltoPor?: string }) {
      if (tipo === 'caja' && d?.caja === caja) resueltaRef.current?.(d);
    }
    function onNovedadNueva(d: { id: number; turno: number; caja: number; pendientes?: number }) {
      if (tipo === 'admin') novedadesRef.current?.({ nueva: d, pendientes: d?.pendientes });
    }
    function onNovedadesAct(d: { pendientes?: number }) { if (tipo === 'admin') novedadesRef.current?.({ pendientes: d?.pendientes }); }

    socket.on('connect',               onConnect);
    socket.on('disconnect',            onDisconnect);
    socket.on('estado_actualizado',    onEstado);
    socket.on('nuevo_turno',           onNuevoTurno);
    socket.on('config_actualizada',    onConfig);
    socket.on('presencia_actualizada', onPresencia);
    socket.on('caja_estado_cambiado',  onCajaEstado);
    socket.on('caja_desplazada',       onDesplazada);
    socket.on('turno_devuelto',        onDevuelto);
    socket.on('turno_repetido',        onRepetido);
    socket.on('sesion_cerrada',        onSesionCerrada);
    socket.on('sesion_asesora_vencida', onAsesoraVencida);
    socket.on('novedad_resuelta',      onNovedadResuelta);
    socket.on('novedad_nueva',         onNovedadNueva);
    socket.on('novedades_actualizadas', onNovedadesAct);

    // Ya conectado al montar (en red rápida el evento "connect" llega antes de escucharlo): marcarlo también
    if (socket.connected) { setConnected(true); arrancar(); socket.emit('pedir_estado'); }   // el estado inicial pudo llegar antes de montarse

    return () => {
      clearInterval(hbRef.current);
      window.removeEventListener('online',  alVolverInternet);
      window.removeEventListener('offline', alPerderInternet);
      socket.off('connect',               onConnect);
      socket.off('disconnect',            onDisconnect);
      socket.off('estado_actualizado',    onEstado);
      socket.off('nuevo_turno',           onNuevoTurno);
      socket.off('config_actualizada',    onConfig);
      socket.off('presencia_actualizada', onPresencia);
      socket.off('caja_estado_cambiado',  onCajaEstado);
      socket.off('caja_desplazada',       onDesplazada);
      socket.off('turno_devuelto',        onDevuelto);
      socket.off('turno_repetido',        onRepetido);
      socket.off('sesion_cerrada',        onSesionCerrada);
      socket.off('sesion_asesora_vencida', onAsesoraVencida);
      socket.off('novedad_resuelta',      onNovedadResuelta);
      socket.off('novedad_nueva',         onNovedadNueva);
      socket.off('novedades_actualizadas', onNovedadesAct);
    };
  }, [tipo, caja, identificar]);

  function llamarTurno(numCaja: number): Promise<AckSocket> {
    return new Promise((resolve, reject) => {
      const errCaja = validarCaja(numCaja, MAX_CAJAS);          // validación lógica antes de enviar
      if (errCaja) { reject(new Error(errCaja)); return; }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) { reject(new Error('Este equipo no tiene internet')); return; }
      if (!socket.connected) { reject(new Error('Sin conexión con el servidor')); return; }
      socket.emit('llamar_turno', { caja: numCaja }, (resp?: AckSocket) => {
        if (resp?.ok) resolve(resp);
        else reject(new Error(resp?.error || 'Error desconocido'));
      });
    });
  }

  /** Deshace el último turno de esta caja (el servidor valida que sea el último de todos). */
  function devolverTurno(numCaja: number): Promise<AckSocket> {
    return new Promise((resolve, reject) => {
      const errCaja = validarCaja(numCaja, MAX_CAJAS);
      if (errCaja) { reject(new Error(errCaja)); return; }
      if (!socket.connected) { reject(new Error('Sin conexión con el servidor')); return; }
      socket.emit('devolver_turno', { caja: numCaja }, (resp?: AckSocket) => {
        if (resp?.ok) resolve(resp);
        else reject(new Error(resp?.error || 'No se pudo devolver el turno'));
      });
    });
  }

  /** "Volver a llamar": la TV anuncia otra vez el turno que esta caja tiene en atención (no gasta un número nuevo). */
  function repetirTurno(numCaja: number): Promise<AckSocket> {
    return new Promise((resolve, reject) => {
      const errCaja = validarCaja(numCaja, MAX_CAJAS);
      if (errCaja) { reject(new Error(errCaja)); return; }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) { reject(new Error('Este equipo no tiene internet')); return; }
      if (!socket.connected) { reject(new Error('Sin conexión con el servidor')); return; }
      socket.timeout(8000).emit('repetir_turno', { caja: numCaja }, (err: unknown, resp?: AckSocket) => {
        if (err) reject(new Error('El servidor no respondió. Inténtalo de nuevo.'));
        else if (resp?.ok) resolve(resp);
        else reject(new Error(resp?.error || 'No se pudo volver a llamar el turno'));
      });
    });
  }

  /** La asesora pide ayuda: elige una categoría y, si quiere, escribe qué pasa. El servidor decide el turno y si la caja se detiene. */
  function pedirAyuda(numCaja: number, categoria: string, texto: string): Promise<AckAyuda> {
    return new Promise((resolve, reject) => {
      const errCaja = validarCaja(numCaja, MAX_CAJAS);
      if (errCaja) { reject(new Error(errCaja)); return; }
      if (!socket.connected) { reject(new Error('Sin conexión con el servidor')); return; }
      socket.timeout(10000).emit('pedir_ayuda', { caja: numCaja, categoria, texto }, (err: unknown, resp?: AckAyuda) => {
        if (err) reject(new Error('El servidor no respondió. Revisa la conexión e inténtalo de nuevo.'));
        else if (resp?.ok) resolve(resp);
        else reject(new Error(resp?.error || 'No se pudo enviar la ayuda'));
      });
    });
  }

  // Reintentar tomar la caja (botón "Reintentar" cuando estaba ocupada)
  /** La asesora pulsó Salir: su caja queda libre al instante. */
  function liberarCaja() { desplazadaRef.current = false; setBloqueoCaja(''); if (socket.connected) socket.emit('liberar_caja', {}); }
  function reintentarCaja() { desplazadaRef.current = false; if (socket.connected) identificar(); }

  return { connected, sinInternet, estado, config, presencia, cajasEstado, llamarTurno, devolverTurno, repetirTurno, pedirAyuda, bloqueoCaja, cajaAsignada, reintentarCaja, liberarCaja };
}
