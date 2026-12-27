#!/usr/bin/env node
/**
 * herramientas/parche.js — Modo actualización del turnero desde el computador.
 *   node herramientas/parche.js on [minutos] ["mensaje"]   → cajas y TV muestran la pantalla amarilla "Estamos actualizando tu turnero"
 *   node herramientas/parche.js off                        → el turnero vuelve a funcionar (las pantallas se recargan solas)
 *   node herramientas/parche.js estado
 * Necesita MANTENIMIENTO_TOKEN (en credenciales/.env de este equipo y en Render → Environment, el MISMO valor).
 * Dirección: TURNERO_URL, o PUBLIC_URL de credenciales/.env, o la de Render. El token nunca se imprime.
 */
const fs = require('fs'), path = require('path');
const env = {};
try {
  for (const l of fs.readFileSync(path.join(__dirname, '..', 'credenciales', '.env'), 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(l); if (m && !l.trim().startsWith('#')) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch { /* sin credenciales/.env */ }
const TOKEN = process.env.MANTENIMIENTO_TOKEN || env.MANTENIMIENTO_TOKEN || '';
const URL = (process.env.TURNERO_URL || env.PUBLIC_URL || 'https://turnos-ganagana.onrender.com').replace(/\/$/, '');
const [accion = 'estado', a2, a3] = process.argv.slice(2);
(async () => {
  try {
    if (accion === 'estado') {
      const c = await (await fetch(URL + '/api/config', { signal: AbortSignal.timeout(60000) })).json();
      console.log(c.mantenimiento?.activo ? `🔧 Modo actualización ACTIVO en ${URL}` : `🟢 Funcionando normal en ${URL}`);
      return;
    }
    if (!['on', 'off'].includes(accion)) { console.log('Uso: node herramientas/parche.js on [minutos] ["mensaje"] | off | estado'); process.exitCode = 1; return; }
    if (TOKEN.length < 24) { console.log('❌ Falta MANTENIMIENTO_TOKEN en credenciales/.env (y el mismo valor en Render). Actívalo desde el panel: Seguridad y horario → Modo actualización.'); process.exitCode = 1; return; }
    const minutos = Math.max(1, Math.min(120, parseInt(a2) || 10));
    const cuerpo = accion === 'on' ? { activo: true, minutos, tope: Math.max(60, minutos), mensaje: a3 || '' } : { activo: false };
    const r = await fetch(URL + '/api/mantenimiento', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Mantenimiento-Token': TOKEN }, body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(60000) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { console.log(`❌ ${r.status}: ${j.error || 'no se pudo'}`); process.exitCode = 1; return; }
    console.log(accion === 'on' ? `🔧 Modo actualización ACTIVADO en ${URL} (${minutos} min estimados; se apaga solo en ${cuerpo.tope} min)` : `✅ Modo actualización APAGADO en ${URL}`);
  } catch (e) { console.log('❌ ' + e.message); process.exitCode = 1; }
})();
