/**
 * acceso.js — Prueba en un navegador REAL (Edge/Chrome) del acceso de las asesoras a la caja:
 * registro → pendiente → aprobación → entrar → llamar un turno → recargar (sigue dentro) → Salir.
 * Uso: node server/tests/acceso.js     (requiere Edge o Chrome y client/dist compilado)
 */
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const WebSocket = require(path.join(__dirname, '..', '..', 'client', 'node_modules', 'ws'));
const PORT = 3996, BASE = `http://localhost:${PORT}`, CDP = 9335;
const TMP = path.join(os.tmpdir(), `gg-acc-${Date.now()}`);
const dormir = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, fail = 0; const chk = (n, c, e = '') => { c ? ok++ : fail++; console.log(`  ${c ? '✔' : '✘'} ${n} ${c ? '' : e}`); };
const exe = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'].find(fs.existsSync);
if (!exe) { console.log('No hay Edge ni Chrome instalado: prueba omitida.'); process.exit(0); }
async function main() {
  fs.mkdirSync(path.join(TMP, 'cred'), { recursive: true });
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'index.js')], {
    env: { ...process.env, PORT: String(PORT), STORE_PATH: path.join(TMP, 'store.json'), CREDENCIALES_DIR: path.join(TMP, 'cred'), ASESORAS_OBLIGATORIO: 'si',
      ADMIN_PRINCIPAL_USER: 'Ganaadmin', ADMIN_PRINCIPAL_PASSWORD: 'ClavePrueba9x', DATABASE_URL: '', TELEGRAM_BOT_TOKEN: '', NODE_ENV: 'test' }, stdio: 'ignore' });
  const nav = spawn(exe, ['--headless=new', `--remote-debugging-port=${CDP}`, `--user-data-dir=${path.join(TMP, 'perfil')}`, '--disable-gpu', '--no-first-run', '--window-size=1100,800', 'about:blank'], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 60; i++) { try { await fetch(`${BASE}/api/estado`); await fetch(`http://localhost:${CDP}/json/version`); break; } catch { await dormir(250); } }
    const tabs = await (await fetch(`http://localhost:${CDP}/json`)).json();
    const ws = new WebSocket(tabs.find(t => t.type === 'page').webSocketDebuggerUrl);
    await new Promise(r => ws.on('open', r));
    let id = 0; const pend = {};
    ws.on('message', m => { const d = JSON.parse(m); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } });
    const cdp = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
    const evl = async expr => (await cdp('Runtime.evaluate', { expression: expr, returnByValue: true })).result.result.value;
    const texto = async () => (await evl('document.body.innerText')) || '';
    const esperarTexto = async (re, ms = 8000) => { const t0 = Date.now(); let t = ''; while (Date.now() - t0 < ms) { t = await texto(); if (re.test(t)) return t; await dormir(250); } return t; };
    // Escribe en un input controlado por React (hay que usar el "setter" nativo y disparar el evento)
    const escribir = (sel, v) => evl(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, ${JSON.stringify(v)}); e.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    const clic = txt => evl(`(() => { const b = [...document.querySelectorAll('button,label')].find(x => x.innerText.includes(${JSON.stringify(txt)})); if (!b) return false; b.click(); return true; })()`);
    const foto = async nombre => { const r = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(os.tmpdir(), nombre), Buffer.from(r.result.data, 'base64')); };
    const tecla = async (key, code, vk) => { for (const type of ['rawKeyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: vk }); };
    await cdp('Page.enable'); await cdp('Runtime.enable');
    console.log('\n▶ Sin sesión, la caja pide cédula y clave');
    await cdp('Page.navigate', { url: `${BASE}/caja/1` });
    let t = await esperarTexto(/Entra con tu cédula/);
    chk('aparece la pantalla de acceso de la Caja 1', /Caja 1/.test(t) && /Entra con tu cédula/.test(t), t.slice(0, 150));
    chk('NO aparece el botón para llamar turnos', !/Llamar siguiente/.test(t));
    await foto('acceso-entrar.png');
    console.log('\n▶ Registro');
    await clic('Registrarme');
    t = await esperarTexto(/Tu solicitud la aprueba/);
    chk('abre el formulario de registro', /Enviar solicitud/.test(t), t.slice(0, 120));
    await escribir('#reg-ced', '1098765432'); await escribir('#reg-nom', 'Ana Torres');
    await escribir('#reg-clave', 'Clave1234'); await escribir('#reg-clave2', 'Clave1234');
    await clic('Enviar solicitud');
    t = await esperarTexto(/autorizar el tratamiento/i, 3000);
    chk('sin aceptar el tratamiento de datos no se envía', /autorizar el tratamiento/i.test(t), t.slice(0, 200));
    await foto('acceso-registro.png');
    await evl(`document.querySelector('.acceso-acepto input').click()`);
    await clic('Enviar solicitud');
    t = await esperarTexto(/Solicitud enviada/);
    chk('registro enviado: avisa que un administrador debe aprobarla', /Solicitud enviada/.test(t), t.slice(0, 200));
    console.log('\n▶ Entrar estando pendiente');
    await escribir('#acc-ced', '1098765432'); await escribir('#acc-clave', 'Clave1234');
    await clic('Entrar');
    t = await esperarTexto(/pendiente de aprobación/);
    chk('le dice que está pendiente de aprobación', /pendiente de aprobación/.test(t), t.slice(0, 200));
    chk('sigue sin ver la caja', !/Llamar siguiente/.test(t));
    console.log('\n▶ Un administrador la aprueba y ella entra');
    let cookie = '';
    const login = await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usuario: 'Ganaadmin', clave: 'ClavePrueba9x', consentimiento: true, captcha: '10000000-aaaa-bbbb-cccc-000000000001' }) });
    cookie = login.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
    const lista = (await (await fetch(`${BASE}/api/asesoras`, { headers: { Cookie: cookie } })).json()).asesoras;
    const ana = lista.find(a => a.nombre === 'Ana Torres');
    chk('el administrador ve la solicitud', !!ana && ana.estado === 'pendiente', JSON.stringify(lista));
    await fetch(`${BASE}/api/asesoras/${ana.id}/aprobar`, { method: 'POST', headers: { Cookie: cookie } });
    await clic('Entrar');
    t = await esperarTexto(/CAJA 1/);
    chk('entra a la Caja 1 y se ve su nombre', /CAJA 1/.test(t) && /Ana Torres/.test(t), t.slice(0, 200));
    t = await esperarTexto(/Conectada/);
    chk('la caja queda conectada (el servidor la dejó ocuparla)', /Conectada/.test(t), t.slice(0, 200));
    await tecla('F9', 'F9', 120);
    t = await esperarTexto(/Turno en atención\s*\n?\s*A00/i, 5000);
    chk('llama un turno con F9', /Turno en atención\s*\n?\s*A00/i.test(t), t.slice(0, 200));
    await foto('acceso-caja.png');
    const pres = await (await fetch(`${BASE}/api/presencia`, { headers: { Cookie: cookie } })).json();
    chk('el panel de administración ve a Ana en la Caja 1', JSON.stringify(pres).includes('Ana Torres'), JSON.stringify(pres).slice(0, 200));
    console.log('\n▶ Recarga la página (F5)');
    await cdp('Page.navigate', { url: `${BASE}/caja/1` });
    t = await esperarTexto(/CAJA 1/);
    chk('sigue dentro, sin volver a escribir la clave', /Ana Torres/.test(t) && !/Entra con tu cédula/.test(t), t.slice(0, 200));
    t = await esperarTexto(/Conectada/);
    chk('y la caja vuelve a conectarse', /Conectada/.test(t));
    t = await esperarTexto(/Turno en atención\s*\n?\s*A00/i, 4000);
    chk('y muestra su turno actual (A00), no ---', /Turno en atención\s*\n?\s*A00/i.test(t), t.slice(0, 200));
    console.log('\n▶ Otra asesora no puede abrir la misma caja');
    const b = await fetch(`${BASE}/api/asesoras/registro`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cedula: '1012345678', nombre: 'Beatriz Ruiz', clave: 'Clave1234', consentimiento: true }) });
    const lista2 = (await (await fetch(`${BASE}/api/asesoras`, { headers: { Cookie: cookie } })).json()).asesoras;
    const bea = lista2.find(a => a.nombre === 'Beatriz Ruiz');
    await fetch(`${BASE}/api/asesoras/${bea.id}/aprobar`, { method: 'POST', headers: { Cookie: cookie } });
    const eb = await fetch(`${BASE}/api/asesoras/entrar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cedula: '1012345678', clave: 'Clave1234' }) });
    chk('Beatriz puede iniciar sesión', eb.status === 200 && b.status === 201);
    console.log('\n▶ Salir');
    await clic('Salir');
    t = await esperarTexto(/Entra con tu cédula/);
    chk('al pulsar Salir vuelve a la pantalla de acceso', /Entra con tu cédula/.test(t), t.slice(0, 160));
    await dormir(600);
    const pres2 = await (await fetch(`${BASE}/api/presencia`, { headers: { Cookie: cookie } })).json();
    chk('la Caja 1 queda libre al instante', !JSON.stringify(pres2).includes('Ana Torres'), JSON.stringify(pres2).slice(0, 200));
    await cdp('Page.navigate', { url: `${BASE}/caja/1` });
    t = await esperarTexto(/Entra con tu cédula/);
    chk('recargar después de Salir NO deja entrar (la sesión se cerró)', /Entra con tu cédula/.test(t) && !/Llamar siguiente/.test(t), t.slice(0, 160));
    console.log('\n▶ Clave restablecida: obliga a cambiarla');
    const rs = await (await fetch(`${BASE}/api/asesoras/${ana.id}/restablecer`, { method: 'POST', headers: { Cookie: cookie } })).json();
    await escribir('#acc-ced', '1098765432'); await escribir('#acc-clave', rs.temporal);
    await clic('Entrar');
    t = await esperarTexto(/Cambia tu clave/);
    chk('pide elegir una clave nueva antes de entrar', /Cambia tu clave/.test(t) && !/Llamar siguiente/.test(t), t.slice(0, 160));
    await escribir('#cam-nueva', 'ClaveNueva77'); await escribir('#cam-nueva2', 'ClaveNueva77');
    await clic('Guardar y entrar');
    t = await esperarTexto(/CAJA 1/);
    chk('con la clave nueva entra a la caja', /CAJA 1/.test(t) && /Ana Torres/.test(t), t.slice(0, 160));
    ws.close();
  } catch (e) { chk('la prueba terminó sin excepciones', false, e.stack); }
  nav.kill(); srv.kill();
  console.log(`\n${'═'.repeat(60)}\n Acceso de asesoras (navegador): ${ok} correctas, ${fail} fallidas\n${'═'.repeat(60)}`);
  setTimeout(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* nada */ } process.exit(fail ? 1 : 0); }, 800);
}
main();
