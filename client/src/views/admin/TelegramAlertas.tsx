import { useEffect, useState } from 'react';
import { api } from '../../controllers/api';

interface Estado { activo: boolean; bot: string; vinculado: boolean; nombre: string; desde: string | null; total: number; }

// ── Alertas en Telegram: cada administrador vincula su propio celular ────────
export default function TelegramAlertas() {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [enlace, setEnlace] = useState<{ url: string; codigo: string; expiraMin: number } | null>(null);
  const [msg, setMsg] = useState('');

  async function cargar() {
    const r = await api<Estado>('/api/telegram');
    if (r.ok) setEstado(r.data as unknown as Estado);
  }
  useEffect(() => { cargar(); }, []);
  // Mientras espera que la persona abra el bot, revisa cada 3 s si ya quedó vinculada
  useEffect(() => {
    if (!enlace || estado?.vinculado) return;
    const t = setInterval(async () => {
      const r = await api<Estado>('/api/telegram');
      if (r.ok && (r.data as unknown as Estado).vinculado) {
        setEstado(r.data as unknown as Estado); setEnlace(null); setMsg('✅ ¡Telegram vinculado! Ya recibirás las ayudas en tu celular.');
      }
    }, 3000);
    return () => clearInterval(t);
  }, [enlace, estado?.vinculado]);

  async function generar() {
    setMsg('');
    const r = await api<{ enlace: string; codigo: string; expiraMin: number }>('/api/telegram/codigo', { method: 'POST' });
    if (r.ok) { const d = r.data as unknown as { enlace: string; codigo: string; expiraMin: number }; setEnlace({ url: d.enlace, codigo: d.codigo, expiraMin: d.expiraMin }); }
    else setMsg(`⚠️ ${r.data.error || 'No se pudo generar el código.'}`);
  }
  async function probar() {
    const r = await api('/api/telegram/prueba', { method: 'POST' });
    setMsg(r.ok ? '✅ Mensaje de prueba enviado. Revisa tu Telegram.' : `⚠️ ${r.data.error || 'No se pudo enviar.'}`);
  }
  async function quitar() {
    if (!window.confirm('¿Dejar de recibir las alertas en Telegram?')) return;
    const r = await api('/api/telegram', { method: 'DELETE' });
    if (r.ok) { setMsg('Listo: ya no recibirás alertas en Telegram.'); cargar(); }
  }

  return (
    <section className="card admin-section">
      <h2>📱 Alertas en Telegram</h2>
      <p className="admin-warn-txt">
        Recibe en tu celular, al instante, las ayudas que piden las asesoras (caja, categoría y mensaje), con botones para atenderlas: «Voy para allá», «Resuelto» y retener o soltar la caja.
        En el bot también puedes escribir <strong>/pendientes</strong> y <strong>/hoy</strong>.
      </p>

      {!estado ? <p className="admin-warn-txt">Cargando…</p> : !estado.activo ? (
        <p className="admin-msg-box admin-msg-box--info">
          ⏳ El bot todavía no está activo. El administrador del sistema debe crear el bot con <strong>@BotFather</strong> y
          poner su token en Render como <code>TELEGRAM_BOT_TOKEN</code>.
        </p>
      ) : estado.vinculado ? (
        <>
          <p className="admin-msg-box admin-msg-box--ok">
            ✅ Vinculado{estado.nombre ? ` al Telegram de ${estado.nombre}` : ''}{estado.desde ? ` desde el ${new Date(estado.desde).toLocaleDateString('es-CO')}` : ''}.
            Bot: <strong>@{estado.bot}</strong>
          </p>
          <div className="fn-fila">
            <button className="btn-gg-primary" onClick={probar}>🧪 Enviarme una prueba</button>
            <button className="btn btn-rose" onClick={quitar}>Dejar de recibir</button>
          </div>
        </>
      ) : enlace ? (
        <div className="tg-paso">
          <p><strong>1.</strong> Abre este enlace en tu celular (con Telegram instalado):</p>
          <a className="btn-gg-primary tg-enlace" href={enlace.url} target="_blank" rel="noopener noreferrer">📲 Abrir @{estado.bot}</a>
          <p><strong>2.</strong> Pulsa <strong>INICIAR / START</strong> en el bot. Listo: aquí se confirmará solo.</p>
          <p className="admin-warn-txt">Si lo abres desde otro equipo, escribe al bot: <code>/start {enlace.codigo}</code> · El código vence en {enlace.expiraMin} minutos y sirve una sola vez.</p>
        </div>
      ) : (
        <div className="fn-fila">
          <button className="btn-gg-primary" onClick={generar}>🔗 Vincular mi Telegram</button>
          {estado.total > 0 && <span className="admin-warn-txt">{estado.total} administrador(es) ya reciben alertas.</span>}
        </div>
      )}

      {msg && <p className={`admin-msg-box ${msg.startsWith('✅') ? 'admin-msg-box--ok' : msg.startsWith('⚠️') ? 'admin-msg-box--err' : 'admin-msg-box--info'}`} role="status">{msg}</p>}
    </section>
  );
}
