import React, { useRef } from 'react';
/**
 * PIN de 4 números en 4 casillas: avanza solo al escribir, retrocede con borrar y acepta pegar los 4 números.
 * `masked`: muestra puntos (al entrar). En el registro se ve el número para no equivocarse al crearlo.
 * Las casillas tienen id `${id}-0` … `${id}-3`.
 * NO son campos de tipo contraseña (los puntos se dibujan con CSS): así Edge/Chrome/Opera no guardan el PIN ni lo rellenan
 * solos al volver a la pantalla de acceso (antes, tras pulsar Salir, el navegador lo rellenaba y la asesora entraba sin querer).
 * `onCompletar` se llama solo cuando la persona TECLEA el 4.º número (no al pegar ni cuando el navegador rellena).
 */
export default function PinInput({ id, value, onChange, onCompletar, masked = false, disabled = false, autoFocus = false, etiqueta }: {
  id: string; value: string; onChange: (v: string) => void; onCompletar?: (v: string) => void; masked?: boolean; disabled?: boolean; autoFocus?: boolean; etiqueta: string;
}) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const foco = (i: number) => setTimeout(() => refs.current[Math.max(0, Math.min(3, i))]?.focus(), 0);
  function cambiar(i: number, raw: string) {
    let d = raw.replace(/\D/g, '');
    if (!d) return;
    if (d.length === 2 && i < value.length) d = d.slice(-1);        // se escribió sobre una casilla que ya tenía número
    const nuevo = (value.slice(0, i) + d).slice(0, 4);
    onChange(nuevo); foco(nuevo.length);
    if (d.length === 1 && nuevo.length === 4) onCompletar?.(nuevo);   // solo si se tecleó el último número a mano
  }
  function tecla(i: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace') {
      e.preventDefault();
      const corte = i < value.length ? i : Math.max(0, value.length - 1);
      onChange(value.slice(0, corte)); foco(corte);
    } else if (e.key === 'ArrowLeft') { e.preventDefault(); foco(i - 1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); foco(i + 1); }
  }
  function pegar(e: React.ClipboardEvent) {
    const d = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 4);
    if (!d) return;
    e.preventDefault(); onChange(d); foco(d.length);
  }
  return (
    <div className="pin-fila" role="group" aria-label={etiqueta}>
      {[0, 1, 2, 3].map(i => (
        <input key={i} id={`${id}-${i}`} ref={el => { refs.current[i] = el; }} className={`pin-caja${masked ? ' pin-caja--oculto' : ''}`}
          type="text" inputMode="numeric" autoComplete="off" data-lpignore="true" data-1p-ignore="true" data-form-type="other" disabled={disabled} autoFocus={autoFocus && i === 0}
          value={value[i] ?? ''} aria-label={`${etiqueta}, número ${i + 1}`}
          onChange={e => cambiar(i, e.target.value)} onKeyDown={e => tecla(i, e)} onPaste={pegar} onFocus={e => e.target.select()} />
      ))}
    </div>
  );
}
