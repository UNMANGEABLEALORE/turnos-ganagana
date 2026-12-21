/**
 * services/cierreSesiones.service.js — Cierre automático de las sesiones de las asesoras al cambio de turno (opcional).
 * Si el administrador lo activa en el panel (Seguridad y horario), una vez al día, a partir de la hora elegida, se cierran
 * TODAS las sesiones y las cajas vuelven a pedir cédula y PIN. Apagado por defecto: sin esto, la sesión dura hasta que la asesora pulse Salir.
 */
const configModel = require('../models/configuracion.model');
const asesoraModel = require('../models/asesora.model');
const tiempoReal = require('./tiempoReal.service');
const aMin = s => { const [h, m] = String(s).split(':').map(Number); return h * 60 + m; };
/** ¿Toca cerrar ahora? Una vez por día, desde la hora elegida (si el servidor estaba reiniciando a esa hora, se cierra apenas vuelva). */
const toca = (ahora, cfg) => !!cfg.activo && configModel.minutosBogota(ahora) >= aMin(cfg.hora) && cfg.ultimoDia !== configModel.diaBogota(ahora);
async function cerrarTodas(motivo) {
  const sesiones = await asesoraModel.cerrarTodasLasSesiones();
  const cajas = tiempoReal.expulsarTodasLasAsesoras(motivo);
  return { sesiones, cajas };
}
async function revisar(ahora = Date.now()) {
  const cfg = configModel.getCierreSesiones();
  if (!toca(ahora, cfg)) return false;
  configModel.setCierreSesiones({ ...cfg, ultimoDia: configModel.diaBogota(ahora) });   // se anota ANTES: nunca se cierra dos veces el mismo día
  const r = await cerrarTodas('Cambio de turno: se cerraron las sesiones. Entra con tu cédula y PIN.');
  console.log(`🔐 Cambio de turno: ${r.sesiones} sesión(es) de asesoras cerradas.`);
  return true;
}
let timer = null;
function iniciar() { if (timer) return; timer = setInterval(() => revisar().catch(e => console.error('Cierre de sesiones:', e.message)), 30_000); timer.unref?.(); }
function detener() { clearInterval(timer); timer = null; }
module.exports = { toca, revisar, cerrarTodas, iniciar, detener };
