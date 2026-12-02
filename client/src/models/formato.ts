/**
 * Formato de turno: LETRA + 2 dígitos. Solo se usan las letras A, B, C, D y E.
 *   0  → A00 … 99 → A99, 100 → B00 … 499 → E99, 500 → A00 (vuelve a empezar)
 * El servidor guarda un contador entero; la letra se calcula aquí.
 * (La misma lógica está en server/utils/turno.js — las pruebas verifican que coincidan.)
 */
export const LETRAS_TURNO = 'ABCDE';

/** Letra del turno (A–E) a partir del contador. */
export function letraTurno(num: number): string {
  return LETRAS_TURNO[Math.floor(num / 100) % LETRAS_TURNO.length];
}

export function formatTurno(n: number | string | null | undefined): string {
  if (n == null || n === '') return '---';
  const num = parseInt(String(n), 10);
  if (!Number.isFinite(num) || num < 0) return '---';
  return letraTurno(num) + String(num % 100).padStart(2, '0');
}

/** Hora en formato de 12 horas con AM/PM: 17:54:09 → "5:54:09 PM"; 00:05:00 → "12:05:00 AM". */
export function formatoHora12(d: Date): string {
  const h = d.getHours();
  const hh = h % 12 || 12;
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss} ${h < 12 ? 'AM' : 'PM'}`;
}

/** "C23" → 223 (letra × 100 + número). null si no es una letra A–E seguida de dos dígitos. Igual que en el servidor. */
export function parseTurno(texto: string): number | null {
  const m = /^([A-Ea-e])(\d{2})$/.exec(String(texto ?? '').trim());
  return m ? LETRAS_TURNO.indexOf(m[1].toUpperCase()) * 100 + Number(m[2]) : null;
}
