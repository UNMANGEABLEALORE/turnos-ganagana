import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useSocket } from '../../controllers/useSocket';
import { formatTurno } from '../../models/formato';
import { validarCaja } from '../../models/validaciones';
import { colorCaja, listaCajas, MAX_CAJAS } from '../../models/cajas';
import './CajaPage.css';
import '../styles/tema-vivo.css'; // tema vivo GanaGana (solo cajas y pantalla pública)
import '../styles/animaciones.css'; // animaciones extra (burbujas, confeti…)
import ReportarNovedad from '../components/ReportarNovedad';

// "Devolver turno" (botón y F8) está DESHABILITADO por decisión del dueño. El botón se sigue viendo.
// Para volver a activarlo basta con cambiar esto a true.
const DEVOLVER_HABILITADO = false;

export default function CajaPage() {
  const { id } = useParams();
  const cajaNum = parseInt(id ?? '', 10);
  const navigate = useNavigate();

  // Validar caja
  if (validarCaja(cajaNum, MAX_CAJAS) !== null) {   // validación lógica del parámetro de la URL
    navigate('/');
    return null;
  }

  const [resuelta, setResuelta] = useState<{ turno: number; solucion: string } | null>(null);   // aviso "el admin liberó el turno"
  const { connected, sinInternet, estado, config, cajasEstado, llamarTurno, devolverTurno, repetirTurno, reportarNovedad, bloqueoCaja: bloqueoServidor, reintentarCaja } = useSocket({
    tipo: 'caja', caja: cajaNum,
    alNovedadResuelta: d => setResuelta({ turno: d.turno, solucion: d.solucion })
  });
  // Novedad sin liberar en esta caja: el turno queda retenido (no se puede llamar otro ni devolverlo)
  const novedadAbierta = estado?.novedades?.[cajaNum] ?? null;
  // Si el administrador quitó esta caja, la pantalla se bloquea aunque el aviso en vivo no haya llegado
  const cajaEliminada = config?.numCajas != null && cajaNum > config.numCajas;
  const bloqueoCaja = bloqueoServidor || (cajaEliminada ? 'El administrador eliminó esta caja.' : '');
  const estaActiva = cajasEstado?.[cajaNum] !== 'inactiva';

  const [ultimoTurno, setUltimoTurno] = useState<number | null>(null);
  const [flash, setFlash]     = useState(false);
  const [error, setError]     = useState('');
  const [cargando, setCargando] = useState(false);
  const [confirmando, setConfirmando] = useState(false);   // ventana "¿devolver el turno?"
  const [aviso, setAviso]     = useState('');
  const [reportando, setReportando] = useState(false);   // ventana "Reportar novedad"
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
    if (bloqueado.current || cargando || !connected || sinInternet || !estaActiva || bloqueoCaja || reportando) return;
    if (novedadAbierta) { setError(`El turno ${formatTurno(novedadAbierta.turno)} tiene una novedad pendiente: espera a que el administrador la resuelva.`); return; }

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
  }, [cajaNum, cargando, connected, sinInternet, llamarTurno, bloqueoCaja, novedadAbierta, reportando]);

  // "Volver a llamar" (botón y F8): la TV anuncia otra vez el turno que esta caja tiene en atención; no gasta un número nuevo
  const ejecutarRepetir = useCallback(async () => {
    if (repitiendo || bloqueado.current || cargando || !connected || sinInternet || !estaActiva || bloqueoCaja || reportando || ultimoTurno == null) return;
    if (novedadAbierta) { setError(`El turno ${formatTurno(novedadAbierta.turno)} tiene una novedad pendiente: no se puede volver a llamar.`); return; }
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
  }, [cajaNum, repitiendo, cargando, connected, sinInternet, estaActiva, bloqueoCaja, reportando, ultimoTurno, novedadAbierta, repetirTurno]);

  // Enviar la novedad (el servidor toma la caja y el turno de esta sesión)
  async function enviarNovedad(descripcion: string) {
    const resp = await reportarNovedad(cajaNum, descripcion);   // si falla, la ventana muestra el error
    setReportando(false);
    setError(''); setResuelta(null);
    setAviso(`✅ Novedad del turno ${formatTurno(resp.novedad?.turno ?? ultimoTurno)} enviada al administrador. Queda pendiente de revisión.`);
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
      if (reportando) return;                         // la ventana de novedad maneja sus teclas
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
        if (novedadAbierta) { setError(`El turno ${formatTurno(novedadAbierta.turno)} tiene una novedad pendiente: no se puede devolver.`); return; }
        if (ultimoTurno != null && !bloqueoCaja) setConfirmando(true);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmando, ejecutarDevolver, ejecutarRepetir, ultimoTurno, bloqueoCaja, novedadAbierta, reportando]);

  // Tecla F9 — solo cuando el foco NO está en un input/select/textarea
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (confirmando || reportando) return;
      if (e.key === 'F9') {
        const tag = document.activeElement?.tagName?.toLowerCase() ?? '';
        if (['input', 'select', 'textarea'].includes(tag)) return;
        e.preventDefault();
        ejecutarLlamado();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [ejecutarLlamado, confirmando, reportando]);

  const color = colorCaja(cajaNum);

  // Próximos turnos globales (los más recientes)
  const ultimos = estado?.ultimos || [];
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
              <button className="btn btn-peach" onClick={() => navigate('/')}>← Elegir otra caja</button>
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
      {/* Ventana "Reportar novedad" */}
      {reportando && ultimoTurno != null && (
        <ReportarNovedad caja={cajaNum} turno={ultimoTurno} onEnviar={enviarNovedad} onCerrar={() => setReportando(false)} />
      )}
      {/* Header */}
      <header className="caja-header">
        <button className="btn-back" onClick={() => navigate('/')} title="Volver al selector">
          ← Inicio
        </button>
        <div className="caja-header-title">
          <span className="caja-badge">CAJA {cajaNum}</span>
          {config?.establecimiento && (
            <span className="caja-estab">{config.establecimiento}</span>
          )}
        </div>
        <div className={`badge-conn ${connected ? 'online' : 'offline'}`}>
          <span className="dot" />
          {connected ? 'Conectada' : 'Sin conexión'}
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
          {novedadAbierta && <span className="turno-novedad-tag">⚠️ Con novedad</span>}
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

          {/* Turno retenido por una novedad sin resolver */}
          {novedadAbierta && (
            <div className="caja-novedad" role="status">
              <strong>⚠️ Turno {formatTurno(novedadAbierta.turno)} con novedad {novedadAbierta.estado === 'en_revision' ? 'en revisión' : novedadAbierta.estado === 'solucionado' ? 'solucionada (falta liberar)' : 'pendiente de revisión'}.</strong>
              <span>No puedes llamar otro turno ni devolverlo hasta que el administrador lo resuelva y lo libere.</span>
            </div>
          )}

          {/* El administrador liberó el turno */}
          {resuelta && !novedadAbierta && (
            <div className="caja-resuelta" role="status">
              <strong>✅ El administrador resolvió la novedad y liberó el turno {formatTurno(resuelta.turno)}.</strong>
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

            <button
              className="btn btn-novedad"
              onClick={() => { setError(''); setReportando(true); }}
              disabled={!connected || sinInternet || ultimoTurno == null || !!bloqueoCaja || !!novedadAbierta}
              title={ultimoTurno == null ? 'Primero llama un turno' : novedadAbierta ? 'Ya hay una novedad abierta para este turno' : 'Informar un inconveniente con el turno en atención'}
            >
              📝 Reportar novedad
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
