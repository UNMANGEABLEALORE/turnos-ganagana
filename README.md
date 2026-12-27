# Turnero GanaGana — Sistema de turnos

Sistema de turnos para la oficina de **GanaGana (Ibagué, Tolima)**: las asesoras llaman turnos desde su caja,
una pantalla pública (Smart TV) los anuncia con voz y animaciones, y los administradores controlan todo desde un panel
con reportes, ayuda de las cajas (con ticket automático en GLPI) y alertas al celular por Telegram.

> **Este es el único documento del proyecto.** Cada vez que haya un cambio, se actualiza la sección
> [Historial de cambios](#14-historial-de-cambios) siguiendo las instrucciones de [Cómo actualizar este README](#16-cómo-actualizar-este-readme).
> La misma documentación en texto normal (para leer o pasar a Word) está en `DOCUMENTACION.txt`.

| Dato | Valor |
|---|---|
| Versión actual | **2.23** (diciembre de 2026) |
| Autor y responsable | J.D.P. — analista y desarrollador de software (pasantía GanaGana) |
| En producción | https://turnos-ganagana.onrender.com |
| Repositorio | https://github.com/UNMANGEABLEALORE/turnos-ganagana |
| Horario de operación | 5:30 a. m. – 10:00 p. m. (hora de Colombia; se configura en el panel → *Seguridad y horario*) |

---

## Contenido
1. [Direcciones](#1-direcciones)
2. [Qué hace el sistema](#2-qué-hace-el-sistema)
3. [Guía para asesoras (cajas)](#3-guía-para-asesoras-cajas)
4. [Pantalla pública (Smart TV)](#4-pantalla-pública-smart-tv)
5. [Guía para administradores](#5-guía-para-administradores)
6. [Reportes (dashboard)](#6-reportes-dashboard)
7. [Alertas por Telegram](#7-alertas-por-telegram)
8. [Tecnología y arquitectura](#8-tecnología-y-arquitectura) · [8.1 Servicios y planes](#81-servicios-externos-y-planes-que-usamos) · [8.2 Traspaso a la empresa](#82-traspasar-las-cuentas-a-la-empresa)
9. [Datos: dónde y cuánto tiempo se guardan](#9-datos-dónde-y-cuánto-tiempo-se-guardan)
10. [Credenciales y variables de entorno](#10-credenciales-y-variables-de-entorno)
11. [Seguridad](#11-seguridad)
12. [Instalación, pruebas y despliegue](#12-instalación-pruebas-y-despliegue)
13. [Solución de problemas, monitoreo y guía de emergencia](#13-solución-de-problemas-monitoreo-y-guía-de-emergencia)
14. [Historial de cambios](#14-historial-de-cambios)
15. [Pendientes](#15-pendientes)
16. [Cómo actualizar este README](#16-cómo-actualizar-este-readme)
17. [Plan y registro de pruebas (QA)](#17-plan-y-registro-de-pruebas-qa)

---

## 1. Direcciones

| Qué | Internet (Render) | Este computador |
|---|---|---|
| Inicio (elegir caja) | https://turnos-ganagana.onrender.com | http://localhost:3001 |
| Cajas 1 a 4 | https://turnos-ganagana.onrender.com/caja/1 … `/caja/4` | http://localhost:3001/caja/1 … `/caja/4` |
| Pantalla pública (TV) | https://turnos-ganagana.onrender.com/pantalla | http://localhost:3001/pantalla |
| Panel de administración | https://turnos-ganagana.onrender.com/admin | http://localhost:3001/admin |
| Reportes | https://turnos-ganagana.onrender.com/admin/reportes | http://localhost:3001/admin/reportes |
| Estado del sistema | https://turnos-ganagana.onrender.com/admin/estado | http://localhost:3001/admin/estado |
| Estado externo (funciona aunque Render caiga) | https://unmangeablealore.github.io/turnos-ganagana/ | — |

Desde otro equipo de la misma red local, cambia `localhost` por la IP del computador que tiene el servidor.
Se pueden crear hasta 20 cajas (`/caja/5` … `/caja/20`) desde el panel.

---

## 2. Qué hace el sistema

- **Turnos A00 → E99:** una letra (A, B, C, D o E) y dos números. Después de E99 vuelve a A00 (500 turnos por vuelta).
  La numeración **no se reinicia sola** al otro día: sigue el rollo de papel. El administrador puede fijar el número.
- **Cajas:** cada asesora llama el siguiente turno con un botón o la tecla **F9**, y puede volver a llamar el mismo turno con **F8**. Una caja solo la usa un equipo a la vez.
- **Pantalla pública:** muestra **ACTUAL** (turno en atención), **DESPUÉS** (próximo número) y **ANTES** (turno anterior),
  con campanilla, voz en español latino ("Turno A cero uno. Diríjase a la caja número dos.") y animaciones.
- **Ayuda:** la asesora toca **🆘 Ayuda**, elige el tipo y envía (un solo paso). Llega a Telegram con botones, queda registrada y, si GLPI está conectado, se crea su ticket sola. Según la categoría, la caja se detiene o sigue atendiendo.
- **Panel de administración:** estado en vivo, fijar número, cajas, administradores, actividad, ayudas, configuración.
- **Reportes:** gráficos por día, mes y año (turnos, horas pico, cajas, ritmo, ayudas) e impresión a PDF.
- **Alertas al celular:** Telegram avisa a los administradores cuando una caja pide ayuda, con botones para atenderla.
- **Siempre disponible:** si una caja pierde internet, la página sigue abierta y se reconecta sola sin perder turnos.

---

## 3. Guía para asesoras (cajas)

**Registrarte (una sola vez)**
1. Abre el enlace de tu caja con `?acceso=1` (por ejemplo `…/caja/2?acceso=1`) y pulsa **No tengo cuenta · Registrarme**. *(Cuando el administrador activa \\Exigir cédula y PIN\\, el enlace normal ya muestra esta pantalla; el `?acceso=1` sirve para registrarse antes de activarlo.)*
2. Escribe tu **cédula** (solo números), tu **nombre y apellido** y crea tu **PIN de 4 números** (4 casillas; sin 0000, 1234 ni los últimos 4 de tu cédula).
   Autoriza el tratamiento de datos y pulsa **Enviar solicitud**. Un administrador debe **aprobarte** antes de que puedas entrar.

**Entrar**
1. Abre el enlace de **tu** caja (guárdalo en favoritos) y escribe tu **cédula y tu PIN de 4 números**, y pulsa **Entrar** (o la tecla Enter). Si abres la página de inicio, te lleva directo a tu caja.
   *(Solo si el administrador activó "Exigir cédula y PIN"; si no, la caja abre directo.)*
2. La sesión **se queda abierta** (aunque cierres el navegador o apagues el equipo) hasta que pulses **Salir** (arriba a la derecha). Si compartes equipo con otra asesora, **pulsa Salir al terminar tu turno**: si no, la que llegue entra con tu nombre.
3. **Cada asesora tiene SU caja:** la primera que abres queda como la tuya y **no puedes usar otra** (ni saliendo y volviendo a entrar). Tampoco puedes abrir una caja que ya es de otra asesora, aunque esté libre: el administrador te asigna una. Si abres el enlace de otra caja, el sistema te lleva a la tuya y, con tu sesión abierta, no aparece el botón *← Inicio*. Para cambiarte de caja, pídeselo al administrador.
   Si otra asesora tiene tu caja abierta, verás *"Caja X no disponible"* con su nombre.
4. ¿Olvidaste el PIN? Pulsa **¿Olvidaste tu PIN?**, escribe tu cédula y se avisa al administrador (panel y Telegram). Él confirma que eres tú y te da un **PIN temporal**; al entrar eliges uno nuevo.
5. Fuera del **horario de servicio** la caja muestra *"Turnero fuera de servicio"* y se reactiva sola cuando abre.

**Llamar al siguiente cliente**
- Pulsa **📣 Llamar siguiente turno** o la tecla **F9**. Aparece el confeti y el sello *✔ Turno llamado*;
  la TV lo anuncia con voz. Debajo ves *"Hoy has atendido N turnos"* (se reinicia cada día).

**Devolver turno**
- El botón **↩️ Devolver turno** se ve, pero está **deshabilitado** por decisión de la administración (la tecla F8 tampoco hace nada).
  Si te equivocas al llamar, pide ayuda o avisa al administrador.

**Pedir ayuda** (falla del sistema, problema con documentos, necesitas a alguien en la caja…) — reemplaza al antiguo "Reportar novedad"
1. Pulsa **🆘 Ayuda** (arriba a la derecha). Caja y turno salen solos; **puedes pedirla aunque no tengas un turno en atención**.
2. Toca el tipo de ayuda. Si quieres, cuéntanos más (en **Otro** es obligatorio). **No escribas cédulas ni datos personales del cliente.**
3. Pulsa **Enviar ayuda** (o **Ctrl + Enter**; **Esc** cancela). Con eso ya está: no hay que reportarlo en otro lado,
   a los administradores les llega a Telegram y, si GLPI está conectado, **el ticket se crea solo**.
4. Verás qué pasa: *"⏳ Esperando a que un administrador la tome"* y luego *"🙋 Laura va para tu caja"*.
5. Si el tipo de ayuda dice **⛔ Detiene tu caja**, no puedes llamar otro turno hasta que un administrador la resuelva o la suelte;
   en las demás **sigues atendiendo**. Cuando la resuelvan verás un aviso verde.
6. Solo puedes tener **una ayuda abierta** a la vez y hay una espera de 30 segundos entre una y otra.
**Si el computador es lento (todo en uno viejo)**
- Abre una vez tu caja con `?animaciones=no` al final (ejemplo: `…/caja/2?animaciones=no`). El equipo lo recuerda y la caja queda sin animaciones, más rápida. Para volver: `?animaciones=si`.
- En equipos con 2 núcleos o 4 GB de RAM o menos se activa solo.

**Señales**
- Punto verde *Conectada* = todo bien. *Sin conexión* o *Este equipo no tiene internet* = revisa el cable o el Wi-Fi;
  la caja se reconecta sola.
- *"El administrador liberó/eliminó esta caja"* = la cerraron desde el panel. Consulta con el administrador.

---

## 4. Pantalla pública (Smart TV)
**Dos televisores en la sala** (probado con dos navegadores a la vez: cambian de turno con menos de 0,01 s de diferencia y muestran exactamente lo mismo, también después de una ráfaga, de recargar o de quedarse sin internet):
- **TV 1 (principal):** `/pantalla` → se ve y **habla**. **TV 2:** `/pantalla?voz=no` → se ve igual, **sin voz ni campanilla** (si las dos hablan, las voces se desfasan y se oye **eco**). La TV 2 muestra abajo a la izquierda "🔇 solo pantalla".
- Con `herramientas/instalar-inicio-tv.bat` eliges en cada equipo si es la **TV 1**, la **TV 2**, o si **un mismo computador tiene las dos** (dos monitores: la 2 se abre en el segundo monitor). A mano: `pantalla-tv.bat`, `pantalla-tv.bat 2` o `pantalla-tv.bat 2 monitor`.
- En el panel → *Seguridad y horario* → **4. Pantallas de la sala** pon **2**. Así el estado del sistema y Telegram avisan si se apaga una ("Falta 1 pantalla"), si ninguna tiene voz o si las dos hablan (eco).

**Sonido de aviso** (suena antes de la voz cada vez que se llama un turno): se elige en el panel → *Configuración general* → **Sonido al llamar un turno**.
Al elegir uno suena en ese computador; con **▶ Escuchar** se repite y con **Probar llamado completo** suena igual que en la TV (sonido + voz). Pulsa **Guardar cambios** para que la TV lo use.
| Opción | Cómo suena |
|---|---|
| **Ding-dong** (por defecto) | Dos notas, como en bancos y aeropuertos (~2 s) |
| **Aviso de tres tonos** | Tres notas que suben, como un anuncio por altavoz (~2 s) |
| **Campana suave** | Una campanada larga y tranquila (~2,3 s) |
| **Marimba** | Dos notas cortas y alegres (~0,8 s) |
| **Campanilla anterior** | El sonido que tenía antes el turnero (~1,1 s) |
| **Sin sonido** | Solo la voz |
La voz espera a que termine el sonido (no se pisan). Los sonidos se generan en el navegador (no hay archivos que descargar) y pasan por un compresor: suenan fuerte sin distorsionar.

**Voz en cada navegador** (probado en este proyecto con Edge, Chrome y Opera GX, con ventana, llamando un turno real):
| Navegador | Voz que usa | Cómo suena |
|---|---|---|
| **Microsoft Edge** (recomendado) | *Salomé*, Colombia, voz natural en línea (o Gonzalo, Dalia, Jorge…) | **Latina, clara y natural**. No hay que instalar nada |
| **Google Chrome** / **Opera GX** | Las voces **de Windows** | Si Windows solo tiene voces de España (Helena, Laura, Pablo), suena **con acento de España**. La pantalla lo avisa |
Para que Chrome y Opera GX hablen **latino**, instala en Windows la voz **Español (México)**: doble clic en `herramientas/instalar-voz-latina.bat`
(pide permiso de administrador y tarda unos minutos) o a mano en *Configuración → Hora e idioma → Idioma y región → Agregar un idioma → Español (México) → Texto a voz*.
Después cierra el navegador por completo y vuelve a abrir `/pantalla`. La voz se dice al **volumen máximo** del navegador (el volumen final lo pone el **parlante de la TV**: súbelo ahí).

1. **Se activa sola (desde v2.6):** `/pantalla` entra directo a los turnos, sin botón.
   - **Equipo Windows conectado a la TV (recomendado):** copia la carpeta `herramientas/` y haz doble clic **una vez** en
     `instalar-inicio-tv.bat`. Desde ahí, cada vez que el equipo enciende, se abre Edge a **pantalla completa y con permiso de sonido**
     (voz y campanilla sin tocar nada). Para abrirla a mano: `pantalla-tv.bat`. Para salir: **Alt + F4**.
   - **Otro navegador:** si bloquea el sonido, aparece arriba el aviso *"🔇 Toca la pantalla o presiona cualquier tecla"*; con el primer
     toque, clic o tecla del control remoto la voz queda activa.
2. Desactiva el **apagado automático / ahorro de energía** del televisor y del equipo.
3. Con cada turno nuevo: aviso grande a pantalla completa (2,6 s), confeti corto, borde amarillo que parpadea dos veces (ayuda a
   personas con dificultad auditiva), campanilla y la voz **dos veces como máximo**. Si llegan varios turnos seguidos se dicen en orden.
4. El reloj está en formato 12 horas (5:54:09 PM). Muestra el logo oficial de GanaGana.
5. Si sale el aviso *"🔇 Toca la pantalla…"*, toca la pantalla o una tecla una vez (con pantalla-tv.bat no aparece).
6. Muchos navegadores de televisor **no traen voz**: la pantalla lo avisa y anuncia solo con campanilla y en grande.
   Para tener voz, conecta al TV un dispositivo con Chrome (Chromecast con Google TV, Fire TV, mini-PC o portátil por HDMI).
7. Si el sistema operativo tiene activado *reducir movimiento*, las animaciones se apagan.

---

## 5. Guía para administradores

**Entrar:** `/admin` → usuario y contraseña → autorizar el tratamiento de datos → *Acceder al panel*.
También con **Google** (solo si tu correo de Google está vinculado en *Mi cuenta*; ver [5.2](#52-activar-entrar-con-google-una-sola-vez)).
¿Se te olvidó la contraseña? → [5.1](#51-olvidaste-tu-contraseña).
Tras varios intentos fallidos hay que esperar unos minutos. La sesión dura 8 horas; usa **🚪 Salir** en equipos compartidos.
Mientras Render no tenga las claves de Google reCAPTCHA, se entra sin captcha (cómo activarlo: [5.3](#53-activar-el-captcha-google-recaptcha-una-sola-vez)).

**Asesoras y seguridad** (secciones nuevas del panel)
- **Asesoras:** aprobar o rechazar las solicitudes, asignar o cambiar **su caja** (lista *Su caja*; vacía = la primera caja **sin dueña** que abra será la suya; si le das a una asesora la caja de otra, a la otra se le quita sola), desactivar, **restablecer PIN** (el temporal se muestra una sola vez) y ver en qué caja está cada una y sus turnos de hoy. La cédula no se guarda: solo se ven los 3 últimos dígitos.
- **Seguridad y horario:**
  1. **Exigir cédula y PIN** para abrir una caja (pide al menos una asesora aprobada). Con la variable `ASESORAS_OBLIGATORIO=si/no` en Render queda fijo y no se puede cambiar desde el panel.
  2. **Horario de servicio** (hora de Colombia), por ejemplo 5:30 a. m. a 10:00 p. m. Fuera de horario no se llaman turnos ni se piden ayudas; la TV muestra *Fuera de servicio*. El panel siempre funciona.
  3. **Red autorizada:** lista de IP de la oficina (o rangos como `190.1.2.0/24`). Con la restricción activa, cajas, TV y registro de asesoras solo funcionan desde esas IP. **Actívala estando en la oficina** y con su IP en la lista (botón *Agregar mi IP*). El panel no se bloquea. Si la oficina no tiene IP fija, no la actives: cuando cambie la IP, las cajas dejarían de funcionar.

**Lo que hay en el panel**

| Sección | Para qué |
|---|---|
| 🆘 Alerta de ayudas | Aparece sola arriba cuando una asesora pide ayuda. *Ver ayudas* lleva a la gestión. |
| Operación del día | Si los datos están en Supabase, hora de Colombia, enlaces de cada caja y de la TV. |
| Estado en tiempo real | Tarjeta por caja (conectada, último turno, turnos de hoy, ayuda) y de la pantalla. ⏸/▶ activa o desactiva; 🔓 libera la caja. |
| Contador global | Turnos de hoy y próximo número. |
| Ayudas de las cajas | Tabla con caja, turno, categoría, mensaje, estado, quién atiende y el ticket de GLPI. *Gestionar* → **🙋 Voy para allá**, **🔒 Retener / 🔓 Soltar caja** o **✅ RESOLVER** (con cómo se resolvió). Filtro *Historial completo*. |
| Categorías de ayuda | Debajo de las ayudas: las categorías que ve la asesora, cuáles **detienen la caja** y cuáles piden mensaje obligatorio. Máximo 8; las cajas ven los cambios al instante. |
| Fijar número actual | Escribe el próximo turno (ej. `C23`) para que coincida con el rollo de papel. Solo letras A–E. |
| Cajas | *Agregar Caja N* (hasta 20, con enlace para copiar) o quitar la última (si alguien la usa, se le cierra al instante). |
| Reiniciar contador | Vuelve a A00 (también con Ctrl+Shift+R). Úsalo solo si estás seguro. |
| Configuración | Nombre del establecimiento, volumen, silencio y reinicio diario automático (apagado por defecto). |
| Historial de turnos | Últimos turnos llamados. |
| Mi cuenta | Cambiar contraseña y vincular tu correo de Google. Al cambiar la contraseña se cierran tus sesiones en otros equipos. |
| 📱 Alertas en Telegram | Vincular tu celular para recibir las ayudas (con botones). |
| Administradores | Solo el principal crea, elimina o **restablece la contraseña** de otros administradores (nombre real, usuario 4–24, contraseña 8+). Al eliminar o restablecer, sus sesiones se cierran al instante. |
| Actividad | Quién entró y qué cambió, con fecha y hora (90 días). El principal ve a todos; los demás solo lo suyo. |
| 📊 Reportes | Botón arriba a la derecha → dashboard con gráficos. |

Estados de una ayuda: **Esperando** (naranja) → **En camino** (azul, ya la tomó un administrador) → **Resuelta** (gris). Las ayudas nunca se borran.
Las ayudas antiguas ("novedades" de versiones anteriores) siguen en el historial; las que estaban abiertas siguen deteniendo su caja hasta resolverlas.

### 5.4 Conectar GLPI (para que el ticket se cree solo)
Sin esto todo funciona igual (la ayuda llega a Telegram y queda registrada); GLPI solo agrega el ticket automático.
**Lo hace el área de sistemas de GanaGana (quien administra GLPI)**; las claves van directo a Render, nunca por el chat.
1. **¿GLPI es alcanzable desde internet?** Render está en la nube: si GLPI solo existe dentro de la red de la oficina, Render no puede llegar.
   Hay que publicarlo de forma segura (https) o usar otra salida. En producción la dirección **debe empezar por `https://`**.
2. En GLPI: *Configuración → General → API* → **Habilitar la API REST** y habilitar el acceso con **token de usuario**.
   En *Clientes de la API* crea uno para el turnero y copia su **token de aplicación**.
3. Crea un **usuario de servicio** (ej. `turnero`) con permiso para **crear tickets** y copia su **token de API** (*Preferencias → Claves de acceso remoto*).
4. En Render → Environment Group → agrega: `GLPI_URL` (ej. `https://glpi.miempresa.com`), `GLPI_APP_TOKEN` y `GLPI_USER_TOKEN`.
   Opcionales: `GLPI_ENTIDAD_ID` (entidad de los tickets), `GLPI_CATEGORIA_ID` (categoría por defecto) y `GLPI_TIPO` (1 incidente, 2 solicitud).
5. **Prueba la conexión sin molestar a nadie:** en el panel, *Ayudas de las cajas* → botón **🎫 Probar GLPI**. Abre sesión y crea **un ticket de PRUEBA** (título "[Turnero] PRUEBA de conexión"); te dice el número o **en qué paso falló** (configuración, conexión y tokens, o crear el ticket). Después ciérralo en GLPI. Máximo 3 pruebas por minuto.
6. Pide también una ayuda de prueba desde una caja: en el panel (*Ayudas de las cajas*) aparece la columna **GLPI** con `🎫 #número`.
   Si dice *error (reintenta)*, el servidor lo vuelve a intentar solo cada minuto (hasta 5 veces); el mensaje del error está en los *Logs* de Render.
**Qué se envía:** título `[Turnero] Caja N · categoría`, caja, turno (o "sin turno"), hora, categoría, si la caja quedó detenida y el mensaje de la asesora
(escapado). Urgencia alta si detiene la caja. Al tomarla o resolverla se agrega un **seguimiento** al ticket con el nombre del administrador.
**Importante:** la integración se probó contra un GLPI **simulado** que sigue la API oficial; la primera vez contra el GLPI real puede pedir un ajuste
(por ejemplo, la entidad o la categoría ITIL). Revisa el primer ticket de prueba.

---

## 6. Reportes (dashboard)

`/admin/reportes` (solo administradores). Arriba: **Día / Mes / Año**, selector de fecha, flechas ‹ › y *Hoy*.

- **Indicadores:** turnos atendidos (con % frente al periodo anterior), hora pico, caja con más turnos,
  minutos promedio entre llamados y ayudas (abiertas y tiempo de resolución).
- **Gráficos:** turnos por hora/día/mes comparados con el periodo anterior · turnos por caja · ritmo de atención por caja ·
  horas con más gente y días de la semana (en mes y año) · ayudas por estado y por categoría.
- **🖨️ Imprimir / PDF:** saca el reporte limpio. Se actualiza solo cada minuto.
- Los datos salen de Supabase, que guarda los turnos **1 año**. Sin base de datos solo hay 7 días.
  Los reportes por mes y año empezaron a acumular datos el 2 de diciembre de 2026.

---

## 7. Alertas por Telegram

**Qué llega al celular:** *🆘 Ayuda pedida en el turnero* (caja, turno, categoría, hora, mensaje y enlace al panel) **con botones**:
**🙋 Voy para allá** (la deja asignada a ti y la asesora lo ve), **✅ Resuelto**, y **🔒 Retener / 🔓 Soltar caja**.
Cuando alguien toca un botón, el mensaje se actualiza **en el celular de todos** (nadie la atiende dos veces). Si en 2 minutos nadie la toma,
el aviso **se repite** (hasta 5 veces). Solo los chats vinculados pueden usar los botones.
Comandos del bot: `/pendientes` (ayudas sin resolver), `/hoy` (resumen del día) y `/salir`.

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
| Cliente | React 18 · TypeScript 5 · Vite 7 · React Router 7 · Chart.js 4 (solo en reportes) |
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
│   │   ├── novedad.model.js             ayudas de las asesoras (antes "novedades"; el código conserva el nombre)
│   │   ├── estadistica.model.js         datos del dashboard (día, mes, año)
│   │   └── telegram.model.js            chats de Telegram vinculados y códigos
│   ├── controllers/                 C — reciben la petición y usan los modelos
│   │   ├── auth · administradores · config · turno · caja · sistema · actividad   (HTTP)
│   │   ├── novedad (ayudas) · reporte · telegram                                  (HTTP)
│   │   └── socket.controller.js                                                   (tiempo real)
│   ├── routes/                      auth.routes.js · api.routes.js
│   ├── middlewares/                 seguridad.js (CSP, HTTPS, límites) · autenticacion.js · errores.js
│   ├── services/                    captcha · oauth (Google) · tiempoReal (Socket.IO) · jornada · telegram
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
            ├── admin/                       Login, Panel y sus secciones (Ayudas, Telegram, Actividad…)
            ├── components/                  CookieBanner, PedirAyuda, Grafico
            └── styles/                      global · tema-vivo · animaciones · animaciones-pro
```

**Flujo de un llamado:** la caja emite `llamar_turno` por Socket.IO → `socket.controller` valida que ese equipo ocupe la caja,
que no tenga una ayuda que la detenga y el anti-rebote → `turno.model.asignarTurno` → se guarda en memoria, en el archivo y en Postgres →
el servidor emite `nuevo_turno` a todos → la TV anima y anuncia.

**Animaciones (modo liviano):** pensadas para computadores viejos. Solo hay animaciones cortas que ocurren una vez (al entrar a una página o al llamar un turno), animando solo movimiento y transparencia; no hay animaciones en bucle, desenfoques ni efectos que sigan al mouse. Archivos: `styles/animaciones.css` y `styles/animaciones-pro.css`.
**Modo sin animaciones:** `main.tsx` agrega la clase `sin-animaciones` si el equipo es débil (2 núcleos o menos, o 4 GB de RAM o menos) o si se abrió con `?animaciones=no` (se guarda en el equipo; `?animaciones=si` lo quita). En ese modo no hay animaciones, confeti, aviso grande ni ondas, y los gráficos salen sin animar. La prueba `npm run test:rendimiento --prefix server` mide los dos modos con un procesador 6 veces más lento.

**Estilos:** el panel administrativo conserva sus colores originales. El tema vivo y todas las animaciones solo se aplican a las
clases `.tema-vivo` (cajas y TV), `.anim-inicio` (inicio) y `.rp-pagina` (reportes).

### 8.1 Servicios externos y planes que usamos
Precios oficiales en dólares, revisados en diciembre de 2026 ([render.com/pricing](https://render.com/pricing),
[render.com/docs/free](https://render.com/docs/free), [supabase.com/pricing](https://supabase.com/pricing)). Pueden cambiar: revisar cada año.

| Servicio | Para qué | Plan actual | Costo |
|---|---|---|---|
| **Render** | Servidor del turnero (`turnos-ganagana`, Web Service Node, `render.yaml`) | Workspace **Hobby** + instancia **Free** | $0 |
| **Supabase** | Base de datos Postgres (turnos, admins, reportes 1 año) y vigilante externo | **Free** | $0 |
| **GitHub** | Código (repositorio público) y página de estado externa (GitHub Pages) | Free | $0 |
| **Google Cloud** | "Continuar con Google" (OAuth, app en modo *Prueba*) | Gratis | $0 |
| **Google reCAPTCHA** | Casilla "No soy un robot" | Gratis (v2) | $0 |
| **Telegram** | Bot de alertas `@TurneroGanaGanaBot` | Gratis | $0 |

**Render: cómo es nuestro plan**
- **Workspace Hobby ($0/mes):** 1 usuario, hasta 25 servicios, 5 GB de transferencia al mes (luego $0,15/GB), 500 min de compilación
  al mes, 2 dominios propios, HTTPS y protección DDoS, logs de 7 días, soporte por chat y correo.
- **Instancia Free ($0):** 512 MB de RAM y 0,1 CPU.
  - Se **duerme tras 15 minutos sin visitas** y tarda **≈ 1 minuto** en despertar. En el turnero esto **no pasa**: el vigilante externo
    (Supabase) consulta `/api/salud` cada 10 s y lo mantiene despierto.
  - **750 horas gratis al mes por workspace.** Despierto 24/7 usa ≈ 720–744 h: alcanza justo para **un solo** servicio gratis.
    No crear otro servicio Free en este workspace, o se acaban las horas y Render suspende todo hasta el mes siguiente.
  - El disco se borra en cada reinicio (por eso los datos viven en Supabase). Render puede reiniciarlo en cualquier momento.
  - Sin disco persistente, sin escalar a varias instancias, solo vuelve a las 2 últimas versiones.
- **Si se necesita más (recomendado para producción formal):** cambiar la instancia a **Starter ($7/mes, 512 MB, sin dormirse y sin
  límite de horas)**. Si la empresa quiere varios usuarios administrando Render: workspace **Pro ($25/mes + instancia)**, con usuarios
  ilimitados, 25 GB de transferencia y logs de 14 días. Total típico para empresa: **$7/mes** (solo Starter) o **$32/mes** (Pro + Starter).

**Supabase Free:** 500 MB de base de datos, 5 GB de transferencia, 2 proyectos activos, **sin copias de seguridad automáticas**, se
pausa tras 1 semana sin actividad (el turnero lo usa a diario, así que no se pausa). **Pro: $25/mes** (8 GB, copias diarias de 7 días,
nunca se pausa). Recomendado si la empresa necesita respaldo de los reportes.

### 8.2 Traspasar las cuentas a la empresa
Hoy todas las cuentas están a nombre personal del desarrollador. Para que el proyecto quede de GanaGana:

1. **Crear un correo de la empresa** (ej. `sistemas.turnero@…`), con 2FA activado. Será el dueño de todo; el desarrollador queda solo
   como invitado o se retira.
2. **Render:** *Account Settings* → cambiar el correo de la cuenta por el de la empresa (Render lo permite) y poner contraseña + 2FA.
   Si se entra con GitHub o Google, primero agregar el correo de la empresa como forma de entrar. El servicio, la URL y las variables
   no cambian.
3. **GitHub:** crear una cuenta u organización de la empresa → en el repositorio *Settings → General → Transfer ownership*.
   Después: en Render, *Settings → Build & Deploy* → volver a conectar el repositorio; y actualizar la dirección de GitHub Pages en
   `client/src/views/pages/EstadoPage.tsx`, `server/database/vigilante.sql` (`pagina_estado`) y este README.
4. **Supabase:** crear una organización con el correo de la empresa → en el proyecto *Settings → General → Transfer project*.
   `DATABASE_URL` no cambia.
5. **Google Cloud (OAuth):** *IAM* → agregar el correo de la empresa como **Propietario**; en *Google Auth Platform → Información de la
   marca* cambiar el correo de asistencia; luego quitar el correo personal.
6. **reCAPTCHA:** https://www.google.com/recaptcha/admin → ⚙️ del sitio → *Propietarios* → agregar el correo de la empresa; quitar el personal.
7. **Telegram:** en @BotFather, *Bot Settings → Transfer Ownership* a la cuenta de Telegram de la empresa (si no aparece, crear un bot nuevo
   con esa cuenta y cambiar `TELEGRAM_BOT_TOKEN` en Render).
8. **Turnero:** crear un administrador principal de la empresa con su Gmail vinculado; cambiar o quitar el Gmail personal de las cuentas
   del desarrollador; cada admin vincula su propio Telegram.
9. **Al terminar:** generar secretos nuevos (Google, reCAPTCHA, token de Telegram si cambió) y guardarlos solo en Render.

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
| `novedades` | Ayudas de las asesoras: categoría, quién la atendió, solución y ticket de GLPI (antes "novedades") | Siempre (historial) |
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
| `PUBLIC_URL` | Dirección pública (enlaces de Telegram y regreso desde Google) | Recomendada |
| `RECAPTCHA_SITEKEY`, `RECAPTCHA_SECRET` | Google reCAPTCHA v2 en el login y en *¿Olvidaste tu contraseña?* (guía en 5.3) | No (sin ellas el captcha está desactivado en Render) |
| `TELEGRAM_BOT_TOKEN` | Alertas por Telegram | No |
| `GLPI_URL`, `GLPI_APP_TOKEN`, `GLPI_USER_TOKEN` | Ticket automático en GLPI al pedir ayuda (guía en 5.4). Opcionales: `GLPI_ENTIDAD_ID`, `GLPI_CATEGORIA_ID`, `GLPI_TIPO` | No (sin ellas, GLPI queda apagado) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Entrar con Google (guía en 5.2). GitHub ya no se usa: `GITHUB_CLIENT_*` se puede borrar | No |
| `ASESORAS_OBLIGATORIO` | `si`/`no`: fija "Exigir cédula y PIN" desde Render (si no existe, se activa desde el panel) | No |
| `PIN_SECRET`, `CEDULA_SECRET` | Claves propias para cifrar los PIN y las huellas de cédula (si no existen se usa `SESSION_SECRET`; **si cambian, todos los PIN se restablecen**) | No |
| `HORARIO_DESDE`, `HORARIO_HASTA` | Horario en que la vigilancia espera ver la TV y las cajas (06:00–23:00 por defecto; si el panel tiene horario de servicio activo, manda ese) | No |
| `MANTENIMIENTO_TOKEN` | Token largo (24+ caracteres) para activar el modo actualización con `herramientas/parche.js` (mismo valor aquí y en `credenciales/.env`) | No (sin él, solo desde el panel) |
| `CORS_ORIGIN` | Orígenes extra permitidos (separados por coma); por defecto CORS está cerrado | No |
| `LIMITE_API_MINUTO`, `MAX_CONEXIONES_IP` | Peticiones por minuto (600) y conexiones en vivo por IP (60) antes de frenar | No |
| `TZ_TURNERO` | Zona horaria del reinicio diario (`America/Bogota`) | No |
| `DATABASE_SSL_CA`, `SSL_KEY`, `SSL_CERT` | Certificado de Supabase / HTTPS propio en red local | No |
| `ADMIN_PRINCIPAL_USER/NAME/PASSWORD/EMAIL` | Administrador inicial si no hay `administradores.json` | No |
| `RETENER_TURNOS_DB_DIAS`, `RETENER_TURNOS_DIAS` | Días que se guardan los turnos en la base (365) y en memoria (7) | No |

No pongas `DATABASE_URL` ni `TELEGRAM_BOT_TOKEN` en tu PC mientras Render esté funcionando con los mismos valores.

---

## 11. Seguridad

- Contraseñas cifradas con **scrypt**; sesión en cookie **HttpOnly, firmada, de 8 horas**.
- Bloqueo tras varios intentos fallidos de inicio de sesión (máx. 5 por minuto); los intentos quedan en *Actividad*.
- **Salir** anula la sesión en el servidor: una cookie copiada deja de servir al instante.
- **Asesoras:** cédula + **PIN de 4 números**. La cédula no se guarda (solo una huella cifrada y los 3 últimos dígitos); el PIN se cifra con scrypt **y una clave secreta del servidor**;
  los PIN fáciles están prohibidos; el bloqueo por cédula se alarga (5 min → 30 min → 2 h → 12 h → 24 h). La sesión se guarda en la base de datos (solo la huella del código) y dura hasta **Salir**
  (o el cierre automático opcional). Registro con aprobación del administrador, límites por IP, red autorizada opcional y respaldo descargable sin claves.
- No existe ninguna cuenta fija en el código. Si una cuenta guardada todavía tiene la contraseña que estuvo publicada en el repositorio
  (cuenta `JUAN-PORRAS`, v2.5 y anteriores), al arrancar se bloquea con una clave aleatoria; se recupera con Telegram, Google o
  *Restablecer clave* desde otro principal.
- Dependencias: `npm audit` da **0 vulnerabilidades** en servidor y cliente (desde la 2.14: React Router 7, Vite 7, ws actualizado).
- La sesión lleva una huella de la contraseña: al cambiarla, recuperarla o restablecerla, **todas** las sesiones anteriores de esa cuenta se cierran.
- Recuperación de contraseña: código de 6 dígitos por Telegram, de un solo uso, 10 min, 5 intentos, sin revelar qué usuarios existen (sección 5.1).
- Google: solo correos verificados por Google y vinculados a un administrador; `state` aleatorio en cookie HttpOnly contra CSRF.
- **Google reCAPTCHA v2** (casilla *No soy un robot*, verificado en el servidor): con las dos claves es obligatorio; en tu PC usa las claves de prueba; en Render, sin claves, está **desactivado**
  (decisión del dueño) y se entra con usuario y contraseña. Al poner las claves se activa solo.
- Consultas SQL parametrizadas; RLS en todas las tablas; validación de cada dato en el navegador y en el servidor.
- Cabeceras de seguridad (CSP, HSTS, X-Frame-Options, nosniff), HTTPS obligatorio en producción, CORS cerrado,
  WebSocket solo desde el mismo sitio, límite contra inundación de eventos, errores sin detalles internos.
- Solo el equipo que ocupa una caja puede llamar, devolver o reportar desde ella; el servidor decide caja y turno.
- Las funciones de ayudas, reportes y Telegram exigen sesión de administrador (401 sin ella). Los botones de Telegram solo funcionan en chats vinculados.
- El texto de la asesora se escapa en Telegram, en el panel y en GLPI (no se puede inyectar formato ni HTML). Los tokens de GLPI nunca salen en los logs.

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

| Suite | Qué revisa | Resultado (v2.9) |
|---|---|---|
| `pruebas.js` | Formato A–E, voz, validaciones, credenciales, exclusividad de caja, rutas | 106 |
| `seguridad.js` | Ataques (SQL, inyección, fuerza bruta, inundación, cabeceras), cortes y datos dañados, tope de conexiones por equipo | 66 |
| `operacion.js` | Reinicio diario, Supabase (PGlite), fijar número, cajas, actividad, novedades, reportes, volver a llamar | 110 |
| `telegram.js` | Bot contra un Telegram simulado: vinculación, ayudas con botones, recordatorio, comandos, seguridad, avisos del vigilante interno | 38 |
| `vigilante.js` | Vigilante externo de Supabase con pg_net y pg_cron simulados: caída, aviso, recuperación, permisos | 17 |
| `ayuda.js` | **Pedir ayuda**: base de datos antigua (migración), con y sin turno, categorías que detienen o no la caja, tomar / retener / soltar / resolver, categorías editables, reportes y reinicio | 45 |
| `glpi.js` | **GLPI simulado**: ticket automático, texto escapado, seguimientos, reintentos sin duplicar, tokens malos, seguridad de la dirección | 28 |
| `recuperacion.js` | Recuperar contraseña por Telegram, restablecer (principal), cierre de sesiones, solo Google (GitHub eliminado), límites, contraseñas publicadas, cookie copiada tras *Salir* | 89 |
| `estres.js` | **Pruebas tiranas** (ver [17](#17-plan-y-registro-de-pruebas-qa)): carrera de 4 cajas, fuzzing, saltarse la interfaz, inundación, avalancha de conexiones, fuga de memoria, 1025 peticiones raras, carga y apagón brusco, ráfaga de "volver a llamar" | 38 |
| `masiva.js` | **Uso masivo**: 24 asesoras (20 en caja + 4 de relevo) desde la misma IP: registro, inicio de jornada, 20 cajas llamando sin parar con 2 TV, PIN equivocados, cambio de turno y corte de red (`npm run test:masiva --prefix server`) | 45 |
| `navegador.js` | F9/F8, TV (Antes/Actual/Después, logo), novedades, panel, reportes, página de estado, login (Google y recuperar contraseña), pantalla que se activa sola, reCAPTCHA, volver a llamar (F8), pedir ayuda (botón arriba a la derecha), consola sin errores | 68 |
| `rendimiento.js` | Caja y TV en un PC 6 veces más lento: fluidez, congelamientos y tiempo en mostrar el turno (`npm run test:rendimiento --prefix server`) | 7 |

**Despliegue en Render**
1. Cambios en el cliente: `npm run build --prefix client` (Render sirve `client/dist` tal como está en Git).
2. `git add -A` → `git commit -m "..."` → `git push origin main`. Render despliega solo en 2–3 minutos.
3. Configuración del servicio (ver `render.yaml`): build `npm install --prefix server`, start `node server/index.js`,
   chequeo de salud `/api/salud`. Las variables van en *Environment* o en el Environment Group del servicio.
4. Comprobar: `/api/salud` debe responder `{"turnos":"postgres","administradores":"postgres"}`.

---

## 13. Solución de problemas, monitoreo y guía de emergencia
**Hacer un cambio sin que nada se corrompa ("parche" / modo actualización):**
1. `node herramientas/parche.js on 10 "Mejoras en la pantalla"` (o en el panel → *Seguridad y horario* → **5. Modo actualización** → *Activar*).
   Las cajas, las TV y el inicio muestran la pantalla amarilla de GanaGana **"Estamos actualizando tu turnero N%"** (el % es aproximado: tiempo transcurrido ÷ minutos estimados, nunca pasa de 97 %).
   El servidor **no acepta turnos, "volver a llamar", ayudas, registros ni inicios de sesión de asesoras**; el panel de administración sigue funcionando.
2. Haz el cambio, prueba y sube (`git push`). El modo se guarda en Supabase: sigue activo después del reinicio del despliegue.
3. Cuando Render publique la versión nueva: `node herramientas/parche.js off` (o *Terminar actualización* en el panel). Las pantallas **se recargan solas** con la versión nueva.
- Si se olvida apagarlo, **se apaga solo** al llegar al tope (60 min por defecto). Telegram avisa al activarlo y al apagarlo, y queda en *Actividad*.
- El comando necesita `MANTENIMIENTO_TOKEN` con el **mismo valor** en `credenciales/.env` y en Render (Environment Group). Sin él, usa el botón del panel.
- `node herramientas/parche.js estado` dice si está activo.

**El despliegue falla en Render con "no open ports" o "El arranque falló":** en *Logs* busca la última línea `⏳ Arranque: …` sin su `✔`: ese es el paso que se trabó.
Si dice *Supabase no respondió al arrancar*, entra a Supabase (puede estar pausado o en mantenimiento) y luego *Manual Deploy → Deploy latest commit*. La versión anterior sigue funcionando mientras tanto.

### 13.1 Cómo se vigila el turnero (3 capas)

| Capa | Dónde vive | Cada cuánto | Qué revisa | Cómo avisa |
|---|---|---|---|---|
| **Vigilante interno** | Dentro del servidor (Render) | 30 s | Base de datos, tiempo real, TV y cajas (en horario 6 a. m.–11 p. m.), memoria, Telegram, ayudas | Telegram a todos los admins vinculados (falla confirmada en 2 revisiones ≈ 30–60 s, y "funcionando otra vez") |
| **Vigilante externo** | Supabase (`pg_cron` + `pg_net`), **fuera de Render** | 10 s | Que `/api/salud` responda | Telegram a todos los admins vinculados tras 2 fallas seguidas (≈ 20–30 s) y al volver |
| **Respaldo** (opcional) | UptimeRobot (gratis) | 5 min | Que el sitio responda | Correo / app de UptimeRobot (por si Supabase también se cae) |

**Dónde ver el estado**
- **`/admin/estado`** (botón **🩺 Estado** en el panel): detalle de cada parte, cajas, línea de tiempo de 24 h, últimos avisos,
  **🔄 Revisar ahora** y **📋 Copiar diagnóstico**. Se actualiza sola cada 30 s. Si Render está caído, esta página tampoco abre.
- **Página de estado externa:** https://unmangeablealore.github.io/turnos-ganagana/ (GitHub Pages + Supabase). **Abre aunque Render esté caído.**
  Muestra si el turnero responde, la línea de 24 h, la disponibilidad y las caídas recientes con su duración.

Revisar Render cada 10 s también lo mantiene despierto: ya no tarda en abrir por la mañana.

### 13.2 Instalar el vigilante externo y la página pública (una sola vez)
1. **Automático (desde v2.3.1):** al arrancar, Render ejecuta `server/database/vigilante.sql` en Supabase y copia su `TELEGRAM_BOT_TOKEN`
   (`server/services/vigilanteExterno.service.js`). La primera vez llega a Telegram "🛰️ Vigilante externo instalado".
   En los Logs de Render debe salir `🛰️ Vigilante externo listo en Supabase`. Se apaga con `VIGILANTE_EXTERNO=no`.
   *Manual (solo si el log muestra un error):* Supabase → SQL Editor → pega `vigilante.sql` → Run, y luego
   `update public.vigilante_config set telegram_token = 'TU_TOKEN' where id = 1;`
2. Probar el aviso a mano (opcional): `select public.vigilante_telegram('🧪 Prueba del vigilante externo');`
3. Revisa que vigila: a los 30 s, `select * from public.vigilante_revisiones order by cuando desc limit 5;` debe mostrar filas con `ok = true`.
4. **Clave pública:** Supabase → *Project Settings → API Keys* → copia la *Publishable key* (o la *anon public*) y pégala en `docs/config.js`
   (`supabaseClavePublica`). Esa clave está hecha para páginas web: solo deja leer el historial del vigilante.
5. **GitHub Pages:** GitHub → repositorio → *Settings → Pages* → *Source: Deploy from a branch* → rama `main`, carpeta **`/docs`** → *Save*.
   A los 1–2 minutos abre https://unmangeablealore.github.io/turnos-ganagana/.
6. **(Opcional) UptimeRobot:** uptimerobot.com → *Add New Monitor* → HTTP(s) → `https://turnos-ganagana.onrender.com/api/salud` → intervalo 5 min → alerta a tu correo.

> GitHub Pages gratis solo funciona con el repositorio **público**. Si algún día se hace privado, la página externa se puede publicar
> en Netlify o Cloudflare Pages (gratis) apuntando a la carpeta `docs/`.

### 13.3 Guía de emergencia (qué hacer, en orden)

**A. Llega "🚨 EL TURNERO NO RESPONDE" (vigilante externo)**
1. Abre la página de estado externa: confirma que sigue caído y desde cuándo.
2. Mira https://status.render.com: si Render tiene una caída general, solo queda esperar (los turnos de papel siguen; anota los números).
3. Si Render está bien: *dashboard.render.com → turnos-ganagana → Logs*. Busca la última línea roja.
4. Si el último deploy dice **Failed**: *Manual Deploy → Deploy latest commit*. Si vuelve a fallar, el último cambio rompió algo: en *Events*,
   haz *Rollback* al deploy anterior que funcionaba.
5. Si dice que se quedó sin memoria (*Out of memory*): *Manual Deploy → Restart*.
6. Cuando vuelva, llega "✅ El turnero volvió a responder". Las cajas y la TV se reconectan solas; si no, recarga con F5.

**B. "🚨 Base de datos (Supabase): FALLA"**
- El turnero **sigue funcionando** con el archivo local y sube los turnos cuando Supabase vuelve. No hay que hacer nada urgente.
- Revisa supabase.com/dashboard: si el proyecto dice *Paused*, pulsa *Restore*. Revisa también https://status.supabase.com.

**C. "🚨 Pantalla de la TV: FALLA"** (solo en horario)
- La TV se apagó, perdió internet o cerró la página. Enciende el equipo (se abre solo con `pantalla-tv.bat`) o abre `/pantalla`.

**D. "🚨 Cajas: FALLA · sin respuesta: Caja N"**
- Ese equipo perdió internet o se colgó. Revisa el cable/Wi-Fi y recarga con F5. Si dice *"Caja no disponible"*, en el panel: *Liberar caja*.

**E. "🚨 Tiempo real: FALLA"** → *Render → Manual Deploy → Restart*.

**F. La página de estado externa dice "Sin datos del vigilante"** → el vigilante de Supabase no está corriendo:
en el SQL Editor, `select * from cron.job;` debe mostrar `vigilante-turnero`. Si no, vuelve a ejecutar `vigilante.sql`.

### 13.4 Soporte (tú y yo)
- Yo (el asistente) **no puedo vigilar 24/7 ni recibir las alertas**: solo trabajo cuando abres el chat. Los vigilantes y esta guía cubren ese tiempo.
- Cuando escribas al chat de soporte, **pega el diagnóstico**: `/admin/estado` → **📋 Copiar diagnóstico** (si Render está caído:
  una captura de la página de estado externa y de los Logs de Render). Con eso sé al instante qué componente falló, desde cuándo y qué avisos hubo.
- Después de cada incidente, anótalo en [Historial de cambios](#14-historial-de-cambios) si hubo que cambiar algo.

### 13.5 Problemas comunes

| Problema | Solución |
|---|---|
| Render tarda ~30 s en abrir | El plan gratis se duerme sin visitas. Espera y recarga. |
| Veo la versión anterior | Recarga con **Ctrl + F5**. |
| La caja se traba (PC viejo / todo en uno) | Abre la página una vez con `?animaciones=no` al final. El equipo lo recuerda. |
| *"Caja X no disponible"* | Otro equipo la tiene abierta. Espera ~15 s o pide al administrador *Liberar caja*. |
| La caja no deja llamar | Revisa si tiene una ayuda que la detiene (aparece en pantalla; un admin puede soltarla con *🔓 Soltar caja*) o si está desactivada. |
| La TV no suena | Abre la pantalla con `herramientas/pantalla-tv.bat` o toca la pantalla una vez; sube el volumen. Si el TV no tiene voz, usa un dispositivo con Chrome. |
| No entro al admin | Revisa usuario y contraseña; espera unos minutos si hubo muchos intentos. ¿La olvidaste? Sección 5.1. |
| El panel dice "Desconectado" | Recarga la página; revisa internet. |
| Reportes sin datos de meses anteriores | Los turnos se guardan 1 año desde el 2 de diciembre de 2026; antes se borraban a los 7 días. |
| Telegram: "El bot todavía no está activo" | Falta `TELEGRAM_BOT_TOKEN` en Render o está mal copiado (revisa los Logs). |
| Telegram: no llegan alertas | *Enviarme una prueba*; vuelve a vincular; revisa que el token no esté también en tu PC. |
| "Los turnos NO están en una base de datos permanente" | Falta o falló `DATABASE_URL`. Revisa Render → Environment. |

---

## 14. Historial de cambios

Formato: versión — fecha — qué cambió. El más reciente arriba.

### 2.30 — diciembre de 2026 · Encabezado de la TV más limpio
- Se quitó el texto blanco "GanaGana" que estaba al lado del logo en el encabezado de la TV (`/pantalla`). Quedan el logo a la izquierda y el reloj con "En línea" a la derecha.
- Total: **982 pruebas, 0 fallidas**.

### 2.29 — diciembre de 2026 · Pantalla de actualización más animada
- Se quitó el mensaje de pie *"¡Ya casi! El turnero vuelve solo en unos minutos…"*. Ahora abajo rotan cada 4 s cinco frases amables (tus turnos están a salvo, un cafecito, gracias por la paciencia…).
- Animaciones nuevas: el logo entra con rebote, balotas translúcidas suben flotando por el fondo, las balotas del centro rebotan con sombra, el porcentaje late y a la barra le cruza un destello. Solo usan `transform` y `opacity` (livianas para TV viejas) y se apagan con `?animaciones=no` o si el equipo pide movimiento reducido.
- Total: **982 pruebas, 0 fallidas**.

### 2.28 — diciembre de 2026 · Pantalla de actualización con la imagen de GanaGana
- La pantalla del modo actualización ("parche") ya no es azul estilo Windows (para evitar problemas de marca). Ahora usa el **amarillo del logo de GanaGana**, el logo oficial, el verde de sus letras, **balotas numeradas** que saltan y una barra de progreso verde. Texto: *"Estamos actualizando tu turnero N%"*.
- Se ve bien en TV, caja y celular. Los textos del panel (*Seguridad y horario → 5*) y de `herramientas/parche.js` se actualizaron; el panel no cambió de colores ni estilos.
- Total: **982 pruebas, 0 fallidas**.

### 2.27 — diciembre de 2026 · El aviso de "voces de España" sale solo 30 s al día
- En la TV, el aviso *"Este equipo solo tiene voces de España…"* se muestra como máximo **30 segundos al día**. Recargar la TV no lo reinicia (se guarda en el navegador cuándo apareció hoy); al día siguiente vuelve a salir 30 s. Probado en Chrome.
- Total: **982 pruebas, 0 fallidas**.

### 2.26 — diciembre de 2026 · Hasta 20 cajas y una caja = una asesora
- **Hasta 20 cajas** (antes 12). Probado con `server/tests/masiva.js`: 20 cajas llamando sin parar, 2 TV y el panel, sin turnos repetidos ni saltados; el turno aparece en la TV en ~10 ms.
- **Una caja es de una sola asesora:** antes, si la dueña de una caja salía, otra asesora sin caja podía abrirla y la caja quedaba asignada a las dos. Ahora no puede ("La Caja N es de otra asesora"): el administrador se la asigna en *Asesoras → Su caja* y a la anterior se le quita sola (si la tenía abierta, se le cierra con aviso).
- **Los PIN equivocados ya no bloquean a toda la oficina:** el límite por IP (todas las asesoras salen por la misma IP) sube de 20 a 60 fallos por minuto. Quien intenta adivinar el PIN de una asesora lo sigue frenando el bloqueo **por cédula** (5 fallos → 5 min, y se alarga). El límite de registros por IP sube de 20 a 40 cada 10 min.
- Prueba nueva `masiva.js` (45; total **982 pruebas, 0 fallidas**): 24 asesoras (20 en caja + 4 de relevo), inicio de jornada, jornada intensa, PIN equivocados, cambio de turno y corte de red.

### 2.25 — diciembre de 2026 · Revisión final para la entrega
- **Arreglo:** una TV o una caja se marcaba como *falla* (y mandaba alerta) si un solo latido llegaba tarde: el latido sale cada 10 s y el límite era 15 s. Ahora es 35 s (3 latidos perdidos seguidos), así que una pestaña en segundo plano o un corte corto de red ya no da falsa alarma. Una caída real se sigue detectando en menos de un minuto.
- **Revisión de seguridad:** no hay claves ni datos personales en el código ni en el historial de git (`credenciales/.env` y `administradores.json` nunca se subieron); las únicas claves escritas son las de prueba públicas de Google, solo para desarrollo. En Render no se exponen archivos internos, mapas de código ni rutas privadas sin sesión, y están activas las cabeceras de seguridad (CSP, HSTS, nosniff, X-Frame-Options).
- **Calidad:** TypeScript estricto sin errores, 0 vulnerabilidades en dependencias, sin `eval`, HTML inyectado, `catch` vacíos, `any` ni SQL armado con texto.
- `render.yaml` menciona `MANTENIMIENTO_TOKEN` entre las variables opcionales.
- Total: **934 pruebas, 0 fallidas**.

### 2.24 — diciembre de 2026 · Avisos de la TV ordenados
- Los avisos de la pantalla pública (sin voz, solo voces de España, voz bloqueada) salían uno encima del otro. Ahora se **apilan** sin taparse.
- El aviso rojo ahora explica la causa: *"El navegador bloqueó la voz. Para que hable sola, abre esta TV con herramientas/pantalla-tv.bat (o toca la pantalla una vez)"*. Con el .bat (Edge) no sale ningún aviso.
- El aviso de cookies ya no aparece en `/pantalla` (nadie lo va a tocar en la TV).
- Total: **934 pruebas, 0 fallidas**.

### 2.23 — diciembre de 2026 · Se entra siempre con el botón "Entrar"
- Antes, con el PIN bueno se entraba sola al escribir el 4.º número, y con el PIN malo había que pulsar *Entrar*: el mismo formulario se comportaba distinto. Ahora **siempre** se pulsa **Entrar** (o la tecla Enter), con el PIN bueno o malo.
- Esto también elimina del todo el riesgo de entrar sin querer si el navegador rellena el PIN.
- Pruebas: `acceso.js` 49 (PIN bueno sin entrar sola, PIN malo, error y luego PIN bueno). Total: **934 pruebas, 0 fallidas**.

### 2.22 — diciembre de 2026 · Arreglo: después de Salir, el navegador volvía a meter a la asesora
- **Causa:** las casillas del PIN eran campos de *contraseña*; Edge/Chrome guardaban la cédula y el PIN y, al volver a la pantalla de acceso tras **Salir**, los rellenaban solos. Como el PIN se envía al completar 4 números, la asesora entraba sin querer.
- **Arreglo:** las casillas ya no son de tipo contraseña (los puntos se dibujan con CSS) y la cédula no se ofrece como "usuario": el navegador ya no guarda ni rellena el PIN.
  Además, el envío automático solo ocurre si el 4.º número se **teclea** (si llega pegado o rellenado, hay que pulsar *Entrar*).
- Si en un equipo ya quedó guardado el PIN: Edge → *Configuración → Perfiles → Contraseñas* (o `edge://settings/passwords`) y borrar la entrada de *turnos-ganagana.onrender.com*. Ya no se volverá a guardar.
- Pruebas: `acceso.js` 45 (simula el autocompletado del navegador). Total: **930 pruebas, 0 fallidas**.

### 2.21 — diciembre de 2026 · Nuevos sonidos de aviso
- **6 opciones** de sonido al llamar un turno (ding-dong, tres tonos, campana suave, marimba, la campanilla anterior o sin sonido), elegibles en el panel con botón para escucharlas; por defecto **ding-dong**.
- La voz ahora espera exactamente lo que dura el sonido (antes 1 s fijo, y con sonidos más largos se pisaban).
- Probado en Edge, Chrome y Opera GX: suena el aviso y la voz entra ~2,3 s después, completa. Prueba nueva `sonidos.js` (17): mide en un navegador real, sin parlantes, que cada sonido suene fuerte sin distorsionar, dure menos de 3 s y sea distinto de los demás. Total: ** pruebas, 0 fallidas**.

### 2.20 — diciembre de 2026 · Modo actualización ("parche")
- Pantalla azul estilo Windows **"Trabajando en las actualizaciones N%"** en cajas, TV e inicio mientras se hacen cambios; el servidor rechaza turnos, ayudas, registros e inicios de sesión de asesoras (nada se corrompe a mitad de un cambio).
- Se activa desde el panel (*Seguridad y horario → 5*) o con `node herramientas/parche.js on|off|estado` (token `MANTENIMIENTO_TOKEN`); se guarda en Supabase (sobrevive al despliegue), se apaga solo al llegar al tope y al terminar las pantallas se recargan con la versión nueva.
- Durante el reinicio de un despliegue (503 "iniciando") las pantallas también muestran "Instalando la actualización…".
- Prueba nueva `mantenimiento.js` (33, con navegador real). Corregido: el apagado automático no se avisaba si el tope vencía entre dos revisiones del servidor. Total: ** pruebas, 0 fallidas**.

### 2.19 — diciembre de 2026 · Despliegues seguros en Render ("no open ports")
- **Problema:** el despliegue de la 2.18 falló en Render con *"Port scan timeout reached, no open ports detected"*: el servidor cargaba todo (Supabase, tablas, asesoras…) **antes** de abrir el puerto y, si algo se demoraba, Render lo cancelaba.
- **Ahora el puerto se abre al instante** y, mientras carga, todo responde 503 "iniciando" (Render no le pasa visitas hasta que `/api/salud` da 200; la versión anterior sigue atendiendo, nadie nota el despliegue).
- **Cada paso del arranque queda en el log con su tiempo** (`⏳ Arranque: …` / `✔ … (0,2 s)`) y se corta si tarda más de 90 s: si vuelve a fallar, el log de Render dice exactamente cuál.
- **Los cambios de tablas esperan como máximo 15 s un bloqueo** (`lock_timeout`): antes, si la versión anterior tenía una tabla ocupada, el arranque podía quedarse esperando para siempre.
- **En Render, si Supabase no responde al arrancar, NO arranca con datos vacíos** (el contador volvería a A00 y nadie podría entrar): se cierra con un error claro y Render conserva la versión anterior o reintenta. En tu PC sigue arrancando con el archivo.
- Probado con un Postgres real por red (mismo driver que Render): arranque en 1,7 s (primera vez) y 1,2 s (tablas ya creadas).

### 2.18 — diciembre de 2026 · Dos televisores sincronizados
- Probado con **dos TV a la vez**: mismo turno, mismo orden y mismo "antes/después", con menos de 0,01 s de diferencia; también tras una ráfaga de turnos, al recargar una TV y al volverle el internet (se pone al día sola en menos de 1 s).
- **`/pantalla?voz=no`**: segunda TV sin voz ni campanilla (con las dos hablando se medía un desfase de ~80 ms que crecía con la fila: eco).
- El panel **cuenta las TV** conectadas y cuántas tienen voz; en *Seguridad y horario* se indica cuántas hay en la sala y se avisa (estado del sistema y Telegram) si falta una, si ninguna habla o si hablan dos.
- `pantalla-tv.bat 2` (y `2 monitor`) e `instalar-inicio-tv.bat` que pregunta qué TV es el equipo. Nueva prueba `dos-pantallas.js` (15, dos navegadores reales). Total: **926 pruebas, 0 fallidas**.

### 2.17 — diciembre de 2026 · Voz probada en Edge, Chrome y Opera GX
- Se probó la voz llamando un turno real en los tres navegadores (con ventana, como la TV). **Edge**: Salomé de Colombia (natural). **Chrome y Opera GX**: solo tenían las voces de Windows, que en este equipo eran **de España**.
- Si el equipo no tiene ninguna voz latina, se pide pronunciación latina (`es-MX`) y la TV muestra cómo instalarla. Una voz de España guardada se cambia sola por una latina en cuanto exista.
- Voz más clara para sala con ruido: volumen máximo, velocidad 0,9 y tono natural (antes 0,85 y más grave, se oía apagada en parlantes de TV).
- Nuevo `herramientas/instalar-voz-latina.bat`: instala la voz Español (México) de Microsoft en Windows con un doble clic.

### 2.16 — diciembre de 2026 · Acceso más fácil para las asesoras
- **Entrada en un solo paso:** al escribir el 4.º número del PIN se envía solo (cédula + PIN y ya). El cursor pasa solo de la cédula al PIN.
- **La página de inicio "/" lleva a la asesora con sesión directo a SU caja** (ya no le muestra las 4 cajas ni el botón del panel).
- **Aviso de solicitud pendiente:** si se registró en ese equipo y aún no la aprueban, la pantalla de acceso se lo recuerda ("Laura, tu solicitud sigue pendiente…") hasta que entre.
- **Aviso de cookies compacto en el celular:** ocupa 2 líneas (menos del 25 % de la pantalla) y el texto completo se abre con *Ver más*.
- Hallado simulando a una asesora con teclado real, celular incluido. Pruebas: `acceso.js` 41. Total: **849 pruebas, 0 fallidas**.

### 2.15 — diciembre de 2026 · Cada asesora tiene SU caja
- **La primera caja que abre una asesora queda como la suya y no puede usar otra**, ni saliendo y volviendo a iniciar sesión (antes solo se impedía tener dos abiertas a la vez, y al salirse de la 1 podía abrir la 2).
  Si abre el enlace de otra caja, la pantalla la lleva a la suya; con sesión abierta no se muestra *← Inicio*; el servidor también lo rechaza ("Tu caja es la Caja N…").
- El administrador puede **asignar, cambiar o quitar** la caja de cada asesora desde el panel (*Asesoras → Su caja*); si estaba abierta en otra caja, sale de ella con un aviso.
- **El cursor pasa solo de la cédula al PIN** (al completar 10 números, o con Enter para cédulas más cortas), y del registro al nombre. Se encontró simulando a una asesora con teclado real: al escribir la cédula y el PIN seguidos, los 4 números del PIN caían en la cédula y no se podía entrar.
- Pruebas: `asesoras.js` 112 y `acceso.js` 36. Total: **844 pruebas, 0 fallidas**.

### 2.14 — diciembre de 2026 · Dependencias al día, botón Probar GLPI y cierre de sesiones opcional
- **Cero vulnerabilidades** (`npm audit`) en servidor y cliente: React Router 6 → 7, Vite 5 → 7 (+ plugin de React 5) y `ws` actualizado. Se comprobó con las pruebas de navegador real.
- **🎫 Probar GLPI** (panel → *Ayudas de las cajas*): crea un ticket de PRUEBA y dice el número o en qué paso falló (sin mostrar tokens).
- **Cierre de sesiones al cambio de turno, opcional** (panel → *Seguridad y horario* → 1): apagado por defecto (la sesión dura hasta que ella pulse Salir). Si lo activas, cada día a la hora elegida se cierran **todas** las sesiones y las cajas piden cédula y PIN
  (si el servidor estaba reiniciando a esa hora, se cierra apenas vuelva; activarlo después de la hora empieza al día siguiente). También hay **Cerrar todas las sesiones ahora**.
- **Limpieza para la entrega:** se borró código y estilos que ya no se usaban (imports sobrantes, estilos del logo viejo, exportaciones sin uso, llamadas opcionales que ya siempre existen);
  la plantilla `credenciales/ejemplo.env` y la tabla de variables (sección 10) se actualizaron a lo que el código realmente lee; la vigilancia de la TV y las cajas ahora sigue el **horario de servicio del panel**
  (antes usaba uno fijo de 6:00–23:00 aparte).
- Pruebas: `glpi.js` 33 y `panel.js` 79. Total: **825 pruebas, 0 fallidas**.

### 2.13 — diciembre de 2026 · PIN de 4 números para las asesoras (registro corto)
- **El registro y la entrada usan un PIN de 4 números** en 4 casillas (como las apps de banco): cédula + nombre + PIN al registrarse; cédula + PIN al entrar. Se acabó la clave larga con repetirla y "mostrar clave".
- **Por qué es seguro aunque sean 4 números:** (1) el PIN se cifra con una **clave secreta del servidor** (`PIN_SECRET`, o la de sesión) antes de guardarlo: robar la base de datos no basta para descubrirlo;
  (2) están **prohibidos** los PIN fáciles (0000, 1111, 1234, 4321, 2580…) y los últimos 4 de la cédula; (3) el **bloqueo por cédula se alarga**: 5 fallos → 5 min; la siguiente ronda → 30 min → 2 h → 12 h → 24 h (se reinicia al entrar bien o tras 24 h sin fallos).
  Además siguen el límite por IP y el aviso por Telegram. Si cambias `PIN_SECRET`/la clave de sesión, todos los PIN dejan de servir y hay que restablecerlos.
- **Restablecer PIN** (administrador): da un PIN temporal de 4 números (una sola vez); al entrar la asesora elige el suyo.
- **Cuentas creadas antes** con clave larga: no entran con el PIN; hay que **restablecerlas** (o rechazarlas y que se registren de nuevo).
- Pruebas: `asesoras.js` 95 (PIN prohibidos, bloqueo que se alarga) y `acceso.js` 34 con las casillas en navegador real. Total: **804 pruebas, 0 fallidas**.

### 2.12 — diciembre de 2026 · Respaldo descargable y límites pensados para una oficina con una sola IP
- **Botón *Descargar respaldo*** (panel → *Seguridad y horario* → 4): baja un JSON con turnos, ayudas, actividad y lista de asesoras. **No incluye claves, huellas de cédula, sesiones ni tokens.**
  El plan gratis de Supabase no guarda copias de seguridad: **descárgalo una vez por semana** y guárdalo fuera del computador (correo de la empresa o USB). Máximo 3 descargas por minuto; queda anotado en *Actividad*.
- **Límites por IP más holgados** (toda la oficina comparte una IP pública): registro 20 por 10 min (antes 5), intentos de entrada fallidos 20 por minuto (antes 8), "olvidé mi clave" 15 por 10 min (antes 5).
  El freno fuerte sigue siendo **por cédula** (5 fallos = 5 minutos bloqueada).
- Regla de trabajo: **no subir cambios (`git push`) en horario de atención**: cada despliegue reinicia el servidor 1–2 minutos (las cajas se reconectan solas y el contador y las sesiones no se pierden, pero hay un corte breve). Subir de noche.
- Pruebas: `panel.js` 63 (respaldo) y `asesoras.js` 88 (respaldo con Postgres). Total: **797 pruebas, 0 fallidas**.

### 2.11 — diciembre de 2026 · Sesión de las asesoras guardada en la base y "¿Olvidaste tu clave?"
- **La sesión de la asesora se guarda en la base de datos** (tabla `asesora_sesiones`; en el archivo si no hay base). Sobrevive a reinicios y despliegues y **no vence por hora**:
  solo se cierra con **Salir**, al cambiar o restablecer la clave, al desactivar o eliminar a la asesora, o tras 180 días sin usarse. La cookie es un código al azar de 400 días (HttpOnly);
  en la base solo queda su huella SHA-256 (no se puede reconstruir la cookie desde la base). Se quitó el cierre automático del cambio de turno (2:00 p. m.).
- **Recuperar la clave:** botón **¿Olvidaste tu clave?** en la pantalla de acceso. Avisa al administrador (marca *🔑 Pidió restablecer su clave* en el panel y mensaje en Telegram, máx. 1 aviso cada 10 min)
  y responde igual exista o no la cédula. El administrador confirma la identidad y usa *Restablecer clave* (clave temporal de un solo uso; al entrar la asesora elige una nueva y se cierran sus otras sesiones).
- Pruebas: `asesoras.js` pasa a 86 (sesión tras reiniciar con archivo y con Postgres, cookie persistente, cierre de sesiones, olvidé mi clave) y `acceso.js` a 34. Total: **797 pruebas, 0 fallidas**.

### 2.10 — diciembre de 2026 · Cuentas de asesoras, horario de servicio y red autorizada
- **Las asesoras entran con cédula y clave** (registro con aprobación del administrador). La cédula no se guarda: solo una huella cifrada y los 3 últimos dígitos (Ley 1581).
  (En la 2.10 la sesión vencía a las 2:00 p. m.; desde la 2.11 ya no.) Una asesora = una caja; **Salir** la libera al instante.
  Bloqueo tras 5 intentos fallidos con la misma cédula y límite por IP. El servidor **rechaza** cajas sin sesión (antes cualquiera con el enlace podía llamar turnos).
- **Panel:** secciones *Asesoras* (aprobar, desactivar, restablecer clave, caja actual y turnos de hoy) y *Seguridad y horario* (exigir sesión, horario de servicio, red autorizada).
- **Horario de servicio** (por ejemplo 5:30 a. m. – 10:00 p. m., hora de Colombia): fuera de horario no se llaman turnos ni ayudas, la TV muestra *Fuera de servicio* y la caja se reactiva sola al abrir.
- **Red autorizada:** cajas y TV solo desde las IP de la oficina (se probó que no se puede falsificar con `X-Forwarded-For`).
- Los turnos y las ayudas guardan **el nombre de la asesora**; llega también en el Telegram de las ayudas.
- Colección de **Postman** en `herramientas/postman/` (127 comprobaciones en local, 85 de solo lectura contra Render; ver herramientas/postman/LEEME.md).
- Pruebas nuevas: `asesoras.js` (68), `panel.js` (58), `acceso.js` (29, navegador real). Total: **767 pruebas, 0 fallidas**.

### 2.9 — diciembre de 2026 · Pedir ayuda (reemplaza a "Reportar novedad") y GLPI
- **Botón 🆘 Ayuda** arriba a la derecha de la caja. La asesora elige el tipo con un toque (y, si quiere, escribe qué pasa): **un solo paso**, sin reportar dos veces.
  Funciona **sin turno en atención**. Aviso fijo: no escribir cédulas ni datos personales del cliente.
- **Categorías editables** desde el panel (hasta 8): cada una define si **detiene la caja** o la deja seguir, y si el mensaje es obligatorio. Por defecto:
  *Falla del sistema* (detiene), *Problema con documentos*, *Necesito apoyo presencial* y *Otro* (mensaje obligatorio).
- **Telegram con botones**: 🙋 Voy para allá · ✅ Resuelto · 🔒 Retener / 🔓 Soltar caja. El mensaje se actualiza en el celular de todos los administradores;
  si nadie la toma en 2 minutos, **se repite** (hasta 5 veces). Solo los chats vinculados pueden usar los botones.
- La asesora ve quién va para su caja ("🙋 Laura va para tu caja") y cuándo la resuelven.
- **GLPI**: al pedir ayuda se crea el ticket solo (API REST de GLPI), con seguimientos al tomarla y resolverla; si GLPI falla, la ayuda sale igual y el ticket se
  reintenta solo sin duplicarse. Apagado hasta configurar `GLPI_*` (guía en 5.4).
- Panel: la sección *Gestión de novedades* pasa a **Ayudas de las cajas** (columna Atiende y ticket GLPI) y el editor de categorías; reportes por categoría.
- Se elimina "Reportar novedad". **No se perdió nada**: la base se actualiza sola al arrancar (columnas nuevas, sin borrar datos); las novedades antiguas siguen en el
  historial y las que estaban abiertas siguen deteniendo su caja hasta resolverlas. En el código el modelo se sigue llamando `novedad`.
- Corregido: la ventana de la caja ahora se desliza en pantallas bajas (el botón Cancelar quedaba inalcanzable).
- Pruebas nuevas: `ayuda.js` (45) y `glpi.js` (28); Telegram con botones (38); navegador (68). Total: **612 pruebas, 0 fallidas**.

### 2.6 — diciembre de 2026 · Auditoría de seguridad y pantalla que se activa sola
- **Pantalla de la TV sin intervención:** ya no hay botón *Activar pantalla*; arranca sola. Nuevo `herramientas/pantalla-tv.bat`
  (Edge a pantalla completa con permiso de sonido, perfil propio) e `instalar-inicio-tv.bat` (se abre sola al encender el equipo).
  Probado en Edge: sin el permiso la voz queda bloqueada (`not-allowed`); con el permiso habla sin ningún clic.
  Si otro navegador bloquea el sonido, el primer toque o tecla lo activa.
- **Seguridad (auditoría):**
  - Se quitó la cuenta fija `JUAN-PORRAS` del código (su contraseña estaba publicada en el repositorio). Si una cuenta guardada aún la
    tiene, al arrancar se bloquea con una clave aleatoria y se avisa en el log.
  - **Contraseñas publicadas bloqueadas** (`utils/clavesComprometidas.js`, solo huellas SHA-256): si alguien entra con una, se rechaza (403)
    y la cuenta se bloquea al instante; tampoco se pueden elegir como contraseña nueva. Funciona aunque esté guardada con cualquier cifrado.
  - Un principal puede *Restablecer clave* de otro principal (nunca la propia), para no quedar por fuera.
  - **Salir** anula la sesión en el servidor (una cookie copiada deja de servir).
  - `npm audit fix`: el servidor queda con 0 vulnerabilidades (socket.io / engine.io / ws actualizados).
- Pruebas nuevas: cuenta con contraseña publicada (bloqueo, aviso, restablecer entre principales), cookie copiada tras *Salir*,
  pantalla que abre sola en el navegador real.

### 2.5 — diciembre de 2026 · Google reCAPTCHA y Google listo en producción
- **CAPTCHA cambiado de hCaptcha a Google reCAPTCHA v2** ("No soy un robot"), en el login y en *¿Olvidaste tu contraseña?*. Se verifica en el
  servidor (`services/captcha.service.js`); variables `RECAPTCHA_SITEKEY` / `RECAPTCHA_SECRET` (guía en 5.3). hCaptcha se quitó por completo
  (código, CSP, textos). Sin claves en Render sigue desactivado, como antes.
- **Entrar con Google funcionando en Render** (claves en el Environment Group, ahora vinculado al servicio). El servidor limpia espacios y saltos
  de línea de las claves (evita `invalid_client`).
- Botón **"Continuar con Google"** centrado y animado; mensajes claros al volver al login (correo no vinculado — dice cuál —, no verificado,
  acceso cancelado) y nota "Solo administradores con su Gmail vinculado".
- Pruebas: flujo completo de Google contra un Google simulado (entra, no vinculado, no verificado, código inválido, cancelado) y reCAPTCHA real
  dibujado en el navegador. Suite completa: 452 pruebas, 0 fallidas.

### 2.4 — diciembre de 2026 · Recuperar contraseña y acceso solo con Google
- **¿Olvidaste tu contraseña?** en el login: código de 6 dígitos al Telegram vinculado (`models/recuperacion.model.js`,
  `controllers/recuperacion.controller.js`, `views/admin/RecuperarClave.tsx`). La respuesta es igual exista o no el usuario; 1 código por minuto;
  5 errores anulan el código; máximo 5 intentos por minuto por equipo, con contador propio (no bloquea el login).
- **Restablecer clave** (solo el administrador principal): contraseña temporal de 12 caracteres que se muestra una vez; al entrar se debe cambiar.
- Cambiar, recuperar o restablecer la contraseña **cierra todas las sesiones** anteriores de esa cuenta (huella de la clave en la cookie).
  Quien cambia su propia clave en *Mi cuenta* sigue conectado en su equipo. Al desplegar esta versión todos deben volver a iniciar sesión una vez.
- **GitHub eliminado** del login, de *Mi cuenta* y de *Administradores*; solo queda **Google** (guía de activación en 5.2).
  La columna `github` de la base de datos se conserva sin uso (no se borran datos).
- También en esta entrega: el vigilante externo se instala solo desde Render (2.3.1); la TV desconectada cuenta como *aviso* y la
  disponibilidad solo mide servidor, base de datos y tiempo real (2.3.2); la voz prefiere voces latinas naturales (Salomé/Dalia), más pausada.
- Pruebas nuevas: `recuperacion.js` (70: códigos, Google/GitHub, recuperación, restablecer, sesiones, límites) y 6 en `navegador.js` (55 en total).
  Suite completa: 443 pruebas, 0 fallidas.

### 2.3 — diciembre de 2026 · Estado del sistema, vigilantes y guía de emergencia
**Informe de lo que se hizo**
- **Página `/admin/estado`** (botón 🩺 Estado): estado general y de cada parte (servidor, Supabase con su tiempo de respuesta, tiempo real, TV,
  cajas, Telegram, novedades), línea de tiempo de 24 h, últimos avisos, *Revisar ahora* y *Copiar diagnóstico* para soporte. Se actualiza sola cada 30 s.
- **Vigilante interno** (`server/services/vigilancia.service.js`): revisa todo cada 30 s y avisa por Telegram cuando algo falla (confirmado en
  2 revisiones para no dar falsas alarmas) y cuando se recupera, con el primer paso a seguir. TV y cajas solo en horario (6 a. m.–11 p. m.).
- **Vigilante externo** (`server/database/vigilante.sql`, corre en Supabase): revisa `/api/salud` cada 10 s desde fuera de Render y avisa en
  ≈ 20–30 s si el turnero no responde, y cuando vuelve (con la duración). Guarda historial (3 días) e incidentes. Su configuración y el token son privados.
- **Página de estado externa** (`docs/index.html`, GitHub Pages): abre aunque Render esté caído; lee el vigilante de Supabase.
- `/api/salud` ahora informa el estado general, de la base de datos, la TV y las cajas (sin datos sensibles; siempre responde 200 si el servidor vive).
- **Guía de emergencia** y proceso de soporte en la sección 13.
- Pruebas nuevas: `vigilante.js` (17, con pg_net y pg_cron simulados), avisos de TV en `telegram.js` (27 en total) y la página de estado en `navegador.js` (49).
- **Falta hacer (tú):** instalar `vigilante.sql` en Supabase, poner el token y la clave pública, y activar GitHub Pages (pasos en 13.2).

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
- [ ] **Antes del primer día:** que cada asesora se registre con su **PIN de 4 números** (enlace `…/caja/1?acceso=1`) y aprobarlas y **después** marcar *Exigir cédula y PIN*.
- [ ] **Comando "parche":** copia el valor de `MANTENIMIENTO_TOKEN` de `credenciales/.env` a Render → Environment Group (mismo nombre y valor). Sin eso, el modo actualización solo se activa desde el panel.
- [ ] **Dos TV:** en el equipo de cada TV ejecutar `herramientas/instalar-inicio-tv.bat` (TV 1 / TV 2 / las dos) y poner **2** en *Seguridad y horario* → *Pantallas de la sala*.
- [ ] **Cada semana:** descargar el respaldo (*Seguridad y horario* → 4) y guardarlo fuera del computador.
- [ ] **Comprobar el vigilante externo** (que Render no se duerma): en Supabase → SQL Editor → `select jobname, schedule, active from cron.job;` debe mostrar el trabajo activo, y `select status_code, created from net._http_response order by created desc limit 5;` debe mostrar códigos 200 recientes.
- [ ] Pedir a las asesoras que se **registren** en su caja y **aprobarlas** en el panel (*Asesoras*); luego activar **Exigir cédula y PIN** (*Seguridad y horario*).
- [ ] Activar el **horario de servicio** (5:30 a. m. – 10:00 p. m.) en *Seguridad y horario*.
- [ ] Preguntar al proveedor de internet si la oficina tiene **IP fija**; si sí, activar la **red autorizada** desde la oficina.

- [ ] Confirmar que llegó a Telegram "🛰️ Vigilante externo instalado", poner la clave pública en `docs/config.js` y activar GitHub Pages (sección 13.2).
- [ ] Activar Google: claves en Google Cloud y en Render (sección 5.2); cada administrador vincula su correo en *Mi cuenta*.
- [ ] Borrar `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` de Render si existen (ya no se usan).
- [ ] Crear las claves de Google reCAPTCHA y poner `RECAPTCHA_SITEKEY` y `RECAPTCHA_SECRET` en Render (sección 5.3). Borrar `HCAPTCHA_*` si existen.
- [ ] Vincular el Telegram de cada administrador (el token ya está en Render).
- [ ] Cambiar la contraseña del administrador principal por una más larga (*Mi cuenta*).
- [ ] Generar un secreto nuevo de Google y de reCAPTCHA (se escribieron en el chat) y cambiarlos en Render.
- [ ] Traspasar todas las cuentas a un correo de la empresa (sección 8.2).
- [ ] Conectar GLPI con el área de sistemas (sección 5.4) y pulsar **🎫 Probar GLPI** para ver el ticket de prueba.
- [ ] **Captcha del login del administrador:** crear las claves de Google reCAPTCHA v2 y poner `RECAPTCHA_SITEKEY` y `RECAPTCHA_SECRET` en Render (las variables hoy están como `..._OFF`; renómbralas) — sección 5.3.
- [ ] **Cuentas a un correo de la empresa** (Render, Supabase, GitHub, Google Cloud, Telegram/BotFather, GLPI): sección 8.2. Los avisos de Supabase (pausa, uso) llegan a quien creó la cuenta.
- [ ] Decidir si se mantiene el plan gratis de Render o se pasa a **Starter (≈ 7 USD/mes)** si se agregan más cajas u oficinas.
- [ ] Revisar con administración las categorías de ayuda y cuáles deben detener la caja (panel → *Categorías de ayuda*).
- [ ] Capacitar a las asesoras: el botón 🆘 Ayuda reemplaza a "Reportar novedad" (sección 3).
- [ ] Decidir cómo proteger las cajas (hoy cualquiera con el enlace puede abrir una caja): PIN por caja o solo desde la red de la oficina.
- [ ] En el equipo de la TV: ejecutar `herramientas/instalar-inicio-tv.bat` una vez.
- [ ] Fijar el número real del rollo de papel en el panel antes de abrir.
- [ ] Probar la voz y las animaciones en la Smart TV real.
- [ ] Hacer privado el repositorio de GitHub (el historial antiguo tiene datos del dueño).

---

## 16. Cómo actualizar este README

1. Al terminar un cambio, agrega una entrada **arriba** del [Historial de cambios](#14-historial-de-cambios):
   ```markdown
   ### 2.4 — DD de mes de AAAA · Título corto
   - Qué cambió, en una línea por cambio (lo que ve el usuario primero; lo técnico después).
   ```
   Sube la versión: cambio pequeño o arreglo → `2.9 → 2.10`; cambio grande o algo que cambia la forma de trabajar → `2.x → 3.0`.
2. Actualiza la tabla del inicio (versión y fecha) y cualquier sección afectada (guías, tablas, variables, pruebas).
3. Marca o agrega tareas en [Pendientes](#15-pendientes).
4. Vuelve a crear `DOCUMENTACION.txt` (texto normal, sale de este README):
   ```bash
   node docs/generar-documentacion.js
   ```
   Para pasarlo a Word: copia y pega; las tablas vienen separadas por tabulaciones
   (en Word: seleccionarlas → *Insertar → Tabla → Convertir texto en tabla*).
5. Sube todo junto: `git add -A && git commit -m "..." && git push origin main`.

---

## 17. Plan y registro de pruebas (QA)

Todas las pruebas son automáticas, se corren en el PC contra un servidor local (nunca se ataca a Render: el plan gratis
puede suspenderse por tráfico anormal) y deben dar **0 fallidas** antes de subir a GitHub.

```bash
npm test --prefix server               # pruebas, seguridad, operación, Telegram, vigilante, recuperación y estrés
npm run test:navegador --prefix server # navegador real (Edge/Chrome sin ventana)
npm run test:rendimiento --prefix server
```

### 17.1 Resultado de la entrega (v2.9, diciembre de 2026)

| Suite | Pruebas | Tiempo aprox. | Tipo |
|---|---|---|---|
| `pruebas.js` | 106 | 30 s | Unitarias e integración (formato, voz, validaciones, rutas) |
| `seguridad.js` | 66 | 10 s | Ataques y resiliencia |
| `operacion.js` | 111 | 55 s | Casos de uso del día a día (con Postgres de laboratorio) |
| `telegram.js` | 38 | 25 s | Integración con Telegram simulado (botones, recordatorio) |
| `vigilante.js` | 17 | 5 s | Vigilante externo (SQL de Supabase simulado) |
| `recuperacion.js` | 89 | 15 s | Acceso, Google, recuperación, sesiones |
| `ayuda.js` | 45 | 25 s | Pedir ayuda, categorías, migración de la base antigua |
| `glpi.js` | 33 | 20 s | Integración con GLPI simulado |
| `asesoras.js` | 115 | 25 s | Cuentas de asesoras: registro, aprobación, cédula cifrada, bloqueos, una asesora = una caja |
| `panel.js` | 90 | 15 s | Seguridad y horario: exigir sesión, horario, red autorizada (con IP falsificada) |
| `acceso.js` | 49 |
| `sonidos.js` | 17 | 10 s | Sonidos de aviso medidos en navegador real (volumen, distorsión, duración, que sean distintos) |
| `mantenimiento.js` | 33 | 1 min | Modo actualización: token/panel, bloqueo de turnos y ayudas, tope automático, comando parche y pantalla azul en navegador real |
| `dos-pantallas.js` | 15 | 2 min | Dos TV a la vez en navegadores reales: sincronía, sin eco, recarga, sin internet y aviso si falta una | 40 s | Acceso de asesoras y panel en un navegador real (registro, aprobar, Salir, fuera de horario) |
| `estres.js` | 38 | 2 min | **Pruebas tiranas**: carga, fuzzing, ataques, apagón |
| `masiva.js` | 45 | 2,5 min | **Uso masivo**: 20 cajas y 24 asesoras a la vez |
| `navegador.js` | 68 | 35 s | De punta a punta en un navegador real |
| `rendimiento.js` | 7 | 55 s | PC 6 veces más lento (todo en uno viejos) |
| **Total** | **982** | ≈ 12 min | **0 fallidas** |

### 17.2 Qué se probó (casos de uso y ataques)

**Uso normal (asesoras, TV, administradores)**
- Llamar turnos con F9 y con el botón; **volver a llamar** el turno en atención con F8 y con el botón (no gasta número, espera de 5 s); letras A–E; número que coincide con el rollo; turnos de hoy por caja; reinicio diario a A00.
- TV: ANTES / ACTUAL / DESPUÉS, logo, hora AM/PM, voz latina (Salomé), campanilla, varios turnos seguidos en orden, **se activa sola**.
- Caja sin internet: aviso, la página sigue abriendo, se reconecta sola. Caja ocupada por otro equipo. Caja desactivada o eliminada.
- Ayuda: pedirla con y sin turno, categorías que detienen o no la caja, alerta al panel y a Telegram con botones, recordatorio, tomar, retener / soltar, resolver, ticket en GLPI.
- Panel: fijar número, agregar/quitar cajas, configuración, historial, actividad, reportes día/mes/año, página de estado.
- Acceso: usuario y contraseña, Google (vinculado, no vinculado, no verificado, cancelado), reCAPTCHA, recuperar por Telegram,
  restablecer por el principal, cambiar contraseña, *Salir*.

**Ataques e intentos de tumbarlo (`seguridad.js`, `estres.js`, `recuperacion.js`)**
- Inyección SQL, `<script>`, `__proto__` / `constructor` (contaminación de prototipos), JSON roto, JSON anidado 500 niveles,
  cuerpos de 200 KB, tipos raros (listas, objetos, NaN, números enormes).
- **1025 peticiones HTTP raras** a 24 rutas con 5 métodos: ninguna dio error 500 ni mostró detalles internos.
- **208 eventos basura** en tiempo real a todos los eventos: ninguno llamó, devolvió ni reportó nada; el contador no se movió.
- Saltarse la interfaz con un programa propio: llamar desde una caja ajena, robar una caja ocupada, hacerse pasar por administrador,
  usar *Devolver turno* estando deshabilitado, llamar desde una caja desactivada. Todo rechazado.
- **Carrera:** 4 cajas llamando a la vez (100 turnos): ningún número repetido ni saltado. Triple clic simultáneo: 1 solo turno.
- Inundación: un equipo envía 2000 eventos de golpe → queda desconectado; las cajas reales siguen.
- **Avalancha:** 400 conexiones a la vez desde un equipo → el servidor deja 60 y sigue respondiendo en 2 ms.
- Fuga de memoria: 3 olas de conexiones y cierres → memoria estable (72 → 72 MB).
- Fuerza bruta: login (5 por minuto), código de recuperación (se anula al 5.º error), límite por IP separado del login.
- Sesiones: cookie copiada después de *Salir*, después de cambiar la contraseña, contraseña publicada en el repositorio.
- **Apagón brusco** (kill -9) mientras se llaman turnos: al volver no se pierde ni se repite ningún número; el archivo queda sano.
- Datos dañados: `store.json` corrupto se recupera de la copia; Supabase caído → sigue con el archivo; reinicio de Render.

### 17.3 Mediciones (servidor local, 2000 turnos en el historial)

| Medida | Resultado |
|---|---|
| `/api/estado` con 50 usuarios a la vez (mediana / p95 / máx.) | 67 / 79 / 85 ms |
| `/api/salud` con 400 conexiones abiertas | 2 ms |
| Llamar turno después de la avalancha | 11 ms |
| 100 turnos en 4 cajas a la vez | 10,8 s (límite: anti-rebote de 0,4 s por caja) |
| Memoria del servidor bajo estrés | 72 MB estable (Render Free tiene 512 MB) |

### 17.4 Fallas encontradas y corregidas en esta ronda

| # | Falla | Gravedad | Cómo se corrigió |
|---|---|---|---|
| 1 | Con 400 conexiones el servidor se saturaba (CPU al 100 %, `/api/salud` > 2 s): cada conexión recalculaba todo el historial con conversiones de fecha lentas | Alta | `getEstado` en una sola pasada y día de Colombia con aritmética (verificado igual al anterior en 209 000 fechas). 100 turnos: 35,6 s → 10,8 s |
| 2 | Cada conexión avisaba a todas las demás (≈ 160 000 mensajes con 400 equipos) | Alta | Aviso de presencia agrupado cada 300 ms |
| 3 | Sin tope de conexiones por equipo: un script podía tumbar el turnero | Alta | Máximo 60 conexiones por IP (`MAX_CONEXIONES_IP`) |
| 4 | El contador del tope no bajaba al cortar conexiones sobrantes (el equipo quedaba bloqueado) | Alta (introducida y detectada en esta ronda) | Se escucha la desconexión antes de cortar; prueba de reconexión |
| 5 | *Devolver turno* estaba deshabilitado solo en la pantalla: enviándolo a mano el servidor lo aceptaba | Media | El servidor también lo bloquea (`DEVOLVER_HABILITADO`, apagado) |
| 6 | Errores inesperados se enviaban tal cual a la caja (posibles detalles internos) | Baja | Solo se muestran los mensajes previstos; el resto, un mensaje genérico |
| 7 | Una línea de log por cada conexión y desconexión (llenaba los logs de Render) | Baja | En producción ya no se registran |
| 8 | La ventana de la caja no se deslizaba en pantallas bajas: en un celular pequeño los botones de abajo (Cancelar) quedaban inalcanzables (ya pasaba con las ventanas anteriores) | Media | La ventana se desliza y se centra solo si cabe; prueba en el navegador real |
| — | Rondas anteriores: cuenta fija con contraseña pública, sesión que no se anulaba al salir, librerías con fallas, captcha y Google | — | Ver historial 2.4–2.6 |

### 17.5 Revisión de código (malas prácticas)
- Sin `eval`, sin `innerHTML` / `dangerouslySetInnerHTML`, sin comandos del sistema, sin `catch` vacíos que oculten errores.
- Consultas SQL siempre parametrizadas; validación en navegador **y** servidor; secretos solo en variables de entorno.
- Errores globales capturados (`uncaughtException`, `unhandledRejection`): un fallo no tumba el servicio.
- `npm audit` del servidor: 0 vulnerabilidades.

### 17.6 Riesgos conocidos (aceptados para la entrega)
- **Cajas sin clave:** quien tenga el enlace puede abrir una caja libre. Mitigación actual: una caja solo la usa un equipo a la vez y el
  panel muestra quién está conectado. Mejora propuesta: PIN por caja o solo desde la red de la oficina.
- Plan gratis de Render y Supabase: sin copias de seguridad automáticas y con límites de horas (ver 8.1).
- La voz depende del navegador del equipo de la TV (mejor con Edge y `pantalla-tv.bat`).

### 17.7 Lista de chequeo antes de entregar
- [x] Suite completa en 0 fallidas (612 pruebas).
- [x] Producción revisada: páginas, base de datos, login, Google, rutas privadas (401), cabeceras de seguridad.
- [ ] Prueba en la oficina: 4 cajas reales + TV real durante una jornada.
- [ ] Traspaso de cuentas a la empresa (8.2) y secretos nuevos.
- [ ] Decidir la protección de las cajas (17.6).
