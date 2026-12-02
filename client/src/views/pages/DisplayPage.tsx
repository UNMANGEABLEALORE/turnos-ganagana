import React, { useEffect, useRef, useState } from 'react';
import { useSocket } from '../../controllers/useSocket';
import { formatTurno, formatoHora12 } from '../../models/formato';
import { encolarLlamado, cancelarLlamado, alIniciarSerie, infoVoz, listarVoces, elegirVozManual, avisarSiSeBloquea } from '../../controllers/voz';
import type { TurnoLlamado } from '../../models/types';
import { hexCajaVivo, textoCajaVivo } from '../../models/cajas';
import { letras } from '../../controllers/efectos';
import './DisplayPage.css';
import '../styles/tema-vivo.css';   // tema vivo GanaGana (solo cajas y pantalla pública)
import '../styles/animaciones.css';  // animaciones extra (burbujas, confeti, ondas…)

export default function DisplayPage() {
  // Cada turno que llega se pone en la fila de anuncios (aunque lleguen dos seguidos). Lo que ya estaba en pantalla al abrir NO se anuncia.
  const { connected, estado, config } = useSocket({
    tipo: 'pantalla',
    alNuevoTurno: t => { if (activadoRef.current) anunciar(t); },
    alTurnoDevuelto: t => cancelarLlamado(t.turno, t.caja)      // la asesora se equivocó: deja de anunciarse
  });

  // Audio
  const audioCtx   = useRef<AudioContext | null>(null);
  const [activado, setActivado] = useState(false);
  const activadoRef = useRef(false);            // la voz solo puede sonar después del clic en "Activar pantalla"
  const [vozBloqueada, setVozBloqueada] = useState(false);
  const silencioRef = useRef(false);
  const [silencio, setSilencio] = useState(false);
  const volumenRef = useRef(1);

  // Animación
  const [animKey, setAnimKey] = useState(0);
  const ultimoIdRef = useRef<string | null>(null);

  // Estado de pantalla
  const ultimos  = estado?.ultimos || [];
  const actual   = ultimos[0] || null;                  // ACTUAL: el turno que se está atendiendo (último llamado)
  const pasado   = ultimos[1] || null;                  // ANTES: el turno llamado justo antes
  const futuro   = typeof estado?.contador === 'number' ? estado.contador : null;   // DESPUÉS: el próximo número que se llamará

  // Reloj
  const [hora, setHora] = useState('');
  useEffect(() => {
    const tick = () => {
      setHora(formatoHora12(new Date()));      // 5:54:09 PM (no hora militar)
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, []);

  // Sincronizar config de audio
  useEffect(() => {
    if (!config) return;
    volumenRef.current = config.volumen ?? 1;
    setSilencio(config.silencio ?? false);
    silencioRef.current = config.silencio ?? false;
  }, [config]);

  useEffect(() => { avisarSiSeBloquea(() => setVozBloqueada(true)); return () => avisarSiSeBloquea(null); }, []);

  // /pantalla?auto=1 → se activa sola (la abre scripts/abrir-pantalla.bat en modo kiosko con permiso de sonido).
  // Si el navegador aun así bloquea la voz, aparece el botón rojo para activarla con un toque.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('auto') === '1') activar();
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
      playDing();
      return new Promise<void>(r => setTimeout(r, 1000));
    });
    return () => alIniciarSerie(null);
  }, []);

  // Pone el turno en la fila de voz: "Turno A diez. Diríjase a la caja número uno." (máximo 2 veces cada uno)
  function anunciar(t: TurnoLlamado) {
    if (silencioRef.current) return;
    encolarLlamado(t.turno, t.caja, 2);
  }

  const [vozTxt, setVozTxt] = useState({ ok: true, texto: '' });
  const [sinVoz, setSinVoz] = useState(false);
  const [voces, setVoces] = useState<string[]>([]);
  const [vozSel, setVozSel] = useState<string>(localStorage.getItem('gg_voz_latam') || '');
  useEffect(() => {
    if (!activado) return;
    const refrescar = () => { setVozTxt(infoVoz()); setVoces(listarVoces().map(v => v.name)); };
    refrescar();
    const t = setInterval(refrescar, 2000);     // las voces cargan de forma asíncrona
    // Smart TV: muchos navegadores de televisor no traen voces. Si a los 6 s no hay ninguna, se avisa en pantalla.
    const aviso = setTimeout(() => {
      const sinSoporte = !('speechSynthesis' in window) || window.speechSynthesis.getVoices().length === 0;
      setSinVoz(sinSoporte);
    }, 6000);
    return () => { clearInterval(t); clearTimeout(aviso); };
  }, [activado]);

  function activar() {
    activadoRef.current = true;
    setVozBloqueada(false);
    // Desbloquea la síntesis de voz con un gesto del usuario
    if ('speechSynthesis' in window) {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      window.speechSynthesis.speak(u);
    }
    audioCtx.current = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    setActivado(true);
  }

  // Campanilla fuerte: 3 notas repetidas 2 veces, onda triangular (más presencia que
  // la senoidal), ganancia amplificada y compresor para subir volumen sin distorsionar.
  function playDing() {
    if (!audioCtx.current || silencioRef.current) return;
    const vol = Math.max(0, Math.min(1, volumenRef.current));
    const ctx = audioCtx.current;
    if (ctx.state === 'suspended') ctx.resume();
    const t0 = ctx.currentTime;

    const master = ctx.createGain();
    master.gain.value = vol * 3.2;               // hasta 3.2× al 100 %
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.knee.value = 12; comp.ratio.value = 6;
    comp.attack.value = 0.003;  comp.release.value = 0.2;
    master.connect(comp); comp.connect(ctx.destination);

    const notas = [880, 1100, 1320];
    [0].forEach(repeticion => {
      notas.forEach((freq, i) => {
        const ini = t0 + repeticion + i * 0.22;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, ini);
        g.gain.exponentialRampToValueAtTime(0.9, ini + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, ini + 0.7);
        g.connect(master);
        ([['triangle', freq], ['sine', freq * 2]] as [OscillatorType, number][]).forEach(([tipo, f]) => {
          const o = ctx.createOscillator();
          o.type = tipo; o.frequency.value = f;
          o.connect(g); o.start(ini); o.stop(ini + 0.75);
        });
      });
    });
  }

  if (!activado) {
    return (
      <div className="dp-overlay tema-vivo">
        <div className="dp-activate-box">
          <img className="dp-activate-logo dp-logo-gg" src="/logo-ganagana.png" alt="GanaGana" width="1024" height="410" />
          <h1>Sistema de Turnos</h1>
          <p>{config?.establecimiento || 'GanaGana'}</p>
          <button className="dp-activate-btn" onClick={activar}>
            ▶ Activar pantalla
          </button>
          <span className="dp-activate-hint">
            Haz clic para habilitar la voz que llama los turnos
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="dp-screen tema-vivo">
      {/* Burbujas decorativas de fondo */}
      <div className="gv-aurora" aria-hidden="true"><b /><b /><b /></div>
      <div className="gv-burbujas" aria-hidden="true"><i /><i /><i /><i /><i /><i /><i /><i /></div>
      {sinVoz && (
        <div className="dp-voz-bloqueada dp-sin-voz" role="status">
          🔈 El navegador de este televisor no tiene voz: los turnos se anunciarán solo con la campanilla y en pantalla.
        </div>
      )}
      {vozBloqueada && (
        <button className="dp-voz-bloqueada" onClick={() => { activar(); anunciar({ turno: actual?.turno ?? 22, caja: actual?.caja ?? 2 }); }}>
          🔇 El navegador bloqueó la voz. Toca aquí para volver a activarla
        </button>
      )}
      {/* Aviso visual para personas con dificultad auditiva: parpadea cada vez que se llama un turno */}
      {animKey > 0 && <div key={`flash-${animKey}`} className="dp-llamada-flash" aria-hidden="true" />}
      {/* Gran entrada a pantalla completa con cada turno nuevo (dura 2,6 s y desaparece sola) */}
      {animKey > 1 && actual && (
        <div key={`take-${animKey}`} className="gv-takeover" aria-hidden="true">
          <div className="gv-take-rayos" />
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
          <span className="dp-clock">
            {hora.split(':').map((p, i) => <React.Fragment key={i}>{i > 0 && <span className="gv-dos-puntos">:</span>}{p}</React.Fragment>)}
          </span>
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
              <span className="gv-onda" aria-hidden="true" /><span className="gv-onda" aria-hidden="true" />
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


