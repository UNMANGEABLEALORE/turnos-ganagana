process.env.ASESORAS_OBLIGATORIO = process.env.ASESORAS_OBLIGATORIO || 'no';   // estas pruebas usan las cajas sin inicio de sesión de asesora (lo prueba asesoras.js)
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
const enviados = [];          // { chat, text, markup, id }
const editados = [];          // { chat, id, text, markup }  (mensajes que el servidor editó)
const respuestasCb = [];      // respuestas a los botones (answerCallbackQuery)
let cola = [], updateId = 1;
const llegaBoton = (chat, data, messageId, nombre = 'Laura') => cola.push({ update_id: updateId++, callback_query: { id: 'cb' + updateId, from: { first_name: nombre }, data, message: { chat: { id: chat, type: 'private' }, message_id: messageId } } });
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
      enviados.push({ chat: String(p.chat_id), text: p.text, markup: p.reply_markup, id: enviados.length + 1 });
      return responder({ ok: true, result: { message_id: enviados.length } });
    }
    if (m[2] === 'editMessageText') { editados.push({ chat: String(p.chat_id), id: p.message_id, text: p.text, markup: p.reply_markup }); return responder({ ok: true, result: true }); }
    if (m[2] === 'answerCallbackQuery') { respuestasCb.push(p); return responder({ ok: true, result: true }); }
    responder({ ok: false, error_code: 404, description: 'Not Found' }, 404);
  });
});
const de = chat => enviados.filter(x => x.chat === String(chat));
const botones = m => (m?.markup?.inline_keyboard || []).flat().map(b => b.text);
const esperarEdicion = async (re, ms = 4000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const x = [...editados].reverse().find(e => re.test(e.text)); if (x) return x; await dormir(100); } return null; };
const esperarRespuestaCb = async (re, ms = 4000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const x = respuestasCb.find(e => re.test(e.text || '')); if (x) return x; await dormir(100); } return null; };
const esperarMsg = async (chat, re, ms = 4000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const x = de(chat).find(e => re.test(e.text)); if (x) return x; await dormir(100); } return null; };

