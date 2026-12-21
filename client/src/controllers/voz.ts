/**
 * Voz de llamado de turnos (SpeechSynthesis del navegador, español latinoamericano).
 *
 *  - Lee el turno tal como se ve en pantalla: "Turno A cero uno", "Turno B veintidós".
 *  - Una sola frase, al volumen máximo, y se dice DOS veces como máximo.
 *  - Prefiere voces de Colombia y luego de México (Salomé, Gonzalo, Dalia, Jorge…);
 *    las de España solo se usan si el equipo no tiene ninguna latinoamericana.
 *
 * Ejemplo (turno A01, caja 2):  "Turno A cero uno. Diríjase a la caja número dos."
 *
 * Navegadores: EDGE trae sus voces naturales latinas (Salomé, Gonzalo, Dalia…) → suena latino siempre.
 * CHROME y OPERA usan las voces de WINDOWS: si el equipo solo tiene voces de España (Helena, Laura, Pablo),
 * la página no puede inventar una latina. Entonces se usa la de España pero leyendo en español latino (lang es-MX)
 * y la pantalla avisa que conviene instalar la voz "Español (México)" en Windows (README, sección 4).
 */
// Solo se usan las letras A–E (misma regla que models/formato.ts; las pruebas verifican que coincidan)
const NOMBRE_LETRA: Record<string, string> = { A: 'A', B: 'Be', C: 'Ce', D: 'De', E: 'E' };
const letraTurno = (num: number): string => 'ABCDE'[Math.floor(num / 100) % 5];
const UNIDADES = ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve'];
const ESPECIALES = ['diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve'];
const VEINTES = ['veinte', 'veintiuno', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'];
const DECENAS = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];

/** 0..99 como se lee en pantalla: 01 → "cero uno", 00 → "cero cero", 22 → "veintidós". */
export function numeroEnPalabras(n: number): string {
  if (n < 10) return 'cero ' + UNIDADES[n];
  if (n < 20) return ESPECIALES[n - 10];
  if (n < 30) return VEINTES[n - 20];
  const d = Math.floor(n / 10), u = n % 10;
  return u === 0 ? DECENAS[d] : `${DECENAS[d]} y ${UNIDADES[u]}`;
}

/** La frase del llamado (una sola). */
export function partesVoz(turno: number | string, caja: number | string): string[] {
  const num = parseInt(String(turno), 10);
  const letra = letraTurno(num);                       // A–E, igual que en pantalla
  const numTxt = numeroEnPalabras(num % 100);
  const c = Number(caja);
  const cajaTxt = c >= 10 && c < 100 ? numeroEnPalabras(c) : (UNIDADES[c] ?? String(caja));
  return [`Turno ${NOMBRE_LETRA[letra]} ${numTxt}. Diríjase a la caja número ${cajaTxt}.`];
}

export function textoVoz(turno: number | string, caja: number | string): string {
  return partesVoz(turno, caja).join(' ');
}

// ── Elección de voz: Colombia → México → resto de Latinoamérica → España ─────
const CLAVE_VOZ = 'gg_voz_latam';      // clave nueva: descarta elecciones antiguas de voces de España
let vozElegida: SpeechSynthesisVoice | null = null;

const esEspana = (v: SpeechSynthesisVoice) => /^es[-_]es$/i.test(v.lang || '') || /spain|españa/i.test(v.name);

// Primero la CALIDAD (que no suene robótica) y después el PAÍS. Así una voz natural de México gana
// a una voz vieja de Colombia, pero nunca gana una de España si hay alguna latina.
function puntaje(v: SpeechSynthesisVoice): number {
  const lang = (v.lang || '').toLowerCase().replace('_', '-');
  const nombre = v.name || '';
  let p = 0;
  // Calidad
  if (/natural|neural|online/i.test(nombre)) p += 400;           // voces neuronales (Edge): suenan humanas
  else if (/google/i.test(nombre)) p += 200;                     // voces de Google (Chrome/Android): claras
  if (/espeak|robot/i.test(nombre)) p -= 300;                    // sintetizadores muy robóticos
  // País
  p += ({ 'es-co': 120, 'es-mx': 100, 'es-us': 80, 'es-419': 80 } as Record<string, number>)[lang] ?? (esEspana(v) ? 0 : 60);
  // Voces serenas y claras conocidas (femeninas primero)
  if (/salome|dalia|paloma|elena|camila/i.test(nombre)) p += 30;
  else if (/gonzalo|jorge|alonso/i.test(nombre)) p += 15;
  if (esEspana(v)) p -= 1000;                                    // España: solo si no hay ninguna latina
  return p;
}

