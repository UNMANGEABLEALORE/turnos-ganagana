/**
 * models/presencia.model.js — Qué equipos están conectados y qué equipo ocupa cada caja.
 * Es estado en memoria (se reconstruye cuando los equipos se reconectan).
 */
const TIMEOUT_HB = 35000;   // 35 s sin heartbeat → falla (el latido sale cada 10 s: 3 perdidos seguidos; con 15 s un solo retraso daba falsa alarma)

// presencia[socketId] = { tipo: 'caja'|'pantalla'|'admin', caja: number|null, lastHB: number }
const presencia = {};

// ocupacion[caja] = { clientId, socketId, liberadaEn }
const ocupacion = {};

function calcularPresencia(total = 4) {
  const ahora = Date.now();
  const resultado = {
    cajas: {},
    pantalla: { conectada: false, falla: false, detalle: '', cantidad: 0, conVoz: 0 },   // cuántas TV hay y cuántas hablan
    admin:    { conectada: false }
  };
  for (let i = 1; i <= total; i++) resultado.cajas[i] = { conectada: false, falla: false, detalle: '' };

  for (const info of Object.values(presencia)) {
    const timedOut = (ahora - info.lastHB) > TIMEOUT_HB;
    if (info.tipo === 'caja' && info.caja && resultado.cajas[info.caja]) {
      resultado.cajas[info.caja].conectada = true;
      if (info.asesora) resultado.cajas[info.caja].asesora = info.asesora;
      if (timedOut) {
        resultado.cajas[info.caja].falla   = true;
        resultado.cajas[info.caja].detalle = 'Sin respuesta (heartbeat timeout)';
      }
    } else if (info.tipo === 'pantalla') {
      resultado.pantalla.conectada = true;
      resultado.pantalla.cantidad += 1;
      if (info.voz !== false) resultado.pantalla.conVoz += 1;
      if (timedOut) {
        resultado.pantalla.falla   = true;
        resultado.pantalla.detalle = 'Sin respuesta (heartbeat timeout)';
      }
    } else if (info.tipo === 'admin') {
      resultado.admin.conectada = true;
    }
  }
  const p = resultado.pantalla;
  if (p.cantidad && !p.falla) p.detalle = `${p.cantidad} pantalla${p.cantidad > 1 ? 's' : ''} conectada${p.cantidad > 1 ? 's' : ''} · ${p.conVoz} con voz`;
  return resultado;
}

module.exports = { presencia, ocupacion, calcularPresencia };
