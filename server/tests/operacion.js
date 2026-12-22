process.env.ASESORAS_OBLIGATORIO = process.env.ASESORAS_OBLIGATORIO || 'no';   // estas pruebas usan las cajas sin inicio de sesión de asesora (lo prueba asesoras.js)
/**
 * operacion.js — Pruebas de la operación diaria en Render.   Uso:  node server/tests/operacion.js
 *   A) Reinicio automático del contador a A00 cada mañana (hora de Colombia).
 *   B) Reinicio de Render con el disco BORRADO: turnos, contador, administradores y sesiones deben sobrevivir (base de datos).
 *   C) Número que continúa al otro día + depuración de turnos de más de 7 días (el contador nunca se depura).
 *      B y C usan Postgres de laboratorio (PGlite, dentro de Node): no hace falta instalar nada ni se toca Supabase.
 */
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');

let ioc;
try { ioc = require('socket.io-client'); }
catch { ioc = require(path.join(__dirname, '..', '..', 'client', 'node_modules', 'socket.io-client')); }

const PORT = 3996, BASE = `http://localhost:${PORT}`, CAP = '10000000-aaaa-bbbb-cccc-000000000001';
const TMP = path.join(os.tmpdir(), `gg-op-${Date.now()}`);
const CRED = path.join(TMP, 'cred'), STORE = path.join(TMP, 'data', 'store.json');
const DB_DIR = path.join(TMP, 'pg');                  // base de datos de prueba (Postgres de laboratorio)
const DB_URL = 'pglite:' + DB_DIR;
const dormir = ms => new Promise(r => setTimeout(r, ms));

let ok = 0, fail = 0; const fallos = [];
const check = (n, c, e = '') => { if (c) { ok++; console.log(`  ✔ ${n}`); } else { fail++; fallos.push(n); console.log(`  ✘ ${n} ${e}`); } };
const seccion = t => console.log(`\n▶ ${t}`);

const hoyColombia = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
const horaColombia = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Bogota', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());

function escribirStore(config) {
  fs.mkdirSync(path.dirname(STORE), { recursive: true });
  fs.writeFileSync(STORE, JSON.stringify({
    config: { contador: 50, establecimiento: 'Prueba', volumen: 1, silencio: false, cajas_estado: { 1: 'activa', 2: 'activa', 3: 'activa', 4: 'activa' }, ...config },
    historial: []
  }));
}

function arrancar(envExtra = {}) {
  const p = spawn(process.execPath, [path.join(__dirname, '..', 'index.js')], {
    env: { ...process.env, PORT: String(PORT), STORE_PATH: STORE, CREDENCIALES_DIR: CRED, GRACIA_MS: '500', DEVOLVER_HABILITADO: 'si',   // aquí se prueba la lógica de devolver (en producción está apagada)
           REPETIR_ESPERA_MS: '1500', AYUDA_ESPERA_MS: '1500',   // espera entre "volver a llamar" más corta para no alargar la prueba (en producción son 5 s)
     
           DATABASE_URL: '', ...envExtra },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  p.log = ''; p.stdout.on('data', d => p.log += d); p.stderr.on('data', d => p.log += d);
  return p;
}
async function esperar() { for (let i = 0; i < 60; i++) { try { if ((await fetch(`${BASE}/api/salud`)).ok) return true; } catch {} await dormir(250); } return false; }
async function parar(p) { if (!p || p.exitCode !== null) return; await new Promise(r => { p.on('exit', r); p.kill('SIGKILL'); setTimeout(r, 3000); }); await dormir(300); }
const estado = async () => (await fetch(`${BASE}/api/estado`)).json();
const login = (u, c) => fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ usuario: u, clave: c, captcha: CAP, consentimiento: true }) });

