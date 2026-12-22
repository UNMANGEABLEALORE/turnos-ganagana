import React, { useEffect, useRef, useState } from 'react';
import { useSocket } from '../../controllers/useSocket';
import { formatTurno, formatoHora12 } from '../../models/formato';
import { encolarLlamado, cancelarLlamado, alIniciarSerie, avisarSiSeBloquea, esperarVoces, hayVozLatina, alCambiarVoces } from '../../controllers/voz';
import type { TurnoLlamado } from '../../models/types';
import { hexCajaVivo, textoCajaVivo } from '../../models/cajas';
import { tocarSonido } from '../../controllers/sonidos';
import { letras } from '../../controllers/efectos';
import './DisplayPage.css';
import '../styles/tema-vivo.css'; // tema vivo GanaGana (solo cajas y pantalla pública)
import '../styles/animaciones.css'; // animaciones extra (burbujas, confeti, ondas…)

/** Reloj en su propio componente: cada segundo se redibuja SOLO la hora, no toda la pantalla (clave en equipos lentos). */
function Reloj() {
  const [hora, setHora] = useState(() => formatoHora12(new Date()));   // 5:54:09 PM (no hora militar)
  useEffect(() => {
    const t = setInterval(() => setHora(formatoHora12(new Date())), 1000);
    return () => clearInterval(t);
  }, []);
  return <span className="dp-clock">{hora}</span>;
}

