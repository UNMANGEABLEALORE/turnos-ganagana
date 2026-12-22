/** models/cajas.ts — Cuántas cajas puede haber y cómo se colorean (los colores se repiten cada 4). */
export const MAX_CAJAS = 20;   // igual que en el servidor (configuracion.model.js)

/** [1, 2, …, n] */
export const listaCajas = (n: number): number[] => Array.from({ length: Math.max(0, n) }, (_, i) => i + 1);

const CICLO = ['sky', 'mint', 'lavender', 'peach'] as const;
const HEX = ['#A8D5E2', '#B5EAD7', '#C9C0E8', '#FFDAB9'];

/** Nombre de color (clase CSS btn-*, caja-bg-*) de una caja. */
export const colorCaja = (n: number): string => CICLO[(n - 1) % 4] ?? 'sky';
/** Color hexadecimal de la caja (pantalla pública). */
export const hexCaja = (n: number): string => HEX[(n - 1) % 4] ?? HEX[0];
// Tema vivo GanaGana (solo pantalla pública y cajas; el panel admin NO lo usa):
//   Caja 1 verde · Caja 2 amarillo · Caja 3 turquesa · Caja 4 lima (se repiten cada 4)
const HEX_VIVO   = ['#00A14B', '#FFD60A', '#00968A', '#7DC242'];
const TEXTO_VIVO = ['#FFFFFF', '#0B3B28', '#FFFFFF', '#0B3B28'];   // texto legible sobre cada color
/** Color vivo de la caja (pantalla pública). */
export const hexCajaVivo = (n: number): string => HEX_VIVO[(n - 1) % 4] ?? HEX_VIVO[0];
/** Color del texto encima del color vivo de la caja. */
export const textoCajaVivo = (n: number): string => TEXTO_VIVO[(n - 1) % 4] ?? TEXTO_VIVO[0];

/** 1–4: variante de color de la tarjeta del panel (gg-1 … gg-4). */
export const colorGG = (n: number): number => ((n - 1) % 4) + 1;