async function main() {
  fs.mkdirSync(CRED, { recursive: true });
  fs.writeFileSync(path.join(CRED, 'administradores.json'), JSON.stringify([
    { usuario: 'Ganaadmin', clave: 'ClavePrueba9x', nombre: 'Laura Martínez', rol: 'Administradora', principal: true }
  ]));
  let srv = null;

  try {
    // ───────────────────────────────────────────────────────────────────────
    seccion('A) Reinicio automático del contador cada mañana');
    escribirStore({ ultimo_reinicio: '2000-01-01', hora_reinicio: '00:00', reinicio_diario: true });
    srv = arrancar(); await esperar();
    let e = await estado();
    check('día nuevo y hora pasada → el contador vuelve a A00 al arrancar', e.contador === 0, `contador=${e.contador}`);
    check('queda registrada la fecha de hoy (hora de Colombia)', JSON.parse(fs.readFileSync(STORE, 'utf8')).config.ultimo_reinicio === hoyColombia());
    await parar(srv);

    escribirStore({ ultimo_reinicio: '2000-01-01', hora_reinicio: '00:00' });   // sin configurar nada
    srv = arrancar(); await esperar();
    check('POR DEFECTO el contador NO se reinicia al día siguiente (la numeración sigue: los turnos son de papel)', (await estado()).contador === 50);
    check('el panel lo muestra apagado por defecto', (await (await fetch(`${BASE}/api/config`)).json()).reinicioDiario === false);
    await parar(srv);

    escribirStore({ ultimo_reinicio: '2000-01-01', hora_reinicio: '00:00', reinicio_diario: false });
    srv = arrancar(); await esperar();
    check('con el reinicio diario DESACTIVADO no se toca el contador', (await estado()).contador === 50);
    await parar(srv);

    escribirStore({});   // datos de antes de esta función: sin fecha de último reinicio
    srv = arrancar(); await esperar();
    check('primera vez con la función: NO borra el contador de quien ya está trabajando', (await estado()).contador === 50);
    await parar(srv);

    if (horaColombia() !== '23:59') {
      escribirStore({ ultimo_reinicio: '2000-01-01', hora_reinicio: '23:59', reinicio_diario: true });
      srv = arrancar(); await esperar();
      check('antes de la hora configurada no se reinicia', (await estado()).contador === 50);
      await parar(srv);
    }

    escribirStore({ ultimo_reinicio: hoyColombia(), hora_reinicio: '00:00', reinicio_diario: true });
    srv = arrancar(); await esperar();
    check('si ya se reinició hoy, un reinicio del servidor a mediodía NO vuelve a A00', (await estado()).contador === 50);

    const lg = await login('Ganaadmin', 'ClavePrueba9x');
    const cookie = (lg.headers.get('set-cookie') || '').split(';')[0];
    const post = b => fetch(`${BASE}/api/config`, { method: 'POST', headers: { cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
    check('hora de reinicio inválida (25:00) → 400', (await post({ horaReinicio: '25:00' })).status === 400);
    check('reinicio diario con valor raro ("si") → 400', (await post({ reinicioDiario: 'si' })).status === 400);
    const okCfg = await post({ reinicioDiario: true, horaReinicio: '05:45' });
    const cfg = await (await fetch(`${BASE}/api/config`)).json();
    check('cambiar la hora desde el panel se guarda (05:45)', okCfg.status === 200 && cfg.horaReinicio === '05:45' && cfg.reinicioDiario === true);
    check('/api/sistema sin sesión → 401', (await fetch(`${BASE}/api/sistema`)).status === 401);
    const sis = await (await fetch(`${BASE}/api/sistema`, { headers: { cookie } })).json();
    check('/api/sistema con sesión muestra hora de Colombia y reinicio diario', /^\d\d:\d\d$/.test(sis.horaColombia) && sis.horaReinicio === '05:45');
    const salud = await (await fetch(`${BASE}/api/salud`)).json();
    check('/api/salud responde (la usa Render para vigilar el servicio)', salud.ok === true);
    await parar(srv);

    // ───────────────────────────────────────────────────────────────────────
    seccion('D) Fijar número, cajas nuevas y reporte de actividad');
    escribirStore({ ultimo_reinicio: hoyColombia() });
    srv = arrancar(); await esperar();
    const lgD = await login('Ganaadmin', 'ClavePrueba9x');
    const ckD = (lgD.headers.get('set-cookie') || '').split(';')[0];
    const HD = { cookie: ckD, 'Content-Type': 'application/json' };
    const postD = (r, b) => fetch(`${BASE}${r}`, { method: 'POST', headers: HD, body: JSON.stringify(b) });
    const getD = async r => (await fetch(`${BASE}${r}`, { headers: { cookie: ckD } })).json();

    check('sin sesión no se puede fijar el número ni cambiar cajas (401)',
      (await fetch(`${BASE}/api/contador`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"turno":"C23"}' })).status === 401 &&
      (await fetch(`${BASE}/api/cajas`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"accion":"agregar"}' })).status === 401);
    let malos = 0;
    for (const m of ['F23', 'Z99', 'C2', 'CC23', '23C', '', 'Ñ23', 'C23X', "C2'; DROP TABLE contador;--", 5, null, { $ne: 1 }]) if ((await postD('/api/contador', { turno: m })).status !== 400) malos++;
    check('turnos mal escritos o con letras fuera de A–E (F23, Z99, C2, SQL, objetos…) → 400 y el número no cambia', malos === 0 && (await estado()).contador === 50);
    const fj = await postD('/api/contador', { turno: 'c23' });
    check('fijar "c23" → el próximo turno es C23 (contador 223)', fj.status === 200 && (await estado()).contador === 223);
    check('se pueden fijar los extremos E99 y A00', (await postD('/api/contador', { turno: 'E99' })).status === 200 && (await estado()).contador === 499 &&
      (await postD('/api/contador', { turno: 'A00' })).status === 200 && (await estado()).contador === 0);
    await postD('/api/contador', { turno: 'C23' });

    check('al inicio hay 4 cajas', (await (await fetch(`${BASE}/api/config`)).json()).numCajas === 4);
    const ag = await postD('/api/cajas', { accion: 'agregar' }); const agj = await ag.json();
    check('agregar caja → se crea la Caja 5 y devuelve su enlace', ag.status === 200 && agj.numCajas === 5 && agj.caja === 5 && /\/caja\/5\?animaciones=no$/.test(agj.enlace), JSON.stringify(agj));
    check('la configuración y el estado ya muestran 5 cajas', (await (await fetch(`${BASE}/api/config`)).json()).numCajas === 5 && Object.keys((await estado()).cajas).length === 5);
    check('acción rara ("explotar") → 400', (await postD('/api/cajas', { accion: 'explotar' })).status === 400);

    const s5 = ioc(BASE, { transports: ['websocket'], forceNew: true, reconnection: false });
    await new Promise(r => s5.on('connect', r));
    const id5 = await new Promise(r => s5.emit('identificar', { tipo: 'caja', caja: 5, clientId: 'eq-5' }, r));
    const ll5 = await new Promise(r => s5.emit('llamar_turno', { caja: 5 }, r));
    check('una asesora puede abrir la Caja 5 y llamar turnos desde ella', id5.ok === true && ll5.ok === true && ll5.turno === 223, JSON.stringify([id5, ll5]));
    const id6 = await new Promise(r => s5.emit('identificar', { tipo: 'caja', caja: 6, clientId: 'eq-6' }, r));
    check('la Caja 6 todavía no existe: se rechaza con un mensaje claro', id6.ok === false && /no existe/.test(id6.error), JSON.stringify(id6));
    await new Promise(r => s5.emit('identificar', { tipo: 'caja', caja: 5, clientId: 'eq-5' }, r));
    // Devolver turno (F8): deshace el último turno de esa caja
    const eh0 = await estado();
    await dormir(450);
    const dv = await new Promise(r => s5.emit('devolver_turno', { caja: 5 }, r));
    const eh1 = await estado();
    check('devolver turno: la asesora deshace su último (contador baja 1 y el turno vuelve a quedar libre)', dv.ok === true && dv.turno === 223 && eh1.contador === 223 && eh0.contador === 224, JSON.stringify([dv, eh0.contador, eh1.contador]));
    check('devolver turno: la caja ya no muestra ese turno y "hoy" baja en 1', eh1.cajas[5] === null && eh1.turnosHoy === eh0.turnosHoy - 1 && !eh1.hoyPorCaja[5], JSON.stringify([eh1.cajas[5], eh0.turnosHoy, eh1.turnosHoy]));
    await dormir(450);
    const dv2 = await new Promise(r => s5.emit('devolver_turno', { caja: 5 }, r));
    check('devolver turno: no se puede devolver un turno ajeno / sin turno propio', dv2.ok === false, JSON.stringify(dv2));
    const rpSin = await new Promise(r => s5.emit('repetir_turno', { caja: 5 }, r));
    check('volver a llamar: una caja que todavía no ha llamado ningún turno no puede repetir', rpSin.ok === false && /todavía no ha llamado/.test(rpSin.error), JSON.stringify(rpSin));
    const sx = ioc(BASE, { transports: ['websocket'], forceNew: true, reconnection: false });
    await new Promise(r => sx.on('connect', r));
    const dvx = await new Promise(r => sx.emit('devolver_turno', { caja: 5 }, r));
    check('devolver turno: un equipo que no tiene la caja es rechazado', dvx.ok === false && /no tiene asignada/.test(dvx.error), JSON.stringify(dvx));
    sx.close();
    await dormir(450);
    const ll5b = await new Promise(r => s5.emit('llamar_turno', { caja: 5 }, r));
    check('tras devolver, el siguiente llamado repite el mismo número (C23)', ll5b.ok === true && ll5b.turno === 223, JSON.stringify(ll5b));
    // ── Volver a llamar: la TV anuncia otra vez el turno en atención, sin gastar número ──
    const sTvR = ioc(BASE, { transports: ['websocket'], forceNew: true, reconnection: false });
    await new Promise(r => sTvR.on('connect', r));
    await new Promise(r => sTvR.emit('identificar', { tipo: 'pantalla' }, r));
    const repetidos = [], nuevosR = [];
    sTvR.on('turno_repetido', d => repetidos.push(d)); sTvR.on('nuevo_turno', d => nuevosR.push(d));
    const ehR0 = await estado();
    const rp = await new Promise(r => s5.emit('repetir_turno', { caja: 5 }, r));
    await dormir(300);
    const ehR1 = await estado();
    check('volver a llamar: responde ok con el mismo turno (C23) y la misma caja', rp.ok === true && rp.turno === 223 && rp.caja === 5, JSON.stringify(rp));
    check('volver a llamar: la TV recibe el aviso del mismo turno y NO llega como turno nuevo', repetidos.length === 1 && repetidos[0].turno === 223 && repetidos[0].caja === 5 && nuevosR.length === 0, JSON.stringify([repetidos, nuevosR.length]));
    check('volver a llamar: no gasta número (contador, turnos de hoy y últimos llamados quedan igual)',
      ehR1.contador === ehR0.contador && ehR1.turnosHoy === ehR0.turnosHoy && JSON.stringify(ehR1.ultimos) === JSON.stringify(ehR0.ultimos), JSON.stringify([ehR0.contador, ehR1.contador]));
    const rp2 = await new Promise(r => s5.emit('repetir_turno', { caja: 5 }, r));
    await dormir(200);
    check('volver a llamar: dos seguidas → la segunda espera (no se llena la TV de avisos)', rp2.ok === false && /Espera \d+ s/.test(rp2.error) && repetidos.length === 1, JSON.stringify(rp2));
    await dormir(1500);
    const rp3 = await new Promise(r => s5.emit('repetir_turno', { caja: 5 }, r));
    await dormir(200);
    check('volver a llamar: pasada la espera se puede repetir otra vez', rp3.ok === true && repetidos.length === 2, JSON.stringify(rp3));
    const sy = ioc(BASE, { transports: ['websocket'], forceNew: true, reconnection: false });
    await new Promise(r => sy.on('connect', r));
    const rpy = await new Promise(r => sy.emit('repetir_turno', { caja: 5 }, r));
    check('volver a llamar: un equipo que no tiene esa caja es rechazado', rpy.ok === false && /no tiene asignada/.test(rpy.error) && repetidos.length === 2, JSON.stringify(rpy));
    const rpMal = await Promise.all([undefined, null, {}, { caja: 0 }, { caja: 99 }, { caja: 'abc' }].map(d => new Promise(r => s5.emit('repetir_turno', d, r))));
    check('volver a llamar: datos inválidos se rechazan sin romper nada', rpMal.every(x => x && x.ok === false), JSON.stringify(rpMal));
    sy.close(); sTvR.close();

    // Quitar una caja en uso: se le cierra a la asesora al instante
    const despl = new Promise(r => s5.once('caja_desplazada', r));
    const qt = await postD('/api/cajas', { accion: 'quitar' });
    const motivo = await Promise.race([despl, dormir(1500).then(() => null)]);
    check('quitar la Caja 5 en uso: se elimina y a la asesora le llega el aviso de cierre', qt.status === 200 && (await qt.json()).numCajas === 4 && motivo && /eliminó esta caja/.test(motivo.motivo), JSON.stringify(motivo));
    await dormir(450);
    const llx = await new Promise(r => s5.emit('llamar_turno', { caja: 5 }, r));
    check('la asesora de una caja eliminada ya no puede llamar turnos', llx.ok === false, JSON.stringify(llx));
    s5.close(); await dormir(300);
    let ultimo = 0;
    for (let i = 0; i < 17; i++) ultimo = (await postD('/api/cajas', { accion: 'agregar' })).status;
    check('el máximo es 20 cajas: la 21 se rechaza (409)', ultimo === 409 && (await (await fetch(`${BASE}/api/config`)).json()).numCajas === 20);
    check('con 20 cajas el servidor sigue entregando estado y presencia', Object.keys((await estado()).cajas).length === 20 && Object.keys((await getD('/api/presencia')).cajas).length === 20);
    for (let i = 0; i < 16; i++) await postD('/api/cajas', { accion: 'quitar' });

    // Registros de actividad
    await postD('/api/config', { volumen: 0.5 });
    await postD('/api/reset', {});
    await login('Ganaadmin', 'clave-mala');
    const nuevoD = await postD('/api/auth/admins', { nombre: 'Camila Torres', usuario: 'camila.t', clave: 'Clave2026', rol: 'Asesora' });
    const act = await getD('/api/actividad');
    const acc = act.filas.map(f => f.accion);
    check('el reporte anota inicios de sesión, número fijado, cajas agregadas/quitadas, reinicio y cambios de configuración',
      ['Inicio de sesión', 'Fijó el número actual', 'Agregó una caja', 'Quitó una caja', 'Reinició el contador', 'Cambió la configuración', 'Creó un administrador'].every(a => acc.includes(a)), acc.join(' | '));
    check('un intento con clave equivocada queda marcado como "Intento de acceso fallido"', acc.includes('Intento de acceso fallido'));
    const fila = act.filas.find(f => f.accion === 'Fijó el número actual');
    check('cada fila dice quién, cuándo y el detalle ("de … a C23")', fila && fila.usuario === 'Ganaadmin' && /C23/.test(fila.detalle) && !isNaN(Date.parse(fila.cuando)), JSON.stringify(fila));
    check('el resumen por administrador cuenta sus acciones', act.resumen.length >= 1 && act.resumen[0].usuario === 'Ganaadmin' && act.resumen[0].acciones >= 10);
    check('el reporte NO guarda contraseñas', !JSON.stringify(act).includes('ClavePrueba9x') && !JSON.stringify(act).includes('Clave2026') && !JSON.stringify(act).includes('clave-mala'));
    const lgC = await login('camila.t', 'Clave2026');
    const ckC = (lgC.headers.get('set-cookie') || '').split(';')[0];
    const actC = await (await fetch(`${BASE}/api/actividad`, { headers: { cookie: ckC } })).json();
    check('una administradora que NO es principal solo ve sus propias acciones', nuevoD.status === 200 && actC.filas.length >= 1 && actC.filas.every(f => f.usuario === 'camila.t') && actC.soloPropia === true, JSON.stringify(actC.filas.map(f => f.usuario)));
    // Eliminar a un administrador conectado: su sesión se cierra al instante
    const idCamila = (await nuevoD.json()).admin.id;
    const sAd = ioc(BASE, { transports: ['websocket'], forceNew: true, reconnection: false, extraHeaders: { cookie: ckC } });
    await new Promise(r => sAd.on('connect', r));
    const idAd = await new Promise(r => sAd.emit('identificar', { tipo: 'admin' }, r));
    const cierre = new Promise(r => sAd.once('sesion_cerrada', r));
    const del = await fetch(`${BASE}/api/auth/admins/${idCamila}`, { method: 'DELETE', headers: HD });
    const msgCierre = await Promise.race([cierre, dormir(1500).then(() => null)]);
    check('eliminar a un administrador conectado: se le cierra la sesión al instante', idAd.ok === true && del.status === 200 && msgCierre && /eliminado/.test(msgCierre.motivo), JSON.stringify([idAd, del.status, msgCierre]));
    check('y con su cookie ya no puede entrar a nada (401)', (await fetch(`${BASE}/api/actividad`, { headers: { cookie: ckC } })).status === 401);
    sAd.close();
    const filtrado = await getD(`/api/actividad?admin=${act.filas.find(f => f.accion === 'Inicio de sesión').adminId}&limite=3`);
    check('el principal puede filtrar por administrador y limitar la cantidad', filtrado.filas.length <= 3 && filtrado.filas.every(f => f.usuario === 'Ganaadmin'));
    check('/api/actividad sin sesión → 401', (await fetch(`${BASE}/api/actividad`)).status === 401);
    const repHoy = await getD('/api/reportes?periodo=dia');
    check('reportes (sin base de datos): el reporte de hoy sale de la memoria y coincide con "turnos de hoy"',
      repHoy.ok && repHoy.fuente === 'archivo' && repHoy.resumen.turnos === (await estado()).turnosHoy && repHoy.serie.etiquetas.length === 18, JSON.stringify(repHoy.resumen));
    await parar(srv);

    // ───────────────────────────────────────────────────────────────────────
    seccion('B) Reinicio de Render con el disco borrado (datos en la base de datos)');
    const { PGlite } = require('@electric-sql/pglite');
    const envDb = { DATABASE_URL: DB_URL, RENDER: '1' };
    escribirStore({ contador: 0, ultimo_reinicio: hoyColombia() });
    srv = arrancar(envDb); await esperar();
    check('arranca usando la base de datos para turnos y contador', (await (await fetch(`${BASE}/api/salud`)).json()).turnos === 'postgres', srv.log.slice(-300));

    const s = ioc(BASE, { transports: ['websocket'], forceNew: true, reconnection: false });
    await new Promise(r => s.on('connect', r));
    await new Promise(r => s.emit('identificar', { tipo: 'caja', caja: 1, clientId: 'eq-op' }, r));
    for (let i = 0; i < 3; i++) { await dormir(450); await new Promise(r => s.emit('llamar_turno', { caja: 1 }, r)); }
    s.close();
    const lg2 = await login('Ganaadmin', 'ClavePrueba9x');
    const cookie2 = (lg2.headers.get('set-cookie') || '').split(';')[0];
    const nuevo = await fetch(`${BASE}/api/auth/admins`, { method: 'POST', headers: { cookie: cookie2, 'Content-Type': 'application/json' },
      body: JSON.stringify({ nombre: 'Andrés Rodríguez', usuario: 'andres.rod', clave: 'Clave2026', rol: 'Supervisor' }) });
    check('se llaman 3 turnos y se crea un administrador (control)', (await estado()).contador === 3 && nuevo.status === 200);

    // ── Ayuda (antes "novedades"): la asesora pide ayuda, el panel recibe la alerta y, si la categoría bloquea, la caja queda detenida ──
    const HA = { cookie: cookie2, 'Content-Type': 'application/json' };
    const sAdm = ioc(BASE, { transports: ['websocket'], forceNew: true, reconnection: false, extraHeaders: { cookie: cookie2 } });
    const sTv  = ioc(BASE, { transports: ['websocket'], forceNew: true, reconnection: false });
    const sC1  = ioc(BASE, { transports: ['websocket'], forceNew: true, reconnection: false });
    const sC2  = ioc(BASE, { transports: ['websocket'], forceNew: true, reconnection: false });
    await Promise.all([sAdm, sTv, sC1, sC2].map(x => new Promise(r => x.on('connect', r))));
    await new Promise(r => sAdm.emit('identificar', { tipo: 'admin' }, r));
    await new Promise(r => sTv.emit('identificar', { tipo: 'pantalla' }, r));
    await new Promise(r => sC1.emit('identificar', { tipo: 'caja', caja: 1, clientId: 'eq-op' }, r));
    await new Promise(r => sC2.emit('identificar', { tipo: 'caja', caja: 2, clientId: 'eq-op2' }, r));
    const repCorto = await new Promise(r => sC1.emit('pedir_ayuda', { caja: 1, categoria: 'otro', texto: '  ab ' }, r));
    check('ayuda: la categoría "Otro" con un mensaje vacío o muy corto → rechazada', repCorto.ok === false && /mínimo 5/.test(repCorto.error), JSON.stringify(repCorto));
    const repSinCat = await new Promise(r => sC1.emit('pedir_ayuda', { caja: 1, categoria: 'no-existe', texto: 'hola hola' }, r));
    check('ayuda: una categoría que no existe → rechazada', repSinCat.ok === false && /tipo de ayuda/.test(repSinCat.error), JSON.stringify(repSinCat));
    const repAjeno = await new Promise(r => sC2.emit('pedir_ayuda', { caja: 1, categoria: 'sistema', texto: 'Intento desde otra caja.' }, r));
    check('ayuda: otra caja NO puede pedir ayuda por la Caja 1', repAjeno.ok === false && /no tiene asignada/.test(repAjeno.error), JSON.stringify(repAjeno));

    const antesNov = await estado();
    const alertaAdm = new Promise(r => sAdm.once('novedad_nueva', r));
    const alertaTv  = new Promise(r => { sTv.once('novedad_nueva', () => r('LLEGÓ')); setTimeout(() => r('no'), 1500); });
    await dormir(1600);                                   // anti-rebote del reporte
    // Doble clic: dos envíos casi a la vez → se guarda UNA sola novedad
    const [rep1, rep2] = await Promise.all([
      new Promise(r => sC1.emit('pedir_ayuda', { caja: 1, categoria: 'sistema', texto: 'El usuario tiene un inconveniente con sus documentos <b>x</b>' }, r)),
      new Promise(r => sC1.emit('pedir_ayuda', { caja: 1, categoria: 'sistema', texto: 'El usuario tiene un inconveniente con sus documentos <b>x</b>' }, r))
    ]);
    const okRep = [rep1, rep2].filter(x => x.ok);
    check('ayuda: la asesora recibe confirmación con su turno (A02), caja y que detiene la caja', okRep.length === 1 && okRep[0].ayuda.turno === 2 && okRep[0].ayuda.caja === 1 && okRep[0].ayuda.estado === 'pendiente' && okRep[0].ayuda.bloquea === true && /Falla del sistema/.test(okRep[0].ayuda.categoria), JSON.stringify([rep1, rep2]));
    check('novedad: el doble envío no la duplica', [rep1, rep2].filter(x => !x.ok).length === 1);
    const alerta = await Promise.race([alertaAdm, dormir(2000).then(() => null)]);
    check('novedad: el panel admin recibe la alerta AL INSTANTE (sin recargar), sin la descripción', alerta && alerta.caja === 1 && alerta.turno === 2 && alerta.pendientes === 1 && !('descripcion' in alerta), JSON.stringify(alerta));
    check('novedad: la pantalla pública NO recibe los avisos de administración', (await alertaTv) === 'no');
    const eNov = await estado();
    check('novedad: el estado público marca la Caja 1 (turno A02) sin revelar la descripción', eNov.novedades?.[1]?.turno === 2 && eNov.novedades[1].estado === 'pendiente' && !JSON.stringify(eNov).includes('documentos'), JSON.stringify(eNov.novedades));
    check('novedad: el reporte NO cambia el contador ni el historial (no desaparece ni se duplica el turno)', eNov.contador === antesNov.contador && JSON.stringify(eNov.ultimos) === JSON.stringify(antesNov.ultimos) && eNov.cajas[1].turno === 2);
    await dormir(450);
    const llRet = await new Promise(r => sC1.emit('llamar_turno', { caja: 1 }, r));
    const dvRet = await new Promise(r => sC1.emit('devolver_turno', { caja: 1 }, r));
    check('novedad: con la novedad pendiente la asesora NO puede llamar otro turno (F9) ni devolverlo (F8)', llRet.ok === false && llRet.novedad === true && dvRet.ok === false && dvRet.novedad === true && (await estado()).contador === 3, JSON.stringify([llRet, dvRet]));
    check('novedad: las demás cajas siguen atendiendo normalmente', (await new Promise(r => sC2.emit('llamar_turno', { caja: 2 }, r))).ok === true && (await estado()).contador === 4);
    await dormir(450);
    await new Promise(r => sC2.emit('devolver_turno', { caja: 2 }, r));   // deja el contador como estaba (A03) para las pruebas siguientes
    const rep3 = await new Promise(r => setTimeout(() => sC1.emit('pedir_ayuda', { caja: 1, categoria: 'apoyo', texto: 'Otra ayuda de la misma caja.' }, r), 1600));
    check('ayuda: mientras esté abierta no se puede pedir otra desde la misma caja', rep3.ok === false && /sigue abierta/.test(rep3.error), JSON.stringify(rep3));

    check('novedad: GET /api/novedades sin sesión → 401', (await fetch(`${BASE}/api/novedades`)).status === 401);
    check('novedad: cambiar estado o liberar sin sesión → 401', (await fetch(`${BASE}/api/novedades/1`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"estado":"en_revision"}' })).status === 401 &&
      (await fetch(`${BASE}/api/novedades/1/liberar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"solucion":"x"}' })).status === 401);
    const lsNov = await (await fetch(`${BASE}/api/novedades?estado=abiertas`, { headers: { cookie: cookie2 } })).json();
    const nov = lsNov.novedades?.[0];
    check('novedad: el admin consulta turno, caja, fecha, descripción y estado', lsNov.novedades.length === 1 && nov.turno === 2 && nov.caja === 1 && nov.estado === 'pendiente' &&
      nov.descripcion === 'El usuario tiene un inconveniente con sus documentos <b>x</b>' && !isNaN(Date.parse(nov.creadoEn)), JSON.stringify(nov));
    const enRev = await fetch(`${BASE}/api/novedades/${nov.id}`, { method: 'POST', headers: HA, body: JSON.stringify({ estado: 'en_revision', solucion: 'Revisando con la asesora.' }) });
    const enRevJ = await enRev.json();
    check('ayuda: el admin la toma ("voy para allá"): queda "En camino" a su nombre y la caja sigue detenida', enRev.status === 200 && enRevJ.novedad.estado === 'en_revision' && enRevJ.novedad.atendidaPor === 'Ganaadmin' && (await estado()).novedades[1].estado === 'en_revision' && (await estado()).novedades[1].atendidaNombre === enRevJ.novedad.atendidaNombre);
    check('novedad: estado inválido o "liberado" por la vía normal → 400', (await fetch(`${BASE}/api/novedades/${nov.id}`, { method: 'POST', headers: HA, body: '{"estado":"liberado"}' })).status === 400 &&
      (await fetch(`${BASE}/api/novedades/${nov.id}`, { method: 'POST', headers: HA, body: '{"estado":"borrar"}' })).status === 400);
    check('novedad: id raro o inexistente → 400 / 404', (await fetch(`${BASE}/api/novedades/abc`, { method: 'POST', headers: HA, body: '{"estado":"en_revision"}' })).status === 400 &&
      (await fetch(`${BASE}/api/novedades/99999/liberar`, { method: 'POST', headers: HA, body: '{"solucion":"ok ok"}' })).status === 404);
    check('ayuda: no se puede resolver sin escribir cómo se resolvió', (await fetch(`${BASE}/api/novedades/${nov.id}/liberar`, { method: 'POST', headers: HA, body: '{"solucion":" "}' })).status === 400);
    [sAdm, sTv, sC1, sC2].forEach(x => x.close());
    await dormir(800);   // deja terminar la escritura en la base de datos

    // Render reinicia: proceso muerto de golpe + disco nuevo (sin store.json ni copias)
    await parar(srv);
    fs.rmSync(path.dirname(STORE), { recursive: true, force: true });
    check('(simulación) el disco quedó vacío como en un reinicio de Render', !fs.existsSync(STORE));
    srv = arrancar(envDb); await esperar();

    const e2 = await estado();
    check('tras el reinicio el contador SIGUE en A03 (no vuelve a A00 a mitad del día)', e2.contador === 3, `contador=${e2.contador}`);
    check('el historial de turnos se conserva', e2.ultimos.length === 3);
    check('el administrador creado desde el panel sigue existiendo y entra', (await login('andres.rod', 'Clave2026')).status === 200);
    const sigue = await fetch(`${BASE}/api/historial`, { headers: { cookie: cookie2 } });
    check('la sesión abierta antes del reinicio sigue válida (no hay que volver a entrar)', sigue.status === 200, `HTTP ${sigue.status}`);

    // ── Novedades tras el reinicio: siguen guardadas en la base de datos y la caja sigue retenida ──
    const eR = await estado();
    check('novedad: tras el reinicio la novedad sigue abierta y la Caja 1 sigue retenida', eR.novedades?.[1]?.estado === 'en_revision' && eR.novedades[1].turno === 2, JSON.stringify(eR.novedades));
    const c1b = ioc(BASE, { transports: ['websocket'], forceNew: true, reconnection: false });
    const admB = ioc(BASE, { transports: ['websocket'], forceNew: true, reconnection: false, extraHeaders: { cookie: cookie2 } });
    await Promise.all([c1b, admB].map(x => new Promise(r => x.on('connect', r))));
    await new Promise(r => c1b.emit('identificar', { tipo: 'caja', caja: 1, clientId: 'eq-op' }, r));
    await new Promise(r => admB.emit('identificar', { tipo: 'admin' }, r));
    check('novedad: tras el reinicio sigue sin poder llamar otro turno', (await new Promise(r => c1b.emit('llamar_turno', { caja: 1 }, r))).ok === false);
    const listaR = await (await fetch(`${BASE}/api/novedades?estado=abiertas`, { headers: { cookie: cookie2 } })).json();
    const idNov = listaR.novedades[0].id;
    const contAntes = eR.contador, histAntes = (await (await fetch(`${BASE}/api/historial?limit=100`, { headers: { cookie: cookie2 } })).json()).length;
    const avisoCaja = new Promise(r => c1b.once('novedad_resuelta', r));
    const avisoAdm  = new Promise(r => admB.once('novedades_actualizadas', r));
    const lib = await fetch(`${BASE}/api/novedades/${idNov}/liberar`, { method: 'POST', headers: { cookie: cookie2, 'Content-Type': 'application/json' },
      body: JSON.stringify({ solucion: 'Se verificaron los documentos. Continúa la atención.' }) });
    const libJ = await lib.json();
    check('novedad: RESOLVER Y LIBERAR → queda "liberado" con la solución, la fecha y quién autorizó', lib.status === 200 && libJ.novedad.estado === 'liberado' &&
      libJ.novedad.solucion === 'Se verificaron los documentos. Continúa la atención.' && !isNaN(Date.parse(libJ.novedad.resueltoEn)) && libJ.novedad.resueltoPor === 'Ganaadmin', JSON.stringify(libJ));
    const avC = await Promise.race([avisoCaja, dormir(2000).then(() => null)]);
    check('novedad: la asesora de la Caja 1 recibe la confirmación visual con la solución', avC && avC.caja === 1 && avC.turno === 2 && /documentos/.test(avC.solucion), JSON.stringify(avC));
    check('novedad: el panel se actualiza solo (0 pendientes)', (await Promise.race([avisoAdm, dormir(2000).then(() => null)]))?.pendientes === 0);
    const eL = await estado();
    check('novedad: liberar conserva el MISMO número (A02 sigue en la Caja 1) y no crea ni llama otro turno',
      !eL.novedades?.[1] && eL.cajas[1].turno === 2 && eL.contador === contAntes &&
      (await (await fetch(`${BASE}/api/historial?limit=100`, { headers: { cookie: cookie2 } })).json()).length === histAntes, JSON.stringify([eL.cajas[1], eL.contador, contAntes]));
    await dormir(450);
    const llLib = await new Promise(r => c1b.emit('llamar_turno', { caja: 1 }, r));
    check('novedad: después de liberar, la caja continúa el flujo normal (llama el siguiente número sin saltos)', llLib.ok === true && llLib.turno === contAntes, JSON.stringify(llLib));
    await dormir(450);
    const dvLib = await new Promise(r => c1b.emit('devolver_turno', { caja: 1 }, r));
    check('novedad: después de liberar, F8 (devolver) también vuelve a funcionar', dvLib.ok === true && (await estado()).contador === contAntes, JSON.stringify(dvLib));
    await dormir(800);   // deja terminar la escritura en la base de datos
    check('novedad: no se puede liberar dos veces (409)', (await fetch(`${BASE}/api/novedades/${idNov}/liberar`, { method: 'POST', headers: { cookie: cookie2, 'Content-Type': 'application/json' }, body: '{"solucion":"otra vez"}' })).status === 409);
    const hist = await (await fetch(`${BASE}/api/novedades`, { headers: { cookie: cookie2 } })).json();
    check('novedad: el historial conserva la novedad resuelta (no se borra)', hist.novedades.some(n => n.id === idNov && n.estado === 'liberado' && n.descripcion.includes('documentos')));
    const actN = (await (await fetch(`${BASE}/api/actividad?limite=50`, { headers: { cookie: cookie2 } })).json()).filas.map(f => f.accion);
    check('ayuda: el reporte de actividad anota quién la tomó y quién la resolvió', actN.includes('Tomó una ayuda') && actN.includes('Resolvió una ayuda'), actN.join(' | '));
    c1b.close(); admB.close();
    await parar(srv);

    // ───────────────────────────────────────────────────────────────────────
    seccion('C) Número que continúa al otro día, reportes y depuración al año');
    const pg = new PGlite(DB_DIR); await pg.waitReady;
    const tablas = (await pg.query("SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY 1")).rows.map(r => r.tablename);
    check('existen las tablas administradores, contador, turnos, configuracion, actividad y novedades',
      ['administradores', 'contador', 'turnos', 'configuracion', 'actividad', 'novedades'].every(x => tablas.includes(x)), tablas.join(','));
    const filaNov = (await pg.query('SELECT turno, caja, estado, solucion, resuelto_por FROM novedades')).rows;
    check('la novedad quedó guardada en la tabla "novedades" con su solución', filaNov.length === 1 && filaNov[0].estado === 'liberado' && filaNov[0].resuelto_por === 'Ganaadmin' && /documentos/.test(filaNov[0].solucion), JSON.stringify(filaNov));
    const rlsNov = (await pg.query("SELECT relrowsecurity FROM pg_class WHERE relname = 'novedades'")).rows[0];
    check('la tabla "novedades" tiene seguridad por filas (RLS) como las demás', rlsNov?.relrowsecurity === true);
    const rls = (await pg.query("SELECT bool_and(relrowsecurity) AS ok FROM pg_class WHERE relname IN ('administradores','contador','turnos','configuracion','actividad')")).rows[0].ok;
    check('todas tienen seguridad por filas (RLS): la API pública de Supabase no puede leerlas', rls === true);
    check('la clave del administrador está cifrada en la tabla (nunca en texto plano)',
      (await pg.query("SELECT count(*)::int AS n FROM administradores WHERE clave_hash LIKE '%Clave2026%'")).rows[0].n === 0);

    const acts = (await pg.query('SELECT accion FROM actividad')).rows.map(r => r.accion);
    check('el reporte de actividad se guardó en la base de datos (inicios de sesión y administrador creado)', acts.includes('Inicio de sesión') && acts.includes('Creó un administrador'), acts.join(','));
    await pg.query("INSERT INTO actividad (cuando, usuario, accion, detalle) VALUES (now() - interval '100 days', 'x', 'vieja', ''), (now() - interval '5 days', 'x', 'reciente', '')");

    // Turnos de más de 1 año (se depuran) y recientes de 2 y 40 días (se conservan para los reportes)
    await pg.query("INSERT INTO turnos (id, turno, caja, llamado_en, llamado_texto) VALUES (9001, 5, 1, now() - interval '400 days', 'viejo'), (9002, 6, 2, now() - interval '370 days', 'viejo')");
    await pg.query("INSERT INTO turnos (id, turno, caja, llamado_en, llamado_texto) VALUES (9003, 7, 3, now() - interval '2 days', 'reciente'), (9004, 8, 3, now() - interval '40 days', 'del mes pasado')");
    // Un día conocido (hace 30 días, hora de Colombia) para comprobar el reporte: 2 turnos de la Caja 1 a las 9 a. m. (15 min entre sí) y 1 de la Caja 2 a las 3 p. m.
    const diaRep = new Date(Date.now() - 30 * 86_400_000 - 5 * 3_600_000).toISOString().slice(0, 10);
    await pg.query(`INSERT INTO turnos (id, turno, caja, llamado_en, llamado_texto) VALUES
      (9005, 10, 1, '${diaRep} 09:05:00-05', 'r'), (9006, 11, 1, '${diaRep} 09:20:00-05', 'r'), (9007, 12, 2, '${diaRep} 15:10:00-05', 'r')`);
    const antes = (await pg.query('SELECT valor FROM contador WHERE id = 1')).rows[0].valor;
    await pg.close();

    // "Al otro día": el servidor arranca de nuevo (en un día nuevo, con el reinicio diario apagado por defecto)
    fs.rmSync(path.dirname(STORE), { recursive: true, force: true });
    srv = arrancar(envDb); await esperar();
    check('al otro día la numeración CONTINÚA (no vuelve a A00)', (await estado()).contador === antes && antes === 3, `contador=${(await estado()).contador}`);

    // ── Reportes (dashboard) con datos de la base de datos ──
    check('reportes: sin sesión → 401', (await fetch(`${BASE}/api/reportes?periodo=dia`)).status === 401);
    const ckR = ((await login('Ganaadmin', 'ClavePrueba9x')).headers.get('set-cookie') || '').split(';')[0];
    const rep = async q => { const r = await fetch(`${BASE}/api/reportes?${q}`, { headers: { cookie: ckR } }); return { status: r.status, j: await r.json() }; };
    check('reportes: periodo o fecha inválidos → 400', (await rep('periodo=semana')).status === 400 && (await rep('periodo=dia&fecha=2026-02-30')).status === 400 &&
      (await rep("periodo=dia&fecha=2026-01-01'; DROP TABLE turnos;--")).status === 400);
    const rd = (await rep(`periodo=dia&fecha=${diaRep}`)).j;
    check('reportes (día): cuenta los 3 turnos de ese día, desde la base de datos', rd.ok && rd.fuente === 'postgres' && rd.resumen.turnos === 3, JSON.stringify(rd.resumen));
    check('reportes (día): la serie va de 6 a. m. a 11 p. m. y ubica 2 turnos a las 9 a. m. y 1 a las 3 p. m.',
      rd.serie.etiquetas.length === 18 && rd.serie.actual[3] === 2 && rd.serie.actual[9] === 1 && rd.serie.actual.reduce((a, b) => a + b, 0) === 3, JSON.stringify(rd.serie));
    check('reportes (día): hora pico 9 a. m.; caja que más atendió = Caja 1', rd.resumen.horaPico?.hora === 9 && rd.resumen.cajaTop?.caja === 1 && rd.resumen.cajaTop.turnos === 2, JSON.stringify(rd.resumen));
    check('reportes (día): 15 minutos promedio entre llamados de la Caja 1', rd.porCaja.find(c => c.caja === 1)?.minutosEntreLlamados === 15, JSON.stringify(rd.porCaja));
    const rm = (await rep(`periodo=mes&fecha=${diaRep.slice(0, 7)}`)).j;
    check('reportes (mes): una barra por cada día del mes y los turnos de ese día en su barra', rm.ok && rm.serie.etiquetas.length >= 28 && rm.serie.actual[Number(diaRep.slice(8)) - 1] === 3, JSON.stringify(rm.serie.actual));
    const ra = (await rep(`periodo=anio&fecha=${diaRep.slice(0, 4)}`)).j;
    check('reportes (año): 12 meses y el mes de ese día tiene sus turnos', ra.ok && ra.serie.etiquetas.length === 12 && ra.serie.actual[Number(diaRep.slice(5, 7)) - 1] >= 3, JSON.stringify(ra.serie.actual));
    check('reportes: el año guardado es de 365 días', rd.diasGuardados === 365);
    await dormir(500);
    await parar(srv);
    const pg2 = new PGlite(DB_DIR); await pg2.waitReady;
    const ids = (await pg2.query('SELECT id FROM turnos ORDER BY id')).rows.map(r => Number(r.id));
    check('los turnos de más de 1 año (365 días) se depuraron solos', !ids.includes(9001) && !ids.includes(9002), ids.join(','));
    check('los turnos del último año se conservan para los reportes (2 y 40 días)', ids.includes(9003) && ids.includes(9004) && ids.length >= 5, ids.join(','));
    const acts2 = (await pg2.query('SELECT accion FROM actividad')).rows.map(r => r.accion);
    check('la actividad de más de 90 días se depura sola; la reciente se conserva', !acts2.includes('vieja') && acts2.includes('reciente'), acts2.join(','));
    check('el contador NO se depura: sigue guardado', (await pg2.query('SELECT valor FROM contador WHERE id = 1')).rows[0].valor === 3);
    await pg2.close();

    // La base de datos no responde AL ARRANCAR en Render: no se arranca con datos vacíos (el contador volvería a A00 y nadie podría entrar).
    // El proceso termina con un error claro y Render conserva la versión anterior (en un despliegue) o reintenta solo.
    srv = arrancar({ DATABASE_URL: 'postgresql://nadie:nada@127.0.0.1:1/nada', RENDER: '1' });
    const salida = await new Promise(r => { const t = setTimeout(() => r(null), 60000); srv.on('exit', c => { clearTimeout(t); r(c); }); });
    check('en Render, si Supabase no responde al arrancar, NO arranca con datos vacíos: se cierra con error (Render conserva la versión anterior)', salida === 1 && /No se arranca con datos vacíos/.test(srv.log || ''), 'código ' + salida + ' · ' + String(srv.log || '').slice(-200));
    // Fuera de Render (tu PC) sigue arrancando con el archivo, como antes
    srv = arrancar({ DATABASE_URL: 'postgresql://nadie:nada@127.0.0.1:1/nada', RENDER: '' });
    check('en tu PC, si la base de datos no responde, el turnero arranca igual (usa el archivo)', await esperar() && (await (await fetch(`${BASE}/api/salud`)).json()).turnos === 'archivo');
    await parar(srv);
  } finally {
    await parar(srv);
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {}
  }

  console.log(`\n══════════════════════════════════════`);
  console.log(` Operación diaria: ${ok} correctas, ${fail} fallidas`);
  if (fail) console.log(' Fallaron:\n  - ' + fallos.join('\n  - '));
  console.log(`══════════════════════════════════════`);
  process.exit(fail ? 1 : 0);
}
main().catch(e => { console.error('Error en las pruebas:', e); process.exit(1); });
