/**
 * asesoras.js — Pruebas de las cuentas de asesoras: registro, aprobación, acceso con cédula + clave, cambio de turno,
 * bloqueo por intentos, y que la cédula NUNCA quede guardada en claro. Uso: node server/tests/asesoras.js
 */
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const PORT = 3975, BASE = `http://localhost:${PORT}`;
const TMP = path.join(os.tmpdir(), `gg-ase-${Date.now()}`);
const ADMIN_CLAVE = 'ClavePrueba9x';
const dormir = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, fail = 0; const fallos = [];
const check = (n, c, e = '') => { c ? ok++ : (fail++, fallos.push(n)); console.log(`  ${c ? '✔' : '✘'} ${n} ${c ? '' : e}`); };
const seccion = t => console.log(`\n▶ ${t}`);
// Cliente con cookies propias (una "persona" por jar)
function persona() {
  const jar = {};
  const f = async (metodo, ruta, cuerpo) => {
    const r = await fetch(BASE + ruta, { method: metodo, headers: { 'Content-Type': 'application/json', Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined });
    for (const c of r.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); const v = kv.slice(i + 1); if (v) jar[kv.slice(0, i)] = v; else delete jar[kv.slice(0, i)]; }
    let json = null; try { json = await r.json(); } catch { /* sin cuerpo */ }
    return { status: r.status, json: json || {} };
  };
  f.cookie = () => Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
  return f;
}
const { io } = require(path.join(__dirname, '..', '..', 'client', 'node_modules', 'socket.io-client'));
const conectar = async cookie => { const s = io(BASE, { transports: ['websocket'], extraHeaders: cookie ? { Cookie: cookie } : {} }); await new Promise(r => s.on('connect', r)); return s; };
const emitir = (s, ev, d) => new Promise(r => s.emit(ev, d, r));
const esperarEvento = (s, ev, ms = 3000) => new Promise(r => { const t = setTimeout(() => r(null), ms); s.once(ev, d => { clearTimeout(t); r(d); }); });
const REG = (cedula, nombre, clave) => ({ cedula, nombre, clave, consentimiento: true });
function arrancar() {
  const p = spawn(process.execPath, [path.join(__dirname, '..', 'index.js')], {
    env: { ...process.env, PORT: String(PORT), STORE_PATH: path.join(TMP, 'store.json'), CREDENCIALES_DIR: path.join(TMP, 'cred'),
      DATABASE_URL: '', NODE_ENV: 'test', ADMIN_PRINCIPAL_USER: 'Ganaadmin', ADMIN_PRINCIPAL_PASSWORD: ADMIN_CLAVE,
      TELEGRAM_BOT_TOKEN: '', ASESORAS_OBLIGATORIO: 'si', RECAPTCHA_SITEKEY: '', RECAPTCHA_SECRET: '' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  p.log = ''; p.stdout.on('data', d => p.log += d); p.stderr.on('data', d => p.log += d);
  return p;
}
(async () => {
  fs.mkdirSync(TMP, { recursive: true });
  const srv = arrancar();
  for (let i = 0; i < 100; i++) { try { if ((await fetch(BASE + '/api/salud')).ok) break; } catch { /* aún no */ } await dormir(150); }
  const admin = persona(), anon = persona(), laura = persona(), otra = persona();
  const login = await admin('POST', '/api/auth/login', { usuario: 'Ganaadmin', clave: ADMIN_CLAVE, consentimiento: true, captcha: '10000000-aaaa-bbbb-cccc-000000000001' });
  check('El administrador de prueba entra', login.status === 200, JSON.stringify(login.json));
  try {
    seccion('Registro: validaciones');
    let r = await anon('POST', '/api/asesoras/registro', { cedula: '1234567890', nombre: 'Laura Gómez', clave: 'Clave1234' });
    check('Sin autorizar datos personales → 400', r.status === 400);
    r = await anon('POST', '/api/asesoras/registro', REG('12ab', 'Laura Gómez', 'Clave1234'));
    check('Cédula con letras → 400', r.status === 400);
    r = await anon('POST', '/api/asesoras/registro', REG('123', 'Laura Gómez', 'Clave1234'));
    check('Cédula muy corta → 400', r.status === 400);
    r = await anon('POST', '/api/asesoras/registro', REG('1234567890', 'Asdf 123', 'Clave1234'));
    check('Nombre falso → 400', r.status === 400);
    r = await anon('POST', '/api/asesoras/registro', REG('1234567890', 'Laura Gómez', 'corta'));
    check('Clave débil → 400', r.status === 400);
    r = await anon('POST', '/api/asesoras/registro', REG('1234567890', 'Laura Gómez', 'Ab1234567890'));
    check('Clave que contiene la cédula → 400', r.status === 400);
    r = await anon('GET', '/api/asesoras/yo');
    check('Todavía no hay cuentas creadas', r.status === 401);
    seccion('Registro correcto');
    r = await anon('POST', '/api/asesoras/registro', REG('1.234.567.890', 'laura gómez', 'Clave1234'));
    check('Registro con puntos en la cédula → 201', r.status === 201, JSON.stringify(r.json));
    r = await anon('POST', '/api/asesoras/registro', REG('1234567890', 'Laura Gómez', 'Clave1234'));
    check('La misma cédula otra vez → 409', r.status === 409);
    await dormir(1200);
    const guardado = fs.readFileSync(path.join(TMP, 'store.json'), 'utf8');
    check('La cédula NO se guarda en claro', !guardado.includes('1234567890') && !guardado.includes('1.234.567.890'));
    check('Se guardan solo los 3 últimos dígitos', guardado.includes('"cedulaFin": "890"'));
    check('La clave se guarda cifrada', !guardado.includes('Clave1234'));
    seccion('Entrar estando pendiente');
    r = await laura('POST', '/api/asesoras/entrar', { cedula: '1234567890', clave: 'Clave1234' });
    check('Con clave correcta pero pendiente → 403 con aviso', r.status === 403 && r.json.pendiente === true);
    r = await laura('GET', '/api/asesoras/yo');
    check('Y no queda ninguna sesión', r.status === 401);
    r = await laura('POST', '/api/asesoras/entrar', { cedula: '1234567890', clave: 'otraClave1' });
    const mal1 = r;
    r = await laura('POST', '/api/asesoras/entrar', { cedula: '9999999999', clave: 'otraClave1' });
    check('Clave mala y cédula inexistente dan el MISMO mensaje (no revela cuentas)', mal1.status === 401 && r.status === 401 && mal1.json.error === r.json.error);
    seccion('Administración (solo administradores)');
    r = await anon('GET', '/api/asesoras');
    check('Sin sesión de administrador no se ve la lista → 401', r.status === 401);
    r = await anon('POST', '/api/asesoras/1/aprobar');
    check('Sin sesión de administrador no se aprueba → 401', r.status === 401);
    r = await admin('GET', '/api/asesoras');
    const a1 = r.json.asesoras?.[0];
    check('El administrador ve la solicitud pendiente', r.status === 200 && a1?.estado === 'pendiente' && a1.nombre === 'Laura Gómez');
    check('La lista no trae hash ni cédula completa', a1 && !('hash' in a1) && !('cedulaHash' in a1) && a1.cedulaFin === '890' && !JSON.stringify(r.json).includes('1234567890'));
    r = await admin('POST', `/api/asesoras/${a1.id}/aprobar`);
    check('El administrador la aprueba', r.status === 200 && r.json.asesora.estado === 'activa');
    r = await admin('POST', '/api/asesoras/999/aprobar');
    check('Aprobar una que no existe → 404', r.status === 404);
    seccion('Acceso y sesión');
    r = await laura('POST', '/api/asesoras/entrar', { cedula: '1.234.567.890', clave: 'Clave1234' });
    check('Entra con cédula (con puntos) y clave → 200', r.status === 200 && r.json.asesora?.nombre === 'Laura Gómez', JSON.stringify(r.json));
    check('La sesión vence en el cambio de turno (≤ 16 h)', r.json.venceEnSeg > 0 && r.json.venceEnSeg <= 16 * 3600);
    check('La respuesta no trae hash ni cédula completa', !JSON.stringify(r.json).includes('hash') && !JSON.stringify(r.json).includes('1234567890'));
    r = await laura('GET', '/api/asesoras/yo');
    check('/yo reconoce la sesión', r.status === 200 && r.json.asesora.cedulaFin === '890');
    r = await admin('GET', '/api/asesoras/yo');
    check('La sesión de administrador NO sirve como asesora', r.status === 401);
    r = await laura('GET', '/api/asesoras');
    check('Una asesora no puede ver la lista de asesoras → 401', r.status === 401);
    seccion('Cambio de clave');
    r = await laura('POST', '/api/asesoras/clave', { actual: 'mala', nueva: 'NuevaClave55' });
    check('Con la clave actual mala → 401', r.status === 401);
    r = await laura('POST', '/api/asesoras/clave', { actual: 'Clave1234', nueva: 'corta' });
    check('Clave nueva débil → 400', r.status === 400);
    r = await laura('POST', '/api/asesoras/clave', { actual: 'Clave1234', nueva: 'NuevaClave55' });
    check('Cambio correcto → 200', r.status === 200);
    r = await laura('GET', '/api/asesoras/yo');
    check('Sigue con sesión (se le entrega una nueva)', r.status === 200);
    r = await otra('POST', '/api/asesoras/entrar', { cedula: '1234567890', clave: 'Clave1234' });
    check('La clave vieja ya no entra', r.status === 401);
    r = await otra('POST', '/api/asesoras/entrar', { cedula: '1234567890', clave: 'NuevaClave55' });
    check('La clave nueva sí entra (otro equipo)', r.status === 200);
    seccion('Salir');
    await laura('POST', '/api/asesoras/salir');
    r = await laura('GET', '/api/asesoras/yo');
    check('Después de Salir no hay sesión', r.status === 401);
    seccion('Desactivar, restablecer y eliminar');
    r = await admin('POST', `/api/asesoras/${a1.id}/estado`, { estado: 'inactiva' });
    check('El administrador la desactiva', r.status === 200 && r.json.asesora.estado === 'inactiva');
    r = await otra('GET', '/api/asesoras/yo');
    check('Su sesión abierta deja de valer al instante', r.status === 401);
    r = await laura('POST', '/api/asesoras/entrar', { cedula: '1234567890', clave: 'NuevaClave55' });
    check('Desactivada no puede entrar → 403', r.status === 403);
    r = await admin('POST', `/api/asesoras/${a1.id}/estado`, { estado: 'borrada' });
    check('Estado inválido → 400', r.status === 400);
    await admin('POST', `/api/asesoras/${a1.id}/estado`, { estado: 'activa' });
    r = await admin('POST', `/api/asesoras/${a1.id}/restablecer`);
    const temporal = r.json.temporal;
    check('Restablecer da una clave temporal que cumple las reglas', r.status === 200 && /^(?=.*[A-Za-z])(?=.*\d).{8,}$/.test(temporal || ''));
    r = await laura('POST', '/api/asesoras/entrar', { cedula: '1234567890', clave: 'NuevaClave55' });
    check('La clave anterior ya no sirve', r.status === 401);
    r = await laura('POST', '/api/asesoras/entrar', { cedula: '1234567890', clave: temporal });
    check('La temporal entra y marca "debe cambiar"', r.status === 200 && r.json.asesora.debeCambiar === true);
    r = await laura('POST', '/api/asesoras/clave', { actual: temporal, nueva: 'ClaveDefinitiva7' });
    r = await laura('GET', '/api/asesoras/yo');
    check('Tras cambiarla ya no debe cambiar', r.json.asesora?.debeCambiar === false);
    seccion('Bloqueo por intentos');
    r = await otra('POST', '/api/asesoras/entrar', { cedula: '1234567890', clave: 'ClaveDefinitiva7' });   // éxito: reinicia el límite por IP
    const codigos = [];
    for (let i = 0; i < 6; i++) { r = await anon('POST', '/api/asesoras/entrar', { cedula: '1234567890', clave: 'mala' + i }); codigos.push(r.status); }
    check('5 fallos seguidos con la misma cédula → bloqueo (429)', codigos.slice(0, 5).every(c => c === 401) && codigos[5] === 429, codigos.join(','));
    r = await anon('POST', '/api/asesoras/entrar', { cedula: '1234567890', clave: 'ClaveDefinitiva7' });
    check('Mientras está bloqueada, ni la clave buena entra', r.status === 429);
    seccion('Rechazar / eliminar');
    r = await admin('DELETE', `/api/asesoras/${a1.id}`);
    check('El administrador elimina la cuenta', r.status === 200);
    r = await admin('GET', '/api/asesoras');
    check('Ya no aparece en la lista', r.json.asesoras?.length === 0);
    r = await admin('DELETE', `/api/asesoras/${a1.id}`);
    check('Eliminar otra vez → 404', r.status === 404);
    seccion('Cajas: solo con sesión de asesora (socket)');
    r = await anon('GET', '/api/config');
    check('La config pública avisa que las cajas piden sesión', r.json.asesorasObligatorio === true);
    const reg = async (ced, nom) => { await anon('POST', '/api/asesoras/registro', REG(ced, nom, 'Clave1234')); const l = (await admin('GET', '/api/asesoras')).json.asesoras; const x = l.find(y => y.nombre === nom); await admin('POST', `/api/asesoras/${x.id}/aprobar`); return x; };
    const xa = await reg('1111111111', 'Ana Torres'), xb = await reg('2222222222', 'Beatriz Ruiz');
    const ana = persona(), bea = persona();
    await ana('POST', '/api/asesoras/entrar', { cedula: '1111111111', clave: 'Clave1234' });
    await bea('POST', '/api/asesoras/entrar', { cedula: '2222222222', clave: 'Clave1234' });
    const sAnon = await conectar('');
    r = await emitir(sAnon, 'identificar', { tipo: 'caja', caja: 1, clientId: 'intruso' });
    check('Sin sesión no se puede ocupar una caja', r.ok === false && r.sesion === true, JSON.stringify(r));
    r = await emitir(sAnon, 'llamar_turno', { caja: 1 });
    check('Sin sesión no se puede llamar un turno', r.ok === false, JSON.stringify(r));
    r = await emitir(sAnon, 'pedir_ayuda', { caja: 1, categoria: 'otro', texto: 'intruso' });
    check('Sin sesión no se puede pedir ayuda', r.ok === false, JSON.stringify(r));
    const sAna = await conectar(ana.cookie());
    r = await emitir(sAna, 'identificar', { tipo: 'caja', caja: 1, clientId: 'pc-ana' });
    check('Ana (con sesión) ocupa la Caja 1', r.ok === true, JSON.stringify(r));
    r = await emitir(sAna, 'llamar_turno', { caja: 1 });
    check('Ana llama un turno', r.ok === true, JSON.stringify(r));
    const sBea = await conectar(bea.cookie());
    r = await emitir(sBea, 'identificar', { tipo: 'caja', caja: 1, clientId: 'pc-bea' });
    check('Beatriz no puede entrar a la caja de Ana, y se le dice quién la usa', r.ok === false && /Ana Torres/.test(r.error), JSON.stringify(r));
    const sAna2 = await conectar(ana.cookie());
    r = await emitir(sAna2, 'identificar', { tipo: 'caja', caja: 2, clientId: 'pc-ana-2' });
    check('Ana no puede abrir una segunda caja a la vez', r.ok === false && /Caja 1/.test(r.error), JSON.stringify(r));
    r = await emitir(sAna, 'liberar_caja', {});
    r = await emitir(sBea, 'identificar', { tipo: 'caja', caja: 1, clientId: 'pc-bea' });
    check('Cuando Ana sale, Beatriz entra a esa caja al instante', r.ok === true, JSON.stringify(r));
    const aviso = esperarEvento(sBea, 'sesion_asesora_vencida');
    await admin('POST', `/api/asesoras/${xb.id}/estado`, { estado: 'inactiva' });
    const av = await aviso;
    check('Si la desactivan, su caja se cierra y se le avisa', !!av && /vuelve a entrar/i.test(av.motivo || ''), JSON.stringify(av));
    r = await emitir(sAna2, 'identificar', { tipo: 'caja', caja: 1, clientId: 'pc-ana-2' });
    check('La Caja 1 quedó libre y otra asesora la toma', r.ok === true, JSON.stringify(r));
    r = await admin('GET', '/api/presencia');
    check('El panel ve el nombre de la asesora en su caja', r.json?.cajas?.[1]?.asesora === 'Ana Torres' || JSON.stringify(r.json).includes('Ana Torres'), JSON.stringify(r.json).slice(0, 200));
    const sAdm = await conectar(admin.cookie());
    r = await emitir(sAdm, 'identificar', { tipo: 'admin' });
    check('El panel de administración sigue entrando', r.ok === true);
    const sPan = await conectar('');
    r = await emitir(sPan, 'identificar', { tipo: 'pantalla' });
    check('La pantalla pública sigue sin pedir sesión', r.ok === true);
    for (const s of [sAnon, sAna, sAna2, sBea, sAdm, sPan]) s.close();
    await admin('DELETE', `/api/asesoras/${xa.id}`); await admin('DELETE', `/api/asesoras/${xb.id}`);
    seccion('Hora del cambio de turno (Colombia)');
    process.env.STORE_PATH = path.join(TMP, 'unidad.json'); process.env.CREDENCIALES_DIR = path.join(TMP, 'cred2');
    const { segundosHastaCambio } = require('../middlewares/sesionAsesora');
    check('A las 12:00 faltan 2 h', segundosHastaCambio(Date.UTC(2026, 0, 5, 17, 0)) === 7200);
    check('A las 13:00 falta 1 h', segundosHastaCambio(Date.UTC(2026, 0, 5, 18, 0)) === 3600);
    check('A las 14:30 vale hasta el cambio siguiente (tope 16 h)', segundosHastaCambio(Date.UTC(2026, 0, 5, 19, 30)) === 16 * 3600);
    check('Con menos de 1 min para el cambio, vale hasta el siguiente', segundosHastaCambio(Date.UTC(2026, 0, 5, 18, 59, 40)) > 3600);
    check('A las 5:30 am vale hasta las 2 pm (8,5 h)', segundosHastaCambio(Date.UTC(2026, 0, 5, 10, 30)) === 30600);
    check('El servidor no mostró errores', !/Error|Promesa rechazada/i.test(srv.log.replace(/Error en identificar/g, '')), srv.log.slice(-300));
  } catch (e) { check('La prueba terminó sin excepciones', false, e.stack); }
  srv.kill();
  console.log(`\n${'═'.repeat(60)}\n Asesoras: ${ok} correctas, ${fail} fallidas\n${'═'.repeat(60)}`);
  if (fail) console.log('Fallaron:\n - ' + fallos.join('\n - '));
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* nada */ }
  process.exit(fail ? 1 : 0);
})();