function arrancar(extra = {}) {
  const p = spawn(process.execPath, [path.join(__dirname, '..', 'index.js')], {
    env: { ...process.env, PORT: String(PORT), STORE_PATH: path.join(TMP, 'store.json'), CREDENCIALES_DIR: path.join(TMP, 'cred'),
      DATABASE_URL: '', NODE_ENV: 'test', PUBLIC_URL: 'https://turnos-ganagana.onrender.com', TELEGRAM_API: `http://localhost:${TG_PORT}`, TELEGRAM_POLL_SEG: '1',
      VIGILANCIA_INTERVALO_MS: '1000', AYUDA_ESPERA_MS: '300', AYUDA_RECORDAR_MS: '2500', AYUDA_REVISAR_MS: '500', HORARIO_DESDE: '00:00', HORARIO_HASTA: '24:00', ...extra },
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

    seccion('Ayuda: alerta al celular con botones cuando una asesora la pide');
    const s = ioc(BASE, { transports: ['websocket'], forceNew: true, reconnection: false });
    await new Promise(r => s.on('connect', r));
    await new Promise(r => s.emit('identificar', { tipo: 'caja', caja: 1, clientId: 'tg-1' }, r));
    await new Promise(r => s.emit('llamar_turno', { caja: 1 }, r));
    await dormir(500);
    const rep = await new Promise(r => s.emit('pedir_ayuda', { caja: 1, categoria: 'sistema', texto: 'El usuario no se presentó <b>hack</b> & salió' }, r));
    const alerta = await esperarMsg(555, /Ayuda pedida/);
    check('llega la ayuda con turno A00, caja 1, categoría, mensaje y enlace al panel', rep.ok && alerta && /A00/.test(alerta.text) && /Caja <b>1<\/b>/.test(alerta.text) &&
      /Falla del sistema/.test(alerta.text) && /no se presentó/.test(alerta.text) && /turnos-ganagana\.onrender\.com\/admin/.test(alerta.text), JSON.stringify(alerta));
    check('el mensaje de la asesora va escapado (no se puede inyectar formato)', alerta && alerta.text.includes('&lt;b&gt;hack&lt;/b&gt; &amp; salió'));
    check('dice que la caja está detenida (la categoría bloquea)', alerta && /detenida/.test(alerta.text));
    check('trae los botones: Voy para allá, Resuelto y Soltar caja', alerta && ['🙋 Voy para allá', '✅ Resuelto', '🔓 Soltar caja'].every(t => botones(alerta).includes(t)), JSON.stringify(botones(alerta)));
    check('los chats no vinculados NO reciben la ayuda', !de(999).some(x => /Ayuda pedida/.test(x.text)) && !de(777).some(x => /Ayuda pedida/.test(x.text)));
    const idAy = rep.ayuda.id;
    const recordatorio = await esperarMsg(555, /Nadie ha tomado esta ayuda/, 7000);
    check('si nadie la toma, a los pocos minutos (aquí 2,5 s) llega un recordatorio con los mismos botones', !!recordatorio && botones(recordatorio).includes('🙋 Voy para allá'), recordatorio ? '' : 'no llegó');

    seccion('Ayuda: botones del mensaje de Telegram');
    llegaBoton(999, `ay:${idAy}:camino`, 1, 'Intruso');
    check('un chat NO vinculado que toca un botón → "No autorizado" y no cambia nada', !!(await esperarRespuestaCb(/No autorizado/)) && (await api('/api/estado')).j.novedades?.[1]?.estado === 'pendiente');
    llegaBoton(555, 'ay:abc:borrar', alerta.id);
    check('un botón con datos raros se ignora ("Opción no válida")', !!(await esperarRespuestaCb(/Opción no válida/)));
    llegaBoton(555, `ay:${idAy}:camino`, alerta.id);
    const edTomada = await esperarEdicion(/La atiende[\s\S]*Laura Martínez/);
    check('"Voy para allá": el mensaje se actualiza a "La atiende Laura Martínez" y ya no ofrece ese botón', !!edTomada && !botones(edTomada).includes('🙋 Voy para allá') && botones(edTomada).includes('✅ Resuelto'), JSON.stringify(edTomada));
    const eT = (await api('/api/estado')).j.novedades?.[1];
    check('…y la caja y el panel ven que está "En camino" a nombre de Laura', eT?.estado === 'en_revision' && /Laura/.test(eT.atendidaNombre || ''), JSON.stringify(eT));
    llegaBoton(555, `ay:${idAy}:soltar`, alerta.id);
    check('"Soltar caja": la caja queda libre (aunque la ayuda siga abierta) y el botón cambia a "Retener caja"',
      !!(await esperarEdicion(/puede seguir atendiendo/)) && (await api('/api/estado')).j.novedades?.[1]?.bloquea === false && botones([...editados].reverse().find(e => /puede seguir atendiendo/.test(e.text))).includes('🔒 Retener caja'));
    llegaBoton(555, `ay:${idAy}:retener`, alerta.id);
    let detenida = false;
    for (let i = 0; i < 40 && !detenida; i++) { detenida = (await api('/api/estado')).j.novedades?.[1]?.bloquea === true; if (!detenida) await dormir(100); }
    check('"Retener caja": la caja vuelve a detenerse', detenida && botones([...editados].reverse().find(e => /detenida/.test(e.text))).includes('🔓 Soltar caja'));

    seccion('Comandos del bot');
    llega(555, '/pendientes');
    check('/pendientes lista la ayuda abierta con su caja, turno y quién la atiende', !!(await esperarMsg(555, /sin resolver[\s\S]*Caja <b>1<\/b>[\s\S]*A00[\s\S]*la atiende Laura/)));
    llega(555, '/hoy');
    check('/hoy da el resumen del día (turnos, próximo número, ayudas)', !!(await esperarMsg(555, /Resumen de hoy[\s\S]*Turnos atendidos: <b>1<\/b>[\s\S]*Ayudas abiertas: <b>1<\/b>/)));
    check('"Enviarme una prueba" desde el panel llega al celular', (await api('/api/telegram/prueba', 'POST')).status === 200 && !!(await esperarMsg(555, /Prueba del turnero/)));

    seccion('Vigilante interno: avisa si la TV se cae y cuando vuelve');
    const tv = ioc(BASE, { transports: ['websocket'], forceNew: true, reconnection: false });
    await new Promise(r => tv.on('connect', r));
    await new Promise(r => tv.emit('identificar', { tipo: 'pantalla' }, r));
    const vuelve = await esperarMsg(555, /Pantalla de la TV: funcionando otra vez/, 6000);
    check('la TV se conecta: llega "✅ Pantalla de la TV: funcionando otra vez"', !!vuelve, JSON.stringify(de(555).slice(-2).map(x => x.text.slice(0, 60))));
    tv.close();
    const cae = await esperarMsg(555, /Pantalla de la TV: desconectada/, 8000);
    check('la TV se desconecta en horario: en segundos llega "⚠️ Pantalla de la TV: desconectada" con el primer paso a seguir',
      !!cae && /se activa sola/.test(cae.text) && /\/admin\/estado/.test(cae.text), cae ? cae.text.slice(0, 200) : 'no llegó');
    const salud = await (await fetch(`${BASE}/api/salud`)).json();
    check('/api/salud (lo que lee el vigilante externo) informa el estado general y de la TV', salud.ok === true && salud.tv === 'aviso' && salud.general === 'aviso', JSON.stringify(salud));

    seccion('Ayuda: resolverla desde Telegram');
    llegaBoton(555, `ay:${idAy}:resuelto`, alerta.id);
    const edRes = await esperarEdicion(/Resuelta[\s\S]*Laura Martínez/);
    check('"Resuelto": el mensaje queda como "Resuelta por Laura Martínez" y se quitan los botones', !!edRes && botones(edRes).length === 0, JSON.stringify(edRes));
    const eFin = (await api('/api/estado')).j;
    check('…y la caja queda libre en el sistema (sin ayudas abiertas)', !eFin.novedades?.[1]);
    llegaBoton(555, `ay:${idAy}:resuelto`, alerta.id);
    check('tocar "Resuelto" otra vez avisa que ya estaba resuelta (no se duplica)', !!(await esperarRespuestaCb(/ya fue resuelta/)));

    seccion('Dejar de recibir y celulares bloqueados');
    llega(555, '/salir');
    check('/salir desvincula el chat', !!(await esperarMsg(555, /ya no recibirás/)) && (await api('/api/telegram')).j.vinculado === false);
    const cod2 = (await api('/api/telegram/codigo', 'POST', ckP)).j;
    llega(666, `/start ${cod2.codigo}`, 'Pedro');
    await dormir(1500);
    check('el segundo administrador se vincula con su propio código', (await api('/api/telegram', 'GET', ckP)).j.vinculado === true);
    const antes555 = de(555).length;
    await dormir(450); await new Promise(r => s.emit('llamar_turno', { caja: 1 }, r)); await dormir(500);
    await new Promise(r => s.emit('pedir_ayuda', { caja: 1, categoria: 'documentos', texto: 'Error durante la atención.' }, r));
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
    const ll = await new Promise(r => s2.emit('llamar_turno', { caja: 2 }, r)); await dormir(500);
    const rep3 = await new Promise(r => s2.emit('pedir_ayuda', { caja: 2, categoria: 'otro', texto: 'El turno necesita revisión administrativa.' }, r));
    check('las cajas llaman y piden ayuda normalmente sin Telegram', ll.ok && rep3.ok, JSON.stringify([ll, rep3]));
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
