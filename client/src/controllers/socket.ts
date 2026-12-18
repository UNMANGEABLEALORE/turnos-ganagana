import { io, type Socket } from 'socket.io-client';

/**
 * En desarrollo (Vite con proxy): URL vacía → el proxy redirige al servidor local.
 * En red local (otro PC): mismo host pero puerto 3001.
 * En producción (Render/internet): misma URL del sitio, sin puerto extra.
 */
function getServerUrl(): string {
  // Variable de entorno explícita (para casos especiales)
  if (import.meta.env.VITE_SERVER_URL) {
    return import.meta.env.VITE_SERVER_URL;
  }

  // En desarrollo con Vite, el proxy maneja /socket.io → localhost:3001
  if (import.meta.env.DEV) {
    return '';
  }

  // En producción: el servidor Express sirve todo desde la misma URL
  return window.location.origin;
}

const socket: Socket = io(getServerUrl(), {
  autoConnect: true,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 5000,
  transports: ['websocket', 'polling']
});

/**
 * Reconecta el socket. El servidor lee la cookie de sesión de la asesora al CONECTAR, así que después de entrar
 * o salir hay que reconectar para que el servidor vea la sesión nueva (o la ausencia de sesión).
 */
export function reconectarSocket() {
  socket.disconnect();
  socket.connect();
}
export default socket;
