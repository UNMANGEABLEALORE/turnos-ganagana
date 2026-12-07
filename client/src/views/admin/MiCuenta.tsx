import React, { useState } from 'react';
import { api } from '../../controllers/api';
import type {
Administrador
} from '../../models/types';
import {
validarClave,validarCorreo
} from '../../models/validaciones';


// ── Mi cuenta: contraseña y correo de Google ─────────────────────────────────
export default function MiCuenta({ admin, onActualizar }: { admin: Administrador; onActualizar: (a: Administrador) => void }) {
  const [actual, setActual] = useState('');
  const [nueva,  setNueva]  = useState('');
  const [email,  setEmail]  = useState(admin.emails?.[0] || '');
  const [msg,    setMsg]    = useState('');

  async function cambiarClave(e: React.FormEvent) {
    e.preventDefault();
    const err = validarClave(nueva);
    if (err) { setMsg(`⚠️ ${err}`); return; }
    const r = await api('/api/auth/me/clave', { method: 'POST', body: { actual, nueva } });
    setMsg(r.ok ? '✅ Guardado con éxito: tu contraseña fue actualizada.' : `⚠️ ${r.data.error}`);
    if (r.ok) { setActual(''); setNueva(''); onActualizar({ ...admin, debeCambiar: false }); }
  }
  async function vincular(e: React.FormEvent) {
    e.preventDefault();
    const err = validarCorreo(email);
    if (err) { setMsg(`⚠️ ${err}`); return; }
    const r = await api<{ admin: Administrador }>('/api/auth/me/vinculos', { method: 'POST', body: { email } });
    setMsg(r.ok ? '✅ Guardado con éxito: correo de Google vinculado.' : `⚠️ ${r.data.error}`);
    if (r.ok) onActualizar(r.data.admin);
  }

  return (
    <section className="card admin-section">
      <h2>Mi cuenta · {admin.nombre}</h2>
      {admin.debeCambiar && (
        <div className="admin-warn-box">⚠️ Tu contraseña es la inicial. Cámbiala ahora.</div>
      )}
      <div className="admin-two-col">
        <form onSubmit={cambiarClave}>
          <div className="form-group"><label>Contraseña actual</label>
            <input type="password" value={actual} onChange={e => setActual(e.target.value)} autoComplete="current-password" required /></div>
          <div className="form-group"><label>Nueva contraseña (8+, letras y números)</label>
            <input type="password" value={nueva} onChange={e => setNueva(e.target.value)} autoComplete="new-password" required minLength={8} /></div>
          <button className="btn-gg-primary" type="submit">🔑 Cambiar contraseña</button>
        </form>
        <form onSubmit={vincular}>
          <div className="form-group"><label>Correo de Google (para entrar con Google)</label>
            <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="tucorreo@gmail.com" /></div>
          <button className="btn-gg-primary" type="submit">🔗 Guardar correo de Google</button>
        </form>
      </div>
      {msg && <p className="admin-msg">{msg}</p>}
    </section>
  );
}

