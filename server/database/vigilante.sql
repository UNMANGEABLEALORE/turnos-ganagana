-- ════════════════════════════════════════════════════════════════════════════
--  VIGILANTE EXTERNO DEL TURNERO (corre en Supabase, fuera de Render)
--
--  Cada 10 segundos pide https://turnos-ganagana.onrender.com/api/salud.
--  Si falla 2 veces seguidas (≈ 20–30 s) avisa por Telegram a los administradores
--  vinculados; cuando vuelve, avisa que se recuperó y cuánto duró la caída.
--  Guarda el historial para la página de estado pública (GitHub Pages).
--
--  CÓMO INSTALARLO (una sola vez):
--   1. Supabase → tu proyecto → SQL Editor → New query.
--   2. Pega TODO este archivo y pulsa RUN.
--   3. Ejecuta el PASO FINAL (abajo del todo) poniendo tu token de Telegram.
--  Se puede volver a ejecutar sin problema (no borra datos).
-- ════════════════════════════════════════════════════════════════════════════

-- 1) Extensiones: pg_cron (tareas programadas) y pg_net (pedir páginas web desde la base de datos)
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- 2) Configuración (privada: nadie de afuera puede leerla; guarda el token de Telegram)
create table if not exists public.vigilante_config (
  id               integer primary key default 1 check (id = 1),
  url              text        not null default 'https://turnos-ganagana.onrender.com/api/salud',
  pagina_estado    text        not null default 'https://unmangeablealore.github.io/turnos-ganagana/',
  telegram_token   text        not null default '',
  ultima_solicitud bigint,
  solicitada_en    timestamptz,
  fallas_seguidas  integer     not null default 0,
  estado           text        not null default 'desconocido',   -- ok | caido | desconocido
  caido_desde      timestamptz
);
insert into public.vigilante_config (id) values (1) on conflict (id) do nothing;
alter table public.vigilante_config enable row level security;
revoke all on public.vigilante_config from anon, authenticated;

-- 3) Historial de revisiones (público de solo lectura: lo muestra la página de estado; no tiene nada secreto)
create table if not exists public.vigilante_revisiones (
  id      bigserial   primary key,
  cuando  timestamptz not null default now(),
  ok      boolean     not null,
  http    integer,
  ms      integer,
  general text,       -- estado interno que reporta el turnero: ok | aviso | falla
  db      text,
  tv      text,
  cajas   text,
  error   text
);
create index if not exists idx_vigilante_rev_cuando on public.vigilante_revisiones (cuando desc);
alter table public.vigilante_revisiones enable row level security;
drop policy if exists "lectura publica" on public.vigilante_revisiones;
create policy "lectura publica" on public.vigilante_revisiones for select to anon, authenticated using (true);
grant select on public.vigilante_revisiones to anon, authenticated;

-- 4) Incidentes (caídas): inicio, fin y motivo (público de solo lectura)
create table if not exists public.vigilante_incidentes (
  id      bigserial   primary key,
  inicio  timestamptz not null default now(),
  fin     timestamptz,
  motivo  text        not null default ''
);
alter table public.vigilante_incidentes enable row level security;
drop policy if exists "lectura publica" on public.vigilante_incidentes;
create policy "lectura publica" on public.vigilante_incidentes for select to anon, authenticated using (true);
grant select on public.vigilante_incidentes to anon, authenticated;

-- 5) Resumen de las últimas 24 h en franjas de 10 minutos (para la línea de tiempo)
create or replace view public.vigilante_franjas with (security_invoker = true) as
  select to_timestamp(floor(extract(epoch from cuando) / 600) * 600) as franja,
         count(*)::int                                   as revisiones,
         count(*) filter (where not ok)::int             as caidas,
         count(*) filter (where ok and general <> 'ok')::int as avisos
    from public.vigilante_revisiones
   where cuando > now() - interval '24 hours'
   group by 1
   order by 1;
grant select on public.vigilante_franjas to anon, authenticated;

-- 6) Enviar un mensaje de Telegram a todos los administradores vinculados (tabla del turnero)
create or replace function public.vigilante_telegram(mensaje text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare c record; d record;
begin
  select telegram_token into c from public.vigilante_config where id = 1;
  if c.telegram_token is null or c.telegram_token = '' or c.telegram_token like 'PEGA%' then return; end if;
  if to_regclass('public.telegram_destinos') is null then return; end if;
  for d in execute 'select chat_id from public.telegram_destinos' loop
    perform net.http_post(
      url     := 'https://api.telegram.org/bot' || c.telegram_token || '/sendMessage',
      body    := jsonb_build_object('chat_id', d.chat_id, 'text', mensaje, 'parse_mode', 'HTML', 'disable_web_page_preview', true),
      headers := '{"Content-Type": "application/json"}'::jsonb
    );
  end loop;
end $$;

-- 7) La revisión: mira la respuesta anterior, decide si está caído, avisa y lanza la siguiente
create or replace function public.vigilante_revisar()
returns void language plpgsql security definer set search_path = public, extensions as $$
declare
  c record; r record;
  ok boolean := null; err text := null; ms integer := null; cuerpo jsonb := null; minutos integer;
