/**
 * panel.js — Pruebas del panel "Seguridad y horario": exigir sesión de asesora (interruptor), horario de servicio,
 * red autorizada (IP, con intento de falsificarla), y el nombre de la asesora en turnos y ayudas.
 * Uso: node server/tests/panel.js
 */
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const PORT = 3974, BASE = `http://localhost:${PORT}`;
const TMP = path.join(os.tmpdir(), `gg-pan-${Date.now()}`);
const ADMIN_CLAVE = 'ClavePrueba9x';
const dormir = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, fail = 0; const fallos = [];
const check = (n, c, e = '') => { c ? ok++ : (fail++, fallos.push(n)); console.log(`  ${c ? '✔' : '✘'} ${n} ${c ? '' : e}`); };
const seccion = t => console.log(`\n▶ ${t}`);
function persona() {
  const jar = {};
  const f = async (metodo, ruta, cuerpo, cabeceras = {}) => {
    const r = await fetch(BASE + ruta, { method: metodo, headers: { 'Content-Type': 'application/json', Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...cabeceras },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined });
    for (const c of r.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); const v = kv.slice(i + 1); if (v) jar[kv.slice(0, i)] = v; else delete jar[kv.slice(0, i)]; }
    let json = null; try { json = await r.json(); } catch { /* sin cuerpo */ }
    return { status: r.status, json: json || {} };
  };
  f.cookie = () => Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
  return f;
}
const { io } = require(path.join(__dirname, '..', '..', 'client', 'node_modules', 'socket.io-client'));
const conectar = async (cookie, extra = {}) => { const s = io(BASE, { transports: ['websocket'], extraHeaders: { ...(cookie ? { Cookie: cookie } : {}), ...extra } }); await new Promise(r => s.on('connect', r)); return s; };
const emitir = (s, ev, d) => new Promise(r => s.emit(ev, d, r));
const esperarEvento = (s, ev, ms = 3000) => new Promise(r => { const t = setTimeout(() => r(null), ms); s.once(ev, d => { clearTimeout(t); r(d); }); });
function arrancar() {
  const p = spawn(process.execPath, [path.join(__dirname, '..', 'index.js')], {
    env: { ...process.env, PORT: String(PORT), STORE_PATH: path.join(TMP, 'store.json'), CREDENCIALES_DIR: path.join(TMP, 'cred'),
      DATABASE_URL: '', NODE_ENV: 'test', ADMIN_PRINCIPAL_USER: 'Ganaadmin', ADMIN_PRINCIPAL_PASSWORD: ADMIN_CLAVE,
      TELEGRAM_BOT_TOKEN: '', RECAPTCHA_SITEKEY: '', RECAPTCHA_SECRET: '', ASESORAS_OBLIGATORIO: '' },   // vacío: lo decide el panel
    stdio: ['ignore', 'pipe', 'pipe']
  });
  p.log = ''; p.stdout.on('data', d => p.log += d); p.stderr.on('data', d => p.log += d);
  return p;
}
(async () => {
  fs.mkdirSync(TMP, { recursive: true });
  // ── Funciones puras de IP ──
  seccion('Direcciones IP (funciones puras)');
  const ip = require('../utils/ip');
  check('IP exacta válida', ip.entradaValida('190.1.2.3'));
  check('Rango /24 válido', ip.entradaValida('190.1.2.0/24'));
  check('Texto cualquiera no es IP', !ip.entradaValida('hola') && !ip.entradaValida('999.1.1.1') && !ip.entradaValida('1.2.3.4/4'));
  check('Una IP dentro del rango coincide', ip.permitida('190.1.2.77', ['190.1.2.0/24']));
  check('Una IP fuera del rango no coincide', !ip.permitida('190.1.3.77', ['190.1.2.0/24']));
  check('IPv4 dentro de IPv6 (::ffff:) se reconoce', ip.permitida('::ffff:190.1.2.3', ['190.1.2.3']));
  check('Lista vacía no permite a nadie', !ip.permitida('1.2.3.4', []));
  const srv = arrancar();
  for (let i = 0; i < 100; i++) { try { if ((await fetch(BASE + '/api/salud')).ok) break; } catch { /* aún no */ } await dormir(150); }
  const admin = persona(), anon = persona(), ana = persona();
  const login = await admin('POST', '/api/auth/login', { usuario: 'Ganaadmin', clave: ADMIN_CLAVE, consentimiento: true, captcha: '10000000-aaaa-bbbb-cccc-000000000001' });
  check('El administrador de prueba entra', login.status === 200, JSON.stringify(login.json));
  const abiertos = [];
  const sock = async (c, extra) => { const s = await conectar(c, extra); abiertos.push(s); return s; };
  try {
    seccion('Panel de seguridad: acceso y validaciones');
    let r = await anon('GET', '/api/seguridad');
    check('Sin sesión de administrador → 401', r.status === 401);
    r = await anon('POST', '/api/seguridad', { asesorasObligatorio: true });
    check('Sin sesión no se puede cambiar → 401', r.status === 401);
    r = await admin('GET', '/api/seguridad');
    check('El administrador ve el estado', r.status === 200 && r.json.asesorasObligatorio === false && r.json.horario?.activo === false && r.json.ip?.activa === false && typeof r.json.tuIp === 'string', JSON.stringify(r.json));
    r = await admin('POST', '/api/seguridad', { asesorasObligatorio: true });
    check('No se puede exigir sesión si no hay asesoras aprobadas → 400', r.status === 400 && /aprueba/i.test(r.json.error || ''), JSON.stringify(r.json));
    r = await admin('POST', '/api/seguridad', { horario: { activo: true, inicio: '22:00', fin: '05:30' } });
    check('Horario con apertura mayor que cierre → 400', r.status === 400);
    r = await admin('POST', '/api/seguridad', { horario: { activo: true, inicio: '5:30', fin: '22:00' } });
    check('Horario con formato raro → 400', r.status === 400);
    r = await admin('POST', '/api/seguridad', { ip: { activa: true, lista: [] } });
    check('Activar la red autorizada sin ninguna IP → 400', r.status === 400);
    r = await admin('POST', '/api/seguridad', { ip: { activa: false, lista: ['no-es-ip'] } });
    check('IP inválida → 400', r.status === 400);
    r = await admin('POST', '/api/seguridad', { ip: { activa: false, lista: Array.from({ length: 21 }, (_, i) => `10.0.0.${i + 1}`) } });
    check('Más de 20 IP → 400', r.status === 400);
    r = await admin('POST', '/api/seguridad', { asesorasObligatorio: 'si' });
    check('Valor que no es verdadero/falso → 400', r.status === 400);
    seccion('Horario de servicio');
    const ahoraMin = new Date(Date.now() - 5 * 3600_000); const m = ahoraMin.getUTCHours() * 60 + ahoraMin.getUTCMinutes();
    r = await admin('POST', '/api/seguridad', { horario: { activo: true, inicio: '00:00', fin: '23:59' } });
    check('Horario de todo el día se guarda', r.status === 200 && r.json.horario.abierto === true);
    let s = await sock('');
    r = await emitir(s, 'identificar', { tipo: 'caja', caja: 1, clientId: 'pc-1' });
    check('Dentro del horario la caja abre', r.ok === true, JSON.stringify(r));
    r = await anon('GET', '/api/config');
    check('La config pública dice que está abierto', r.json.servicio?.abierto === true && r.json.servicio.inicio === '00:00');
    const cerrado = m < 720 ? ['20:00', '21:00'] : ['01:00', '02:00'];
    r = await admin('POST', '/api/seguridad', { horario: { activo: true, inicio: cerrado[0], fin: cerrado[1] } });
    check('Un horario que ya pasó (o no llega) deja el turnero cerrado', r.status === 200 && r.json.horario.abierto === false, JSON.stringify(r.json.horario));
    const es = await admin('GET', '/api/estado-sistema');
    const estxt = JSON.stringify(es.json);
    check('La vigilancia usa el horario de servicio del panel (no uno fijo aparte)', estxt.includes('"desde":"' + cerrado[0] + '"') && estxt.includes('"hasta":"' + cerrado[1] + '"'), estxt.slice(0, 200));
    r = await emitir(s, 'llamar_turno', { caja: 1 });
    check('Fuera de horario no se puede llamar un turno', r.ok === false && r.fuera === true && /fuera de servicio/i.test(r.error), JSON.stringify(r));
    r = await emitir(s, 'pedir_ayuda', { caja: 1, categoria: 'otro', texto: 'fuera de horario' });
    check('Fuera de horario no se puede pedir ayuda', r.ok === false && r.fuera === true, JSON.stringify(r));
    const s2 = await sock('');
    r = await emitir(s2, 'identificar', { tipo: 'caja', caja: 2, clientId: 'pc-2' });
    check('Fuera de horario la caja no abre', r.ok === false && r.fuera === true && /Atendemos de/.test(r.error), JSON.stringify(r));
    r = await emitir(s2, 'identificar', { tipo: 'pantalla' });
    check('La pantalla de la TV sí conecta (muestra "fuera de servicio")', r.ok === true);
    r = await anon('GET', '/api/config');
    check('La config pública dice cerrado y muestra el horario', r.json.servicio?.abierto === false && r.json.servicio.inicio === cerrado[0]);
    r = await emitir(await (async () => { const a = persona(); await a('POST', '/api/auth/login', { usuario: 'Ganaadmin', clave: ADMIN_CLAVE, consentimiento: true, captcha: '10000000-aaaa-bbbb-cccc-000000000001' }); const sa = await sock(a.cookie()); return sa; })(), 'identificar', { tipo: 'admin' });
    check('El panel de administración entra aunque esté cerrado', r.ok === true);
    r = await admin('POST', '/api/seguridad', { horario: { activo: false, inicio: '05:30', fin: '22:00' } });
    check('Quitar el horario reabre el turnero', r.status === 200 && r.json.horario.abierto === true);
    seccion('Red autorizada (IP)');
    r = await admin('GET', '/api/seguridad');
    const tuIp = r.json.tuIp;
    check('El servidor muestra tu IP', /^\d+\.\d+\.\d+\.\d+$/.test(tuIp), tuIp);
    r = await admin('POST', '/api/seguridad', { ip: { activa: true, lista: ['10.9.8.7'] } });
    check('Se activa con una IP que no es la mía', r.status === 200 && r.json.ip.activa === true);
    r = await anon('GET', '/api/estado');
    check('Desde una IP no autorizada, /api/estado → 403', r.status === 403 && r.json.ip === true);
    r = await anon('POST', '/api/asesoras/entrar', { cedula: '1234567890', clave: 'x' });
    check('Y no deja iniciar sesión de asesora → 403', r.status === 403);
    r = await anon('POST', '/api/asesoras/registro', { cedula: '1234567890', nombre: 'Laura Gómez', clave: '4827', consentimiento: true });
    check('Ni registrarse → 403', r.status === 403);
    r = await admin('GET', '/api/seguridad');
    check('El administrador sigue entrando (no se bloquea a sí mismo)', r.status === 200);
    r = await anon('GET', '/api/salud');
    check('/api/salud sigue abierto (lo usa el vigilante externo)', r.status === 200);
    s = await sock('');
    r = await emitir(s, 'identificar', { tipo: 'caja', caja: 1, clientId: 'pc-1' });
    check('Una caja desde fuera de la red no abre', r.ok === false && r.ip === true, JSON.stringify(r));
    r = await emitir(s, 'identificar', { tipo: 'pantalla' });
    check('Ni la pantalla', r.ok === false && r.ip === true);
    const falso = await sock('', { 'x-forwarded-for': '10.9.8.7, 6.6.6.6' });
    r = await emitir(falso, 'identificar', { tipo: 'caja', caja: 1, clientId: 'falso' });
    check('Falsificar X-Forwarded-For con una IP autorizada NO funciona (socket)', r.ok === false && r.ip === true, JSON.stringify(r));
    r = await anon('GET', '/api/estado', null, { 'X-Forwarded-For': '10.9.8.7, 6.6.6.6' });
    check('Falsificar X-Forwarded-For con una IP autorizada NO funciona (HTTP)', r.status === 403);
    const proxy = await sock('', { 'x-forwarded-for': '10.9.8.7' });
    r = await emitir(proxy, 'identificar', { tipo: 'caja', caja: 4, clientId: 'oficina' });
    check('Una IP de la lista (vista por el proxy) sí entra', r.ok === true, JSON.stringify(r));
    r = await anon('GET', '/api/estado', null, { 'X-Forwarded-For': '10.9.8.7' });
    check('Y /api/estado responde para ella', r.status === 200);
    r = await admin('POST', '/api/seguridad', { ip: { activa: true, lista: ['10.9.8.0/24', tuIp] } });
    r = await anon('GET', '/api/estado');
    check('Agregando tu IP (y un rango) vuelve a funcionar', r.status === 200);
    r = await admin('POST', '/api/seguridad', { ip: { activa: false, lista: ['10.9.8.0/24', tuIp] } });
    check('Se puede desactivar conservando la lista', r.status === 200 && r.json.ip.activa === false && r.json.ip.lista.length === 2);
    seccion('Exigir sesión de asesora desde el panel (sin tocar variables)');
    const libre = await sock('');
    r = await emitir(libre, 'identificar', { tipo: 'caja', caja: 3, clientId: 'libre-3' });
    check('Mientras está apagado, la caja abre sin sesión', r.ok === true, JSON.stringify(r));
    await anon('POST', '/api/asesoras/registro', { cedula: '1098765432', nombre: 'Ana Torres', clave: '4827', consentimiento: true });
    const lista = (await admin('GET', '/api/asesoras')).json.asesoras;
    const a1 = lista.find(x => x.nombre === 'Ana Torres');
    r = await admin('POST', '/api/seguridad', { asesorasObligatorio: true });
    check('Con la asesora todavía pendiente no se puede exigir → 400', r.status === 400);
    await admin('POST', `/api/asesoras/${a1.id}/aprobar`);
    const aviso = esperarEvento(libre, 'sesion_asesora_vencida');
    r = await admin('POST', '/api/seguridad', { asesorasObligatorio: true });
    check('Con una asesora aprobada se activa', r.status === 200 && r.json.asesorasObligatorio === true, JSON.stringify(r.json));
    const av = await aviso;
    check('La caja que estaba abierta sin sesión recibe el aviso de iniciar sesión', !!av && /cédula/i.test(av.motivo || ''), JSON.stringify(av));
    r = await anon('GET', '/api/config');
    check('La config pública ya lo exige', r.json.asesorasObligatorio === true);
    const nuevo = await sock('');
    r = await emitir(nuevo, 'identificar', { tipo: 'caja', caja: 3, clientId: 'libre-3' });
    check('Ya no se puede abrir una caja sin sesión', r.ok === false && r.sesion === true);
    seccion('Nombre de la asesora en turnos y ayudas');
    await ana('POST', '/api/asesoras/entrar', { cedula: '1098765432', clave: '4827' });
    const sAna = await sock(ana.cookie());
    r = await emitir(sAna, 'identificar', { tipo: 'caja', caja: 1, clientId: 'pc-ana' });
    check('Ana abre la Caja 1', r.ok === true, JSON.stringify(r));
    r = await emitir(sAna, 'llamar_turno', { caja: 1 });
    check('Ana llama un turno', r.ok === true);
    r = await emitir(sAna, 'pedir_ayuda', { caja: 1, categoria: 'apoyo', texto: '' });
    check('Ana pide ayuda', r.ok === true, JSON.stringify(r));
    r = await admin('GET', '/api/historial');
    check('El historial guarda quién llamó el turno', JSON.stringify(r.json).includes('Ana Torres'), JSON.stringify(r.json).slice(0, 200));
    r = await admin('GET', '/api/novedades?estado=abiertas');
    check('La ayuda guarda quién la pidió', (r.json.novedades || []).some(n => n.asesora === 'Ana Torres'), JSON.stringify(r.json).slice(0, 200));
    r = await admin('GET', '/api/asesoras');
    const fila = (r.json.asesoras || []).find(x => x.nombre === 'Ana Torres');
    check('El panel de asesoras muestra sus turnos de hoy y su caja', fila?.turnosHoy === 1 && fila?.caja === 1, JSON.stringify(fila));
    r = await admin('POST', '/api/seguridad', { asesorasObligatorio: false });
    check('Se puede volver a apagar', r.status === 200 && r.json.asesorasObligatorio === false);
    seccion('Cierre de sesiones de las asesoras (cambio de turno)');
    r = await anon('POST', '/api/seguridad/cerrar-sesiones');
    check('Sin sesión de administrador no se pueden cerrar las sesiones → 401', r.status === 401);
    r = await admin('POST', '/api/seguridad', { cierreSesiones: { activo: true, hora: '25:00' } });
    check('Hora inválida → 400', r.status === 400);
    r = await admin('POST', '/api/seguridad', { cierreSesiones: { activo: 'si', hora: '14:00' } });
    check('Valor que no es verdadero/falso → 400', r.status === 400);
    r = await admin('GET', '/api/seguridad');
    check('Por defecto el cierre automático está APAGADO (la sesión dura hasta que ella pulse Salir)', r.json.cierreSesiones?.activo === false);
    r = await admin('POST', '/api/seguridad', { cierreSesiones: { activo: true, hora: '14:00' } });
    check('El administrador activa el cierre diario a las 14:00', r.status === 200 && r.json.cierreSesiones.activo === true && r.json.cierreSesiones.hora === '14:00');
    await ana('POST', '/api/asesoras/entrar', { cedula: '1098765432', clave: '4827' });
    check('Ana tiene sesión abierta', (await ana('GET', '/api/asesoras/yo')).status === 200);
    const avisoCierre = esperarEvento(sAna, 'sesion_asesora_vencida');
    r = await admin('POST', '/api/seguridad/cerrar-sesiones');
    check('"Cerrar todas las sesiones ahora" funciona', r.status === 200 && r.json.sesiones >= 1, JSON.stringify(r.json));
    check('La sesión de Ana deja de valer al instante', (await ana('GET', '/api/asesoras/yo')).status === 401);
    const avCierre = await avisoCierre;
    check('Y su caja recibe el aviso de volver a entrar con cédula y PIN', !!avCierre && /PIN/.test(avCierre.motivo || ''), JSON.stringify(avCierre));
    await admin('POST', '/api/seguridad', { cierreSesiones: { activo: false, hora: '14:00' } });
    process.env.STORE_PATH = path.join(TMP, 'unidad.json'); process.env.CREDENCIALES_DIR = path.join(TMP, 'cred-unidad');
    const { toca } = require('../services/cierreSesiones.service');
    const cfgC = { activo: true, hora: '14:00', ultimoDia: '' };
    check('A las 14:00 (Colombia) toca cerrar', toca(Date.UTC(2026, 0, 5, 19, 0), cfgC) === true);
    check('A las 13:59 todavía no', toca(Date.UTC(2026, 0, 5, 18, 59), cfgC) === false);
    check('Si el servidor estaba reiniciando a las 14:00, se cierra apenas vuelva (ej. 14:40)', toca(Date.UTC(2026, 0, 5, 19, 40), cfgC) === true);
    check('Solo una vez al día', toca(Date.UTC(2026, 0, 5, 20, 0), { ...cfgC, ultimoDia: '2026-01-05' }) === false);
    check('Al día siguiente vuelve a tocar', toca(Date.UTC(2026, 0, 6, 19, 0), { ...cfgC, ultimoDia: '2026-01-05' }) === true);
    check('Apagado, nunca cierra', toca(Date.UTC(2026, 0, 5, 19, 0), { ...cfgC, activo: false }) === false);
    seccion('Sonido de aviso');
    r = await anon('GET', '/api/config');
    check('Por defecto el sonido es "ding-dong"', r.json.sonido === 'dingdong', r.json.sonido);
    r = await admin('POST', '/api/config', { sonido: 'tres-tonos' });
    check('El administrador elige "tres tonos"', r.status === 200 && r.json.config?.sonido === 'tres-tonos', JSON.stringify(r.json).slice(0, 150));
    r = await anon('GET', '/api/config');
    check('La TV recibe el sonido elegido', r.json.sonido === 'tres-tonos');
    r = await admin('POST', '/api/config', { sonido: '<script>' });
    check('Un sonido que no existe → 400', r.status === 400);
    r = await anon('POST', '/api/config', { sonido: 'campana' });
    check('Sin sesión no se cambia el sonido → 401', r.status === 401);
    await admin('POST', '/api/config', { sonido: 'dingdong' });
    seccion('Pantallas de la sala');
    for (const malo of [0, 5, '2', 1.5]) { r = await admin('POST', '/api/seguridad', { pantallasEsperadas: malo }); check(`Número de pantallas inválido (${JSON.stringify(malo)}) → 400`, r.status === 400); }
    r = await admin('POST', '/api/seguridad', { pantallasEsperadas: 2 });
    check('El administrador indica 2 TV en la sala', r.status === 200 && r.json.pantallasEsperadas === 2);
    r = await admin('POST', '/api/seguridad', { pantallasEsperadas: 1 });
    check('Y puede volver a 1', r.json.pantallasEsperadas === 1);
    seccion('Respaldo descargable');
    r = await anon('GET', '/api/respaldo');
    check('Sin sesión de administrador no se descarga → 401', r.status === 401);
    const rr = await fetch(BASE + '/api/respaldo', { headers: { Cookie: admin.cookie() } });
    const cuerpo = await rr.text(); let rj = {}; try { rj = JSON.parse(cuerpo); } catch { /* nada */ }
    check('El administrador descarga un archivo JSON adjunto', rr.status === 200 && /attachment; filename="respaldo-turnero-\d{4}-\d{2}-\d{2}\.json"/.test(rr.headers.get('content-disposition') || ''), rr.headers.get('content-disposition'));
    check('Trae los turnos, ayudas, asesoras y administradores', Array.isArray(rj.tablas?.turnos) && rj.tablas.turnos.length >= 1 && Array.isArray(rj.tablas.novedades) && rj.tablas.novedades.length >= 1 && rj.tablas.asesoras.some(x => x.nombre === 'Ana Torres') && rj.tablas.administradores.length >= 1, Object.keys(rj.tablas || {}).join(','));
    check('NO incluye claves, huellas, cédulas completas ni la clave de firma', !/clave_hash|"hash"|cedulaHash|cedula_hash|sessionSecret|1098765432|ClavePrueba9x|"4827"/i.test(cuerpo));
    check('Es descarga sin guardar en caché', /no-store/.test(rr.headers.get('cache-control') || ''));
    check('El servidor no mostró errores', !/Error|Promesa rechazada/i.test(srv.log), srv.log.slice(-300));
  } catch (e) { check('La prueba terminó sin excepciones', false, e.stack); }
  for (const x of abiertos) try { x.close(); } catch { /* nada */ }
  srv.kill();
  console.log(`\n${'═'.repeat(60)}\n Panel de seguridad: ${ok} correctas, ${fail} fallidas\n${'═'.repeat(60)}`);
  if (fail) console.log('Fallaron:\n - ' + fallos.join('\n - '));
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* nada */ }
  process.exit(fail ? 1 : 0);
})();
