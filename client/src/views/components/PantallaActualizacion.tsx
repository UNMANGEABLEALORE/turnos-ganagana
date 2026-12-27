import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import socket from '../../controllers/socket';
import type { ConfigSistema } from '../../models/types';
import './PantallaActualizacion.css';
type Mant = NonNullable<ConfigSistema['mantenimiento']>;
/**
 * Pantalla de actualización con la imagen de GanaGana (amarillo, logo y balotas) para cajas, TV e inicio. Sale cuando:
 *  · el administrador activa el modo actualización ("parche"), o
 *  · el servidor está reiniciando por un despliegue (responde 503 "iniciando").
 * Cubre todo (no se puede tocar nada) y, al terminar el modo actualización, recarga la página para estrenar la versión nueva.
 * El panel de administración (/admin…) nunca se cubre: desde ahí se apaga.
 */
export default function PantallaActualizacion() {
  const { pathname } = useLocation();
  const [mant, setMant] = useState<Mant | null>(null);
  const [iniciando, setIniciando] = useState(false);
  const [pct, setPct] = useState(1);
  const base = useRef<{ ms: number; en: number } | null>(null);   // transcurrido según el servidor + cuándo se recibió
  const estuvo = useRef(false);
  const aplicar = (m?: Mant) => {
    if (m?.activo) { base.current = { ms: m.transcurridoMs ?? 0, en: Date.now() }; estuvo.current = true; setMant(m); }
    else {
      setMant(null); base.current = null;
      if (estuvo.current) { estuvo.current = false; setTimeout(() => window.location.reload(), 1500); }   // estrena la versión nueva
    }
  };
  useEffect(() => {
    let vivo = true;
    const revisar = async () => {
      try {
        const r = await fetch('/api/config', { cache: 'no-store' });
        if (!vivo) return;
        if (r.status === 503) { const j = await r.json().catch(() => ({})); setIniciando(!!j.iniciando); return; }
        setIniciando(false);
        if (r.ok) aplicar((await r.json()).mantenimiento);
      } catch { /* sin internet: lo muestra cada pantalla con su propio aviso */ }
    };
    const alConfig = (c: ConfigSistema) => { setIniciando(false); aplicar(c?.mantenimiento); };
    revisar();
    socket.on('config_actualizada', alConfig);
    const t = setInterval(revisar, 20_000);
    return () => { vivo = false; socket.off('config_actualizada', alConfig); clearInterval(t); };
  }, []);
  // Porcentaje aproximado: tiempo transcurrido ÷ duración estimada (nunca pasa de 97 % hasta que termina de verdad)
  useEffect(() => {
    if (!mant) return;
    const calc = () => {
      const b = base.current; if (!b) return;
      const total = (mant.estimadoMin || 10) * (mant.unidadMs || 60_000);
      setPct(Math.max(1, Math.min(97, Math.round(((b.ms + Date.now() - b.en) / total) * 100))));
    };
    calc(); const t = setInterval(calc, 1000);
    return () => clearInterval(t);
  }, [mant]);
  if (pathname.startsWith('/admin')) return null;
  if (!mant && !iniciando) return null;
  return (
    <div className="pa-pantalla" role="alertdialog" aria-live="assertive" aria-label="El turnero se está actualizando">
      {/* Si el servidor está reiniciando, el logo puede no cargar: se oculta y queda el texto */}
      <img className="pa-logo" src="/logo-ganagana.png" alt="GanaGana" width="1024" height="410" onError={e => { e.currentTarget.style.display = 'none'; }} />
      <div className="pa-balotas" aria-hidden="true">{[1, 2, 3, 4, 5].map(i => <span key={i} style={{ animationDelay: `${(i - 1) * 0.15}s` }}>{i}</span>)}</div>
      <p className="pa-titulo">{mant ? <>Estamos actualizando tu turnero <b>{pct}%</b></> : <>Preparando la versión nueva…</>}</p>
      <div className={`pa-barra ${mant ? '' : 'pa-barra--sin-fin'}`} aria-hidden="true"><i style={mant ? { width: `${pct}%` } : undefined} /></div>
      <p className="pa-texto">No apagues ni cierres esta pantalla.</p>
      {mant?.mensaje && <p className="pa-texto pa-mensaje">{mant.mensaje}</p>}
      <p className="pa-pie">¡Ya casi! El turnero vuelve solo en unos minutos y no se pierde ningún turno.</p>
    </div>
  );
}
