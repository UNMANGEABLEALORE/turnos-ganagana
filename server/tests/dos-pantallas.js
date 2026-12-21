/**
 * dos-pantallas.js — DOS televisores en la sala (dos navegadores Edge separados) mirando /pantalla:
 *  muestran lo mismo y al mismo tiempo; solo la TV principal habla (la otra abre /pantalla?voz=no → sin eco);
 *  se ponen al día al recargar o al volver el internet; y el sistema avisa si se apaga una.
 * Uso: node server/tests/dos-pantallas.js      (requiere Microsoft Edge y client/dist compilado)
 */
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const raiz = path.join(__dirname, '..', '..');
const URL_TV = '/pantalla', URL_TV2 = '/pantalla?voz=no';   // TV principal (habla) y TV 2 (solo pantalla)
const WebSocket = require(path.join(raiz, 'client', 'node_modules', 'ws'));
const { io } = require(path.join(raiz, 'client', 'node_modules', 'socket.io-client'));
const PORT = 3979, BASE = `http://localhost:${PORT}`;
const TMP = path.join(os.tmpdir(), `gg-2tv-${Date.now()}`);
const dormir = ms => new Promise(r => setTimeout(r, ms));
const EDGE = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(fs.existsSync);
if (!EDGE) { console.log('No hay Microsoft Edge instalado: prueba omitida.'); process.exit(0); }
const salida = []; const log = (...a) => { const s = a.join(' '); salida.push(s); console.log(s); };
let ok = 0, mal = 0; const chk = (n, c, e = '') => { c ? ok++ : mal++; log(`  ${c ? '✔' : '✘'} ${n}${c ? '' : '  → ' + e}`); };
// Espía en cada TV: cuándo cambia el número grande (ACTUAL) y cuándo empieza / termina cada frase de voz
const ESPIA = `(() => { window.__ev = [];
  const marca = (tipo, dato) => window.__ev.push({ t: Date.now(), tipo, dato });
  const orig = speechSynthesis.speak.bind(speechSynthesis);
  speechSynthesis.speak = u => { if (u.text.trim()) { const txt = u.text; u.addEventListener('start', () => marca('voz-inicio', txt)); u.addEventListener('end', () => marca('voz-fin', txt)); } return orig(u); };
  const mirar = () => { const n = document.querySelector('.dp-current-num'); if (!n) return setTimeout(mirar, 100);
    let ult = n.textContent; new MutationObserver(() => { const v = (document.querySelector('.dp-current-num') || {}).textContent; if (v !== ult) { ult = v; marca('pantalla', v); } }).observe(document.body, { subtree: true, childList: true, characterData: true }); };
  document.addEventListener('DOMContentLoaded', mirar); })()`;
