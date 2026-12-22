require('./config/credenciales');   // 1.º: carga credenciales/.env antes que cualquier otro módulo

const fs    = require('fs');
const http  = require('http');
const https = require('https');
const { Server } = require('socket.io');
const { PUERTO, CERT_KEY, CERT_CRT } = require('./config/entorno');
const app = require('./app');
const tiempoReal = require('./services/tiempoReal.service');
const socketController = require('./controllers/socket.controller');
const adminModel = require('./models/administrador.model');
const store = require('./models/store');
const actividad = require('./models/actividad.model');

// HTTPS directo si hay certificados; si no, HTTP (Render ya aporta HTTPS)
const usaHttps = fs.existsSync(CERT_KEY) && fs.existsSync(CERT_CRT);
// El puerto se abre APENAS arranca (Render lo exige en pocos minutos) y, mientras se cargan los datos,
// todo responde 503 "iniciando". Render espera a que /api/salud dé 200 antes de pasar el tráfico a esta versión,
// así que la anterior sigue atendiendo y nadie nota el despliegue.
let listo = false;
const esperandoArranque = (req, res) => {
  res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8', 'Retry-After': '5', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify({ ok: false, iniciando: true, error: 'El turnero está iniciando. Intenta de nuevo en unos segundos.' }));
};
const manejador = (req, res) => (listo ? app(req, res) : esperandoArranque(req, res));
const server = usaHttps
  ? https.createServer({ key: fs.readFileSync(CERT_KEY), cert: fs.readFileSync(CERT_CRT) }, manejador)
  : http.createServer(manejador);

/** Solo páginas de este mismo sitio pueden abrir el WebSocket (evita que un sitio malicioso use la sesión del admin). */
function origenPermitido(req) {
  const origen = req.headers.origin;
  if (!origen) return true;                                   // herramientas y apps sin navegador
  try {
    const o = new URL(origen);
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(':')[0];
    if (o.hostname === host) return true;
    if ((process.env.CORS_ORIGIN || '').split(',').includes(origen)) return true;
    // Desarrollo: el servidor de Vite (puerto 5173) en la misma máquina o red local
    if (process.env.NODE_ENV !== 'production' && /^(localhost|127\.0\.0\.1|192\.168\.|10\.)/.test(o.hostname)) return true;
  } catch { /* origen ilegible → rechazado */ }
  return false;
}

// Tope de conexiones en tiempo real por IP: la oficina usa < 15 (cajas, TV, paneles). Sin tope, un script con cientos de
// conexiones podía saturar el servidor. En Render la IP real es la última de x-forwarded-for (la agrega su proxy).
const MAX_CONEXIONES_IP = parseInt(process.env.MAX_CONEXIONES_IP) || 60;
const conexionesPorIp = new Map();
const ipDe = req => {
  const xff = String(req.headers['x-forwarded-for'] || '').split(',').map(s => s.trim()).filter(Boolean);
  return xff.length ? xff[xff.length - 1] : (req.socket?.remoteAddress || 'desconocida');
};

const io = new Server(server, {
  cors: process.env.CORS_ORIGIN ? { origin: process.env.CORS_ORIGIN.split(','), credentials: true } : false,
  allowRequest: (req, cb) => {
    if (!listo) return cb('El turnero está iniciando', false);   // las cajas y la TV reintentan solas en segundos
    if (!origenPermitido(req)) return cb(null, false);
    if ((conexionesPorIp.get(ipDe(req)) || 0) >= MAX_CONEXIONES_IP) return cb('Demasiadas conexiones desde este equipo', false);
    cb(null, true);
  },
  maxHttpBufferSize: 1e5                                     // mensajes de máximo 100 KB
});
io.on('connection', socket => {
  const ip = ipDe(socket.request);
  const n = (conexionesPorIp.get(ip) || 0) + 1;
  conexionesPorIp.set(ip, n);
  // Primero se escucha la desconexión (disconnect(true) la dispara al instante; si no, el contador nunca bajaría)
  socket.once('disconnect', () => {
    const quedan = (conexionesPorIp.get(ip) || 1) - 1;
    if (quedan <= 0) conexionesPorIp.delete(ip); else conexionesPorIp.set(ip, quedan);
  });
  // Si llegaron muchas a la vez, varias pasan el filtro antes de contarse: aquí se cortan las que sobran
  if (n > MAX_CONEXIONES_IP) {
    socket.emit('conexion_rechazada', { motivo: 'Demasiadas conexiones desde este equipo' });
    socket.disconnect(true);
  }
});
tiempoReal.setIo(io);
socketController.registrar(io);


// Un error inesperado se registra pero NO tumba el servicio (los turnos no se interrumpen)
process.on('uncaughtException',  e => console.error('Excepción no controlada:', e));
process.on('unhandledRejection', e => console.error('Promesa rechazada sin manejar:', e));

