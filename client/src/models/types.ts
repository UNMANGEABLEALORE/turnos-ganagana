/** Tipos compartidos del frontend (reflejan lo que envía el servidor). */

export type NumeroCaja = 1 | 2 | 3 | 4;
export type EstadoCaja = 'activa' | 'inactiva';

export interface TurnoLlamado { turno: number; caja: number; }
export interface InfoCaja { turno: number; llamado_en: string; }

export interface EstadoSistema {
  contador: number;
  cajas: Record<number, InfoCaja | null>;
  cajasEstado: Record<number, EstadoCaja>;
  ultimos: TurnoLlamado[];
  /** Turnos llamados hoy (día de Colombia) en total y por caja. La numeración A/B/C no se reinicia. */
  turnosHoy?: number;
  hoyPorCaja?: Record<number, number>;
  /** Cajas con una ayuda abierta (sin el mensaje, que solo ve el administrador). Si `bloquea`, la caja está detenida. */
  novedades?: Record<number, NovedadResumen>;
}

export type PeriodoReporte = 'dia' | 'mes' | 'anio';
/** Respuesta de GET /api/reportes (dashboard). */
export interface Reporte {
  ok: boolean; periodo: PeriodoReporte; fecha: string; etiqueta: string; fuente: 'postgres' | 'archivo'; diasGuardados: number; generadoEn: string;
  resumen: {
    turnos: number; anterior: number; variacion: number | null; promedioDiario: number; diasConTurnos: number;
    horaPico: { hora: number; n: number } | null; cajaTop: { caja: number; turnos: number } | null;
    minutosEntreLlamados: number | null; novedades: number; novedadesAbiertas: number; resolucionMin: number | null;
  };
  serie: { etiquetas: string[]; actual: number[]; anterior: number[] };
  porHora: number[]; porDiaSemana: number[];
  porCaja: { caja: number; turnos: number; minutosEntreLlamados: number | null; novedades: number }[];
  novedades: { porEstado: Record<string, number>; porTipo: { tipo: string; n: number }[] };
}

export type EstadoNovedad = 'pendiente' | 'en_revision' | 'solucionado' | 'liberado';
export interface NovedadResumen {
  id: number; turno: number | null; estado: EstadoNovedad;
  bloquea?: boolean; categoria?: string; atendidaNombre?: string;
}
/** Ayuda completa (panel administrativo). En el código se sigue llamando "novedad" para no perder el historial. */
export interface Novedad {
  id: number; turno: number | null; turnoId: number | null; caja: number; descripcion: string; estado: EstadoNovedad;
  creadoEn: string; actualizadoEn: string; solucion: string; revisadoPor: string;
  resueltoEn: string | null; resueltoPor: string; resueltoNombre: string;
  categoria: string; bloquea: boolean;
  atendidaPor: string; atendidaNombre: string; atendidaEn: string | null;
  glpiTicket: string; glpiEstado: '' | 'pendiente' | 'creado' | 'error'; asesora?: string;
}
/** Categoría de ayuda que la asesora puede elegir (la define el administrador). */
export interface CategoriaAyuda { id: string; nombre: string; bloquea: boolean; exigeTexto: boolean; }

export interface ConfigSistema {
  asesorasObligatorio?: boolean;   // las cajas piden cédula y clave
  servicio?: { activo: boolean; inicio: string; fin: string; abierto: boolean };   // horario de servicio
  mantenimiento?: { activo: boolean; estimadoMin?: number; mensaje?: string; transcurridoMs?: number; unidadMs?: number };   // modo actualización ("parche")
  establecimiento: string;
  sonido?: string;     // sonido de aviso al llamar un turno (ver controllers/sonidos.ts)
  volumen: number;     // 0..1
  silencio: boolean;
  numCajas?: number;          // cuántas cajas hay (el administrador puede agregar)
  reinicioDiario?: boolean;   // el contador vuelve a A00 cada mañana
  horaReinicio?: string;      // "HH:MM", hora de Colombia
  ayudaCategorias?: CategoriaAyuda[];   // categorías del botón "Pedir ayuda"
}

export interface EstadoServidor {
  encendidoDesde: string;
  segundosEncendido: number;
  enRender: boolean;
  direccion: string;
  numCajas?: number;
  turnosPermanentes: boolean;   // true = turnos y contador guardados en la base de datos (sobreviven a reinicios)
  almacenamiento: string;       // dónde están los administradores
  reinicioDiario: boolean;
  horaReinicio: string;
  ultimoReinicio: string | null;
  horaColombia: string;
}

export interface PresenciaItem { conectada: boolean; falla: boolean; detalle: string; }
export interface Presencia {
  cajas: Record<number, PresenciaItem>;
  pantalla: PresenciaItem;
  admin: { conectada: boolean };
}

export interface RegistroHistorial { id: number; turno: number; caja: number; llamado_en: string; }

export interface Administrador {
  id: number;
  usuario: string;
  nombre: string;
  rol: string;
  avatar: string;
  saludo: string;
  principal: boolean;
  emails: string[];
  debeCambiar: boolean;
}

export interface ConfigAuth {
  /** Clave pública de Google reCAPTCHA v2 ('' si está desactivado). */
  captchaSitekey: string;
  /** true = claves de prueba de Google (tu PC y las pruebas). */
  captchaPrueba: boolean;
  /** false = captcha desactivado (producción sin RECAPTCHA_SITEKEY/RECAPTCHA_SECRET): se entra solo con usuario y contraseña. */
  captchaRequerido?: boolean;
  google: boolean;
}

/** Respuesta genérica de la API REST. */
export interface RespuestaApi<T = Record<string, unknown>> {
  ok: boolean;
  status: number;
  data: T & { error?: string; espera?: number };
}

/** Respuesta de los eventos Socket.IO con callback. */
export interface AckSocket { ok: boolean; error?: string; turno?: number; caja?: number; sesion?: boolean; cajaAsignada?: number; }
/** Asesora con sesión abierta (nunca trae la cédula completa). */
/** Asesora tal como la ve el administrador. */
export interface AsesoraAdmin { id: number; nombre: string; cedulaFin: string; estado: 'pendiente' | 'activa' | 'inactiva'; debeCambiar: boolean; claveSolicitada: string | null; cajaAsignada: number | null; aprobadaPor: string; ultimoIngreso: string | null; creadoEn: string | null; turnosHoy: number; caja: number | null; }
/** Estado del panel "Seguridad y horario". */
export interface SeguridadEstado { ok: boolean; asesorasObligatorio: boolean; forzadoPorEntorno: boolean; asesorasActivas: number; horario: { activo: boolean; inicio: string; fin: string; abierto: boolean }; ip: { activa: boolean; lista: string[] }; cierreSesiones: { activo: boolean; hora: string }; pantallasEsperadas: number; mantenimiento?: { activo: boolean; estimadoMin?: number; hasta?: number; por?: string }; tokenParche?: boolean; tuIp: string; diagnostico?: { forwardedFor: string; cfConnectingIp: string }; error?: string; }
export interface AsesoraSesion { id: number; nombre: string; cedulaFin: string; estado: string; debeCambiar: boolean; cajaAsignada: number | null; }

export interface FilaActividad { id: number; cuando: string; adminId: number | null; usuario: string; nombre: string; accion: string; detalle: string; ip: string; }
export interface ResumenActividad { usuario: string; nombre: string; acciones: number; ultima: string; }
