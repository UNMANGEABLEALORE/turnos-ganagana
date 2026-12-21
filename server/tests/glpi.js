process.env.ASESORAS_OBLIGATORIO = process.env.ASESORAS_OBLIGATORIO || 'no';   // estas pruebas usan las cajas sin inicio de sesión de asesora (lo prueba asesoras.js)
/**
 * glpi.js — Integración con GLPI contra un GLPI SIMULADO (API REST: initSession, Ticket, ITILFollowup, killSession).
 * No toca ningún GLPI real. Uso: node server/tests/glpi.js
 *   · El ticket se crea solo cuando la asesora pide ayuda (con su categoría, urgencia y datos)
 *   · El texto de la asesora se escapa (no se puede inyectar HTML en GLPI) y los tokens nunca aparecen en los logs
 *   · Si GLPI falla (error, tokens malos), la ayuda sale igual, el ticket se reintenta solo y nunca se duplica
 *   · Seguimientos al tomar / resolver, sesiones siempre cerradas, y reglas de seguridad de la dirección
 */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs'), os = require('os'), path = require('path');
let ioc;
try { ioc = require('socket.io-client'); } catch { ioc = require(path.join(__dirname, '..', '..', 'client', 'node_modules', 'socket.io-client')); }

const PORT = 3958, BASE = `http://localhost:${PORT}`, GLPI_PORT = 3959, CAP = '10000000-aaaa-bbbb-cccc-000000000001', CLAVE = 'ClavePrueba9x';
const APP = 'APP-TOKEN-PRUEBA-1234', USER = 'USER-TOKEN-PRUEBA-5678';
const TMP = path.join(os.tmpdir(), `gg-glpi-${Date.now()}`);
const dormir = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, fail = 0; const fallos = [];
const check = (n, c, e = '') => { c ? ok++ : (fail++, fallos.push(n)); console.log(`  ${c ? '✔' : '✘'} ${n} ${c ? '' : e}`); };
const seccion = t => console.log(`\n▶ ${t}`);

