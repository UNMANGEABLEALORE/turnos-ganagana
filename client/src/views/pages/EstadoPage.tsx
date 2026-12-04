import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../controllers/api';
import type { Administrador } from '../../models/types';
import './EstadoPage.css';

type Nivel = 'ok' | 'aviso' | 'falla' | 'apagado';
interface Componente { nombre: string; estado: Nivel; detalle: string; ms?: number; }
interface Estado {
  ultima: { t: string; general: Nivel; horario: boolean; componentes: Record<string, Componente>; cajas: Record<string, { estado: Nivel; detalle: string }> } | null;
  eventos: { t: string; tipo: 'falla' | 'recuperado'; componente: string; detalle: string }[];
  disponibilidad: number | null; revisiones: number; franjas: { t: number; n: number; fallas: number; avisos: number }[];
  intervaloSeg: number; horario: { desde: string; hasta: string }; encendidoDesde: string; version: string;
}

const TEXTO: Record<Nivel, string> = { ok: 'Funcionando', aviso: 'Atención', falla: 'Falla', apagado: 'Sin abrir' };
const ICONO: Record<Nivel, string> = { ok: '✅', aviso: '⚠️', falla: '🚨', apagado: '⚪' };
const hora = (iso: string) => new Date(iso).toLocaleString('es-CO', { timeZone: 'America/Bogota', hour12: true, hour: 'numeric', minute: '2-digit', second: '2-digit', day: '2-digit', month: 'short' });
// Dirección de la página de estado externa (GitHub Pages): sigue funcionando aunque Render esté caído
const ESTADO_EXTERNO = 'https://unmangeablealore.github.io/turnos-ganagana/';

