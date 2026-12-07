/**
 * services/captcha.service.js — Verificación de Google reCAPTCHA v2 ("No soy un robot") en el servidor.
 *
 * Claves reales: variables de entorno RECAPTCHA_SITEKEY y RECAPTCHA_SECRET (Render → Environment Group, o credenciales/.env).
 * Se crean gratis en https://www.google.com/recaptcha/admin (tipo "reCAPTCHA v2 → Casilla No soy un robot").
 *
 * Reglas:
 *  - Con las DOS claves → captcha REAL (obligatorio para entrar y para recuperar la contraseña).
 *  - Sin claves y fuera de producción (tu PC, pruebas) → claves de PRUEBA públicas de Google (siempre aprueban).
 *  - Sin claves en PRODUCCIÓN → captcha DESACTIVADO (decisión del dueño, para poder entrar ya).
 *    El acceso queda protegido por la contraseña cifrada y el bloqueo tras varios intentos fallidos.
 *    En cuanto se definan las dos claves en Render, el captcha se activa solo (no hay que tocar código).
 */

// Claves de prueba oficiales y públicas de Google (https://developers.google.com/recaptcha/docs/faq). Solo desarrollo.
const CLAVES_PRUEBA = {
  sitekey: '6LeIxAcTAAAAAJcZVRqyHh71UMIEGNQ_MXjiZKhI',
  secret:  '6LeIxAcTAAAAAGG-vFI1TnRWxMZNFuojJ4WifJWe'
};
const URL_VERIFICAR = 'https://www.google.com/recaptcha/api/siteverify';

const EN_PRODUCCION = process.env.NODE_ENV === 'production';
// .trim(): al pegar en Render a veces se cuela un espacio o un salto de línea
const SITEKEY_REAL  = String(process.env.RECAPTCHA_SITEKEY || '').trim();
const SECRET_REAL   = String(process.env.RECAPTCHA_SECRET  || '').trim();

const CONFIGURADO = !!SITEKEY_REAL && !!SECRET_REAL;
const MODO_PRUEBA = !CONFIGURADO && !EN_PRODUCCION;
const REQUERIDO   = CONFIGURADO || MODO_PRUEBA;      // false = captcha desactivado (producción sin claves)

const SITEKEY = CONFIGURADO ? SITEKEY_REAL : (MODO_PRUEBA ? CLAVES_PRUEBA.sitekey : '');
const SECRET  = CONFIGURADO ? SECRET_REAL  : (MODO_PRUEBA ? CLAVES_PRUEBA.secret  : '');

// Avisos al arrancar (sin mostrar nunca las claves)
if (!!SITEKEY_REAL !== !!SECRET_REAL) {
  console.warn(`⚠️  reCAPTCHA: falta ${SITEKEY_REAL ? 'RECAPTCHA_SECRET' : 'RECAPTCHA_SITEKEY'}. Se necesitan las dos claves.`);
}
if (!REQUERIDO) {
  console.warn('⚠️  reCAPTCHA DESACTIVADO en producción (no hay RECAPTCHA_SITEKEY / RECAPTCHA_SECRET). Se entra solo con usuario y contraseña.');
}

/** true si el token es válido (o si el captcha está desactivado). Nunca lanza error. */
async function verificar(token, ip) {
  if (!REQUERIDO) return true;
  if (!token || typeof token !== 'string' || token.length > 4000) return false;
  try {
    const r = await fetch(URL_VERIFICAR, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ secret: SECRET, response: token, remoteip: ip || '' }),
      signal: AbortSignal.timeout(10_000)
    });
    const j = await r.json();
    return j.success === true;
  } catch (e) {
    console.error('Error verificando reCAPTCHA:', e.message);
    return false;
  }
}

module.exports = { SITEKEY, MODO_PRUEBA, REQUERIDO, verificar };
