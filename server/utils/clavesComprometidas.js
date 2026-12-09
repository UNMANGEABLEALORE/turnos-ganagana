/**
 * utils/clavesComprometidas.js — Contraseñas que quedaron PUBLICADAS (en el repositorio, en el chat…) y ya no sirven.
 *
 * Solo se guarda la huella SHA-256 de cada una, nunca el texto. Se usa para:
 *  - Login: si alguien entra con una de estas, se rechaza y la cuenta se bloquea (se recupera con Google,
 *    Telegram o "Restablecer clave" de otro principal). Funciona aunque la contraseña esté guardada con cualquier cifrado.
 *  - Contraseña nueva: no deja volver a usarlas.
 *
 * Para agregar otra: node -e "console.log(require('crypto').createHash('sha256').update('LA_CLAVE').digest('hex'))"
 */
const crypto = require('crypto');

const HUELLAS = new Set([
  '9824bd512041ba56e30fbb6c59e4e6791bf822172bde0b2619c358c94b21a1ab'   // la del antiguo super administrador fijo (v2.5 y anteriores)
]);
// Solo en pruebas (nunca en producción): permite simular una contraseña publicada sin escribir la real en las pruebas
if (process.env.NODE_ENV !== 'production' && process.env.CLAVES_COMPROMETIDAS_PRUEBA) {
  for (const c of process.env.CLAVES_COMPROMETIDAS_PRUEBA.split(',')) HUELLAS.add(crypto.createHash('sha256').update(c).digest('hex'));
}

const esComprometida = clave => typeof clave === 'string' && HUELLAS.has(crypto.createHash('sha256').update(clave).digest('hex'));

module.exports = { esComprometida };
