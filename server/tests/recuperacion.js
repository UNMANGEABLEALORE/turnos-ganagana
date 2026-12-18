process.env.ASESORAS_OBLIGATORIO = process.env.ASESORAS_OBLIGATORIO || 'no';   // estas pruebas usan las cajas sin inicio de sesión de asesora (lo prueba asesoras.js)
/**
 * recuperacion.js — Pruebas de: recuperar contraseña por Telegram, restablecer (administrador principal),
 * cierre de sesiones al cambiar la contraseña, y login solo con Google (GitHub eliminado).
 * Usa un Telegram SIMULADO (no el bot real). Uso: node server/tests/recuperacion.js
 */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs'), os = require('os'), path = require('path');

const PORT = 3978, BASE = `http://localhost:${PORT}`, TG_PORT = 3977, TOKEN = '123456:TOKEN-DE-PRUEBA-RECUPERAR';
const CAP = '10000000-aaaa-bbbb-cccc-000000000001';   // con las claves de prueba de reCAPTCHA cualquier respuesta aprueba
const CLAVE = 'ClavePrueba9x';
const TMP = path.join(os.tmpdir(), `gg-rec-${Date.now()}`);
const dormir = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, fail = 0; const fallos = [];
const check = (n, c, e = '') => { c ? ok++ : (fail++, fallos.push(n)); console.log(`  ${c ? '✔' : '✘'} ${n} ${c ? '' : e}`); };
const seccion = t => console.log(`\n▶ ${t}`);

// ── Telegram simulado ─────────────────────────────────────────────────────────
const enviados = [];
let cola = [], updateId = 1;
const llega = (chat, text, nombre) => cola.push({ update_id: updateId++, message: { chat: { id: chat, type: 'private' }, from: { first_name: nombre }, text } });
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
    if (m[2] === 'sendMessage') { enviados.push({ chat: String(p.chat_id), text: p.text }); return responder({ ok: true, result: { message_id: enviados.length } }); }
    responder({ ok: false, error_code: 404, description: 'Not Found' }, 404);
  });
});
// ── Google simulado (token y userinfo) ────────────────────────────────────────
const G_PORT = 3976;
const CUENTAS = { 'code-laura': { email: 'Laura@Gmail.com', email_verified: true }, 'code-extrano': { email: 'extrano@gmail.com', email_verified: true },
  'code-noverif': { email: 'laura@gmail.com', email_verified: false } };
