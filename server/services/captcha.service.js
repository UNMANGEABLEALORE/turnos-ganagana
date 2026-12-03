/**
 * services/captcha.service.js — Verificación de hCaptcha en el servidor.
 *
 * Claves reales: variables de entorno HCAPTCHA_SITEKEY y HCAPTCHA_SECRET (Render → Environment, o credenciales/.env).
 *
 * Reglas:
 *  - Con las DOS claves → captcha REAL (obligatorio para entrar).
 *  - Sin claves y fuera de producción (tu PC, pruebas) → claves de PRUEBA públicas de hCaptcha (siempre aprueban).
 *  - Sin claves en PRODUCCIÓN → captcha DESACTIVADO (decisión del dueño, para poder entrar ya).
 *    El acceso queda protegido por la contraseña cifrada y el bloqueo tras varios intentos fallidos.
 *    En cuanto se definan las dos claves en Render, el captcha se activa solo (no hay que tocar código).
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
const REQUERIDO   = CONFIGURADO || MODO_PRUEBA;      // false = captcha desactivado (producción sin claves)
const DISPONIBLE  = true;                            // el login ya nunca queda bloqueado por falta de claves

const SITEKEY = CONFIGURADO ? SITEKEY_REAL : (MODO_PRUEBA ? CLAVES_PRUEBA.sitekey : '');
const SECRET  = CONFIGURADO ? SECRET_REAL  : (MODO_PRUEBA ? CLAVES_PRUEBA.secret  : '');

// Avisos al arrancar (sin mostrar nunca las claves)
if (!!SITEKEY_REAL !== !!SECRET_REAL) {
  console.warn(`⚠️  hCaptcha: falta ${SITEKEY_REAL ? 'HCAPTCHA_SECRET' : 'HCAPTCHA_SITEKEY'}. Se necesitan las dos claves.`);
}
if (!REQUERIDO) {
  console.warn('⚠️  hCaptcha DESACTIVADO en producción (no hay HCAPTCHA_SITEKEY / HCAPTCHA_SECRET). Se entra solo con usuario y contraseña.');
}

/** true si el token es válido o si el captcha está desactivado. */
async function verificar(token, ip) {
  if (!REQUERIDO) return true;
  if (!token || typeof token !== 'string') return false;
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

module.exports = { SITEKEY, MODO_PRUEBA, DISPONIBLE, REQUERIDO, verificar };
