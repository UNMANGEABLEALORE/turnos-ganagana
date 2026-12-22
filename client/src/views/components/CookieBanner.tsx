import { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import './CookieBanner.css';

const COOKIE_CONSENT = 'gg_cookie_consent';

export default function CookieBanner() {
  const [visible, setVisible] = useState(false);
  const [expandido, setExpandido] = useState(false);   // en celular el texto largo va recortado: "Ver más"

  useEffect(() => {
    const consent = localStorage.getItem(COOKIE_CONSENT);
    if (!consent) setVisible(true);
  }, []);

  function aceptar() {
    localStorage.setItem(COOKIE_CONSENT, 'accepted');
    setVisible(false);
  }

  function rechazar() {
    localStorage.setItem(COOKIE_CONSENT, 'rejected');
    setVisible(false);
  }

  // La pantalla de la TV no usa la cookie de sesión y nadie la toca: ahí no se muestra el aviso (tapaba la parte de abajo)
  const { pathname } = useLocation();
  if (!visible || pathname.startsWith('/pantalla')) return null;

  return (
    <div className={`cookie-banner${expandido ? ' cookie-banner--abierto' : ''}`} role="dialog" aria-label="Aviso de cookies">
      <div className="cookie-banner-content">
        <span className="cookie-icon">🍪</span>
        <div className="cookie-text">
          <strong>Este sitio usa cookies</strong>
          <p>
            Usamos una cookie de sesión esencial (HttpOnly, segura) para mantener tu acceso
            al panel y a tu caja; sin ella no funcionan. El CAPTCHA (Google reCAPTCHA) y el ingreso con
            Google pueden usar cookies de esos servicios, y solo leen tu nombre y
            correo con tu autorización expresa en el formulario de acceso. No vendemos ni
            compartimos tus datos. Más información en la{' '}
            <a href="https://www.ganagana.com.co/cumplimiento-normativo/?tab=3"
               target="_blank" rel="noopener noreferrer">
              Política de Datos GanaGana
            </a>.
          </p>
          <button type="button" className="cookie-mas" onClick={() => setExpandido(!expandido)}>{expandido ? 'Ver menos' : 'Ver más'}</button>
        </div>
        <div className="cookie-btns">
          <button className="cookie-btn cookie-btn--accept" onClick={aceptar}>
            Aceptar
          </button>
          <button className="cookie-btn cookie-btn--reject" onClick={rechazar}>
            Rechazar
          </button>
        </div>
      </div>
    </div>
  );
}
