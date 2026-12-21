import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SERVER } from '../../controllers/api';
import { colorCaja, listaCajas } from '../../models/cajas';
import './SelectorPage.css';
import '../styles/animaciones.css'; // animaciones de entrada, burbujas y botones

export default function SelectorPage() {
  const navigate = useNavigate();
  const [total, setTotal] = useState(4);   // cuántas cajas hay (el administrador puede agregar)
  const [revisando, setRevisando] = useState(true);   // mientras se mira si hay una asesora con sesión
  // Una asesora con sesión y caja asignada no necesita el selector: se la lleva directo a SU caja
  useEffect(() => {
    let vivo = true;
    fetch(`${SERVER}/api/asesoras/yo`, { credentials: 'include' })
      .then(r => (r.ok ? r.json() : null))
      .then(j => { const c = j?.asesora?.cajaAsignada; if (vivo && c) navigate(`/caja/${c}`, { replace: true }); else if (vivo) setRevisando(false); })
      .catch(() => { if (vivo) setRevisando(false); });
    return () => { vivo = false; };
  }, [navigate]);
  useEffect(() => {
    fetch(`${SERVER}/api/config`).then(r => r.json()).then(c => { if (c.numCajas) setTotal(c.numCajas); }).catch(() => {});
  }, []);

  if (revisando) return null;
  return (
    <div className="selector-page anim-inicio">
      <div className="selector-card card">
        <div className="selector-logo">🎟️</div>
        <h1>Sistema de Turnos</h1>
        <p className="selector-sub">Selecciona tu caja para comenzar</p>

        {/* Botones de caja — para las asesoras */}
        <div className="selector-grid">
          {listaCajas(total).map(n => (
            <button
              key={n}
              className={`btn btn-${colorCaja(n)} selector-btn`}
              onClick={() => navigate(`/caja/${n}`)}
            >
              <span className="selector-num">{n}</span>
              <span className="selector-label">Caja {n}</span>
            </button>
          ))}
        </div>

        <div className="selector-divider" />

        {/* Accesos secundarios */}
        <div className="selector-bottom">
          <button
            className="btn btn-sky selector-display-btn"
            onClick={() => navigate('/pantalla')}
          >
            📺 Pantalla pública (sala de espera)
          </button>

          <button
            className="btn btn-lavender selector-admin"
            onClick={() => navigate('/admin')}
          >
            ⚙️ Panel Administrativo
          </button>
        </div>
      </div>
    </div>
  );
}
