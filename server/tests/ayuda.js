process.env.ASESORAS_OBLIGATORIO = process.env.ASESORAS_OBLIGATORIO || 'no';   // estas pruebas usan las cajas sin inicio de sesión de asesora (lo prueba asesoras.js)
/**
 * ayuda.js — Pruebas del botón "Pedir ayuda" (reemplaza al antiguo "Reportar novedad"). Servidor local con Postgres de laboratorio (PGlite).
 *   · Migración: una base de datos ANTIGUA (con novedades viejas) sigue funcionando y no se pierde nada
 *   · Pedir ayuda con y sin turno, categorías que bloquean y que no, dobles clics, datos raros
 *   · Administradores: tomar ("voy para allá"), retener / soltar la caja, resolver, categorías editables
 *   · Reportes por categoría, y todo sobrevive a un reinicio de Render
 * Uso: node server/tests/ayuda.js
 */
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
let ioc;
try { ioc = require('socket.io-client'); } catch { ioc = require(path.join(__dirname, '..', '..', 'client', 'node_modules', 'socket.io-client')); }
const { PGlite } = require('@electric-sql/pglite');

const PORT = 3957, BASE = `http://localhost:${PORT}`, CAP = '10000000-aaaa-bbbb-cccc-000000000001', CLAVE = 'ClavePrueba9x';
const TMP = path.join(os.tmpdir(), `gg-ayuda-${Date.now()}`);
const CRED = path.join(TMP, 'cred'), STORE = path.join(TMP, 'data', 'store.json'), DB_DIR = path.join(TMP, 'pg');
const dormir = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, fail = 0; const fallos = [];
const check = (n, c, e = '') => { c ? ok++ : (fail++, fallos.push(n)); console.log(`  ${c ? '✔' : '✘'} ${n} ${c ? '' : e}`); };
const seccion = t => console.log(`\n▶ ${t}`);
const hoyColombia = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());

function arrancar() {
  const p = spawn(process.execPath, [path.join(__dirname, '..', 'index.js')], {
    env: { ...process.env, PORT: String(PORT), STORE_PATH: STORE, CREDENCIALES_DIR: CRED, DATABASE_URL: 'pglite:' + DB_DIR, NODE_ENV: 'test',
      GRACIA_MS: '500', REPETIR_ESPERA_MS: '1500', AYUDA_ESPERA_MS: '1500', TELEGRAM_BOT_TOKEN: '', RECAPTCHA_SITEKEY: '', RECAPTCHA_SECRET: '',
      GLPI_URL: '', GLPI_APP_TOKEN: '', GLPI_USER_TOKEN: '' },
    stdio: ['ignore', 'pipe', 'pipe'] });
  p.log = ''; p.stdout.on('data', d => p.log += d); p.stderr.on('data', d => p.log += d);
  return p;
}
const esperar = async () => { for (let i = 0; i < 80; i++) { try { if ((await fetch(`${BASE}/api/salud`)).ok) return true; } catch {} await dormir(250); } return false; };
const parar = async p => { if (!p || p.exitCode !== null) return; await new Promise(r => { p.on('exit', r); p.kill('SIGKILL'); setTimeout(r, 3000); }); await dormir(300); };
const estado = async () => (await fetch(`${BASE}/api/estado`)).json();
const cookieDe = r => (r.headers.get('set-cookie') || '').split(';')[0];
const login = async (u, c = CLAVE) => cookieDe(await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ usuario: u, clave: c, captcha: CAP, consentimiento: true }) }));
const conectar = () => new Promise((res, rej) => { const s = ioc(BASE, { transports: ['websocket'], forceNew: true, reconnection: false }); s.once('connect', () => res(s)); s.once('connect_error', rej); });
const emitir = (s, ev, d) => new Promise(r => { const t = setTimeout(() => r({ timeout: true }), 4000); s.emit(ev, d, x => { clearTimeout(t); r(x || {}); }); });
const caja = async (n, id) => { const s = await conectar(); const r = await emitir(s, 'identificar', { tipo: 'caja', caja: n, clientId: id }); if (!r.ok) throw new Error('caja ' + n + ': ' + JSON.stringify(r)); return s; };

