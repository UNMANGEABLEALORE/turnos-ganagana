/**
 * controllers/efectos.ts — Efectos livianos (cajas, pantalla pública, inicio y reportes).
 *
 *  · Onda al hacer clic en un botón (ripple): solo trabaja en el momento del clic.
 *  · letras(): divide un texto para animar cada letra una sola vez.
 *
 * Modo liviano (para computadores viejos): no hay efectos que sigan al mouse ni animaciones en bucle.
 * El panel administrativo no usa estas zonas. Con "reducir movimiento" no hay ondas.
 */
const ZONAS = '.tema-vivo, .anim-inicio, .rp-pagina';

let instalado = false;

export function instalarEfectos(): void {
  if (instalado || typeof window === 'undefined') return;
  instalado = true;
  const reducido = window.matchMedia?.('(prefers-reduced-motion: reduce)');

  document.addEventListener('pointerdown', e => {
    if (reducido?.matches || document.documentElement.classList.contains('sin-animaciones')) return;
    const boton = (e.target as HTMLElement | null)?.closest?.('button, .btn') as HTMLElement | null;
    if (!boton || !boton.closest(ZONAS) || (boton as HTMLButtonElement).disabled) return;
    const r = boton.getBoundingClientRect();
    const d = Math.max(r.width, r.height) * 2;
    const onda = document.createElement('span');
    onda.className = 'gv-ripple';
    onda.style.width = onda.style.height = `${d}px`;
    onda.style.left = `${e.clientX - r.left - d / 2}px`;
    onda.style.top  = `${e.clientY - r.top - d / 2}px`;
    boton.classList.add('gv-ripple-host');
    boton.appendChild(onda);
    setTimeout(() => onda.remove(), 650);
  }, { passive: true });
}

/** Divide un texto en letras animables (cada una con su retraso --i). */
export function letras(texto: string): { ch: string; i: number }[] {
  return [...texto].map((ch, i) => ({ ch, i }));
}
