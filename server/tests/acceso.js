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
      ADMIN_PRINCIPAL_USER: 'Ganaadmin', ADMIN_PRINCIPAL_PASSWORD: 'ClavePrueba9x', DATABASE_URL: '', TELEGRAM_BOT_TOKEN: '', NODE_ENV: 'test' }, stdio: ['ignore', fs.openSync(path.join(os.tmpdir(), 'acceso-servidor.log'), 'w'), fs.openSync(path.join(os.tmpdir(), 'acceso-servidor.log'), 'a')] });
  const nav = spawn(exe, ['--headless=new', `--remote-debugging-port=${CDP}`, `--user-data-dir=${path.join(TMP, 'perfil')}`, '--disable-gpu', '--no-first-run', '--window-size=1100,800', 'about:blank'], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 60; i++) { try { await fetch(`${BASE}/api/estado`); await fetch(`http://localhost:${CDP}/json/version`); break; } catch { await dormir(250); } }
    const tabs = await (await fetch(`http://localhost:${CDP}/json`)).json();
    const ws = new WebSocket(tabs.find(t => t.type === 'page').webSocketDebuggerUrl);
    await new Promise(r => ws.on('open', r));
    let id = 0; const pend = {};
    const tramas = [];
    ws.on('message', m => { const d = JSON.parse(m); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; }
      if (d.method === 'Network.webSocketFrameSent' || d.method === 'Network.webSocketFrameReceived') { const p = String(d.params?.response?.payloadData || ''); if (/identificar|config_actualizada|fuera|^43/.test(p)) tramas.push((d.method.endsWith('Sent') ? '>> ' : '<< ') + p.slice(0, 150)); }
      if (d.method === 'Runtime.exceptionThrown') tramas.push('EXC ' + JSON.stringify(d.params.exceptionDetails).slice(0, 300));
      if (d.method === 'Runtime.consoleAPICalled' && /error|warn/.test(d.params.type)) tramas.push('CONSOLE ' + JSON.stringify(d.params.args.map(x => x.value ?? x.description)).slice(0, 300));
      if (d.method === 'Network.webSocketCreated' || d.method === 'Network.webSocketClosed') tramas.push(d.method); });
    // Cada orden tiene tiempo límite: si el navegador se queda pensando (p. ej. con la voz de la TV), la prueba sigue y lo reporta
    const cdp = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); setTimeout(() => { if (pend[i]) { delete pend[i]; r({ result: { result: {} } }); } }, 10000); });
    const evl = async expr => (await cdp('Runtime.evaluate', { expression: expr, returnByValue: true })).result.result.value;
    const texto = async () => (await evl('document.body.innerText')) || '';
    const esperarTexto = async (re, ms = 8000) => { const t0 = Date.now(); let t = ''; while (Date.now() - t0 < ms) { t = await texto(); if (re.test(t)) return t; await dormir(250); } return t; };
    // Escribe en un input controlado por React (hay que usar el "setter" nativo y disparar el evento)
    const escribir = (sel, v) => evl(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, ${JSON.stringify(v)}); e.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    const clic = txt => evl(`(() => { const b = [...document.querySelectorAll('button,label')].find(x => x.innerText.includes(${JSON.stringify(txt)})); if (!b) return false; b.click(); return true; })()`);
    // El PIN son 4 casillas (ids base-0 … base-3)
    const escribirPin = async (base, pin) => { for (let k = 0; k < 4; k++) await escribir(`${base}-${k}`, String(pin)[k]); };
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
    await escribirPin('#reg-pin', '4827');
    await clic('Enviar solicitud');
    t = await esperarTexto(/autorizar el tratamiento/i, 3000);
    chk('sin aceptar el tratamiento de datos no se envía', /autorizar el tratamiento/i.test(t), t.slice(0, 200));
    await foto('acceso-registro.png');
    await evl(`document.querySelector('.acceso-acepto input').click()`);
    await clic('Enviar solicitud');
    t = await esperarTexto(/Solicitud enviada/);
    chk('registro enviado: avisa que un administrador debe aprobarla', /Solicitud enviada/.test(t), t.slice(0, 200));
    console.log('\n▶ Entrar estando pendiente');
    await escribir('#acc-ced', '1098765432'); await escribirPin('#acc-pin', '4827'); await clic('Entrar');
    t = await esperarTexto(/pendiente de aprobación/);
    chk('le dice que está pendiente de aprobación', /pendiente de aprobación/.test(t), t.slice(0, 200));
    chk('sigue sin ver la caja', !/Llamar siguiente/.test(t));
    await cdp('Page.navigate', { url: `${BASE}/caja/1` });
    t = await esperarTexto(/sigue pendiente/i);
    chk('al volver más tarde, la pantalla le recuerda que su solicitud sigue pendiente', /Ana, tu solicitud sigue pendiente/.test(t), t.slice(0, 200));
    console.log('\n▶ Un administrador la aprueba y ella entra');
    let cookie = '';
    const login = await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usuario: 'Ganaadmin', clave: 'ClavePrueba9x', consentimiento: true, captcha: '10000000-aaaa-bbbb-cccc-000000000001' }) });
    cookie = login.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
    const lista = (await (await fetch(`${BASE}/api/asesoras`, { headers: { Cookie: cookie } })).json()).asesoras;
    const ana = lista.find(a => a.nombre === 'Ana Torres');
    chk('el administrador ve la solicitud', !!ana && ana.estado === 'pendiente', JSON.stringify(lista));
    await fetch(`${BASE}/api/asesoras/${ana.id}/aprobar`, { method: 'POST', headers: { Cookie: cookie } });
    await escribir('#acc-ced', '1098765432');   // la pantalla se recargó para ver el aviso de pendiente: la cédula está vacía
    await escribirPin('#acc-pin', '4827'); await clic('Entrar');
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
    console.log('\n▶ Cada asesora tiene SU caja');
    await cdp('Page.navigate', { url: `${BASE}/caja/2` });
    await dormir(2500);
    const rutaAjena = await evl('location.pathname');
    t = await esperarTexto(/CAJA 1/);
    chk('al abrir el enlace de otra caja, la lleva a la suya (Caja 1)', rutaAjena === '/caja/1' && /CAJA 1/.test(t), rutaAjena + ' · ' + t.slice(0, 100));
    chk('con sesión abierta no se ve "← Inicio": no puede dejar su caja', !/Inicio/.test(t), t.slice(0, 120));
    await cdp('Page.navigate', { url: `${BASE}/` }); await dormir(2500);
    const rutaInicio = await evl('location.pathname');
    chk('la página de inicio "/" la lleva directo a SU caja (no le muestra el selector de cajas)', rutaInicio === '/caja/1', rutaInicio);
    console.log('\n▶ Otra asesora no puede abrir la misma caja');
    const b = await fetch(`${BASE}/api/asesoras/registro`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cedula: '1012345678', nombre: 'Beatriz Ruiz', clave: '4827', consentimiento: true }) });
    const lista2 = (await (await fetch(`${BASE}/api/asesoras`, { headers: { Cookie: cookie } })).json()).asesoras;
    const bea = lista2.find(a => a.nombre === 'Beatriz Ruiz');
    await fetch(`${BASE}/api/asesoras/${bea.id}/aprobar`, { method: 'POST', headers: { Cookie: cookie } });
    const eb = await fetch(`${BASE}/api/asesoras/entrar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cedula: '1012345678', clave: '4827' }) });
    chk('Beatriz puede iniciar sesión', eb.status === 200 && b.status === 201);
    console.log('\n▶ La sesión sigue aunque se cierre el navegador');
    const cookies = (await cdp('Network.getCookies', { urls: [BASE] })).result?.cookies || [];
    const ck = cookies.find(c => c.name === 'gg_as');
    chk('la cookie de la asesora es persistente (meses), no de "solo mientras el navegador está abierto"', !!ck && ck.session === false && ck.expires * 1000 - Date.now() > 90 * 86400_000, JSON.stringify(ck && { session: ck.session, expires: ck.expires }));
    chk('y es HttpOnly (la página no puede leerla)', !!ck && ck.httpOnly === true);
    console.log('\n▶ Salir');
    await clic('Salir');
    t = await esperarTexto(/Entra con tu cédula/);
    chk('al pulsar Salir vuelve a la pantalla de acceso', /Entra con tu cédula/.test(t), t.slice(0, 160));
    chk('y ya no le recuerda una solicitud pendiente (ya la aprobaron)', !/sigue pendiente/.test(t), t.slice(0, 160));
    await dormir(600);
    const pres2 = await (await fetch(`${BASE}/api/presencia`, { headers: { Cookie: cookie } })).json();
    chk('la Caja 1 queda libre al instante', !JSON.stringify(pres2).includes('Ana Torres'), JSON.stringify(pres2).slice(0, 200));
    await cdp('Page.navigate', { url: `${BASE}/caja/1` });
    t = await esperarTexto(/Entra con tu cédula/);
    chk('recargar después de Salir NO deja entrar (la sesión se cerró)', /Entra con tu cédula/.test(t) && !/Llamar siguiente/.test(t), t.slice(0, 160));
    console.log('\n▶ "¿Olvidaste tu clave?" desde la caja');
    await clic('¿Olvidaste tu PIN?');
    t = await esperarTexto(/Avisar al administrador/i, 4000);
    chk('abre la pantalla "Olvidé mi clave"', /Olvidé mi PIN/i.test(t) && /PIN temporal/i.test(t), t.slice(0, 160));
    await escribir('#olv-ced', '1098765432'); await clic('Avisar al administrador');
    t = await esperarTexto(/ya se avisó al administrador/i, 6000);
    chk('le responde que se avisó al administrador (sin revelar si la cédula existe)', /ya se avisó al administrador/i.test(t) && /Entra con tu cédula/i.test(t), t.slice(0, 200));
    const listaOlv = (await (await fetch(`${BASE}/api/asesoras`, { headers: { Cookie: cookie } })).json()).asesoras;
    chk('el panel recibe la marca "pidió restablecer su clave"', !!listaOlv.find(x => x.nombre === 'Ana Torres')?.claveSolicitada);
    console.log('\n▶ Después de Salir, el autocompletado del navegador NO la vuelve a meter');
    const tipos = await evl(`[...document.querySelectorAll('.acceso-tarjeta input')].map(i => i.id + ':' + i.type + ':' + (i.autocomplete || '')).join(' ')`);
    chk('la pantalla de acceso no tiene campos de tipo contraseña (Edge/Chrome no guardan ni rellenan el PIN)', !/:password:/.test(tipos), tipos);
    chk('la cédula no se ofrece como "usuario" al administrador de contraseñas', !/acc-ced:[^ ]*:username/.test(tipos), tipos);
    // Con el PIN bueno tampoco entra sola: hay que pulsar "Entrar" (igual que cuando está malo)
    await escribir('#acc-ced', '1098765432'); await escribirPin('#acc-pin', '4827');
    await dormir(2000); t = await texto();
    chk('con el PIN BUENO escrito, NO entra sola: espera a que pulse "Entrar" (igual que con el malo)', /Entra con tu cédula/.test(t) && !/Llamar siguiente/i.test(t) && !/incorrectos/.test(t), t.slice(0, 160));
    await clic('Entrar'); t = await esperarTexto(/CAJA 1/);
    chk('al pulsar "Entrar" con el PIN bueno, entra', /CAJA 1/.test(t), t.slice(0, 120));
    await clic('Salir'); await esperarTexto(/Entra con tu cédula/); await dormir(600);
    await escribir('#acc-ced', '1098765432'); await escribirPin('#acc-pin', '1357'); await clic('Entrar');
    t = await esperarTexto(/incorrectos/);
    chk('con el PIN MALO y "Entrar" sale el error y el botón sigue ahí', /Cédula o PIN incorrectos/.test(t) && /Entrar/.test(t), t.slice(0, 160));
    await escribirPin('#acc-pin', '4827'); await clic('Entrar');
    t = await esperarTexto(/CAJA 1/);
    chk('después del error, escribe el PIN bueno, pulsa "Entrar" y entra (mismo camino)', /CAJA 1/.test(t), t.slice(0, 120));
    await clic('Salir'); await esperarTexto(/Entra con tu cédula/); await dormir(600);
    // Simula lo que hace el autocompletado: escribe la cédula y TODO el PIN guardado de golpe en la primera casilla
    await escribir('#acc-ced', '1098765432'); await escribir('#acc-pin-0', '4827');
    await dormir(2500);
    t = await texto();
    chk('si el navegador rellena el PIN solo, NO entra sin que ella lo decida (sigue en la pantalla de acceso)', /Entra con tu cédula/.test(t) && !/Llamar siguiente/i.test(t), t.slice(0, 160));
    await clic('Entrar');
    t = await esperarTexto(/CAJA 1/);
    chk('y si ella pulsa Entrar, sí entra', /CAJA 1/.test(t), t.slice(0, 120));
    await clic('Salir'); await esperarTexto(/Entra con tu cédula/); await dormir(600);
    console.log('\n▶ Clave restablecida: obliga a cambiarla');
    const rs = await (await fetch(`${BASE}/api/asesoras/${ana.id}/restablecer`, { method: 'POST', headers: { Cookie: cookie } })).json();
    await escribir('#acc-ced', '1098765432'); await escribirPin('#acc-pin', rs.temporal); await clic('Entrar');
    t = await esperarTexto(/Cambia tu PIN/);
    chk('pide elegir una clave nueva antes de entrar', /Cambia tu PIN/.test(t) && !/Llamar siguiente/.test(t), t.slice(0, 160));
    await escribirPin('#cam-pin', '6153');
    await clic('Guardar y entrar');
    t = await esperarTexto(/CAJA 1/);
    chk('con la clave nueva entra a la caja', /CAJA 1/.test(t) && /Ana Torres/.test(t), t.slice(0, 160));
    console.log('\n▶ Panel de administración: aprobar una asesora desde la pantalla');
    await fetch(`${BASE}/api/asesoras/registro`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cedula: '1055555555', nombre: 'Carla Mejía', clave: '4827', consentimiento: true }) });
    const [ckN, ...ckV] = cookie.split(';')[0].split('=');
    await cdp('Network.enable');
    await cdp('Network.setCookie', { name: ckN.trim(), value: ckV.join('='), url: BASE });
    await cdp('Page.navigate', { url: `${BASE}/admin` });
    t = await esperarTexto(/Carla Mejía/, 10000);
    await esperarTexto(/Descargar respaldo/i, 10000); t = await texto();   // el bloque de seguridad carga un instante después
    chk('el panel muestra la sección Asesoras con la solicitud pendiente', /Asesoras/i.test(t) && /Carla Mejía/.test(t) && /Por aprobar/i.test(t), t.slice(0, 160));
    chk('muestra la sección Seguridad y horario', /Seguridad y horario/i.test(t) && /Exigir cédula y PIN/i.test(t) && /El servidor ve tu IP como/i.test(t) && /Descargar respaldo/i.test(t));
    chk('no muestra la cédula completa', !t.includes('1055555555') && /···555/.test(t));
    await evl(`document.querySelector('#gestion-asesoras').scrollIntoView()`); await dormir(300);
    await foto('panel-asesoras.png');
    await evl(`document.querySelector('#seguridad-horario').scrollIntoView()`); await dormir(300);
    await foto('panel-seguridad.png');
    await evl(`[...document.querySelectorAll('#gestion-asesoras button')].find(b => b.innerText.includes('Aprobar')).click()`);
    t = await esperarTexto(/Carla Mejía aprobada/, 6000);
    chk('al pulsar Aprobar aparece el aviso y queda activa', /Carla Mejía aprobada/i.test(t) && /Activa/i.test(t), t.slice(0, 200));
    console.log('\n▶ Fuera del horario de servicio');
    const hh = new Date(Date.now() - 5 * 3600_000), mm = hh.getUTCHours() * 60 + hh.getUTCMinutes();
    const cerrado = mm < 720 ? ['20:00', '21:00'] : ['01:00', '02:00'];
    const rs2 = await fetch(`${BASE}/api/seguridad`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ horario: { activo: true, inicio: cerrado[0], fin: cerrado[1] } }) });
    chk('el administrador pone un horario que deja el turnero cerrado', rs2.status === 200);
    // La TV se abre en OTRA pestaña (su voz puede trabar la pestaña principal en el navegador sin ventana) y se cierra al terminar
    if (process.env.SIN_TV) { console.log('(sin TV)'); } else {
    const tv = await (await fetch(`http://localhost:${CDP}/json/new?${encodeURIComponent(BASE + '/pantalla')}`, { method: 'PUT' })).json();
    const wsTv = new WebSocket(tv.webSocketDebuggerUrl); await new Promise(r => wsTv.on('open', r));
    let idTv = 0; const pendTv = {};
    wsTv.on('message', m => { const d = JSON.parse(m); if (d.id && pendTv[d.id]) { pendTv[d.id](d); delete pendTv[d.id]; } });
    const cdpTv = (method, params = {}) => new Promise(r => { const i = ++idTv; pendTv[i] = r; wsTv.send(JSON.stringify({ id: i, method, params })); setTimeout(() => { if (pendTv[i]) { delete pendTv[i]; r({ result: { result: {} } }); } }, 10000); });
    let tTv = ''; for (let i = 0; i < 30 && !/Fuera de servicio/.test(tTv); i++) { await dormir(300); tTv = (await cdpTv('Runtime.evaluate', { expression: 'document.body ? document.body.innerText : ""', returnByValue: true })).result?.result?.value || ''; }
    chk('la TV muestra "Fuera de servicio" y el horario', /Fuera de servicio/.test(tTv) && /Atendemos de/.test(tTv), tTv.slice(0, 160));
    const fotoTv = await cdpTv('Page.captureScreenshot', { format: 'png' });
    if (fotoTv.result?.data) fs.writeFileSync(path.join(os.tmpdir(), 'tv-fuera.png'), Buffer.from(fotoTv.result.data, 'base64'));
    wsTv.close(); await fetch(`http://localhost:${CDP}/json/close/${tv.id}`).catch(() => {});
    await cdp('Page.bringToFront'); await cdp('Emulation.setFocusEmulationEnabled', { enabled: true }); await dormir(300);
    }
    await cdp('Page.navigate', { url: `${BASE}/caja/1` });
    await esperarTexto(/Entra con tu cédula/, 6000);
    await escribir('#acc-ced', '1055555555'); await escribirPin('#acc-pin', '4827'); await clic('Entrar');
    t = await esperarTexto(/fuera de servicio/i, 8000);
    chk('la caja avisa que el turnero está fuera de servicio', /fuera de servicio/i.test(t) && /Atendemos de/.test(t), t.slice(0, 200));
    await fetch(`${BASE}/api/seguridad`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ horario: { activo: false, inicio: '05:30', fin: '22:00' } }) });
    const t0r = Date.now();
    for (let i = 0; i < 120; i++) { t = await texto(); if (!/fuera de servicio/i.test(t) && /Turno en atención/i.test(t)) break; await dormir(250); }   // el texto de la caja está detrás del aviso: hay que esperar a que el aviso se quite
    console.log(`   (se reactivó en ${Math.round((Date.now() - t0r) / 1000)} s)`);
    chk('al abrir el horario, la caja se reactiva sola, sin recargar', /Turno en atención/i.test(t) && !/fuera de servicio/i.test(t), t.slice(0, 200) + '\n' + tramas.slice(-12).join('\n') + '\nPRESENCIA: ' + JSON.stringify((await (await fetch(`${BASE}/api/presencia`, { headers: { Cookie: cookie } })).json()).cajas?.[1]) + '\nCONECTADO: ' + (await evl('document.querySelector(\'.badge-conn\')?.innerText')) + '\nDIALOGO: ' + (await evl('JSON.stringify(document.querySelector(\'.caja-bloqueo\')?.dataset)')));
    console.log('\n▶ Aviso de cookies en el celular');
    await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await cdp('Page.navigate', { url: `${BASE}/caja/1` }); await dormir(2000);
    const prop = await evl(`(() => { const b = document.querySelector('.cookie-banner'); return b ? b.getBoundingClientRect().height / window.innerHeight : null; })()`);
    chk('el aviso de cookies ocupa menos del 25 % de la pantalla del celular', prop !== null && prop < 0.25, String(prop));
    await clic('Ver más'); await dormir(300);
    const abierto = await evl(`(() => { const p = document.querySelector('.cookie-text p'); return p ? p.getBoundingClientRect().height : 0; })()`);
    chk('con "Ver más" se puede leer el texto completo', abierto > 80, String(abierto));
    ws.close();
  } catch (e) { chk('la prueba terminó sin excepciones', false, e.stack); }
  nav.kill(); srv.kill();
  console.log(`\n${'═'.repeat(60)}\n Acceso de asesoras (navegador): ${ok} correctas, ${fail} fallidas\n${'═'.repeat(60)}`);
  setTimeout(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* nada */ } process.exit(fail ? 1 : 0); }, 800);
}
main();
