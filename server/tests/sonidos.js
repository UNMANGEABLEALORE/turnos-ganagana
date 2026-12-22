/**
 * sonidos.js — Mide los sonidos de aviso (client/src/controllers/sonidos.ts) en un navegador real, sin parlantes:
 * los "graba" con OfflineAudioContext y revisa que suenen fuerte sin distorsionar, que duren poco y que sean distintos.
 * Uso: node server/tests/sonidos.js     (requiere Microsoft Edge)
 */
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const raiz = path.join(__dirname, '..', '..');
const ts = require(path.join(raiz, 'client', 'node_modules', 'typescript'));
const WebSocket = require(path.join(raiz, 'client', 'node_modules', 'ws'));
const CDP = 9441, TMP = path.join(os.tmpdir(), `gg-son-${Date.now()}`);
const dormir = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, fail = 0; const fallos = [];
const check = (n, c, e = '') => { c ? ok++ : (fail++, fallos.push(n)); console.log(`  ${c ? '✔' : '✘'} ${n} ${c ? '' : e}`); };
const EDGE = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(fs.existsSync);
if (!EDGE) { console.log('No hay Microsoft Edge: prueba omitida.'); process.exit(0); }
// El código REAL de los sonidos, pasado a JavaScript (sin exportaciones) para inyectarlo en la página
const fuente = ts.transpileModule(fs.readFileSync(path.join(raiz, 'client', 'src', 'controllers', 'sonidos.ts'), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext } }).outputText
  .replace(/^export (?=const|function|let)/gm, '').replace(/^export \{\};?\s*$/gm, '');
const MEDIR = `${fuente}
(async () => {
  const res = {};
  for (const s of SONIDOS) {
    const ctx = new OfflineAudioContext(1, 44100 * 3.5, 44100);
    const dur = tocarSonido(ctx, s.id, 1);
    const datos = (await ctx.startRendering()).getChannelData(0);
    let pico = 0, suma = 0, ultimo = 0, n = 0;
    for (let i = 0; i < datos.length; i++) { const a = Math.abs(datos[i]); if (a > pico) pico = a; if (a > 0.0056) { ultimo = i; suma += datos[i] * datos[i]; n++; } }
    // Huella: energía en 35 tramos de 0,1 s (para comparar que los sonidos sean distintos)
    const huella = []; for (let k = 0; k < 35; k++) { let e = 0; for (let i = k * 4410; i < (k + 1) * 4410; i++) e += datos[i] * datos[i]; huella.push(+Math.sqrt(e / 4410).toFixed(3)); }
    res[s.id] = { nombre: s.nombre, dur, pico: +pico.toFixed(3), rmsDb: n ? +(10 * Math.log10(suma / n)).toFixed(1) : -99, audibleS: +(ultimo / 44100).toFixed(2), huella };
  }
  return res;
})()`;
(async () => {
  const nav = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${CDP}`, `--user-data-dir=${TMP}`, '--disable-gpu', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
  try {
    let pg = null;
    for (let i = 0; i < 80 && !pg; i++) { try { pg = (await (await fetch(`http://localhost:${CDP}/json`)).json()).find(t => t.type === 'page'); } catch { /* */ } if (!pg) await dormir(250); }
    const ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise(r => ws.on('open', r));
    let id = 0; const pend = {};
    ws.on('message', m => { const d = JSON.parse(m); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } });
    const cdp = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); setTimeout(() => { if (pend[i]) { delete pend[i]; r({}); } }, 30000); });
    const r = await cdp('Runtime.evaluate', { expression: MEDIR, returnByValue: true, awaitPromise: true });
    const m = r.result?.result?.value;
    if (!m) throw new Error('el navegador no devolvió medidas: ' + JSON.stringify(r.result?.exceptionDetails || r).slice(0, 300));
    console.log('\n  Sonido                 pico   nivel medio  dura (s)');
    for (const [k, v] of Object.entries(m)) console.log(`  ${v.nombre.padEnd(22)} ${String(v.pico).padEnd(6)} ${String(v.rmsDb + ' dB').padEnd(12)} ${v.audibleS}`);
    console.log('');
    for (const [k, v] of Object.entries(m)) {
      if (k === 'ninguno') { check('"Sin sonido" no suena nada', v.pico === 0 && v.dur === 0); continue; }
      check(`${v.nombre}: suena fuerte sin distorsionar (pico entre 0,5 y 1)`, v.pico >= 0.5 && v.pico <= 1, String(v.pico));
      check(`${v.nombre}: nivel medio audible (más de −20 dB)`, v.rmsDb > -20, v.rmsDb + ' dB');
      check(`${v.nombre}: dura menos de 3 s y la voz espera lo justo`, v.audibleS < 3 && v.dur >= v.audibleS * 1000 - 400 && v.dur < 3000, `audible ${v.audibleS} s · espera ${v.dur} ms`);
    }
    const ids = Object.keys(m).filter(k => k !== 'ninguno');
    const dist = (a, b) => Math.sqrt(m[a].huella.reduce((s, x, i) => s + (x - m[b].huella[i]) ** 2, 0));
    let minD = 99, par = '';
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) { const d = dist(ids[i], ids[j]); if (d < minD) { minD = d; par = `${ids[i]} / ${ids[j]}`; } }
    check('Las 5 opciones suenan distintas entre sí', minD > 0.05, `los más parecidos: ${par} (${minD.toFixed(3)})`);
    ws.close();
  } catch (e) { check('La prueba terminó sin excepciones', false, e.stack); }
  nav.kill();
  console.log(`\n${'═'.repeat(60)}\n Sonidos: ${ok} correctas, ${fail} fallidas\n${'═'.repeat(60)}`);
  if (fail) console.log('Fallaron:\n - ' + fallos.join('\n - '));
  setTimeout(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* */ } process.exit(fail ? 1 : 0); }, 600);
})();
