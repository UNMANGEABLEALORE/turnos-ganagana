process.env.ASESORAS_OBLIGATORIO = process.env.ASESORAS_OBLIGATORIO || 'no';   // estas pruebas usan las cajas sin inicio de sesión de asesora (lo prueba asesoras.js)
/**
 * vigilante.js — Prueba el vigilante externo (server/database/vigilante.sql) en un Postgres de laboratorio (PGlite).
 * pg_net y pg_cron se simulan: así se comprueba la lógica (caída, aviso, recuperación, permisos) sin tocar Supabase.
 * Uso: node server/tests/vigilante.js
 */
const fs = require('fs'), path = require('path');
const { PGlite } = require('@electric-sql/pglite');

let ok = 0, fail = 0; const fallos = [];
const check = (n, c, e = '') => { c ? ok++ : (fail++, fallos.push(n)); console.log(`  ${c ? '✔' : '✘'} ${n} ${c ? '' : e}`); };

// Simulación de pg_net (net.http_get / net.http_post / net._http_response) y de pg_cron
const SIMULACION = `
  create schema if not exists extensions;
  create schema if not exists net;
  create table net.solicitudes (id bigserial primary key, metodo text, url text, cuerpo jsonb);
  create table net._http_response (id bigint primary key, status_code int, content_type text, headers jsonb, content text,
    timed_out boolean default false, error_msg text, created timestamptz default now());
  create function net.http_get(url text, params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
    returns bigint language sql as $$ insert into net.solicitudes (metodo, url) values ('GET', url) returning id $$;
  create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
    returns bigint language sql as $$ insert into net.solicitudes (metodo, url, cuerpo) values ('POST', url, body) returning id $$;
  create schema if not exists cron;
  create table cron.job (jobid bigserial primary key, jobname text unique, schedule text, command text);
  create table cron.job_run_details (end_time timestamptz);
  create function cron.schedule(nombre text, horario text, comando text) returns bigint language sql as
    $$ insert into cron.job (jobname, schedule, command) values (nombre, horario, comando)
       on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid $$;
  create function cron.unschedule(id bigint) returns boolean language sql as $$ delete from cron.job where jobid = id returning true $$;
  create function cron.unschedule(nombre text) returns boolean language sql as $$ delete from cron.job where jobname = nombre returning true $$;
  do $$ begin create role anon; exception when others then null; end $$;
  do $$ begin create role authenticated; exception when others then null; end $$;
  create table public.telegram_destinos (admin_id int primary key, chat_id varchar(32) not null, nombre text, vinculado_en timestamptz default now());
  insert into public.telegram_destinos (admin_id, chat_id) values (1, '555'), (2, '777');
`;