// ── GLPI simulado ─────────────────────────────────────────────────────────────
const glpi = { tickets: [], seguimientos: [], sesionesAbiertas: 0, sesionesCerradas: 0, falla: false, activas: new Set(), ultimoHeaders: null };
const servidorGlpi = http.createServer((req, res) => {
  let cuerpo = ''; req.on('data', d => cuerpo += d); req.on('end', () => {
    const responder = (o, st = 200) => { res.writeHead(st, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    const url = req.url.split('?')[0];
    if (!url.startsWith('/apirest.php/')) return responder(['ERROR_ROUTE'], 404);
    const ruta = url.slice('/apirest.php'.length);
    if (req.headers['app-token'] !== APP) return responder(['ERROR_WRONG_APP_TOKEN_PARAMETER', 'parámetro app-token incorrecto'], 400);
    if (ruta === '/initSession') {
      if (req.headers.authorization !== `user_token ${USER}`) return responder(['ERROR_GLPI_LOGIN', 'usuario o contraseña incorrectos'], 401);
      const s = 'sesion-' + (++glpi.sesionesAbiertas); glpi.activas.add(s);
      return responder({ session_token: s });
    }
    if (!glpi.activas.has(req.headers['session-token'])) return responder(['ERROR_SESSION_TOKEN_INVALID', 'sesión inválida'], 401);
    if (ruta === '/killSession') { glpi.activas.delete(req.headers['session-token']); glpi.sesionesCerradas++; return responder({}); }
    if (glpi.falla) return responder(['ERROR_GLPI_ADD', 'falla simulada'], 500);
    const body = cuerpo ? JSON.parse(cuerpo) : {};
    if (ruta === '/Ticket' && req.method === 'POST') { const t = { id: glpi.tickets.length + 100, input: body.input }; glpi.tickets.push(t); glpi.ultimoHeaders = req.headers; return responder({ id: t.id, message: 'Item successfully added' }, 201); }
    if (ruta === '/ITILFollowup' && req.method === 'POST') { glpi.seguimientos.push(body.input); return responder({ id: glpi.seguimientos.length }, 201); }
    responder(['ERROR_ITEMTYPE_NOT_FOUND_NOR_COMMONITEMTYPE'], 400);
  });
});

function arrancar(extra = {}) {
  const p = spawn(process.execPath, [path.join(__dirname, '..', 'index.js')], {
    env: { ...process.env, PORT: String(PORT), STORE_PATH: path.join(TMP, 'store.json'), CREDENCIALES_DIR: path.join(TMP, 'cred'), DATABASE_URL: '', NODE_ENV: 'test',
      TELEGRAM_BOT_TOKEN: '', RECAPTCHA_SITEKEY: '', RECAPTCHA_SECRET: '', AYUDA_ESPERA_MS: '300', AYUDA_REVISAR_MS: '500', GLPI_REINTENTO_MS: '1000',
      GLPI_URL: `http://localhost:${GLPI_PORT}`, GLPI_APP_TOKEN: APP, GLPI_USER_TOKEN: USER, GLPI_ENTIDAD_ID: '2', GLPI_CATEGORIA_ID: '15', ...extra },
    stdio: ['ignore', 'pipe', 'pipe'] });
  p.log = ''; p.stdout.on('data', d => p.log += d); p.stderr.on('data', d => p.log += d);
  return p;
}
const esperar = async () => { for (let i = 0; i < 80; i++) { try { if ((await fetch(`${BASE}/api/salud`)).ok) return true; } catch {} await dormir(250); } return false; };
const parar = async p => { if (!p || p.exitCode !== null) return; await new Promise(r => { p.on('exit', r); p.kill('SIGKILL'); setTimeout(r, 3000); }); await dormir(300); };
const login = async () => (((await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ usuario: 'Ganaadmin', clave: CLAVE, captcha: CAP, consentimiento: true }) })).headers.get('set-cookie') || '').split(';')[0]);
const conectar = () => new Promise((res, rej) => { const s = ioc(BASE, { transports: ['websocket'], forceNew: true, reconnection: false }); s.once('connect', () => res(s)); s.once('connect_error', rej); });
const emitir = (s, ev, d) => new Promise(r => { const t = setTimeout(() => r({ timeout: true }), 4000); s.emit(ev, d, x => { clearTimeout(t); r(x || {}); }); });
async function esperarCond(fn, ms = 6000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { const v = await fn(); if (v) return v; } catch {} await dormir(150); } return null; }
const ayudas = async ck => (await (await fetch(`${BASE}/api/novedades`, { headers: { cookie: ck } })).json()).novedades;

