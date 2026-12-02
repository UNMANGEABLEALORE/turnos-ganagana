/**
 * services/captcha.service.js — Verificación de hCaptcha en el servidor.
 *
 * Claves reales: variables de entorno HCAPTCHA_SITEKEY y HCAPTCHA_SECRET (Render → Environment, o credenciales/.env).
 *
 * Reglas:
 *  - Con las DOS claves → modo real.
 *  - Sin claves y fuera de producción (tu PC, pruebas) → claves de PRUEBA públicas de hCaptcha (siempre aprueban).
 *  - Sin claves en PRODUCCIÓN → el CAPTCHA NO está disponible y el login se rechaza (503).
 *    Nunca se usan claves de prueba en producción: dejarían entrar a cualquier bot.
 */

// Claves de prueba oficiales y públicas de hCaptcha (https://docs.hcaptcha.com/#integration-testing-test-keys). Solo desarrollo.
const CLAVES_PRUEBA = {
  sitekey: '10000000-ffff-ffff-ffff-000000000001',
  secret:  '0x0000000000000000000000000000000000000000'
};

const EN_PRODUCCION = process.env.NODE_ENV === 'production';
const SITEKEY_REAL  = String(process.env.HCAPTCHA_SITEKEY || '').trim();
const SECRET_REAL   = String(process.env.HCAPTCHA_SECRET  || '').trim();

const CONFIGURADO = !!SITEKEY_REAL && !!SECRET_REAL;
const MODO_PRUEBA = !CONFIGURADO && !EN_PRODUCCION;
const DISPONIBLE  = CONFIGURADO || MODO_PRUEBA;

const SITEKEY = CONFIGURADO ? SITEKEY_REAL : (MODO_PRUEBA ? CLAVES_PRUEBA.sitekey : '');
const SECRET  = CONFIGURADO ? SECRET_REAL  : (MODO_PRUEBA ? CLAVES_PRUEBA.secret  : '');

// Avisos al arrancar (sin mostrar nunca las claves)
if (!!SITEKEY_REAL !== !!SECRET_REAL) {
  console.warn(`⚠️  hCaptcha: falta ${SITEKEY_REAL ? 'HCAPTCHA_SECRET' : 'HCAPTCHA_SITEKEY'}. Se necesitan las dos claves.`);
}
if (!CONFIGURADO && EN_PRODUCCION) {
  console.error('❌ hCaptcha NO configurado en producción: el login de administradores quedará bloqueado hasta definir HCAPTCHA_SITEKEY y HCAPTCHA_SECRET.');
}

async function verificar(token, ip) {
  if (!DISPONIBLE || !token || typeof token !== 'string') return false;
  try {
    const r = await fetch('https://api.hcaptcha.com/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ secret: SECRET, response: token, sitekey: SITEKEY, remoteip: ip || '' })
    });
    const j = await r.json();
    return j.success === true;
  } catch (e) {
    console.error('Error verificando CAPTCHA:', e.message);
    return false;
  }
}

module.exports = { SITEKEY, MODO_PRUEBA, DISPONIBLE, verificar };
