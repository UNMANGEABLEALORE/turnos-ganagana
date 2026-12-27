import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import socket from '../../controllers/socket';
import type { ConfigSistema } from '../../models/types';
import './PantallaActualizacion.css';
type Mant = NonNullable<ConfigSistema['mantenimiento']>;
/** Frases que van rotando abajo mientras se actualiza (cada ~4 s) */
const FRASES = [
  '🍀 Tus turnos están a salvo: no se pierde ninguno.',
  '☕ Tómate un cafecito, que ya volvemos.',
  '🚀 Estamos dejando el turnero mejor que nunca.',
  '😊 ¡Gracias por la paciencia! GanaGana siempre contigo.',
  '✨ En un momento vuelves a llamar turnos.'
];
/** Balotas que suben flotando por el fondo: posición, tamaño y velocidad fijas (no al azar, así no parpadea al redibujar) */
const FLOTANTES = [
  { n: 7, x: 6, s: 2.6, d: 14, r: 0 }, { n: 3, x: 16, s: 1.8, d: 18, r: 5 }, { n: 12, x: 27, s: 3.2, d: 16, r: 2 },
  { n: 5, x: 40, s: 2.0, d: 20, r: 9 }, { n: 9, x: 54, s: 2.8, d: 15, r: 4 }, { n: 1, x: 66, s: 1.9, d: 19, r: 11 },
  { n: 8, x: 77, s: 3.0, d: 17, r: 1 }, { n: 4, x: 88, s: 2.2, d: 21, r: 7 }, { n: 10, x: 95, s: 1.7, d: 16, r: 13 }
];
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
  const [frase, setFrase] = useState(0);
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
  const visible = !!mant || iniciando;
  useEffect(() => {
    if (!visible) return;
    const t = setInterval(() => setFrase(i => (i + 1) % FRASES.length), 4000);
    return () => clearInterval(t);
  }, [visible]);
  if (pathname.startsWith('/admin')) return null;
  if (!mant && !iniciando) return null;
  return (
    <div className="pa-pantalla" role="alertdialog" aria-live="assertive" aria-label="El turnero se está actualizando">
      <div className="pa-fondo" aria-hidden="true">
        {FLOTANTES.map((b, i) => <span key={i} style={{ left: `${b.x}%`, width: `${b.s}rem`, animationDuration: `${b.d}s`, animationDelay: `-${b.r}s` }}>{b.n}</span>)}
      </div>
      {/* Si el servidor está reiniciando, el logo puede no cargar: se oculta y queda el texto */}
      <img className="pa-logo" src="/logo-ganagana.png" alt="GanaGana" width="1024" height="410" onError={e => { e.currentTarget.style.display = 'none'; }} />
      <div className="pa-balotas" aria-hidden="true">{[1, 2, 3, 4, 5].map(i => <span key={i} style={{ animationDelay: `${(i - 1) * 0.15}s` }}>{i}</span>)}</div>
      <p className="pa-titulo">{mant ? <>Estamos actualizando tu turnero <b>{pct}%</b></> : <>Preparando la versión nueva…</>}</p>
      <div className={`pa-barra ${mant ? '' : 'pa-barra--sin-fin'}`} aria-hidden="true"><i style={mant ? { width: `${pct}%` } : undefined} /></div>
      <p className="pa-texto">No apagues ni cierres esta pantalla.</p>
      {mant?.mensaje && <p className="pa-texto pa-mensaje">{mant.mensaje}</p>}
      <p className="pa-pie" key={frase}>{FRASES[frase]}</p>
    </div>
  );
}