async function main() {
  fs.mkdirSync(path.join(TMP, 'cred'), { recursive: true });
  fs.writeFileSync(path.join(TMP, 'cred', 'administradores.json'), JSON.stringify([{ usuario: 'Ganaadmin', clave: CLAVE, nombre: 'Laura Martínez', principal: true }]));
  await new Promise(r => servidorGlpi.listen(GLPI_PORT, r));
  let srv = null; const sockets = [];
  try {
    // ── Reglas de seguridad de la dirección (sin servidor) ────────────────────
    seccion('Configuración y seguridad de la dirección de GLPI');
    const G = require('../services/glpi.service');
    const guardado = { ...process.env };
    const con = (env, fn) => { Object.assign(process.env, { GLPI_URL: '', GLPI_APP_TOKEN: '', GLPI_USER_TOKEN: '', NODE_ENV: 'test' }, env); try { return fn(); } finally { for (const k of Object.keys(env)) process.env[k] = guardado[k] ?? ''; } };
    check('sin las 3 variables la integración está APAGADA', con({}, () => G.activo()) === false && con({ GLPI_URL: 'https://glpi.x.com', GLPI_APP_TOKEN: 'a' }, () => G.activo()) === false);
    check('con https y los 3 datos queda activa', con({ GLPI_URL: 'https://glpi.empresa.com/', GLPI_APP_TOKEN: 'a', GLPI_USER_TOKEN: 'b' }, () => G.activo()) === true);
    check('en PRODUCCIÓN una dirección http:// se rechaza (los tokens viajarían sin cifrar)', con({ NODE_ENV: 'production', GLPI_URL: 'http://glpi.empresa.com', GLPI_APP_TOKEN: 'a', GLPI_USER_TOKEN: 'b' }, () => G.activo()) === false);
    check('una dirección rara (texto, javascript:, file:) se rechaza', ['hola mundo', 'javascript:alert(1)', 'file:///etc/passwd', 'ftp://x.com'].every(u => con({ GLPI_URL: u, GLPI_APP_TOKEN: 'a', GLPI_USER_TOKEN: 'b' }, () => G.activo()) === false));
    check('acepta la dirección con o sin /apirest.php al final', con({ GLPI_URL: 'https://g.com/apirest.php', GLPI_APP_TOKEN: 'a', GLPI_USER_TOKEN: 'b' }, () => G.config().base) === 'https://g.com/apirest.php' &&
      con({ GLPI_URL: 'https://g.com/glpi', GLPI_APP_TOKEN: 'a', GLPI_USER_TOKEN: 'b' }, () => G.config().base) === 'https://g.com/glpi/apirest.php');
    const t = con({ GLPI_URL: 'https://g.com', GLPI_APP_TOKEN: 'a', GLPI_USER_TOKEN: 'b' }, () => G.armarTicket({ id: 1, caja: 2, turno: 7, categoria: 'X'.repeat(300), bloquea: true, descripcion: '<script>alert(1)</script> & "comillas"', creadoEn: new Date().toISOString() }, G.config()));
    check('el texto de la asesora se ESCAPA en el ticket (no se puede inyectar HTML en GLPI)', !/<script>/.test(t.content) && t.content.includes('&lt;script&gt;') && t.content.includes('&amp;') && t.content.includes('&quot;comillas&quot;'), t.content);
    check('el título del ticket no pasa de 200 caracteres y la urgencia sube si la caja se detiene', t.name.length <= 200 && t.urgency === 4);

    // ── Ticket automático ─────────────────────────────────────────────────────
    seccion('Ticket automático al pedir ayuda');
    srv = arrancar();
    check('el servidor arranca con GLPI configurado', await esperar(), srv.log.slice(-400));
    const ck = await login();
    const c1 = await conectar(); sockets.push(c1);
    await emitir(c1, 'identificar', { tipo: 'caja', caja: 1, clientId: 'eq-1' });
    const ll = await emitir(c1, 'llamar_turno', { caja: 1 });
    await dormir(450);
    const a1 = await emitir(c1, 'pedir_ayuda', { caja: 1, categoria: 'sistema', texto: 'No carga <b>nada</b>' });
    check('la asesora recibe su confirmación sin esperar a GLPI', a1.ok === true);
    const tk = await esperarCond(() => glpi.tickets[0]);
    check('se crea UN ticket en GLPI', !!tk && glpi.tickets.length === 1);
    check('el ticket trae título con caja y categoría, tipo incidente, urgencia alta (bloquea), entidad y categoría ITIL de la configuración',
      tk && tk.input.name === '[Turnero] Caja 1 · Falla del sistema / no puedo atender' && tk.input.type === 1 && tk.input.urgency === 4 && tk.input.entities_id === 2 && tk.input.itilcategories_id === 15, JSON.stringify(tk?.input).slice(0, 300));
    check('el contenido tiene caja, turno, hora y el mensaje ESCAPADO', tk && /Caja: <b>1<\/b>/.test(tk.input.content) && new RegExp(`Turno ${ll.turno}`).test(tk.input.content) && /detenida/.test(tk.input.content) && tk.input.content.includes('&lt;b&gt;nada&lt;/b&gt;') && !/<b>nada/.test(tk.input.content), tk?.input.content);
    check('se enviaron el token de aplicación y la sesión (nunca el token de usuario en el ticket)', glpi.ultimoHeaders['app-token'] === APP && /^sesion-/.test(glpi.ultimoHeaders['session-token']) && !JSON.stringify(tk).includes(USER));
    const ay = (await esperarCond(async () => { const l = await ayudas(ck); return l[0]?.glpiTicket ? l : null; }))?.[0];
    check('la ayuda guarda el número de ticket y el estado "creado" (el panel lo muestra)', ay && ay.glpiTicket === String(tk.id) && ay.glpiEstado === 'creado', JSON.stringify(ay));
    check('todas las sesiones de GLPI se cierran (no quedan abiertas)', await esperarCond(() => glpi.sesionesAbiertas === glpi.sesionesCerradas && glpi.activas.size === 0));

    seccion('Seguimientos en el ticket');
    const H = { cookie: ck, 'Content-Type': 'application/json' };
    await fetch(`${BASE}/api/novedades/${ay.id}/tomar`, { method: 'POST', headers: H });
    const sg1 = await esperarCond(() => glpi.seguimientos.find(s => /va para la caja 1/.test(s.content)));
    check('al tomarla, el ticket recibe "Laura Martínez va para la caja 1"', !!sg1 && sg1.itemtype === 'Ticket' && sg1.items_id === tk.id && /Laura Martínez/.test(sg1.content), JSON.stringify(glpi.seguimientos));
    await fetch(`${BASE}/api/novedades/${ay.id}/liberar`, { method: 'POST', headers: H, body: JSON.stringify({ solucion: 'Se reinició <i>el equipo</i>.' }) });
    const sg2 = await esperarCond(() => glpi.seguimientos.find(s => /Resuelta por/.test(s.content)));
    check('al resolverla, el ticket recibe quién la resolvió y cómo (escapado)', !!sg2 && /Laura Martínez/.test(sg2.content) && sg2.content.includes('&lt;i&gt;') && !/<i>/.test(sg2.content), sg2?.content);

    seccion('Botón "Probar GLPI" del panel');
    const sinSesionPr = await fetch(`${BASE}/api/ayuda/glpi/prueba`, { method: 'POST' });
    check('sin sesión de administrador no se puede probar → 401', sinSesionPr.status === 401);
    const antesPrueba = glpi.tickets.length;
    const pr = await (await fetch(`${BASE}/api/ayuda/glpi/prueba`, { method: 'POST', headers: { cookie: ck } })).json();
    check('el administrador prueba y GLPI devuelve el número del ticket de prueba', pr.ok === true && /^\d+$/.test(pr.ticket || ''), JSON.stringify(pr));
    const tPrueba = glpi.tickets[glpi.tickets.length - 1];
    check('se creó UN ticket de PRUEBA, claramente marcado y de urgencia baja', glpi.tickets.length === antesPrueba + 1 && /PRUEBA/.test(tPrueba.input.name) && tPrueba.input.urgency === 1 && tPrueba.input.entities_id === 2);
    check('la sesión de GLPI se cerró después de la prueba', await esperarCond(() => glpi.activas.size === 0) === true);
    seccion('Ayuda sin turno que no bloquea → urgencia normal');
    await dormir(450);
    const c2 = await conectar(); sockets.push(c2);
    await emitir(c2, 'identificar', { tipo: 'caja', caja: 2, clientId: 'eq-2' });
    const a2 = await emitir(c2, 'pedir_ayuda', { caja: 2, categoria: 'apoyo' });
    const tk2 = await esperarCond(() => glpi.tickets.slice(1).find(x => !/PRUEBA/.test(x.input.name)));   // se salta el ticket de prueba del botón
    check('sin turno: el ticket dice "Sin turno en atención" y la urgencia es normal (3)', a2.ok && tk2 && /Sin turno en atención/.test(tk2.input.content) && tk2.input.urgency === 3 && !/Mensaje de la asesora/.test(tk2.input.content), tk2?.input.content);
    await fetch(`${BASE}/api/novedades/${a2.ayuda.id}/liberar`, { method: 'POST', headers: H, body: JSON.stringify({ solucion: 'Todo bien.' }) });

    // ── GLPI falla ────────────────────────────────────────────────────────────
    seccion('GLPI falla: la ayuda sale igual y el ticket se crea después, sin duplicarse');
    await dormir(450);
    glpi.falla = true;
    const antesT = glpi.tickets.length;
    const a3 = await emitir(c1, 'pedir_ayuda', { caja: 1, categoria: 'documentos', texto: 'Sin GLPI' });
    check('con GLPI caído la asesora igual recibe su confirmación', a3.ok === true);
    const e3 = await esperarCond(async () => (await ayudas(ck)).find(x => x.id === a3.ayuda.id && x.glpiEstado === 'error'));
    check('la ayuda queda marcada "error de GLPI" (el admin lo ve) y sin ticket', !!e3 && e3.glpiTicket === '' && glpi.tickets.length === antesT, JSON.stringify(e3));
    check('el error se anota en el log sin mostrar los tokens', /GLPI \(ayuda/.test(srv.log) && !srv.log.includes(APP) && !srv.log.includes(USER));
    glpi.falla = false;
    const r3 = await esperarCond(async () => (await ayudas(ck)).find(x => x.id === a3.ayuda.id && x.glpiEstado === 'creado'), 9000);
    check('GLPI vuelve y el ticket se crea SOLO (reintento automático)', !!r3 && r3.glpiTicket !== '', JSON.stringify(r3));
    await dormir(2500);
    check('nunca se duplica: un solo ticket para esa ayuda', glpi.tickets.length === antesT + 1, `tickets ${glpi.tickets.length} (antes ${antesT})`);
    check('las sesiones siguen cerrándose aunque GLPI haya fallado', await esperarCond(() => glpi.activas.size === 0));
    sockets.forEach(s => s.close());
    await parar(srv);

    // ── Tokens malos ──────────────────────────────────────────────────────────
    seccion('Tokens equivocados');
    fs.rmSync(path.join(TMP, 'store.json'), { force: true });
    const antesMal = glpi.tickets.length;
    srv = arrancar({ GLPI_USER_TOKEN: 'TOKEN-MALO-9999' });
    await esperar();
    const ck2 = await login();
    const c3 = await conectar(); sockets.push(c3);
    await emitir(c3, 'identificar', { tipo: 'caja', caja: 3, clientId: 'eq-3' });
    const a4 = await emitir(c3, 'pedir_ayuda', { caja: 3, categoria: 'apoyo' });
    const e4 = await esperarCond(async () => (await ayudas(ck2)).find(x => x.id === a4.ayuda.id && x.glpiEstado === 'error'));
    check('con un token equivocado la ayuda sale igual, queda "error" y no se crea ningún ticket', a4.ok && !!e4 && glpi.tickets.length === antesMal, JSON.stringify(e4));
    check('el log dice que GLPI rechazó el acceso pero no imprime ningún token', /GLPI respondió 401/.test(srv.log) && !srv.log.includes('TOKEN-MALO-9999') && !srv.log.includes(APP));
    const prMal = await (await fetch(`${BASE}/api/ayuda/glpi/prueba`, { method: 'POST', headers: { cookie: ck2 } })).json();
    check('con un token equivocado la prueba dice en qué paso falló y NO muestra ningún token', prMal.ok === false && prMal.paso === 'conexión y tokens' && /401/.test(prMal.error || '') && !JSON.stringify(prMal).includes('TOKEN-MALO-9999') && !JSON.stringify(prMal).includes(APP), JSON.stringify(prMal));
    const dc = await (await fetch(`${BASE}/api/ayuda/categorias`, { headers: { cookie: ck2 } })).json();
    check('el panel sabe que GLPI está configurado', dc.glpi === true);
    check('no queda ninguna sesión abierta en GLPI', glpi.activas.size === 0);
  } catch (e) {
    check('la prueba terminó sin errores inesperados', false, e.stack);
  } finally {
    sockets.forEach(s => { try { s.close(); } catch {} });
    await parar(srv);
    servidorGlpi.close();
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {}
  }
  console.log('\n══════════════════════════════════════');
  console.log(` GLPI: ${ok} correctas, ${fail} fallidas`);
  console.log('══════════════════════════════════════');
  if (fail) console.log(' Fallaron:\n  - ' + fallos.join('\n  - '));
  process.exit(fail ? 1 : 0);
}
main();
