import { useEffect, useState } from 'react';
import { api } from '../../controllers/api';
import { formatTurno } from '../../models/formato';
import type { CategoriaAyuda, EstadoNovedad, Novedad } from '../../models/types';

const ETIQUETA: Record<EstadoNovedad, string> = {
  pendiente: 'Esperando', en_revision: 'En camino', solucionado: 'Solucionada', liberado: 'Resuelta'
};
const hora = (iso: string | null) => iso ? new Date(iso).toLocaleString('es-CO', {
  timeZone: 'America/Bogota', hour12: true, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
}) : '—';
const MAX_CATEGORIAS = 8;
export const EstadoBadge = ({ estado }: { estado: EstadoNovedad }) =>
  <span className={`nv-badge nv-badge--${estado}`}>{ETIQUETA[estado]}</span>;
const Ticket = ({ n }: { n: Novedad }) =>
  n.glpiTicket ? <strong title="Ticket creado en GLPI">🎫 #{n.glpiTicket}</strong>
    : n.glpiEstado === 'error' ? <span title="No se pudo crear en GLPI; se reintenta solo">⚠ error (reintenta)</span>
    : n.glpiEstado === 'pendiente' ? <span>⏳ creando…</span> : <span>—</span>;

// ── AYUDAS DE LAS CAJAS: lo que piden las asesoras con el botón 🆘 Ayuda, en tiempo real ───────
export default function Ayudas({ recargar, onPendientes, onSesionVencida }: {
  recargar: number;                               // cambia cada vez que llega un aviso por socket
  onPendientes: (n: number) => void;
  onSesionVencida: () => void;
}) {
  const [lista, setLista]     = useState<Novedad[]>([]);
  const [filtro, setFiltro]   = useState<'abiertas' | ''>('abiertas');
  const [abierta, setAbierta] = useState<Novedad | null>(null);
  const [solucion, setSolucion] = useState('');
  const [msg, setMsg]         = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError]     = useState('');
  const [glpi, setGlpi]       = useState(false);
  const [probando, setProbando] = useState(false);
  const [pruebaGlpi, setPruebaGlpi] = useState<{ ok: boolean; texto: string } | null>(null);
  async function probarGlpi() {
    if (probando) return;
    setProbando(true); setPruebaGlpi(null);
    const r = await api<{ ok: boolean; ticket?: string; paso?: string; error?: string }>('/api/ayuda/glpi/prueba', { method: 'POST' });
    setProbando(false);
    if (r.status === 401) return onSesionVencida();
    const d = r.data as unknown as { ok: boolean; ticket?: string; paso?: string; error?: string };
    if (r.status === 429) setPruebaGlpi({ ok: false, texto: 'Espera un minuto antes de volver a probar.' });
    else if (d.ok) setPruebaGlpi({ ok: true, texto: `Conexión correcta: se creó el ticket de prueba #${d.ticket} en GLPI. Puedes cerrarlo allá.` });
    else setPruebaGlpi({ ok: false, texto: `Falló en "${d.paso || 'la prueba'}": ${d.error || 'sin detalle'}` });
  }
  async function cargar() {
    const r = await api<{ novedades: Novedad[]; pendientes: number }>(`/api/novedades?estado=${filtro}&limite=200`);
    if (r.status === 401) return onSesionVencida();
    if (!r.ok) { setError(r.data.error || 'No se pudieron cargar las ayudas.'); return; }
    setError('');
    const d = r.data as unknown as { novedades: Novedad[]; pendientes: number };
    setLista(d.novedades);
    onPendientes(d.pendientes);
    if (abierta) { const n = d.novedades.find(x => x.id === abierta.id); if (n) setAbierta(n); }   // mantiene al día la que está abierta
  }
  useEffect(() => { cargar(); }, [filtro, recargar]);
  useEffect(() => { api<{ glpi: boolean }>('/api/ayuda/categorias').then(r => { if (r.ok) setGlpi(!!(r.data as unknown as { glpi: boolean }).glpi); }); }, []);

  function abrir(n: Novedad) { setAbierta(n); setMsg(''); setSolucion(n.solucion || ''); }
  /** Llama a una acción del servidor (tomar, retener, soltar, resolver) y deja el resultado en pantalla. */
  async function accion(ruta: string, body: unknown, ok: string) {
    if (!abierta || guardando) return;
    setGuardando(true); setMsg('⏳ Guardando…');
    const r = await api<{ novedad: Novedad }>(`/api/novedades/${abierta.id}${ruta}`, { method: 'POST', body });
    setGuardando(false);
    if (r.status === 401) return onSesionVencida();
    if (r.ok) { setMsg(`✅ ${ok}`); setAbierta((r.data as unknown as { novedad: Novedad }).novedad); cargar(); }
    else setMsg(`⚠ ${r.data.error || 'No se pudo guardar.'}`);
  }
  const tomar = () => accion('/tomar', undefined, 'Quedó asignada a ti: la asesora ya ve que vas para allá.');
  const bloqueo = (b: boolean) => accion('/bloqueo', { bloquea: b }, b ? 'Caja retenida: no puede llamar turnos.' : 'Caja suelta: puede seguir atendiendo.');
  function resolver() {
    if (!abierta) return;
    if (solucion.trim().length < 3) { setMsg('⚠ Escribe cómo se resolvió (mínimo 3 caracteres).'); return; }
    if (!window.confirm(`¿Marcar como RESUELTA la ayuda de la Caja ${abierta.caja}?\n\nSi su caja estaba detenida, vuelve a atender.`)) return;
    accion('/liberar', { solucion }, `Ayuda resuelta. La asesora de la Caja ${abierta.caja} ya fue avisada.`);
  }
  const cerrada = abierta?.estado === 'liberado';
  const turnoTxt = (n: Novedad) => (n.turno != null ? formatTurno(n.turno) : 'sin turno');
  return (
    <section className="card admin-section" id="gestion-novedades">
      <h2>Ayudas de las cajas</h2>
      <p className="admin-warn-txt">
        Lo que piden las asesoras con el botón <strong>🆘 Ayuda</strong>; también llega a Telegram con botones. Si la categoría
        <strong> detiene la caja</strong>, esa caja no puede llamar turnos hasta que la resuelvas o la sueltes. Se actualiza sola.
        {glpi ? ' Cada ayuda crea su ticket en GLPI automáticamente.' : ''}
      </p>
      <div className="fn-fila">
        <select className="act-filtro" value={filtro} onChange={e => setFiltro(e.target.value as 'abiertas' | '')} aria-label="Filtrar ayudas">
          <option value="abiertas">Abiertas (sin resolver)</option>
          <option value="">Historial completo</option>
        </select>
        <button className="btn btn-sky" onClick={cargar}>🔄 Actualizar</button>
        <button className="btn btn-sky" onClick={probarGlpi} disabled={probando} title="Crea un ticket de PRUEBA en GLPI para comprobar la conexión">{probando ? 'Probando…' : '🎫 Probar GLPI'}</button>
      </div>
      {pruebaGlpi && <p className={`admin-msg-box${pruebaGlpi.ok ? '' : ' admin-msg-box--err'}`}>{pruebaGlpi.ok ? '✅' : '⚠'} {pruebaGlpi.texto}</p>}
      {error && <p className="admin-msg-box admin-msg-box--err">⚠ {error}</p>}
      <div className="historial-table-wrap">
        <table className="historial-table nv-tabla">
          <thead><tr><th>Caja</th><th>Turno</th><th>Hora</th><th>Categoría</th><th>Mensaje</th><th>Estado</th><th>Atiende</th>{glpi && <th>GLPI</th>}<th></th></tr></thead>
          <tbody>
            {lista.length === 0 && (
              <tr><td colSpan={glpi ? 9 : 8} className="historial-empty">{filtro === 'abiertas' ? '✅ No hay ayudas abiertas' : 'Todavía nadie ha pedido ayuda'}</td></tr>
            )}
            {lista.map(n => (
              <tr key={n.id} className={`${n.estado === 'pendiente' ? 'nv-fila--pendiente' : ''} ${abierta?.id === n.id ? 'nv-fila--activa' : ''}`}>
                <td>Caja {n.caja}{n.estado !== 'liberado' && n.bloquea ? ' ⛔' : ''}{n.asesora && <><br /><small>👤 {n.asesora}</small></>}</td>
                <td><strong className="nv-turno">{turnoTxt(n)}</strong></td>
                <td className="historial-hora">{hora(n.creadoEn)}</td>
                <td>{n.categoria || '—'}</td>
                <td className="nv-desc">{n.descripcion || '—'}</td>
                <td><EstadoBadge estado={n.estado} /></td>
                <td>{n.estado === 'liberado' ? (n.resueltoNombre || n.resueltoPor) : (n.atendidaNombre || '—')}</td>
                {glpi && <td><Ticket n={n} /></td>}
                <td><button className="btn-gg-primary nv-btn-abrir" onClick={() => abrir(n)}>{n.estado === 'liberado' ? '👁 Ver' : '🛠 Gestionar'}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {abierta && (
        <div className="nv-detalle" role="region" aria-label={`Ayuda de la caja ${abierta.caja}`}>
          <div className="nv-detalle-cab">
            <h3>Caja {abierta.caja} · {turnoTxt(abierta)}</h3>
            <EstadoBadge estado={abierta.estado} />
            <button className="nv-cerrar" onClick={() => setAbierta(null)} aria-label="Cerrar">✕</button>
          </div>
          <div className="sis-grid">
            <div className="sis-item"><span className="sis-label">Categoría</span><strong>{abierta.categoria || 'Sin categoría (antigua)'}</strong>
              <span className="sis-sub">{cerrada ? 'ya resuelta' : abierta.bloquea ? '⛔ La caja está detenida' : '▶ La caja puede seguir atendiendo'}</span></div>
            <div className="sis-item"><span className="sis-label">Pedida</span><strong>{hora(abierta.creadoEn)}</strong><span className="sis-sub">por {abierta.asesora || `la asesora de la Caja ${abierta.caja}`}</span></div>
            <div className="sis-item"><span className="sis-label">Atiende</span><strong>{abierta.atendidaNombre || 'Nadie todavía'}</strong>
              <span className="sis-sub">{abierta.atendidaEn ? `desde ${hora(abierta.atendidaEn)}` : '⏳ esperando'}</span></div>
            {glpi && <div className="sis-item"><span className="sis-label">Ticket de GLPI</span><strong><Ticket n={abierta} /></strong></div>}
            {abierta.resueltoEn && (
              <div className="sis-item"><span className="sis-label">Resuelta</span><strong>{hora(abierta.resueltoEn)}</strong><span className="sis-sub">por {abierta.resueltoNombre || abierta.resueltoPor}</span></div>
            )}
          </div>
          {abierta.descripcion && (<><p className="nv-label">Mensaje de la asesora</p><blockquote className="nv-cita">{abierta.descripcion}</blockquote></>)}
          <label className="nv-label" htmlFor="nv-solucion">Cómo se resolvió</label>
          <textarea id="nv-solucion" className="nv-solucion" rows={3} maxLength={1000} value={solucion} disabled={cerrada || guardando}
            onChange={e => setSolucion(e.target.value)} placeholder="Qué se hizo para resolver la ayuda…" />
          {!cerrada && (
            <div className="fn-fila">
              {abierta.estado === 'pendiente' && <button className="btn btn-sky" onClick={tomar} disabled={guardando}>🙋 Voy para allá</button>}
              <button className="btn btn-sky" onClick={() => bloqueo(!abierta.bloquea)} disabled={guardando}>{abierta.bloquea ? '🔓 Soltar caja' : '🔒 Retener caja'}</button>
              <button className="btn-gg-primary nv-btn-liberar" onClick={resolver} disabled={guardando}>✅ RESOLVER</button>
            </div>
          )}
          {msg && <p className={`admin-msg-box ${msg.startsWith('✅') ? 'admin-msg-box--ok' : msg.startsWith('⏳') ? 'admin-msg-box--info' : 'admin-msg-box--err'}`} role="status">{msg}</p>}
        </div>
      )}
      <CategoriasAyuda onSesionVencida={onSesionVencida} />
    </section>
  );
}

// ── CATEGORÍAS: lo que la asesora ve al pedir ayuda y cuáles detienen la caja ───────────────
function CategoriasAyuda({ onSesionVencida }: { onSesionVencida: () => void }) {
  const [cats, setCats] = useState<CategoriaAyuda[]>([]);
  const [msg, setMsg] = useState('');
  const [guardando, setGuardando] = useState(false);
  useEffect(() => { api<{ categorias: CategoriaAyuda[] }>('/api/ayuda/categorias').then(r => { if (r.ok) setCats((r.data as unknown as { categorias: CategoriaAyuda[] }).categorias); }); }, []);
  const cambiar = (i: number, parte: Partial<CategoriaAyuda>) => setCats(cs => cs.map((c, k) => (k === i ? { ...c, ...parte } : c)));
  async function guardar() {
    if (guardando) return;
    setGuardando(true); setMsg('⏳ Guardando…');
    const r = await api<{ categorias: CategoriaAyuda[] }>('/api/ayuda/categorias', { method: 'POST', body: { categorias: cats } });
    setGuardando(false);
    if (r.status === 401) return onSesionVencida();
    if (r.ok) { setCats((r.data as unknown as { categorias: CategoriaAyuda[] }).categorias); setMsg('✅ Categorías guardadas: las cajas ya ven la lista nueva.'); }
    else setMsg(`⚠ ${r.data.error || 'No se pudo guardar.'}`);
  }
  return (
    <div className="nv-detalle" id="categorias-ayuda">
      <div className="nv-detalle-cab"><h3>Categorías de ayuda</h3></div>
      <p className="admin-warn-txt">
        Lo que la asesora elige al pedir ayuda. Marca <strong>Detiene la caja</strong> en las que no permiten seguir atendiendo
        (por ejemplo, una falla del sistema). Máximo {MAX_CATEGORIAS}.
      </p>
      {cats.map((c, i) => (
        <div className="fn-fila ay-cat-fila" key={c.id || i}>
          <input className="ay-cat-nombre" value={c.nombre} maxLength={60} aria-label={`Nombre de la categoría ${i + 1}`}
            onChange={e => cambiar(i, { nombre: e.target.value })} />
          <label className="ay-cat-check"><input type="checkbox" checked={c.bloquea} onChange={e => cambiar(i, { bloquea: e.target.checked })} /> Detiene la caja</label>
          <label className="ay-cat-check"><input type="checkbox" checked={c.exigeTexto} onChange={e => cambiar(i, { exigeTexto: e.target.checked })} /> Mensaje obligatorio</label>
          <button className="btn-link-danger" onClick={() => setCats(cs => cs.filter((_, k) => k !== i))} disabled={cats.length <= 1} aria-label={`Quitar ${c.nombre}`}>Quitar</button>
        </div>
      ))}
      <div className="fn-fila">
        <button className="btn btn-sky" onClick={() => setCats(cs => [...cs, { id: '', nombre: '', bloquea: false, exigeTexto: false }])} disabled={cats.length >= MAX_CATEGORIAS}>➕ Agregar categoría</button>
        <button className="btn-gg-primary" onClick={guardar} disabled={guardando}>💾 Guardar categorías</button>
      </div>
      {msg && <p className={`admin-msg-box ${msg.startsWith('✅') ? 'admin-msg-box--ok' : msg.startsWith('⏳') ? 'admin-msg-box--info' : 'admin-msg-box--err'}`} role="status">{msg}</p>}
    </div>
  );
}
