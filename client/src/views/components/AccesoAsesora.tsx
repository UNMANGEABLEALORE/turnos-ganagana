import React, { useState } from 'react';
import type { AsesoraSesion } from '../../models/types';
import './AccesoAsesora.css';
import '../styles/tema-vivo.css';
type Modo = 'entrar' | 'registro' | 'cambiar' | 'olvide';
interface Resp { ok: boolean; error?: string; pendiente?: boolean; mensaje?: string; asesora?: AsesoraSesion }
async function llamar(ruta: string, cuerpo: unknown): Promise<Resp> {
  try {
    const r = await fetch(`/api/asesoras/${ruta}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
    return await r.json();
  } catch { return { ok: false, error: 'No hay conexión con el servidor. Revisa el internet e inténtalo de nuevo.' }; }
}
/**
 * Pantalla de acceso de la caja: entrar con cédula y clave, o registrarse (queda pendiente hasta que un administrador la apruebe).
 * Si el administrador restableció la clave, pide cambiarla antes de entrar.
 */
export default function AccesoAsesora({ caja, establecimiento, motivo, onEntrar }: {
  caja: number; establecimiento?: string; motivo?: string; onEntrar: (a: AsesoraSesion) => void;
}) {
  const [modo, setModo] = useState<Modo>('entrar');
  const [cedula, setCedula] = useState('');
  const [nombre, setNombre] = useState('');
  const [clave, setClave]   = useState('');
  const [clave2, setClave2] = useState('');
  const [nueva, setNueva]   = useState('');
  const [ver, setVer]       = useState(false);
  const [acepto, setAcepto] = useState(false);
  const [error, setError]   = useState('');
  const [info, setInfo]     = useState('');
  const [enviando, setEnviando] = useState(false);
  const [pendiente, setPendiente] = useState<AsesoraSesion | null>(null);   // entró, pero debe cambiar la clave
  const soloNumeros = (v: string) => v.replace(/\D/g, '').slice(0, 10);
  function cambiarModo(m: Modo) { setModo(m); setError(''); setInfo(''); setClave2(''); }
  async function entrar(e: React.FormEvent) {
    e.preventDefault(); if (enviando) return;
    if (cedula.length < 6) { setError('Escribe tu cédula (solo números).'); return; }
    if (!clave) { setError('Escribe tu clave.'); return; }
    setEnviando(true); setError('');
    const r = await llamar('entrar', { cedula, clave });
    setEnviando(false);
    if (!r.ok || !r.asesora) { setError(r.error || 'No se pudo entrar.'); return; }
    if (r.asesora.debeCambiar) { setPendiente(r.asesora); setModo('cambiar'); setNueva(''); setClave2(''); return; }
    onEntrar(r.asesora);
  }
  async function registrar(e: React.FormEvent) {
    e.preventDefault(); if (enviando) return;
    if (cedula.length < 6) { setError('Escribe tu cédula (solo números).'); return; }
    if (nombre.trim().split(/\s+/).length < 2) { setError('Escribe tu nombre y apellido.'); return; }
    if (clave !== clave2) { setError('Las dos claves no coinciden.'); return; }
    if (!acepto) { setError('Debes autorizar el tratamiento de tus datos personales.'); return; }
    setEnviando(true); setError('');
    const r = await llamar('registro', { cedula, nombre, clave, consentimiento: true });
    setEnviando(false);
    if (!r.ok) { setError(r.error || 'No se pudo enviar la solicitud.'); return; }
    setInfo(r.mensaje || 'Solicitud enviada. Un administrador debe aprobarla.');
    setModo('entrar'); setClave(''); setClave2(''); setAcepto(false);
  }
  async function olvide(e: React.FormEvent) {
    e.preventDefault(); if (enviando) return;
    if (cedula.length < 6) { setError('Escribe tu cédula (solo números).'); return; }
    setEnviando(true); setError('');
    const r = await llamar('olvide', { cedula });
    setEnviando(false);
    if (!r.ok) { setError(r.error || 'No se pudo enviar el aviso.'); return; }
    setInfo(r.mensaje || 'Listo: ya se avisó al administrador.');
    setModo('entrar'); setClave('');
  }
  async function cambiar(e: React.FormEvent) {
    e.preventDefault(); if (enviando || !pendiente) return;
    if (nueva !== clave2) { setError('Las dos claves no coinciden.'); return; }
    setEnviando(true); setError('');
    const r = await llamar('clave', { actual: clave, nueva });
    setEnviando(false);
    if (!r.ok) { setError(r.error || 'No se pudo cambiar la clave.'); return; }
    onEntrar({ ...pendiente, debeCambiar: false });
  }
  const campoClave = (valor: string, set: (v: string) => void, etiqueta: string, id: string, auto: string) => (
    <>
      <label htmlFor={id}>{etiqueta}</label>
      <input id={id} type={ver ? 'text' : 'password'} value={valor} autoComplete={auto} disabled={enviando}
        onChange={e => { set(e.target.value); setError(''); }} />
    </>
  );
  return (
    <div className="tema-vivo acceso-pagina">
      <div className="acceso-tarjeta" role="dialog" aria-labelledby="acc-titulo">
        <div className="acceso-icono">👋</div>
        <h1 id="acc-titulo">{modo === 'registro' ? 'Registrarme' : modo === 'cambiar' ? 'Cambia tu clave' : modo === 'olvide' ? 'Olvidé mi clave' : `Caja ${caja}`}</h1>
        <p className="acceso-sub">{establecimiento ? `${establecimiento} · ` : ''}{modo === 'entrar' ? 'Entra con tu cédula y tu clave' : modo === 'registro' ? 'Tu solicitud la aprueba un administrador' : modo === 'olvide' ? 'Avisamos al administrador para que te dé una clave nueva' : 'Tu clave fue restablecida: elige una nueva'}</p>
        {motivo && modo === 'entrar' && <p className="acceso-aviso" role="status">{motivo}</p>}
        {info && modo === 'entrar' && <p className="acceso-ok" role="status">✅ {info}</p>}
        {modo === 'entrar' && (
          <form onSubmit={entrar} noValidate>
            <label htmlFor="acc-ced">Cédula</label>
            <input id="acc-ced" inputMode="numeric" autoComplete="username" value={cedula} disabled={enviando} autoFocus
              onChange={e => { setCedula(soloNumeros(e.target.value)); setError(''); }} placeholder="Solo números" />
            {campoClave(clave, setClave, 'Clave', 'acc-clave', 'current-password')}
            <label className="acceso-ver"><input type="checkbox" checked={ver} onChange={e => setVer(e.target.checked)} /> Mostrar clave</label>
            {error && <p className="acceso-error" role="alert">{error}</p>}
            <button className="acceso-btn" type="submit" disabled={enviando}>{enviando ? 'Entrando…' : 'Entrar'}</button>
            <button className="acceso-link" type="button" onClick={() => cambiarModo('olvide')}>¿Olvidaste tu clave?</button>
            <button className="acceso-link" type="button" onClick={() => cambiarModo('registro')}>No tengo cuenta · Registrarme</button>
          </form>
        )}
        {modo === 'registro' && (
          <form onSubmit={registrar} noValidate>
            <label htmlFor="reg-ced">Cédula</label>
            <input id="reg-ced" inputMode="numeric" value={cedula} disabled={enviando} autoFocus
              onChange={e => { setCedula(soloNumeros(e.target.value)); setError(''); }} placeholder="Solo números" />
            <label htmlFor="reg-nom">Nombre y apellido</label>
            <input id="reg-nom" autoComplete="name" value={nombre} maxLength={60} disabled={enviando}
              onChange={e => { setNombre(e.target.value); setError(''); }} />
            {campoClave(clave, setClave, 'Clave (8 o más, con letras y números)', 'reg-clave', 'new-password')}
            {campoClave(clave2, setClave2, 'Repite la clave', 'reg-clave2', 'new-password')}
            <label className="acceso-ver"><input type="checkbox" checked={ver} onChange={e => setVer(e.target.checked)} /> Mostrar claves</label>
            <label className="acceso-acepto"><input type="checkbox" checked={acepto} onChange={e => { setAcepto(e.target.checked); setError(''); }} />
              <span>Autorizo el tratamiento de mis datos personales (Ley 1581 de 2012) para el control de turnos. Mi cédula se guarda cifrada.</span></label>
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
            <p className="acceso-sub" style={{ marginTop: '.7rem' }}>El administrador confirmará que eres tú y te dará una <strong>clave temporal</strong>. Con ella entras y eliges una nueva.</p>
            {error && <p className="acceso-error" role="alert">{error}</p>}
            <button className="acceso-btn" type="submit" disabled={enviando}>{enviando ? 'Enviando…' : 'Avisar al administrador'}</button>
            <button className="acceso-link" type="button" onClick={() => cambiarModo('entrar')}>Volver a entrar</button>
          </form>
        )}
        {modo === 'cambiar' && (
          <form onSubmit={cambiar} noValidate>
            {campoClave(nueva, setNueva, 'Clave nueva (8 o más, con letras y números)', 'cam-nueva', 'new-password')}
            {campoClave(clave2, setClave2, 'Repite la clave nueva', 'cam-nueva2', 'new-password')}
            <label className="acceso-ver"><input type="checkbox" checked={ver} onChange={e => setVer(e.target.checked)} /> Mostrar claves</label>
            {error && <p className="acceso-error" role="alert">{error}</p>}
            <button className="acceso-btn" type="submit" disabled={enviando}>{enviando ? 'Guardando…' : 'Guardar y entrar'}</button>
          </form>
        )}
      </div>
    </div>
  );
}
