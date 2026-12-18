process.env.ASESORAS_OBLIGATORIO = process.env.ASESORAS_OBLIGATORIO || 'no';   // estas pruebas usan las cajas sin inicio de sesión de asesora (lo prueba asesoras.js)
/**
 * estres.js — Pruebas "tiranas": intentar tumbar el turnero y encontrarle fallas.
 * Corre contra un servidor LOCAL (nunca contra Render) con 2000 turnos de historial, como un día muy pesado.
 *   1. Carrera: 4 cajas llamando a la vez → ningún número repetido ni saltado
 *   2. Fuzzing de eventos en tiempo real (datos basura, enormes, prototipos, tipos raros)
 *   3. Saltarse la interfaz: "devolver turno" (deshabilitado) y llamar desde una caja ajena
 *   4. Inundación de eventos de un solo equipo
 *   5. Avalancha de conexiones (muchos equipos a la vez) y fuga de memoria (conectar/desconectar)
 *   6. Fuzzing HTTP de todas las rutas (cuerpos raros, enormes, métodos, rutas inventadas)
 *   7. Carga HTTP concurrente: tiempos de respuesta
 *   8. Apagón brusco (kill -9) en plena operación: no se pierde ni se repite ningún turno
 * Uso: node server/tests/estres.js
 */
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
let ioc;
try { ioc = require('socket.io-client'); } catch { ioc = require(path.join(__dirname, '..', '..', 'client', 'node_modules', 'socket.io-client')); }

const PORT = 3961, BASE = `http://localhost:${PORT}`;
const CAP = '10000000-aaaa-bbbb-cccc-000000000001', CLAVE = 'ClavePrueba9x';
const TMP = path.join(os.tmpdir(), `gg-estres-${Date.now()}`);
const STORE = path.join(TMP, 'store.json');
const dormir = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, fail = 0; const fallos = [], medidas = [];
const check = (n, c, e = '') => { c ? ok++ : (fail++, fallos.push(n)); console.log(`  ${c ? '✔' : '✘'} ${n} ${c ? '' : e}`); };
const medir = (n, v) => { medidas.push(`${n}: ${v}`); console.log(`  📏 ${n}: ${v}`); };
const seccion = t => console.log(`\n▶ ${t}`);
const pct = (arr, p) => { const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };

function sembrar() {
  fs.mkdirSync(path.join(TMP, 'cred'), { recursive: true });
  fs.writeFileSync(path.join(TMP, 'cred', 'administradores.json'), JSON.stringify([{ usuario: 'Ganaadmin', clave: CLAVE, nombre: 'Laura Martínez', principal: true }]));
  const ahora = Date.now(), historial = [];
  for (let i = 0; i < 2000; i++) historial.push({ id: i + 1, turno: i, caja: (i % 4) + 1, llamado_en: '', ts: ahora - (2000 - i) * 20_000 });
  fs.writeFileSync(STORE, JSON.stringify({ config: { contador: 2000, ultimo_id: 2000, establecimiento: 'GanaGana', volumen: 1, silencio: false,
    cajas_estado: { 1: 'activa', 2: 'activa', 3: 'activa', 4: 'activa' } }, historial }));
}
function arrancar() {
  const p = spawn(process.execPath, ['--expose-gc', path.join(__dirname, '..', 'index.js')], {
    env: { ...process.env, PORT: String(PORT), STORE_PATH: STORE, CREDENCIALES_DIR: path.join(TMP, 'cred'), DATABASE_URL: '', NODE_ENV: 'test',
      TELEGRAM_BOT_TOKEN: '', RECAPTCHA_SITEKEY: '', RECAPTCHA_SECRET: '', VIGILANCIA_INTERVALO_MS: '60000',
      LIMITE_API_MINUTO: '100000' },   // aquí se mide el servidor, no el anti-inundación (ese lo prueba seguridad.js)
    stdio: ['ignore', 'pipe', 'pipe'] });
  p.log = ''; p.stdout.on('data', d => p.log += d); p.stderr.on('data', d => p.log += d);
  return p;
}
const esperar = async () => { for (let i = 0; i < 80; i++) { try { if ((await fetch(`${BASE}/api/estado`)).ok) return true; } catch {} await dormir(250); } return false; };
const parar = p => new Promise(r => { if (!p || p.exitCode !== null) return r(); p.once('exit', r); p.kill('SIGKILL'); });
const vivo = async () => { try { return (await fetch(`${BASE}/api/salud`, { signal: AbortSignal.timeout(5000) })).ok; } catch { return false; } };
const conectar = (opts = {}) => new Promise((res, rej) => {
  const s = ioc(BASE, { transports: ['websocket'], forceNew: true, reconnection: false, timeout: 8000, ...opts });
  s.once('connect', () => res(s)); s.once('connect_error', rej);
});
const emitir = (s, ev, datos, ms = 3000) => new Promise(r => { const t = setTimeout(() => r({ timeout: true }), ms); s.emit(ev, datos, x => { clearTimeout(t); r(x || {}); }); });
async function memoria(cookie) {
  const t = await (await fetch(`${BASE}/api/estado-sistema/diagnostico`, { headers: { cookie } })).text();
  const m = /(\d+) MB de memoria/.exec(t); return m ? Number(m[1]) : null;
}

