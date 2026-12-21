@echo off
rem ===========================================================================
rem  PANTALLA DE TURNOS (TV) - GanaGana
rem  Abre /pantalla en Microsoft Edge a pantalla completa y CON PERMISO DE SONIDO:
rem  la voz y la campanilla funcionan sin que nadie toque nada.
rem  Usa un perfil propio de Edge (no cierra ni cambia el Edge normal del equipo).
rem  Para salir de la pantalla completa: Alt + F4.
rem
rem  DOS TELEVISORES en la sala (se ven sincronizados; solo la principal habla):
rem    pantalla-tv.bat          TV 1, principal: CON voz
rem    pantalla-tv.bat 2        TV 2: se ve igual, SIN voz ni campanilla (asi no se oye eco)
rem    pantalla-tv.bat 2 monitor   TV 2 en el SEGUNDO monitor del MISMO computador
rem ===========================================================================
set "BASE=https://turnos-ganagana.onrender.com/pantalla"
set "URL=%BASE%"
set "PERFIL=%LOCALAPPDATA%\TurneroGanaGanaTV"
set "POSICION="
if "%~1"=="2" (
  set "URL=%BASE%?voz=no"
  set "PERFIL=%LOCALAPPDATA%\TurneroGanaGanaTV2"
)
rem Segundo monitor: la ventana nace a la derecha del primero (1920 px) y el kiosco la pone en esa pantalla
if /i "%~2"=="monitor" set "POSICION=--window-position=1920,0"
set "EDGE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE%" set "EDGE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE%" (
  echo No se encontro Microsoft Edge en este equipo.
  pause
  exit /b 1
)
rem Espera 20 s por si el equipo acaba de encender y el internet todavia no conecta
timeout /t 20 /nobreak >nul
start "" "%EDGE%" --kiosk "%URL%" --edge-kiosk-type=fullscreen %POSICION% --autoplay-policy=no-user-gesture-required --no-first-run --disable-features=Translate --user-data-dir="%PERFIL%"
