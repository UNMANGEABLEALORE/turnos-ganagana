/**
 * models/respaldo.model.js — Copia de seguridad descargable (JSON) de los datos del turnero.
 * El plan gratis de Supabase no guarda respaldos: esta copia es la que protege los datos.
 * NO incluye claves, huellas de cédula, sesiones, tokens ni la clave de firma: solo datos de operación.
 */
const store = require('./store');
const db = require('../config/postgres');
const SECRETO = /secret|token|hash|clave|password/i;
const sinSecretos = o => JSON.parse(JSON.stringify(o ?? {}, (k, v) => (SECRETO.test(k) ? undefined : v)));
async function generar() {
  const asesoraModel = require('./asesora.model'), adminModel = require('./administrador.model');
  const base = {
    app: 'turnero-ganagana', version: require('../package.json').version, generadoEn: new Date().toISOString(),
    nota: 'Copia de datos de operación. No incluye claves, huellas de cédula, sesiones ni tokens: las asesoras tendrían que volver a registrarse si se perdiera la base.'
  };
  if (db.conectado()) {
    const q = async sql => (await db.consulta(sql)).rows;
    return {
      ...base, origen: 'postgres', configuracion: sinSecretos(store.datos.config),
      tablas: {
        turnos: await q('SELECT * FROM turnos ORDER BY id'),
        novedades: await q('SELECT * FROM novedades ORDER BY id'),
        actividad: await q('SELECT * FROM actividad ORDER BY id DESC LIMIT 20000'),
        asesoras: await q('SELECT id, nombre, cedula_fin, estado, aprobada_por, ultimo_ingreso, creado_en FROM asesoras ORDER BY id'),
        administradores: await q('SELECT id, usuario, nombre, rol, principal, email FROM administradores ORDER BY id')
      }
    };
  }
  return {
    ...base, origen: 'archivo', configuracion: sinSecretos(store.datos.config),
    tablas: {
      turnos: sinSecretos(store.datos.historial || []), novedades: sinSecretos(store.datos.novedades || []), actividad: sinSecretos(store.datos.actividad || []),
      asesoras: asesoraModel.listar().map(asesoraModel.publico), administradores: adminModel.listar().map(adminModel.publico)
    }
  };
}
module.exports = { generar };