export function listarVoces(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  return window.speechSynthesis.getVoices()
    .filter(v => (v.lang || '').toLowerCase().startsWith('es'))
    .sort((a, b) => puntaje(b) - puntaje(a));
}

function elegirVoz(): SpeechSynthesisVoice | null {
  const voces = listarVoces();
  let guardada: string | null = null;
  try { guardada = localStorage.getItem(CLAVE_VOZ); } catch { /* sin almacenamiento */ }
  const g = voces.find(v => v.name === guardada);
  // Una voz guardada de España no se respeta si ahora hay una latina (por ejemplo, después de instalarla en Windows)
  return (g && !(esEspana(g) && voces.some(v => !esEspana(v)))) ? g : (voces[0] || null);
}
/** ¿Este equipo tiene al menos una voz latinoamericana? (si no, la TV muestra cómo instalarla) */
export function hayVozLatina(): boolean { return listarVoces().some(v => !esEspana(v)); }
/** Nombre de la voz que se usará (para mostrarlo en la TV y en el panel). */
export function nombreVozActual(): string { const v = vozElegida || elegirVoz(); return v ? `${v.name} (${v.lang})` : ''; }
/** Espera a que el navegador entregue sus voces (Chrome y Opera tardan unos milisegundos; a veces más). */
export function esperarVoces(ms = 3000): Promise<SpeechSynthesisVoice[]> {
  return new Promise(res => {
    if (!vozDisponible()) return res([]);
    const t0 = Date.now();
    const mirar = () => { const v = listarVoces(); if (v.length || Date.now() - t0 > ms) { vozElegida = elegirVoz(); res(v); } else setTimeout(mirar, 150); };
    mirar();
  });
}

export function vozDisponible(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  window.speechSynthesis.onvoiceschanged = () => { vozElegida = elegirVoz(); avisoVoces?.(); };
}

// Las frases en curso se guardan aquí: Chrome/Edge a veces "olvidan" una frase si nadie la referencia.
const enCurso: SpeechSynthesisUtterance[] = [];

/** Corta la frase que se está diciendo ahora (si la hay). */
let abortarActual: (() => void) | null = null;

/** Se llama cada vez que cambia la lista de voces del equipo (la TV actualiza su aviso). */
let avisoVoces: (() => void) | null = null;
export function alCambiarVoces(fn: (() => void) | null): void { avisoVoces = fn; }

/** Se llama cuando el navegador bloquea la voz (falta un toque del usuario en la página). */
let alBloqueo: (() => void) | null = null;
export function avisarSiSeBloquea(fn: (() => void) | null): void { alBloqueo = fn; }

function decir(texto: string, voz: SpeechSynthesisVoice | null, alEmpezar: () => void,
               alTerminar: () => void, alFallar: (bloqueado: boolean) => void): void {
  const u = new SpeechSynthesisUtterance(texto);
  if (voz) { u.voice = voz; u.lang = esEspana(voz) ? 'es-MX' : voz.lang; } else { u.lang = 'es-MX'; }   // sin voz latina: se pide pronunciación latina
  u.volume = 1;        // volumen máximo de la voz (el navegador no permite más de 1)
  u.rate = 0.9;        // un poco pausada: clara en una sala con ruido, sin sonar lenta
  u.pitch = 1;         // tono natural y firme (más grave se oye apagada en parlantes de TV)
  u.onstart = alEmpezar;
  u.onend = () => { const k = enCurso.indexOf(u); if (k >= 0) enCurso.splice(k, 1); alTerminar(); };
  u.onerror = e => {
    const k = enCurso.indexOf(u); if (k >= 0) enCurso.splice(k, 1);
    if (e.error === 'interrupted' || e.error === 'canceled') return;   // lo cortamos nosotros al cambiar de voz
    console.warn('Voz:', e.error);
    alFallar(e.error === 'not-allowed');
  };
  enCurso.push(u);
  window.speechSynthesis.speak(u);
}

const siguienteVoz = (probadas: Set<string>) =>
  listarVoces().find(v => !probadas.has(v.name) && (v.localService || !esEspana(v)))
  || listarVoces().find(v => !probadas.has(v.name)) || null;

/**
 * Dice UNA vez el turno y avisa con `fin` cuando termina (o cuando se rinde).
 * Si la voz elegida no arranca en 6 s (voz "Online" sin red) prueba otra; si pasan 20 s sin terminar, sigue con el siguiente.
 */
