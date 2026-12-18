process.env.ASESORAS_OBLIGATORIO = process.env.ASESORAS_OBLIGATORIO || 'no';   // estas pruebas usan las cajas sin inicio de sesión de asesora (lo prueba asesoras.js)
/**
 * navegador.js — Prueba en un navegador REAL (Microsoft Edge/Chrome) de qué ve la cajera cuando se queda sin internet.
 * Uso:  node server/tests/navegador.js      (requiere Edge o Chrome instalado y client/dist compilado)
 */
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const WebSocket = require(path.join(__dirname, '..', '..', 'client', 'node_modules', 'ws'));

const PORT = 3997, BASE = `http://localhost:${PORT}`, CDP = 9333;
const TMP = path.join(os.tmpdir(), `gg-nav-${Date.now()}`);
const dormir = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, fail = 0; const chk = (n, c, e = '') => { c ? ok++ : fail++; console.log(`  ${c ? '✔' : '✘'} ${n} ${c ? '' : e}`); };

const exe = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'].find(fs.existsSync);
if (!exe) { console.log('No hay Edge ni Chrome instalado: prueba omitida.'); process.exit(0); }

async function main() {
  fs.mkdirSync(path.join(TMP, 'cred'), { recursive: true });
  fs.writeFileSync(path.join(TMP, 'cred', 'administradores.json'), JSON.stringify([{ usuario: 'Ganaadmin', clave: 'ClavePrueba9x', nombre: 'Laura Martínez', principal: true }]));
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'index.js')], {
    env: { ...process.env, PORT: String(PORT), STORE_PATH: path.join(TMP, 'store.json'), CREDENCIALES_DIR: path.join(TMP, 'cred') }, stdio: 'ignore' });
  const nav = spawn(exe, ['--headless=new', `--remote-debugging-port=${CDP}`, `--user-data-dir=${path.join(TMP, 'perfil')}`, '--disable-gpu', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 40; i++) { try { await fetch(`${BASE}/api/estado`); await fetch(`http://localhost:${CDP}/json/version`); break; } catch { await dormir(250); } }
    const tabs = await (await fetch(`http://localhost:${CDP}/json`)).json();
    const ws = new WebSocket(tabs.find(t => t.type === 'page').webSocketDebuggerUrl);
    await new Promise(r => ws.on('open', r));
    let id = 0; const pend = {};
    ws.on('message', m => { const d = JSON.parse(m); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } });
    const cdp = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
    const texto = async () => (await cdp('Runtime.evaluate', { expression: 'document.body.innerText', returnByValue: true })).result.result.value || '';
    const esperarTexto = async (re, ms = 8000) => { const t0 = Date.now(); let t = ''; while (Date.now() - t0 < ms) { t = await texto(); if (re.test(t)) return t; await dormir(250); } return t; };

    await cdp('Page.enable'); await cdp('Runtime.enable'); await cdp('Network.enable');
    console.log('\n▶ La cajera abre su caja con internet');
    await cdp('Page.navigate', { url: `${BASE}/caja/1` });
    let t = await esperarTexto(/Conectada/);
    chk('la caja abre y muestra "Conectada"', /Conectada/.test(t), t.slice(0, 120));
    chk('no muestra aviso de falta de internet', !/no tiene internet/i.test(t));
    await dormir(1500);   // deja que el service worker se instale y guarde la app

    console.log('\n▶ Se corta el internet del equipo (con la página abierta)');
    await cdp('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
    t = await esperarTexto(/no tiene internet/i);
    chk('aparece el aviso "Este equipo no tiene internet"', /no tiene internet/i.test(t), t.slice(0, 200));
    chk('el aviso explica que no se pierde ningún turno', /no se pierde/i.test(t));
    const btn = (await cdp('Runtime.evaluate', { expression: `[...document.querySelectorAll('button')].find(b=>/Llamar siguiente/.test(b.innerText))?.disabled`, returnByValue: true })).result.result.value;
    chk('el botón "Llamar siguiente turno" queda desactivado (no se puede pedir turno sin red)', btn === true);

    console.log('\n▶ Con el internet cortado, la cajera recarga la página (F5)');
    await cdp('Page.navigate', { url: `${BASE}/caja/1` });
    t = await esperarTexto(/CAJA 1|Caja 1/i, 8000);
    chk('la página SIGUE ABRIENDO sin internet (no sale el dinosaurio ni "sin conexión" del navegador)', /CAJA 1/i.test(t), t.slice(0, 160));
    t = await esperarTexto(/no tiene internet/i, 5000);
    chk('y le sigue mostrando el aviso de que no hay internet', /no tiene internet/i.test(t), t.slice(0, 160));

    console.log('\n▶ Vuelve el internet');
    await cdp('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    t = await esperarTexto(/Conectada/, 15000);
    chk('la caja se reconecta SOLA (sin recargar) y vuelve a "Conectada"', /Conectada/.test(t) && !/no tiene internet/i.test(t), t.slice(0, 160));
    const btn2 = (await cdp('Runtime.evaluate', { expression: `[...document.querySelectorAll('button')].find(b=>/Llamar siguiente/.test(b.innerText))?.disabled`, returnByValue: true })).result.result.value;
    chk('el botón vuelve a estar activo', btn2 === false);

    console.log('\n▶ "Devolver turno" deshabilitado (el botón se ve, pero no hace nada; F8 tampoco)');
    const tecla = async (key, code, vk) => { for (const type of ['rawKeyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: vk }); };
    await tecla('F9', 'F9', 120);
    t = await esperarTexto(/Turno en atención\s*\n?\s*A00/i, 5000);
    chk('F9 llama un turno (A00) y se ve en la caja', /Turno en atención\s*\n?\s*A00/i.test(t), t.slice(0, 160));
    const btnDev = (await cdp('Runtime.evaluate', { expression: `(() => { const b = [...document.querySelectorAll('button')].find(b => b.innerText.includes('Devolver turno')); return b ? b.disabled : 'no existe'; })()`, returnByValue: true })).result.result.value;
    chk('el botón "Devolver turno" sigue visible pero DESHABILITADO', btnDev === true, String(btnDev));
    await dormir(900);
    for (const type of ['rawKeyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'F8', code: 'F8', windowsVirtualKeyCode: 119, modifiers: 8 });   // Mayús + F8
    await dormir(700);
    t = await texto();
    chk('Mayús + F8 (devolver) no abre la ventana ni devuelve el turno (A00 se conserva)', !/¿Devolver el turno/.test(t) && !/devuelto/i.test(t) && /Turno en atención\s*\n?\s*A00/i.test(t), t.slice(0, 200));

    console.log('\n▶ "Volver a llamar" (F8) y botón "🆘 Ayuda" arriba a la derecha');
    const evl = async expr => (await cdp('Runtime.evaluate', { expression: expr, returnByValue: true })).result.result.value;
    const pos = await evl(`(() => { const r = [...document.querySelectorAll('button')].find(x => x.innerText.includes('Volver a llamar'));
      const a = [...document.querySelectorAll('button')].find(x => x.innerText.includes('Ayuda')); if (!r || !a) return null;
      const ra = a.getBoundingClientRect(); return { enEncabezado: !!a.closest('.caja-header'), arriba: ra.top < 150, derecha: ra.right > window.innerWidth * 0.55, ayudaActiva: !a.disabled, repetirActivo: !r.disabled }; })()`);
    chk('el botón "🆘 Ayuda" está arriba a la derecha (en el encabezado) y "Volver a llamar" está activo con un turno en atención', !!pos && pos.enEncabezado && pos.arriba && pos.derecha && pos.ayudaActiva && pos.repetirActivo, JSON.stringify(pos));
    chk('la ayuda de teclas dice F8 para volver a llamar', /Volver a llamar:\s*F8/.test(await texto()));
    await tecla('F8', 'F8', 119);
    t = await esperarTexto(/llamado otra vez/, 4000);
    chk('F8 vuelve a llamar el turno A00: avisa "llamado otra vez" y el turno sigue siendo A00', /Turno A00 llamado otra vez/.test(t) && /Turno en atención\s*\n?\s*A00/i.test(t), t.slice(0, 220));
    chk('tras repetir, el botón espera unos segundos antes de poder usarse otra vez', await evl(`[...document.querySelectorAll('button')].find(x => x.innerText.includes('Volver a llamar')).disabled === true`));
    const ctn = (await (await fetch(`${BASE}/api/estado`)).json()).contador;
    chk('volver a llamar no gastó número (el próximo sigue siendo A01)', ctn === 1, String(ctn));

    console.log('\n▶ Pantalla de la TV: se activa sola (sin botón ni clic)');
    await cdp('Page.navigate', { url: `${BASE}/pantalla` });
    t = await esperarTexto(/ACTUAL/, 8000);
    chk('/pantalla abre directo en los turnos, sin el botón "Activar pantalla" y sin que nadie toque nada', /ACTUAL/.test(t) && !/Activar pantalla/i.test(t), t.slice(0, 160));

    console.log('\n▶ Pantalla de la TV: hora en formato AM/PM');
    await cdp('Page.navigate', { url: `${BASE}/pantalla?auto=1` });
    t = await esperarTexto(/\d{1,2}:\d{2}:\d{2}\s?(AM|PM)/, 6000);
    chk('el reloj de la pantalla usa AM/PM (no hora militar)', /\d{1,2}:\d{2}:\d{2}\s?(AM|PM)/.test(t), t.slice(0, 200));

    // Errores de JavaScript en la página desde aquí en adelante
    const erroresJs = [];
    ws.on('message', m => { const d = JSON.parse(m); if (d.method === 'Runtime.exceptionThrown') erroresJs.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text); });
    const ev = async expr => (await cdp('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result.result.value;
    const clic = txt => ev(`(() => { const b = [...document.querySelectorAll('button')].find(b => b.innerText.includes(${JSON.stringify(txt)})); if (!b || b.disabled) return false; b.click(); return true; })()`);
    const escribir = (sel, val) => ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false;
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, ${JSON.stringify(val)}); el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);

    console.log('\n▶ Pantalla principal: ANTES / ACTUAL / DESPUÉS, logo oficial, sin "Probar voz" ni selector de voz');
    await cdp('Page.navigate', { url: `${BASE}/caja/1` });
    await esperarTexto(/Conectada/);
    await dormir(900); await tecla('F9', 'F9', 120); await dormir(1000);     // A00 ya se llamó arriba; ahora A01
    await cdp('Page.navigate', { url: `${BASE}/pantalla?auto=1` });
    await esperarTexto(/ACTUAL/, 6000);
    await dormir(900);
    const tv = await ev(`(() => {
      const cards = [...document.querySelectorAll('.dp-side .dp-next-card')];
      const logo = document.querySelector('.dp-header img.dp-logo-gg');
      return { probar: [...document.querySelectorAll('button')].some(b => /probar voz/i.test(b.innerText)), selectorVoz: !!document.querySelector('select'),
        ticket: document.body.innerText.includes('🎟'),
        logo: logo ? { src: logo.getAttribute('src'), ok: logo.complete && logo.naturalWidth === 1024 && logo.naturalHeight === 410, prop: +(logo.clientWidth / logo.clientHeight).toFixed(2) } : null,
        presente: document.querySelector('.dp-label-top')?.innerText + ' ' + document.querySelector('.dp-current-num')?.innerText,
        derecha: cards.map(c => c.querySelector('.dp-next-label').innerText + ' ' + c.querySelector('.dp-next-num').innerText) }; })()`);
    chk('el botón "Probar voz" y el selector de voz ya no aparecen en la pantalla pública', tv.probar === false && tv.selectorVoz === false, JSON.stringify(tv));
    chk('el ícono de ticket se reemplazó por el logo oficial de GanaGana (nítido, 1024×410, proporción original)', !tv.ticket && tv.logo?.ok && tv.logo.src === '/logo-ganagana.png' && Math.abs(tv.logo.prop - 2.5) < 0.05, JSON.stringify(tv.logo));
    chk('ACTUAL muestra el turno en atención (A01)', /ACTUAL A01/i.test(tv.presente), tv.presente);
    chk('primera tarjeta de la derecha: DESPUÉS = el próximo número (A02)', /^DESPUÉS A02$/i.test(tv.derecha[0] || ''), JSON.stringify(tv.derecha));
    chk('SEGUNDA tarjeta de la derecha: ANTES = el turno anterior (A00)', /^ANTES A00$/i.test(tv.derecha[1] || ''), JSON.stringify(tv.derecha));

    console.log('\n▶ Pedir ayuda desde la caja');
    for (const n of [2, 3, 4]) {
      await cdp('Page.navigate', { url: `${BASE}/caja/${n}` });
      await esperarTexto(/Conectada/);
      chk(`la Caja ${n} tiene el botón "🆘 Ayuda" arriba, activo aunque todavía no haya llamado ningún turno`,
        await evl(`(() => { const b = [...document.querySelectorAll('.caja-header button')].find(x => x.innerText.includes('Ayuda')); return !!b && !b.disabled; })()`));
    }
    await cdp('Page.navigate', { url: `${BASE}/caja/1` });
    await esperarTexto(/Conectada/);
    await dormir(800);
    chk('la Caja 1 abre la ventana de ayuda con el botón de arriba', await clic('Ayuda'));
    t = await esperarTexto(/¿Qué necesitas\?/, 3000);
    chk('la ventana muestra la caja (1), el turno (A01), las 4 categorías y avisa cuál detiene la caja',
      /Caja\s*1\b/.test(t) && /Turno\s*A01/i.test(t) && /Falla del sistema/.test(t) && /Problema con documentos/.test(t) && /apoyo presencial/.test(t) && /Otro \(cuéntanos/.test(t) && /Detiene tu caja/.test(t), t.slice(0, 500));
    chk('la ventana se puede deslizar en pantallas bajas (el botón Cancelar siempre se alcanza)', await evl(`getComputedStyle(document.querySelector('.caja-bloqueo')).overflowY === 'auto'`));
    chk('"Enviar ayuda" está bloqueado hasta elegir una categoría', await evl(`[...document.querySelectorAll('button')].find(b => b.innerText.includes('Enviar ayuda')).disabled === true`));
    await clic('Otro (cuéntanos'); await dormir(300);
    await clic('Enviar ayuda');
    chk('en "Otro" el mensaje es obligatorio (mínimo 5 caracteres)', /mínimo 5/.test(await esperarTexto(/mínimo 5/, 2000)));
    chk('la ventana pide no escribir cédulas ni datos personales del cliente', /No escribas cédulas ni datos personales/.test(await texto()));
    await clic('Falla del sistema'); await dormir(300);
    await escribir('#ay-texto', 'El usuario tiene un inconveniente con sus documentos.');
    await clic('Enviar ayuda');
    t = await esperarTexto(/Ayuda enviada/, 5000);
    chk('la asesora recibe la confirmación y se le avisa que su caja queda detenida', /Ayuda enviada\. Tu caja queda detenida/.test(t), t.slice(0, 300));
    t = await esperarTexto(/Ayuda pedida: Falla del sistema/, 4000);
    chk('la caja muestra la ayuda pedida, que espera a un administrador y que está detenida', /Ayuda pedida: Falla del sistema/.test(t) && /Esperando a que un administrador/.test(t) && /Caja detenida/.test(t), t.slice(0, 400));
    chk('"Llamar siguiente turno" y el botón de ayuda quedan bloqueados',
      await evl(`[...document.querySelectorAll('button')].find(b => b.innerText.includes('Llamar siguiente')).disabled === true && [...document.querySelectorAll('.caja-header button')].find(b => b.innerText.includes('Ayuda')).disabled === true`));
    await tecla('F9', 'F9', 120); await dormir(800);
    chk('F9 tampoco llama otro turno (el número se conserva)', /Turno en atención\s*\n?\s*A01/i.test(await texto()));

    console.log('\n▶ Login: solo Google y "¿Olvidaste tu contraseña?"');
    await cdp('Page.navigate', { url: `${BASE}/admin` });
    await esperarTexto(/Acceder al panel/, 8000);
    const botones = await ev(`[...document.querySelectorAll('button')].map(b => b.innerText.trim())`);
    let rc = null;
    for (let i = 0; i < 40 && !rc?.iframe; i++) {
      rc = await ev(`(() => { const f = document.querySelector('.al-captcha-wrap iframe');
        return { iframe: f ? f.src.split('?')[0] : '', hcaptcha: !!document.querySelector('script[src*="hcaptcha"], iframe[src*="hcaptcha"]') }; })()`);
      if (!rc?.iframe) await dormir(250);
    }
    chk('el CAPTCHA del login es Google reCAPTCHA ("No soy un robot") y se dibuja sin que la seguridad (CSP) lo bloquee',
      /^https:\/\/www\.google\.com\/recaptcha\//.test(rc?.iframe || '') && rc.hcaptcha === false, JSON.stringify(rc));
    chk('el login tiene el botón de Google y ya NO el de GitHub', botones.some(b => /^Continuar con Google$/.test(b)) && !botones.some(b => /GitHub/i.test(b)), JSON.stringify(botones));
    chk('aparece el enlace "¿Olvidaste tu contraseña?"', await clic('¿Olvidaste tu contraseña?'));
    t = await esperarTexto(/Recuperar contraseña/, 3000);
    const vista = await ev(`(() => { const vis = el => !!el && el.offsetParent !== null;
      const login = [...document.querySelectorAll('button')].find(b => b.innerText.includes('Acceder al panel'));
      const enviar = [...document.querySelectorAll('button')].find(b => b.innerText.includes('Enviar código a Telegram'));
      return { loginVisible: vis(login), enviarVisible: vis(enviar), enviarDisabled: enviar?.disabled, usuario: vis(document.querySelector('input[name=usuario]')) }; })()`);
    chk('se abre "Recuperar contraseña" y el formulario de login se oculta', /Recuperar contraseña/.test(t) && vista.loginVisible === false && vista.enviarVisible && vista.usuario, JSON.stringify(vista));
    chk('"Enviar código a Telegram" está bloqueado hasta completar el CAPTCHA', vista.enviarDisabled === true, JSON.stringify(vista));
    chk('"Volver al inicio de sesión" regresa al login', await clic('Volver al inicio de sesión') && /Acceder al panel/.test(await esperarTexto(/Acceder al panel/, 2000)) &&
      await ev(`[...document.querySelectorAll('button')].find(b => b.innerText.includes('Acceder al panel'))?.offsetParent !== null`));
    chk('el CAPTCHA del login sigue en su sitio después de ir y volver (no se pierde)', await ev(`!!document.querySelector('.al-captcha-wrap > div') && document.querySelectorAll('.al-captcha-wrap').length === 1`));

    console.log('\n▶ Panel administrativo: alerta, gestión y "Resolver y liberar turno"');
    const lgAdm = await ev(`fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({usuario:'Ganaadmin',clave:'ClavePrueba9x',captcha:'10000000-aaaa-bbbb-cccc-000000000001',consentimiento:true})}).then(r=>r.status)`);
    await cdp('Page.navigate', { url: `${BASE}/admin` });
    t = await esperarTexto(/ayuda sin resolver/i, 15000);
    chk('el panel admin queda "En línea" (tiempo real conectado, sin aviso de "Sin conexión")',
      /En línea/.test(await ev(`document.querySelector('.admin-header .badge-conn')?.innerText || ''`)) && !(await ev(`!!document.querySelector('.admin-offline-badge')`)));
    chk('al entrar, el panel muestra la alerta "Hay 1 ayuda sin resolver" con la caja y el turno', lgAdm === 200 && /Hay 1 ayuda sin resolver/.test(t) && /Caja 1: A01/.test(t), t.slice(0, 400));
    t = await esperarTexto(/inconveniente con sus documentos/, 5000);
    chk('la sección "Ayudas de las cajas" lista caja, turno, categoría, mensaje y estado', /ayudas de las cajas/i.test(t) && /A01/.test(t) && /Falla del sistema/.test(t) && /inconveniente con sus documentos/.test(t) && /Esperando/.test(t));
    await clic('Gestionar');
    await dormir(400);
    await escribir('#nv-solucion', 'Se revisaron los documentos con el usuario.');
    await ev('window.confirm = () => true');
    chk('el panel ofrece "Voy para allá", retener o soltar la caja y las categorías editables', /Voy para allá/.test(await texto()) && /Soltar caja/.test(await texto()) && /Categorías de ayuda/.test(await texto()));
    await clic('Voy para allá');
    t = await esperarTexto(/Quedó asignada a ti/, 5000);
    chk('"Voy para allá" la deja asignada al administrador', /Quedó asignada a ti/.test(t) && /En camino/.test(t), t.slice(-300));
    await clic('RESOLVER');
    t = await esperarTexto(/Ayuda resuelta\. La asesora/, 5000);
    chk('"RESOLVER" confirma que la asesora ya fue avisada', /Ayuda resuelta\. La asesora de la Caja 1/.test(t), t.slice(-400));
    t = await esperarTexto(/No hay ayudas abiertas/, 5000);
    chk('la alerta desaparece sola y la lista de abiertas queda vacía', /No hay ayudas abiertas/.test(t) && !/ayuda sin resolver/.test(t));
    await ev(`(() => { const s = document.querySelector('#gestion-novedades select'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, ''); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    t = await esperarTexto(/Resuelta/, 4000);
    chk('el historial completo conserva la ayuda como "Resuelta"', /Resuelta/.test(t) && /inconveniente con sus documentos/.test(t));

    console.log('\n▶ Dashboard de reportes (gráficos por día, mes y año)');
    chk('el panel tiene el botón "📊 Reportes"', await ev(`[...document.querySelectorAll('button')].some(b => b.innerText.includes('Reportes'))`));
    await clic('Reportes');
    t = await esperarTexto(/Reporte del día/, 8000);
    await dormir(1500);
    const rpDia = await ev(`(() => ({ url: location.pathname, kpis: document.querySelectorAll('.rp-kpi').length,
      turnos: document.querySelector('.rp-kpi .rp-kpi-valor')?.innerText, graficos: document.querySelectorAll('.rp-lienzo canvas').length,
      dibujado: [...document.querySelectorAll('.rp-lienzo canvas')].every(c => c.width > 0 && c.height > 0) }))()`);
    chk('se abre /admin/reportes con el reporte del día: 5 indicadores y gráficos dibujados', rpDia.url === '/admin/reportes' && rpDia.kpis === 5 && rpDia.graficos >= 3 && rpDia.dibujado, JSON.stringify(rpDia));
    chk('el indicador "Turnos atendidos" cuenta los turnos de hoy (A00, A01)', rpDia.turnos === '2', JSON.stringify(rpDia));
    await clic('Mes');
    t = await esperarTexto(/Reporte del mes/, 6000); await dormir(1200);
    const nMes = await ev(`document.querySelectorAll('.rp-lienzo canvas').length`);
    chk('al elegir "Mes" cambia a reporte mensual con más gráficos (horas pico y días de la semana)', /Reporte del mes/.test(t) && nMes >= 5, `gráficos=${nMes}`);
    await clic('Año');
    t = await esperarTexto(/Reporte del año/, 6000); await dormir(1200);
    chk('al elegir "Año" muestra el reporte anual', /Reporte del año/.test(t) && /\b20\d\d\b/.test(t));
    chk('el dashboard tiene botón para imprimir / guardar en PDF', await ev(`[...document.querySelectorAll('button')].some(b => b.innerText.includes('Imprimir'))`));
    const sinSesion = await ev(`fetch('/api/reportes?periodo=dia', { credentials: 'omit' }).then(r => r.status)`);
    chk('la API de reportes exige sesión de administrador (401 sin cookie)', sinSesion === 401, String(sinSesion));

    console.log('\n▶ Página de estado del sistema');
    await cdp('Page.navigate', { url: `${BASE}/admin/estado` });
    t = await esperarTexto(/Base de datos \(Supabase\)/, 10000);
    chk('/admin/estado muestra el estado general y cada componente (servidor, base de datos, TV, cajas, Telegram)',
      /Estado del sistema/.test(t) && /Servidor \(Render\)/.test(t) && /Pantalla de la TV/.test(t) && /Cajas/.test(t) && /Alertas por Telegram/.test(t), t.slice(0, 400));
    chk('tiene los botones "Revisar ahora", "Copiar diagnóstico" y "Estado externo"', /Revisar ahora/.test(t) && /Copiar diagnóstico/.test(t) && /Estado externo/.test(t));
    const diag = await ev(`fetch('/api/estado-sistema/diagnostico').then(r => r.text())`);
    chk('el diagnóstico para soporte trae el estado de cada componente', /DIAGNÓSTICO TURNERO/.test(diag) && /\[(OK|AVISO|FALLA)\] Base de datos/.test(diag), diag.slice(0, 200));
    chk('la API de estado exige sesión de administrador (401 sin cookie)', (await ev(`fetch('/api/estado-sistema', { credentials: 'omit' }).then(r => r.status)`)) === 401);
    await cdp('Page.navigate', { url: 'file:///' + path.join(__dirname, '..', '..', 'docs', 'index.html').replace(/\\/g, '/') });
    t = await esperarTexto(/Estado del Turnero/, 5000);
    chk('la página de estado externa (docs/index.html) abre sola, sin el servidor', /Estado del Turnero GanaGana/.test(t) && /Qué hacer/.test(t), t.slice(0, 200));

    console.log('\n▶ La caja vuelve a atender con el mismo número');
    await cdp('Page.navigate', { url: `${BASE}/caja/1` });
    t = await esperarTexto(/Conectada/);
    await dormir(800); t = await texto();
    chk('la Caja 1 sigue con A01 (no se creó otro número) y ya puede llamar', /Turno en atención\s*\n?\s*A01/i.test(t) && !/Ayuda pedida/.test(t) &&
      await ev(`[...document.querySelectorAll('button')].find(b => b.innerText.includes('Llamar siguiente')).disabled === false`), t.slice(0, 300));
    await tecla('F9', 'F9', 120);
    t = await esperarTexto(/Turno en atención\s*\n?\s*A02/i, 6000);   // ojo: "Próximo disponible: A02" ya aparece antes de llamar
    chk('F9 llama el siguiente número sin saltos (A02)', /Turno en atención\s*\n?\s*A02/i.test(t), t.slice(0, 500));
    chk('sin errores de JavaScript en pantalla, cajas y panel', erroresJs.length === 0, erroresJs.join(' | '));

    console.log('\n▶ Rutas inexistentes en el navegador');
    await cdp('Page.navigate', { url: `${BASE}/esta-pagina-no-existe` });
    await dormir(1500);
    const url = (await cdp('Runtime.evaluate', { expression: 'location.pathname', returnByValue: true })).result.result.value;
    chk('una dirección inexistente lleva al inicio (no deja la pantalla en blanco)', url === '/', `quedó en ${url}`);
    ws.close();
  } finally {
    nav.kill(); srv.kill();
    await dormir(500);
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {}
  }
  console.log(`\n══════════════════════════════════════\n Navegador real: ${ok} correctas, ${fail} fallidas\n══════════════════════════════════════`);
  process.exit(fail ? 1 : 0);
}
main().catch(e => { console.error('Error:', e); process.exit(1); });