async function main() {
  sembrar();
  let srv = arrancar();
  const sockets = [];
  try {
    if (!(await esperar())) throw new Error('El servidor no arrancó:\n' + srv.log.slice(-800));
    const lg = await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usuario: 'Ganaadmin', clave: CLAVE, captcha: CAP, consentimiento: true }) });
    const cookie = (lg.headers.get('set-cookie') || '').split(';')[0];
    check('preparación: el administrador entra (con 2000 turnos de historial cargados)', lg.status === 200, `status ${lg.status}`);

    // ── 1) Carrera ─────────────────────────────────────────────────────────
    seccion('1. Carrera: 4 cajas llamando turnos al mismo tiempo');
    const cajas = [];
    for (let c = 1; c <= 4; c++) {
      const s = await conectar(); sockets.push(s);
      const r = await emitir(s, 'identificar', { tipo: 'caja', caja: c, clientId: `equipo-${c}` });
      cajas.push(s); if (!r.ok) check(`la caja ${c} se identifica`, false, JSON.stringify(r));
    }
    const recibidos = [];
    const t0 = Date.now();
    await Promise.all(cajas.map(async (s, i) => {
      for (let k = 0; k < 25; k++) {
        const r = await emitir(s, 'llamar_turno', { caja: i + 1 });
        if (r.ok) recibidos.push(r.turno);
        await dormir(410);   // apenas por encima del anti-rebote: lo más rápido que permite el sistema
      }
    }));
    const numeros = [...recibidos].sort((a, b) => a - b);
    const unicos = new Set(numeros);
    check('100 llamadas simultáneas: 100 turnos entregados', recibidos.length === 100, `entregados ${recibidos.length}`);
    check('ningún número se repitió entre cajas', unicos.size === recibidos.length);
    check('los números son seguidos (2000 → 2099), sin saltos', numeros[0] === 2000 && numeros[numeros.length - 1] === 2099);
    const est = await (await fetch(`${BASE}/api/estado`)).json();
    check('el contador quedó exactamente en 2100', est.contador === 2100, String(est.contador));
    medir('tiempo para 100 turnos en 4 cajas a la vez', `${((Date.now() - t0) / 1000).toFixed(1)} s`);
    const rapido = await Promise.all([1, 2, 3].map(() => emitir(cajas[0], 'llamar_turno', { caja: 1 })));
    check('doble/triple clic en el mismo instante: solo 1 turno (anti-rebote del servidor)', rapido.filter(r => r.ok).length === 1, JSON.stringify(rapido.map(r => r.ok)));

    // ── 2) Fuzzing de eventos ──────────────────────────────────────────────
    seccion('2. Fuzzing: datos basura a todos los eventos en tiempo real');
    const antes = (await (await fetch(`${BASE}/api/estado`)).json()).contador;
    const basura = [undefined, null, 0, -1, 1e308, NaN, '', 'x'.repeat(90_000), [], [1, 2], { caja: '1; DROP TABLE turnos' },
      { caja: { $gt: 0 } }, { caja: '1e3' }, { caja: 1.5 }, { caja: -0 }, { caja: '０１' }, { caja: [1] }, { caja: true },
      { __proto__: { caja: 1 } }, { constructor: { prototype: { admin: true } } }, { tipo: 'admin' }, { tipo: 'caja', caja: 99, clientId: 'x' },
      { tipo: 'caja', caja: 1, clientId: { a: 1 } }, { tipo: ['caja'] }, { descripcion: 'x'.repeat(90_000), caja: 1 }, { caja: 1, descripcion: 12345 }, { caja: 1, categoria: 'sistema', texto: 'x'.repeat(90_000) }, { caja: 1, categoria: { a: 1 } }];
    const intruso = await conectar(); sockets.push(intruso);
    let respuestas = 0, sinResponder = 0, aceptados = 0;
    for (const ev of ['identificar', 'llamar_turno', 'devolver_turno', 'repetir_turno', 'pedir_ayuda', 'reportar_novedad', 'heartbeat', 'evento_inventado', '__proto__', 'constructor']) {
      for (const d of basura) {
        const r = await emitir(intruso, ev, d, 800);
        if (r.timeout) sinResponder++; else { respuestas++; if (r.ok && ev !== 'identificar') aceptados++; }
      }
    }
    check(`${8 * basura.length} eventos basura: el servidor sigue vivo`, await vivo());
    check('ningún evento basura logró llamar, devolver o reportar algo', aceptados === 0, `aceptados ${aceptados}`);
    const despues = (await (await fetch(`${BASE}/api/estado`)).json()).contador;
    check('el contador no se movió con la basura', despues === antes, `${antes} → ${despues}`);
    check('ningún error de programación en el log (TypeError, ReferenceError, no capturado)', !/TypeError|ReferenceError|Unhandled|uncaught/i.test(srv.log), srv.log.match(/.*(TypeError|ReferenceError|Unhandled).*/i)?.[0]);
    medir('eventos basura respondidos / ignorados', `${respuestas} / ${sinResponder}`);

    // ── 3) Saltarse la interfaz ────────────────────────────────────────────
    seccion('3. Saltarse la interfaz con un programa propio');
    const dev = await emitir(cajas[0], 'devolver_turno', { caja: 1 });
    await dormir(450);
    check('"Devolver turno" está deshabilitado: el servidor también lo rechaza aunque se envíe a mano', dev.ok !== true, JSON.stringify(dev));
    const ajena = await emitir(cajas[0], 'llamar_turno', { caja: 2 });
    check('la caja 1 no puede llamar turnos de la caja 2', ajena.ok !== true && /no tiene asignada/.test(ajena.error || ''), JSON.stringify(ajena));
    const robo = await conectar(); sockets.push(robo);
    const r1 = await emitir(robo, 'identificar', { tipo: 'caja', caja: 3, clientId: 'otro-equipo' });
    check('otro equipo no puede quitarle la caja 3 a quien la está usando', r1.ok !== true, JSON.stringify(r1));
    const adm = await emitir(robo, 'identificar', { tipo: 'admin' });
    check('hacerse pasar por administrador sin sesión → rechazado', adm.ok !== true);
    // "Volver a llamar": ráfaga, caja ajena y caja desactivada
    const tvR = await conectar(); sockets.push(tvR);
    await emitir(tvR, 'identificar', { tipo: 'pantalla' });
    let avisosTv = 0; tvR.on('turno_repetido', () => avisosTv++);
    const cont0 = (await (await fetch(`${BASE}/api/estado`)).json()).contador;
    const rafaga = await Promise.all(Array.from({ length: 30 }, () => emitir(cajas[1], 'repetir_turno', { caja: 2 })));
    await dormir(500);
    check('"Volver a llamar" 30 veces en el mismo instante: solo 1 pasa y la TV recibe 1 aviso (no 30)', rafaga.filter(r => r.ok).length === 1 && avisosTv === 1, `pasaron ${rafaga.filter(r => r.ok).length}, avisos ${avisosTv}`);
    check('...y el contador de turnos no se movió', (await (await fetch(`${BASE}/api/estado`)).json()).contador === cont0);
    const rpAjena = await emitir(cajas[0], 'repetir_turno', { caja: 2 });
    check('la caja 1 no puede "volver a llamar" el turno de la caja 2', rpAjena.ok !== true && /no tiene asignada/.test(rpAjena.error || ''), JSON.stringify(rpAjena));
    const errInterno = await emitir(cajas[3], 'llamar_turno', { caja: 4 });
    await fetch(`${BASE}/api/caja/4/estado`, { method: 'POST', headers: { cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ estado: 'inactiva' }) });
    await dormir(450);
    const inact = await emitir(cajas[3], 'llamar_turno', { caja: 4 });
    check('una caja desactivada por el administrador no puede llamar', inact.ok !== true, JSON.stringify(inact));
    const inactR = await emitir(cajas[3], 'repetir_turno', { caja: 4 });
    check('una caja desactivada tampoco puede "volver a llamar"', inactR.ok !== true, JSON.stringify(inactR));
    await fetch(`${BASE}/api/caja/4/estado`, { method: 'POST', headers: { cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ estado: 'activa' }) });
    void errInterno;

    // ── 4) Inundación de eventos ───────────────────────────────────────────
    seccion('4. Inundación: un equipo envía 2000 eventos de golpe');
    const flood = await conectar(); sockets.push(flood);
    let cortado = false; flood.on('disconnect', () => { cortado = true; });
    for (let i = 0; i < 2000; i++) flood.emit('heartbeat');
    await dormir(1500);
    check('el equipo que inunda queda desconectado', cortado);
    check('el servidor sigue vivo y las cajas legítimas siguen conectadas', await vivo() && cajas.every(s => s.connected));

    // ── 5) Avalancha de conexiones y memoria ───────────────────────────────
    seccion('5. Avalancha: 400 conexiones a la vez desde el mismo equipo (tope: 60 por IP)');
    const mem0 = await memoria(cookie);
    const tA = Date.now();
    const olas = await Promise.allSettled(Array.from({ length: 400 }, () => conectar()));
    const conectados = olas.filter(x => x.status === 'fulfilled').map(x => x.value);
    medir('conexiones aceptadas', `${conectados.length} de 400 en ${((Date.now() - tA) / 1000).toFixed(1)} s`);
    await dormir(800);
    const vivas = conectados.filter(s => s.connected).length + sockets.filter(s => s.connected).length;
    medir('conexiones que siguen abiertas tras el tope', String(vivas));
    check('el tope por IP funciona: no quedan más de 60 conexiones abiertas de un mismo equipo', vivas <= 60, `abiertas ${vivas}`);
    check('las cajas que ya estaban conectadas no se caen por la avalancha', cajas.every(s => s.connected));
    const tS = Date.now(); const sigue = await vivo();
    medir('respuesta de /api/salud con 400 conexiones', `${Date.now() - tS} ms`);
    check('con 400 conexiones el servidor sigue respondiendo (< 3 s)', sigue && Date.now() - tS < 3000);
    const memPico = await memoria(cookie);
    conectados.forEach(s => s.close());
    await dormir(2500);
    for (let ciclo = 0; ciclo < 3; ciclo++) {
      const ola = await Promise.allSettled(Array.from({ length: 40 }, () => conectar()));
      ola.filter(x => x.status === 'fulfilled').forEach(x => x.value.close());
      await dormir(800);
    }
    await dormir(3000);
    const nueva = await conectar().catch(() => null);
    check('tras la avalancha y los cierres, el equipo puede volver a conectarse (contador por IP sin fugas)', !!nueva?.connected);
    nueva?.close();
    const memFin = await memoria(cookie);
    medir('memoria del servidor (inicio → pico → tras 3 olas de conexiones y cierres)', `${mem0} → ${memPico} → ${memFin} MB`);
    check('sin fuga de memoria grave: tras cerrar todo, la memoria no queda 100 MB por encima del inicio', memFin !== null && memFin - mem0 < 100, `${mem0} → ${memFin}`);
    const lat = [];
    for (let i = 0; i < 5; i++) { const t = Date.now(); await emitir(cajas[1], 'llamar_turno', { caja: 2 }); lat.push(Date.now() - t); await dormir(420); }
    medir('llamar turno después de la avalancha (máx)', `${Math.max(...lat)} ms`);
    check('después de la avalancha, llamar un turno responde en menos de 1 s', Math.max(...lat) < 1000, lat.join(','));

    // ── 6) Fuzzing HTTP ────────────────────────────────────────────────────
    seccion('6. Fuzzing HTTP: todas las rutas con datos raros');
    const rutas = ['/api/auth/login', '/api/auth/logout', '/api/auth/recuperar/solicitar', '/api/auth/recuperar/confirmar', '/api/auth/me/clave',
      '/api/auth/me/vinculos', '/api/auth/admins', '/api/auth/admins/1', '/api/auth/admins/1/restablecer', '/api/config', '/api/contador',
      '/api/reset', '/api/caja/1/estado', '/api/caja/1/liberar', '/api/cajas', '/api/novedades', '/api/novedades/1', '/api/telegram/codigo',
      '/api/estado-sistema/revisar', '/api/auth/oauth/google', '/api/auth/oauth/google/callback', '/api/ruta-que-no-existe', '/api/../../etc/passwd',
      '/api/%00', '/api/auth/oauth/%2e%2e%2f'];
    const cuerpos = ['{', '[]', 'null', '"texto"', '{"usuario":{"$ne":null},"clave":{"$ne":null}}', JSON.stringify({ a: 'x'.repeat(60_000) }),
      JSON.stringify(JSON.parse('{"__proto__":{"admin":true},"principal":true}')), '{"a":' .repeat(500) + '1' + '}'.repeat(500),
      JSON.stringify({ usuario: "' OR 1=1 --", clave: "' OR '1'='1", consentimiento: true }), JSON.stringify({ estado: '<script>alert(1)</script>' })];
    let total = 0, errores500 = 0, conTraza = 0, sinRespuesta = 0;
    const codigos = {};
    for (const ruta of rutas) for (const metodo of ['GET', 'POST', 'PUT', 'DELETE', 'PATCH']) for (const cuerpo of (metodo === 'GET' ? [null] : cuerpos)) {
      total++;
      try {
        const r = await fetch(`${BASE}${ruta}`, { method: metodo, redirect: 'manual', signal: AbortSignal.timeout(5000),
          headers: cuerpo ? { 'Content-Type': 'application/json' } : {}, body: cuerpo });
        codigos[r.status] = (codigos[r.status] || 0) + 1;
        const txt = await r.text();
        if (r.status >= 500) errores500++;
        if (/at .+\.js:\d+|node_modules|Error: |SyntaxError/.test(txt)) conTraza++;
      } catch { sinRespuesta++; }
    }
    medir('peticiones HTTP raras (códigos)', `${total} → ${Object.entries(codigos).map(([k, v]) => `${k}:${v}`).join(' ')}`);
    check('ninguna petición rara produjo error 500', errores500 === 0, `500: ${errores500}`);
    check('ninguna respuesta muestra rastros internos (archivos, líneas, errores de Node)', conTraza === 0, `con rastro: ${conTraza}`);
    check('todas las peticiones tuvieron respuesta (ninguna colgó el servidor)', sinRespuesta === 0, `sin respuesta: ${sinRespuesta}`);
    const grande = await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ a: 'x'.repeat(200_000) }) });
    check('cuerpo de 200 KB → rechazado (413), no se procesa', grande.status === 413, String(grande.status));
    const sinAdmin = await (await fetch(`${BASE}/api/auth/admins`)).status;
    check('tras el fuzzing, las rutas privadas siguen cerradas (401) y nadie quedó como administrador por "__proto__"', sinAdmin === 401);
    check('el servidor sigue vivo después del fuzzing HTTP', await vivo());

    // ── 7) Carga HTTP concurrente ──────────────────────────────────────────
    seccion('7. Carga: 50 usuarios pidiendo el estado a la vez, 8 rondas');
    const tiempos = []; let limitados = 0;
    for (let ronda = 0; ronda < 8; ronda++) {
      await Promise.all(Array.from({ length: 50 }, async () => {
        const t = Date.now(); const r = await fetch(`${BASE}/api/estado`); await r.arrayBuffer();
        if (r.status === 429) limitados++; else tiempos.push(Date.now() - t);
      }));
    }
    medir('/api/estado bajo carga (mediana / p95 / máx)', `${pct(tiempos, 0.5)} / ${pct(tiempos, 0.95)} / ${Math.max(...tiempos)} ms (limitadas por anti-inundación: ${limitados})`);
    check('bajo carga, el 95 % responde en menos de 1,5 s', pct(tiempos, 0.95) < 1500);

    // ── 8) Apagón brusco ───────────────────────────────────────────────────
    seccion('8. Apagón: se mata el servidor (kill -9) mientras llama turnos');
    const ultimoAntes = (await (await fetch(`${BASE}/api/estado`)).json()).contador;
    let entregado = null;
    for (let i = 0; i < 3; i++) { const r = await emitir(cajas[0], 'llamar_turno', { caja: 1 }); if (r.ok) entregado = r.turno; await dormir(420); }
    sockets.forEach(s => s.close());
    await parar(srv);
    srv = arrancar();
    check('el servidor vuelve a arrancar después del apagón', await esperar(), srv.log.slice(-400));
    const tras = await (await fetch(`${BASE}/api/estado`)).json();
    check('ningún turno entregado se perdió: el contador sigue después del último entregado', entregado !== null && tras.contador === entregado + 1, `antes ${ultimoAntes}, último entregado ${entregado}, ahora ${tras.contador}`);
    const s2 = await conectar(); await emitir(s2, 'identificar', { tipo: 'caja', caja: 1, clientId: 'equipo-1' });
    const sig = await emitir(s2, 'llamar_turno', { caja: 1 });
    check('el siguiente turno después del apagón no repite ningún número', sig.ok && sig.turno === tras.contador, JSON.stringify(sig));
    s2.close();
    check('el archivo de datos quedó sano (se puede leer como JSON válido)', (() => { try { return !!JSON.parse(fs.readFileSync(STORE, 'utf8')).config; } catch { return false; } })());
  } catch (e) {
    check('las pruebas terminaron sin errores inesperados', false, e.stack);
  } finally {
    sockets.forEach(s => { try { s.close(); } catch {} });
    await parar(srv);
    fs.rmSync(TMP, { recursive: true, force: true });
  }
  console.log('\n══════════════════════════════════════');
  console.log(` Estrés y ataque: ${ok} correctas, ${fail} fallidas`);
  console.log('══════════════════════════════════════');
  if (medidas.length) console.log(' Medidas:\n  - ' + medidas.join('\n  - '));
  if (fail) console.log(' Fallaron:\n  - ' + fallos.join('\n  - '));
  process.exit(fail ? 1 : 0);
}
main();
