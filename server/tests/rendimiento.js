process.env.ASESORAS_OBLIGATORIO = process.env.ASESORAS_OBLIGATORIO || 'no';   // estas pruebas usan las cajas sin inicio de sesión de asesora (lo prueba asesoras.js)
/**
 * rendimiento.js — Mide si las páginas se traban en un computador lento (todo en uno viejo).
 * Simula un procesador 6 veces más lento y llama turnos mientras mide:
 *   · cuadros por segundo (FPS) mientras anima,
 *   · "tareas largas" (> 50 ms: el navegador se congela y no responde),
 *   · cuánto tarda en verse el turno nuevo después de pulsar F9.
 * Uso:  node server/tests/rendimiento.js            (requiere Edge o Chrome y client/dist compilado)
 *       LENTITUD=4 node server/tests/rendimiento.js  (cambiar cuántas veces más lento)
 */
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const WebSocket = require(path.join(__dirname, '..', '..', 'client', 'node_modules', 'ws'));

const PORT = 3985, BASE = `http://localhost:${PORT}`, CDP = 9340, LENTITUD = Number(process.env.LENTITUD) || 6;
const TMP = path.join(os.tmpdir(), `gg-rend-${Date.now()}`);
const dormir = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, fail = 0; const chk = (n, c, e = '') => { c ? ok++ : fail++; console.log(`  ${c ? '✔' : '✘'} ${n} ${e}`); };
const exe = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'].find(fs.existsSync);
if (!exe) { console.log('No hay Edge ni Chrome: prueba omitida.'); process.exit(0); }
setTimeout(() => { console.log('TIEMPO AGOTADO'); process.exit(2); }, 240000).unref();

// Se inyecta en la página: cuenta cuadros y tareas largas
const MEDIDOR = `(() => { window.__m = { cuadros: 0, largas: 0, maxLarga: 0, inicio: performance.now() };
  const f = () => { window.__m.cuadros++; requestAnimationFrame(f); }; requestAnimationFrame(f);
  try { new PerformanceObserver(l => { for (const e of l.getEntries()) { window.__m.largas++; window.__m.maxLarga = Math.max(window.__m.maxLarga, e.duration); } })
    .observe({ type: 'longtask', buffered: false }); } catch {} })()`;
const LEER = `(() => { const m = window.__m, s = (performance.now() - m.inicio) / 1000; return { fps: +(m.cuadros / s).toFixed(1), largas: m.largas, maxLarga: Math.round(m.maxLarga) }; })()`;

