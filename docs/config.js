// Configuración de la página de estado pública (GitHub Pages).
// La "clave pública" de Supabase está hecha para usarse en páginas web: solo deja LEER el historial
// del vigilante (las tablas tienen seguridad por filas). Supabase → Project Settings → API Keys →
// "Publishable key" (sb_publishable_…) o la "anon public" (eyJ…). Pégala abajo y sube el cambio a GitHub.
window.ESTADO_CONFIG = {
  supabaseUrl: 'https://hbpnssghppfzbbqjgvkk.supabase.co',
  supabaseClavePublica: 'PEGA_AQUI_LA_CLAVE_PUBLICA',
  turnero: 'https://turnos-ganagana.onrender.com'
};
