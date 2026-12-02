/**
 * Misma regla que client/src/models/formato.ts:
 *   contador 0 → A00 … 99 → A99, 100 → B00 … 499 → E99, 500 → A00 (vuelve a empezar).
 * Solo se usan las letras A, B, C, D y E.
 */
const LETRAS = 'ABCDE';
const CICLO  = LETRAS.length * 100;          // 500 turnos por vuelta

function formatTurno(n) {
  const num = parseInt(n, 10);
  if (!Number.isFinite(num) || num < 0) return '---';
  const letra = LETRAS[Math.floor(num / 100) % LETRAS.length];
  return letra + String(num % 100).padStart(2, '0');
}
/** "C23" → 223 (letra × 100 + número). Devuelve null si no es una letra A–E seguida de dos dígitos. */
function parseTurno(texto) {
  const m = /^([A-Ea-e])(\d{2})$/.exec(String(texto ?? '').trim());
  return m ? LETRAS.indexOf(m[1].toUpperCase()) * 100 + Number(m[2]) : null;
}
module.exports = { formatTurno, parseTurno, LETRAS, CICLO };