// Apagado ordenado (Render envía SIGTERM al reiniciar o desplegar)
async function apagar() {
  console.log('Apagando el servidor…');
  require('./services/telegram.service').detener();
  require('./services/vigilancia.service').detener();
  require('./services/ayuda.service').detener();
  io.close();
  server.close();
  setTimeout(() => process.exit(0), 6000).unref();
  await store.vaciar();                       // termina de guardar en la base de datos antes de salir
  await require('./config/postgres').cerrar();
  process.exit(0);
}
process.on('SIGTERM', apagar);
process.on('SIGINT',  apagar);

// Render (plan gratis) apaga el servicio tras ~15 min sin visitas y al despertar BORRA el disco
// (turnos y administradores creados). Un aviso cada 10 min lo mantiene despierto.
if (process.env.RENDER_EXTERNAL_URL) {
  setInterval(() => { fetch(process.env.RENDER_EXTERNAL_URL + '/api/estado').catch(() => {}); }, 10 * 60_000).unref();
}

// Si el puerto está ocupado (otro servidor ya corre) se sale con error, para que el supervisor lo sepa
server.on('error', e => {
  console.error(e.code === 'EADDRINUSE' ? `❌ El puerto ${PUERTO} ya está en uso: ¿hay otro turnero abierto?` : `❌ Error del servidor: ${e.message}`);
  process.exit(1);
});

// Arranque en orden:
//   1) recupera turnos y contador (de la base de datos si está configurada; así sobreviven a los reinicios de Render)
//   2) reinicio automático del contador a A00 al empezar cada jornada (por defecto 06:00, hora de Colombia)
//   3) carga los administradores
//   4) abre el servidor
/** Un paso del arranque: lo anota en el log con su tiempo y lo corta si tarda más de 90 s (así el log dice cuál se trabó). */
async function paso(nombre, fn, topeMs = 90_000) {
  const t0 = Date.now();
  console.log(`⏳ Arranque: ${nombre}…`);
  let tope;
  const r = await Promise.race([
    Promise.resolve().then(fn),
    new Promise((_, rej) => { tope = setTimeout(() => rej(new Error(`tardó más de ${topeMs / 1000} s`)), topeMs); })
  ]).finally(() => clearTimeout(tope));
  console.log(`✔ Arranque: ${nombre} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  return r;
}
server.listen(PUERTO, '0.0.0.0', () => console.log(`🔌 Puerto ${PUERTO} abierto: cargando datos (responde "iniciando" hasta terminar)…`));
(async () => {
  const dondeTurnos = await paso('turnos y contador', () => store.iniciar());
  // En Render, sin base de datos no se sigue con un archivo vacío (el contador volvería a A00 y las asesoras no podrían entrar):
  // el arranque falla, Render conserva la versión anterior (en un despliegue) o reintenta solo hasta que Supabase responda.
  if (process.env.RENDER && require('./config/postgres').configurado() && dondeTurnos !== 'postgres') {
    throw new Error('Supabase no respondió al arrancar. No se arranca con datos vacíos; Render volverá a intentarlo.');
  }
  require('./services/jornada.service').iniciar();
  await paso('administradores', () => adminModel.iniciar());
  await paso('asesoras y sus sesiones', () => require('./models/asesora.model').iniciar());   // cuentas de las asesoras (cédula + PIN)
  await paso('ayudas de las cajas', () => require('./models/novedad.model').iniciar());      // ayudas que piden las asesoras
  await paso('Telegram (destinatarios)', () => require('./models/telegram.model').iniciar()); // quién recibe alertas en Telegram
  require('./services/telegram.service').iniciar();   // bot de Telegram (solo si hay TELEGRAM_BOT_TOKEN)
  require('./services/ayuda.service').iniciarRecordatorios();
  require('./services/cierreSesiones.service').iniciar();   // cierre de sesiones al cambio de turno (si el administrador lo activó)   // recordatorios de ayudas sin tomar y reintentos de GLPI
  require('./services/vigilancia.service').iniciar(io); // revisa todo cada 30 s y avisa por Telegram
  require('./services/vigilanteExterno.service').instalar(); // instala/actualiza el vigilante de Supabase (no bloquea)
  actividad.depurar();                                // el reporte de actividad guarda 90 días
  setInterval(() => actividad.depurar(), 3_600_000).unref();
  listo = true;
  {
    const esq = usaHttps ? 'https' : 'http';
    console.log(`\n✅ Servidor corriendo en ${esq}://0.0.0.0:${PUERTO}`);
    console.log(`   Pantalla pública:  ${esq}://localhost:${PUERTO}/pantalla`);
    console.log(`   Panel admin:       ${esq}://localhost:${PUERTO}/admin`);
    console.log(`   Turnos:            ${dondeTurnos === 'postgres' ? 'base de datos Supabase (permanente)' : 'archivo local'}`);
    console.log(`   Administradores:   ${adminModel.dondeSeGuarda()}\n`);
  }
})().catch(e => {
  // Si un paso falla, el proceso se cierra con el motivo: Render marca el despliegue como fallido y mantiene la versión anterior
  console.error(`❌ El arranque falló: ${e.message}`);
  setTimeout(() => process.exit(1), 300);
});
