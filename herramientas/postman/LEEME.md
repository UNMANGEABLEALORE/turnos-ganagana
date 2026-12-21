# Colección de Postman — Turnero GanaGana

Archivos:
- `turnero.postman_collection.json` → la colección (68 peticiones, 125 comprobaciones automáticas).
- `local.postman_environment.json` → entorno **Local** (`http://localhost:3001`).
- `render.postman_environment.json` → entorno **Render** (`https://turnos-ganagana.onrender.com`).

## Cómo usarla en Postman
1. **Import** → arrastra los 3 archivos.
2. Arriba a la derecha elige el entorno (**Local** o **Render**).
3. Clic derecho en la colección → **Run collection**.

## Qué hay en cada carpeta
| Carpeta | Qué prueba | ¿Sirve en Render? |
|---|---|---|
| 1. Público y cabeceras | Salud, config (horario y exigir sesión), cabeceras de seguridad, CORS, JSON roto, "olvidé mi clave" sin revelar cuentas | Sí (solo lectura) |
| 2. Sin sesión todo lo privado responde 401 | Todo lo de administración (incluido `/api/seguridad`) y asesoras sin sesión; cookies falsas | Sí (solo lectura) |
| 3. Flujo de asesoras | Registro, aprobación, entrar, sesión de meses, cambiar clave, salir, olvidé mi clave, restablecer, desactivar y borrar | **Solo local** (crea y borra datos) |

La carpeta 3 necesita el administrador: en el entorno Local pon la variable `adminPass` (la contraseña del administrador de tu PC).

## Desde la terminal (Newman)
```
npx newman run herramientas/postman/turnero.postman_collection.json --env-var baseUrl=https://turnos-ganagana.onrender.com --folder "1. Público y cabeceras (solo lectura, sirve en Render)" --folder "2. Sin sesión todo lo privado responde 401"
```