async function main() {
  const db = new PGlite();
  await db.waitReady;
  await db.exec(SIMULACION);
  const sql = fs.readFileSync(path.join(__dirname, '..', 'database', 'vigilante.sql'), 'utf8')
    .replace(/^create extension.*$/gim, '');                         // las extensiones ya están simuladas
  await db.exec(sql);
  await db.exec(sql);                                                  // ejecutarlo dos veces no debe fallar
  const q = async (t, p) => (await db.query(t, p)).rows;
  const ultimaGet = async () => (await q(`select id from net.solicitudes where metodo = 'GET' order by id desc limit 1`))[0].id;
  const responder = (id, status, cuerpo = '', extra = '') => db.query(
    `insert into net._http_response (id, status_code, content, timed_out, error_msg) values ($1, $2, $3, ${extra === 'timeout' ? 'true' : 'false'}, $4)`,
    [id, status, cuerpo, extra && extra !== 'timeout' ? extra : null]);
  const revisar = () => db.query('select public.vigilante_revisar()');
  const mensajes = async () => (await q(`select url, cuerpo from net.solicitudes where metodo = 'POST' order by id`));
  const estado = async () => (await q('select estado, fallas_seguidas from public.vigilante_config'))[0];

  console.log('\n▶ Instalación');
  const jobs = (await q('select jobname, schedule from cron.job order by jobname')).map(j => `${j.jobname}:${j.schedule}`);
  check('se programan la revisión cada 10 s y la limpieza diaria (sin duplicar al reinstalar)', jobs.join(',') === 'vigilante-limpieza:15 4 * * *,vigilante-turnero:10 seconds', jobs.join(','));
  const rls = (await q(`select relname, relrowsecurity from pg_class where relname in ('vigilante_config','vigilante_revisiones','vigilante_incidentes')`));
  check('las 3 tablas tienen seguridad por filas (RLS)', rls.length === 3 && rls.every(r => r.relrowsecurity));

  console.log('\n▶ Todo bien');
  await db.query(`update public.vigilante_config set telegram_token = 'TOKEN123' where id = 1`);
  await revisar();                                                     // primera vuelta: solo lanza la petición
  check('la primera vuelta lanza la petición a /api/salud', (await q(`select url from net.solicitudes where metodo='GET'`))[0]?.url === 'https://turnos-ganagana.onrender.com/api/salud');
  await responder(await ultimaGet(), 200, '{"ok":true,"general":"aviso","db":"ok","tv":"falla","cajas":"ok"}');
  await revisar();
  const rev1 = (await q('select * from public.vigilante_revisiones'))[0];
  check('respuesta 200: se guarda como OK con lo que reporta el turnero (general, db, tv, cajas)', rev1?.ok === true && rev1.http === 200 && rev1.general === 'aviso' && rev1.tv === 'falla', JSON.stringify(rev1));
  check('con todo bien no se envía ningún mensaje', (await mensajes()).length === 0);

  console.log('\n▶ Render se cae');
  await responder(await ultimaGet(), 503, 'Service Unavailable');
  await revisar();
  check('1 falla: todavía no avisa (evita falsas alarmas por un parpadeo)', (await mensajes()).length === 0 && (await estado()).fallas_seguidas === 1);
  await revisar();                                                     // la siguiente petición nunca respondió
  const m1 = await mensajes();
  check('2 fallas seguidas: avisa a TODOS los administradores vinculados por Telegram', m1.length === 2 && m1.every(m => m.url === 'https://api.telegram.org/botTOKEN123/sendMessage') &&
    m1.map(m => m.cuerpo.chat_id).sort().join(',') === '555,777', JSON.stringify(m1.map(m => m.cuerpo.chat_id)));
  check('el aviso dice qué pasó y qué hacer', /NO RESPONDE/.test(m1[0].cuerpo.text) && /Manual Deploy/.test(m1[0].cuerpo.text) && /github\.io/.test(m1[0].cuerpo.text), m1[0].cuerpo.text);
  check('queda un incidente abierto y el estado en "caido"', (await estado()).estado === 'caido' && (await q('select count(*)::int n from public.vigilante_incidentes where fin is null'))[0].n === 1);
  await responder(await ultimaGet(), null, '', 'timeout');
  await revisar();
  check('mientras sigue caído no repite el aviso', (await mensajes()).length === 2);

  console.log('\n▶ Render vuelve');
  await responder(await ultimaGet(), 200, '{"ok":true,"general":"ok"}');
  await revisar();
  const m2 = await mensajes();
  check('avisa que volvió y cuánto duró', m2.length === 4 && /volvió a responder/.test(m2[3].cuerpo.text) && /min/.test(m2[3].cuerpo.text), m2.slice(2).map(m => m.cuerpo.text).join(' | '));
  check('el incidente se cierra y el estado vuelve a "ok"', (await estado()).estado === 'ok' && (await q('select count(*)::int n from public.vigilante_incidentes where fin is not null'))[0].n === 1);
  const fr = (await q('select * from public.vigilante_franjas'));
  check('la vista de 24 h cuenta revisiones y caídas', fr.length >= 1 && fr.reduce((a, f) => a + f.caidas, 0) === 3, JSON.stringify(fr));

  console.log('\n▶ Seguridad');
  await db.exec('set role anon');
  let leeConfig = 'leyó';
  try { await db.query('select telegram_token from public.vigilante_config'); } catch { leeConfig = 'bloqueado'; }
  check('el público (anon) NO puede leer la configuración ni el token', leeConfig === 'bloqueado');
  let ejecuta = 'ejecutó';
  try { await db.query('select public.vigilante_revisar()'); } catch { ejecuta = 'bloqueado'; }
  check('el público NO puede ejecutar el vigilante ni mandar mensajes', ejecuta === 'bloqueado');
  let lee = 0;
  try { lee = (await db.query('select count(*)::int n from public.vigilante_revisiones')).rows[0].n; } catch { lee = -1; }
  check('el público SÍ puede leer el historial (para la página de estado)', lee > 0, String(lee));
  await db.exec('reset role');

  console.log('\n▶ Sin token');
  await db.query(`update public.vigilante_config set telegram_token = '' where id = 1`);
  const antes = (await mensajes()).length;
  await responder(await ultimaGet(), 500, ''); await revisar(); await revisar();
  check('sin token sigue vigilando pero no intenta enviar mensajes', (await mensajes()).length === antes && (await estado()).estado === 'caido');

  await db.close();
  console.log(`\n══════════════════════════════════════`);
  console.log(` Vigilante externo: ${ok} correctas, ${fail} fallidas`);
  if (fail) console.log(' Fallaron:\n  - ' + fallos.join('\n  - '));
  console.log(`══════════════════════════════════════`);
  process.exit(fail ? 1 : 0);
}
main().catch(e => { console.error('Error en las pruebas:', e.message); process.exit(1); });
