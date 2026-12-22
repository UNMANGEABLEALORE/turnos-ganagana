import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import SelectorPage from './views/pages/SelectorPage';
import CajaPage from './views/pages/CajaPage';
import AdminPage from './views/pages/AdminPage';
import DisplayPage from './views/pages/DisplayPage';
import CookieBanner from './views/components/CookieBanner';
import PantallaActualizacion from './views/components/PantallaActualizacion';
import './views/styles/global.css';
import './views/styles/animaciones-pro.css';
import { instalarEfectos } from './controllers/efectos';
// Los reportes (con Chart.js) se descargan solo al abrirlos: las cajas y la TV no cargan esa librería
const ReportesPage = React.lazy(() => import('./views/pages/ReportesPage'));
const EstadoPage   = React.lazy(() => import('./views/pages/EstadoPage'));

// ── Título dinámico por ruta ──────────────────────────────────────────────────
const TITULOS: Record<string, string> = {
  '/':          'Inicio · Selector de módulo | GanaGana',
  '/caja/1':    'Caja 1 · Atención al cliente | GanaGana',
  '/caja/2':    'Caja 2 · Atención al cliente | GanaGana',
  '/caja/3':    'Caja 3 · Atención al cliente | GanaGana',
  '/caja/4':    'Caja 4 · Atención al cliente | GanaGana',
  '/pantalla':  'Pantalla de Turnos · Sala de Espera | GanaGana',
  '/admin':     'Acceso Administradores | GanaGana',
};

function TituloSincronizado(): null {
  const loc = useLocation();
  React.useEffect(() => {
    const titulo = TITULOS[loc.pathname] || 'Sistema de Turnos | GanaGana';
    document.title = titulo;
  }, [loc.pathname]);
  return null;
}

// Transición suave al cambiar de página (no en el panel administrativo, que se deja como está)
function TransicionRuta({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  if (pathname === '/admin') return <>{children}</>;
  return <div key={pathname} className="gv-ruta-anim">{children}</div>;
}

/**
 * Modo SIN animaciones (para todo en uno y PC viejos):
 *   · se activa solo si el equipo es débil (2 núcleos o menos, o 4 GB de RAM o menos);
 *   · a mano: abrir cualquier página con ?animaciones=no (este equipo lo recuerda) o ?animaciones=si para volver.
 */
function aplicarModoAnimaciones() {
  try {
    const q = new URLSearchParams(window.location.search).get('animaciones');
    if (q === 'no' || q === 'si') localStorage.setItem('gg_animaciones', q);
    const pref = localStorage.getItem('gg_animaciones');
    const nucleos = navigator.hardwareConcurrency || 8;
    const memoria = (navigator as Navigator & { deviceMemory?: number }).deviceMemory || 8;
    const debil = nucleos <= 2 || memoria <= 4;
    if (pref === 'no' || (pref !== 'si' && debil)) document.documentElement.classList.add('sin-animaciones');
  } catch { /* sin localStorage: se queda con animaciones básicas */ }
}
aplicarModoAnimaciones();
instalarEfectos();   // onda al hacer clic (solo en cajas, pantalla, inicio y reportes)

// Permite que la app abra aunque el equipo se quede sin internet (ver public/sw.js)
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });
}

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <BrowserRouter>
      <TituloSincronizado />
      <TransicionRuta>
      <Routes>
        <Route path="/"          element={<SelectorPage />} />
        <Route path="/caja/:id"  element={<CajaPage />} />
        <Route path="/pantalla"  element={<DisplayPage />} />
        <Route path="/admin"     element={<AdminPage />} />
        <Route path="/admin/reportes" element={
          <React.Suspense fallback={<div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>Cargando reportes…</div>}>
            <ReportesPage />
          </React.Suspense>
        } />
        <Route path="/admin/estado" element={
          <React.Suspense fallback={<div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>Cargando estado…</div>}>
            <EstadoPage />
          </React.Suspense>
        } />
        <Route path="*"          element={<Navigate to="/" replace />} />
      </Routes>
      </TransicionRuta>
      <CookieBanner />
      <PantallaActualizacion />
    </BrowserRouter>
  </React.StrictMode>
);


