/**
 * Sonidos de aviso al llamar un turno (generados con Web Audio: no hay archivos que descargar ni que fallen).
 * El administrador elige uno en el panel (Configuración general → Sonido al llamar un turno) y la TV usa ese.
 * Todos pasan por un compresor: suenan fuerte en el parlante de la TV sin distorsionar.
 */
export type SonidoId = 'dingdong' | 'tres-tonos' | 'campana' | 'marimba' | 'clasico' | 'ninguno';
export const SONIDOS: { id: SonidoId; nombre: string; detalle: string }[] = [
  { id: 'dingdong', nombre: 'Ding-dong', detalle: 'Dos notas, como en bancos y aeropuertos (recomendado)' },
  { id: 'tres-tonos', nombre: 'Aviso de tres tonos', detalle: 'Tres notas que suben, como un anuncio por altavoz' },
  { id: 'campana', nombre: 'Campana suave', detalle: 'Una sola campanada larga y tranquila' },
  { id: 'marimba', nombre: 'Marimba', detalle: 'Dos notas cortas y alegres' },
  { id: 'clasico', nombre: 'Campanilla anterior', detalle: 'El sonido que tenía antes el turnero' },
  { id: 'ninguno', nombre: 'Sin sonido', detalle: 'Solo la voz' }
];
interface Nota { f: number; t: number; dur: number; vol?: number; parciales?: [number, number][]; tipo?: OscillatorType }
// Campana: frecuencia base más parciales (múltiplo, volumen relativo) que le dan el timbre metálico
const CAMPANA: [number, number][] = [[1, 1], [2, 0.32], [3, 0.12], [4.2, 0.06]];
const MADERA: [number, number][] = [[1, 1], [4, 0.18]];
const RECETAS: Record<Exclude<SonidoId, 'ninguno'>, Nota[]> = {
  dingdong: [{ f: 659.25, t: 0, dur: 1.3, parciales: CAMPANA }, { f: 523.25, t: 0.55, dur: 1.6, parciales: CAMPANA }],
  'tres-tonos': [{ f: 523.25, t: 0, dur: 0.9, parciales: CAMPANA }, { f: 659.25, t: 0.32, dur: 0.9, parciales: CAMPANA }, { f: 783.99, t: 0.64, dur: 1.4, parciales: CAMPANA }],
  campana: [{ f: 880, t: 0, dur: 2.4, parciales: [[1, 1], [2.4, 0.35], [3.0, 0.18], [5.4, 0.06]] }],
  marimba: [{ f: 783.99, t: 0, dur: 0.45, parciales: MADERA }, { f: 1046.5, t: 0.16, dur: 0.6, parciales: MADERA }],
  clasico: [880, 1100, 1320].map((f, i) => ({ f, t: i * 0.22, dur: 0.7, parciales: [[1, 0.9], [2, 0.9]] as [number, number][], tipo: 'triangle' as OscillatorType }))
};
/** Duración del sonido en milisegundos (la voz espera a que termine). */
export function duracionSonido(id: string): number {
  const r = RECETAS[id as Exclude<SonidoId, 'ninguno'>];
  return r ? Math.round(Math.max(...r.map(n => n.t + n.dur)) * 1000) : 0;
}
/**
 * Toca el sonido `id` en el contexto de audio dado, a volumen `vol` (0..1). Devuelve cuánto dura (ms).
 * Funciona también con OfflineAudioContext (las pruebas lo usan para medirlo sin parlantes).
 */
export function tocarSonido(ctx: BaseAudioContext, id: string, vol = 1, destino: AudioNode = ctx.destination): number {
  const receta = RECETAS[id as Exclude<SonidoId, 'ninguno'>];
  if (!receta || vol <= 0) return 0;
  const t0 = ctx.currentTime + 0.02;
  const master = ctx.createGain();
  master.gain.value = Math.min(1, vol) * 2.6;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16; comp.knee.value = 10; comp.ratio.value = 8; comp.attack.value = 0.003; comp.release.value = 0.25;
  master.connect(comp); comp.connect(destino);
  for (const n of receta) {
    const ini = t0 + n.t;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, ini);
    env.gain.exponentialRampToValueAtTime(n.vol ?? 0.9, ini + 0.012);     // golpe rápido, como una campana
    env.gain.exponentialRampToValueAtTime(0.0008, ini + n.dur);          // se apaga solo
    env.connect(master);
    for (const [mult, rel] of n.parciales || [[1, 1]]) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = n.tipo || 'sine'; o.frequency.value = n.f * mult;
      g.gain.value = rel / ((n.parciales || [[1, 1]]).reduce((s, p) => s + p[1], 0));
      o.connect(g); g.connect(env); o.start(ini); o.stop(ini + n.dur + 0.05);
    }
  }
  return duracionSonido(id);
}
