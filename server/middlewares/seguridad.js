/**
 * middlewares/seguridad.js — Cabeceras de seguridad, redirección a HTTPS y límite de intentos.
 */
const { esSeguro } = require('../utils/sesion');

// ── Cabeceras de seguridad (CSP, HSTS, etc.) ─────────────────────────────────
function cabeceras(req, res, next) {
  const csp = [
    "default-src 'self'",
    "script-src 'self' https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: https:",
    "connect-src 'self' ws: wss: https://www.google.com/recaptcha/",
    "frame-src https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/",
    "media-src 'self' data: blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'"
  ].join('; ');

  res.setHeader('Content-Security-Policy', csp);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.removeHeader('X-Powered-By');
  if (esSeguro(req)) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
}

// Redirige HTTP → HTTPS cuando hay proxy (producción)
function forzarHttps(req, res, next) {
  const trasProxy = !!req.headers['x-forwarded-proto'];
  if (process.env.NODE_ENV === 'production' && trasProxy && !esSeguro(req)) {
    return res.redirect(301, `https://${req.headers.host}${req.originalUrl}`);
  }
  next();
}

// ── Límite de intentos por IP ────────────────────────────────────────────────
// Cada "grupo" lleva su propia cuenta: fallar la recuperación de contraseña no bloquea el login, y al revés.
const grupos = new Map(); // grupo → Map(ip → { n, reinicia, hasta })

function limitador({ max = 5, ventanaMs = 60_000, bloqueoMs = 5 * 60_000, grupo = 'login' } = {}) {
  if (!grupos.has(grupo)) grupos.set(grupo, new Map());
  const intentos = grupos.get(grupo);
  return (req, res, next) => {
    const ip = req.ip || req.socket.remoteAddress;
    const ahora = Date.now();
    const r = intentos.get(ip);
    if (r && r.hasta > ahora) {
      const seg = Math.ceil((r.hasta - ahora) / 1000);
      return res.status(429).json({ ok: false, error: `Demasiados intentos. Espera ${seg}s.`, espera: seg });
    }
    res.locals.fallo = () => {
      const cur = intentos.get(ip);
      if (!cur || cur.reinicia < ahora) intentos.set(ip, { n: 1, reinicia: ahora + ventanaMs, hasta: 0 });
      else {
        cur.n += 1;
        if (cur.n >= max) { cur.hasta = ahora + bloqueoMs; cur.n = 0; }
      }
    };
    res.locals.exito = () => intentos.delete(ip);
    next();
  };
}

// ── Límite general de peticiones por IP (frena inundaciones y escaneos) ──────
const contadores = new Map(); // ip → { n, reinicia }

function limiteGeneral({ max = 600, ventanaMs = 60_000 } = {}) {
  return (req, res, next) => {
    const ip = req.ip || req.socket.remoteAddress;
    const ahora = Date.now();
    let c = contadores.get(ip);
    if (!c || c.reinicia < ahora) { c = { n: 0, reinicia: ahora + ventanaMs }; contadores.set(ip, c); }
    c.n += 1;
    if (c.n > max) {
      res.setHeader('Retry-After', Math.ceil((c.reinicia - ahora) / 1000));
      return res.status(429).json({ ok: false, error: 'Demasiadas solicitudes. Espera un momento.' });
    }
    next();
  };
}

// Limpieza periódica para que los mapas no crezcan sin fin
setInterval(() => {
  const ahora = Date.now();
  for (const [ip, c] of contadores) if (c.reinicia < ahora) contadores.delete(ip);
  for (const intentos of grupos.values())
    for (const [ip, r] of intentos) if ((r.reinicia || 0) < ahora && (r.hasta || 0) < ahora) intentos.delete(ip);
}, 5 * 60_000).unref();

module.exports = { cabeceras, forzarHttps, limitador, limiteGeneral };
