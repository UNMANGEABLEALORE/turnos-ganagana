import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useSocket } from '../../controllers/useSocket';
import { formatTurno } from '../../models/formato';
import { validarCaja } from '../../models/validaciones';
import { colorCaja, listaCajas, MAX_CAJAS } from '../../models/cajas';
import './CajaPage.css';
import '../styles/tema-vivo.css'; // tema vivo GanaGana (solo cajas y pantalla pública)
import '../styles/animaciones.css'; // animaciones extra (burbujas, confeti…)
import PedirAyuda from '../components/PedirAyuda';
import AccesoAsesora from '../components/AccesoAsesora';
import { reconectarSocket } from '../../controllers/socket';
import type { AsesoraSesion } from '../../models/types';

// "Devolver turno" (botón y F8) está DESHABILITADO por decisión del dueño. El botón se sigue viendo.
// Para volver a activarlo basta con cambiar esto a true.
const DEVOLVER_HABILITADO = false;

const hora12 = (s: string) => { const [h, m] = s.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'a. m.' : 'p. m.'}`; };
/** Caja en funcionamiento. Con asesora: muestra su nombre y el botón Salir. */
function CajaOperacion({ asesora, onSalir, onSesionVencida }: {
  asesora: AsesoraSesion | null; onSalir: () => void; onSesionVencida: (motivo: string) => void;
}) {
  const { id } = useParams();
  const cajaNum = parseInt(id ?? '', 10);
  const navigate = useNavigate();

  // Validar caja
  if (validarCaja(cajaNum, MAX_CAJAS) !== null) {   // validación lógica del parámetro de la URL
    navigate('/');
    return null;
  }

  const [resuelta, setResuelta] = useState<{ turno: number | null; solucion: string } | null>(null);   // aviso "tu ayuda fue resuelta"
  const { connected, sinInternet, estado, config, cajasEstado, llamarTurno, devolverTurno, repetirTurno, pedirAyuda, bloqueoCaja: bloqueoServidor, cajaAsignada, reintentarCaja, liberarCaja } = useSocket({
    tipo: 'caja', caja: cajaNum,
    alSesionAsesoraVencida: onSesionVencida,
    alNovedadResuelta: d => setResuelta({ turno: d.turno, solucion: d.solucion })
  });
  // Ayuda abierta de esta caja (la haya pedido o no esta pantalla). Solo DETIENE la caja si su categoría bloquea:
  // en ese caso no se puede llamar otro turno, volver a llamar ni devolver hasta que un administrador la resuelva o la suelte.
  const ayudaAbierta = estado?.novedades?.[cajaNum] ?? null;
  const novedadAbierta = ayudaAbierta?.bloquea ? ayudaAbierta : null;
  // Si el administrador quitó esta caja, la pantalla se bloquea aunque el aviso en vivo no haya llegado
  const cajaEliminada = config?.numCajas != null && cajaNum > config.numCajas;
  const fueraDeServicio = config?.servicio?.abierto === false;
  const textoFuera = config?.servicio ? `Turnero fuera de servicio. Atendemos de ${hora12(config.servicio.inicio)} a ${hora12(config.servicio.fin)}` : 'Turnero fuera de servicio.';
  const bloqueoCaja = bloqueoServidor || (cajaEliminada ? 'El administrador eliminó esta caja.' : '') || (fueraDeServicio ? textoFuera : '');
  const estaActiva = cajasEstado?.[cajaNum] !== 'inactiva';

  const [ultimoTurno, setUltimoTurno] = useState<number | null>(null);
  const [flash, setFlash]     = useState(false);
  const [error, setError]     = useState('');
  const [cargando, setCargando] = useState(false);
  const [confirmando, setConfirmando] = useState(false);   // ventana "¿devolver el turno?"
  const [aviso, setAviso]     = useState('');
  const [pidiendoAyuda, setPidiendoAyuda] = useState(false);   // ventana "Pedir ayuda"
  const [repitiendo, setRepitiendo] = useState(false);   // espera entre dos "Volver a llamar" (la TV tarda en decir el turno)

  // Anti-rebote: evitar múltiples pulsaciones de F9
  const bloqueado = useRef(false);
  const timerFlash = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const timerAviso = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Inicializar desde estado del servidor
  useEffect(() => {
    setUltimoTurno(estado?.cajas?.[cajaNum]?.turno ?? null);   // si se devolvió el turno, vuelve a "---"
  }, [estado, cajaNum]);

  const ejecutarLlamado = useCallback(async () => {
    if (bloqueado.current || cargando || !connected || sinInternet || !estaActiva || bloqueoCaja || pidiendoAyuda) return;
    if (novedadAbierta) { setError('Tu caja está detenida por una ayuda pendiente: espera a que un administrador la resuelva o la suelte.'); return; }

    bloqueado.current = true;
    setResuelta(null);
    setCargando(true);
    setError('');

    try {
      const resp = await llamarTurno(cajaNum);
      setUltimoTurno(resp.turno ?? null);

      // Flash de confirmación
      clearTimeout(timerFlash.current);
      setFlash(true);
      timerFlash.current = setTimeout(() => setFlash(false), 1500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo asignar el turno');
    } finally {
      setCargando(false);
      // Desbloquear después de 800 ms para evitar rebote
      setTimeout(() => { bloqueado.current = false; }, 800);
    }
  }, [cajaNum, cargando, connected, sinInternet, llamarTurno, bloqueoCaja, novedadAbierta, pidiendoAyuda]);

  // "Volver a llamar" (botón y F8): la TV anuncia otra vez el turno que esta caja tiene en atención; no gasta un número nuevo
  const ejecutarRepetir = useCallback(async () => {
    if (repitiendo || bloqueado.current || cargando || !connected || sinInternet || !estaActiva || bloqueoCaja || pidiendoAyuda || ultimoTurno == null) return;
    if (novedadAbierta) { setError('Tu caja está detenida por una ayuda pendiente: no se puede volver a llamar.'); return; }
    setRepitiendo(true); setError(''); setResuelta(null);
    let espera = 1500;
    try {
      const resp = await repetirTurno(cajaNum);
      setAviso(`🔁 Turno ${formatTurno(resp.turno ?? ultimoTurno)} llamado otra vez.`);
      clearTimeout(timerAviso.current);
      timerAviso.current = setTimeout(() => setAviso(''), 4000);
      espera = 5000;                                   // igual que el servidor: 5 s entre repeticiones
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo volver a llamar el turno');
    } finally {
      setTimeout(() => setRepitiendo(false), espera);
    }
  }, [cajaNum, repitiendo, cargando, connected, sinInternet, estaActiva, bloqueoCaja, pidiendoAyuda, ultimoTurno, novedadAbierta, repetirTurno]);

  // Enviar la ayuda (el servidor toma la caja y el turno de esta sesión; la categoría decide si la caja se detiene)
  async function enviarAyuda(categoriaId: string, texto: string) {
    const resp = await pedirAyuda(cajaNum, categoriaId, texto);   // si falla, la ventana muestra el error
    setPidiendoAyuda(false);
    setError(''); setResuelta(null);
    setAviso(resp.ayuda?.bloquea
      ? '🆘 Ayuda enviada. Tu caja queda detenida hasta que un administrador te ayude.'
      : '🆘 Ayuda enviada. Un administrador ya fue avisado; mientras tanto puedes seguir atendiendo.');
    clearTimeout(timerAviso.current);
    timerAviso.current = setTimeout(() => setAviso(''), 8000);
  }

  // Devolver el último turno (el cliente ya confirmó en la ventana)
  const ejecutarDevolver = useCallback(async () => {
    setConfirmando(false);
    if (bloqueado.current || !connected || sinInternet || bloqueoCaja || novedadAbierta) return;
    bloqueado.current = true;
    setError(''); setAviso('');
    try {
      const resp = await devolverTurno(cajaNum);
      setAviso(`↩️ Turno ${formatTurno(resp.turno)} devuelto. El siguiente llamado será ${formatTurno(resp.turno)}.`);
      clearTimeout(timerAviso.current);
      timerAviso.current = setTimeout(() => setAviso(''), 5000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo devolver el turno');
    } finally {
      setTimeout(() => { bloqueado.current = false; }, 800);
    }
  }, [cajaNum, connected, sinInternet, devolverTurno, bloqueoCaja, novedadAbierta]);

  // F8 abre la confirmación. Con la ventana abierta: Enter = sí, Esc = no.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (pidiendoAyuda) return;                         // la ventana de novedad maneja sus teclas
      if (confirmando) {
        if (e.key === 'Enter')  { e.preventDefault(); ejecutarDevolver(); }
        if (e.key === 'Escape') { e.preventDefault(); setConfirmando(false); }
        return;
      }
      if (e.key === 'F8') {
        const tag = document.activeElement?.tagName?.toLowerCase() ?? '';
        if (['input', 'select', 'textarea'].includes(tag)) return;
        e.preventDefault();
        // F8 = Volver a llamar el turno en atención.  Mayús + F8 = Devolver turno (deshabilitado por el momento).
        if (!e.shiftKey) { ejecutarRepetir(); return; }
        if (!DEVOLVER_HABILITADO) return;
        if (novedadAbierta) { setError('Tu caja está detenida por una ayuda pendiente: no se puede devolver.'); return; }
        if (ultimoTurno != null && !bloqueoCaja) setConfirmando(true);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmando, ejecutarDevolver, ejecutarRepetir, ultimoTurno, bloqueoCaja, novedadAbierta, pidiendoAyuda]);

  // Tecla F9 — solo cuando el foco NO está en un input/select/textarea
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (confirmando || pidiendoAyuda) return;
      if (e.key === 'F9') {
        const tag = document.activeElement?.tagName?.toLowerCase() ?? '';
        if (['input', 'select', 'textarea'].includes(tag)) return;
        e.preventDefault();
        ejecutarLlamado();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [ejecutarLlamado, confirmando, pidiendoAyuda]);

  const color = colorCaja(cajaNum);

  const contador = estado?.contador ?? '?';

  return (
    <div className={`caja-page caja-bg-${color} tema-vivo`}>
      {/* Caja en uso por otra persona / equipo: se bloquea todo */}
      {bloqueoCaja && (
        <div className="caja-bloqueo" role="alertdialog" aria-live="assertive">
          <div className="caja-bloqueo-box">
            <div className="caja-bloqueo-icono">🔒</div>
            <h2>Caja {cajaNum} no disponible</h2>
            <p>{bloqueoCaja}</p>
            <p className="caja-bloqueo-sub">
              Si es un error, pide al administrador que libere la caja o intenta de nuevo.
            </p>
            <div className="caja-bloqueo-btns">
              <button className="btn btn-sky" onClick={reintentarCaja}>🔄 Reintentar</button>
              {!asesora && <button className="btn btn-peach" onClick={() => navigate('/')}>← Elegir otra caja</button>}
              {asesora && cajaAsignada > 0 && <button className="btn btn-peach" onClick={() => navigate(`/caja/${cajaAsignada}`)}>➡ Ir a mi Caja {cajaAsignada}</button>}
            </div>
          </div>
        </div>
      )}
      {/* Confirmación para devolver el turno */}
      {confirmando && (
        <div className="caja-bloqueo" role="alertdialog" aria-live="assertive">
          <div className="caja-bloqueo-box">
            <div className="caja-bloqueo-icono">↩️</div>
            <h2>¿Devolver el turno {ultimoTurno != null ? formatTurno(ultimoTurno) : ''}?</h2>
            <p>El número se anula y el siguiente llamado volverá a ser el mismo.</p>
            <div className="caja-bloqueo-btns">
              <button className="btn btn-sky" autoFocus onClick={ejecutarDevolver}>Sí, devolver (Enter)</button>
              <button className="btn btn-peach" onClick={() => setConfirmando(false)}>No, cancelar (Esc)</button>
            </div>
          </div>
        </div>
      )}
      {/* Ventana "Pedir ayuda" */}
      {pidiendoAyuda && (
        <PedirAyuda caja={cajaNum} turno={ultimoTurno} categorias={config?.ayudaCategorias ?? []} onEnviar={enviarAyuda} onCerrar={() => setPidiendoAyuda(false)} />
      )}
      {/* Header */}
      <header className="caja-header">
        {asesora
          ? <span className="btn-back-espacio" aria-hidden="true" />   /* con sesión, la asesora no sale de SU caja */
          : <button className="btn-back" onClick={() => navigate('/')} title="Volver al selector">← Inicio</button>}
        <div className="caja-header-title">
          <span className="caja-badge">CAJA {cajaNum}</span>
          {config?.establecimiento && (
            <span className="caja-estab">{config.establecimiento}</span>
          )}
        </div>
        <div className="caja-header-der">
          <div className={`badge-conn ${connected ? 'online' : 'offline'}`}>
            <span className="dot" />
            <span className="badge-conn-texto">{connected ? 'Conectada' : 'Sin conexión'}</span>
          </div>
          {asesora && (
            <>
              <span className="caja-asesora" title="Asesora con sesión abierta">👤 {asesora.nombre}</span>
              <button className="btn-salir-asesora" onClick={() => { liberarCaja(); onSalir(); }} title="Cerrar mi sesión y liberar la caja">Salir</button>
            </>
          )}
          <button className="btn-ayuda" onClick={() => { setError(''); setPidiendoAyuda(true); }}
            disabled={!connected || sinInternet || !!bloqueoCaja || !!ayudaAbierta}
            title={ayudaAbierta ? 'Ya pediste ayuda: un administrador la está atendiendo' : 'Pedir ayuda a un administrador'}>
            🆘 Ayuda
          </button>
        </div>
      </header>

      {/* Área principal */}
      <main className="caja-main">
        {/* Turno actual de esta caja */}
        <div className={`card turno-card ${flash ? 'flash' : ''} ${novedadAbierta ? 'turno-card--novedad' : ''}`}>
          {flash && <span className="turno-ok" aria-hidden="true">✔ Turno llamado</span>}
          {/* Confeti al llamar un turno */}
          {flash && (
            <div className="gv-confeti" aria-hidden="true">
              {Array.from({ length: 12 }, (_, i) => <i key={i} style={{ '--i': i } as React.CSSProperties} />)}
            </div>
          )}
          {novedadAbierta && <span className="turno-novedad-tag">⛔ Caja detenida</span>}
          <p className="turno-label">Turno en atención</p>
          {/* La key hace que el número se anime cada vez que cambia */}
          <div className={`turno-numero ${ultimoTurno == null ? 'turno-numero--vacio' : ''}`} key={ultimoTurno ?? 'vacio'}>
            {ultimoTurno != null ? formatTurno(ultimoTurno) : '---'}
          </div>
          {ultimoTurno != null && (
            <p className="turno-caja-txt">Caja {cajaNum}</p>
          )}
        </div>

        {/* Botón y tecla */}
        <div className="caja-accion">
          {error && (
            <div className="caja-error">⚠️ {error}</div>
          )}
          {aviso && (
            <div className="caja-warn caja-warn--ok" role="status">{aviso}</div>
          )}

          {/* Ayuda pedida y sin resolver: quién la atiende y si la caja está detenida */}
          {ayudaAbierta && (
            <div className={`caja-novedad ${ayudaAbierta.bloquea ? '' : 'caja-novedad--info'}`} role="status">
              <strong>🆘 Ayuda pedida{ayudaAbierta.categoria ? `: ${ayudaAbierta.categoria}` : ''}</strong>
              <span>
                {ayudaAbierta.estado === 'en_revision' ? `🙋 ${ayudaAbierta.atendidaNombre || 'Un administrador'} va para tu caja.` : '⏳ Esperando a que un administrador la tome.'}
                {ayudaAbierta.bloquea ? ' Tu caja está detenida hasta que te ayuden.' : ' Puedes seguir atendiendo.'}
              </span>
            </div>
          )}

          {/* El administrador liberó el turno */}
          {resuelta && !ayudaAbierta && (
            <div className="caja-resuelta" role="status">
              <strong>✅ Tu ayuda fue resuelta{resuelta.turno != null ? ` (turno ${formatTurno(resuelta.turno)})` : ''}.</strong>
              <span>Solución: {resuelta.solucion}</span>
              <span>Puedes continuar con la atención.</span>
              <button className="caja-resuelta-cerrar" onClick={() => setResuelta(null)} aria-label="Cerrar aviso">✕</button>
            </div>
          )}

          {sinInternet && (
            <div className="caja-warn caja-warn--internet" role="alert">
              📡 <strong>Este equipo no tiene internet.</strong> No se puede llamar turnos ahora. Revisa el cable o el Wi-Fi: cuando vuelva la señal, la caja se reconecta sola y no se pierde ningún turno.
            </div>
          )}

          {!connected && !sinInternet && (
            <div className="caja-warn">
              ⚡ Sin conexión con el servidor. Reconectando automáticamente… espera antes de llamar un turno.
            </div>
          )}

          {!estaActiva && (
            <div className="caja-warn" style={{ background: '#fff0cc', color: '#7a5500' }}>
              🔒 Esta caja ha sido desactivada por el administrador.
            </div>
          )}

          <button
            className={`btn btn-${color} btn-llamar ${cargando ? 'btn--cargando' : ''}`}
            onClick={ejecutarLlamado}
            disabled={!connected || sinInternet || cargando || !estaActiva || !!bloqueoCaja || !!novedadAbierta}
          >
            {cargando ? '⏳ Asignando...' : <><span className="gv-icono-mega" aria-hidden="true">📣</span> Llamar siguiente turno</>}
          </button>

          <button
            className="btn btn-devolver"
            onClick={() => { if (DEVOLVER_HABILITADO) setConfirmando(true); }}
            disabled={!DEVOLVER_HABILITADO || !connected || sinInternet || ultimoTurno == null || !!bloqueoCaja || !!novedadAbierta}
            title={DEVOLVER_HABILITADO ? undefined : 'Función deshabilitada por el momento'}
          >
            ↩️ Devolver turno
          </button>

          <div className="caja-fila-botones">
            <button
              className="btn btn-repetir"
              onClick={ejecutarRepetir}
              disabled={!connected || sinInternet || ultimoTurno == null || !estaActiva || !!bloqueoCaja || !!novedadAbierta || repitiendo}
              title={ultimoTurno == null ? 'Primero llama un turno' : 'La pantalla vuelve a anunciar el turno en atención (F8)'}
            >
              🔁 Volver a llamar
            </button>
          </div>

          <div className="tecla-hint">
            Llamar: <kbd>F9</kbd> · Volver a llamar: <kbd>F8</kbd>{DEVOLVER_HABILITADO && <> · Devolver el último turno: <kbd>Mayús</kbd>+<kbd>F8</kbd></>}
          </div>
          <div className="caja-hoy">Hoy has atendido <strong key={estado?.hoyPorCaja?.[cajaNum] ?? 0}>{estado?.hoyPorCaja?.[cajaNum] ?? 0}</strong> {(estado?.hoyPorCaja?.[cajaNum] ?? 0) === 1 ? 'turno' : 'turnos'}</div>
        </div>

        {/* Estado general */}
        <div className="card estado-card">
          <h3>Estado de las cajas</h3>
          <div className="estado-grid">
            {listaCajas(config?.numCajas ?? 4).map(c => {
              const info = estado?.cajas?.[c];
              const esEsta = c === cajaNum;
              return (
                <div key={c} className={`estado-item ${esEsta ? 'estado-item--mine' : ''}`}>
                  <span className="estado-caja-num">Caja {c}</span>
                  <span className="estado-caja-turno">
                    {info ? formatTurno(info.turno) : '---'}
                  </span>
                </div>
              );
            })}
          </div>
          <p className="estado-contador">
            Turnos de hoy: <strong>{estado?.turnosHoy ?? 0}</strong> · Próximo disponible: <strong>{formatTurno(contador)}</strong>
          </p>
        </div>
      </main>
    </div>
  );
}

/**
 * Puerta de la caja: si el servidor exige asesora (config.asesorasObligatorio), primero pide cédula y clave;
 * la sesión dura hasta el cambio de turno. Si no lo exige, la caja abre directo como antes.
 */
export default function CajaPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const cajaNum = parseInt(id ?? '', 10);
  const [acceso, setAcceso] = useState<'cargando' | 'login' | 'ok'>('cargando');
  const [asesora, setAsesora] = useState<AsesoraSesion | null>(null);
  const [estab, setEstab] = useState('');
  const [motivo, setMotivo] = useState('');
  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const c = await (await fetch('/api/config')).json();
        if (!vivo) return;
        setEstab(c?.establecimiento || '');
        try { localStorage.setItem('gg_asesoras_obl', c?.asesorasObligatorio === false ? 'no' : 'si'); } catch { /* sin almacenamiento */ }
        // Con ?acceso=1 se muestra la pantalla de acceso aunque no se exija: así las asesoras pueden registrarse y entrar antes de activarlo.
        const forzarAcceso = new URLSearchParams(window.location.search).has('acceso');
        if (c?.asesorasObligatorio === false && !forzarAcceso) { setAcceso('ok'); return; }
        const r = await fetch('/api/asesoras/yo');
        if (r.ok) { const j = await r.json(); if (vivo) { setAsesora(j.asesora); setAcceso('ok'); } }
        else if (vivo) setAcceso('login');
      } catch {
        // Sin conexión con el servidor: si la última vez no se exigía sesión, la caja abre igual (con su aviso de "sin internet").
        // Si se exigía, se muestra el acceso: sin servidor no se puede comprobar la sesión.
        let ultimo = ''; try { ultimo = localStorage.getItem('gg_asesoras_obl') || ''; } catch { /* nada */ }
        if (vivo) setAcceso(ultimo === 'no' ? 'ok' : 'login');
      }
    })();
    return () => { vivo = false; };
  }, []);
  // Cada asesora tiene SU caja: si abre el enlace de otra, se la lleva a la suya (el servidor también lo impide)
  const suCaja = asesora?.cajaAsignada ?? 0;
  useEffect(() => { if (acceso === 'ok' && suCaja && suCaja !== cajaNum) navigate(`/caja/${suCaja}`, { replace: true }); }, [acceso, suCaja, cajaNum, navigate]);
  const cerrar = useCallback((m: string) => { setAsesora(null); setMotivo(m); setAcceso('login'); }, []);
  // Salir: se cierra la sesión en el servidor (la cookie deja de valer) y se reconecta el socket sin sesión
  const salir = useCallback(() => { fetch('/api/asesoras/salir', { method: 'POST' }).catch(() => {}).finally(() => { reconectarSocket(); cerrar(''); }); }, [cerrar]);
  if (acceso === 'cargando') return <div className="tema-vivo acceso-pagina"><p style={{ color: '#fff', margin: 'auto', fontWeight: 800 }}>Cargando…</p></div>;
  if (acceso === 'login') return <AccesoAsesora caja={cajaNum} establecimiento={estab} motivo={motivo} onEntrar={a => { reconectarSocket(); setAsesora(a); setMotivo(''); setAcceso('ok'); }} />;
  if (suCaja && suCaja !== cajaNum) return null;   // mientras la lleva a su caja
  return <CajaOperacion key={asesora?.id ?? 0} asesora={asesora} onSalir={salir} onSesionVencida={cerrar} />;
}