begin
  select * into c from public.vigilante_config where id = 1 for update;
  if not found then return; end if;

  if c.ultima_solicitud is not null then
    select * into r from net._http_response where id = c.ultima_solicitud;
    if not found then
      ok := false; err := 'sin respuesta (más de 8 s)';
    elsif r.timed_out then
      ok := false; err := 'no respondió a tiempo';
    elsif r.status_code is distinct from 200 then
      ok := false; err := 'respondió ' || coalesce(r.status_code::text, 'error') || coalesce(': ' || left(r.error_msg, 120), '');
    else
      ok := true;
      begin cuerpo := r.content::jsonb; exception when others then cuerpo := null; end;
    end if;
    if r.created is not null and c.solicitada_en is not null then
      ms := greatest(0, round(extract(epoch from (r.created - c.solicitada_en)) * 1000))::int;
    end if;

    insert into public.vigilante_revisiones (ok, http, ms, general, db, tv, cajas, error)
    values (ok, r.status_code, ms, cuerpo->>'general', cuerpo->>'db', cuerpo->>'tv', cuerpo->>'cajas', err);

    if ok then
      if c.estado = 'caido' then
        minutos := greatest(1, round(extract(epoch from (now() - c.caido_desde)) / 60))::int;
        update public.vigilante_incidentes set fin = now() where fin is null;
        perform public.vigilante_telegram('✅ <b>El turnero volvió a responder</b>' || chr(10) ||
          'Estuvo sin responder unos ' || minutos || ' min.' || chr(10) || '🔎 ' || c.pagina_estado);
      end if;
      update public.vigilante_config set fallas_seguidas = 0, estado = 'ok', caido_desde = null where id = 1;
    else
      update public.vigilante_config set fallas_seguidas = fallas_seguidas + 1 where id = 1;
      if c.fallas_seguidas + 1 >= 2 and c.estado <> 'caido' then
        update public.vigilante_config set estado = 'caido', caido_desde = now() where id = 1;
        insert into public.vigilante_incidentes (motivo) values (coalesce(err, 'sin respuesta'));
        perform public.vigilante_telegram('🚨 <b>EL TURNERO NO RESPONDE</b>' || chr(10) ||
          'Render no contesta (' || coalesce(err, 'sin respuesta') || ').' || chr(10) || chr(10) ||
          '👉 1. Abre dashboard.render.com → turnos-ganagana → Logs.' || chr(10) ||
          '👉 2. Si dice Failed o no arranca: Manual Deploy → Deploy latest commit.' || chr(10) ||
          '👉 3. Guía completa: README, sección "Guía de emergencia".' || chr(10) ||
          '🔎 ' || c.pagina_estado);
      end if;
    end if;
  end if;

  -- Siguiente revisión (la respuesta se mira en la próxima vuelta)
  update public.vigilante_config
     set ultima_solicitud = net.http_get(url := c.url, timeout_milliseconds := 8000), solicitada_en = now()
   where id = 1;

  -- Limpieza: solo 3 días de historial
  delete from public.vigilante_revisiones where cuando < now() - interval '3 days';
end $$;

-- Nadie de afuera puede ejecutar estas funciones (solo pg_cron, como dueño de la base)
revoke all on function public.vigilante_revisar() from public, anon, authenticated;
revoke all on function public.vigilante_telegram(text) from public, anon, authenticated;

-- 8) Programar: cada 10 segundos, y limpiar el registro de pg_cron cada día
select cron.unschedule(jobid) from cron.job where jobname in ('vigilante-turnero', 'vigilante-limpieza');
select cron.schedule('vigilante-turnero', '10 seconds', 'select public.vigilante_revisar()');
select cron.schedule('vigilante-limpieza', '15 4 * * *', $$delete from cron.job_run_details where end_time < now() - interval '1 day'$$);

-- ════════════════════════════════════════════════════════════════════════════
--  PASO FINAL (ejecútalo aparte, cambiando el texto por el token de @BotFather — el mismo de Render):
--
--    update public.vigilante_config set telegram_token = 'PEGA_AQUI_EL_TOKEN' where id = 1;
--
--  Probar el aviso:   select public.vigilante_telegram('🧪 Prueba del vigilante externo');
--  Ver si funciona:   select * from public.vigilante_revisiones order by cuando desc limit 10;
--  Apagarlo:          select cron.unschedule('vigilante-turnero');
-- ════════════════════════════════════════════════════════════════════════════
