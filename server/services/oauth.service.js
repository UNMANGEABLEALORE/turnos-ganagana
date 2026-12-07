/**
 * services/oauth.service.js — Inicio de sesión con Google (OAuth 2.0 / OpenID Connect).
 *
 * Solo entra quien tenga su correo de Google VINCULADO a un administrador ("Mi cuenta" o al crearlo).
 * Variables (Environment Group de Render): GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET.
 * Sin ellas el botón de Google aparece deshabilitado y todo lo demás funciona igual.
 */
const { esSeguro } = require('../utils/sesion');
const adminModel = require('../models/administrador.model');

// Solo para PRUEBAS (nunca en producción): un Google simulado en vez del real
const GOOGLE_PRUEBA = process.env.NODE_ENV !== 'production' && process.env.GOOGLE_API_PRUEBA
  ? String(process.env.GOOGLE_API_PRUEBA).replace(/\/+$/, '') : '';

const PROVEEDORES = {
  google: {
    // .trim(): al pegar en Render a veces se cuela un espacio o un salto de línea y Google responde invalid_client
    id: String(process.env.GOOGLE_CLIENT_ID || '').trim(), secret: String(process.env.GOOGLE_CLIENT_SECRET || '').trim(),
    auth: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: GOOGLE_PRUEBA ? `${GOOGLE_PRUEBA}/token` : 'https://oauth2.googleapis.com/token',
    userinfo: GOOGLE_PRUEBA ? `${GOOGLE_PRUEBA}/userinfo` : 'https://openidconnect.googleapis.com/v1/userinfo',
    scope: 'openid email profile'
  }
};

/** Devuelve el proveedor solo si existe de verdad (evita nombres como "constructor" o "__proto__"). */
const proveedor = nombre => (Object.hasOwn(PROVEEDORES, nombre) ? PROVEEDORES[nombre] : null);
const configurado = p => !!(p && p.id && p.secret);

function baseUrl(req) {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/$/, '');
  const proto = esSeguro(req) ? 'https' : 'http';
  return `${proto}://${req.headers['x-forwarded-host'] || req.headers.host}`;
}
const urlCallback = (req, nombre) => `${baseUrl(req)}/api/auth/oauth/${nombre}/callback`;

/** Cambia el "code" por un token de acceso (o null). */
async function canjearCodigo(req, nombre, code) {
  const p = proveedor(nombre);
  const tr = await fetch(p.token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({
      client_id: p.id, client_secret: p.secret, code: String(code),
      redirect_uri: urlCallback(req, nombre), grant_type: 'authorization_code'
    }),
    signal: AbortSignal.timeout(10_000)
  });
  const t = await tr.json();
  return t.access_token || null;
}

/** Lee de Google SOLO el correo, y únicamente si Google lo marca como verificado. */
async function perfil(nombre, token) {
  const r = await fetch(proveedor(nombre).userinfo, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(10_000)
  });
  const u = await r.json();
  return { email: u.email_verified ? String(u.email || '').trim().toLowerCase() : '' };
}

/** Busca el administrador vinculado a ese correo (o null). */
function buscarAdmin(_nombre, p) {
  if (!p || !p.email) return null;
  return adminModel.listar().find(a => (a.emails || []).some(e => e.toLowerCase() === p.email)) || null;
}

module.exports = { PROVEEDORES, proveedor, configurado, urlCallback, canjearCodigo, perfil, buscarAdmin };
