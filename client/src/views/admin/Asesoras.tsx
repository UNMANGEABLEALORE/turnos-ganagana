import { useEffect, useState } from 'react';
import { api } from '../../controllers/api';
import type { AsesoraAdmin } from '../../models/types';
const hora = (iso: string | null) => iso ? new Date(iso).toLocaleString('es-CO', { timeZone: 'America/Bogota', hour12: true, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
const ETIQUETA = { pendiente: '⏳ Por aprobar', activa: '✅ Activa', inactiva: '⛔ Desactivada' } as const;
/** Cuentas de las asesoras: aprobar las nuevas, desactivar, restablecer clave y ver quién está en cada caja. */
export default function Asesoras({ onSesionVencida }: { onSesionVencida: () => void }) {
  const [lista, setLista] = useState<AsesoraAdmin[]>([]);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [temporal, setTemporal] = useState<{ nombre: string; clave: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [numCajas, setNumCajas] = useState(4);
  useEffect(() => { fetch('/api/config').then(r => r.json()).then(c => { if (typeof c?.numCajas === 'number') setNumCajas(c.numCajas); }).catch(() => {}); }, []);
  async function cargar() {
    const r = await api<{ asesoras: AsesoraAdmin[] }>('/api/asesoras');
    if (r.status === 401) return onSesionVencida();
    if (!r.ok) { setError(r.data.error || 'No se pudo cargar la lista de asesoras.'); return; }
    setError(''); setLista((r.data as unknown as { asesoras: AsesoraAdmin[] }).asesoras);
  }
  useEffect(() => { cargar(); const t = setInterval(cargar, 15000); return () => clearInterval(t); }, []);   // se actualiza sola
  async function accion(a: AsesoraAdmin, ruta: string, metodo: string, cuerpo: unknown, exito: string) {
    if (ocupado) return;
    setOcupado(true); setMsg(''); setError('');
    const r = await api<{ temporal?: string }>(`/api/asesoras/${a.id}${ruta}`, { method: metodo, body: cuerpo });
    setOcupado(false);
    if (r.status === 401) return onSesionVencida();
    if (!r.ok) { setError(r.data.error || 'No se pudo completar la acción.'); return; }
    const t = (r.data as unknown as { temporal?: string }).temporal;
    if (t) setTemporal({ nombre: a.nombre, clave: t });
    setMsg(exito); cargar();
  }
  const pendientes = lista.filter(a => a.estado === 'pendiente' || !!a.claveSolicitada).length;
  return (
    <section className="card admin-section" id="gestion-asesoras">
      <h2>Asesoras{pendientes > 0 && <span className="as-contador" title="Solicitudes por aprobar"> {pendientes}</span>}</h2>
      <p className="admin-warn-txt">
        Cada asesora entra a su caja con <strong>cédula y PIN de 4 números</strong>. Cuando alguien se registra aparece aquí <strong>por aprobar</strong>.
        La cédula no se guarda: solo se ven los 3 últimos dígitos. <strong>Cada asesora tiene SU caja</strong>: la primera que abre queda como suya y no puede usar otra (ni saliendo y volviendo a entrar); para cambiársela usa la lista <strong>Su caja</strong>. Si una asesora olvida su PIN, pulsa <strong>¿Olvidaste tu PIN?</strong> en su caja y aquí aparece <strong>🔑 Pidió restablecer su PIN</strong> (y te llega a Telegram): confirma que sea ella y usa <strong>Restablecer PIN</strong>. La sesión de cada asesora se queda abierta hasta que pulse <strong>Salir</strong>.
      </p>
      {msg && <p className="admin-msg-box">✅ {msg}</p>}
      {error && <p className="admin-msg-box admin-msg-box--err">⚠ {error}</p>}
      {temporal && (
        <div className="as-temporal" role="alert">
          <strong>PIN temporal de {temporal.nombre}:</strong> <code>{temporal.clave}</code>
          <p>Entrégaselo en persona. <strong>No se vuelve a mostrar</strong> y al entrar tendrá que elegir uno nuevo.</p>
          <button className="btn btn-sky" onClick={() => setTemporal(null)}>Ya lo anoté</button>
        </div>
      )}
      <div className="historial-table-wrap">
        <table className="historial-table nv-tabla">
          <thead><tr><th>Nombre</th><th>Cédula</th><th>Estado</th><th>Caja ahora</th><th>Su caja</th><th>Turnos hoy</th><th>Último ingreso</th><th></th></tr></thead>
          <tbody>
            {lista.length === 0 && <tr><td colSpan={8} className="historial-empty">Todavía no hay asesoras registradas</td></tr>}
            {lista.map(a => (
              <tr key={a.id} className={a.estado === 'pendiente' || a.claveSolicitada ? 'nv-fila--pendiente' : ''}>
                <td><strong>{a.nombre}</strong></td>
                <td>···{a.cedulaFin}</td>
                <td>{ETIQUETA[a.estado]}{a.debeCambiar ? ' · debe cambiar PIN' : ''}{a.claveSolicitada && <><br /><strong title={`Pedida: ${hora(a.claveSolicitada)}`}>🔑 Pidió restablecer su PIN</strong></>}</td>
                <td>{a.caja ? `Caja ${a.caja}` : '—'}</td>
                <td>
                  <select value={a.cajaAsignada ?? ''} disabled={ocupado} aria-label={`Caja asignada a ${a.nombre}`} title="La asesora solo puede usar esta caja"
                    onChange={e => accion(a, '/caja', 'POST', { caja: e.target.value === '' ? null : Number(e.target.value) }, e.target.value === '' ? `${a.nombre} queda sin caja fija (la primera que abra será la suya).` : `${a.nombre} ahora es de la Caja ${e.target.value}.`)}>
                    <option value="">Sin asignar</option>
                    {Array.from({ length: numCajas }, (_, i) => i + 1).map(n => <option key={n} value={n}>Caja {n}</option>)}
                  </select>
                </td>
                <td>{a.turnosHoy}</td>
                <td className="historial-hora">{hora(a.ultimoIngreso)}</td>
                <td className="as-acciones">
                  {a.estado === 'pendiente' && <>
                    <button className="btn-gg-primary" disabled={ocupado} onClick={() => accion(a, '/aprobar', 'POST', undefined, `${a.nombre} aprobada: ya puede entrar.`)}>✅ Aprobar</button>
                    <button className="btn btn-sky" disabled={ocupado} onClick={() => window.confirm(`¿Rechazar la solicitud de ${a.nombre}?\nSe borra y puede volver a registrarse.`) && accion(a, '', 'DELETE', undefined, 'Solicitud rechazada.')}>✖ Rechazar</button>
                  </>}
                  {a.estado === 'activa' && <>
                    <button className="btn btn-sky" disabled={ocupado} onClick={() => window.confirm(`¿Restablecer el PIN de ${a.nombre}?\nSi está en una caja, la sesión se cierra.`) && accion(a, '/restablecer', 'POST', undefined, 'PIN restablecido: entrégale el temporal.')}>🔑 Restablecer PIN</button>
                    <button className="btn btn-sky" disabled={ocupado} onClick={() => window.confirm(`¿Desactivar a ${a.nombre}?\nSi está en una caja, se cierra ahora.`) && accion(a, '/estado', 'POST', { estado: 'inactiva' }, `${a.nombre} desactivada.`)}>⛔ Desactivar</button>
                  </>}
                  {a.estado === 'inactiva' && <>
                    <button className="btn-gg-primary" disabled={ocupado} onClick={() => accion(a, '/estado', 'POST', { estado: 'activa' }, `${a.nombre} activada.`)}>↩ Activar</button>
                    <button className="btn btn-sky" disabled={ocupado} onClick={() => window.confirm(`¿Eliminar la cuenta de ${a.nombre}?\nSus turnos pasados se conservan con su nombre.`) && accion(a, '', 'DELETE', undefined, 'Cuenta eliminada.')}>🗑 Eliminar</button>
                  </>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