function decirTurno(turno: number | string, caja: number | string, fin: () => void): void {
  vozElegida = vozElegida || elegirVoz();
  const texto = textoVoz(turno, caja);
  const probadas = new Set<string>();
  let voz = vozElegida;
  let terminado = false;
  const tope = setTimeout(() => { window.speechSynthesis.cancel(); cerrar(); }, 20000);
  const cerrar = () => { if (terminado) return; terminado = true; clearTimeout(tope); abortarActual = null; fin(); };
  abortarActual = () => { window.speechSynthesis.cancel(); cerrar(); };   // lo usa cancelarLlamado

  const intentar = () => {
    if (voz) probadas.add(voz.name);
    let empezo = false, cerrado = false;
    const otraVoz = () => {
      if (cerrado) return;
      cerrado = true; window.speechSynthesis.cancel();
      voz = siguienteVoz(probadas);
      if (voz && probadas.size < 4) intentar(); else cerrar();
    };
    let prorrogado = false;
    let vigilante: ReturnType<typeof setTimeout> = setTimeout(function revisar() {
      if (empezo) return;
      // Si la voz ya está "hablando" pero aún no avisó que empezó (voz Online cargando), se le dan 8 s más antes de cambiarla
      if (window.speechSynthesis.speaking && !prorrogado) { prorrogado = true; vigilante = setTimeout(revisar, 8000); return; }
      otraVoz();
    }, 6000);
    decir(texto, voz,
      () => { empezo = true; clearTimeout(vigilante); },
      () => { clearTimeout(vigilante); if (cerrado) return; cerrado = true; cerrar(); },
      (bloqueado) => {
        clearTimeout(vigilante);
        if (bloqueado) { cerrado = true; cola.length = 0; alBloqueo?.(); cerrar(); } else otraVoz();
      });
  };
  intentar();
}

// ── Fila de anuncios ─────────────────────────────────────────────────────────
// Cada turno que llega se anuncia COMPLETO y en orden; nunca se corta uno para decir otro.
// Cada turno se dice como máximo 2 veces. La repetición se pone al final de la fila, así que si hay
// varios esperando, primero se dicen todos y después se repiten:  A10, A11, A10, A11.
interface Anuncio { turno: number | string; caja: number | string; veces: number; }
const cola: Anuncio[] = [];
let hablando = false;
const PAUSA_ENTRE_MS = 900;
const MAX_EN_FILA = 10;
let antesDeSerie: (() => void | Promise<void>) | null = null;

/** Algo que se hace antes de empezar a hablar cuando la fila estaba vacía (por ejemplo, la campanilla). */
export function alIniciarSerie(fn: (() => void | Promise<void>) | null): void { antesDeSerie = fn; }

/** true si hay un anuncio en curso o esperando. */
export const hayAnunciosPendientes = (): boolean => hablando || cola.length > 0;

let enHabla: Anuncio | null = null;

function siguienteDeLaFila(): void {
  const a = cola.shift();
  enHabla = a ?? null;
  if (!a) { hablando = false; return; }
  decirTurno(a.turno, a.caja, () => {
    enHabla = null;
    a.veces -= 1;
    if (a.veces > 0) cola.push(a);                       // su repetición va al final de la fila
    setTimeout(siguienteDeLaFila, PAUSA_ENTRE_MS);
  });
}

/**
 * Pone un turno en la fila de anuncios (se dice `veces` veces, máximo 2).
 * Devuelve false solo si el navegador no tiene síntesis de voz.
 */
export function encolarLlamado(turno: number | string, caja: number | string, veces = 2): boolean {
  if (!vozDisponible()) return false;
  cola.push({ turno, caja, veces: Math.max(1, Math.min(2, veces)) });
  if (cola.length > MAX_EN_FILA) {                        // fila exagerada: se descartan primero las repeticiones viejas
    const r = cola.findIndex(x => x.veces < 2);
    cola.splice(r >= 0 ? r : 0, 1);
  }
  if (!hablando) {
    hablando = true;
    const synth = window.speechSynthesis;
    synth.cancel();                                       // limpia frases atascadas de antes
    if (synth.paused) synth.resume();
    Promise.resolve(antesDeSerie ? antesDeSerie() : undefined).catch(() => {}).then(siguienteDeLaFila);
  }
  return true;
}

/** La asesora devolvió el turno: se quita de la fila y, si se estaba diciendo, se corta. */
export function cancelarLlamado(turno: number | string, caja: number | string): void {
  const mismo = (x: Anuncio) => String(x.turno) === String(turno) && String(x.caja) === String(caja);
  for (let i = cola.length - 1; i >= 0; i--) if (mismo(cola[i])) cola.splice(i, 1);
  if (enHabla && mismo(enHabla)) { enHabla.veces = 0; abortarActual?.(); }
}

/** Anuncio suelto (botón "Probar voz"). Usa la misma fila. */
export function hablarTurno(
  turno: number | string, caja: number | string,
  { repeticiones = 2 }: { volumen?: number; repeticiones?: number } = {}
): boolean {
  return encolarLlamado(turno, caja, repeticiones);
}
