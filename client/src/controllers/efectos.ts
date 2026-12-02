/**
 * controllers/efectos.ts — Efectos interactivos "pro" (solo cajas, pantalla pública, inicio y reportes).
 *
 *  · Onda al hacer clic en cualquier botón (ripple).
 *  · [data-tilt]       la tarjeta se inclina en 3D siguiendo el mouse y un brillo sigue al cursor.
 *  · [data-magnetico]  el elemento se acerca un poco al cursor (efecto imán).
 *
 * Usan las propiedades `rotate` / `translate` (no `transform`), así no chocan con las animaciones de CSS.
 * El panel administrativo NO tiene estas clases, así que no cambia. Con "reducir movimiento" se apagan.
 */
const ZONAS = '.tema-vivo, .anim-inicio, .rp-pagina';
const MAX_GRADOS = 9;

let instalado = false;

export function instalarEfectos(): void {
  if (instalado || typeof window === 'undefined') return;
  instalado = true;
  const reducido = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const sinMovimiento = () => !!reducido?.matches;

  // ── Onda al hacer clic ──
  document.addEventListener('pointerdown', e => {
    if (sinMovimiento()) return;
    const boton = (e.target as HTMLElement | null)?.closest?.('button, .btn, a.btn-gg-primary') as HTMLElement | null;
    if (!boton || !boton.closest(ZONAS) || (boton as HTMLButtonElement).disabled) return;
    const r = boton.getBoundingClientRect();
    const d = Math.max(r.width, r.height) * 2.2;
    const onda = document.createElement('span');
    onda.className = 'gv-ripple';
    onda.style.width = onda.style.height = `${d}px`;
    onda.style.left = `${e.clientX - r.left - d / 2}px`;
    onda.style.top  = `${e.clientY - r.top - d / 2}px`;
    boton.classList.add('gv-ripple-host');
    boton.appendChild(onda);
    onda.addEventListener('animationend', () => onda.remove(), { once: true });
    setTimeout(() => onda.remove(), 1200);
  }, { passive: true });

  // ── Inclinación 3D e imán ──
  let tiltActual: HTMLElement | null = null;
  let imanActual: HTMLElement | null = null;
  const soltarTilt = () => { if (tiltActual) { tiltActual.style.removeProperty('rotate'); tiltActual.classList.remove('gv-tilt-activo'); tiltActual = null; } };
  const soltarIman = () => { if (imanActual) { imanActual.style.removeProperty('translate'); imanActual = null; } };

  document.addEventListener('pointermove', e => {
    if (sinMovimiento() || e.pointerType === 'touch') return;
    const el = e.target as HTMLElement | null;

    const tilt = el?.closest?.('[data-tilt]') as HTMLElement | null;
    if (tilt !== tiltActual) soltarTilt();
    if (tilt) {
      const r = tilt.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;   // -0.5 … 0.5
      const ang = Math.min(1, Math.hypot(x, y) * 2) * MAX_GRADOS;
      tilt.style.rotate = ang > 0.2 ? `${-y} ${x} 0 ${ang.toFixed(2)}deg` : '';
      tilt.style.setProperty('--mx', `${((x + 0.5) * 100).toFixed(1)}%`);
      tilt.style.setProperty('--my', `${((y + 0.5) * 100).toFixed(1)}%`);
      tilt.classList.add('gv-tilt-activo');
      tiltActual = tilt;
    }

    const iman = el?.closest?.('[data-magnetico]') as HTMLElement | null;
    if (iman !== imanActual) soltarIman();
    if (iman && !(iman as HTMLButtonElement).disabled) {
      const r = iman.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      iman.style.translate = `${(dx * 0.12).toFixed(1)}px ${(dy * 0.25).toFixed(1)}px`;
      imanActual = iman;
    }
  }, { passive: true });

  document.addEventListener('pointerleave', () => { soltarTilt(); soltarIman(); });
  window.addEventListener('blur', () => { soltarTilt(); soltarIman(); });
}

/** Divide un texto en letras animables (cada una con su retraso --i). */
export function letras(texto: string): { ch: string; i: number }[] {
  return [...texto].map((ch, i) => ({ ch, i }));
}
