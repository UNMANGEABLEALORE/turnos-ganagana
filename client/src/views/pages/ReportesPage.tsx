import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ChartConfiguration } from 'chart.js';
import { api } from '../../controllers/api';
import type { Administrador, Reporte, PeriodoReporte } from '../../models/types';
import Grafico from '../components/Grafico';
import './ReportesPage.css';

// Paleta GanaGana viva (igual que cajas y pantalla)
const VERDE = '#00A650', VERDE_OSC = '#0B6B3A', AMARILLO = '#FFD60A', TURQUESA = '#00968A', LIMA = '#7DC242', NARANJA = '#FF8A00', GRIS = '#B9C7BF';
const COLORES_CAJA = [VERDE, AMARILLO, TURQUESA, LIMA, VERDE_OSC, '#F2C500', '#00B4A0', '#9BD35A', '#2A5747', '#FFE500', '#007A6E', '#5FA82E'];
const DIAS_SEM = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const ESTADOS: Record<string, [string, string]> = {
  pendiente: ['Pendiente de revisión', NARANJA], en_revision: ['En revisión', '#3B82F6'],
  solucionado: ['Solucionado', VERDE], liberado: ['Liberado', GRIS]
};
const hora12 = (h: number) => `${h % 12 || 12} ${h < 12 ? 'a. m.' : 'p. m.'}`;

/** Hoy en Colombia (AAAA-MM-DD). */
const hoyCo = () => new Date(Date.now() - 5 * 3_600_000).toISOString().slice(0, 10);

/** Mueve la fecha un periodo hacia atrás (-1) o adelante (+1). */
function mover(fecha: string, periodo: PeriodoReporte, paso: number): string {
  const [y, m, d] = fecha.split('-').map(Number);
  const t = periodo === 'dia' ? new Date(Date.UTC(y, m - 1, d + paso))
          : periodo === 'mes' ? new Date(Date.UTC(y, m - 1 + paso, 1))
          : new Date(Date.UTC(y + paso, 0, 1));
  return t.toISOString().slice(0, 10);
}

/** Número que "cuenta" desde 0 hasta su valor (animación de los indicadores). */
function Contador({ valor, decimales = 0 }: { valor: number; decimales?: number }) {
  const [mostrado, setMostrado] = useState(0);
  const desde = useRef(0);
  useEffect(() => {
    const ini = performance.now(), de = desde.current, dur = 1200;
    let id = 0;
    const paso = (t: number) => {
      const p = Math.min(1, (t - ini) / dur), e = 1 - Math.pow(1 - p, 3);
      setMostrado(de + (valor - de) * e);
      if (p < 1) id = requestAnimationFrame(paso); else desde.current = valor;
    };
    id = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(id);
  }, [valor]);
  return <>{mostrado.toLocaleString('es-CO', { minimumFractionDigits: decimales, maximumFractionDigits: decimales })}</>;
}

/** Degradado vertical para las barras/áreas. */
const degradado = (c1: string, c2: string) => (ctx: { chart: { ctx: CanvasRenderingContext2D; chartArea?: { top: number; bottom: number } } }) => {
  const area = ctx.chart.chartArea;
  if (!area) return c1;
  const g = ctx.chart.ctx.createLinearGradient(0, area.bottom, 0, area.top);
  g.addColorStop(0, c2); g.addColorStop(1, c1);
  return g;
};