const google = http.createServer((req, res) => {
  let body = ''; req.on('data', d => body += d); req.on('end', () => {
    const responder = (o, st = 200) => { res.writeHead(st, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (req.url === '/token') {
      const p = new URLSearchParams(body);
      if (p.get('client_secret') !== 'secreto-de-prueba' || p.get('client_id') !== 'id-de-prueba.apps.googleusercontent.com') return responder({ error: 'invalid_client' }, 401);
      return CUENTAS[p.get('code')] ? responder({ access_token: 'tok-' + p.get('code') }) : responder({ error: 'invalid_grant' }, 400);
    }
    if (req.url === '/userinfo') {
      const cod = String(req.headers.authorization || '').replace('Bearer tok-', '');
      return CUENTAS[cod] ? responder(CUENTAS[cod]) : responder({ error: 'invalid_token' }, 401);
    }
    responder({}, 404);
  });
});
const de = chat => enviados.filter(x => x.chat === String(chat));
const esperarMsg = async (chat, re, ms = 4000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const x = de(chat).find(e => re.test(e.text)); if (x) return x; await dormir(100); } return null; };

function arrancar() {
  const p = spawn(process.execPath, [path.join(__dirname, '..', 'index.js')], {
    env: { ...process.env, PORT: String(PORT), STORE_PATH: path.join(TMP, 'store.json'), CREDENCIALES_DIR: path.join(TMP, 'cred'),
      DATABASE_URL: '', NODE_ENV: 'test', PUBLIC_URL: `http://localhost:${PORT}`,
      TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_API: `http://localhost:${TG_PORT}`, TELEGRAM_POLL_SEG: '1',
      GOOGLE_CLIENT_ID: 'id-de-prueba.apps.googleusercontent.com\n', GOOGLE_CLIENT_SECRET: ' secreto-de-prueba ',   // con salto de línea/espacios, como al pegar en Render
      GOOGLE_API_PRUEBA: `http://localhost:${G_PORT}`,
      GITHUB_CLIENT_ID: 'gh-id', GITHUB_CLIENT_SECRET: 'gh-secreto',   // aunque existan, GitHub ya no debe funcionar
      RECAPTCHA_SITEKEY: '', RECAPTCHA_SECRET: '' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  p.log = ''; p.stdout.on('data', d => p.log += d); p.stderr.on('data', d => p.log += d);
  return p;
}
const esperar = async () => { for (let i = 0; i < 60; i++) { try { if ((await fetch(`${BASE}/api/estado`)).ok) return true; } catch {} await dormir(250); } return false; };
const parar = p => new Promise(r => { if (!p || p.exitCode !== null) return r(); p.once('exit', r); p.kill('SIGKILL'); });

const cookieDe = r => (r.headers.get('set-cookie') || '').split(/,(?=\s*gg_)/).map(s => s.split(';')[0].trim()).find(s => s.startsWith('gg_sid=')) || '';
async function post(ruta, body, cookie = '') {
  const r = await fetch(`${BASE}${ruta}`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/json', cookie }, body: JSON.stringify(body ?? {}) });
  return { status: r.status, j: await r.json().catch(() => ({})), cookie: cookieDe(r) };
}
async function get(ruta, cookie = '') {
  const r = await fetch(`${BASE}${ruta}`, { redirect: 'manual', headers: { cookie } });
  return { status: r.status, j: await r.json().catch(() => ({})), location: r.headers.get('location') || '', setCookie: r.headers.get('set-cookie') || '' };
}
const login = async (usuario, clave = CLAVE) => post('/api/auth/login', { usuario, clave, captcha: CAP, consentimiento: true });
const sesionValida = async cookie => (await get('/api/auth/me', cookie)).status === 200;

// ── 1) Pruebas unitarias del modelo de códigos (sin servidor) ────────────────
function unitarias() {
  seccion('Códigos de recuperación (modelo, sin servidor)');
  const rec = require('../models/recuperacion.model');
  const t0 = 1_000_000_000;
  const a = rec.crear(1, t0);
  check('el código tiene exactamente 6 dígitos y vale 10 minutos', /^\d{6}$/.test(a.codigo) && a.vigenciaMin === 10, JSON.stringify(a));
  check('pedir otro antes de 60 s NO genera un código nuevo (dice cuánto esperar)', rec.crear(1, t0 + 5_000).codigo === null && rec.crear(1, t0 + 5_000).esperaSeg === 55);
  rec.crear(7, t0);
  check('formato raro ("12345", "abcdef", null, objeto) → inválido sin romper (y cuenta como intento)', ['12345', 'abcdef', null, { a: 1 }].every(x => rec.verificar(7, x, t0) === 'invalido'));
  check('el código correcto funciona…', rec.verificar(1, a.codigo, t0 + 1000) === 'ok');
  check('…y sirve UNA sola vez', rec.verificar(1, a.codigo, t0 + 2000) === 'invalido');

  const b = rec.crear(2, t0);
  check('un código no sirve para otro administrador', rec.verificar(3, b.codigo, t0) === 'invalido' && rec.hayPendiente(2));
  check('vencido a los 10 minutos', rec.verificar(2, b.codigo, t0 + 10 * 60_000 + 1) === 'invalido' && !rec.hayPendiente(2));

  const c = rec.crear(4, t0);
  const malo = c.codigo === '000000' ? '111111' : '000000';
  const r = [1, 2, 3, 4, 5].map(() => rec.verificar(4, malo, t0));
  check('fuerza bruta: 4 errores → "inválido", el 5.º → "bloqueado"', r.slice(0, 4).every(x => x === 'invalido') && r[4] === 'bloqueado', r.join(','));
  check('tras el bloqueo, ni el código correcto sirve (quedó anulado)', rec.verificar(4, c.codigo, t0) === 'invalido');

  const d = rec.crear(5, t0), e = rec.crear(5, t0 + 61_000);
  check('pasados 60 s se puede pedir otro, y el anterior deja de servir', !!e.codigo && (d.codigo === e.codigo || rec.verificar(5, d.codigo, t0 + 62_000) === 'invalido'));
  rec.crear(6, t0); rec.anular(6);
  check('anular() borra el código pendiente', !rec.hayPendiente(6));

  const muestras = new Set(Array.from({ length: 300 }, (_, i) => rec.crear(1000 + i, t0).codigo));
  check('los códigos son al azar (300 pedidos → casi todos distintos)', muestras.size >= 295, `distintos: ${muestras.size}`);

  const { claveTemporal } = require('../controllers/recuperacion.controller');
  const temps = Array.from({ length: 200 }, claveTemporal);
  const v = require('../utils/validaciones');
  check('contraseña temporal: 12 caracteres, sin 0/O/1/l/I, y cumple las reglas de contraseña',
    temps.every(t => t.length === 12 && !/[0O1lI]/.test(t) && v.validarClave(t) === null), temps.find(t => v.validarClave(t) !== null) || '');
  check('las contraseñas temporales no se repiten', new Set(temps).size === temps.length);
}

// ── 7) Cuenta vieja con la contraseña que quedó publicada en el repositorio ──
async function cuentaPublicada() {
  seccion('Cuenta vieja con contraseña publicada (se bloquea sola al arrancar)');
  const { hashPassword } = require('../utils/sesion');
  // Hash que estuvo publicado en el código (v2.4 y anteriores). Aquí solo sirve para comprobar que ya no abre.
  const HASH_PUBLICO = '66afd5eb7e277ba2c60a51ba71959c7b:f8ca8938f1eaa943aa8279ea4a09c9fbf084a28e6fce1b0d8264beb3d3c2e05018ebfcd2b883d8c14dce89b079d72b0f1a62cbdaf680cb66e2a8e0e4cf305f91';
  const dir = path.join(TMP, 'publica'); fs.mkdirSync(path.join(dir, 'cred'), { recursive: true });
  const STORE2 = path.join(dir, 'store.json');
  const base = { id: 0, nombre: 'J.D.P.', rol: 'Administrador Principal', saludo: 'Hola', avatar: '🧑‍💼', principal: true, emails: [], github: '', debeCambiar: false };
  fs.writeFileSync(STORE2, JSON.stringify({ config: { contador: 0, establecimiento: 'GanaGana', volumen: 1, silencio: false, cajas_estado: { 1: 'activa' } }, historial: [],
    admins: [{ ...base, id: 1, usuario: 'Ganaadmin', hash: hashPassword(CLAVE) }, { ...base, id: 2, usuario: 'JUAN-PORRAS', hash: HASH_PUBLICO },
      { ...base, id: 3, usuario: 'viejo.adm', principal: false, hash: hashPassword('ClavePublica77') }] }));
  const P = PORT + 9, B = `http://localhost:${P}`;
  const s2 = spawn(process.execPath, [path.join(__dirname, '..', 'index.js')], {
    env: { ...process.env, PORT: String(P), STORE_PATH: STORE2, CREDENCIALES_DIR: path.join(dir, 'cred'), DATABASE_URL: '', NODE_ENV: 'test',
      TELEGRAM_BOT_TOKEN: '', RECAPTCHA_SITEKEY: '', RECAPTCHA_SECRET: '', CLAVES_COMPROMETIDAS_PRUEBA: 'ClavePublica77' }, stdio: ['ignore', 'pipe', 'pipe'] });
  s2.log = ''; s2.stdout.on('data', d => s2.log += d); s2.stderr.on('data', d => s2.log += d);
  try {
    for (let i = 0; i < 60; i++) { try { if ((await fetch(`${B}/api/estado`)).ok) break; } catch {} await dormir(250); }
    await dormir(400);
    const guardado = JSON.parse(fs.readFileSync(STORE2, 'utf8')).admins.find(a => a.usuario === 'JUAN-PORRAS');
    check('al arrancar, la cuenta con la contraseña publicada recibe una clave aleatoria y queda marcada para cambio',
      guardado && guardado.hash !== HASH_PUBLICO && guardado.debeCambiar === true, JSON.stringify(guardado && { cambio: guardado.hash !== HASH_PUBLICO, debe: guardado.debeCambiar }));
    check('el servidor lo avisa en su log (sin mostrar claves)', /contraseña publicada en el repositorio/.test(s2.log) && !s2.log.includes(HASH_PUBLICO), s2.log.slice(-300));
    const lg = async (usuario, clave) => { const r = await fetch(`${B}/api/auth/login`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usuario, clave, captcha: CAP, consentimiento: true }) }); return { status: r.status, j: await r.json().catch(() => ({})), cookie: cookieDe(r) }; };
    const prin = await lg('Ganaadmin', CLAVE);
    const rs = await fetch(`${B}/api/auth/admins/2/restablecer`, { method: 'POST', headers: { cookie: prin.cookie } });
    const rsj = await rs.json();
    check('otro principal puede restablecer la cuenta bloqueada (también si es principal)', rs.status === 200 && /^[A-Za-z2-9]{12}$/.test(rsj.temporal || ''), JSON.stringify(rsj));
    const jp = await lg('JUAN-PORRAS', rsj.temporal);
    check('con la temporal vuelve a entrar y se le pide cambiarla', jp.status === 200 && jp.j.admin?.debeCambiar === true, JSON.stringify(jp.j));
    const reinicio = JSON.parse(fs.readFileSync(STORE2, 'utf8')).admins.find(a => a.usuario === 'JUAN-PORRAS');
    check('no se vuelve a crear ninguna cuenta fija (siguen siendo los mismos 3 administradores)', JSON.parse(fs.readFileSync(STORE2, 'utf8')).admins.length === 3 && !!reinicio);
    // Contraseña publicada guardada con OTRO cifrado: se detecta cuando alguien la escribe
    const pub = await lg('viejo.adm', 'ClavePublica77');
    check('entrar con una contraseña publicada (aunque sea correcta) → 403, sin sesión, con mensaje de qué hacer', pub.status === 403 && !pub.cookie && /publicada/.test(pub.j.error) && /Google/.test(pub.j.error), JSON.stringify(pub));
    const pub2 = await lg('viejo.adm', 'ClavePublica77');
    check('…y la cuenta queda bloqueada: la misma contraseña ya no funciona (401)', pub2.status === 401, String(pub2.status));
    check('se registra "Cuenta bloqueada por seguridad" en la actividad', /Cuenta bloqueada por seguridad/.test(await (await fetch(`${B}/api/actividad`, { headers: { cookie: prin.cookie } })).text()));
    const nuevaMala = await fetch(`${B}/api/auth/me/clave`, { method: 'POST', headers: { cookie: prin.cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ actual: CLAVE, nueva: 'ClavePublica77' }) });
    check('no se puede elegir una contraseña publicada como contraseña nueva (400)', nuevaMala.status === 400 && /publicada/.test((await nuevaMala.json()).error));
  } finally { await parar(s2); }
}
async function main() {
  unitarias();

  fs.mkdirSync(path.join(TMP, 'cred'), { recursive: true });
  fs.writeFileSync(path.join(TMP, 'cred', 'administradores.json'), JSON.stringify([
    { usuario: 'Ganaadmin', clave: CLAVE, nombre: 'Laura Martínez', principal: true, email: 'laura@gmail.com' },
    { usuario: 'pedro.adm', clave: CLAVE, nombre: 'Pedro Gómez' },
    { usuario: 'ana.adm',   clave: CLAVE, nombre: 'Ana Ruiz' }          // sin Telegram
  ]));
  await new Promise(r => tg.listen(TG_PORT, r));
  await new Promise(r => google.listen(G_PORT, r));
  const srv = arrancar();
  try {
    if (!(await esperar())) throw new Error('El servidor no arrancó:\n' + srv.log.slice(-1500));
    await dormir(600);
    let ck = (await login('Ganaadmin')).cookie, ckP = (await login('pedro.adm')).cookie, ckA = (await login('ana.adm')).cookie;
    check('los 3 administradores inician sesión (captcha de prueba)', !!ck && !!ckP && !!ckA, srv.log.slice(-400));

    // Vincular Telegram de Laura (chat 501) y Pedro (chat 502); Ana no se vincula
    for (const [cookie, chat, nombre] of [[ck, 501, 'Laura'], [ckP, 502, 'Pedro']]) {
      const cod = (await post('/api/telegram/codigo', {}, cookie)).j.codigo;
      llega(chat, `/start ${cod}`, nombre);
      await esperarMsg(chat, /Listo/);
    }

    // ── 2) GitHub eliminado, Google activo ──────────────────────────────────
    seccion('Inicio de sesión: solo Google (GitHub eliminado)');
    const cfg = (await get('/api/auth/config')).j;
    check('/api/auth/config ya no tiene "github" y Google aparece activo', !('github' in cfg) && cfg.google === true, JSON.stringify(cfg));
    const gh = await get('/api/auth/oauth/github?consent=1');
    check('/api/auth/oauth/github (aunque existan claves de GitHub) → vuelve al login con "Proveedor no configurado"',
      gh.status === 302 && /\/admin\?error=Proveedor%20no%20configurado/.test(gh.location), `${gh.status} ${gh.location}`);
    const ghCb = await get('/api/auth/oauth/github/callback?code=x&state=y');
    check('el callback de GitHub tampoco funciona', ghCb.status === 302 && /Proveedor%20no%20configurado/.test(ghCb.location), ghCb.location);
    const raro = await Promise.all(['constructor', '__proto__', 'toString', 'hasOwnProperty'].map(p => get(`/api/auth/oauth/${p}?consent=1`)));
    check('nombres raros (constructor, __proto__, toString…) no rompen el servidor', raro.every(r => r.status === 302 && /no%20configurado/.test(r.location)), raro.map(r => r.status).join(','));
    const go = await get('/api/auth/oauth/google?consent=1');
    const u = go.location ? new URL(go.location) : null;
    check('Google: redirige a accounts.google.com con client_id, callback, scope, state y "elegir cuenta"',
      go.status === 302 && u?.host === 'accounts.google.com' && u.searchParams.get('client_id') === 'id-de-prueba.apps.googleusercontent.com' &&
      u.searchParams.get('redirect_uri') === `${BASE}/api/auth/oauth/google/callback` && u.searchParams.get('scope') === 'openid email profile' &&
      /^[a-f0-9]{48}$/.test(u.searchParams.get('state') || '') && u.searchParams.get('prompt') === 'select_account', go.location);
    check('Google: el client_id va limpio aunque en Render se haya pegado con salto de línea (evita invalid_client)', !/%0A|%20/.test(go.location.split('client_id=')[1].split('&')[0]), go.location);
    check('Google: guarda el "state" en una cookie HttpOnly de 10 minutos', /gg_oauth=.+HttpOnly/i.test(go.setCookie) && /Max-Age=600/i.test(go.setCookie), go.setCookie);
    const sinConsent = await get('/api/auth/oauth/google');
    check('Google sin autorizar el tratamiento de datos → no deja seguir', sinConsent.status === 302 && /autorizar/.test(decodeURIComponent(sinConsent.location)));
    const cbFalso = await get('/api/auth/oauth/google/callback?code=abc&state=inventado');
    check('callback de Google con "state" falso (ataque CSRF) → "Solicitud de acceso inválida"', /Solicitud%20de%20acceso%20inv/.test(cbFalso.location), cbFalso.location);
    // Flujo completo contra el Google simulado: paso 1 (cookie con "state") → paso 2 (callback)
    const conGoogle = async code => {
      const ini = await get('/api/auth/oauth/google?consent=1');
      const state = new URL(ini.location).searchParams.get('state');
      const oauthCk = (/gg_oauth=[^;]+/.exec(ini.setCookie) || [''])[0];
      const r = await fetch(`${BASE}/api/auth/oauth/google/callback?code=${code}&state=${state}`, { redirect: 'manual', headers: { cookie: oauthCk } });
      return { status: r.status, location: decodeURIComponent(r.headers.get('location') || ''), cookie: cookieDe(r) };
    };
    const gOk = await conGoogle('code-laura');
    check('Google con Gmail vinculado (sin importar mayúsculas): entra directo al panel con sesión válida',
      gOk.status === 302 && gOk.location === '/admin' && !!gOk.cookie && (await get('/api/auth/me', gOk.cookie)).j.admin?.usuario === 'Ganaadmin', JSON.stringify(gOk));
    const gNo = await conGoogle('code-extrano');
    check('Google con Gmail NO vinculado: vuelve al login diciendo qué correo es y qué hacer (sin sesión)',
      /extrano@gmail\.com no está vinculado/.test(gNo.location) && /Mi cuenta/.test(gNo.location) && !gNo.cookie, gNo.location);
    const gNv = await conGoogle('code-noverif');
    check('Google con correo no verificado: no entra y lo explica', /no está verificado/.test(gNv.location) && !gNv.cookie, gNv.location);
    const gMal = await conGoogle('code-inventado');
    check('código de Google inválido: "No se pudo validar la cuenta"', /No se pudo validar/.test(gMal.location) && !gMal.cookie, gMal.location);
    const gCancel = await get('/api/auth/oauth/google/callback?error=access_denied&state=x');
    check('si la persona cancela en Google: mensaje claro "Cancelaste el acceso con Google"', /Cancelaste el acceso/.test(decodeURIComponent(gCancel.location)), gCancel.location);
    const ini2 = await get('/api/auth/oauth/google?consent=1');
    const st2 = new URL(ini2.location).searchParams.get('state'), ck2 = (/gg_oauth=[^;]+/.exec(ini2.setCookie) || [''])[0];
    await fetch(`${BASE}/api/auth/oauth/google/callback?code=code-laura&state=${st2}`, { redirect: 'manual', headers: { cookie: ck2 } });
    const rep = await fetch(`${BASE}/api/auth/oauth/google/callback?code=code-laura&state=${st2}`, { redirect: 'manual' });
    check('el mismo "state" no sirve dos veces sin su cookie (no se puede reutilizar un enlace)', /Solicitud de acceso inv/.test(decodeURIComponent(rep.headers.get('location') || '')));
    check('la actividad registra "Inicio de sesión · Con Google"', /Con Google/.test(JSON.stringify((await get('/api/actividad', ck)).j)));    const lista = (await get('/api/auth/admins', ck)).j;
    check('la lista de administradores ya no muestra "github" ni el hash de la contraseña', Array.isArray(lista) && lista.every(a => !('github' in a) && !('hash' in a)), JSON.stringify(lista[0]));
    const vin = await post('/api/auth/me/vinculos', { email: 'laura@gmail.com', github: 'hacker' }, ck);
    check('"Mi cuenta" guarda solo el correo de Google (un campo github se ignora)', vin.status === 200 && vin.j.admin.emails[0] === 'laura@gmail.com' && !('github' in vin.j.admin), JSON.stringify(vin.j));
    check('correo de Google inválido → 400', (await post('/api/auth/me/vinculos', { email: 'no-es-correo' }, ck)).status === 400);
    const nuevo = await post('/api/auth/admins', { nombre: 'Carlos Pérez', usuario: 'carlos.adm', clave: CLAVE, rol: 'Administrador', email: 'carlos@gmail.com', github: 'x' }, ck);
    check('crear administrador funciona sin GitHub', nuevo.status === 200 && !('github' in nuevo.j.admin) && nuevo.j.admin.emails[0] === 'carlos@gmail.com', JSON.stringify(nuevo.j));

    // ── 3) Recuperar contraseña por Telegram ────────────────────────────────
    seccion('Recuperar contraseña con código por Telegram');
    check('sin usuario → 400', (await post('/api/auth/recuperar/solicitar', { usuario: '', captcha: CAP })).status === 400);
    check('usuario que no es texto (objeto) → 400, sin romper', (await post('/api/auth/recuperar/solicitar', { usuario: { $ne: 1 }, captcha: CAP })).status === 400);
    check('sin CAPTCHA → 400', (await post('/api/auth/recuperar/solicitar', { usuario: 'pedro.adm' })).status === 400);
    const antes = enviados.length;
    const noExiste = await post('/api/auth/recuperar/solicitar', { usuario: 'fantasma', captcha: CAP });
    const sinTg = await post('/api/auth/recuperar/solicitar', { usuario: 'ana.adm', captcha: CAP });
    const conTg = await post('/api/auth/recuperar/solicitar', { usuario: 'PEDRO.ADM', captcha: CAP });   // sin importar mayúsculas
    check('la respuesta es IDÉNTICA exista o no el usuario (no se pueden averiguar usuarios)',
      [noExiste, sinTg, conTg].every(r => r.status === 200 && r.j.mensaje === conTg.j.mensaje) && !/\d{6}/.test(JSON.stringify(conTg.j)), JSON.stringify([noExiste.j, sinTg.j]));
    const msgP = await esperarMsg(502, /Código para recuperar/);
    const codigo = msgP && (/<code>(\d{6})<\/code>/.exec(msgP.text) || [])[1];
    check('a Pedro le llega a SU Telegram un código de 6 dígitos con el aviso "si no lo pediste tú"', !!codigo && /no lo pediste/.test(msgP.text), msgP?.text);
    await dormir(300);
    check('al usuario inexistente y a Ana (sin Telegram) no se les envía nada; a Laura tampoco',
      enviados.slice(antes).every(e => e.chat === '502') && de(501).every(e => !/Código para recuperar/.test(e.text)));
    await post('/api/auth/recuperar/solicitar', { usuario: 'pedro.adm', captcha: CAP });
    await dormir(400);
    check('pedir otra vez antes de 60 s no manda otro código (no se llena el Telegram)', de(502).filter(e => /Código para recuperar/.test(e.text)).length === 1);

    const debil = await post('/api/auth/recuperar/confirmar', { usuario: 'pedro.adm', codigo, nueva: 'corta' });
    check('contraseña nueva débil → 400 y el código NO se gasta', debil.status === 400 && /8\+/.test(debil.j.error), JSON.stringify(debil.j));
    const otroCodigo = codigo === '000000' ? '111111' : '000000';
    const mal = await post('/api/auth/recuperar/confirmar', { usuario: 'pedro.adm', codigo: otroCodigo, nueva: 'NuevaClave77' });
    check('código equivocado → 400 "Código inválido o vencido"', mal.status === 400 && /inválido o vencido/.test(mal.j.error), JSON.stringify(mal.j));
    const otroUser = await post('/api/auth/recuperar/confirmar', { usuario: 'Ganaadmin', codigo, nueva: 'NuevaClave77' });
    check('el código de Pedro no sirve para cambiar la contraseña de Laura', otroUser.status === 400);
    const raroConf = await post('/api/auth/recuperar/confirmar', { usuario: ['pedro.adm'], codigo: { a: 1 }, nueva: 'NuevaClave77' });
    check('datos con formato raro (listas, objetos) → 400, sin error 500', raroConf.status === 400, String(raroConf.status));
    check('la sesión vieja de Pedro sigue abierta antes de cambiar la contraseña', await sesionValida(ckP));

    const bien = await post('/api/auth/recuperar/confirmar', { usuario: 'pedro.adm', codigo, nueva: 'NuevaClave77' });
    check('código correcto → contraseña cambiada', bien.status === 200 && /cambiada/.test(bien.j.mensaje), JSON.stringify(bien.j));
    check('al cambiarla se cierran TODAS las sesiones viejas de Pedro', !(await sesionValida(ckP)));
    check('la contraseña anterior ya no entra', (await login('pedro.adm')).status === 401);
    const nuevaP = await login('pedro.adm', 'NuevaClave77');
    check('la contraseña nueva sí entra', nuevaP.status === 200 && !!nuevaP.cookie);
    ckP = nuevaP.cookie;
    check('a Pedro le llega el aviso "Tu contraseña del turnero se cambió"', !!(await esperarMsg(502, /contraseña del turnero se cambió/)));
    check('el mismo código no sirve dos veces', (await post('/api/auth/recuperar/confirmar', { usuario: 'pedro.adm', codigo, nueva: 'OtraClave88' })).status === 400);
    const act = JSON.stringify((await get('/api/actividad', ck)).j);
    check('el reporte de actividad registra la solicitud y la recuperación (sin guardar el código)',
      /Pidió recuperar su contraseña/.test(act) && /Recuperó su contraseña/.test(act) && !act.includes(codigo), act.slice(0, 200));

    // ── 4) Restablecer (administrador principal) ────────────────────────────
    seccion('Restablecer contraseña (administrador principal)');
    check('sin sesión → 401', (await post('/api/auth/admins/3/restablecer', {})).status === 401);
    check('un administrador que no es principal → 403', (await post('/api/auth/admins/3/restablecer', {}, ckP)).status === 403);
    check('sobre sí mismo → 400 (eso se hace en "Mi cuenta")', (await post('/api/auth/admins/1/restablecer', {}, ck)).status === 400);
    check('id que no existe (999, "abc") → 404', (await post('/api/auth/admins/999/restablecer', {}, ck)).status === 404 && (await post('/api/auth/admins/abc/restablecer', {}, ck)).status === 404);
    check('la sesión de Ana sigue abierta antes de restablecer', await sesionValida(ckA));
    const rs = await post('/api/auth/admins/3/restablecer', {}, ck);
    const temporal = rs.j.temporal;
    check('el principal restablece a Ana: recibe una contraseña temporal de 12 caracteres', rs.status === 200 && /^[A-Za-z2-9]{12}$/.test(temporal || ''), JSON.stringify(rs.j));
    check('las sesiones abiertas de Ana se cierran', !(await sesionValida(ckA)));
    check('la contraseña anterior de Ana ya no entra', (await login('ana.adm')).status === 401);
    const la = await login('ana.adm', temporal);
    check('Ana entra con la temporal y el sistema le pide cambiarla (debeCambiar)', la.status === 200 && la.j.admin.debeCambiar === true, JSON.stringify(la.j));
    const cambio = await post('/api/auth/me/clave', { actual: temporal, nueva: 'ClaveDeAna55' }, la.cookie);
    check('Ana cambia la temporal en "Mi cuenta" y su sesión sigue abierta (con la cookie nueva)', cambio.status === 200 && !!cambio.cookie && await sesionValida(cambio.cookie), JSON.stringify(cambio.j));
    check('…la cookie de antes del cambio ya no sirve', !(await sesionValida(la.cookie)));
    check('…y ya no le pide cambiarla', (await get('/api/auth/me', cambio.cookie)).j.admin?.debeCambiar === false);
    check('la temporal ya no entra después del cambio', (await login('ana.adm', temporal)).status === 401);
    const rs2 = await post('/api/auth/admins/2/restablecer', {}, ck);
    check('al restablecer a Pedro (con Telegram) le llega el aviso', rs2.status === 200 && !!(await esperarMsg(502, /restableció tu contraseña/)));
    check('cada restablecimiento da una temporal distinta', rs2.j.temporal !== temporal);
    const act2 = JSON.stringify((await get('/api/actividad', ck)).j);
    check('la actividad registra "Restableció una contraseña" pero NUNCA la temporal', /Restableció una contraseña/.test(act2) && !act2.includes(temporal) && !act2.includes(rs2.j.temporal));
    const log = srv.log;
    check('ni el código ni las temporales aparecen en el log del servidor', !log.includes(codigo) && !log.includes(temporal) && !log.includes(rs2.j.temporal));

    // ── 5) "Mi cuenta": cambiar la propia contraseña cierra las otras sesiones ─
    seccion('Cambiar la propia contraseña');
    const otraPc = (await login('Ganaadmin')).cookie;           // Laura abierta en otro equipo
    const mio = await post('/api/auth/me/clave', { actual: CLAVE, nueva: 'LauraNueva44' }, ck);
    check('Laura cambia su contraseña y sigue con su sesión', mio.status === 200 && await sesionValida(mio.cookie));
    check('la sesión de Laura en el otro equipo se cierra', !(await sesionValida(otraPc)) && !(await sesionValida(ck)));
    check('contraseña actual incorrecta → 401', (await post('/api/auth/me/clave', { actual: 'mala', nueva: 'LauraNueva55' }, mio.cookie)).status === 401);
    ck = mio.cookie;
    const copia = (await login('ana.adm', 'ClaveDeAna55')).cookie;     // alguien copió la cookie de Ana
    check('antes de "Salir", la cookie copiada funciona', await sesionValida(copia));
    await post('/api/auth/logout', {}, copia);
    check('después de "Salir", esa misma cookie ya NO sirve (aunque alguien la haya copiado)', !(await sesionValida(copia)));

    // ── 6) Límite de intentos (al final: deja bloqueada la IP por 5 minutos) ─
    seccion('Límite de intentos desde la misma IP');
    const intentos = [];
    for (let i = 0; i < 6; i++) intentos.push((await post('/api/auth/recuperar/confirmar', { usuario: 'pedro.adm', codigo: '123456', nueva: 'NuevaClave77' })).status);
    const corte = intentos.indexOf(429);   // ya hubo 1 fallo antes en este mismo minuto (código reutilizado)
    check('tras 5 códigos fallidos en un minuto la IP queda bloqueada (429), nunca entra', corte >= 1 && corte <= 5 && intentos.slice(0, corte).every(s => s === 400) && intentos.slice(corte).every(s => s === 429), intentos.join(','));
    check('el bloqueo de la recuperación NO bloquea el login normal', (await login('ana.adm', 'ClaveDeAna55')).status === 200);
    check('ni bloquea pedir un código', (await post('/api/auth/recuperar/solicitar', { usuario: 'ana.adm', captcha: CAP })).status === 200);
    check('el servidor sigue sano después de todo', (await get('/api/salud')).status === 200 && !/TypeError|ReferenceError|Unhandled/.test(srv.log), srv.log.slice(-600));
  } catch (e) {
    check('la prueba terminó sin errores inesperados', false, e.stack);
  } finally {
    await parar(srv);
    tg.close(); google.close();
    try { await cuentaPublicada(); } catch (e) { check('la prueba de la cuenta publicada terminó sin errores', false, e.stack); }
    fs.rmSync(TMP, { recursive: true, force: true });
  }
  console.log('\n══════════════════════════════════════');
  console.log(` Recuperación y acceso: ${ok} correctas, ${fail} fallidas`);
  console.log('══════════════════════════════════════');
  if (fail) console.log(' Fallaron:\n  - ' + fallos.join('\n  - '));
  process.exit(fail ? 1 : 0);
}
main();
