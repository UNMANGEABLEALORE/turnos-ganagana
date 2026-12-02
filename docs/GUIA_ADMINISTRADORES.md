# Guía para administradores – Turnero GanaGana

## 1. Entrar al panel
1. Abre https://turnos-ganagana.onrender.com/admin
2. Escribe tu **usuario** y **contraseña** y resuelve el captcha si aparece.
3. La sesión dura 8 horas. Al terminar, pulsa **Cerrar sesión**, sobre todo en equipos compartidos.
4. Tras varios intentos fallidos el sistema te bloquea unos minutos. Es una protección, espera y reintenta.

## 2. Qué ves en el panel
- **Tarjetas de cajas:** conectada o no, último turno llamado, botón para activar/desactivar y para **liberar** (expulsa a quien la usa).
- **Pantalla pública:** si el televisor está conectado.
- **Contador Global:** cuántos turnos se han llamado **hoy** (empieza de cero cada día) y cuál es el próximo número. Cada caja también muestra sus turnos de hoy. La numeración A/B/C no se reinicia con el día.
- **Estado del sistema:** hora de Colombia, horario de operación y si la base de datos (Supabase) responde.

## 3. Tareas de cada día
**Fijar el número actual** (para coincidir con el rollo de papel): escribe el turno, por ejemplo `C23`, y confirma. El próximo llamado será C23. Solo letras A, B, C, D y E, y números 00 a 99 (después de E99 vuelve a A00).

**Activar / desactivar una caja:** una caja desactivada no puede llamar turnos.

**Liberar una caja:** úsalo si una asesora se fue y dejó la caja ocupada, o si el equipo falló.

**Agregar o quitar cajas:** el panel permite hasta 12. Al agregar, te da el link de la caja nueva para enviarlo a la asesora. Al quitar la última caja, si una asesora la estaba usando, se le cierra al instante y ya no puede llamar turnos.

**Reiniciar contador:** vuelve el número a A00. Úsalo solo si estás seguro.

**Volumen y voz de la TV:** se cambia en la configuración del panel.

**Gestión de novedades:** cuando una asesora reporta un problema con un turno, arriba del panel aparece al instante la alerta naranja **"Hay N novedades sin liberar"**. Pulsa **Ver novedades**:
1. En la tabla ves turno, caja, fecha y hora, descripción y estado (Pendiente de revisión · En revisión · Solucionado · Liberado).
2. Pulsa **Gestionar**, lee la descripción y escribe la solución o un comentario.
3. **Guardar estado** solo cambia el estado (la caja sigue retenida).
4. **RESOLVER Y LIBERAR TURNO** guarda la solución, la fecha y quién autorizó, y suelta la caja: la asesora recibe el aviso y continúa con **el mismo número** (no se crea ni se llama otro turno).
5. En "Historial completo" quedan todas las novedades; nunca se borran.

## 4. Pantalla del televisor (Smart TV)
1. Abre https://turnos-ganagana.onrender.com/pantalla en el navegador de la TV.
2. Pulsa en cualquier parte de la pantalla una vez para **activar el sonido**: los navegadores bloquean la voz hasta que alguien interactúa.
3. Pantalla completa (F11 o la opción del navegador) y desactiva el apagado automático de la TV.
4. Cada turno se anuncia máximo 2 veces. La hora se muestra en formato 12 h (5:54 PM).

## 5. Administradores
- Solo el **administrador principal** crea o elimina administradores (nombre real, usuario de 4 a 24 caracteres, contraseña segura).
- Cuando eliminas a un administrador, su sesión se cierra al instante y vuelve al login con un aviso.
- Las asesoras pueden devolver su último turno con F8 (con confirmación). Queda borrado del historial y el número se reutiliza.
- Cada persona debe usar **su propio usuario**. Así el reporte de actividad sabe quién hizo qué.
- Cambia tu contraseña desde **Mi cuenta** y usa una larga (mínimo 8 caracteres, con mayúscula y número).

## 6. Reporte de actividad
En el panel: quién entró, qué cambió (fijó número, activó/desactivó cajas, creó administradores, intentos fallidos de acceso), con fecha y hora. Se guarda 90 días. Un administrador normal ve solo lo suyo. El principal ve todo. Nunca se guardan contraseñas.

## 7. Si algo falla
| Síntoma | Qué hacer |
|---|---|
| El panel tarda ~30 s en abrir | Render duerme el servicio si no hay uso. Espera y recarga. |
| Cajas en rojo | Ese equipo perdió internet o cerró la pestaña. |
| La TV no suena | Vuelve a tocar la pantalla y revisa el volumen de la TV. |
| Aviso de base de datos no disponible | Los turnos siguen funcionando y se suben a Supabase al volver la conexión. Si dura mucho, avisa a Juan David. |
| Olvidaste tu contraseña | Pídele al administrador principal que cree de nuevo tu usuario. |

## 8. Seguridad
- No compartas tu clave ni dejes el panel abierto sin vigilancia.
- El sistema bloquea ataques comunes, pero el eslabón débil es una contraseña fácil.