// ── Estado del sistema (solo administradores) ────────────────────────────────
export default function EstadoPage() {
  const navigate = useNavigate();
  const [admin, setAdmin] = useState<Administrador | null | undefined>(undefined);
  const [datos, setDatos] = useState<Estado | null>(null);
  const [error, setError] = useState('');
  const [copiado, setCopiado] = useState('');
  const [revisando, setRevisando] = useState(false);
  const [segundos, setSegundos] = useState(30);

  useEffect(() => { document.title = 'Estado del sistema · Administración GanaGana'; }, []);
  useEffect(() => { api<{ admin: Administrador }>('/api/auth/me').then(r => setAdmin(r.ok ? r.data.admin : null)); }, []);

  async function cargar() {
    const r = await api<Estado>('/api/estado-sistema');
    if (r.status === 401) { setAdmin(null); return; }
    if (r.ok) { setDatos(r.data as unknown as Estado); setError(''); }
    else setError('No se pudo leer el estado. Si el servidor está caído, mira la página de estado externa.');
    setSegundos(30);
  }
  useEffect(() => {
    if (!admin) return;
    cargar();
    const t = setInterval(cargar, 30_000);                                  // se actualiza sola cada 30 s
    const c = setInterval(() => setSegundos(s => (s > 0 ? s - 1 : 0)), 1000);
    return () => { clearInterval(t); clearInterval(c); };
  }, [admin]);

  async function revisarAhora() {
    setRevisando(true);
    const r = await api<Estado>('/api/estado-sistema/revisar', { method: 'POST' });
    if (r.ok) setDatos(r.data as unknown as Estado);
    setRevisando(false); setSegundos(30);
  }
  async function copiarDiagnostico() {
    try {
      const r = await fetch('/api/estado-sistema/diagnostico', { credentials: 'include' });
      const texto = await r.text();
      await navigator.clipboard.writeText(texto);
      setCopiado('✅ Diagnóstico copiado. Pégalo en el chat de soporte.');
    } catch { setCopiado('⚠️ No se pudo copiar. Abre /api/estado-sistema/diagnostico y copia el texto.'); }
    setTimeout(() => setCopiado(''), 6000);
  }

  if (admin === undefined) return <div className="es-pagina es-centro">Cargando…</div>;
  if (admin === null) {
    return (
      <div className="es-pagina es-centro">
        <div className="es-tarjeta es-aviso-login">
          <h1>🔒 Estado del sistema</h1>
          <p>Debes iniciar sesión como administrador.</p>
          <button className="es-btn es-btn--primario" onClick={() => navigate('/admin')}>Ir al panel</button>
          <p className="es-nota">¿El panel no abre? Mira la <a href={ESTADO_EXTERNO} target="_blank" rel="noreferrer">página de estado externa</a>.</p>
        </div>
      </div>
    );
  }

  const u = datos?.ultima;
  const general: Nivel = u?.general || 'aviso';
  return (
    <div className="es-pagina">
      <header className="es-header">
        <div>
          <div className="es-titulo">🩺 Estado del sistema</div>
          <div className="es-sub">Se revisa solo cada {datos?.intervaloSeg ?? 30} s · próxima actualización en {segundos} s</div>
        </div>
        <div className="es-acciones">
          <button className="es-btn" onClick={revisarAhora} disabled={revisando}>{revisando ? '⏳ Revisando…' : '🔄 Revisar ahora'}</button>
          <button className="es-btn" onClick={copiarDiagnostico}>📋 Copiar diagnóstico</button>
          <a className="es-btn" href={ESTADO_EXTERNO} target="_blank" rel="noreferrer">🌐 Estado externo</a>
          <button className="es-btn es-btn--claro" onClick={() => navigate('/admin')}>← Panel</button>
        </div>
      </header>

      <main className="es-contenido">
        {copiado && <p className="es-msg">{copiado}</p>}
        {error && <p className="es-msg es-msg--err">⚠️ {error}</p>}

        {/* Estado general */}
        <section className={`es-general es-general--${general}`}>
          <span className="es-general-icono">{ICONO[general]}</span>
          <div>
            <h1>{general === 'ok' ? 'Todo funciona' : general === 'aviso' ? 'Funciona, con avisos' : 'Hay una falla'}</h1>
            <p>
              Última revisión: {u ? hora(u.t) : '—'} · {u?.horario ? 'en horario de atención' : 'fuera de horario'} ({datos?.horario.desde}–{datos?.horario.hasta})
              {datos?.disponibilidad != null && <> · disponibilidad 24 h: <b>{datos.disponibilidad} %</b></>}
            </p>
          </div>
        </section>

        {/* Componentes */}
        <section className="es-grid">
          {u && Object.entries(u.componentes).map(([k, c]) => (
            <article key={k} className={`es-tarjeta es-comp es-comp--${c.estado}`}>
              <div className="es-comp-cab"><span>{ICONO[c.estado]}</span><h2>{c.nombre}</h2><span className={`es-badge es-badge--${c.estado}`}>{TEXTO[c.estado]}</span></div>
              <p>{c.detalle}</p>
            </article>
          ))}
        </section>

        {/* Cajas */}
        {u && (
          <section className="es-tarjeta">
            <h2>Cajas</h2>
            <div className="es-cajas">
              {Object.entries(u.cajas).map(([n, c]) => (
                <div key={n} className={`es-caja es-caja--${c.estado}`}><b>Caja {n}</b><span>{ICONO[c.estado]} {c.detalle}</span></div>
              ))}
            </div>
          </section>
        )}

        {/* Línea de tiempo: franjas de 10 minutos de las últimas 24 h (desde que encendió el servidor) */}
        <section className="es-tarjeta">
          <h2>Últimas 24 horas</h2>
          <p className="es-nota">Cada barra son 10 minutos. Verde = todo bien · amarillo = avisos · rojo = alguna falla. Desde que el servidor encendió ({datos ? hora(datos.encendidoDesde) : '—'}).</p>
          <div className="es-linea">
            {(datos?.franjas || []).map(f => (
              <span key={f.t} title={`${hora(new Date(f.t).toISOString())}: ${f.fallas} fallas, ${f.avisos} avisos de ${f.n} revisiones`}
                className={`es-barra ${f.fallas ? 'es-barra--falla' : f.avisos ? 'es-barra--aviso' : 'es-barra--ok'}`} />
            ))}
            {!datos?.franjas?.length && <span className="es-nota">Todavía no hay revisiones.</span>}
          </div>
        </section>

        {/* Eventos */}
        <section className="es-tarjeta">
          <h2>Últimos avisos</h2>
          {!datos?.eventos.length && <p className="es-nota">✅ Sin fallas desde que encendió el servidor.</p>}
          <ul className="es-eventos">
            {datos?.eventos.map((e, i) => (
              <li key={i} className={`es-ev es-ev--${e.tipo}`}><span>{e.tipo === 'falla' ? '🚨' : '✅'} {hora(e.t)}</span><b>{e.componente}</b><span>{e.detalle}</span></li>
            ))}
          </ul>
        </section>

        <section className="es-tarjeta">
          <h2>¿Qué hago si algo falla?</h2>
          <p>Sigue la <b>Guía de emergencia</b> del README (sección 13). Si no se resuelve, pulsa <b>📋 Copiar diagnóstico</b> y pégalo en el chat de soporte.</p>
          <p className="es-nota">Si el turnero entero no abre, esta página tampoco: usa la <a href={ESTADO_EXTERNO} target="_blank" rel="noreferrer">página de estado externa</a>, que vive fuera de Render.</p>
        </section>
      </main>
    </div>
  );
}