// ── Dashboard de reportes (solo administradores) ─────────────────────────────
export default function ReportesPage() {
  const navigate = useNavigate();
  const [admin, setAdmin]     = useState<Administrador | null | undefined>(undefined);
  const [periodo, setPeriodo] = useState<PeriodoReporte>('dia');
  const [fecha, setFecha]     = useState(hoyCo());
  const [datos, setDatos]     = useState<Reporte | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError]     = useState('');

  useEffect(() => { document.title = 'Reportes · Administración GanaGana'; }, []);
  useEffect(() => { api<{ admin: Administrador }>('/api/auth/me').then(r => setAdmin(r.ok ? r.data.admin : null)); }, []);

  async function cargar() {
    setCargando(true); setError('');
    const r = await api<Reporte>(`/api/reportes?periodo=${periodo}&fecha=${fecha}`);
    setCargando(false);
    if (r.status === 401) { setAdmin(null); return; }
    if (r.ok) setDatos(r.data as unknown as Reporte); else setError(r.data.error || 'No se pudo cargar el reporte.');
  }
  useEffect(() => { if (admin) cargar(); }, [admin, periodo, fecha]);
  // Se refresca solo cada minuto (si se mira el día de hoy, se ven los turnos nuevos)
  useEffect(() => { if (!admin) return; const t = setInterval(cargar, 60_000); return () => clearInterval(t); }, [admin, periodo, fecha]);

  // ── Configuración de cada gráfico (se recalcula solo cuando llegan datos nuevos) ──
  const g = useMemo(() => {
    if (!datos) return null;
    const nomAnt = periodo === 'dia' ? 'Día anterior' : periodo === 'mes' ? 'Mes anterior' : 'Año anterior';
    const principal: ChartConfiguration = {
      type: 'bar',
      data: {
        labels: datos.serie.etiquetas,
        datasets: [
          { type: 'bar', label: 'Turnos', data: datos.serie.actual, backgroundColor: degradado(VERDE, '#7FE0A8') as never,
            borderRadius: 8, borderSkipped: false, order: 2 },
          { type: 'line', label: nomAnt, data: datos.serie.anterior, borderColor: AMARILLO, backgroundColor: AMARILLO,
            borderWidth: 3, tension: .4, pointRadius: 3, pointHoverRadius: 7, borderDash: [6, 5], order: 1 }
        ]
      },
      options: {
        responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
        animation: { delay: c => (c.type === 'data' && c.mode === 'default' ? c.dataIndex * 35 : 0) },
        scales: { y: { beginAtZero: true, ticks: { precision: 0 }, grid: { color: 'rgba(0,100,50,.08)' } }, x: { grid: { display: false } } },
        plugins: { legend: { position: 'top' } }
      }
    };
    const cajas = datos.porCaja.filter(c => c.turnos > 0);
    const porCaja: ChartConfiguration = {
      type: 'doughnut',
      data: { labels: cajas.map(c => `Caja ${c.caja}`), datasets: [{ data: cajas.map(c => c.turnos), backgroundColor: cajas.map(c => COLORES_CAJA[(c.caja - 1) % 12]), borderColor: '#fff', borderWidth: 3, hoverOffset: 18 }] },
      options: { responsive: true, maintainAspectRatio: false, cutout: '62%', animation: { animateRotate: true, animateScale: true }, plugins: { legend: { position: 'bottom' } } } as never
    };
    const horas = Array.from({ length: 18 }, (_, i) => i + 6);
    const perfilHora: ChartConfiguration = {
      type: 'line',
      data: { labels: horas.map(hora12), datasets: [{ label: 'Turnos por hora', data: horas.map(h => datos.porHora[h]), fill: true, tension: .45,
        borderColor: TURQUESA, backgroundColor: degradado('rgba(0,150,138,.55)', 'rgba(0,150,138,.02)') as never, borderWidth: 3, pointRadius: 4, pointBackgroundColor: '#fff', pointBorderWidth: 2 }] },
      options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, ticks: { precision: 0 } }, x: { grid: { display: false } } }, plugins: { legend: { display: false } } }
    };
    const orden = [1, 2, 3, 4, 5, 6, 0];   // lunes primero
    const semana: ChartConfiguration = {
      type: 'polarArea',
      data: { labels: orden.map(i => DIAS_SEM[i]), datasets: [{ data: orden.map(i => datos.porDiaSemana[i]),
        backgroundColor: [VERDE, AMARILLO, TURQUESA, LIMA, VERDE_OSC, NARANJA, '#3B82F6'].map(c => c + 'CC'), borderColor: '#fff', borderWidth: 2 }] },
      options: { responsive: true, maintainAspectRatio: false, scales: { r: { ticks: { display: false }, grid: { color: 'rgba(0,100,50,.1)' } } }, plugins: { legend: { position: 'right' } } }
    };
    const ritmo: ChartConfiguration = {
      type: 'bar',
      data: { labels: datos.porCaja.map(c => `Caja ${c.caja}`), datasets: [{ label: 'Minutos entre llamados', data: datos.porCaja.map(c => c.minutosEntreLlamados ?? 0),
        backgroundColor: datos.porCaja.map(c => COLORES_CAJA[(c.caja - 1) % 12]), borderRadius: 10 }] },
      options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false, scales: { x: { beginAtZero: true, title: { display: true, text: 'minutos' } } }, plugins: { legend: { display: false } } }
    };
    const est = Object.entries(datos.novedades.porEstado).filter(([, n]) => n > 0);
    const novEstado: ChartConfiguration = {
      type: 'pie',
      data: { labels: est.map(([e]) => ESTADOS[e][0]), datasets: [{ data: est.map(([, n]) => n), backgroundColor: est.map(([e]) => ESTADOS[e][1]), borderColor: '#fff', borderWidth: 3, hoverOffset: 14 }] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } }
    };
    const novTipo: ChartConfiguration = {
      type: 'bar',
      data: { labels: datos.novedades.porTipo.map(t => t.tipo), datasets: [{ label: 'Novedades', data: datos.novedades.porTipo.map(t => t.n), backgroundColor: degradado(NARANJA, '#FFD199') as never, borderRadius: 10 }] },
      options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, ticks: { precision: 0 } }, x: { grid: { display: false } } }, plugins: { legend: { display: false } } }
    };
    return { principal, porCaja, perfilHora, semana, ritmo, novEstado, novTipo, hayCajas: cajas.length > 0, hayNov: est.length > 0 };
  }, [datos, periodo]);

  if (admin === undefined) return <div className="rp-pagina rp-centro"><span className="rp-spinner" /></div>;
  if (admin === null) {
    return (
      <div className="rp-pagina rp-centro">
        <div className="rp-aviso">
          <h1>🔒 Reportes</h1>
          <p>Debes iniciar sesión como administrador para ver los reportes.</p>
          <button className="rp-btn rp-btn--primario" onClick={() => navigate('/admin')}>Ir al panel de administración</button>
        </div>
      </div>
    );
  }

  const r = datos?.resumen;
  const titulo = periodo === 'dia' ? 'Reporte del día' : periodo === 'mes' ? 'Reporte del mes' : 'Reporte del año';
  const ant = periodo === 'dia' ? 'ayer' : periodo === 'mes' ? 'el mes anterior' : 'el año anterior';

  return (
    <div className="rp-pagina">
      <div className="rp-fondo" aria-hidden="true"><i /><i /><i /><i /><i /></div>

      <header className="rp-header">
        <div className="rp-marca">
          <img src="/logo-ganagana.png" alt="GanaGana" width="1024" height="410" className="rp-logo" />
          <div><div className="rp-titulo">Dashboard de reportes</div><div className="rp-sub">{admin.nombre} · {admin.rol}</div></div>
        </div>
        <div className="rp-header-acc no-imprimir">
          <button className="rp-btn" onClick={() => window.print()}>🖨️ Imprimir / PDF</button>
          <button className="rp-btn rp-btn--claro" onClick={() => navigate('/admin')}>← Volver al panel</button>
        </div>
      </header>

      <main className="rp-contenido">
        {/* ── Filtros: día / mes / año ── */}
        <section className="rp-filtros no-imprimir">
          <div className="rp-segmento" role="tablist" aria-label="Periodo del reporte">
            {(['dia', 'mes', 'anio'] as PeriodoReporte[]).map(p => (
              <button key={p} role="tab" aria-selected={periodo === p} className={periodo === p ? 'activo' : ''} onClick={() => setPeriodo(p)}>
                {p === 'dia' ? 'Día' : p === 'mes' ? 'Mes' : 'Año'}
              </button>
            ))}
            <span className="rp-segmento-marca" style={{ transform: `translateX(${['dia', 'mes', 'anio'].indexOf(periodo) * 100}%)` }} />
          </div>
          <div className="rp-fecha">
            <button className="rp-flecha" onClick={() => setFecha(mover(fecha, periodo, -1))} aria-label="Periodo anterior">‹</button>
            {periodo === 'dia' && <input type="date" value={fecha} max={hoyCo()} onChange={e => e.target.value && setFecha(e.target.value)} aria-label="Día" />}
            {periodo === 'mes' && <input type="month" value={fecha.slice(0, 7)} max={hoyCo().slice(0, 7)} onChange={e => e.target.value && setFecha(e.target.value + '-01')} aria-label="Mes" />}
            {periodo === 'anio' && (
              <select value={fecha.slice(0, 4)} onChange={e => setFecha(e.target.value + '-01-01')} aria-label="Año">
                {Array.from({ length: 6 }, (_, i) => Number(hoyCo().slice(0, 4)) - i).map(y => <option key={y} value={y}>{y}</option>)}
              </select>
            )}
            <button className="rp-flecha" onClick={() => setFecha(mover(fecha, periodo, 1))} aria-label="Periodo siguiente" disabled={mover(fecha, periodo, 1) > hoyCo()}>›</button>
            <button className="rp-btn rp-btn--claro" onClick={() => setFecha(hoyCo())}>Hoy</button>
          </div>
        </section>

        <div className="rp-encabezado-reporte">
          <h1>{titulo}</h1>
          <p className="rp-periodo">{datos?.etiqueta ?? '…'}{cargando && <span className="rp-cargando"> · actualizando…</span>}</p>
          {datos?.fuente === 'archivo' && <p className="rp-nota">⚠️ Sin base de datos: solo hay datos de los últimos {datos.diasGuardados} días.</p>}
        </div>

        {error && <p className="rp-error" role="alert">⚠️ {error}</p>}
        {!datos && !error && <div className="rp-esqueleto" aria-label="Cargando reporte"><i /><i /><i /><i /><i /><i /></div>}

        {datos && r && g && (
          <div key={`${periodo}-${fecha}`} className="rp-cuerpo">
            {/* ── Indicadores ── */}
            <section className="rp-kpis">
              <div data-tilt className="rp-kpi rp-kpi--verde">
                <span className="rp-kpi-icono">🎟️</span>
                <span className="rp-kpi-label">Turnos atendidos</span>
                <strong className="rp-kpi-valor"><Contador valor={r.turnos} /></strong>
                <span className={`rp-kpi-var ${r.variacion == null ? '' : r.variacion >= 0 ? 'sube' : 'baja'}`}>
                  {r.variacion == null ? `sin datos de ${ant}` : `${r.variacion >= 0 ? '▲' : '▼'} ${Math.abs(r.variacion)} % vs ${ant}`}
                </span>
              </div>
              <div data-tilt className="rp-kpi rp-kpi--amarillo">
                <span className="rp-kpi-icono">⏰</span>
                <span className="rp-kpi-label">Hora pico</span>
                <strong className="rp-kpi-valor">{r.horaPico ? hora12(r.horaPico.hora) : '—'}</strong>
                <span className="rp-kpi-var">{r.horaPico ? `${r.horaPico.n} turnos en esa hora` : 'sin turnos'}</span>
              </div>
              <div data-tilt className="rp-kpi rp-kpi--turquesa">
                <span className="rp-kpi-icono">🏆</span>
                <span className="rp-kpi-label">Caja con más turnos</span>
                <strong className="rp-kpi-valor">{r.cajaTop ? `Caja ${r.cajaTop.caja}` : '—'}</strong>
                <span className="rp-kpi-var">{r.cajaTop ? `${r.cajaTop.turnos} turnos` : 'sin turnos'}</span>
              </div>
              <div data-tilt className="rp-kpi rp-kpi--lima">
                <span className="rp-kpi-icono">⚡</span>
                <span className="rp-kpi-label">Minutos entre llamados</span>
                <strong className="rp-kpi-valor">{r.minutosEntreLlamados != null ? <Contador valor={r.minutosEntreLlamados} decimales={1} /> : '—'}</strong>
                <span className="rp-kpi-var">{periodo === 'dia' ? 'promedio del día' : `promedio · ${r.promedioDiario} turnos por día`}</span>
              </div>
              <div data-tilt className="rp-kpi rp-kpi--naranja">
                <span className="rp-kpi-icono">📝</span>
                <span className="rp-kpi-label">Novedades</span>
                <strong className="rp-kpi-valor"><Contador valor={r.novedades} /></strong>
                <span className="rp-kpi-var">{r.novedadesAbiertas ? `${r.novedadesAbiertas} sin liberar` : 'todas resueltas'}{r.resolucionMin != null ? ` · ${r.resolucionMin} min en resolver` : ''}</span>
              </div>
            </section>

            {/* ── Gráficos ── */}
            <section className="rp-grid">
              <article className="rp-tarjeta rp-tarjeta--ancha">
                <h2>{periodo === 'dia' ? 'Turnos por hora' : periodo === 'mes' ? 'Turnos por día' : 'Turnos por mes'}</h2>
                <p className="rp-desc">Barras: este periodo · línea punteada: {ant}.</p>
                <Grafico config={g.principal} alto={340} etiqueta="Turnos del periodo comparados con el periodo anterior" />
              </article>

              <article className="rp-tarjeta">
                <h2>Turnos por caja</h2>
                <p className="rp-desc">Cuánto atendió cada caja.</p>
                {g.hayCajas ? <Grafico config={g.porCaja} etiqueta="Turnos por caja" /> : <p className="rp-vacio">Sin turnos en este periodo.</p>}
              </article>

              <article className="rp-tarjeta">
                <h2>Ritmo de atención</h2>
                <p className="rp-desc">Minutos promedio entre un llamado y el siguiente (menos = más rápido).</p>
                {g.hayCajas ? <Grafico config={g.ritmo} etiqueta="Minutos entre llamados por caja" /> : <p className="rp-vacio">Sin datos.</p>}
              </article>

              {periodo !== 'dia' && (
                <article className="rp-tarjeta">
                  <h2>Horas con más gente</h2>
                  <p className="rp-desc">Turnos acumulados por hora del día.</p>
                  <Grafico config={g.perfilHora} etiqueta="Turnos por hora del día" />
                </article>
              )}

              {periodo !== 'dia' && (
                <article className="rp-tarjeta">
                  <h2>Días de la semana</h2>
                  <p className="rp-desc">Qué días llega más gente.</p>
                  <Grafico config={g.semana} etiqueta="Turnos por día de la semana" />
                </article>
              )}

              <article className="rp-tarjeta">
                <h2>Novedades por estado</h2>
                <p className="rp-desc">Reportes de las asesoras.</p>
                {g.hayNov ? <Grafico config={g.novEstado} etiqueta="Novedades por estado" /> : <p className="rp-vacio">✅ Sin novedades en este periodo.</p>}
              </article>

              <article className="rp-tarjeta">
                <h2>Tipos de novedad</h2>
                <p className="rp-desc">Qué inconvenientes se repiten.</p>
                {g.hayNov ? <Grafico config={g.novTipo} etiqueta="Novedades por tipo" /> : <p className="rp-vacio">✅ Sin novedades en este periodo.</p>}
              </article>
            </section>

            <p className="rp-pie">Generado el {new Date(datos.generadoEn).toLocaleString('es-CO', { timeZone: 'America/Bogota', hour12: true })} · Turnero GanaGana</p>
          </div>
        )}
      </main>
    </div>
  );
}
