import { useEffect, useRef, useState } from 'react';

// ── Google reCAPTCHA v2 "No soy un robot" (el servidor también verifica cada respuesta) ──
const ID_SCRIPT = 'recaptcha-script';

export function useCaptcha(sitekey?: string) {
  const ref      = useRef<HTMLDivElement>(null);
  const widgetId = useRef<number | null>(null);
  const [token, setToken] = useState('');

  useEffect(() => {
    if (!sitekey) return;
    let vivo = true;
    function render() {
      // grecaptcha.render solo existe cuando el script terminó de cargar
      if (!vivo || !ref.current || widgetId.current !== null || typeof window.grecaptcha?.render !== 'function') return false;
      widgetId.current = window.grecaptcha.render(ref.current, {
        sitekey, theme: 'light',
        callback: (t: string) => setToken(t),
        'expired-callback': () => setToken(''),
        'error-callback': () => setToken('')
      });
      return true;
    }
    if (!document.getElementById(ID_SCRIPT)) {
      const s = document.createElement('script');
      s.id = ID_SCRIPT;
      s.src = 'https://www.google.com/recaptcha/api.js?render=explicit&hl=es-419';   // en español latino
      s.async = true; s.defer = true;
      document.head.appendChild(s);
    }
    if (!render()) {
      const t = setInterval(() => { if (render()) clearInterval(t); }, 300);
      return () => { vivo = false; clearInterval(t); };
    }
    return () => { vivo = false; };
  }, [sitekey]);

  return {
    ref, token,
    reset: () => {
      if (window.grecaptcha && widgetId.current !== null) window.grecaptcha.reset(widgetId.current);
      setToken('');
    }
  };
}
