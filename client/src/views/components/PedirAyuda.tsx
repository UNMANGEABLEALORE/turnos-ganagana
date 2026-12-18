import React, { useEffect, useRef, useState } from 'react';
import { formatTurno } from '../../models/formato';
import type { CategoriaAyuda } from '../../models/types';
const MAX = 500;
/**
 * Ventana "Pedir ayuda" de la caja (reemplaza a "Reportar novedad"): UN solo paso.
 *  1. La asesora toca el tipo de ayuda.   2. Si quiere, cuenta qué pasa (en "Otro" es obligatorio).   3. Enviar.
 * Caja y turno vienen de la sesión (no se escriben). El aviso llega a Telegram de los administradores y queda registrado.
 * Enviar: botón o Ctrl+Enter. Cancelar: botón o Esc.
 */
export default function PedirAyuda({ caja, turno, categorias, onEnviar, onCerrar }: {
  caja: number; turno: number | null; categorias: CategoriaAyuda[];
  onEnviar: (categoriaId: string, texto: string) => Promise<void>;
  onCerrar: () => void;
}) {
  const [lista, setLista]     = useState<CategoriaAyuda[]>(categorias);
  const [cargandoLista, setCargandoLista] = useState(categorias.length === 0);
  const [categoria, setCategoria] = useState<CategoriaAyuda | null>(categorias.length === 1 ? categorias[0] : null);
  // Si la lista no llegó por el socket, se pide directo al servidor (así la ventana nunca queda sin opciones).
  useEffect(() => {
    if (categorias.length > 0) { setLista(categorias); setCargandoLista(false); return; }
    let vivo = true;
    fetch('/api/config').then(r => r.json()).then(c => {
      if (!vivo) return;
      const l: CategoriaAyuda[] = Array.isArray(c?.ayudaCategorias) ? c.ayudaCategorias : [];
      setLista(l); if (l.length === 1) setCategoria(l[0]);
    }).catch(() => {}).finally(() => { if (vivo) setCargandoLista(false); });
    return () => { vivo = false; };
  }, [categorias.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const [texto, setTexto]       = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError]       = useState('');
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (categoria) area.current?.focus(); }, [categoria]);

  async function enviar() {
    if (enviando) return;                                          // evita doble envío
    if (!categoria) { setError('Elige qué tipo de ayuda necesitas.'); return; }
    const t = texto.trim();
    if (categoria.exigeTexto && t.length < 5) { setError('Cuéntanos qué pasa (mínimo 5 caracteres).'); area.current?.focus(); return; }
    setEnviando(true); setError('');
    try { await onEnviar(categoria.id, t); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo enviar la ayuda.'); setEnviando(false); }
  }
  function onKey(e: React.KeyboardEvent) {
    if (e.key === 'Escape' && !enviando) { e.preventDefault(); onCerrar(); }
    if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); enviar(); }
    e.stopPropagation();                                           // F8/F9 no actúan mientras se escribe
  }
  return (
    <div className="caja-bloqueo" role="dialog" aria-modal="true" aria-labelledby="ay-titulo" onKeyDown={onKey}>
      <div className="caja-bloqueo-box nov-box">
        <div className="caja-bloqueo-icono">🆘</div>
        <h2 id="ay-titulo">Pedir ayuda</h2>
        <div className="nov-datos">
          <div><span>Caja</span><strong>{caja}</strong></div>
          <div><span>Turno</span><strong>{turno != null ? formatTurno(turno) : '—'}</strong></div>
        </div>
        <p className="nov-label" id="ay-tipo">¿Qué necesitas?</p>
        <div className="ayuda-cats" role="radiogroup" aria-labelledby="ay-tipo">
          {lista.length === 0 && <p className="ayuda-aviso">{cargandoLista ? 'Cargando opciones…' : 'No se pudieron cargar las opciones. Cierra esta ventana y vuelve a intentar.'}</p>}
          {lista.map(c => (
            <button key={c.id} type="button" role="radio" aria-checked={categoria?.id === c.id} disabled={enviando}
              className={`ayuda-cat ${categoria?.id === c.id ? 'ayuda-cat--sel' : ''}`}
              onClick={() => { setCategoria(c); setError(''); }}>
              <span className="ayuda-cat-nombre">{c.nombre}</span>
              {c.bloquea && <span className="ayuda-cat-tag">⛔ Detiene tu caja hasta que te ayuden</span>}
            </button>
          ))}
        </div>
        {categoria && (
          <>
            <label className="nov-label" htmlFor="ay-texto">{categoria.exigeTexto ? 'Cuéntanos qué pasa' : 'Si quieres, cuéntanos más (opcional)'}</label>
            <textarea id="ay-texto" ref={area} className="nov-texto" value={texto} maxLength={MAX} rows={3} disabled={enviando}
              placeholder="Escribe aquí…" onChange={e => { setTexto(e.target.value); setError(''); }} />
            <div className="nov-contador">{texto.length}/{MAX}</div>
            <p className="ayuda-aviso">🔒 No escribas cédulas ni datos personales del cliente.</p>
          </>
        )}
        {error && <div className="caja-error" role="alert">⚠ {error}</div>}
        <div className="caja-bloqueo-btns">
          <button className={`btn btn-sky ${enviando ? 'btn--cargando' : ''}`} onClick={enviar} disabled={enviando || !categoria}>
            {enviando ? '⏳ Enviando…' : '🆘 Enviar ayuda'}
          </button>
          <button className="btn btn-peach" onClick={onCerrar} disabled={enviando}>Cancelar (Esc)</button>
        </div>
      </div>
    </div>
  );
}
