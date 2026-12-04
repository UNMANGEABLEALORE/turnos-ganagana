/**
 * services/vigilanteExterno.service.js — Instala solo el vigilante externo en Supabase.
 *
 * Al arrancar, ejecuta server/database/vigilante.sql (se puede repetir sin borrar datos) y guarda en Supabase
 * el mismo TELEGRAM_BOT_TOKEN que tiene Render. Así nadie tiene que entrar al SQL Editor.
 * La primera vez que queda con token, manda un mensaje de prueba a Telegram.
 *
 * Si algo falla (por ejemplo, la base no permite pg_cron), solo lo anota en el log: el turnero sigue normal.
 * Apagarlo: variable VIGILANTE_EXTERNO=no.
 */
const fs = require('fs');
const path = require('path');
const db = require('../config/postgres');

async function instalar() {
  const url = process.env.DATABASE_URL || '';
  if (!db.conectado() || url.startsWith('pglite:') || /^(no|false|0)$/i.test(process.env.VIGILANTE_EXTERNO || '')) {
    return { instalado: false, motivo: 'no aplica' };
  }
  try {
    const sql = fs.readFileSync(path.join(__dirname, '..', 'database', 'vigilante.sql'), 'utf8');
    await db.consulta(sql);   // varias sentencias sin parámetros: pg las ejecuta en orden

    const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
    let prueba = false;
    if (token) {
      const antes = await db.consulta('select telegram_token from public.vigilante_config where id = 1');
      const tenia = antes.rows[0]?.telegram_token || '';
      if (tenia !== token) {
        await db.consulta('update public.vigilante_config set telegram_token = $1 where id = 1', [token]);
        if (!tenia || tenia.startsWith('PEGA')) {
          await db.consulta("select public.vigilante_telegram($1)",
            ['🛰️ <b>Vigilante externo instalado</b>\nSupabase revisa el turnero cada 10 s y te avisa aquí si Render se cae.']);
          prueba = true;
        }
      }
    }
    console.log(`🛰️  Vigilante externo listo en Supabase (cada 10 s${token ? '' : ', SIN token de Telegram'}).`);
    return { instalado: true, conToken: !!token, prueba };
  } catch (e) {
    console.error('⚠️  No se pudo instalar el vigilante externo en Supabase:', e.message);
    return { instalado: false, motivo: e.message };
  }
}

module.exports = { instalar };
