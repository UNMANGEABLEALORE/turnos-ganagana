import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import SelectorPage from './views/pages/SelectorPage';
import CajaPage     from './views/pages/CajaPage';
import AdminPage    from './views/pages/AdminPage';
import DisplayPage  from './views/pages/DisplayPage';
import CookieBanner from './views/components/CookieBanner';
// Los reportes (con Chart.js) se descargan solo al abrirlos: las cajas y la TV no cargan esa librería
const ReportesPage = React.lazy(() => import('./views/pages/ReportesPage'));
import './views/styles/global.css';
import './views/styles/animaciones-pro.css';
import { instalarEfectos } from './controllers/efectos';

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

instalarEfectos();   // ondas al hacer clic, inclinación 3D e imán (solo en cajas, pantalla, inicio y reportes)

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
        <Route path="*"          element={<Navigate to="/" replace />} />
      </Routes>
      </TransicionRuta>
      <CookieBanner />
    </BrowserRouter>
  </React.StrictMode>
);