(async () => {
  fs.mkdirSync(path.join(TMP, 'cred'), { recursive: true });
  fs.writeFileSync(path.join(TMP, 'cred', 'administradores.json'), JSON.stringify([{ usuario: 'Ganaadmin', clave: 'ClavePrueba9x', nombre: 'Laura Martínez', principal: true }]));
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'index.js')], { env: { ...process.env, PORT: String(PORT), STORE_PATH: path.join(TMP, 'store.json'), CREDENCIALES_DIR: path.join(TMP, 'cred'), DATABASE_URL: '', TELEGRAM_BOT_TOKEN: '', GRACIA_MS: '300' }, stdio: 'ignore' });
  const nav = spawn(exe, ['--headless=new', `--remote-debugging-port=${CDP}`, `--user-data-dir=${path.join(TMP, 'p')}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 40; i++) { try { await fetch(`${BASE}/api/estado`); await fetch(`http://localhost:${CDP}/json/version`); break; } catch { await dormir(250); } }
    const tabs = await (await fetch(`http://localhost:${CDP}/json`)).json();
    const ws = new WebSocket(tabs.find(t => t.type === 'page').webSocketDebuggerUrl); await new Promise(r => ws.on('open', r));
    let n = 0; const pend = {}; ws.on('message', m => { const d = JSON.parse(m); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } });
    const cdp = (method, params = {}) => new Promise(r => { const i = ++n; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
    const ev = async e => (await cdp('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true })).result.result.value;
    const F9 = async () => { for (const type of ['rawKeyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'F9', code: 'F9', windowsVirtualKeyCode: 120 }); };
    const foto = async nom => { const r = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(os.tmpdir(), nom), Buffer.from(r.result.data, 'base64')); };
    await cdp('Page.enable'); await cdp('Runtime.enable');
    await cdp('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });   // pantalla típica de un todo en uno
    await cdp('Page.navigate', { url: `${BASE}/` }); await dormir(800);
    await ev(`localStorage.setItem('gg_cookies','aceptadas')`);
    await cdp('Emulation.setCPUThrottlingRate', { rate: LENTITUD });
    console.log(`\nProcesador simulado ${LENTITUD} veces más lento · pantalla 1366×768`);

    const medirCaja = async (url, nombre) => {
      await cdp('Page.navigate', { url });
      for (let k = 0; k < 60; k++) {   // en un PC lento la caja tarda en conectar: se espera a que el botón esté activo
        if (await ev(`[...document.querySelectorAll('button')].some(b => b.innerText.includes('Llamar siguiente') && !b.disabled)`)) break;
        await dormir(500);
      }
      await dormir(1500);
      await ev(`document.querySelectorAll('[class*=cookie]').forEach(e => e.remove())`);
      if (process.env.CSS_EXTRA) await ev(`(() => { const s = document.createElement('style'); s.textContent = ${JSON.stringify(process.env.CSS_EXTRA)}; document.head.appendChild(s); })()`);
      await ev(MEDIDOR);
      const tiempos = [];
      for (let k = 0; k < 4; k++) {
        const antes = await ev(`document.querySelector('.turno-numero')?.innerText`);
        const t0 = Date.now(); await F9();
        let ahora = antes; while (ahora === antes && Date.now() - t0 < 5000) { await dormir(30); ahora = await ev(`document.querySelector('.turno-numero')?.innerText`); }
        tiempos.push(Date.now() - t0);
        await dormir(1300);
      }
      const r = await ev(LEER);
      console.log(`  ${nombre}: ${r.fps} cuadros/s · ${r.largas} congelamientos (máx ${r.maxLarga} ms) · el turno aparece en ${tiempos.join(' / ')} ms`);
      return { ...r, tiempos };
    };
    const medirTv = async (url, nombre) => {
      await cdp('Page.navigate', { url }); await dormir(4000);
      await ev(MEDIDOR);
      const io = require(path.join(__dirname, '..', '..', 'client', 'node_modules', 'socket.io-client'));
      const s = io(BASE, { transports: ['websocket'], forceNew: true });
      await new Promise(r => s.on('connect', r));
      await new Promise(r => s.emit('identificar', { tipo: 'caja', caja: 3, clientId: 'rend-' + nombre }, r));
      for (let k = 0; k < 3; k++) { await new Promise(r => s.emit('llamar_turno', { caja: 3 }, r)); await dormir(3200); }
      s.close();
      const r = await ev(LEER);
      console.log(`  ${nombre}: ${r.fps} cuadros/s · ${r.largas} congelamientos (máx ${r.maxLarga} ms) durante 3 llamados con su animación`);
      return r;
    };

    console.log('\n▶ Modo normal (animaciones básicas)');
    const c1 = await medirCaja(`${BASE}/caja/1`, 'Caja');
    await foto('rend-caja.png');
    const t1 = await medirTv(`${BASE}/pantalla?auto=1`, 'TV');
    console.log('\n▶ Modo sin animaciones (?animaciones=no)');
    const c2 = await medirCaja(`${BASE}/caja/2?animaciones=no`, 'Caja');
    const t2 = await medirTv(`${BASE}/pantalla?auto=1&animaciones=no`, 'TV');
    await cdp('Emulation.setCPUThrottlingRate', { rate: 1 });

    console.log('\n▶ Resultado');
    const promedio = a => a.reduce((x, y) => x + y, 0) / a.length;
    chk('Caja: el turno aparece en menos de 1 s en un PC lento', promedio(c1.tiempos) < 1000, `(promedio ${Math.round(promedio(c1.tiempos))} ms)`);
    chk('Caja: se mantiene fluida (≥ 30 cuadros/s)', c1.fps >= 30, `(${c1.fps})`);
    chk('TV: se mantiene fluida (≥ 30 cuadros/s) mientras anuncia', t1.fps >= 30, `(${t1.fps})`);
    chk('Modo sin animaciones: la caja queda igual o más rápida', promedio(c2.tiempos) <= promedio(c1.tiempos) + 150, `(${Math.round(promedio(c2.tiempos))} ms)`);
    chk('Modo sin animaciones: caja sin congelamientos largos (≤ 200 ms)', c2.maxLarga <= 200, `(máx ${c2.maxLarga} ms)`);
    chk('Modo sin animaciones: TV sin congelamientos largos (≤ 200 ms)', t2.maxLarga <= 200, `(máx ${t2.maxLarga} ms)`);
    console.log(`  (informativo) animaciones básicas: congelamiento máximo caja ${c1.maxLarga} ms · TV ${t1.maxLarga} ms`);
    const sinAnim = await (async () => { await cdp('Page.navigate', { url: `${BASE}/caja/3?animaciones=no` }); await dormir(2500);
      return ev(`document.documentElement.classList.contains('sin-animaciones') && getComputedStyle(document.querySelector('.turno-card')).animationName === 'none'`); })();
    chk('?animaciones=no apaga las animaciones de verdad', sinAnim === true);
  } finally {
    nav.kill(); srv.kill();
    console.log(`\n Rendimiento: ${ok} correctas, ${fail} fallidas`);
    setTimeout(() => process.exit(fail ? 1 : 0), 300);
  }
})().catch(e => { console.error('Error:', e.message); process.exit(1); });
