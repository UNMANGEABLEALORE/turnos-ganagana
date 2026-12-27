/**
 * mantenimiento.js — Modo actualización ("parche"): quién puede activarlo (panel o token), que el servidor no acepte turnos
 * ni ayudas mientras dura, que se apague solo al llegar al tope, el comando herramientas/parche.js, y lo que ven la caja
 * y la TV en un navegador real (pantalla amarilla de GanaGana "Estamos actualizando tu turnero" y vuelta sola al terminar).
 * Uso: node server/tests/mantenimiento.js
 */
const { spawn, spawnSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const PORT = 3973, BASE = `http://localhost:${PORT}`, CDP = 9431;
const TMP = path.join(os.tmpdir(), `gg-mant-${Date.now()}`);
const TOKEN = 'token-de-prueba-del-parche-1234567890';
const ADMIN_CLAVE = 'ClavePrueba9x';
const dormir = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, fail = 0; const fallos = [];
const check = (n, c, e = '') => { c ? ok++ : (fail++, fallos.push(n)); console.log(`  ${c ? '✔' : '✘'} ${n} ${c ? '' : e}`); };
const seccion = t => console.log(`\n▶ ${t}`);
const { io } = require(path.join(__dirname, '..', '..', 'client', 'node_modules', 'socket.io-client'));
const WebSocket = require(path.join(__dirname, '..', '..', 'client', 'node_modules', 'ws'));
const emitir = (s, ev, d) => new Promise(r => { const t = setTimeout(() => r({ timeout: true }), 4000); s.emit(ev, d, x => { clearTimeout(t); r(x || {}); }); });
const json = async (metodo, ruta, cuerpo, cab = {}) => { const r = await fetch(BASE + ruta, { method: metodo, headers: { 'Content-Type': 'application/json', ...cab }, body: cuerpo ? JSON.stringify(cuerpo) : undefined }); let j = {}; try { j = await r.json(); } catch { /* */ } return { status: r.status, json: j, set: r.headers.getSetCookie?.() || [] }; };
const EDGE = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(fs.existsSync);
(async () => {
  fs.mkdirSync(TMP, { recursive: true });
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'index.js')], { env: { ...process.env, PORT: String(PORT), STORE_PATH: path.join(TMP, 's.json'), CREDENCIALES_DIR: path.join(TMP, 'c'),
    DATABASE_URL: '', NODE_ENV: 'test', TELEGRAM_BOT_TOKEN: '', ASESORAS_OBLIGATORIO: 'no', ADMIN_PRINCIPAL_USER: 'Ganaadmin', ADMIN_PRINCIPAL_PASSWORD: ADMIN_CLAVE,
    MANTENIMIENTO_TOKEN: TOKEN, MANTENIMIENTO_UNIDAD_MS: '1000' }, stdio: ['ignore', 'pipe', 'pipe'] });   // 1 "minuto" = 1 s en la prueba
  srv.log = ''; srv.stdout.on('data', d => srv.log += d); srv.stderr.on('data', d => srv.log += d);
  for (let i = 0; i < 100; i++) { try { if ((await fetch(BASE + '/api/salud')).ok) break; } catch { /* */ } await dormir(150); }
  let nav = null, ws = null;
  const sockets = [];
  try {
    const lg = await json('POST', '/api/auth/login', { usuario: 'Ganaadmin', clave: ADMIN_CLAVE, consentimiento: true, captcha: '10000000-aaaa-bbbb-cccc-000000000001' });
    const ck = lg.set.map(c => c.split(';')[0]).join('; ');
    check('El administrador de prueba entra', lg.status === 200);
    const caja = io(BASE, { transports: ['websocket'] }); sockets.push(caja); await new Promise(r => caja.on('connect', r));
    await emitir(caja, 'identificar', { tipo: 'caja', caja: 1, clientId: 'mant-1' });
    seccion('Quién puede activarlo');
    let r = await json('POST', '/api/mantenimiento', { activo: true });
    check('Sin sesión ni token → 401', r.status === 401);
    r = await json('POST', '/api/mantenimiento', { activo: true }, { 'X-Mantenimiento-Token': 'otro-token-que-no-es-el-bueno-123456' });
    check('Con un token equivocado → 401', r.status === 401);
    for (const [cuerpo, nombre] of [[{ activo: 'si' }, 'activo que no es verdadero/falso'], [{ activo: true, minutos: 0 }, 'minutos 0'], [{ activo: true, minutos: 200 }, 'minutos 200'], [{ activo: true, minutos: 30, tope: 10 }, 'tope menor que lo estimado'], [{ activo: true, mensaje: '<script>' }, 'mensaje con <>']]) {
      r = await json('POST', '/api/mantenimiento', cuerpo, { Cookie: ck });
      check(`Dato inválido (${nombre}) → 400`, r.status === 400, String(r.status));
    }
    seccion('Activado con el token (como el comando "parche")');
    const aviso = new Promise(res => caja.once('config_actualizada', c => res(c)));
    r = await json('POST', '/api/mantenimiento', { activo: true, minutos: 10, tope: 60, mensaje: 'Mejoras en la pantalla' }, { 'X-Mantenimiento-Token': TOKEN });
    check('Con el token correcto se activa', r.status === 200 && r.json.mantenimiento?.activo === true, JSON.stringify(r.json));
    const c1 = await aviso;
    check('Las cajas y las TV reciben el aviso al instante (sin recargar)', c1?.mantenimiento?.activo === true && c1.mantenimiento.mensaje === 'Mejoras en la pantalla');
    r = await json('GET', '/api/config');
    check('La configuración pública dice que está en actualización (sin datos internos)', r.json.mantenimiento?.activo === true && r.json.mantenimiento.estimadoMin === 10 && !('por' in r.json.mantenimiento) && !('hasta' in r.json.mantenimiento));
    seccion('Mientras dura: nada se puede cambiar');
    r = await emitir(caja, 'llamar_turno', { caja: 1 });
    check('No se puede llamar un turno', r.ok === false && r.mantenimiento === true && /actualizando/.test(r.error || ''), JSON.stringify(r));
    r = await emitir(caja, 'repetir_turno', { caja: 1 });
    check('Ni "volver a llamar"', r.ok === false && r.mantenimiento === true);
    r = await emitir(caja, 'pedir_ayuda', { caja: 1, categoria: 'otro', texto: 'prueba de mantenimiento' });
    check('Ni pedir ayuda', r.ok === false && r.mantenimiento === true);
    r = await json('POST', '/api/asesoras/registro', { cedula: '1098765432', nombre: 'Ana Torres', clave: '4827', consentimiento: true });
    check('Ni registrarse como asesora → 503', r.status === 503 && r.json.mantenimiento === true);
    r = await json('POST', '/api/asesoras/entrar', { cedula: '1098765432', clave: '4827' });
    check('Ni iniciar sesión de asesora → 503', r.status === 503);
    const est0 = (await json('GET', '/api/estado')).json.contador;
    check('El contador no se movió', est0 === 0, String(est0));
    r = await json('GET', '/api/seguridad', null, { Cookie: ck });
    check('El panel de administración sigue funcionando y ve quién lo activó', r.status === 200 && r.json.mantenimiento?.activo === true && r.json.mantenimiento.por === 'comando parche' && r.json.tokenParche === true, JSON.stringify(r.json.mantenimiento));
    seccion('Lo que ven la caja y la TV (navegador real)');
    if (!EDGE) check('Edge disponible para la prueba visual', false, 'no hay Edge');
    else {
      nav = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${CDP}`, `--user-data-dir=${path.join(TMP, 'perfil')}`, '--disable-gpu', '--no-first-run', '--window-size=1280,800', 'about:blank'], { stdio: 'ignore' });
      let pg = null;
      for (let i = 0; i < 80 && !pg; i++) { try { pg = (await (await fetch(`http://localhost:${CDP}/json`)).json()).find(t => t.type === 'page'); } catch { /* */ } if (!pg) await dormir(250); }
      ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise(res => ws.on('open', res));
      let id = 0; const pend = {};
      ws.on('message', m => { const d = JSON.parse(m); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } });
      const cdp = (method, params = {}) => new Promise(res => { const i = ++id; pend[i] = res; ws.send(JSON.stringify({ id: i, method, params })); setTimeout(() => { if (pend[i]) { delete pend[i]; res({}); } }, 15000); });
      const texto = async () => (await cdp('Runtime.evaluate', { expression: 'document.body.innerText', returnByValue: true })).result?.result?.value || '';
      const esperar = async (re, ms = 10000) => { const t0 = Date.now(); let t = ''; while (Date.now() - t0 < ms) { t = await texto(); if (re.test(t)) return t; await dormir(250); } return t; };
      await cdp('Page.enable'); await cdp('Runtime.enable');
      for (const ruta of ['/caja/1', '/pantalla']) {
        await cdp('Page.navigate', { url: BASE + ruta });
        const t = await esperar(/Estamos actualizando tu turnero \d+%/);
        check(`${ruta}: muestra "Estamos actualizando tu turnero N%" y el mensaje`, /Estamos actualizando tu turnero \d+%/.test(t) && /No apagues ni cierres/.test(t) && /Mejoras en la pantalla/.test(t), t.slice(0, 160));
        if (ruta === '/caja/1') {
          const r2 = await cdp('Page.captureScreenshot', { format: 'png' }); if (r2.result?.data) fs.writeFileSync(path.join(os.tmpdir(), 'mantenimiento-caja.png'), Buffer.from(r2.result.data, 'base64'));
          const tapa = (await cdp('Runtime.evaluate', { expression: `(() => { const e = document.elementFromPoint(innerWidth / 2, innerHeight - 40); return !!(e && e.closest('.pa-pantalla')); })()`, returnByValue: true })).result?.result?.value;
          check('/caja/1: la pantalla de actualización tapa todo (no se puede tocar el botón de llamar)', tapa === true);
        }
      }
      await cdp('Page.navigate', { url: BASE + '/admin' }); await dormir(2500);
      check('/admin NO se tapa (desde ahí se apaga)', !/Estamos actualizando tu turnero/.test(await texto()));
      await cdp('Page.navigate', { url: BASE + '/caja/1' }); await esperar(/Estamos actualizando tu turnero/);
      seccion('Apagado con el comando "parche off"');
      const off = spawnSync(process.execPath, [path.join(__dirname, '..', '..', 'herramientas', 'parche.js'), 'off'], { env: { ...process.env, TURNERO_URL: BASE, MANTENIMIENTO_TOKEN: TOKEN }, encoding: 'utf8' });
      check('El comando "parche off" lo apaga', /APAGADO/.test(off.stdout), off.stdout + off.stderr);
      check('El comando nunca imprime el token', !(off.stdout + off.stderr).includes(TOKEN));
      const t = await esperar(/Llamar siguiente/i, 12000);
      check('La caja vuelve sola (se recarga y queda lista para llamar)', /Llamar siguiente/i.test(t) && !/Estamos actualizando tu turnero/.test(t), t.slice(0, 120));
    }
    r = await emitir(caja, 'llamar_turno', { caja: 1 });
    check('Ya se puede llamar turnos otra vez', r.ok === true, JSON.stringify(r));
    seccion('Comando "parche on/estado" y apagado automático por tope');
    const on = spawnSync(process.execPath, [path.join(__dirname, '..', '..', 'herramientas', 'parche.js'), 'on', '1'], { env: { ...process.env, TURNERO_URL: BASE, MANTENIMIENTO_TOKEN: TOKEN }, encoding: 'utf8' });
    check('"parche on" lo activa', /ACTIVADO/.test(on.stdout), on.stdout + on.stderr);
    const est = spawnSync(process.execPath, [path.join(__dirname, '..', '..', 'herramientas', 'parche.js'), 'estado'], { env: { ...process.env, TURNERO_URL: BASE }, encoding: 'utf8' });
    check('"parche estado" dice que está activo', /ACTIVO/.test(est.stdout), est.stdout);
    const sinToken = spawnSync(process.execPath, [path.join(__dirname, '..', '..', 'herramientas', 'parche.js'), 'on'], { env: { ...process.env, TURNERO_URL: BASE, MANTENIMIENTO_TOKEN: 'corto' }, cwd: os.tmpdir(), encoding: 'utf8' });
    check('Sin un token válido el comando explica qué falta', /Falta MANTENIMIENTO_TOKEN/.test(sinToken.stdout), sinToken.stdout);
    r = await json('POST', '/api/mantenimiento', { activo: true, minutos: 2, tope: 5 }, { Cookie: ck });
    check('El administrador también lo puede activar desde el panel', r.status === 200 && r.json.mantenimiento.por === 'Laura Martínez' || r.json.mantenimiento?.activo === true, JSON.stringify(r.json));
    const apagado = new Promise(res => { const t = setTimeout(() => res(null), 30000); caja.on('config_actualizada', c => { if (c?.mantenimiento && !c.mantenimiento.activo) { clearTimeout(t); res(c); } }); });
    const c2 = await apagado;
    check('Si nadie lo apaga, se apaga SOLO al llegar al tope (y avisa a cajas y TV)', !!c2, 'no llegó el aviso de apagado');
    r = await emitir(caja, 'llamar_turno', { caja: 1 });
    check('Y el turnero vuelve a funcionar', r.ok === true, JSON.stringify(r));
    check('El servidor no mostró errores', !/Error|Promesa rechazada/i.test(srv.log), srv.log.slice(-300));
  } catch (e) { check('La prueba terminó sin excepciones', false, e.stack); }
  try { ws?.close(); } catch { /* */ } nav?.kill();
  sockets.forEach(s => s.close()); srv.kill();
  console.log(`\n${'═'.repeat(60)}\n Modo actualización: ${ok} correctas, ${fail} fallidas\n${'═'.repeat(60)}`);
  if (fail) console.log('Fallaron:\n - ' + fallos.join('\n - '));
  setTimeout(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* */ } process.exit(fail ? 1 : 0); }, 800);
})();
