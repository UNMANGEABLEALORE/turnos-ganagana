import React, { useState } from 'react';
import type { AsesoraSesion } from '../../models/types';
import PinInput from './PinInput';
import './AccesoAsesora.css';
import '../styles/tema-vivo.css';
type Modo = 'entrar' | 'registro' | 'cambiar' | 'olvide';
const CLAVE_PENDIENTE = 'gg_solicitud_pendiente';   // nombre de la asesora que se registró y espera aprobación (solo en este equipo)
const leerPendiente = () => { try { return localStorage.getItem(CLAVE_PENDIENTE) || ''; } catch { return ''; } };
const guardarPendiente = (v: string) => { try { if (v) localStorage.setItem(CLAVE_PENDIENTE, v); else localStorage.removeItem(CLAVE_PENDIENTE); } catch { /* sin almacenamiento */ } };
interface Resp { ok: boolean; error?: string; pendiente?: boolean; mensaje?: string; asesora?: AsesoraSesion }
async function llamar(ruta: string, cuerpo: unknown): Promise<Resp> {
  try {
    const r = await fetch(`/api/asesoras/${ruta}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
    return await r.json();
  } catch { return { ok: false, error: 'No hay conexión con el servidor. Revisa el internet e inténtalo de nuevo.' }; }
}
/**
 * Pantalla de acceso de la caja: cédula + PIN de 4 números (entrar), registro corto (cédula, nombre y PIN),
 * "¿Olvidaste tu PIN?" y cambio de PIN cuando el administrador lo restableció.
 */
export default function AccesoAsesora({ caja, establecimiento, motivo, onEntrar }: {
  caja: number; establecimiento?: string; motivo?: string; onEntrar: (a: AsesoraSesion) => void;
}) {
  const [modo, setModo] = useState<Modo>('entrar');
  const [cedula, setCedula] = useState('');
  const [nombre, setNombre] = useState('');
  const [pin, setPin]       = useState('');
  const [nuevo, setNuevo]   = useState('');
  const [ver, setVer]       = useState(false);
  const [acepto, setAcepto] = useState(false);
  const [error, setError]   = useState('');
  const [info, setInfo]     = useState('');
  const [enviando, setEnviando] = useState(false);
  const [pendiente, setPendiente] = useState<AsesoraSesion | null>(null);   // entró, pero debe cambiar el PIN
  const [esperando, setEsperando] = useState(leerPendiente);   // se registró en este equipo y aún no la han aprobado
  const terminar = (a: AsesoraSesion) => { guardarPendiente(''); onEntrar(a); };
  const soloNumeros = (v: string) => v.replace(/\D/g, '').slice(0, 10);
  /** Pasa el cursor al siguiente campo: al completar los 10 números de la cédula, o al pulsar Enter (cédulas de 6 a 9 números). */
  const irA = (id: string) => setTimeout(() => document.getElementById(id)?.focus(), 0);
  const alEscribirCedula = (v: string, siguiente: string) => { const n = soloNumeros(v); if (n.length === 10 && cedula.length < 10) irA(siguiente); setCedula(n); setError(''); };
  const alEnterCedula = (e: React.KeyboardEvent, siguiente: string) => { if (e.key === 'Enter' && cedula.length >= 6) { e.preventDefault(); irA(siguiente); } };
  function cambiarModo(m: Modo) { setModo(m); setError(''); setInfo(''); setPin(''); setNuevo(''); }
  async function entrar(e: React.FormEvent) { e.preventDefault(); await intentarEntrar(pin); }
  async function intentarEntrar(pinValor: string) {
    if (enviando) return;
    if (cedula.length < 6) { setError('Escribe tu cédula (solo números).'); return; }
    if (pinValor.length < 4) { setError('Escribe tu PIN de 4 números.'); return; }
    setEnviando(true); setError('');
    const r = await llamar('entrar', { cedula, clave: pinValor });
    setEnviando(false);
    if (!r.ok || !r.asesora) { setError(r.error || 'No se pudo entrar.'); setPin(''); return; }
    if (r.asesora.debeCambiar) { setPendiente(r.asesora); setModo('cambiar'); setNuevo(''); return; }
    terminar(r.asesora);
  }
  async function registrar(e: React.FormEvent) {
    e.preventDefault(); if (enviando) return;
    if (cedula.length < 6) { setError('Escribe tu cédula (solo números).'); return; }
    if (nombre.trim().split(/\s+/).length < 2) { setError('Escribe tu nombre y apellido.'); return; }
    if (pin.length < 4) { setError('Crea tu PIN de 4 números.'); return; }
    if (!acepto) { setError('Debes autorizar el tratamiento de tus datos personales.'); return; }
    setEnviando(true); setError('');
    const r = await llamar('registro', { cedula, nombre, clave: pin, consentimiento: true });
    setEnviando(false);
    if (!r.ok) { setError(r.error || 'No se pudo enviar la solicitud.'); return; }
    setInfo(r.mensaje || 'Solicitud enviada. Un administrador debe aprobarla.');
    const primerNombre = nombre.trim().split(/\s+/)[0] || 'tu solicitud'; guardarPendiente(primerNombre); setEsperando(primerNombre);
    setModo('entrar'); setPin(''); setAcepto(false);
  }
  async function olvide(e: React.FormEvent) {
    e.preventDefault(); if (enviando) return;
    if (cedula.length < 6) { setError('Escribe tu cédula (solo números).'); return; }
    setEnviando(true); setError('');
    const r = await llamar('olvide', { cedula });
    setEnviando(false);
    if (!r.ok) { setError(r.error || 'No se pudo enviar el aviso.'); return; }
    setInfo(r.mensaje || 'Listo: ya se avisó al administrador.');
    setModo('entrar'); setPin('');
  }
  async function cambiar(e: React.FormEvent) {
    e.preventDefault(); if (enviando || !pendiente) return;
    if (nuevo.length < 4) { setError('Elige un PIN de 4 números.'); return; }
    setEnviando(true); setError('');
    const r = await llamar('clave', { actual: pin, nueva: nuevo });
    setEnviando(false);
    if (!r.ok) { setError(r.error || 'No se pudo cambiar el PIN.'); return; }
    terminar({ ...pendiente, debeCambiar: false });
  }
  const sub = modo === 'entrar' ? 'Entra con tu cédula y tu PIN' : modo === 'registro' ? 'Tu solicitud la aprueba un administrador'
    : modo === 'olvide' ? 'Avisamos al administrador para que te dé un PIN nuevo' : 'Tu PIN fue restablecido: elige uno nuevo';
  const titulo = modo === 'registro' ? 'Registrarme' : modo === 'cambiar' ? 'Cambia tu PIN' : modo === 'olvide' ? 'Olvidé mi PIN' : `Caja ${caja}`;
  return (
    <div className="tema-vivo acceso-pagina">
      <div className="acceso-tarjeta" role="dialog" aria-labelledby="acc-titulo">
        <div className="acceso-icono">👋</div>
        <h1 id="acc-titulo">{titulo}</h1>
        <p className="acceso-sub">{establecimiento ? `${establecimiento} · ` : ''}{sub}</p>
        {motivo && modo === 'entrar' && <p className="acceso-aviso" role="status">{motivo}</p>}
        {info && modo === 'entrar' && <p className="acceso-ok" role="status">✅ {info}</p>}
        {!info && esperando && modo === 'entrar' && <p className="acceso-aviso" role="status">⏳ {esperando}, tu solicitud sigue pendiente. Cuando el administrador la apruebe, entra aquí con tu cédula y tu PIN.</p>}
        {modo === 'entrar' && (
          <form onSubmit={entrar} noValidate>
            <label htmlFor="acc-ced">Cédula</label>
            <input id="acc-ced" inputMode="numeric" autoComplete="off" data-lpignore="true" value={cedula} disabled={enviando} autoFocus
              onChange={e => alEscribirCedula(e.target.value, 'acc-pin-0')} onKeyDown={e => alEnterCedula(e, 'acc-pin-0')} placeholder="Solo números" />
            <label>PIN de 4 números</label>
            <PinInput id="acc-pin" etiqueta="PIN" value={pin} masked={!ver} disabled={enviando}
              onChange={v => { setPin(v); setError(''); }}
              onCompletar={v => { if (cedula.length >= 6) intentarEntrar(v); }} />   {/* al TECLEAR el 4.º número se envía solo (si el navegador lo rellena, no) */}
            <button className="acceso-link acceso-link--chico" type="button" onClick={() => setVer(!ver)}>{ver ? '🙈 Ocultar PIN' : '👁 Ver PIN'}</button>
            {error && <p className="acceso-error" role="alert">{error}</p>}
            <button className="acceso-btn" type="submit" disabled={enviando}>{enviando ? 'Entrando…' : 'Entrar'}</button>
            <button className="acceso-link" type="button" onClick={() => cambiarModo('olvide')}>¿Olvidaste tu PIN?</button>
            <button className="acceso-link" type="button" onClick={() => cambiarModo('registro')}>No tengo cuenta · Registrarme</button>
          </form>
        )}
        {modo === 'registro' && (
          <form onSubmit={registrar} noValidate>
            <label htmlFor="reg-ced">Cédula</label>
            <input id="reg-ced" inputMode="numeric" value={cedula} disabled={enviando} autoFocus
              onChange={e => alEscribirCedula(e.target.value, 'reg-nom')} onKeyDown={e => alEnterCedula(e, 'reg-nom')} placeholder="Solo números" />
            <label htmlFor="reg-nom">Nombre y apellido</label>
            <input id="reg-nom" autoComplete="name" value={nombre} maxLength={60} disabled={enviando}
              onChange={e => { setNombre(e.target.value); setError(''); }} />
            <label>Crea tu PIN de 4 números</label>
            <PinInput id="reg-pin" etiqueta="PIN nuevo" value={pin} disabled={enviando} onChange={v => { setPin(v); setError(''); }} />
            <p className="acceso-pista">Fácil de recordar para ti. Sin 0000, 1234 ni los últimos 4 de tu cédula.</p>
            <label className="acceso-acepto"><input type="checkbox" checked={acepto} onChange={e => { setAcepto(e.target.checked); setError(''); }} />
              <span>Autorizo el tratamiento de mis datos personales (Ley 1581 de 2012). Mi cédula se guarda cifrada.</span></label>
            {error && <p className="acceso-error" role="alert">{error}</p>}
            <button className="acceso-btn" type="submit" disabled={enviando}>{enviando ? 'Enviando…' : 'Enviar solicitud'}</button>
            <button className="acceso-link" type="button" onClick={() => cambiarModo('entrar')}>Ya tengo cuenta · Entrar</button>
          </form>
        )}
        {modo === 'olvide' && (
          <form onSubmit={olvide} noValidate>
            <label htmlFor="olv-ced">Cédula</label>
            <input id="olv-ced" inputMode="numeric" value={cedula} disabled={enviando} autoFocus
              onChange={e => { setCedula(soloNumeros(e.target.value)); setError(''); }} placeholder="Solo números" />
            <p className="acceso-pista">El administrador confirmará que eres tú y te dará un <strong>PIN temporal</strong>. Con él entras y eliges uno nuevo.</p>
            {error && <p className="acceso-error" role="alert">{error}</p>}
            <button className="acceso-btn" type="submit" disabled={enviando}>{enviando ? 'Enviando…' : 'Avisar al administrador'}</button>
            <button className="acceso-link" type="button" onClick={() => cambiarModo('entrar')}>Volver a entrar</button>
          </form>
        )}
        {modo === 'cambiar' && (
          <form onSubmit={cambiar} noValidate>
            <label>Tu PIN nuevo (4 números)</label>
            <PinInput id="cam-pin" etiqueta="PIN nuevo" value={nuevo} disabled={enviando} autoFocus onChange={v => { setNuevo(v); setError(''); }} />
            <p className="acceso-pista">Sin 0000, 1234 ni los últimos 4 de tu cédula.</p>
            {error && <p className="acceso-error" role="alert">{error}</p>}
            <button className="acceso-btn" type="submit" disabled={enviando}>{enviando ? 'Guardando…' : 'Guardar y entrar'}</button>
          </form>
        )}
      </div>
    </div>
  );
}