async function main() {
  fs.mkdirSync(CRED, { recursive: true });
  fs.writeFileSync(path.join(CRED, 'administradores.json'), JSON.stringify([{ usuario: 'Ganaadmin', clave: CLAVE, nombre: 'Laura Martínez', principal: true }]));
  let srv = null; const sockets = [];
  try {
    // ── 0) Migración: base de datos ANTIGUA con novedades viejas ──────────────
    seccion('Migración: una base de datos antigua sigue funcionando y no pierde nada');
    const viejo = new PGlite(DB_DIR); await viejo.waitReady;
    await viejo.exec(`CREATE TABLE novedades (id BIGSERIAL PRIMARY KEY, turno INTEGER NOT NULL, turno_id BIGINT, caja INTEGER NOT NULL, descripcion TEXT NOT NULL,
      estado VARCHAR(20) NOT NULL DEFAULT 'pendiente', creado_en TIMESTAMPTZ NOT NULL DEFAULT now(), actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
      solucion TEXT NOT NULL DEFAULT '', revisado_por VARCHAR(24), resuelto_en TIMESTAMPTZ, resuelto_por VARCHAR(24), resuelto_nombre VARCHAR(60))`);
    await viejo.exec(`INSERT INTO novedades (turno, caja, descripcion, estado) VALUES (7, 3, 'El usuario no se presentó.', 'pendiente'), (5, 2, 'Error durante la atención.', 'liberado')`);
    await viejo.close();
    srv = arrancar();
    check('el servidor arranca con la base antigua (agrega las columnas nuevas sin borrar nada)', await esperar(), srv.log.slice(-500));
    const ck = await login('Ganaadmin');
    const lista0 = await (await fetch(`${BASE}/api/novedades`, { headers: { cookie: ck } })).json();
    check('las 2 novedades antiguas siguen ahí', lista0.novedades?.length === 2, JSON.stringify(lista0).slice(0, 200));
    const vieja = lista0.novedades.find(n => n.turno === 7);
    check('la antigua abierta conserva su turno y TODAVÍA detiene la caja (como antes), sin categoría', vieja && vieja.bloquea === true && vieja.categoria === '' && vieja.estado === 'pendiente', JSON.stringify(vieja));
    const e0 = await estado();
    check('el estado público marca la Caja 3 con la ayuda abierta', e0.novedades?.[3]?.bloquea === true && e0.novedades[3].turno === 7);
    const c3 = await caja(3, 'eq-3'); sockets.push(c3);
    const ll3 = await emitir(c3, 'llamar_turno', { caja: 3 });
    check('la caja 3 sigue detenida por la novedad antigua (mensaje de "ayuda")', ll3.ok === false && /detenida/.test(ll3.error) && ll3.novedad === true, JSON.stringify(ll3));
    const H = { cookie: ck, 'Content-Type': 'application/json' };
    const libVieja = await fetch(`${BASE}/api/novedades/${vieja.id}/liberar`, { method: 'POST', headers: H, body: JSON.stringify({ solucion: 'Resuelta en la migración.' }) });
    check('el admin resuelve la antigua con el flujo nuevo', libVieja.status === 200);
    await dormir(450);
    check('la caja 3 vuelve a atender', (await emitir(c3, 'llamar_turno', { caja: 3 })).ok === true);

    // ── 1) Administradores y cajas ────────────────────────────────────────────
    seccion('Preparación');
    const mk = await fetch(`${BASE}/api/auth/admins`, { method: 'POST', headers: H, body: JSON.stringify({ nombre: 'Pedro Gómez', usuario: 'pedro.adm', clave: CLAVE, rol: 'Administrador' }) });
    check('se crea un segundo administrador (Pedro) para probar quién atiende', mk.status === 200);
    const ckP = await login('pedro.adm'), HP = { cookie: ckP, 'Content-Type': 'application/json' };
    const cfg = await (await fetch(`${BASE}/api/config`)).json();
    check('la lista de categorías llega a las cajas con el nombre y si bloquean', cfg.ayudaCategorias?.length === 4 && cfg.ayudaCategorias.find(c => c.id === 'sistema')?.bloquea === true &&
      cfg.ayudaCategorias.find(c => c.id === 'otro')?.exigeTexto === true, JSON.stringify(cfg.ayudaCategorias));
    const c1 = await caja(1, 'eq-1'), c2 = await caja(2, 'eq-2'); sockets.push(c1, c2);

    // ── 2) Pedir ayuda sin turno y que NO bloquea ─────────────────────────────
    seccion('Pedir ayuda sin turno en atención (categoría que no bloquea)');
    const aSin = await emitir(c2, 'pedir_ayuda', { caja: 2, categoria: 'apoyo' });
    check('una caja SIN turno en atención puede pedir ayuda (sin escribir nada)', aSin.ok === true && aSin.ayuda.turno === null && aSin.ayuda.bloquea === false && /apoyo presencial/.test(aSin.ayuda.categoria), JSON.stringify(aSin));
    const eSin = await estado();
    check('el estado público la muestra pero sin el mensaje, y sin bloquear', eSin.novedades?.[2]?.turno === null && eSin.novedades[2].bloquea === false && eSin.novedades[2].estado === 'pendiente');
    const llSin = await emitir(c2, 'llamar_turno', { caja: 2 });
    check('con una ayuda que NO bloquea, la caja sigue llamando turnos con normalidad', llSin.ok === true, JSON.stringify(llSin));
    const rapido = await emitir(c2, 'pedir_ayuda', { caja: 2, categoria: 'documentos' });
    check('pedir ayuda dos veces seguidas → la segunda espera unos segundos (no se llena Telegram)', rapido.ok === false && /hace un momento/.test(rapido.error), JSON.stringify(rapido));
    await dormir(1600);
    const dup = await emitir(c2, 'pedir_ayuda', { caja: 2, categoria: 'documentos' });
    check('mientras la ayuda siga abierta no se puede pedir otra de la misma caja', dup.ok === false && /sigue abierta/.test(dup.error), JSON.stringify(dup));
    const idSin = aSin.ayuda.id;
    const resSin = await fetch(`${BASE}/api/novedades/${idSin}/liberar`, { method: 'POST', headers: H, body: JSON.stringify({ solucion: 'Fui a la caja.' }) });
    check('el admin la resuelve', resSin.status === 200 && !(await estado()).novedades?.[2]);

    // ── 3) Datos raros ────────────────────────────────────────────────────────
    seccion('Datos raros y mal intencionados');
    const t1 = await emitir(c1, 'llamar_turno', { caja: 1 });
    const raros = await Promise.all([
      emitir(c1, 'pedir_ayuda', { caja: 1, categoria: 123 }),
      emitir(c1, 'pedir_ayuda', { caja: 1, categoria: { $ne: 1 } }),
      emitir(c1, 'pedir_ayuda', { caja: 1, categoria: 'otro', texto: { a: 1 } }),
      emitir(c1, 'pedir_ayuda', { caja: 1, categoria: 'otro', texto: null }),
      emitir(c1, 'pedir_ayuda', { caja: 1, categoria: 'apoyo', texto: 'x'.repeat(501) }),
      emitir(c1, 'pedir_ayuda', { caja: 99, categoria: 'apoyo' }),
      emitir(c1, 'pedir_ayuda', null), emitir(c1, 'pedir_ayuda', 'texto'), emitir(c1, 'pedir_ayuda', [])
    ]);
    check('9 peticiones raras (tipos, vacíos, 501 caracteres, caja inexistente): todas rechazadas con mensaje y sin romper', raros.every(r => r.ok === false && !r.timeout), JSON.stringify(raros.map(r => r.error)));
    check('el servidor sigue vivo y sin errores internos', (await fetch(`${BASE}/api/salud`)).ok && !/TypeError|ReferenceError/.test(srv.log));
    const conControl = await emitir(c1, 'pedir_ayuda', { caja: 1, categoria: 'otro', texto: 'Hola\u0000\u0007 mundo con <b>etiqueta</b>' });
    const lsC = await (await fetch(`${BASE}/api/novedades?estado=abiertas`, { headers: { cookie: ck } })).json();
    check('los caracteres de control se limpian y el texto se guarda tal cual (el panel y Telegram lo escapan)', conControl.ok && lsC.novedades[0].descripcion === 'Hola mundo con <b>etiqueta</b>', JSON.stringify(lsC.novedades[0]?.descripcion));
    await fetch(`${BASE}/api/novedades/${conControl.ayuda.id}/liberar`, { method: 'POST', headers: H, body: JSON.stringify({ solucion: 'Listo ya.' }) });
    await dormir(1600);

    // ── 4) Categoría que BLOQUEA + retener / soltar ───────────────────────────
    seccion('Categoría que bloquea: retener y soltar la caja');
    const sis = await emitir(c1, 'pedir_ayuda', { caja: 1, categoria: 'sistema', texto: 'No carga el sistema' });
    check('"Falla del sistema" bloquea y registra el turno que tenía en atención', sis.ok && sis.ayuda.bloquea === true && sis.ayuda.turno === t1.turno, JSON.stringify(sis));
    await dormir(450);
    const b1 = await emitir(c1, 'llamar_turno', { caja: 1 }), b2 = await emitir(c1, 'repetir_turno', { caja: 1 });
    check('caja detenida: no puede llamar otro turno ni volver a llamar', b1.ok === false && b1.novedad === true && b2.ok === false && b2.novedad === true, JSON.stringify([b1, b2]));
    const idSis = sis.ayuda.id;
    check('sin sesión: tomar, bloqueo, resolver y categorías → 401', (await Promise.all([
      fetch(`${BASE}/api/novedades/${idSis}/tomar`, { method: 'POST' }), fetch(`${BASE}/api/novedades/${idSis}/bloqueo`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"bloquea":false}' }),
      fetch(`${BASE}/api/novedades/${idSis}/liberar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"solucion":"xxx"}' }),
      fetch(`${BASE}/api/ayuda/categorias`), fetch(`${BASE}/api/ayuda/categorias`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
    ])).every(r => r.status === 401));
    check('bloqueo con datos raros → 400', (await fetch(`${BASE}/api/novedades/${idSis}/bloqueo`, { method: 'POST', headers: H, body: '{"bloquea":"si"}' })).status === 400 &&
      (await fetch(`${BASE}/api/novedades/abc/bloqueo`, { method: 'POST', headers: H, body: '{"bloquea":true}' })).status === 400);
    const soltar = await fetch(`${BASE}/api/novedades/${idSis}/bloqueo`, { method: 'POST', headers: H, body: '{"bloquea":false}' });
    check('el admin SUELTA la caja (sin resolver la ayuda): la ayuda sigue abierta pero la caja ya puede atender', soltar.status === 200 && (await estado()).novedades?.[1]?.bloquea === false &&
      (await emitir(c1, 'repetir_turno', { caja: 1 })).ok === true);
    await dormir(1600);
    await fetch(`${BASE}/api/novedades/${idSis}/bloqueo`, { method: 'POST', headers: H, body: '{"bloquea":true}' });
    check('el admin RETIENE la caja otra vez: vuelve a detenerse', (await emitir(c1, 'repetir_turno', { caja: 1 })).novedad === true);

    // ── 5) Tomar y resolver ───────────────────────────────────────────────────
    seccion('Tomar ("voy para allá") y resolver');
    const tom = await fetch(`${BASE}/api/novedades/${idSis}/tomar`, { method: 'POST', headers: H });
    const tomJ = await tom.json();
    check('Laura la toma: queda "En camino" a su nombre', tom.status === 200 && tomJ.novedad.estado === 'en_revision' && tomJ.novedad.atendidaNombre === 'Laura Martínez' && !isNaN(Date.parse(tomJ.novedad.atendidaEn)), JSON.stringify(tomJ));
    const tomP = await fetch(`${BASE}/api/novedades/${idSis}/tomar`, { method: 'POST', headers: HP });
    check('Pedro intenta tomarla y se le dice que ya la atiende Laura (409)', tomP.status === 409 && /Ya la atiende Laura/.test((await tomP.json()).error));
    check('Laura puede volver a tomarla (no falla)', (await fetch(`${BASE}/api/novedades/${idSis}/tomar`, { method: 'POST', headers: H })).status === 200);
    const eT = (await estado()).novedades?.[1];
    check('la caja ve quién va para allá (sin revelar el mensaje)', eT?.atendidaNombre === 'Laura Martínez' && !JSON.stringify(await estado()).includes('No carga el sistema'));
    const aviso = new Promise(r => { c1.once('novedad_resuelta', r); setTimeout(() => r(null), 3000); });
    check('resolver sin escribir cómo se resolvió → 400', (await fetch(`${BASE}/api/novedades/${idSis}/liberar`, { method: 'POST', headers: H, body: '{"solucion":" "}' })).status === 400);
    const res = await fetch(`${BASE}/api/novedades/${idSis}/liberar`, { method: 'POST', headers: HP, body: JSON.stringify({ solucion: 'Se reinició el equipo.' }) });
    const resJ = await res.json();
    check('Pedro la resuelve: queda con su solución, su nombre y la hora', res.status === 200 && resJ.novedad.estado === 'liberado' && resJ.novedad.resueltoNombre === 'Pedro Gómez' && resJ.novedad.solucion === 'Se reinició el equipo.');
    const av = await aviso;
    check('la caja recibe el aviso con quién la resolvió', av && av.caja === 1 && /Pedro/.test(av.resueltoPor || '') && /reinició/.test(av.solucion), JSON.stringify(av));
    await dormir(450);
    check('la caja vuelve a atender normalmente', (await emitir(c1, 'llamar_turno', { caja: 1 })).ok === true && !(await estado()).novedades?.[1]);
    check('no se puede tomar ni retener una ayuda ya resuelta (409)', (await fetch(`${BASE}/api/novedades/${idSis}/tomar`, { method: 'POST', headers: H })).status === 409 &&
      (await fetch(`${BASE}/api/novedades/${idSis}/bloqueo`, { method: 'POST', headers: H, body: '{"bloquea":true}' })).status === 409);
    check('la actividad registra quién tomó, retuvo, soltó y resolvió', await (async () => {
      const acc = (await (await fetch(`${BASE}/api/actividad?limite=100`, { headers: { cookie: ck } })).json()).filas.map(f => f.accion);
      return ['Tomó una ayuda', 'Retuvo una caja', 'Soltó una caja', 'Resolvió una ayuda'].every(a => acc.includes(a));
    })());

    // ── 6) Categorías editables ───────────────────────────────────────────────
    seccion('Categorías editables desde el panel');
    const gcat = await (await fetch(`${BASE}/api/ayuda/categorias`, { headers: { cookie: ck } })).json();
    check('el admin ve las categorías y que GLPI no está activo', gcat.categorias.length === 4 && gcat.glpi === false);
    const postCat = body => fetch(`${BASE}/api/ayuda/categorias`, { method: 'POST', headers: H, body: JSON.stringify(body) });
    const invalidas = await Promise.all([{ categorias: [] }, { categorias: 'x' }, { categorias: Array.from({ length: 9 }, (_, i) => ({ nombre: 'Categoría ' + i, bloquea: false })) },
      { categorias: [{ nombre: 'ab', bloquea: false }] }, { categorias: [{ nombre: 'Nombre bueno', bloquea: 'si' }] }, { categorias: [null] }, { categorias: [{ bloquea: true }] }, {}].map(postCat));
    check('8 listas inválidas (vacía, 9 categorías, nombre corto, "bloquea" no booleano, nulos…) → todas 400', invalidas.every(r => r.status === 400), invalidas.map(r => r.status).join(','));
    const evCfg = new Promise(r => { c1.once('config_actualizada', r); setTimeout(() => r(null), 3000); });
    const nueva = await postCat({ categorias: [{ nombre: 'Falla de red', bloquea: true }, { nombre: 'Duda con un trámite', bloquea: false }, { nombre: 'Duda con un trámite', bloquea: false, exigeTexto: true }] });
    const nuevaJ = await nueva.json();
    check('lista válida: se guardan 3 categorías con identificadores únicos (la repetida recibe sufijo)', nueva.status === 200 && nuevaJ.categorias.length === 3 && new Set(nuevaJ.categorias.map(c => c.id)).size === 3 &&
      nuevaJ.categorias[0].id === 'falla-de-red', JSON.stringify(nuevaJ));
    const ec = await evCfg;
    check('las cajas reciben la lista nueva al instante, sin recargar', ec && ec.ayudaCategorias?.length === 3, JSON.stringify(ec?.ayudaCategorias?.map(c => c.nombre)));
    await dormir(1600);
    check('una categoría que ya no existe (sistema) se rechaza', (await emitir(c1, 'pedir_ayuda', { caja: 1, categoria: 'sistema' })).ok === false);
    const nr = await emitir(c1, 'pedir_ayuda', { caja: 1, categoria: 'falla-de-red' });
    check('la categoría nueva funciona y bloquea según lo configurado', nr.ok === true && nr.ayuda.bloquea === true && nr.ayuda.categoria === 'Falla de red', JSON.stringify(nr));
    await fetch(`${BASE}/api/novedades/${nr.ayuda.id}/liberar`, { method: 'POST', headers: H, body: JSON.stringify({ solucion: 'Se restableció la red.' }) });
    await postCat({ categorias: [{ id: 'sistema', nombre: 'Falla del sistema / no puedo atender', bloquea: true }, { id: 'apoyo', nombre: 'Necesito apoyo presencial', bloquea: false }, { id: 'documentos', nombre: 'Problema con documentos o datos del cliente', bloquea: false }] });
    await dormir(1600);

    // ── 7) Reportes por categoría ─────────────────────────────────────────────
    seccion('Reportes: ayudas por categoría');
    const rep = await (await fetch(`${BASE}/api/reportes?periodo=dia&fecha=${hoyColombia()}`, { headers: { cookie: ck } })).json();
    const tipos = (rep.novedades?.porTipo || []).map(t => t.tipo);
    check('el reporte agrupa las ayudas nuevas por su categoría y las antiguas por su tipo de siempre',
      tipos.includes('Falla del sistema / no puedo atender') && tipos.includes('Necesito apoyo presencial') && tipos.includes('Falla de red') && tipos.includes('No se presentó'), JSON.stringify(tipos));

    // ── 8) Reinicio de Render ─────────────────────────────────────────────────
    seccion('Reinicio de Render: una ayuda abierta sobrevive');
    const ab = await emitir(c2, 'pedir_ayuda', { caja: 2, categoria: 'documentos', texto: 'El usuario no trae el documento' });
    await fetch(`${BASE}/api/novedades/${ab.ayuda.id}/tomar`, { method: 'POST', headers: H });
    await dormir(800);
    sockets.forEach(s => s.close());
    await parar(srv);
    fs.rmSync(path.dirname(STORE), { recursive: true, force: true });
    srv = arrancar(); await esperar();
    const eR = (await estado()).novedades?.[2];
    check('tras reiniciar con el disco vacío, la ayuda sigue abierta con su categoría, quién la atiende y que no bloquea',
      eR && eR.estado === 'en_revision' && eR.atendidaNombre === 'Laura Martínez' && eR.bloquea === false && /documentos/.test(eR.categoria), JSON.stringify(eR));
    check('las categorías editadas también sobreviven al reinicio', (await (await fetch(`${BASE}/api/config`)).json()).ayudaCategorias?.length === 3);
    check('el servidor no registró errores internos en toda la prueba', !/TypeError|ReferenceError|Unhandled/.test(srv.log), srv.log.slice(-300));
    await parar(srv);
    const pg = new PGlite(DB_DIR); await pg.waitReady;
    const filas = (await pg.query('SELECT turno, categoria, bloquea, atendida_nombre, glpi_estado FROM novedades ORDER BY id')).rows;
    check('en la base de datos quedó todo: turno vacío en la que no tenía turno, categoría, bloqueo y quién atendió',
      filas.some(f => f.turno === null && /apoyo/.test(f.categoria)) && filas.some(f => /documentos/.test(f.categoria) && f.atendida_nombre === 'Laura Martínez') && filas.every(f => f.glpi_estado === ''), JSON.stringify(filas));
    await pg.close();
  } catch (e) {
    check('la prueba terminó sin errores inesperados', false, e.stack);
  } finally {
    sockets.forEach(s => { try { s.close(); } catch {} });
    await parar(srv);
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {}
  }
  console.log('\n══════════════════════════════════════');
  console.log(` Ayuda: ${ok} correctas, ${fail} fallidas`);
  console.log('══════════════════════════════════════');
  if (fail) console.log(' Fallaron:\n  - ' + fallos.join('\n  - '));
  process.exit(fail ? 1 : 0);
}
main();
