/**
 * telegram.js — Pruebas de las alertas por Telegram contra un Telegram SIMULADO (no usa el bot real).
 * Uso: node server/tests/telegram.js
 */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs'), os = require('os'), path = require('path');
let ioc;
try { ioc = require('socket.io-client'); } catch { ioc = require(path.join(__dirname, '..', '..', 'client', 'node_modules', 'socket.io-client')); }

const PORT = 3988, BASE = `http://localhost:${PORT}`, TG_PORT = 3987, TOKEN = '123456:TOKEN-SECRETO-DE-PRUEBA';
const CAP = '10000000-aaaa-bbbb-cccc-000000000001';
const TMP = path.join(os.tmpdir(), `gg-tg-${Date.now()}`);
const dormir = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, fail = 0; const fallos = [];
const check = (n, c, e = '') => { c ? ok++ : (fail++, fallos.push(n)); console.log(`  ${c ? '✔' : '✘'} ${n} ${c ? '' : e}`); };
const seccion = t => console.log(`\n▶ ${t}`);

// ── Telegram simulado ─────────────────────────────────────────────────────────
const enviados = [];          // { chat, text }
let cola = [], updateId = 1;
const llega = (chat, text, nombre = 'Laura') => cola.push({ update_id: updateId++, message: { chat: { id: chat, type: 'private' }, from: { first_name: nombre }, text } });
const tg = http.createServer((req, res) => {
  let body = ''; req.on('data', d => body += d); req.on('end', async () => {
    const m = /^\/bot([^/]+)\/(\w+)$/.exec(req.url);
    const responder = (o, st = 200) => { res.writeHead(st, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (!m || m[1] !== TOKEN) return responder({ ok: false, error_code: 401, description: 'Unauthorized' }, 401);
    const p = body ? JSON.parse(body) : {};
    if (m[2] === 'getMe') return responder({ ok: true, result: { id: 1, is_bot: true, username: 'TurneroGGBot' } });
    if (m[2] === 'deleteWebhook') return responder({ ok: true, result: true });
    if (m[2] === 'getUpdates') {
      const t0 = Date.now();
      while (!cola.some(u => u.update_id >= (p.offset || 0)) && Date.now() - t0 < 400) await dormir(40);
      return responder({ ok: true, result: cola.filter(u => u.update_id >= (p.offset || 0)) });
    }
    if (m[2] === 'sendMessage') {
      if (String(p.chat_id) === '666') return responder({ ok: false, error_code: 403, description: 'Forbidden: bot was blocked by the user' }, 403);
      enviados.push({ chat: String(p.chat_id), text: p.text });
      return responder({ ok: true, result: { message_id: enviados.length } });
    }
    responder({ ok: false, error_code: 404, description: 'Not Found' }, 404);
  });
});
const de = chat => enviados.filter(x => x.chat === String(chat));
const esperarMsg = async (chat, re, ms = 4000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const x = de(chat).find(e => re.test(e.text)); if (x) return x; await dormir(100); } return null; };

function arrancar(extra = {}) {
  const p = spawn(process.execPath, [path.join(__dirname, '..', 'index.js')], {
    env: { ...process.env, PORT: String(PORT), STORE_PATH: path.join(TMP, 'store.json'), CREDENCIALES_DIR: path.join(TMP, 'cred'),
      DATABASE_URL: '', NODE_ENV: 'test', PUBLIC_URL: 'https://turnos-ganagana.onrender.com', TELEGRAM_API: `http://localhost:${TG_PORT}`, TELEGRAM_POLL_SEG: '1',
      VIGILANCIA_INTERVALO_MS: '1000', HORARIO_DESDE: '00:00', HORARIO_HASTA: '24:00', ...extra },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  p.log = ''; p.stdout.on('data', d => p.log += d); p.stderr.on('data', d => p.log += d);
  return p;
}
const esperar = async () => { for (let i = 0; i < 60; i++) { try { if ((await fetch(`${BASE}/api/estado`)).ok) return true; } catch {} await dormir(250); } return false; };
const parar = p => new Promise(r => { if (!p || p.exitCode !== null) return r(); p.once('exit', r); p.kill('SIGKILL'); });

async function main() {
  fs.mkdirSync(path.join(TMP, 'cred'), { recursive: true });
  fs.writeFileSync(path.join(TMP, 'cred', 'administradores.json'), JSON.stringify([
    { usuario: 'Ganaadmin', clave: 'ClavePrueba9x', nombre: 'Laura Martínez', principal: true },
    { usuario: 'pedro.adm', clave: 'ClavePrueba9x', nombre: 'Pedro Gómez' }
  ]));
  await new Promise(r => tg.listen(TG_PORT, r));
  let srv = arrancar({ TELEGRAM_BOT_TOKEN: TOKEN });
  try {
    await esperar(); await dormir(600);
    const login = async u => ((await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usuario: u, clave: 'ClavePrueba9x', captcha: CAP, consentimiento: true }) })).headers.get('set-cookie') || '').split(';')[0];
    const ck = await login('Ganaadmin'), ckP = await login('pedro.adm');
    const api = async (ruta, metodo = 'GET', cookie = ck) => { const r = await fetch(`${BASE}${ruta}`, { method: metodo, headers: { cookie, 'Content-Type': 'application/json' } }); return { status: r.status, j: await r.json().catch(() => ({})) }; };

    seccion('Bot activo y seguridad de la API');
    const est = (await api('/api/telegram')).j;
    check('el bot se activa con el token y conoce su usuario (@TurneroGGBot)', est.activo === true && est.bot === 'TurneroGGBot' && est.vinculado === false, JSON.stringify(est));
    check('sin sesión de administrador: /api/telegram, código, prueba y desvincular → 401',
      (await fetch(`${BASE}/api/telegram`)).status === 401 && (await fetch(`${BASE}/api/telegram/codigo`, { method: 'POST' })).status === 401 &&
      (await fetch(`${BASE}/api/telegram/prueba`, { method: 'POST' })).status === 401 && (await fetch(`${BASE}/api/telegram`, { method: 'DELETE' })).status === 401);
    check('prueba sin estar vinculado → 409', (await api('/api/telegram/prueba', 'POST')).status === 409);

    seccion('Vincular con código de un solo uso');
    const cod = (await api('/api/telegram/codigo', 'POST')).j;
    check('genera un código de 8 caracteres y el enlace t.me del bot', /^[A-Z2-9]{8}$/.test(cod.codigo) && cod.enlace === `https://t.me/TurneroGGBot?start=${cod.codigo}` && cod.expiraMin === 10, JSON.stringify(cod));
    llega(999, '/pendientes', 'Desconocido');
    const priv = await esperarMsg(999, /privado/);
    check('un chat desconocido no recibe información (el bot dice que es privado)', priv && !/Turno|Caja/.test(priv.text), JSON.stringify(priv));
    llega(999, '/start CODIGOMAL', 'Desconocido');
    check('un código inventado no vincula', !!(await esperarMsg(999, /no es válido/)));
    llega(555, `/start ${cod.codigo}`, 'Laura');
    check('el administrador abre el enlace: el bot confirma y lo vincula', !!(await esperarMsg(555, /Listo.*Laura Martínez/s)));
    const est2 = (await api('/api/telegram')).j;
    check('el panel ya muestra "vinculado" con el nombre del chat', est2.vinculado === true && est2.nombre === 'Laura' && !!est2.desde, JSON.stringify(est2));
    llega(777, `/start ${cod.codigo}`, 'Intruso');
    check('el mismo código NO sirve dos veces (otro chat no puede usarlo)', !!(await esperarMsg(777, /no es válido/)));

    seccion('Alerta al celular cuando una asesora reporta una novedad');
    const s = ioc(BASE, { transports: ['websocket'], forceNew: true, reconnection: false });
    await new Promise(r => s.on('connect', r));
    await new Promise(r => s.emit('identificar', { tipo: 'caja', caja: 1, clientId: 'tg-1' }, r));
    await new Promise(r => s.emit('llamar_turno', { caja: 1 }, r));
    await dormir(1700);
    const rep = await new Promise(r => s.emit('reportar_novedad', { caja: 1, descripcion: 'El usuario no se presentó <b>hack</b> & salió' }, r));
    const alerta = await esperarMsg(555, /Nueva novedad/);
    check('llega la alerta con turno A00, caja 1, descripción y enlace al panel', rep.ok && alerta && /A00/.test(alerta.text) && /Caja <b>1<\/b>/.test(alerta.text) &&
      /no se presentó/.test(alerta.text) && /turnos-ganagana\.onrender\.com\/admin/.test(alerta.text), JSON.stringify(alerta));
    check('la descripción va escapada (no se puede inyectar formato)', alerta && alerta.text.includes('&lt;b&gt;hack&lt;/b&gt; &amp; salió'));
    check('los chats no vinculados NO reciben la alerta', !de(999).some(x => /Nueva novedad/.test(x.text)) && !de(777).some(x => /Nueva novedad/.test(x.text)));

    seccion('Comandos del bot');
    llega(555, '/pendientes');
    check('/pendientes lista la novedad abierta', !!(await esperarMsg(555, /sin liberar[\s\S]*A00[\s\S]*Caja 1/)));
    llega(555, '/hoy');
    check('/hoy da el resumen del día (turnos, próximo número, novedades)', !!(await esperarMsg(555, /Resumen de hoy[\s\S]*Turnos atendidos: <b>1<\/b>[\s\S]*Novedades abiertas: <b>1<\/b>/)));
    check('"Enviarme una prueba" desde el panel llega al celular', (await api('/api/telegram/prueba', 'POST')).status === 200 && !!(await esperarMsg(555, /Prueba del turnero/)));

    seccion('Vigilante interno: avisa si la TV se cae y cuando vuelve');
    const tv = ioc(BASE, { transports: ['websocket'], forceNew: true, reconnection: false });
    await new Promise(r => tv.on('connect', r));
    await new Promise(r => tv.emit('identificar', { tipo: 'pantalla' }, r));
    const vuelve = await esperarMsg(555, /Pantalla de la TV: funcionando otra vez/, 6000);
    check('la TV se conecta: llega "✅ Pantalla de la TV: funcionando otra vez"', !!vuelve, JSON.stringify(de(555).slice(-2).map(x => x.text.slice(0, 60))));
    tv.close();
    const cae = await esperarMsg(555, /Pantalla de la TV: FALLA/, 8000);
    check('la TV se desconecta en horario: en segundos llega "🚨 Pantalla de la TV: FALLA" con el primer paso a seguir',
      !!cae && /Activar pantalla/.test(cae.text) && /\/admin\/estado/.test(cae.text), cae ? cae.text.slice(0, 200) : 'no llegó');
    const salud = await (await fetch(`${BASE}/api/salud`)).json();
    check('/api/salud (lo que lee el vigilante externo) informa el estado general y de la TV', salud.ok === true && salud.tv === 'falla' && ['aviso', 'falla'].includes(salud.general), JSON.stringify(salud));

    seccion('Aviso cuando el administrador libera el turno');
    const nov = (await api('/api/novedades?estado=abiertas')).j.novedades[0];
    const lib = await fetch(`${BASE}/api/novedades/${nov.id}/liberar`, { method: 'POST', headers: { cookie: ck, 'Content-Type': 'application/json' }, body: JSON.stringify({ solucion: 'Se llamó de nuevo al usuario.' }) });
    check('llega "Novedad resuelta" con quién liberó y la solución', lib.status === 200 && !!(await esperarMsg(555, /Novedad resuelta[\s\S]*Laura Martínez[\s\S]*Se llamó de nuevo/)));

    seccion('Dejar de recibir y celulares bloqueados');
    llega(555, '/salir');
    check('/salir desvincula el chat', !!(await esperarMsg(555, /ya no recibirás/)) && (await api('/api/telegram')).j.vinculado === false);
    const cod2 = (await api('/api/telegram/codigo', 'POST', ckP)).j;
    llega(666, `/start ${cod2.codigo}`, 'Pedro');
    await dormir(1500);
    check('el segundo administrador se vincula con su propio código', (await api('/api/telegram', 'GET', ckP)).j.vinculado === true);
    const antes555 = de(555).length;
    await dormir(450); await new Promise(r => s.emit('llamar_turno', { caja: 1 }, r)); await dormir(1700);
    await new Promise(r => s.emit('reportar_novedad', { caja: 1, descripcion: 'Error durante la atención.' }, r));
    await dormir(1500);
    check('quien hizo /salir ya no recibe alertas', de(555).length === antes555);
    check('si un administrador bloqueó el bot (403), se desvincula solo', (await api('/api/telegram', 'GET', ckP)).j.vinculado === false);
    check('el token NUNCA aparece en el registro del servidor', !srv.log.includes(TOKEN) && !srv.log.includes('TOKEN-SECRETO'), srv.log.slice(-300));
    s.close();
    await parar(srv);

    seccion('Sin token: el turnero funciona igual');
    srv = arrancar({ TELEGRAM_BOT_TOKEN: '' });
    await esperar();
    const ck3 = await login('Ganaadmin');
    const e3 = (await api('/api/telegram', 'GET', ck3)).j;
    check('sin TELEGRAM_BOT_TOKEN el bot queda inactivo y no pide códigos (503)', e3.activo === false && (await api('/api/telegram/codigo', 'POST', ck3)).status === 503, JSON.stringify(e3));
    check('el servidor avisa en el log que Telegram está desactivado', /Telegram: desactivado/.test(srv.log));
    const s2 = ioc(BASE, { transports: ['websocket'], forceNew: true, reconnection: false });
    await new Promise(r => s2.on('connect', r));
    await new Promise(r => s2.emit('identificar', { tipo: 'caja', caja: 2, clientId: 'tg-2' }, r));
    const ll = await new Promise(r => s2.emit('llamar_turno', { caja: 2 }, r)); await dormir(1700);
    const rep3 = await new Promise(r => s2.emit('reportar_novedad', { caja: 2, descripcion: 'El turno necesita revisión administrativa.' }, r));
    check('las cajas llaman y reportan novedades normalmente sin Telegram', ll.ok && rep3.ok, JSON.stringify([ll, rep3]));
    s2.close();
  } finally {
    await parar(srv);
    tg.close();
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {}
  }
  console.log(`\n══════════════════════════════════════`);
  console.log(` Alertas por Telegram: ${ok} correctas, ${fail} fallidas`);
  if (fail) console.log(' Fallaron:\n  - ' + fallos.join('\n  - '));
  console.log(`══════════════════════════════════════`);
  process.exit(fail ? 1 : 0);
}
main().catch(e => { console.error('Error en las pruebas:', e); process.exit(1); });
