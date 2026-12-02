import React, { useEffect, useState } from 'react';
import { api } from '../../controllers/api';
import { formatTurno } from '../../models/formato';
import type { EstadoNovedad, Novedad } from '../../models/types';

const ETIQUETA: Record<EstadoNovedad, string> = {
  pendiente: 'Pendiente de revisión', en_revision: 'En revisión', solucionado: 'Solucionado', liberado: 'Liberado'
};
const hora = (iso: string | null) => iso ? new Date(iso).toLocaleString('es-CO', {
  timeZone: 'America/Bogota', hour12: true, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
}) : '—';

export const EstadoBadge = ({ estado }: { estado: EstadoNovedad }) =>
  <span className={`nv-badge nv-badge--${estado}`}>{ETIQUETA[estado]}</span>;

// ── GESTIÓN DE NOVEDADES: lo que reportan las asesoras, en tiempo real ───────
export default function Novedades({ recargar, onPendientes, onSesionVencida }: {
  recargar: number;                               // cambia cada vez que llega un aviso por socket
  onPendientes: (n: number) => void;
  onSesionVencida: () => void;
}) {
  const [lista, setLista]     = useState<Novedad[]>([]);
  const [filtro, setFiltro]   = useState<'abiertas' | ''>('abiertas');
  const [abierta, setAbierta] = useState<Novedad | null>(null);
  const [solucion, setSolucion] = useState('');
  const [estado, setEstado]   = useState<EstadoNovedad>('en_revision');
  const [msg, setMsg]         = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError]     = useState('');

  async function cargar() {
    const r = await api<{ novedades: Novedad[]; pendientes: number }>(`/api/novedades?estado=${filtro}&limite=200`);
    if (r.status === 401) return onSesionVencida();
    if (!r.ok) { setError(r.data.error || 'No se pudieron cargar las novedades.'); return; }
    setError('');
    const d = r.data as unknown as { novedades: Novedad[]; pendientes: number };
    setLista(d.novedades);
    onPendientes(d.pendientes);
    // Mantener actualizada la que está abierta
    if (abierta) { const n = d.novedades.find(x => x.id === abierta.id); if (n) setAbierta(n); }
  }
  useEffect(() => { cargar(); }, [filtro, recargar]);

  function abrir(n: Novedad) {
    setAbierta(n); setMsg('');
    setSolucion(n.solucion || '');
    setEstado(n.estado === 'pendiente' ? 'en_revision' : n.estado);
  }

  async function guardarEstado() {
    if (!abierta || guardando) return;
    setGuardando(true); setMsg('⏳ Guardando…');
    const r = await api<{ novedad: Novedad }>(`/api/novedades/${abierta.id}`, { method: 'POST', body: { estado, solucion } });
    setGuardando(false);
    if (r.status === 401) return onSesionVencida();
    if (r.ok) { setMsg(`✅ Estado guardado: ${ETIQUETA[estado]}.`); setAbierta((r.data as unknown as { novedad: Novedad }).novedad); cargar(); }
    else setMsg(`⚠️ ${r.data.error || 'No se pudo guardar.'}`);
  }

  async function resolverYLiberar() {
    if (!abierta || guardando) return;
    if (solucion.trim().length < 3) { setMsg('⚠️ Escribe la solución administrativa antes de liberar el turno.'); return; }
    if (!window.confirm(`¿Resolver la novedad y LIBERAR el turno ${formatTurno(abierta.turno)} de la Caja ${abierta.caja}?\n\nSe conserva el mismo número: no se crea ni se llama otro turno.`)) return;
    setGuardando(true); setMsg('⏳ Liberando…');
    const r = await api<{ novedad: Novedad }>(`/api/novedades/${abierta.id}/liberar`, { method: 'POST', body: { solucion } });
    setGuardando(false);
    if (r.status === 401) return onSesionVencida();
    if (r.ok) { setMsg(`✅ Turno ${formatTurno(abierta.turno)} liberado. La asesora de la Caja ${abierta.caja} ya fue avisada.`); setAbierta((r.data as unknown as { novedad: Novedad }).novedad); cargar(); }
    else setMsg(`⚠️ ${r.data.error || 'No se pudo liberar.'}`);
  }

  const cerrada = abierta?.estado === 'liberado';

  return (
    <section className="card admin-section" id="gestion-novedades">
      <h2>Gestión de novedades</h2>
      <p className="admin-warn-txt">
        Inconvenientes que reportan las asesoras con un turno. Mientras una novedad no esté <strong>liberada</strong>,
        esa caja no puede llamar otro turno. Se actualiza sola, sin recargar.
      </p>

      <div className="fn-fila">
        <select className="act-filtro" value={filtro} onChange={e => setFiltro(e.target.value as 'abiertas' | '')} aria-label="Filtrar novedades">
          <option value="abiertas">Abiertas (sin liberar)</option>
          <option value="">Historial completo</option>
        </select>
        <button className="btn btn-sky" onClick={cargar}>🔄 Actualizar</button>
      </div>

      {error && <p className="admin-msg-box admin-msg-box--err">⚠️ {error}</p>}

      <div className="historial-table-wrap">
        <table className="historial-table nv-tabla">
          <thead><tr><th>Turno</th><th>Caja</th><th>Fecha y hora</th><th>Descripción</th><th>Estado</th><th></th></tr></thead>
          <tbody>
            {lista.length === 0 && (
              <tr><td colSpan={6} className="historial-empty">{filtro === 'abiertas' ? '✅ No hay novedades abiertas' : 'Todavía no se han reportado novedades'}</td></tr>
            )}
            {lista.map(n => (
              <tr key={n.id} className={`${n.estado === 'pendiente' ? 'nv-fila--pendiente' : ''} ${abierta?.id === n.id ? 'nv-fila--activa' : ''}`}>
                <td><strong className="nv-turno">{formatTurno(n.turno)}</strong></td>
                <td>Caja {n.caja}</td>
                <td className="historial-hora">{hora(n.creadoEn)}</td>
                <td className="nv-desc">{n.descripcion}</td>
                <td><EstadoBadge estado={n.estado} /></td>
                <td><button className="btn-gg-primary nv-btn-abrir" onClick={() => abrir(n)}>{n.estado === 'liberado' ? '👁 Ver' : '🛠 Gestionar'}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {abierta && (
        <div className="nv-detalle" role="region" aria-label={`Novedad del turno ${formatTurno(abierta.turno)}`}>
          <div className="nv-detalle-cab">
            <h3>Turno {formatTurno(abierta.turno)} · Caja {abierta.caja}</h3>
            <EstadoBadge estado={abierta.estado} />
            <button className="nv-cerrar" onClick={() => setAbierta(null)} aria-label="Cerrar">✕</button>
          </div>
          <div className="sis-grid">
            <div className="sis-item"><span className="sis-label">Reportado</span><strong>{hora(abierta.creadoEn)}</strong><span className="sis-sub">por la asesora de la Caja {abierta.caja}</span></div>
            <div className="sis-item"><span className="sis-label">Última actualización</span><strong>{hora(abierta.actualizadoEn)}</strong><span className="sis-sub">{abierta.revisadoPor ? `revisó @${abierta.revisadoPor}` : 'sin revisar'}</span></div>
            {abierta.resueltoEn && (
              <div className="sis-item"><span className="sis-label">Resuelto y liberado</span><strong>{hora(abierta.resueltoEn)}</strong><span className="sis-sub">autorizó {abierta.resueltoNombre || abierta.resueltoPor}</span></div>
            )}
          </div>
          <p className="nv-label">Descripción de la asesora</p>
          <blockquote className="nv-cita">{abierta.descripcion}</blockquote>

          <label className="nv-label" htmlFor="nv-solucion">Solución o comentario administrativo</label>
          <textarea id="nv-solucion" className="nv-solucion" rows={3} maxLength={1000} value={solucion} disabled={cerrada || guardando}
            onChange={e => setSolucion(e.target.value)} placeholder="Qué se hizo para resolver la novedad…" />

          {!cerrada && (
            <div className="fn-fila">
              <select className="act-filtro" value={estado} onChange={e => setEstado(e.target.value as EstadoNovedad)} aria-label="Estado de la novedad" disabled={guardando}>
                <option value="pendiente">Pendiente de revisión</option>
                <option value="en_revision">En revisión</option>
                <option value="solucionado">Solucionado (sin liberar)</option>
              </select>
              <button className="btn btn-sky" onClick={guardarEstado} disabled={guardando}>💾 Guardar estado</button>
              <button className="btn-gg-primary nv-btn-liberar" onClick={resolverYLiberar} disabled={guardando}>✅ RESOLVER Y LIBERAR TURNO</button>
            </div>
          )}
          {msg && <p className={`admin-msg-box ${msg.startsWith('✅') ? 'admin-msg-box--ok' : msg.startsWith('⏳') ? 'admin-msg-box--info' : 'admin-msg-box--err'}`} role="status">{msg}</p>}
        </div>
      )}
    </section>
  );
}
