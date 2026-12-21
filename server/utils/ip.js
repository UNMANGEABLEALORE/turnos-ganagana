/**
 * utils/ip.js — Direcciones IP permitidas (IPv4 exacta, rango CIDR como 190.1.2.0/24, o IPv6 exacta).
 * Funciones puras: no conocen Express ni la base de datos.
 */
function normalizar(ip) {
  let s = String(ip || '').trim().toLowerCase();
  if (s.startsWith('::ffff:')) s = s.slice(7);        // IPv4 dentro de IPv6
  if (s === '::1') s = '127.0.0.1';
  return s;
}
function aEntero(ip) {
  const p = String(ip).split('.');
  if (p.length !== 4 || p.some(x => !/^\d{1,3}$/.test(x) || +x > 255)) return null;
  return (((+p[0] << 24) >>> 0) + (+p[1] << 16) + (+p[2] << 8) + +p[3]) >>> 0;
}
/** ¿Es una entrada válida de la lista? ("190.1.2.3", "190.1.2.0/24", "2800:484::1") */
function entradaValida(entrada) {
  const e = normalizar(entrada);
  const [base, bits] = e.split('/');
  if (bits !== undefined) { const b = Number(bits); return aEntero(base) !== null && Number.isInteger(b) && b >= 8 && b <= 32; }
  return aEntero(e) !== null || (/^[0-9a-f:]+$/.test(e) && e.includes(':') && e.length <= 39);
}
function coincide(ip, entrada) {
  const i = normalizar(ip), e = normalizar(entrada);
  const [base, bits] = e.split('/');
  if (bits === undefined) return i === e;
  const a = aEntero(i), b = aEntero(base), n = Number(bits);
  if (a === null || b === null) return false;
  const mascara = n === 0 ? 0 : (0xFFFFFFFF << (32 - n)) >>> 0;
  return (a & mascara) === (b & mascara);
}
const permitida = (ip, lista) => (lista || []).some(e => coincide(ip, e));
/** IP del cliente según Express (con "trust proxy" = 1, la que agregó el proxy de Render: no se puede falsificar desde fuera). */
const ipDeReq = req => normalizar(req.ip || req.socket?.remoteAddress);
/** Lo mismo para un socket: se toma la última dirección de X-Forwarded-For (la del proxy de confianza), igual que Express. */
function ipDeSocket(socket) {
  const xff = String(socket.handshake?.headers?.['x-forwarded-for'] || '').split(',').map(s => s.trim()).filter(Boolean);
  return normalizar(xff.length ? xff[xff.length - 1] : socket.handshake?.address);
}
module.exports = { normalizar, entradaValida, coincide, permitida, ipDeReq, ipDeSocket };