const horaDoce = (s: string) => { const [h, m] = s.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'a. m.' : 'p. m.'}`; };
/** Segunda TV de la misma sala: /pantalla?voz=no → se ve igual, pero NO habla ni suena la campanilla (así no hay eco). */
const SOLO_PANTALLA = typeof window !== 'undefined' && /^(no|0|false)$/i.test(new URLSearchParams(window.location.search).get('voz') || '');
export default function DisplayPage() {
  // Cada turno que llega se pone en la fila de anuncios (aunque lleguen dos seguidos). Lo que ya estaba en pantalla al abrir NO se anuncia.
  const { connected, estado, config } = useSocket({
    tipo: 'pantalla', vozTV: !SOLO_PANTALLA,
    alNuevoTurno: t => { if (activadoRef.current) anunciar(t); },
    alTurnoDevuelto: t => cancelarLlamado(t.turno, t.caja),     // la asesora se equivocó: deja de anunciarse
    alTurnoRepetido: t => {                                      // "Volver a llamar": se anuncia otra vez el mismo turno
      if (!activadoRef.current) return;
      anunciar(t);
      // El aviso grande solo si ese turno es el que está en pantalla (si no, mostraría uno equivocado)
      if (actualRef.current && actualRef.current.turno === t.turno && actualRef.current.caja === t.caja) setAnimKey(k => k + 1);
    }
  });

  // Audio
  const audioCtx   = useRef<AudioContext | null>(null);
  // La pantalla arranca SOLA (sin botón). Si el navegador bloquea el sonido, se desbloquea con el primer toque/tecla.
  const [activado, setActivado] = useState(true);
  const activadoRef = useRef(true);
  const [vozBloqueada, setVozBloqueada] = useState(false);
  const vozBloqueadaRef = useRef(false);
  useEffect(() => { vozBloqueadaRef.current = vozBloqueada; }, [vozBloqueada]);
  const silencioRef = useRef(false);
  const [silencio, setSilencio] = useState(false);
  const volumenRef = useRef(1);
  const sonidoRef = useRef('dingdong');   // el que eligió el administrador

  // Animación
  const [animKey, setAnimKey] = useState(0);
  const actualRef = useRef<{ turno: number; caja: number } | null>(null);   // el turno en pantalla (lo lee el aviso de "volver a llamar")
  const ultimoIdRef = useRef<string | null>(null);

  // Estado de pantalla
  const ultimos  = estado?.ultimos || [];
  const actual   = ultimos[0] || null;                  // ACTUAL: el turno que se está atendiendo (último llamado)
  actualRef.current = actual;
  const pasado   = ultimos[1] || null;                  // ANTES: el turno llamado justo antes
  const futuro   = typeof estado?.contador === 'number' ? estado.contador : null;   // DESPUÉS: el próximo número que se llamará


  // Sincronizar config de audio
  useEffect(() => {
    if (!config) return;
    volumenRef.current = config.volumen ?? 1;
    setSilencio(config.silencio ?? false);
    silencioRef.current = (config.silencio ?? false) || SOLO_PANTALLA;
    sonidoRef.current = config.sonido || 'dingdong';
  }, [config]);

  useEffect(() => { avisarSiSeBloquea(() => setVozBloqueada(true)); return () => avisarSiSeBloquea(null); }, []);

  // Al abrir: intenta activar la voz sin que nadie toque nada (funciona con el acceso directo de la TV,
  // que abre Edge con permiso de sonido). Si el navegador la bloquea, el PRIMER clic, toque o tecla —también
  // del control remoto— la activa sola; mientras tanto se ve un aviso pequeño.
  useEffect(() => {
    activar();
    const alTocar = () => {
      if (audioCtx.current?.state !== 'running' || vozBloqueadaRef.current) activar();
    };
    const eventos = ['pointerdown', 'keydown', 'touchstart'] as const;
    eventos.forEach(ev => window.addEventListener(ev, alTocar, { passive: true }));
    return () => eventos.forEach(ev => window.removeEventListener(ev, alTocar));
  }, []);

  // Animación y parpadeo cuando cambia el turno en pantalla
  useEffect(() => {
    if (!actual) return;
    const id = `${actual.turno}-${actual.caja}`;
    if (id !== ultimoIdRef.current) { ultimoIdRef.current = id; setAnimKey(k => k + 1); }
  }, [actual]);

  // La campanilla suena UNA vez al empezar una serie de anuncios; luego la voz dice cada turno en orden
  useEffect(() => {
    alIniciarSerie(() => {
      if (silencioRef.current) return;
      const ms = playDing();
      return new Promise<void>(r => setTimeout(r, ms ? ms + 150 : 0));   // la voz empieza cuando el sonido termina
    });
    return () => alIniciarSerie(null);
  }, []);

  // Pone el turno en la fila de voz: "Turno A diez. Diríjase a la caja número uno." (máximo 2 veces cada uno)
  function anunciar(t: TurnoLlamado) {
    if (silencioRef.current) return;
    encolarLlamado(t.turno, t.caja, 2);
  }

  const [sinVoz, setSinVoz] = useState(false);
  // Chrome y Opera usan las voces de Windows: si el equipo solo tiene voces de España, se avisa cómo poner la latina
  const [soloEspana, setSoloEspana] = useState(false);
  useEffect(() => {
    let vivo = true;
    const revisar = () => esperarVoces(4000).then(v => { if (vivo) setSoloEspana(v.length > 0 && !hayVozLatina()); });
    revisar(); alCambiarVoces(revisar);
    return () => { vivo = false; alCambiarVoces(null); };
  }, []);
  // Ese aviso sale como máximo 30 s al día (recargar la TV no lo reinicia: se guarda cuándo apareció hoy)
  const [avisoEspanaHoy, setAvisoEspanaHoy] = useState(false);
  useEffect(() => {
    if (!soloEspana) { setAvisoEspanaHoy(false); return; }
    const CLAVE = 'gg_aviso_voces_espana', hoy = new Date().toLocaleDateString('sv'), ahora = Date.now();
    let desde = ahora;
    try {
      const g = JSON.parse(localStorage.getItem(CLAVE) || 'null');
      if (g?.dia === hoy && typeof g.desde === 'number') desde = g.desde;
      else localStorage.setItem(CLAVE, JSON.stringify({ dia: hoy, desde }));
    } catch { /* sin almacenamiento: se muestra 30 s desde que abrió la TV */ }
    const resta = 30_000 - (ahora - desde);
    if (resta <= 0) { setAvisoEspanaHoy(false); return; }
    setAvisoEspanaHoy(true);
    const t = setTimeout(() => setAvisoEspanaHoy(false), resta);
    return () => clearTimeout(t);
  }, [soloEspana]);
  useEffect(() => {
    if (!activado) return;
    // Smart TV: muchos navegadores de televisor no traen voces. Si a los 6 s no hay ninguna, se avisa en pantalla.
    const aviso = setTimeout(() => {
      const sinSoporte = !('speechSynthesis' in window) || window.speechSynthesis.getVoices().length === 0;
      setSinVoz(sinSoporte);
    }, 6000);
    return () => clearTimeout(aviso);
  }, [activado]);

  /** Activa la voz y la campanilla. Se llama sola al abrir y otra vez con el primer toque si el navegador la bloqueó. */
  function activar() {
    activadoRef.current = true;
    setActivado(true);
    let bloqueada = false;
    // Frase silenciosa: si el navegador no deja hablar sin un toque, responde "not-allowed"
    if ('speechSynthesis' in window) {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      u.onerror = e => { if (e.error === 'not-allowed') setVozBloqueada(true); };
      window.speechSynthesis.speak(u);
    }
    // Un solo AudioContext para la campanilla; si nació "suspendido", el navegador está bloqueando el sonido
    try {
      if (!audioCtx.current) {
        audioCtx.current = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      }
      const ctx = audioCtx.current;
      if (ctx.state === 'suspended') {
        bloqueada = true;
        ctx.resume().then(() => { if (ctx.state === 'running') setVozBloqueada(false); }).catch(() => {});
      }
    } catch { /* equipo sin audio: la pantalla sigue funcionando */ }
    setVozBloqueada(bloqueada);
  }

  /** Sonido de aviso elegido en el panel (ding-dong, tres tonos, campana…). Devuelve cuánto dura (ms). */
  function playDing(): number {
    if (!audioCtx.current || silencioRef.current) return 0;
    const ctx = audioCtx.current;
    if (ctx.state === 'suspended') ctx.resume();
    return tocarSonido(ctx, sonidoRef.current, Math.max(0, Math.min(1, volumenRef.current)));
  }

  return (
    <div className="dp-screen tema-vivo">
      {config?.servicio?.abierto === false && (
        <div className="dp-fuera" role="status">
          <div className="dp-fuera-icono">🌙</div>
          <h1>Fuera de servicio</h1>
          <p>Atendemos de {horaDoce(config.servicio.inicio)} a {horaDoce(config.servicio.fin)}</p>
        </div>
      )}
      {SOLO_PANTALLA && <div className="dp-solo-pantalla" title="Esta TV no habla: la voz sale por la otra TV (sin eco)">🔇 solo pantalla</div>}
      <div className="dp-avisos">
      {sinVoz && !SOLO_PANTALLA && (
        <div className="dp-voz-bloqueada dp-sin-voz" role="status">
          🔈 El navegador de este televisor no tiene voz: los turnos se anunciarán solo con la campanilla y en pantalla.
        </div>
      )}
      {soloEspana && avisoEspanaHoy && !sinVoz && !SOLO_PANTALLA && (
        <div className="dp-voz-bloqueada dp-sin-voz" role="status">
          🗣 Este equipo solo tiene voces de España. Para voz latina: usa <strong>Microsoft Edge</strong>, o instala en Windows la voz <strong>Español (México)</strong> (Configuración → Hora e idioma → Voz).
        </div>
      )}
      {vozBloqueada && !SOLO_PANTALLA && (
        <button className="dp-voz-bloqueada" onClick={activar} title="Una sola vez: o se abre la TV con herramientas/pantalla-tv.bat y no vuelve a salir">
          🔇 El navegador bloqueó la voz. Para que hable sola, abre esta TV con <strong>herramientas/pantalla-tv.bat</strong> (o toca la pantalla una vez).
        </button>
      )}
      </div>
      {/* Aviso visual para personas con dificultad auditiva: parpadea cada vez que se llama un turno */}
      {animKey > 0 && <div key={`flash-${animKey}`} className="dp-llamada-flash" aria-hidden="true" />}
      {/* Gran entrada a pantalla completa con cada turno nuevo (dura 2,6 s y desaparece sola) */}
      {animKey > 1 && actual && (
        <div key={`take-${animKey}`} className="gv-takeover" aria-hidden="true">
          <div className="gv-take-contenido">
            <div className="gv-take-titulo">TURNO</div>
            <div className="gv-take-num">
              {letras(formatTurno(actual.turno)).map(l => <span key={l.i} style={{ '--i': l.i } as React.CSSProperties}>{l.ch}</span>)}
            </div>
            <div className="gv-take-caja" style={{ '--c': hexCajaVivo(actual.caja), '--t': textoCajaVivo(actual.caja) } as React.CSSProperties}>
              CAJA {actual.caja}
            </div>
          </div>
        </div>
      )}
      {/* ── Header ─────────────────────────────────────────────────── */}
      <header className="dp-header">
        <img className="dp-header-logo dp-logo-gg" src="/logo-ganagana.png" alt="GanaGana" width="1024" height="410" />
        <div className="dp-header-name">{config?.establecimiento || 'GanaGana'}</div>
        <div className="dp-header-right">
          <Reloj />
          <span className={`dp-conn ${connected ? 'dp-conn--on' : 'dp-conn--off'}`}>
            <span className="dp-conn-dot" />
            {connected ? 'En línea' : 'Sin conexión'}
          </span>
          {silencio && <span className="dp-muted">🔇</span>}
        </div>
      </header>

      {/* ── Cuerpo principal ───────────────────────────────────────── */}
      <main className="dp-main">

        {/* Turno actual — GRANDE */}
        <div className="dp-current-wrap">
          {/* Confeti cada vez que sale un turno nuevo */}
          {animKey > 0 && (
            <div key={`confeti-${animKey}`} className="gv-confeti gv-confeti--tv" aria-hidden="true">
              {Array.from({ length: 12 }, (_, i) => <i key={i} style={{ '--i': i } as React.CSSProperties} />)}
            </div>
          )}
          <p className="dp-label-top">ACTUAL</p>

          <div
            key={animKey}
            className={`dp-current-num ${actual ? '' : 'dp-current-num--vacio'}`}
          >
            {actual ? formatTurno(actual.turno) : '---'}
          </div>

          {actual ? (
            <div
              key={`pill-${animKey}`}
              className="dp-caja-pill"
              style={{ background: hexCajaVivo(actual.caja), color: textoCajaVivo(actual.caja) }}
            >
              DIRÍJASE A LA CAJA {actual.caja}
            </div>
          ) : (
            <div className="dp-caja-pill dp-caja-pill--empty">
              Esperando turno…
            </div>
          )}
        </div>

        {/* Panel lateral: FUTURO (próximo número a llamar) y PASADO (turno anterior) */}
        <div className="dp-side">
          <div className="dp-next-card dp-next-card--sig dp-card-futuro" key={`futuro-${futuro ?? 'x'}`}>
            <span className="dp-next-label">Después</span>
            <span className="dp-next-num gv-flip">
              {letras(futuro != null ? formatTurno(futuro) : '---').map(l => <span key={l.i} style={{ '--i': l.i } as React.CSSProperties}>{l.ch}</span>)}
            </span>
            <span className="dp-next-caja">Próximo en ser llamado</span>
          </div>

          <div className="dp-next-card dp-next-card--des dp-card-pasado" key={`pasado-${pasado?.turno}-${pasado?.caja}`}
            style={pasado ? { borderLeftColor: hexCajaVivo(pasado.caja) } : undefined}>
            <span className="dp-next-label">Antes</span>
            <span className="dp-next-num dp-next-num--small gv-flip">
              {letras(pasado ? formatTurno(pasado.turno) : '---').map(l => <span key={l.i} style={{ '--i': l.i } as React.CSSProperties}>{l.ch}</span>)}
            </span>
            {pasado && (
              <span className="dp-next-caja">Caja {pasado.caja}</span>
            )}
          </div>
        </div>
      </main>

      {/* ── Footer ─────────────────────────────────────────────────── */}
      <footer className="dp-footer">
        <span><span className="gv-punto-vivo" aria-hidden="true" />Por favor espere a ser llamado por su número</span>
        <span className="dp-footer-brand">{config?.establecimiento || 'Sistema de Turnos'}</span>
      </footer>
    </div>
  );
}


