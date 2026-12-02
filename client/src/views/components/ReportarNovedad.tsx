import React, { useEffect, useRef, useState } from 'react';
import { formatTurno } from '../../models/formato';

const MAX = 500;
// Atajos: la asesora toca uno y se escribe solo (puede editarlo)
const SUGERENCIAS = [
  'El usuario no se presentó.',
  'El usuario tiene un inconveniente con sus documentos.',
  'Se presentó un error durante la atención.',
  'El turno necesita revisión administrativa.',
  'Se presentó una situación que impide continuar con la atención.'
];

/**
 * Ventana "Reportar novedad" de la caja. Turno y caja vienen de la sesión (no se pueden editar).
 * Enviar: botón (o Ctrl+Enter). Cancelar: botón o Esc.
 */
export default function ReportarNovedad({ caja, turno, onEnviar, onCerrar }: {
  caja: number; turno: number;
  onEnviar: (descripcion: string) => Promise<void>;
  onCerrar: () => void;
}) {
  const [texto, setTexto]     = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError]     = useState('');
  const area = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { area.current?.focus(); }, []);

  async function enviar() {
    if (enviando) return;                                  // evita doble envío
    const t = texto.trim();
    if (t.length < 5) { setError('Describe qué sucedió (mínimo 5 caracteres).'); return; }
    setEnviando(true); setError('');
    try { await onEnviar(t); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo enviar el reporte.'); setEnviando(false); }
  }

  function onKey(e: React.KeyboardEvent) {
    if (e.key === 'Escape' && !enviando) { e.preventDefault(); onCerrar(); }
    if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); enviar(); }
    e.stopPropagation();                                   // F8/F9 no actúan mientras se escribe
  }

  return (
    <div className="caja-bloqueo" role="dialog" aria-modal="true" aria-labelledby="nov-titulo" onKeyDown={onKey}>
      <div className="caja-bloqueo-box nov-box">
        <div className="caja-bloqueo-icono">📝</div>
        <h2 id="nov-titulo">Reportar novedad</h2>

        <div className="nov-datos">
          <div><span>Turno</span><strong>{formatTurno(turno)}</strong></div>
          <div><span>Caja</span><strong>{caja}</strong></div>
        </div>

        <label className="nov-label" htmlFor="nov-texto">¿Qué sucedió?</label>
        <textarea id="nov-texto" ref={area} className="nov-texto" value={texto} maxLength={MAX} rows={4}
          placeholder="Describe la novedad con claridad…" disabled={enviando}
          onChange={e => { setTexto(e.target.value); setError(''); }} />
        <div className="nov-contador">{texto.length}/{MAX}</div>

        <div className="nov-sugerencias" aria-label="Sugerencias">
          {SUGERENCIAS.map(s => (
            <button key={s} type="button" className="nov-chip" disabled={enviando} onClick={() => { setTexto(s); setError(''); area.current?.focus(); }}>{s}</button>
          ))}
        </div>

        {error && <div className="caja-error" role="alert">⚠️ {error}</div>}

        <div className="caja-bloqueo-btns">
          <button className={`btn btn-sky ${enviando ? 'btn--cargando' : ''}`} onClick={enviar} disabled={enviando}>
            {enviando ? '⏳ Enviando…' : '📨 Enviar reporte'}
          </button>
          <button className="btn btn-peach" onClick={onCerrar} disabled={enviando}>Cancelar (Esc)</button>
        </div>
      </div>
    </div>
  );
}
