import React, { useState } from 'react';
import { api } from '../../controllers/api';
import { useCaptcha } from '../../controllers/useCaptcha';
import { validarClave } from '../../models/validaciones';
import type { ConfigAuth } from '../../models/types';

// ── ¿Olvidaste tu contraseña? ─────────────────────────────────────────────────
// Paso 1: usuario → llega un código de 6 dígitos al Telegram vinculado.
// Paso 2: código + contraseña nueva.  Sin Telegram: el administrador principal la restablece.
type Paso = 'usuario' | 'codigo' | 'listo';

export default function RecuperarClave({ cfg, onVolver }: { cfg: ConfigAuth | null; onVolver: () => void }) {
  const [paso,     setPaso]     = useState<Paso>('usuario');
  const [usuario,  setUsuario]  = useState('');
  const [codigo,   setCodigo]   = useState('');
  const [nueva,    setNueva]    = useState('');
  const [repetir,  setRepetir]  = useState('');
  const [info,     setInfo]     = useState('');
  const [err,      setErr]      = useState('');
  const [cargando, setCargando] = useState(false);
  const captcha = useCaptcha(cfg?.hcaptchaSitekey);
  const captchaRequerido = cfg?.hcaptchaRequerido !== false;

  async function pedirCodigo(e: React.FormEvent) {
    e.preventDefault();
    if (!usuario.trim()) { setErr('Escribe tu usuario.'); return; }
    if (captchaRequerido && !captcha.token) { setErr('Completa la verificación CAPTCHA.'); return; }
    setCargando(true); setErr('');
    const r = await api<{ mensaje: string }>('/api/auth/recuperar/solicitar', {
      method: 'POST', body: { usuario: usuario.trim(), captcha: captcha.token }
    });
    setCargando(false); captcha.reset();
    if (!r.ok) { setErr(r.data.error || 'No se pudo pedir el código.'); return; }
    setInfo(r.data.mensaje); setPaso('codigo');
  }

  async function cambiar(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{6}$/.test(codigo.trim())) { setErr('El código tiene 6 números.'); return; }
    const problema = validarClave(nueva);
    if (problema) { setErr(problema); return; }
    if (nueva !== repetir) { setErr('Las dos contraseñas no coinciden.'); return; }
    setCargando(true); setErr('');
    const r = await api<{ mensaje: string }>('/api/auth/recuperar/confirmar', {
      method: 'POST', body: { usuario: usuario.trim(), codigo: codigo.trim(), nueva }
    });
    setCargando(false);
    if (!r.ok) { setErr(r.data.error || 'No se pudo cambiar la contraseña.'); return; }
    setInfo(r.data.mensaje); setNueva(''); setRepetir(''); setCodigo(''); setPaso('listo');
  }

  return (
    <div className="al-form" data-testid="recuperar">
      <p className="al-subtitle"><strong>Recuperar contraseña</strong></p>

      {/* Siempre montado (solo se oculta): así el CAPTCHA no se pierde al volver a este paso */}
      <form onSubmit={pedirCodigo} className="al-form" style={paso !== 'usuario' ? { display: 'none' } : undefined}>
          <p className="al-captcha-hint">Te enviaremos un código a tu Telegram vinculado.</p>
          <div className="al-field">
            <span className="al-field-icon">👤</span>
            <input type="text" value={usuario} placeholder="Usuario administrador" name="usuario"
              onChange={e => { setUsuario(e.target.value); setErr(''); }}
              autoFocus required autoComplete="username" maxLength={24} />
          </div>
          <div className="al-captcha-wrap"><div ref={captcha.ref} /></div>
          {err && <div className="al-err" role="alert"><span>⚠</span> {err}</div>}
          <button type="submit" className={`al-btn ${cargando ? 'al-btn--loading' : ''}`}
            disabled={cargando || (captchaRequerido && !captcha.token)}>
            {cargando ? <><span className="al-spinner" /> Enviando...</> : '📨 Enviar código a Telegram'}
          </button>
        </form>

      {paso === 'codigo' && (
        <form onSubmit={cambiar} className="al-form">
          {info && <p className="al-captcha-hint" role="status">{info}</p>}
          <div className="al-field">
            <span className="al-field-icon">🔢</span>
            <input type="text" inputMode="numeric" value={codigo} placeholder="Código de 6 dígitos" name="codigo"
              onChange={e => { setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6)); setErr(''); }}
              autoFocus required autoComplete="one-time-code" maxLength={6} />
          </div>
          <div className="al-field">
            <span className="al-field-icon">🔑</span>
            <input type="password" value={nueva} placeholder="Nueva contraseña (8+, letras y números)" name="nueva"
              onChange={e => { setNueva(e.target.value); setErr(''); }}
              required autoComplete="new-password" minLength={8} maxLength={100} />
          </div>
          <div className="al-field">
            <span className="al-field-icon">🔑</span>
            <input type="password" value={repetir} placeholder="Repite la nueva contraseña" name="repetir"
              onChange={e => { setRepetir(e.target.value); setErr(''); }}
              required autoComplete="new-password" minLength={8} maxLength={100} />
          </div>
          {err && <div className="al-err" role="alert"><span>⚠</span> {err}</div>}
          <button type="submit" className={`al-btn ${cargando ? 'al-btn--loading' : ''}`} disabled={cargando}>
            {cargando ? <><span className="al-spinner" /> Guardando...</> : '✅ Cambiar contraseña'}
          </button>
          <button type="button" className="al-back" onClick={() => { setPaso('usuario'); setErr(''); setInfo(''); }}>
            ↺ Pedir otro código
          </button>
        </form>
      )}

      {paso === 'listo' && (
        <div className="al-form">
          <p className="al-captcha-hint" role="status">✅ {info}</p>
          <button type="button" className="al-btn" onClick={onVolver}>🔐 Ir a iniciar sesión</button>
        </div>
      )}

      {paso !== 'listo' && (
        <button type="button" className="al-back" onClick={onVolver}>← Volver al inicio de sesión</button>
      )}
    </div>
  );
}
