import { useEffect, useState } from 'react';
import { api } from '../../controllers/api';
import type { SeguridadEstado } from '../../models/types';
/** Seguridad y horario: exigir sesión de asesora, horario de servicio (hora de Colombia) y red autorizada (IP de la oficina). */
export default function Seguridad({ onSesionVencida }: { onSesionVencida: () => void }) {
  const [s, setS] = useState<SeguridadEstado | null>(null);
  const [inicio, setInicio] = useState('05:30');
  const [fin, setFin] = useState('22:00');
  const [horarioActivo, setHorarioActivo] = useState(false);
  const [ips, setIps] = useState<string[]>([]);
  const [ipActiva, setIpActiva] = useState(false);
  const [cierreActivo, setCierreActivo] = useState(false);
  const [cierreHora, setCierreHora] = useState('14:00');
  const [nueva, setNueva] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  function aplicar(d: SeguridadEstado) {
    setS(d); setInicio(d.horario.inicio); setFin(d.horario.fin); setHorarioActivo(d.horario.activo); setIps(d.ip.lista); setIpActiva(d.ip.activa);
    setCierreActivo(d.cierreSesiones?.activo ?? false); setCierreHora(d.cierreSesiones?.hora ?? '14:00');
  }
  async function cerrarSesionesYa() {
    if (guardando) return;
    if (!window.confirm('¿Cerrar la sesión de TODAS las asesoras ahora?\nLas cajas abiertas volverán a pedir cédula y PIN.')) return;
    setGuardando(true); setMsg(''); setError('');
    const r = await api<{ sesiones: number; cajas: number }>('/api/seguridad/cerrar-sesiones', { method: 'POST' });
    setGuardando(false);
    if (r.status === 401) return onSesionVencida();
    if (!r.ok) { setError(r.data.error || 'No se pudieron cerrar las sesiones.'); return; }
    const d = r.data as unknown as { sesiones: number; cajas: number };
    setMsg(`Se cerraron ${d.sesiones} sesión(es) y ${d.cajas} caja(s) volvieron a pedir cédula y PIN.`);
  }
  async function cargar() {
    const r = await api<SeguridadEstado>('/api/seguridad');
    if (r.status === 401) return onSesionVencida();
    if (!r.ok) { setError(r.data.error || 'No se pudo cargar.'); return; }
    aplicar(r.data as unknown as SeguridadEstado);
  }
  useEffect(() => { cargar(); }, []);
  async function guardar(cuerpo: unknown, exito: string) {
    if (guardando) return;
    setGuardando(true); setMsg(''); setError('');
    const r = await api<SeguridadEstado>('/api/seguridad', { method: 'POST', body: cuerpo });
    setGuardando(false);
    if (r.status === 401) return onSesionVencida();
    if (!r.ok) { setError(r.data.error || 'No se pudo guardar.'); return; }
    aplicar(r.data as unknown as SeguridadEstado); setMsg(exito);
  }
  async function descargarRespaldo() {
    if (guardando) return;
    setGuardando(true); setMsg(''); setError('');
    try {
      const r = await fetch('/api/respaldo', { credentials: 'include' });
      if (r.status === 401) { setGuardando(false); return onSesionVencida(); }
      if (!r.ok) { setError(r.status === 429 ? 'Espera un minuto antes de pedir otro respaldo.' : 'No se pudo generar el respaldo.'); setGuardando(false); return; }
      const blob = await r.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `respaldo-turnero-${new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })}.json`;
      document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(a.href);
      setMsg('Respaldo descargado. Guárdalo fuera de este computador (correo de la empresa o una USB).');
    } catch { setError('No se pudo descargar el respaldo. Revisa tu conexión.'); }
    setGuardando(false);
  }
  const [minParche, setMinParche] = useState(10);
  async function cambiarParche(activo: boolean) {
    if (guardando) return;
    if (activo && !window.confirm('¿Activar el modo actualización?\nLas cajas y las TV mostrarán "Estamos actualizando tu turnero" y no se podrán llamar turnos hasta que lo apagues.')) return;
    setGuardando(true); setMsg(''); setError('');
    const r = await api<{ ok: boolean }>('/api/mantenimiento', { method: 'POST', body: { activo, minutos: minParche, tope: Math.max(60, minParche) } });
    setGuardando(false);
    if (r.status === 401) return onSesionVencida();
    if (!r.ok) { setError(r.data.error || 'No se pudo cambiar el modo actualización.'); return; }
    setMsg(activo ? 'Modo actualización activado: cajas y TV muestran la pantalla de actualización de GanaGana.' : 'Modo actualización apagado: el turnero volvió a funcionar.');
    cargar();
  }
  const agregar = (v: string) => { const x = v.trim(); if (x && !ips.includes(x)) setIps([...ips, x]); setNueva(''); };
  if (!s) return <section className="card admin-section"><h2>Seguridad y horario</h2><p>{error || 'Cargando…'}</p></section>;
  return (
    <section className="card admin-section" id="seguridad-horario">
      <h2>Seguridad y horario</h2>
      {msg && <p className="admin-msg-box">✅ {msg}</p>}
      {error && <p className="admin-msg-box admin-msg-box--err">⚠ {error}</p>}
      <div className="seg-bloque">
        <h3>1. Inicio de sesión de las asesoras</h3>
        <p className="admin-warn-txt">Si lo activas, nadie puede abrir una caja sin cédula y PIN de una asesora aprobada. Hay <strong>{s.asesorasActivas}</strong> asesora(s) activa(s).</p>
        <label className="seg-check">
          <input type="checkbox" checked={s.asesorasObligatorio} disabled={guardando || s.forzadoPorEntorno}
            onChange={e => guardar({ asesorasObligatorio: e.target.checked }, e.target.checked ? 'Ahora las cajas piden cédula y PIN.' : 'Las cajas abren sin pedir cédula ni PIN.')} />
          <span>Exigir cédula y PIN para abrir una caja</span>
        </label>
        {s.forzadoPorEntorno && <p className="seg-nota">Fijado por la variable <code>ASESORAS_OBLIGATORIO</code> del servidor.</p>}
        <p className="admin-warn-txt" style={{ marginTop: '.8rem' }}>La sesión de cada asesora <strong>se queda abierta</strong> hasta que pulse <strong>Salir</strong>. Si comparten equipo entre turnos, puedes hacer que se cierren solas cada día.</p>
        <label className="seg-check"><input type="checkbox" checked={cierreActivo} disabled={guardando} onChange={e => setCierreActivo(e.target.checked)} /><span>Cerrar las sesiones de todas las asesoras cada día a las</span></label>
        <div className="seg-fila">
          <input type="time" value={cierreHora} onChange={e => setCierreHora(e.target.value)} disabled={!cierreActivo || guardando} aria-label="Hora del cierre de sesiones" />
          <button className="btn-gg-primary" disabled={guardando} onClick={() => guardar({ cierreSesiones: { activo: cierreActivo, hora: cierreHora } }, cierreActivo ? `Las sesiones se cerrarán cada día a las ${cierreHora}.` : 'Cierre automático apagado.')}>Guardar</button>
          <button className="btn btn-sky" disabled={guardando} onClick={cerrarSesionesYa}>Cerrar todas las sesiones ahora</button>
        </div>
      </div>
      <div className="seg-bloque">
        <h3>2. Horario de servicio (hora de Colombia)</h3>
        <p className="admin-warn-txt">Fuera de horario las cajas no dejan llamar turnos ni pedir ayuda, y la TV muestra “fuera de servicio”. El panel de administración siempre funciona.</p>
        <label className="seg-check"><input type="checkbox" checked={horarioActivo} disabled={guardando} onChange={e => setHorarioActivo(e.target.checked)} /><span>Usar horario de servicio</span></label>
        <div className="seg-fila">
          <label>Abre <input type="time" value={inicio} onChange={e => setInicio(e.target.value)} disabled={!horarioActivo || guardando} /></label>
          <label>Cierra <input type="time" value={fin} onChange={e => setFin(e.target.value)} disabled={!horarioActivo || guardando} /></label>
          <button className="btn-gg-primary" disabled={guardando} onClick={() => guardar({ horario: { activo: horarioActivo, inicio, fin } }, 'Horario guardado.')}>Guardar horario</button>
        </div>
        <p className="seg-nota">Ahora mismo: <strong>{s.horario.activo ? (s.horario.abierto ? '🟢 abierto' : '🔴 cerrado') : 'sin horario (siempre abierto)'}</strong></p>
      </div>
      <div className="seg-bloque">
        <h3>3. Red autorizada (IP de la oficina)</h3>
        <p className="admin-warn-txt">Si la activas, las cajas, la TV y el registro de asesoras solo funcionan desde estas IP. <strong>Actívala estando en la oficina</strong> y con la IP de la oficina en la lista. El panel de administración no se bloquea.</p>
        <p className="seg-nota">El servidor ve tu IP como: <strong>{s.tuIp}</strong> <button className="btn btn-sky" disabled={guardando || ips.includes(s.tuIp)} onClick={() => agregar(s.tuIp)}>Agregar mi IP</button></p>
        <ul className="seg-ips">{ips.length === 0 && <li className="seg-nota">Todavía no hay IP en la lista</li>}
          {ips.map(i => <li key={i}><code>{i}</code> <button className="nv-cerrar" aria-label={`Quitar ${i}`} onClick={() => setIps(ips.filter(x => x !== i))}>✕</button></li>)}</ul>
        <div className="seg-fila">
          <input value={nueva} onChange={e => setNueva(e.target.value)} placeholder="190.1.2.3 o 190.1.2.0/24" onKeyDown={e => { if (e.key === 'Enter') agregar(nueva); }} aria-label="Nueva IP" />
          <button className="btn btn-sky" onClick={() => agregar(nueva)} disabled={!nueva.trim()}>Agregar</button>
        </div>
        <label className="seg-check"><input type="checkbox" checked={ipActiva} disabled={guardando} onChange={e => setIpActiva(e.target.checked)} /><span>Solo permitir estas IP</span></label>
        <button className="btn-gg-primary" disabled={guardando} onClick={() => guardar({ ip: { activa: ipActiva, lista: ips } }, ipActiva ? 'Red autorizada activada.' : 'Lista guardada (restricción apagada).')}>Guardar red autorizada</button>
      </div>
      <div className="seg-bloque">
        <h3>4. Pantallas (TV) de la sala</h3>
        <p className="admin-warn-txt">Si hay <strong>2 TV</strong>, abre la principal con <code>/pantalla</code> (habla) y la otra con <code>/pantalla?voz=no</code> (se ve igual, sin voz: así no se oye eco).
          Con el número correcto, el estado del sistema y Telegram avisan si se apaga una.</p>
        <div className="seg-fila">
          <label>TV en la sala <select value={s.pantallasEsperadas} disabled={guardando} onChange={e => guardar({ pantallasEsperadas: Number(e.target.value) }, `Se esperan ${e.target.value} pantalla(s).`)} aria-label="Número de pantallas">
            {[1, 2, 3, 4].map(n => <option key={n} value={n}>{n}</option>)}</select></label>
        </div>
      </div>
      <div className="seg-bloque">
        <h3>5. Modo actualización ("parche")</h3>
        <p className="admin-warn-txt">Mientras haces cambios, las cajas y las TV muestran <strong>"Estamos actualizando tu turnero"</strong> y el servidor no acepta turnos ni ayudas (nada se corrompe). Se apaga solo al llegar al tope, por si se olvida.</p>
        <p className="seg-nota">Ahora mismo: <strong>{s.mantenimiento?.activo ? `🔧 ACTIVO${s.mantenimiento.por ? ' (' + s.mantenimiento.por + ')' : ''}` : '🟢 funcionando normal'}</strong>
          {!s.tokenParche && ' · El comando "parche" desde el computador necesita la variable MANTENIMIENTO_TOKEN en Render.'}</p>
        <div className="seg-fila">
          {!s.mantenimiento?.activo ? <>
            <label>Minutos estimados <input type="number" min={1} max={120} value={minParche} onChange={e => setMinParche(Math.max(1, Math.min(120, Number(e.target.value) || 1)))} style={{ width: '5rem' }} /></label>
            <button className="btn btn-sky" disabled={guardando} onClick={() => cambiarParche(true)}>🔧 Activar modo actualización</button>
          </> : <button className="btn-gg-primary" disabled={guardando} onClick={() => cambiarParche(false)}>✅ Terminar actualización</button>}
        </div>
      </div>
      <div className="seg-bloque">
        <h3>6. Respaldo de los datos</h3>
        <p className="admin-warn-txt">El plan gratis de Supabase <strong>no guarda copias de seguridad</strong>. Descarga un respaldo <strong>una vez por semana</strong> (turnos, ayudas, actividad y lista de asesoras) y guárdalo fuera de este computador.
          No incluye claves ni cédulas.</p>
        <button className="btn-gg-primary" disabled={guardando} onClick={descargarRespaldo}>⬇ Descargar respaldo</button>
      </div>
    </section>
  );
}
