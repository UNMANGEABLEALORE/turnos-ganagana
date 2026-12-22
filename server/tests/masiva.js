/**
 * masiva.js — Prueba de uso masivo: 20 cajas con 20 asesoras atendiendo a la vez (+4 de relevo), como en un día real de la oficina.
 * Corre contra un servidor LOCAL aislado (nunca contra Render). Todas las asesoras salen por la MISMA IP, igual que en la
 * oficina (Render ve una sola IP pública), así que también mide los límites anti-abuso que cuentan por IP.
 *   1. Registro de 24 asesoras y aprobación por el administrador
 *   2. Inicio de jornada: las 24 entran con cédula y PIN casi al mismo tiempo
 *   3. 20 cajas abiertas (el máximo del sistema) + 2 TV + panel; las 4 de relevo no pueden quitarle la caja a otra
 *   4. Jornada intensa: 20 cajas llamando turnos sin parar (mucho más rápido que en la vida real) + "volver a llamar" + ayudas
 *   5. PIN equivocado de varias asesoras en el mismo minuto: ¿se bloquea la oficina entera?
 *   6. Cambio de turno: 4 asesoras salen y las 4 de relevo toman esas cajas (solo si el administrador se las asigna)
 *   7. Corte de red: todas las cajas y TV se desconectan y vuelven a la vez
 * Uso: node server/tests/masiva.js   (DURACION_SEG=90 por defecto para la jornada intensa)
 */
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { io } = require(path.join(__dirname, '..', '..', 'client', 'node_modules', 'socket.io-client'));

