# Turnero GanaGana — Sistema de turnos

Sistema de turnos para la oficina de **GanaGana (Ibagué, Tolima)**: las asesoras llaman turnos desde su caja,
una pantalla pública (Smart TV) los anuncia con voz y animaciones, y los administradores controlan todo desde un panel
con reportes, gestión de novedades y alertas al celular por Telegram.

> **Este es el único documento del proyecto.** Cada vez que haya un cambio, se actualiza la sección
> [Historial de cambios](#14-historial-de-cambios) siguiendo las instrucciones de [Cómo actualizar este README](#16-cómo-actualizar-este-readme).
> La misma documentación en texto normal (para leer o pasar a Word) está en `DOCUMENTACION.txt`.

| Dato | Valor |
|---|---|
| Versión actual | **2.2** (diciembre de 2026) |
| Autor y responsable | J.D.P. — analista y desarrollador de software (pasantía GanaGana) |
| En producción | https://turnos-ganagana.onrender.com |
| Repositorio | https://github.com/UNMANGEABLEALORE/turnos-ganagana |
| Horario de operación | 6:00 a. m. – 11:00 p. m. (hora de Colombia) |

---

## Contenido
1. [Direcciones](#1-direcciones)
2. [Qué hace el sistema](#2-qué-hace-el-sistema)
3. [Guía para asesoras (cajas)](#3-guía-para-asesoras-cajas)
4. [Pantalla pública (Smart TV)](#4-pantalla-pública-smart-tv)
5. [Guía para administradores](#5-guía-para-administradores)
6. [Reportes (dashboard)](#6-reportes-dashboard)
7. [Alertas por Telegram](#7-alertas-por-telegram)
8. [Tecnología y arquitectura](#8-tecnología-y-arquitectura)
9. [Datos: dónde y cuánto tiempo se guardan](#9-datos-dónde-y-cuánto-tiempo-se-guardan)
10. [Credenciales y variables de entorno](#10-credenciales-y-variables-de-entorno)
11. [Seguridad](#11-seguridad)
12. [Instalación, pruebas y despliegue](#12-instalación-pruebas-y-despliegue)
13. [Solución de problemas](#13-solución-de-problemas)
14. [Historial de cambios](#14-historial-de-cambios)
15. [Pendientes](#15-pendientes)
16. [Cómo actualizar este README](#16-cómo-actualizar-este-readme)

---

## 1. Direcciones

| Qué | Internet (Render) | Este computador |
|---|---|---|
| Inicio (elegir caja) | https://turnos-ganagana.onrender.com | http://localhost:3001 |
| Cajas 1 a 4 | https://turnos-ganagana.onrender.com/caja/1 … `/caja/4` | http://localhost:3001/caja/1 … `/caja/4` |
| Pantalla pública (TV) | https://turnos-ganagana.onrender.com/pantalla | http://localhost:3001/pantalla |
| Panel de administración | https://turnos-ganagana.onrender.com/admin | http://localhost:3001/admin |
| Reportes | https://turnos-ganagana.onrender.com/admin/reportes | http://localhost:3001/admin/reportes |

Desde otro equipo de la misma red local, cambia `localhost` por la IP del computador que tiene el servidor.
Se pueden crear hasta 12 cajas (`/caja/5` … `/caja/12`) desde el panel.

---

## 2. Qué hace el sistema

- **Turnos A00 → E99:** una letra (A, B, C, D o E) y dos números. Después de E99 vuelve a A00 (500 turnos por vuelta).
  La numeración **no se reinicia sola** al otro día: sigue el rollo de papel. El administrador puede fijar el número.
- **Cajas:** cada asesora llama el siguiente turno con un botón o la tecla **F9**. Una caja solo la usa un equipo a la vez.
- **Pantalla pública:** muestra **ACTUAL** (turno en atención), **DESPUÉS** (próximo número) y **ANTES** (turno anterior),
  con campanilla, voz en español latino ("Turno A cero uno. Diríjase a la caja número dos.") y animaciones.
- **Novedades:** la asesora reporta un inconveniente con su turno; el administrador lo resuelve y libera el turno.
- **Panel de administración:** estado en vivo, fijar número, cajas, administradores, actividad, novedades, configuración.
- **Reportes:** gráficos por día, mes y año (turnos, horas pico, cajas, ritmo, novedades) e impresión a PDF.
- **Alertas al celular:** Telegram avisa a los administradores cuando hay una novedad.
- **Siempre disponible:** si una caja pierde internet, la página sigue abierta y se reconecta sola sin perder turnos.

---

## 3. Guía para asesoras (cajas)

**Entrar**
1. Abre Chrome o Edge y entra al enlace de **tu** caja (por ejemplo `…/caja/2`). Guárdalo en favoritos.
2. No necesitas usuario ni contraseña. Si otro equipo ya tiene esa caja abierta, verás *"Caja X no disponible"*.

**Llamar al siguiente cliente**
- Pulsa **📣 Llamar siguiente turno** o la tecla **F9**. Aparece el confeti y el sello *✔ Turno llamado*;
  la TV lo anuncia con voz. Debajo ves *"Hoy has atendido N turnos"* (se reinicia cada día).

**Devolver turno**
- El botón **↩️ Devolver turno** se ve, pero está **deshabilitado** por decisión de la administración (la tecla F8 tampoco hace nada).
  Si te equivocas al llamar, reporta una novedad o avisa al administrador.

**Reportar una novedad** (el usuario no se presentó, problema con documentos, error en la atención…)
1. Pulsa **📝 Reportar novedad**. El turno y la caja salen solos.
2. Escribe qué pasó (o toca una frase sugerida) y pulsa **Enviar reporte**. **Esc** = cancelar.
3. El turno queda marcado **"⚠️ Con novedad"** y **no puedes llamar otro** hasta que el administrador lo resuelva.
   El número no se pierde ni avanza.
4. Cuando el administrador lo libere verás un aviso verde con su solución y continúas con **el mismo turno**.

**Si el computador es lento (todo en uno viejo)**
- Abre una vez tu caja con `?animaciones=no` al final (ejemplo: `…/caja/2?animaciones=no`). El equipo lo recuerda y la caja queda sin animaciones, más rápida. Para volver: `?animaciones=si`.
- En equipos con 2 núcleos o 4 GB de RAM o menos se activa solo.

**Señales**
- Punto verde *Conectada* = todo bien. *Sin conexión* o *Este equipo no tiene internet* = revisa el cable o el Wi-Fi;
  la caja se reconecta sola.
- *"El administrador liberó/eliminó esta caja"* = la cerraron desde el panel. Consulta con el administrador.

---

## 4. Pantalla pública (Smart TV)

1. Abre `/pantalla` en el navegador del televisor y pulsa **▶ Activar pantalla** una vez (los navegadores no dejan sonar sin ese toque).
2. Pon el navegador en pantalla completa y desactiva el **apagado automático / ahorro de energía** del televisor.
3. Con cada turno nuevo: aviso grande a pantalla completa (2,6 s), confeti corto, borde amarillo que parpadea dos veces (ayuda a
   personas con dificultad auditiva), campanilla y la voz **dos veces como máximo**. Si llegan varios turnos seguidos se dicen en orden.
4. El reloj está en formato 12 horas (5:54:09 PM). Muestra el logo oficial de GanaGana.
5. Si sale el botón rojo *"El navegador bloqueó la voz"*, tócalo una vez.
6. Muchos navegadores de televisor **no traen voz**: la pantalla lo avisa y anuncia solo con campanilla y en grande.
   Para tener voz, conecta al TV un dispositivo con Chrome (Chromecast con Google TV, Fire TV, mini-PC o portátil por HDMI).
7. Si el sistema operativo tiene activado *reducir movimiento*, las animaciones se apagan.

---

## 5. Guía para administradores

**Entrar:** `/admin` → usuario y contraseña → autorizar el tratamiento de datos → *Acceder al panel*.
Tras varios intentos fallidos hay que esperar unos minutos. La sesión dura 8 horas; usa **🚪 Salir** en equipos compartidos.
Mientras Render no tenga las claves de hCaptcha, se entra sin captcha (ver [Seguridad](#11-seguridad)).

**Lo que hay en el panel**

| Sección | Para qué |
|---|---|
| 🔔 Alerta de novedades | Aparece sola arriba cuando una asesora reporta algo. *Ver novedades* lleva a la gestión. |
| Operación del día | Si los datos están en Supabase, hora de Colombia, enlaces de cada caja y de la TV. |
| Estado en tiempo real | Tarjeta por caja (conectada, último turno, turnos de hoy, novedad) y de la pantalla. ⏸/▶ activa o desactiva; 🔓 libera la caja. |
| Contador global | Turnos de hoy y próximo número. |
| Gestión de novedades | Tabla con turno, caja, hora, descripción y estado. *Gestionar* → escribir solución → *Guardar estado* o **RESOLVER Y LIBERAR TURNO** (conserva el mismo número). Filtro *Historial completo*. |
| Fijar número actual | Escribe el próximo turno (ej. `C23`) para que coincida con el rollo de papel. Solo letras A–E. |
| Cajas | *Agregar Caja N* (hasta 12, con enlace para copiar) o quitar la última (si alguien la usa, se le cierra al instante). |
| Reiniciar contador | Vuelve a A00 (también con Ctrl+Shift+R). Úsalo solo si estás seguro. |
| Configuración | Nombre del establecimiento, volumen, silencio y reinicio diario automático (apagado por defecto). |
| Historial de turnos | Últimos turnos llamados. |
| Mi cuenta | Cambiar contraseña y vincular Google / GitHub. |
| 📱 Alertas en Telegram | Vincular tu celular para recibir las novedades. |
| Administradores | Solo el principal crea o elimina administradores (nombre real, usuario 4–24, contraseña 8+). Al eliminar uno, su sesión se cierra al instante. |
| Actividad | Quién entró y qué cambió, con fecha y hora (90 días). El principal ve a todos; los demás solo lo suyo. |
| 📊 Reportes | Botón arriba a la derecha → dashboard con gráficos. |

Estados de una novedad: **Pendiente de revisión** (naranja) → **En revisión** (azul) → **Solucionado** (verde, la caja sigue retenida) →
**Liberado** (gris, la caja continúa). Las novedades nunca se borran.

---

## 6. Reportes (dashboard)

`/admin/reportes` (solo administradores). Arriba: **Día / Mes / Año**, selector de fecha, flechas ‹ › y *Hoy*.

- **Indicadores:** turnos atendidos (con % frente al periodo anterior), hora pico, caja con más turnos,
  minutos promedio entre llamados y novedades (abiertas y tiempo de resolución).
- **Gráficos:** turnos por hora/día/mes comparados con el periodo anterior · turnos por caja · ritmo de atención por caja ·
  horas con más gente y días de la semana (en mes y año) · novedades por estado y por tipo.
- **🖨️ Imprimir / PDF:** saca el reporte limpio. Se actualiza solo cada minuto.
- Los datos salen de Supabase, que guarda los turnos **1 año**. Sin base de datos solo hay 7 días.
  Los reportes por mes y año empezaron a acumular datos el 2 de diciembre de 2026.

---

## 7. Alertas por Telegram

**Qué llega al celular:** *🔔 Nueva novedad* (turno, caja, hora, descripción y enlace al panel) y *✅ Novedad resuelta*
(quién liberó y la solución). Comandos del bot: `/pendientes`, `/hoy` (resumen del día) y `/salir`.

**Activarlo (una sola vez)**
1. En Telegram, escribe a **@BotFather** → `/newbot` → nombre y usuario (debe terminar en `bot`) → copia el **token**.
   Opcional: `/setuserpic` (logo), `/setdescription` y `/setcommands`.
2. En Render → *Environment* (o el Environment Group del servicio) agrega `TELEGRAM_BOT_TOKEN` y redespliega.
   En los *Logs* debe aparecer `📱 Telegram: bot @TuBot activo`.
3. **El token va solo en Render.** Telegram deja escuchar un bot en un servidor a la vez; si también lo pones en tu PC, se pierden mensajes.

**Vincular a cada administrador:** panel → *Mi cuenta* → **📱 Alertas en Telegram** → *Vincular mi Telegram* → abrir el enlace
en el celular → *INICIAR*. El panel confirma solo. *Enviarme una prueba* comprueba que llega.
El código sirve una vez y vence en 10 minutos (también se puede escribir al bot `/start CÓDIGO`).

**Seguridad:** solo reciben alertas los chats vinculados con un código del panel; si alguien más le escribe, el bot no da información.
Si un administrador bloquea el bot o lo eliminan, se desvincula solo. El token nunca se escribe en el registro.

---

## 8. Tecnología y arquitectura

| Parte | Tecnología |
|---|---|
| Servidor | Node.js 18+ · Express 4 · Socket.IO 4 (tiempo real) |
| Cliente | React 18 · TypeScript 5 · Vite 5 · React Router 6 · Chart.js 4 (solo en reportes) |
| Base de datos | Supabase (PostgreSQL) en producción · archivo JSON sin base de datos · PGlite en las pruebas |
| Hospedaje | Render (plan gratuito), despliegue automático desde GitHub |
| Voz | SpeechSynthesis del navegador (es-CO / es-MX) |
| Alertas | Bot de Telegram (API oficial, long polling) |

Arquitectura **MVC** en el servidor y en el cliente:

```
PROJEC GANAGANA/
├── README.md                    ← este documento (el único)
├── DOCUMENTACION.txt            ← la misma documentación en texto normal (se crea desde este README)
├── docs/                        ← generar-documentacion.js (crea DOCUMENTACION.txt)
├── credenciales/                ← secretos locales (Git los ignora; solo se suben ejemplo.env y ejemplo.administradores.json)
├── render.yaml                  ← configuración del servicio en Render
├── iniciar.bat                  ← arranque en Windows (instala, compila y abre el navegador)
├── package.json                 ← scripts de la raíz (start, build, test)
│
├── server/                      ← Node.js + Express + Socket.IO
│   ├── index.js                     arranque: HTTP(S), Socket.IO, carga de datos, apagado ordenado
│   ├── app.js                       aplicación Express (middlewares, rutas y la app React compilada)
│   ├── config/                      entorno.js · credenciales.js (lee /credenciales) · postgres.js (conexión y tablas)
│   ├── models/                      M — datos y reglas de negocio
│   │   ├── store.js                     memoria + archivo JSON + sincronización con Postgres
│   │   ├── turno.model.js               contador, historial, estado, turnos de hoy, devolver
│   │   ├── configuracion.model.js       ajustes, cajas, clave de sesión
│   │   ├── administrador.model.js       administradores (clave cifrada) y super administrador
│   │   ├── presencia.model.js           equipos conectados y ocupación de cajas
│   │   ├── actividad.model.js           reporte de acciones de los administradores (90 días)
│   │   ├── novedad.model.js             novedades de las asesoras
│   │   ├── estadistica.model.js         datos del dashboard (día, mes, año)
│   │   └── telegram.model.js            chats de Telegram vinculados y códigos
│   ├── controllers/                 C — reciben la petición y usan los modelos
│   │   ├── auth · administradores · config · turno · caja · sistema · actividad   (HTTP)
│   │   ├── novedad · reporte · telegram                                           (HTTP)
│   │   └── socket.controller.js                                                   (tiempo real)
│   ├── routes/                      auth.routes.js · api.routes.js
│   ├── middlewares/                 seguridad.js (CSP, HTTPS, límites) · autenticacion.js · errores.js
│   ├── services/                    captcha · oauth (Google/GitHub) · tiempoReal (Socket.IO) · jornada · telegram
│   ├── utils/                       sesion.js (cookies, firmas, scrypt) · validaciones.js · turno.js · direccion.js
│   ├── database/esquema.sql         copia de referencia de las tablas (el servidor las crea solo)
│   └── tests/                       pruebas · seguridad · operacion · telegram · navegador
│
└── client/                      ← React 18 + TypeScript + Vite
    ├── public/                      icono.png · logo-ganagana.png (logo oficial) · sw.js (modo sin internet)
    ├── dist/                        app compilada (se sube a Git: Render la sirve tal cual)
    └── src/
        ├── main.tsx                     rutas, transición entre páginas y efectos
        ├── models/                      M — tipos, formato de turno (A00–E99), validaciones, colores de cajas
        ├── controllers/                 C — api, socket, useSocket, useCaptcha, voz, efectos
        └── views/                       V — lo que ve el usuario
            ├── pages/                       Selector, Caja, Pantalla, Admin, Reportes (+ su CSS)
            ├── admin/                       Login, Panel y sus secciones (Novedades, Telegram, Actividad…)
            ├── components/                  CookieBanner, ReportarNovedad, Grafico
            └── styles/                      global · tema-vivo · animaciones · animaciones-pro
```

**Flujo de un llamado:** la caja emite `llamar_turno` por Socket.IO → `socket.controller` valida que ese equipo ocupe la caja,
que no tenga novedad abierta y el anti-rebote → `turno.model.asignarTurno` → se guarda en memoria, en el archivo y en Postgres →
el servidor emite `nuevo_turno` a todos → la TV anima y anuncia.

**Animaciones (modo liviano):** pensadas para computadores viejos. Solo hay animaciones cortas que ocurren una vez (al entrar a una página o al llamar un turno), animando solo movimiento y transparencia; no hay animaciones en bucle, desenfoques ni efectos que sigan al mouse. Archivos: `styles/animaciones.css` y `styles/animaciones-pro.css`.
**Modo sin animaciones:** `main.tsx` agrega la clase `sin-animaciones` si el equipo es débil (2 núcleos o menos, o 4 GB de RAM o menos) o si se abrió con `?animaciones=no` (se guarda en el equipo; `?animaciones=si` lo quita). En ese modo no hay animaciones, confeti, aviso grande ni ondas, y los gráficos salen sin animar. La prueba `npm run test:rendimiento --prefix server` mide los dos modos con un procesador 6 veces más lento.

**Estilos:** el panel administrativo conserva sus colores originales. El tema vivo y todas las animaciones solo se aplican a las
clases `.tema-vivo` (cajas y TV), `.anim-inicio` (inicio) y `.rp-pagina` (reportes).

---

## 9. Datos: dónde y cuánto tiempo se guardan

En producción todo va a **Supabase** (`DATABASE_URL`). Sin base de datos se usa `server/data/store.json` (en Render se borra al reiniciar).
Las tablas se crean solas al arrancar y todas tienen **RLS activado** (la API pública de Supabase no puede leerlas).

| Tabla | Qué guarda | Cuánto tiempo |
|---|---|---|
| `contador` | El próximo número de turno (una fila) | Nunca se borra |
| `turnos` | Cada turno llamado: número, caja y hora | **1 año** (365 días). En memoria solo los últimos 7 días |
| `configuracion` | Nombre, volumen, estado de cajas, cantidad de cajas | Siempre |
| `administradores` | Usuarios del panel (clave cifrada con scrypt) | Siempre |
| `actividad` | Qué hizo cada administrador | 90 días |
| `novedades` | Reportes de las asesoras con su solución | Siempre (historial) |
| `telegram_destinos` | Qué administrador recibe alertas en qué chat | Hasta que se desvincule |

Dos cajas **no pueden recibir el mismo número**: Node.js asigna cada turno en un solo paso. Si la base de datos falla, el turnero sigue
con el archivo local y sube los turnos cuando vuelve la conexión; el contador nunca retrocede.

---

## 10. Credenciales y variables de entorno

**Nada secreto está en el código.** En tu PC van en la carpeta `credenciales/` (ignorada por Git); en Render, en *Environment*.

| Archivo local | Contenido |
|---|---|
| `credenciales/.env` | Las variables de abajo (copia `ejemplo.env` como `.env`) |
| `credenciales/administradores.json` | Administradores iniciales (copia `ejemplo.administradores.json`). Si no existe, se crea el principal con una contraseña aleatoria |
| `credenciales/sesion.secret` | Clave para firmar sesiones (se crea sola) |

| Variable | Para qué | ¿Obligatoria? |
|---|---|---|
| `DATABASE_URL` | Conexión a Supabase (*Connect → Transaction pooler*) | Sí en producción |
| `SESSION_SECRET` | Firmar las sesiones (Render la genera) | Recomendada |
| `PUBLIC_URL` | Dirección pública (enlaces de Telegram, Google, GitHub) | Recomendada |
| `HCAPTCHA_SITEKEY`, `HCAPTCHA_SECRET` | Captcha real en el login | No (sin ellas el captcha está desactivado en Render) |
| `TELEGRAM_BOT_TOKEN` | Alertas por Telegram | No |
| `GOOGLE_CLIENT_ID/SECRET`, `GITHUB_CLIENT_ID/SECRET` | Entrar con Google / GitHub | No |
| `ADMIN_PRINCIPAL_USER/NAME/PASSWORD/EMAIL/GITHUB` | Administrador inicial si no hay `administradores.json` | No |
| `RETENER_TURNOS_DB_DIAS`, `RETENER_TURNOS_DIAS` | Días que se guardan los turnos en la base (365) y en memoria (7) | No |

No pongas `DATABASE_URL` ni `TELEGRAM_BOT_TOKEN` en tu PC mientras Render esté funcionando con los mismos valores.

---

## 11. Seguridad

- Contraseñas cifradas con **scrypt**; sesión en cookie **HttpOnly, firmada, de 8 horas**.
- Bloqueo tras varios intentos fallidos de inicio de sesión (máx. 5 por minuto); los intentos quedan en *Actividad*.
- **hCaptcha:** con las dos claves es obligatorio; en tu PC usa las claves de prueba; en Render, sin claves, está **desactivado**
  (decisión del dueño) y se entra con usuario y contraseña. Al poner las claves se activa solo.
- Consultas SQL parametrizadas; RLS en todas las tablas; validación de cada dato en el navegador y en el servidor.
- Cabeceras de seguridad (CSP, HSTS, X-Frame-Options, nosniff), HTTPS obligatorio en producción, CORS cerrado,
  WebSocket solo desde el mismo sitio, límite contra inundación de eventos, errores sin detalles internos.
- Solo el equipo que ocupa una caja puede llamar, devolver o reportar desde ella; el servidor decide caja y turno.
- Las funciones de novedades, reportes y Telegram exigen sesión de administrador (401 sin ella).

---

## 12. Instalación, pruebas y despliegue

**En Windows:** doble clic en `iniciar.bat` (instala, compila y abre http://localhost:3001).

**Manual**
```bash
npm install --prefix server
npm install --prefix client
npm run build --prefix client      # revisa los tipos de TypeScript y compila React en client/dist
node server/index.js               # todo en http://localhost:3001
```
Desarrollo del cliente con recarga en vivo: `npm run dev --prefix client` (puerto 5173).

**Pruebas automáticas** (usan puertos y datos temporales; no tocan tus datos)
```bash
npm test                              # lógica, seguridad, operación diaria y Telegram
npm run test:navegador --prefix server   # navegador real (Edge o Chrome)
```

| Suite | Qué revisa | Resultado (v2.1) |
|---|---|---|
| `pruebas.js` | Formato A–E, voz, validaciones, credenciales, exclusividad de caja, rutas | 107 |
| `seguridad.js` | Ataques (SQL, inyección, fuerza bruta, inundación, cabeceras), cortes y datos dañados | 65 |
| `operacion.js` | Reinicio diario, Supabase (PGlite), fijar número, cajas, actividad, novedades, reportes | 102 |
| `telegram.js` | Bot contra un Telegram simulado: vinculación, alertas, comandos, seguridad | 24 |
| `navegador.js` | F9/F8, TV (Antes/Actual/Después, logo), novedades, panel, reportes, consola sin errores | 44 |
| `rendimiento.js` | Caja y TV en un PC 6 veces más lento: fluidez, congelamientos y tiempo en mostrar el turno (`npm run test:rendimiento --prefix server`) | 7 |

**Despliegue en Render**
1. Cambios en el cliente: `npm run build --prefix client` (Render sirve `client/dist` tal como está en Git).
2. `git add -A` → `git commit -m "..."` → `git push origin main`. Render despliega solo en 2–3 minutos.
3. Configuración del servicio (ver `render.yaml`): build `npm install --prefix server`, start `node server/index.js`,
   chequeo de salud `/api/salud`. Las variables van en *Environment* o en el Environment Group del servicio.
4. Comprobar: `/api/salud` debe responder `{"turnos":"postgres","administradores":"postgres"}`.

---

## 13. Solución de problemas

| Problema | Solución |
|---|---|
| Render tarda ~30 s en abrir | El plan gratis se duerme sin visitas. Espera y recarga. |
| Veo la versión anterior | Recarga con **Ctrl + F5**. |
| La caja se traba (PC viejo / todo en uno) | Abre la página una vez con `?animaciones=no` al final. El equipo lo recuerda. |
| *"Caja X no disponible"* | Otro equipo la tiene abierta. Espera ~15 s o pide al administrador *Liberar caja*. |
| La caja no deja llamar | Revisa si tiene una novedad pendiente o si está desactivada. |
| La TV no suena | Toca *Activar pantalla* o el botón rojo; sube el volumen. Si el TV no tiene voz, usa un dispositivo con Chrome. |
| No entro al admin | Revisa usuario y contraseña; espera unos minutos si hubo muchos intentos. |
| El panel dice "Desconectado" | Recarga la página; revisa internet. |
| Reportes sin datos de meses anteriores | Los turnos se guardan 1 año desde el 2 de diciembre de 2026; antes se borraban a los 7 días. |
| Telegram: "El bot todavía no está activo" | Falta `TELEGRAM_BOT_TOKEN` en Render o está mal copiado (revisa los Logs). |
| Telegram: no llegan alertas | *Enviarme una prueba*; vuelve a vincular; revisa que el token no esté también en tu PC. |
| "Los turnos NO están en una base de datos permanente" | Falta o falló `DATABASE_URL`. Revisa Render → Environment. |

---

## 14. Historial de cambios

Formato: versión — fecha — qué cambió. El más reciente arriba.

### 2.2 — diciembre de 2026 · Modo liviano para computadores viejos
- Las animaciones se dejaron básicas porque los PC de las asesoras se trababan: se quitaron la aurora, las burbujas, los rayos y el haz de luz giratorio, la inclinación 3D y el efecto imán, los brillos y pulsos en bucle y todos los desenfoques.
- Se conservan, cortas y de una sola vez: entrada de cada página, número nuevo, confeti al llamar (8 piezas), sello *Turno llamado*, aviso grande del turno en la TV (fondo sólido), números de Después/Antes y la onda al hacer clic.
- Los reportes también quedaron sin fondos animados ni destellos.
- El número de la caja pasó a color sólido (el degradado en un texto tan grande era lo que más trababa) y el botón *Asignando…* ya no tiene franjas animadas.
- En la TV el reloj se redibuja solo, sin redibujar toda la pantalla cada segundo.
- **Modo sin animaciones** para todo en uno: automático en equipos débiles o con `?animaciones=no`. Medido con un procesador 6 veces más lento: ~57 cuadros/s y congelamientos de máx. ~0,1 s (con animaciones básicas: ~44 cuadros/s y tirones de ~0,3–0,4 s al anunciar).
- Nueva prueba `rendimiento.js`.
- El panel admin (*Operación del día* y *Agregar caja*) ya entrega los enlaces de las cajas con `?animaciones=no`; la TV (televisores nuevos) se deja con animaciones.

### 2.1 — 2 de diciembre de 2026 · Depuración y documentación
- Depuración: se quitaron imports y funciones sin usar (cliente y servidor), restos del selector de voz y estilos de botones eliminados.
- Se borraron archivos que ya no se usan: guías sueltas (`GUIA_TURNERO.md`, `docs/GUIA_*.md`, `credenciales/LEEME.md`),
  el Word viejo y el script de migración a Supabase (ya se usó; queda en el historial de Git).
- `.kiro/` (configuración del editor) ya no se sube a Git.
- README único con toda la historia y la documentación completa en texto normal (`DOCUMENTACION.txt`).

### 2.0 — 2 de diciembre de 2026 · Versión de lanzamiento
- **Login:** el captcha queda desactivado en Render mientras no haya claves de hCaptcha (se activa solo al ponerlas).
- **Animaciones pro:** entrada a pantalla completa con cada turno en la TV, aurora, haz de luz giratorio, números que voltean,
  inclinación 3D, botón imán, ondas al clic, transiciones entre páginas.
- **Alertas por Telegram:** vinculación con código de un solo uso, comandos `/pendientes`, `/hoy`, `/salir`; tabla `telegram_destinos`.
- **Dashboard de reportes** con gráficos por día, mes y año; los turnos se guardan **1 año** en Supabase (antes 7 días).
- **Más animaciones:** burbujas, confeti al llamar, ondas en la caja destacada, logo y reloj animados, inicio animado.
- **Devolver turno** deshabilitado (el botón se ve; F8 no hace nada).
- **TV:** títulos ANTES / ACTUAL / DESPUÉS (con los datos correctos), sin botón ni selector de voz, logo oficial de GanaGana.
- **Novedades por turno:** la asesora reporta; el panel recibe la alerta al instante; el administrador gestiona y libera; tabla `novedades`.
- **Letras A–E** (antes A–Z) y **tema vivo** con los colores de GanaGana más brillantes en cajas y TV (el panel admin no cambia).
- Devolver turno con F8 y confirmación; caja o administrador eliminado se cierra al instante; contador de turnos de hoy;
  nombre del dueño solo con iniciales (J.D.P.); hora de la TV en AM/PM; hCaptcha seguro en producción.

### 1.3 — 18 de noviembre de 2026 · Producción con Supabase
- Fijar número actual, cajas nuevas desde el panel (hasta 12) con su enlace y reporte de actividad de los administradores (90 días).
- Base de datos **Supabase (Postgres)**: contador en tabla propia que nunca se depura, turnos, configuración y administradores; RLS; migración.
- Voz en fila: dos turnos seguidos se dicen completos y en orden, máximo 2 veces. Reinicio diario a A00 apagado por defecto (turnos de papel).
- Producción en Render: estado de operación en el panel, aviso de Smart TV sin voz, `/api/salud`, reinicio diario con hora de Colombia
  (se probaron MySQL/XAMPP y TiDB antes de pasar a Supabase).

### 1.2 — 13 de noviembre de 2026 · Seguridad, MVC y voz
- Voz que lee el turno como se ve (A01), dos veces, con voces de Colombia o México; arreglo de la voz bloqueada; Render despierto.
- Seguridad y resiliencia: 404 en JSON, errores sin detalles, anti-inundación, WebSocket solo del mismo sitio, respaldo de datos,
  modo sin internet (service worker) y pruebas de ataque.
- Arquitectura **MVC** en servidor y cliente; limpieza de archivos.
- Super administrador fijo (clave cifrada); escala automática en cualquier pantalla; **TypeScript** en el cliente;
  validaciones; credenciales fuera del código.
- Turnos con letra (A00–Z99), llamado por voz, una caja por equipo, pruebas automáticas.
- Login con la paleta oficial de GanaGana, varios administradores, CAPTCHA verificado en el servidor, Google y GitHub, sonido más fuerte.

### 1.0 — 1 de noviembre de 2026 · Primera versión
- Sistema de turnos con 4 cajas, pantalla pública y panel de administración; datos en un archivo JSON.
- Cliente compilado incluido en el repositorio y `render.yaml` para desplegar en Render.

---

## 15. Pendientes

- [ ] Poner `HCAPTCHA_SITEKEY` y `HCAPTCHA_SECRET` en Render para volver a activar el captcha.
- [ ] Vincular el Telegram de cada administrador (el token ya está en Render).
- [ ] Cambiar la contraseña del administrador principal por una más larga (*Mi cuenta*).
- [ ] Fijar el número real del rollo de papel en el panel antes de abrir.
- [ ] Probar la voz y las animaciones en la Smart TV real.
- [ ] Hacer privado el repositorio de GitHub (el historial antiguo tiene datos del dueño).

---

## 16. Cómo actualizar este README

1. Al terminar un cambio, agrega una entrada **arriba** del [Historial de cambios](#14-historial-de-cambios):
   ```markdown
   ### 2.3 — DD de mes de AAAA · Título corto
   - Qué cambió, en una línea por cambio (lo que ve el usuario primero; lo técnico después).
   ```
   Sube la versión: cambio pequeño o arreglo → `2.2 → 2.3`; cambio grande o algo que cambia la forma de trabajar → `2.x → 3.0`.
2. Actualiza la tabla del inicio (versión y fecha) y cualquier sección afectada (guías, tablas, variables, pruebas).
3. Marca o agrega tareas en [Pendientes](#15-pendientes).
4. Vuelve a crear `DOCUMENTACION.txt` (texto normal, sale de este README):
   ```bash
   node docs/generar-documentacion.js
   ```
   Para pasarlo a Word: copia y pega; las tablas vienen separadas por tabulaciones
   (en Word: seleccionarlas → *Insertar → Tabla → Convertir texto en tabla*).
5. Sube todo junto: `git add -A && git commit -m "..." && git push origin main`.