const estadoDe = `(() => { const q = s => (document.querySelector(s) || {}).textContent || ''; return { actual: q('.dp-current-num').trim(), caja: q('.dp-caja-pill').trim(), despues: q('.dp-card-futuro .dp-next-num').trim(), antes: q('.dp-card-pasado .dp-next-num').trim(), conectada: !!document.querySelector('.dp-conn--on') }; })()`;
async function abrirTV(n, puerto, ruta) {
  const perfil = path.join(TMP, 'tv' + n);
  const nav = spawn(EDGE, ['--headless=new', '--autoplay-policy=no-user-gesture-required', `--remote-debugging-port=${puerto}`, `--user-data-dir=${perfil}`, '--disable-gpu', '--no-first-run', '--window-size=1920,1080', 'about:blank'], { stdio: 'ignore' });
  let pg = null;
  for (let i = 0; i < 80 && !pg; i++) { try { const tabs = await (await fetch(`http://localhost:${puerto}/json`)).json(); pg = tabs.find(t => t.type === 'page'); } catch { /* */ } if (!pg) await dormir(250); }
  const ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise(r => ws.on('open', r));
  let id = 0; const pend = {};
  ws.on('message', m => { const d = JSON.parse(m); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } });
  const cdp = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); setTimeout(() => { if (pend[i]) { delete pend[i]; r({}); } }, 20000); });
  const evl = async e => (await cdp('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true })).result?.result?.value;
  await cdp('Page.enable'); await cdp('Runtime.enable'); await cdp('Network.enable');
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: ESPIA });
  await cdp('Page.navigate', { url: BASE + ruta });
  return { nav, ws, cdp, evl, n };
}
const eventos = async tv => (await tv.evl('window.__ev')) || [];
(async () => {
  fs.mkdirSync(TMP, { recursive: true });
  const srv = spawn(process.execPath, [path.join(raiz, 'server', 'index.js')], { env: { ...process.env, PORT: String(PORT), STORE_PATH: path.join(TMP, 's.json'), CREDENCIALES_DIR: path.join(TMP, 'c'), NODE_ENV: 'test', DATABASE_URL: '', TELEGRAM_BOT_TOKEN: '', ASESORAS_OBLIGATORIO: 'no', REPETIR_ESPERA_MS: '300', ADMIN_PRINCIPAL_USER: 'Ganaadmin', ADMIN_PRINCIPAL_PASSWORD: 'ClavePrueba9x' }, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(`${BASE}/api/salud`)).ok) break; } catch { await dormir(250); } }
  const cajas = {};
  for (const c of [1, 2, 3]) { const s = io(BASE, { transports: ['websocket'] }); await new Promise(r => s.on('connect', r)); await new Promise(r => s.emit('identificar', { tipo: 'caja', caja: c, clientId: 'sim-' + c }, r)); cajas[c] = s; }
  const llamar = c => new Promise(r => cajas[c].emit('llamar_turno', { caja: c }, r));
  let tv1, tv2;
  try {
    log(`TV 1 → ${URL_TV} · TV 2 → ${URL_TV2}`);
    [tv1, tv2] = await Promise.all([abrirTV(1, 9401, URL_TV), abrirTV(2, 9402, URL_TV2)]);
    await dormir(6000);
    log('\n▶ 1. Cinco turnos espaciados (como un día normal)');
    for (const c of [1, 2, 3, 1, 2]) { const t0 = Date.now(); await llamar(c); await dormir(4500); }
    const e1 = await eventos(tv1), e2 = await eventos(tv2);
    const p1 = e1.filter(x => x.tipo === 'pantalla'), p2 = e2.filter(x => x.tipo === 'pantalla');
    chk('las dos TV mostraron los mismos turnos, en el mismo orden', JSON.stringify(p1.map(x => x.dato)) === JSON.stringify(p2.map(x => x.dato)) && p1.length >= 5, `${p1.map(x => x.dato)} | ${p2.map(x => x.dato)}`);
    const dif = p1.map((x, i) => p2[i] ? Math.abs(x.t - p2[i].t) : 9999);
    log(`     diferencia al cambiar el número en pantalla (ms): ${dif.join(', ')}`);
    chk('el número cambia en las dos TV casi a la vez (menos de 0,5 s de diferencia)', dif.every(d => d < 500), dif.join(','));
    const v1 = e1.filter(x => x.tipo === 'voz-inicio'), v2 = e2.filter(x => x.tipo === 'voz-inicio');
    log(`     frases dichas: TV 1 = ${v1.length} · TV 2 = ${v2.length}`);
    if (v1.length && v2.length) {
      const pares = v1.map(a => { const b = v2.find(y => y.dato === a.dato && Math.abs(y.t - a.t) < 8000); return b ? b.t - a.t : null; }).filter(x => x !== null);
      log(`     desfase entre las voces de las dos TV para la misma frase (ms): ${pares.slice(0, 10).join(', ')}`);
      chk('si las dos TV hablan, sus voces van casi juntas (menos de 0,3 s)', pares.every(d => Math.abs(d) < 300), pares.join(','));
    }
    if (URL_TV2.includes('voz=no')) {
      chk('la TV 2 (solo pantalla) NO habló ninguna frase: no hay eco', v2.length === 0, v2.length + ' frases');
      let dichos = new Set(); const tEsp = Date.now();
      while (Date.now() - tEsp < 60000) { dichos = new Set((await eventos(tv1)).filter(x => x.tipo === 'voz-inicio').map(x => x.dato)); if (dichos.size >= 5) break; await dormir(1000); }
      chk('la TV 1 anunció los 5 turnos, en orden y sin saltarse ninguno (cuando termina su fila)', dichos.size >= 5, dichos.size + ' turnos distintos');
      const marca = await tv2.evl("(document.querySelector('.dp-solo-pantalla') || {}).textContent || ''");
      chk('la TV 2 muestra la marca discreta "solo pantalla"', /solo pantalla/.test(marca), marca);
    }
    log('\n▶ 2. Ráfaga: tres turnos en menos de medio segundo');
    await Promise.all([llamar(1), llamar(2), llamar(3)]);
    await dormir(3000);
    const s1 = await tv1.evl(estadoDe), s2 = await tv2.evl(estadoDe);
    chk('tras la ráfaga, las dos TV muestran EXACTAMENTE lo mismo (actual, caja, antes y después)', JSON.stringify(s1) === JSON.stringify(s2), JSON.stringify(s1) + ' | ' + JSON.stringify(s2));
    log(`     las dos muestran: ACTUAL ${s1.actual} · ${s1.caja} · ANTES ${s1.antes} · DESPUÉS ${s1.despues}`);
    log('\n▶ 3. "Volver a llamar" desde una caja');
    const antesRep1 = (await eventos(tv1)).filter(x => x.tipo === 'voz-inicio').length, antesRep2 = (await eventos(tv2)).filter(x => x.tipo === 'voz-inicio').length;
    await dormir(9000);   // que terminen de hablar la ráfaga
    const n1 = (await eventos(tv1)).filter(x => x.tipo === 'voz-inicio').length, n2 = (await eventos(tv2)).filter(x => x.tipo === 'voz-inicio').length;
    await new Promise(r => cajas[3].emit('repetir_turno', { caja: 3 }, r));
    await dormir(6000);
    const r1 = (await eventos(tv1)).filter(x => x.tipo === 'voz-inicio').length - n1, r2 = (await eventos(tv2)).filter(x => x.tipo === 'voz-inicio').length - n2;
    chk('al "volver a llamar", la TV que tiene voz lo vuelve a anunciar', r1 > 0, `TV1 +${r1} · TV2 +${r2}`);
    if (URL_TV2.includes('voz=no')) chk('y la TV 2 (solo pantalla) sigue callada', r2 === 0, 'TV2 +' + r2);
    log(`     frases nuevas: TV 1 +${r1} · TV 2 +${r2}`);
    log('\n▶ 4. La TV 2 se recarga (alguien la apaga y prende)');
    await tv2.cdp('Page.reload'); await dormir(5000);
    const a1 = await tv1.evl(estadoDe), a2 = await tv2.evl(estadoDe);
    chk('al volver, la TV 2 muestra lo mismo que la TV 1, sin esperar un turno nuevo', JSON.stringify(a1) === JSON.stringify(a2), JSON.stringify(a1) + ' | ' + JSON.stringify(a2));
    log('\n▶ 5. La TV 2 pierde internet 12 s mientras se llaman 2 turnos');
    await tv2.cdp('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
    await dormir(1500); await llamar(1); await dormir(1500); await llamar(2); await dormir(8000);
    const off1 = await tv1.evl(estadoDe), off2 = await tv2.evl(estadoDe);
    log(`     sin internet: TV 1 = ${off1.actual} (${off1.conectada ? 'conectada' : 'desconectada'}) · TV 2 = ${off2.actual} (${off2.conectada ? 'conectada' : 'DESCONECTADA'})`);
    await tv2.cdp('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    let b1, b2; const t0 = Date.now();
    for (;;) { b1 = await tv1.evl(estadoDe); b2 = await tv2.evl(estadoDe); if (JSON.stringify(b1) === JSON.stringify(b2) || Date.now() - t0 > 20000) break; await dormir(500); }
    chk(`al volver el internet, la TV 2 se pone al día sola (${((Date.now() - t0) / 1000).toFixed(1)} s)`, JSON.stringify(b1) === JSON.stringify(b2), JSON.stringify(b1) + ' | ' + JSON.stringify(b2));
    log('\n▶ 6. ¿El administrador se entera si se apaga UNA de las dos TV?');
    const lg = await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ usuario: 'Ganaadmin', clave: 'ClavePrueba9x', consentimiento: true, captcha: '10000000-aaaa-bbbb-cccc-000000000001' }) });
    const ck = lg.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
    const pe = await fetch(`${BASE}/api/seguridad`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: ck }, body: JSON.stringify({ pantallasEsperadas: 2 }) });
    chk('el administrador indica que en la sala hay 2 TV', pe.status === 200);
    const revisar = async () => { await fetch(`${BASE}/api/estado-sistema/revisar`, { method: 'POST', headers: { Cookie: ck } }); const e = await (await fetch(`${BASE}/api/estado-sistema`, { headers: { Cookie: ck } })).json(); return JSON.stringify(e).match(/"pantalla":\{"nombre":"[^"]*","estado":"(\w+)","detalle":"([^"]*)"/) || []; };
    const [, est1, det1] = await revisar();
    log(`     estado del sistema con las 2 encendidas: ${est1} · «${det1}»`);
    const conVozEsperada = URL_TV2.includes('voz=no') ? 1 : 2;
    chk(`con las 2 encendidas cuenta 2 TV y ${conVozEsperada} con voz`, /2 de 2/.test(det1 || '') && new RegExp(conVozEsperada + ' con voz').test(det1 || ''), det1);
    if (conVozEsperada === 1) chk('con una TV habla y la otra solo pantalla, el estado es OK (sin eco)', est1 === 'ok', est1);
    else chk('si las DOS hablan, el sistema avisa del eco', est1 === 'aviso' && /eco/.test(det1 || ''), det1);
    const pres1 = await (await fetch(`${BASE}/api/presencia`, { headers: { Cookie: ck } })).json();
    log(`     con las 2 encendidas, el panel ve: ${JSON.stringify(pres1.pantalla)}${pres1.pantallas !== undefined ? ' · pantallas: ' + pres1.pantallas : ''}`);
    tv2.ws.close(); tv2.nav.kill(); tv2 = null; await dormir(3000);
    const pres2 = await (await fetch(`${BASE}/api/presencia`, { headers: { Cookie: ck } })).json();
    log(`     con 1 apagada, el panel ve: ${JSON.stringify(pres2.pantalla)}${pres2.pantallas !== undefined ? ' · pantallas: ' + pres2.pantallas : ''}`);
    chk('el panel nota que se apagó una de las dos TV', pres1.pantalla.cantidad === 2 && pres2.pantalla.cantidad === 1, JSON.stringify([pres1.pantalla, pres2.pantalla]));
    const [, est2, det2] = await revisar();
    log(`     estado del sistema con 1 apagada: ${est2} · «${det2}»`);
    chk('el estado del sistema pasa a AVISO "Falta 1 pantalla" (y por eso llega a Telegram)', est2 === 'aviso' && /Falta 1 pantalla/.test(det2 || ''), est2 + ' ' + det2);
  } catch (e) { log('ERROR: ' + e.stack); mal++; }
  for (const tv of [tv1, tv2]) if (tv) { try { tv.ws.close(); } catch { /* */ } tv.nav.kill(); }
  Object.values(cajas).forEach(s => s.close()); srv.kill();
  log(`\n${'═'.repeat(60)}\n Dos pantallas: ${ok} correctas, ${mal} fallidas\n${'═'.repeat(60)}`);
  setTimeout(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* */ } process.exit(mal ? 1 : 0); }, 800);
})();
