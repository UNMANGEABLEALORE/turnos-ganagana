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
function arrancar(extra = {}) {
  const p = spawn(process.execPath, [path.join(__dirname, '..', 'index.js')], {
    env: { ...process.env, PORT: String(PORT), STORE_PATH: path.join(TMP, 'store.json'), CREDENCIALES_DIR: path.join(TMP, 'cred'),
      DATABASE_URL: '', NODE_ENV: 'test', ADMIN_PRINCIPAL_USER: 'Ganaadmin', ADMIN_PRINCIPAL_PASSWORD: ADMIN_CLAVE,
      TELEGRAM_BOT_TOKEN: '', ASESORAS_OBLIGATORIO: 'si', RECAPTCHA_SITEKEY: '', RECAPTCHA_SECRET: '', BLOQUEO_BASE_MS: '1500', ...extra },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  p.log = ''; p.stdout.on('data', d => p.log += d); p.stderr.on('data', d => p.log += d);
  return p;
}
(async () => {
  fs.mkdirSync(TMP, { recursive: true });
  let srv = arrancar();
  const listo = async () => { for (let i = 0; i < 200; i++) { try { if ((await fetch(BASE + '/api/salud')).ok) return true; } catch { /* aún no */ } await dormir(150); } return false; };
  await listo();
  const admin = persona(), anon = persona(), laura = persona(), otra = persona();
  const login = await admin('POST', '/api/auth/login', { usuario: 'Ganaadmin', clave: ADMIN_CLAVE, consentimiento: true, captcha: '10000000-aaaa-bbbb-cccc-000000000001' });
  check('El administrador de prueba entra', login.status === 200, JSON.stringify(login.json));
  try {
    seccion('Registro: validaciones');
    let r = await anon('POST', '/api/asesoras/registro', { cedula: '1234567890', nombre: 'Laura Gómez', clave: '4827' });
    check('Sin autorizar datos personales → 400', r.status === 400);
    r = await anon('POST', '/api/asesoras/registro', REG('12ab', 'Laura Gómez', '4827'));
    check('Cédula con letras → 400', r.status === 400);
    r = await anon('POST', '/api/asesoras/registro', REG('123', 'Laura Gómez', '4827'));
    check('Cédula muy corta → 400', r.status === 400);
    r = await anon('POST', '/api/asesoras/registro', REG('1234567890', 'Asdf 123', '4827'));
    check('Nombre falso → 400', r.status === 400);
    r = await anon('POST', '/api/asesoras/registro', REG('1234567890', 'Laura Gómez', 'abc'));
    check('PIN que no son 4 números → 400', r.status === 400);
    r = await anon('POST', '/api/asesoras/registro', REG('1234567890', 'Laura Gómez', '48271'));
    check('PIN de 5 números → 400', r.status === 400);
    for (const facil of ['0000', '1234', '9999', '4321']) {
      r = await anon('POST', '/api/asesoras/registro', REG('1234567890', 'Laura Gómez', facil));
      check(`PIN fácil de adivinar (${facil}) → 400`, r.status === 400 && /fácil/i.test(r.json.error || ''), JSON.stringify(r.json));
    }
    r = await anon('POST', '/api/asesoras/registro', REG('1234567890', 'Laura Gómez', '7890'));
    check('PIN igual a los últimos 4 números de la cédula → 400', r.status === 400);
    r = await anon('GET', '/api/asesoras/yo');
    check('Todavía no hay cuentas creadas', r.status === 401);
    seccion('Registro correcto');
    r = await anon('POST', '/api/asesoras/registro', REG('1.234.567.890', 'laura gómez', '4827'));
    check('Registro con puntos en la cédula → 201', r.status === 201, JSON.stringify(r.json));
    r = await anon('POST', '/api/asesoras/registro', REG('1234567890', 'Laura Gómez', '4827'));
    check('La misma cédula otra vez → 409', r.status === 409);
    await dormir(1200);
    const guardado = fs.readFileSync(path.join(TMP, 'store.json'), 'utf8');
    check('La cédula NO se guarda en claro', !guardado.includes('1234567890') && !guardado.includes('1.234.567.890'));
    check('Se guardan solo los 3 últimos dígitos', guardado.includes('"cedulaFin": "890"'));
    check('El PIN se guarda cifrado (no aparece en el archivo)', !guardado.includes('"4827"') && !guardado.includes('"clave"'));
    seccion('Entrar estando pendiente');
    r = await laura('POST', '/api/asesoras/entrar', { cedula: '1234567890', clave: '4827' });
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
    r = await laura('POST', '/api/asesoras/entrar', { cedula: '1.234.567.890', clave: '4827' });
    check('Entra con cédula (con puntos) y clave → 200', r.status === 200 && r.json.asesora?.nombre === 'Laura Gómez', JSON.stringify(r.json));
    {
      const crudo = await fetch(BASE + '/api/asesoras/entrar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cedula: '1234567890', clave: '4827' }) });
      const sc = crudo.headers.getSetCookie().find(c => c.startsWith('gg_as=')) || '';
      check('La cookie de sesión es HttpOnly y dura meses (no se cierra al cambio de turno)', /HttpOnly/i.test(sc) && Number((/Max-Age=(\d+)/i.exec(sc) || [])[1]) >= 90 * 86400, sc.slice(0, 120));
      check('La cookie es un código al azar: no contiene la cédula ni el nombre', !/1234567890|Laura/i.test(sc) && sc.split(';')[0].length > 40);
    }
    check('La respuesta no trae hash ni cédula completa', !JSON.stringify(r.json).includes('hash') && !JSON.stringify(r.json).includes('1234567890'));
    r = await laura('GET', '/api/asesoras/yo');
    check('/yo reconoce la sesión', r.status === 200 && r.json.asesora.cedulaFin === '890');
    r = await admin('GET', '/api/asesoras/yo');
    check('La sesión de administrador NO sirve como asesora', r.status === 401);
    r = await laura('GET', '/api/asesoras');
    check('Una asesora no puede ver la lista de asesoras → 401', r.status === 401);
    seccion('Cambio de clave');
    r = await laura('POST', '/api/asesoras/clave', { actual: 'mala', nueva: '7391' });
    check('Con la clave actual mala → 401', r.status === 401);
    r = await laura('POST', '/api/asesoras/clave', { actual: '4827', nueva: 'corta' });
    check('Clave nueva débil → 400', r.status === 400);
    r = await laura('POST', '/api/asesoras/clave', { actual: '4827', nueva: '7391' });
    check('Cambio correcto → 200', r.status === 200);
    r = await laura('GET', '/api/asesoras/yo');
    check('Sigue con sesión (se le entrega una nueva)', r.status === 200);
    r = await otra('POST', '/api/asesoras/entrar', { cedula: '1234567890', clave: '4827' });
    check('La clave vieja ya no entra', r.status === 401);
    r = await otra('POST', '/api/asesoras/entrar', { cedula: '1234567890', clave: '7391' });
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
    r = await laura('POST', '/api/asesoras/entrar', { cedula: '1234567890', clave: '7391' });
    check('Desactivada no puede entrar → 403', r.status === 403);
    r = await admin('POST', `/api/asesoras/${a1.id}/estado`, { estado: 'borrada' });
    check('Estado inválido → 400', r.status === 400);
    await admin('POST', `/api/asesoras/${a1.id}/estado`, { estado: 'activa' });
    r = await admin('POST', `/api/asesoras/${a1.id}/restablecer`);
    const temporal = r.json.temporal;
    check('Restablecer da un PIN temporal de 4 números (no trivial)', r.status === 200 && /^\d{4}$/.test(temporal || ''));
    r = await laura('POST', '/api/asesoras/entrar', { cedula: '1234567890', clave: '7391' });
    check('La clave anterior ya no sirve', r.status === 401);
    r = await laura('POST', '/api/asesoras/entrar', { cedula: '1234567890', clave: temporal });
    check('La temporal entra y marca "debe cambiar"', r.status === 200 && r.json.asesora.debeCambiar === true);
    r = await laura('POST', '/api/asesoras/clave', { actual: temporal, nueva: '5206' });
    r = await laura('GET', '/api/asesoras/yo');
    check('Tras cambiarla ya no debe cambiar', r.json.asesora?.debeCambiar === false);
    seccion('Bloqueo por intentos');
    r = await otra('POST', '/api/asesoras/entrar', { cedula: '1234567890', clave: '5206' });   // éxito: reinicia el límite por IP
    const codigos = [];
    for (let i = 0; i < 6; i++) { r = await anon('POST', '/api/asesoras/entrar', { cedula: '1234567890', clave: 'mala' + i }); codigos.push(r.status); }
    check('5 fallos seguidos con la misma cédula → bloqueo (429)', codigos.slice(0, 5).every(c => c === 401) && codigos[5] === 429, codigos.join(','));
    r = await anon('POST', '/api/asesoras/entrar', { cedula: '1234567890', clave: '5206' });
    check('Mientras está bloqueada, ni la clave buena entra', r.status === 429);
    await dormir(1800);   // pasó el primer bloqueo (1,5 s en pruebas)
    const ronda2 = [];
    for (let i = 0; i < 6; i++) { r = await anon('POST', '/api/asesoras/entrar', { cedula: '1234567890', clave: '8' + i + '0' + i }); ronda2.push(r.status); }
    check('Segunda ronda de 5 fallos: vuelve a bloquear', ronda2.slice(0, 5).every(c => c === 401) && ronda2[5] === 429, ronda2.join(','));
    await dormir(2200);   // más que el primer bloqueo (1,5 s) pero menos que el segundo (9 s)
    r = await anon('POST', '/api/asesoras/entrar', { cedula: '1234567890', clave: '5206' });
    check('El segundo bloqueo dura MÁS que el primero (con el PIN bueno todavía no entra)', r.status === 429, String(r.status));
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
    const reg = async (ced, nom) => { await anon('POST', '/api/asesoras/registro', REG(ced, nom, '4827')); const l = (await admin('GET', '/api/asesoras')).json.asesoras; const x = l.find(y => y.nombre === nom); await admin('POST', `/api/asesoras/${x.id}/aprobar`); return x; };
    const xa = await reg('1111111111', 'Ana Torres'), xb = await reg('2222222222', 'Beatriz Ruiz');
    const ana = persona(), bea = persona();
    await ana('POST', '/api/asesoras/entrar', { cedula: '1111111111', clave: '4827' });
    await bea('POST', '/api/asesoras/entrar', { cedula: '2222222222', clave: '4827' });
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
    seccion('Cada asesora tiene SU caja');
    let lst = (await admin('GET', '/api/asesoras')).json.asesoras;
    check('La primera caja que abrió Ana quedó como SU caja', lst.find(x => x.id === xa.id)?.cajaAsignada === 1, JSON.stringify(lst.find(x => x.id === xa.id)));
    const sCa = await conectar(ana.cookie());
    r = await emitir(sCa, 'identificar', { tipo: 'caja', caja: 2, clientId: 'pc-ana-caja2' });
    check('Aunque su caja esté libre, Ana no puede entrar a la Caja 2', r.ok === false && r.cajaAsignada === 1 && /Caja 1/.test(r.error), JSON.stringify(r));
    await ana('POST', '/api/asesoras/salir');
    await ana('POST', '/api/asesoras/entrar', { cedula: '1111111111', clave: '4827' });
    const sCb = await conectar(ana.cookie());
    r = await emitir(sCb, 'identificar', { tipo: 'caja', caja: 3, clientId: 'pc-ana-caja3' });
    check('Salir y volver a iniciar sesión tampoco le abre otra caja', r.ok === false && r.cajaAsignada === 1, JSON.stringify(r));
    r = await emitir(sCb, 'identificar', { tipo: 'caja', caja: 1, clientId: 'pc-ana-caja1' });
    check('Su caja sí le abre', r.ok === true, JSON.stringify(r));
    r = await anon('POST', `/api/asesoras/${xa.id}/caja`, { caja: 2 });
    check('Sin sesión de administrador no se cambia la caja → 401', r.status === 401);
    for (const mala of [99, 0, '2', 1.5, undefined]) {
      r = await admin('POST', `/api/asesoras/${xa.id}/caja`, mala === undefined ? {} : { caja: mala });
      check(`Caja inválida (${mala === undefined ? 'vacía' : JSON.stringify(mala)}) → 400`, r.status === 400, String(r.status));
    }
    const avisoCambio = esperarEvento(sCb, 'sesion_asesora_vencida');
    r = await admin('POST', `/api/asesoras/${xa.id}/caja`, { caja: 2 });
    check('El administrador le cambia la caja a la 2', r.status === 200 && r.json.asesora.cajaAsignada === 2, JSON.stringify(r.json));
    const avCambio = await avisoCambio;
    check('Si estaba en la 1, sale de ella con un aviso', !!avCambio && /cambió tu caja/i.test(avCambio.motivo || ''), JSON.stringify(avCambio));
    sCb.close(); await dormir(300);
    const sCc = await conectar(ana.cookie());
    r = await emitir(sCc, 'identificar', { tipo: 'caja', caja: 1, clientId: 'pc-ana-x1' });
    check('Ahora la Caja 1 ya no es suya', r.ok === false && r.cajaAsignada === 2, JSON.stringify(r));
    r = await emitir(sCc, 'identificar', { tipo: 'caja', caja: 2, clientId: 'pc-ana-x2' });
    check('La Caja 2 sí', r.ok === true, JSON.stringify(r));
    r = await admin('POST', `/api/asesoras/${xa.id}/caja`, { caja: null });
    check('El administrador puede quitarle la caja fija', r.status === 200 && r.json.asesora.cajaAsignada === null);
    sCc.close(); await dormir(300);
    const sCd = await conectar(ana.cookie());
    r = await emitir(sCd, 'identificar', { tipo: 'caja', caja: 3, clientId: 'pc-ana-x3' });
    check('Sin caja fija, la primera que abre pasa a ser la suya', r.ok === true, JSON.stringify(r));
    await dormir(300);
    lst = (await admin('GET', '/api/asesoras')).json.asesoras;
    check('y queda anotada como la Caja 3', lst.find(x => x.id === xa.id)?.cajaAsignada === 3);
    for (const s of [sCa, sCb, sCc, sCd]) s.close();
    await admin('DELETE', `/api/asesoras/${xa.id}`); await admin('DELETE', `/api/asesoras/${xb.id}`);
    seccion('Sesión guardada: no se cierra sola');
    const xl = await reg('3333333333', 'Luisa Pardo');
    const l1 = persona(), l2 = persona(), l3 = persona();
    const entrarL = (p, clave = '4827') => p('POST', '/api/asesoras/entrar', { cedula: '3333333333', clave });
    await entrarL(l1); await entrarL(l2); await entrarL(l3);
    check('Luisa entra desde tres equipos', (await l1('GET', '/api/asesoras/yo')).status === 200 && (await l2('GET', '/api/asesoras/yo')).status === 200);
    const cookieAntes = l1.cookie();
    await l1('POST', '/api/asesoras/salir');
    r = await fetch(BASE + '/api/asesoras/yo', { headers: { Cookie: cookieAntes } });
    check('Una cookie copiada de una sesión cerrada con Salir ya no sirve (la sesión se borra del servidor)', r.status === 401);
    check('Salir en un equipo no cierra la sesión de los otros', (await l2('GET', '/api/asesoras/yo')).status === 200);
    r = await l2('POST', '/api/asesoras/clave', { actual: '4827', nueva: '7391' });
    check('Cambiar la clave desde un equipo cierra las sesiones de los otros', r.status === 200 && (await l3('GET', '/api/asesoras/yo')).status === 401 && (await l2('GET', '/api/asesoras/yo')).status === 200);
    seccion('Olvidé mi clave');
    r = await anon('POST', '/api/asesoras/olvide', { cedula: 'abc' });
    check('Con una cédula inválida → 400', r.status === 400);
    const olv = await anon('POST', '/api/asesoras/olvide', { cedula: '3333333333' });
    check('Luisa pide restablecer su clave → 200', olv.status === 200 && /administrador/i.test(olv.json.mensaje || ''), JSON.stringify(olv.json));
    r = await anon('POST', '/api/asesoras/olvide', { cedula: '9999999991' });
    check('Con una cédula que no existe responde IGUAL (no revela quién tiene cuenta)', r.status === 200 && r.json.mensaje === olv.json.mensaje && r.json.ok === true);
    await anon('POST', '/api/asesoras/registro', REG('4444444444', 'Marta Díaz', '4827'));
    r = await anon('POST', '/api/asesoras/olvide', { cedula: '4444444444' });
    check('Una cuenta pendiente responde igual y no genera aviso', r.status === 200 && r.json.mensaje === olv.json.mensaje);
    let lista2 = (await admin('GET', '/api/asesoras')).json.asesoras;
    const luisa = lista2.find(x => x.nombre === 'Luisa Pardo'), marta = lista2.find(x => x.nombre === 'Marta Díaz');
    check('El panel marca que Luisa pidió restablecer su clave (y Marta no)', !!luisa.claveSolicitada && !marta.claveSolicitada, JSON.stringify([luisa.claveSolicitada, marta.claveSolicitada]));
    await anon('POST', '/api/asesoras/olvide', { cedula: '3333333333' });
    lista2 = (await admin('GET', '/api/asesoras')).json.asesoras;
    check('Pedirlo otra vez enseguida no repite el aviso', lista2.find(x => x.nombre === 'Luisa Pardo').claveSolicitada === luisa.claveSolicitada);
    let st = 0;
    for (let i = 0; i < 25 && st !== 429; i++) st = (await anon('POST', '/api/asesoras/olvide', { cedula: '3333333333' })).status;
    check('Demasiados intentos desde la misma IP → 429 (el límite es holgado: la oficina comparte IP)', st === 429, String(st));
    r = await admin('POST', `/api/asesoras/${xl.id}/restablecer`);
    const temporal2 = r.json.temporal;
    check('El administrador restablece la clave', r.status === 200 && !!temporal2);
    check('Restablecer cierra todas sus sesiones abiertas', (await l2('GET', '/api/asesoras/yo')).status === 401);
    lista2 = (await admin('GET', '/api/asesoras')).json.asesoras;
    check('Y quita la marca de "pidió restablecer"', lista2.find(x => x.nombre === 'Luisa Pardo').claveSolicitada === null);
    const l4 = persona();
    r = await entrarL(l4, temporal2);
    check('Entra con la clave temporal y le toca cambiarla', r.status === 200 && r.json.asesora.debeCambiar === true);
    await admin('DELETE', `/api/asesoras/${marta.id}`);
    seccion('La sesión sobrevive a un reinicio del servidor (archivo)');
    await dormir(1500);
    srv.kill(); await dormir(900); srv = arrancar(); await listo();
    r = await l4('GET', '/api/asesoras/yo');
    check('Tras reiniciar el servidor Luisa sigue con la sesión abierta', r.status === 200 && r.json.asesora?.nombre === 'Luisa Pardo', JSON.stringify(r.json));
    seccion('La sesión se guarda en la base de datos (Postgres de laboratorio)');
    await dormir(1500);
    srv.kill(); await dormir(900);
    const dirPg = path.join(TMP, 'pg'); fs.mkdirSync(dirPg, { recursive: true });
    srv = arrancar({ DATABASE_URL: 'pglite:' + dirPg }); await listo();
    const adm2 = persona(), nora = persona();
    await adm2('POST', '/api/auth/login', { usuario: 'Ganaadmin', clave: ADMIN_CLAVE, consentimiento: true, captcha: '10000000-aaaa-bbbb-cccc-000000000001' });
    r = await nora('POST', '/api/asesoras/registro', REG('5555555555', 'Nora Lozano', '4827'));
    check('Con Postgres: la solicitud se guarda', r.status === 201, JSON.stringify(r.json));
    const noraId = (await adm2('GET', '/api/asesoras')).json.asesoras.find(x => x.nombre === 'Nora Lozano').id;
    await adm2('POST', `/api/asesoras/${noraId}/aprobar`);
    r = await nora('POST', '/api/asesoras/entrar', { cedula: '5555555555', clave: '4827' });
    check('Con Postgres: Nora entra', r.status === 200, JSON.stringify(r.json));
    await dormir(800);
    srv.kill(); await dormir(1200);
    srv = arrancar({ DATABASE_URL: 'pglite:' + dirPg }); await listo();
    r = await nora('GET', '/api/asesoras/yo');
    check('Tras reiniciar el servidor, la sesión de Nora sigue abierta (leída de la tabla asesora_sesiones)', r.status === 200 && r.json.asesora?.nombre === 'Nora Lozano', JSON.stringify(r.json));
    check('El arranque cargó la sesión desde la base de datos', /Sesiones de asesoras guardadas: 1/.test(srv.log), srv.log.slice(-300));
    await nora('POST', '/api/asesoras/salir');
    await dormir(500);
    srv.kill(); await dormir(1200);
    srv = arrancar({ DATABASE_URL: 'pglite:' + dirPg }); await listo();
    r = await nora('GET', '/api/asesoras/yo');
    check('Después de Salir, reiniciar no la deja entrar: la fila se borró de la base', r.status === 401);
    check('Y el arranque ya no tiene sesiones guardadas', /Sesiones de asesoras guardadas: 0/.test(srv.log), srv.log.slice(-300));
    const adm3 = persona(); await adm3('POST', '/api/auth/login', { usuario: 'Ganaadmin', clave: ADMIN_CLAVE, consentimiento: true, captcha: '10000000-aaaa-bbbb-cccc-000000000001' });
    const rb = await fetch(BASE + '/api/respaldo', { headers: { Cookie: adm3.cookie() } }); const rbt = await rb.text(); let rbj = {}; try { rbj = JSON.parse(rbt); } catch { /* nada */ }
    check('Con Postgres: el respaldo se genera desde la base de datos', rb.status === 200 && rbj.origen === 'postgres' && Array.isArray(rbj.tablas?.turnos) && rbj.tablas.asesoras.some(x => x.nombre === 'Nora Lozano'), rbt.slice(0, 200));
    check('Con Postgres: el respaldo tampoco trae claves, huellas ni cédulas', !/clave_hash|cedula_hash|sessionSecret|5555555555|"4827"|ClavePrueba9x/i.test(rbt));
    check('El servidor no mostró errores', !/Error|Promesa rechazada/i.test(srv.log.replace(/Error en identificar/g, '')), srv.log.slice(-300));
  } catch (e) { check('La prueba terminó sin excepciones', false, e.stack); }
  srv.kill();
  console.log(`\n${'═'.repeat(60)}\n Asesoras: ${ok} correctas, ${fail} fallidas\n${'═'.repeat(60)}`);
  if (fail) console.log('Fallaron:\n - ' + fallos.join('\n - '));
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* nada */ }
  process.exit(fail ? 1 : 0);
})();