const PORT = 3962, BASE = `http://localhost:${PORT}`;
const CAP = '10000000-aaaa-bbbb-cccc-000000000001', CLAVE = 'ClavePrueba9x';
const TMP = path.join(os.tmpdir(), `gg-masiva-${Date.now()}`);
const CAJAS = 20, ASESORAS = 24, DURACION = (parseInt(process.env.DURACION_SEG) || 90) * 1000;
const dormir = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, fail = 0; const fallos = [], medidas = [];
const check = (n, c, e = '') => { c ? ok++ : (fail++, fallos.push(n)); console.log(`  ${c ? '✔' : '✘'} ${n} ${c ? '' : e}`); };
const medir = (n, v) => { medidas.push(`${n}: ${v}`); console.log(`  📏 ${n}: ${v}`); };
const seccion = t => console.log(`\n▶ ${t}`);
const pct = (arr, p) => { if (!arr.length) return 0; const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
const resumen = arr => `p50 ${pct(arr, 0.5)} ms · p95 ${pct(arr, 0.95)} ms · máx ${Math.max(0, ...arr)} ms (${arr.length} muestras)`;

const NOMBRES = ['Laura Gómez', 'Ana Torres', 'Beatriz Ruiz', 'Carolina Díaz', 'Daniela Castro', 'Elena Vargas', 'Fernanda Rojas', 'Gloria Méndez',
  'Helena Suárez', 'Isabel Herrera', 'Juliana Moreno', 'Karen Ortiz', 'Lucía Ramírez', 'Mónica Parra', 'Natalia Cruz', 'Olga Reyes',
  'Paola Jiménez', 'Rosa Medina', 'Sandra Pineda', 'Tatiana Cárdenas', 'Valentina Ríos', 'Ximena Acosta', 'Yolanda Peña', 'Zulma Quintero'];
const CEDULAS = NOMBRES.map((_, i) => String(1105000000 + i * 7919 + 13));
const PINES = ['4827', '7391', '5206', '6148', '3972', '8530', '2694', '9415', '1758', '6083', '4971', '3562', '8296', '5814', '2047', '7639', '9182', '1475', '6350', '3819', '5741', '2869', '7430', '4196'];

function persona() {
  const jar = {};
  const f = async (metodo, ruta, cuerpo) => {
    const t0 = Date.now();
    const r = await fetch(BASE + ruta, { method: metodo, headers: { 'Content-Type': 'application/json', Cookie: f.cookie() }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
    for (const c of r.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); const v = kv.slice(i + 1); if (v) jar[kv.slice(0, i)] = v; else delete jar[kv.slice(0, i)]; }
    let json = null; try { json = await r.json(); } catch { /* sin cuerpo */ }
    return { status: r.status, json: json || {}, ms: Date.now() - t0 };
  };
  f.cookie = () => Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
  return f;
}
const conectar = (cookie) => new Promise((res, rej) => {
  const s = io(BASE, { transports: ['websocket'], forceNew: true, reconnection: false, timeout: 8000, extraHeaders: cookie ? { Cookie: cookie } : {} });
  s.once('connect', () => res(s)); s.once('connect_error', rej);
});
const emitir = (s, ev, d, ms = 5000) => new Promise(r => { const t0 = Date.now(); const t = setTimeout(() => r({ timeout: true, ms: ms }), ms); s.emit(ev, d, x => { clearTimeout(t); r({ ...(x || {}), ms: Date.now() - t0 }); }); });

function sembrar() {
  fs.mkdirSync(path.join(TMP, 'cred'), { recursive: true });
  fs.writeFileSync(path.join(TMP, 'cred', 'administradores.json'), JSON.stringify([{ usuario: 'Ganaadmin', clave: CLAVE, nombre: 'Laura Martínez', principal: true }]));
  const cajas_estado = {}; for (let c = 1; c <= CAJAS; c++) cajas_estado[c] = 'activa';
  fs.writeFileSync(path.join(TMP, 'store.json'), JSON.stringify({ config: { contador: 0, ultimo_id: 0, establecimiento: 'GanaGana', volumen: 1, silencio: false, num_cajas: CAJAS, cajas_estado }, historial: [] }));
}
function arrancar() {
  const p = spawn(process.execPath, [path.join(__dirname, '..', 'index.js')], {
    env: { ...process.env, PORT: String(PORT), STORE_PATH: path.join(TMP, 'store.json'), CREDENCIALES_DIR: path.join(TMP, 'cred'), DATABASE_URL: '', NODE_ENV: 'test',
      TELEGRAM_BOT_TOKEN: '', RECAPTCHA_SITEKEY: '', RECAPTCHA_SECRET: '', ASESORAS_OBLIGATORIO: 'si', VIGILANCIA_INTERVALO_MS: '60000' },   // límites anti-abuso REALES (no se suben)
    stdio: ['ignore', 'pipe', 'pipe'] });
  p.log = ''; p.stdout.on('data', d => p.log += d); p.stderr.on('data', d => p.log += d);
  return p;
}
const parar = p => new Promise(r => { if (!p || p.exitCode !== null) return r(); p.once('exit', r); p.kill('SIGKILL'); });

async function main() {
  sembrar();
  const srv = arrancar();
  const sockets = [];
  const abrir = async cookie => { const s = await conectar(cookie); sockets.push(s); return s; };
  try {
    for (let i = 0; i < 100; i++) { try { if ((await fetch(BASE + '/api/salud')).ok) break; } catch { /* aún no */ } await dormir(150); }
    const admin = persona();
    const lg = await admin('POST', '/api/auth/login', { usuario: 'Ganaadmin', clave: CLAVE, captcha: CAP, consentimiento: true });
    check('preparación: el administrador entra', lg.status === 200, `status ${lg.status}`);

    // ── 1) Registro ───────────────────────────────────────────────────────
    seccion(`1. Registro de ${ASESORAS} asesoras desde el mismo equipo/red (como el primer día en la oficina)`);
    const as = NOMBRES.map((nombre, i) => ({ nombre, cedula: CEDULAS[i], pin: PINES[i], h: persona() }));
    const regs = await Promise.all(as.map(a => a.h('POST', '/api/asesoras/registro', { cedula: a.cedula, nombre: a.nombre, clave: a.pin, consentimiento: true })));
    const regOk = regs.filter(r => r.status === 201 || r.status === 200).length;
    check(`las ${ASESORAS} se registran (ninguna bloqueada por el límite de la red)`, regOk === ASESORAS, regs.filter(r => r.status !== 201 && r.status !== 200).map(r => `${r.status} ${r.json.error}`).slice(0, 3).join(' | '));
    medir('tiempo de registro (cifrado de cédula y PIN)', resumen(regs.map(r => r.ms)));
    const lista = (await admin('GET', '/api/asesoras')).json.asesoras || [];
    for (const a of as) a.id = lista.find(x => x.nombre === a.nombre)?.id;
    const apr = await Promise.all(as.map(a => admin('POST', `/api/asesoras/${a.id}/aprobar`)));
    check(`el administrador aprueba a las ${ASESORAS}`, apr.every(r => r.status === 200));

    // ── 2) Inicio de jornada ──────────────────────────────────────────────
    seccion(`2. Inicio de jornada: las ${ASESORAS} entran con cédula y PIN casi a la vez`);
    const ent = await Promise.all(as.map(async (a, i) => { await dormir(i * 50); return a.h('POST', '/api/asesoras/entrar', { cedula: a.cedula, clave: a.pin }); }));
    check(`las ${ASESORAS} entran con su PIN (sin 429 por compartir la IP de la oficina)`, ent.every(r => r.status === 200), ent.filter(r => r.status !== 200).map(r => `${r.status} ${r.json.error}`).slice(0, 3).join(' | '));
    medir('tiempo de entrada con cédula + PIN', resumen(ent.map(r => r.ms)));
    const carga = await Promise.all(as.map(a => Promise.all(['/api/config', '/api/asesoras/yo', '/api/estado'].map(r => a.h('GET', r)))));
    const cargaPlano = carga.flat();
    check(`las ${ASESORAS} cargan la pantalla de su caja (config, sesión y estado) sin errores`, cargaPlano.every(r => r.status === 200), cargaPlano.filter(r => r.status !== 200).map(r => r.status).join(','));
    medir('carga de la pantalla de la caja (por petición)', resumen(cargaPlano.map(r => r.ms)));

    // ── 3) Cajas, TV y panel ─────────────────────────────────────────────
    seccion(`3. ${CAJAS} cajas abiertas (máximo del sistema) + 2 TV + panel del administrador`);
    const tv1 = await abrir(), tv2 = await abrir(), panel = await abrir(admin.cookie());
    check('TV 1 (con voz) se conecta', (await emitir(tv1, 'identificar', { tipo: 'pantalla', voz: true })).ok);
    check('TV 2 (/pantalla?voz=no) se conecta', (await emitir(tv2, 'identificar', { tipo: 'pantalla', voz: false })).ok);
    check('el panel del administrador se conecta', (await emitir(panel, 'identificar', { tipo: 'admin' })).ok);
    const enCaja = as.slice(0, CAJAS), sinCaja = as.slice(CAJAS);
    const idents = await Promise.all(enCaja.map(async (a, i) => {
      a.caja = i + 1; a.s = await abrir(a.h.cookie());
      return emitir(a.s, 'identificar', { tipo: 'caja', caja: a.caja, clientId: `pc-${a.caja}` });
    }));
    check(`las ${CAJAS} asesoras abren su caja a la vez`, idents.every(r => r.ok), idents.filter(r => !r.ok).map(r => r.error).slice(0, 3).join(' | '));
    medir('tiempo para abrir la caja (identificar)', resumen(idents.map(r => r.ms)));
    const intrusas = await Promise.all(sinCaja.map(async (a, i) => { a.s = await abrir(a.h.cookie()); return emitir(a.s, 'identificar', { tipo: 'caja', caja: (i % CAJAS) + 1, clientId: `pc-extra-${i}` }); }));
    check(`las ${ASESORAS - CAJAS} de relevo NO pueden abrir una caja ocupada`, intrusas.every(r => !r.ok), intrusas.filter(r => r.ok).length + ' entraron');
    const cajaInexistente = await emitir(sinCaja[0].s, 'identificar', { tipo: 'caja', caja: CAJAS + 1, clientId: 'pc-13' });
    check(`no se puede abrir una caja ${CAJAS + 1} que no existe`, !cajaInexistente.ok);
    for (const a of sinCaja) { a.s.disconnect(); a.s = null; }
    const latidos = setInterval(() => { for (const s of sockets) if (s.connected) s.emit('heartbeat'); }, 10_000);

    // ── 4) Jornada intensa ───────────────────────────────────────────────
    seccion(`4. Jornada intensa: ${CAJAS} cajas llamando sin parar durante ${DURACION / 1000} s`);
    const vistosTv = [], vistosTv2 = new Set(), vistosPanel = new Set(), retrasoTv = [];
    const enviado = new Map(), llegoTv = new Map();   // la TV puede recibir el turno ANTES de que la caja reciba su respuesta
    tv1.on('nuevo_turno', d => { vistosTv.push(d.turno); llegoTv.set(d.turno, Date.now()); });
    tv2.on('nuevo_turno', d => vistosTv2.add(d.turno));
    panel.on('nuevo_turno', d => vistosPanel.add(d.turno));
    const entregados = [], latLlamar = [], latRepetir = [], errores = [];
    let rebotes = 0, ayudasOk = 0, ayudasMal = 0, repeticiones = 0;
    const fin = Date.now() + DURACION;
    await Promise.all(enCaja.map(async (a, i) => {
      await dormir(Math.random() * 1500);
      let n = 0;
      while (Date.now() < fin) {
        const t0 = Date.now();
        const r = await emitir(a.s, 'llamar_turno', { caja: a.caja });
        if (r.ok) { enviado.set(r.turno, t0); entregados.push({ turno: r.turno, caja: a.caja }); latLlamar.push(r.ms); n++; }
        else if (/Espera un momento/.test(r.error || '')) rebotes++;
        else errores.push(`caja ${a.caja}: ${r.timeout ? 'sin respuesta' : r.error}`);
        if (n % 5 === 3) { const rp = await emitir(a.s, 'repetir_turno', { caja: a.caja }); if (rp.ok) { repeticiones++; latRepetir.push(rp.ms); } }
        if (n === 4 && i % 4 === 0) { const ay = await emitir(a.s, 'pedir_ayuda', { caja: a.caja, categoria: 'apoyo' }); ay.ok ? ayudasOk++ : (ayudasMal++, errores.push(`ayuda caja ${a.caja}: ${ay.error}`)); }
        await dormir(800 + Math.random() * 1700);   // 0,8–2,5 s entre turnos por caja (en la vida real son minutos)
      }
    }));
    await dormir(1500);
    for (const [t, t0] of enviado) if (llegoTv.has(t)) retrasoTv.push(llegoTv.get(t) - t0);
    const nums = entregados.map(e => e.turno).sort((x, y) => x - y);
    check(`turnos entregados: ${nums.length} (todas las cajas trabajando)`, nums.length > CAJAS * 10);
    check(`ningún número de turno se repitió entre las ${CAJAS} cajas`, new Set(nums).size === nums.length);
    check('los números van seguidos, sin saltos', nums.every((v, k) => k === 0 || v === nums[k - 1] + 1), `de ${nums[0]} a ${nums[nums.length - 1]}`);
    check('cada caja llamó turnos (ninguna quedó por fuera)', enCaja.every(a => entregados.some(e => e.caja === a.caja)));
    check('ningún error ni llamada sin respuesta', errores.length === 0, errores.slice(0, 4).join(' | '));
    check('el anti-rebote es por caja: dos asesoras pulsando a la vez no se frenan entre sí', rebotes === 0, `${rebotes} rechazos "Espera un momento"`);
    check('la TV 1 mostró TODOS los turnos', nums.every(t => vistosTv.includes(t)), `faltan ${nums.filter(t => !vistosTv.includes(t)).length}`);
    check('la TV 1 los recibió en orden', vistosTv.every((v, k) => k === 0 || v > vistosTv[k - 1]));
    check('la TV 2 mostró todos los turnos (las dos TV sincronizadas)', nums.every(t => vistosTv2.has(t)));
    check('el panel del administrador vio todos los turnos', nums.every(t => vistosPanel.has(t)));
    check(`"Volver a llamar" funcionó (${repeticiones} veces)`, repeticiones > 0);
    check(`pedir ayuda desde varias cajas a la vez (${ayudasOk})`, ayudasOk === CAJAS / 4 && ayudasMal === 0);
    const est = (await fetch(BASE + '/api/estado')).json ? await (await fetch(BASE + '/api/estado')).json() : {};
    check('el contador del servidor coincide con los turnos entregados', est.contador === nums.length, `contador ${est.contador} vs ${nums.length}`);
    medir('ritmo de la prueba', `${(nums.length / (DURACION / 60000)).toFixed(0)} turnos/min (un día real pesado: ~2–5 turnos/min)`);
    medir('llamar turno → respuesta a la caja', resumen(latLlamar));
    medir('llamar turno → aparece en la TV', resumen(retrasoTv));
    medir('volver a llamar → respuesta', resumen(latRepetir));
    const hist = await admin('GET', '/api/historial');
    check('el historial del panel carga con la jornada completa', hist.status === 200);
    medir('carga del historial', `${hist.ms} ms`);
    const salud = await (await fetch(BASE + '/api/salud')).json();
    check('salud del servidor: cajas OK durante la jornada', salud.cajas === 'ok', JSON.stringify(salud));
    check('salud del servidor: TV OK (2 conectadas, 1 con voz)', salud.tv === 'ok', JSON.stringify(salud));
    const diag = await (await fetch(BASE + '/api/estado-sistema/diagnostico', { headers: { cookie: admin.cookie() } })).text();
    const mem = /(\d+) MB de memoria/.exec(diag); medir('memoria del servidor al final de la jornada', mem ? `${mem[1]} MB` : 'n/d');

    // ── 5) PIN equivocado ─────────────────────────────────────────────────
    seccion('5. Varias asesoras se equivocan de PIN en el mismo minuto (misma IP de la oficina)');
    const malos = [];
    for (let i = 0; i < 25; i++) malos.push((await persona()('POST', '/api/asesoras/entrar', { cedula: CEDULAS[i % ASESORAS], clave: '0369' })).status);
    const bloqueos = malos.filter(s => s === 429).length;
    medir('25 PIN equivocados de distintas asesoras desde la oficina', `${malos.filter(s => s === 401).length} rechazados (401) · ${bloqueos} con "Demasiados intentos" (429)`);
    check('los PIN equivocados de unas NO bloquean a toda la oficina', bloqueos === 0, `${bloqueos} bloqueos`);
    const buena = await persona()('POST', '/api/asesoras/entrar', { cedula: sinCaja[0].cedula, clave: sinCaja[0].pin });
    check('justo después, una asesora con su PIN bueno entra', buena.status === 200, `${buena.status} ${buena.json.error || ''}`);
    const ladron = persona(), victima = enCaja[CAJAS - 1], intentos = [];
    for (let i = 0; i < 6; i++) intentos.push((await ladron('POST', '/api/asesoras/entrar', { cedula: victima.cedula, clave: '0' + (i + 2) + '5' + (i + 1) })).status);
    // (esa cédula ya llevaba 1 fallo de la prueba anterior: el bloqueo llega al completar 5)
    check('quien intenta adivinar el PIN de UNA asesora sí queda bloqueado (5 fallos → 429)', intentos.filter(s => s === 401).length <= 5 && intentos[intentos.length - 1] === 429, intentos.join(','));
    const otraBien = await persona()('POST', '/api/asesoras/entrar', { cedula: sinCaja[1].cedula, clave: sinCaja[1].pin });
    check('ese bloqueo es solo para esa cédula: las demás siguen entrando', otraBien.status === 200, String(otraBien.status));

    // ── 6) Cambio de turno ────────────────────────────────────────────────
    seccion('6. Cambio de turno: 4 asesoras salen y las 4 de relevo toman sus cajas');
    const salen = enCaja.slice(0, 4), entran = sinCaja.slice(0, 4);
    await Promise.all(salen.map(async a => { await emitir(a.s, 'liberar_caja', {}); await a.h('POST', '/api/asesoras/salir'); a.s.disconnect(); }));
    const reent = await Promise.all(entran.map(a => a.h('POST', '/api/asesoras/entrar', { cedula: a.cedula, clave: a.pin })));
    check('las 4 de relevo entran', reent.every(r => r.status === 200), reent.map(r => r.status).join(','));
    const sinPermiso = await Promise.all(entran.map(async (a, k) => { a.s = await abrir(a.h.cookie()); a.caja = salen[k].caja; return emitir(a.s, 'identificar', { tipo: 'caja', caja: a.caja, clientId: `pc-${a.caja}` }); }));
    check('sin permiso del admin NO pueden abrir la caja (libre) de otra asesora', sinPermiso.every(r => !r.ok && /es de otra asesora/.test(r.error || '')), sinPermiso.map(r => r.ok ? 'entró' : r.error).slice(0, 2).join(' | '));
    // El administrador asigna cada caja a la asesora de relevo (Asesoras → Su caja); a la anterior se le quita sola
    const asg = await Promise.all(entran.map(a => admin('POST', `/api/asesoras/${a.id}/caja`, { caja: a.caja })));
    check('el administrador asigna las 4 cajas', asg.every(r => r.status === 200));
    await dormir(300);
    const asign = ((await admin('GET', '/api/asesoras')).json.asesoras || []).filter(x => x.cajaAsignada);
    const dobles = [...new Set(asign.map(x => x.cajaAsignada))].filter(c => asign.filter(x => x.cajaAsignada === c).length > 1);
    check('ninguna caja queda asignada a dos asesoras', dobles.length === 0, `cajas ${dobles.join(', ')}`);
    check('a las que salieron se les quitó la caja automáticamente', salen.every(a => !asign.some(x => x.id === a.id)));
    const conPermiso = await Promise.all(entran.map(a => emitir(a.s, 'identificar', { tipo: 'caja', caja: a.caja, clientId: `pc-${a.caja}` })));
    check('con la caja asignada, las 4 de relevo abren su caja', conPermiso.every(r => r.ok), conPermiso.filter(r => !r.ok).map(r => r.error).slice(0, 2).join(' | '));
    const trasCambio = await Promise.all(entran.map(a => emitir(a.s, 'llamar_turno', { caja: a.caja })));
    check('y llaman turnos sin problema', trasCambio.every(r => r.ok), trasCambio.filter(r => !r.ok).map(r => r.error).slice(0, 2).join(' | '));
    const deVuelta = await salen[0].h('POST', '/api/asesoras/entrar', { cedula: salen[0].cedula, clave: salen[0].pin });
    const sv = await abrir(salen[0].h.cookie());
    const quitar = await emitir(sv, 'identificar', { tipo: 'caja', caja: salen[0].caja, clientId: 'pc-intrusa' });
    check('la que salió no puede volver a quitarle la caja a la nueva', deVuelta.status === 200 && !quitar.ok, quitar.error);
    const otraLibre = await emitir(sv, 'identificar', { tipo: 'caja', caja: salen[1].caja, clientId: 'pc-intrusa' });
    check('ni abrir otra caja que ya tiene dueña', !otraLibre.ok, otraLibre.error);
    sv.disconnect();

    // ── 7) Corte de red ───────────────────────────────────────────────────
    seccion('7. Corte de red: todas las cajas y TV se caen y vuelven al mismo tiempo');
    const activas = [...enCaja.slice(4), ...entran];
    const antes = (await (await fetch(BASE + '/api/estado')).json()).contador;
    for (const a of activas) a.s.disconnect(); tv1.disconnect(); tv2.disconnect();
    await dormir(2000);
    const t0 = Date.now();
    const vuelta = await Promise.all(activas.map(async a => { a.s = await abrir(a.h.cookie()); return emitir(a.s, 'identificar', { tipo: 'caja', caja: a.caja, clientId: `pc-${a.caja}` }); }));
    const tvA = await abrir(), tvB = await abrir();
    const tvVuelta = await Promise.all([emitir(tvA, 'identificar', { tipo: 'pantalla', voz: true }), emitir(tvB, 'identificar', { tipo: 'pantalla', voz: false })]);
    check(`las ${activas.length} cajas recuperan su caja al volver la red`, vuelta.every(r => r.ok), vuelta.filter(r => !r.ok).map(r => r.error).slice(0, 2).join(' | '));
    check('las 2 TV vuelven', tvVuelta.every(r => r.ok));
    medir('tiempo para que todo vuelva', `${Date.now() - t0} ms`);
    check('no se perdió ni se inventó ningún turno con el corte', (await (await fetch(BASE + '/api/estado')).json()).contador === antes);
    const post = await Promise.all(activas.map(a => emitir(a.s, 'llamar_turno', { caja: a.caja })));
    check(`después del corte las ${CAJAS} cajas siguen llamando`, post.every(r => r.ok));
    clearInterval(latidos);
    const errLog = srv.log.split('\n').filter(l => /Error|TypeError|ReferenceError|UnhandledPromise/i.test(l) && !/conexiones desde este equipo/.test(l));
    check('el servidor no registró errores internos en toda la prueba', errLog.length === 0, errLog.slice(0, 3).join(' | '));
  } catch (e) {
    check('la prueba terminó sin excepciones', false, e.stack);
  } finally {
    for (const s of sockets) s.disconnect();
    await parar(srv);
    fs.rmSync(TMP, { recursive: true, force: true });
  }
  console.log('\n📏 Medidas:'); medidas.forEach(m => console.log('   ' + m));
  console.log(`\n Uso masivo: ${ok} correctas, ${fail} fallidas`);
  if (fallos.length) console.log(' Fallidas:\n  - ' + fallos.join('\n  - '));
  process.exit(fail ? 1 : 0);
}
main();
