@echo off
rem ===========================================================================
rem  PANTALLA DE TURNOS (TV) - GanaGana
rem  Abre /pantalla en Microsoft Edge a pantalla completa y CON PERMISO DE SONIDO:
rem  la voz y la campanilla funcionan sin que nadie toque nada.
rem  Usa un perfil propio de Edge (no cierra ni cambia el Edge normal del equipo).
rem  Para salir de la pantalla completa: Alt + F4.
rem ===========================================================================
set "URL=https://turnos-ganagana.onrender.com/pantalla"
set "EDGE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE%" set "EDGE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE%" (
  echo No se encontro Microsoft Edge en este equipo.
  pause
  exit /b 1
)
rem Espera 20 s por si el equipo acaba de encender y el internet todavia no conecta
timeout /t 20 /nobreak >nul
start "" "%EDGE%" --kiosk "%URL%" --edge-kiosk-type=fullscreen --autoplay-policy=no-user-gesture-required --no-first-run --disable-features=Translate --user-data-dir="%LOCALAPPDATA%\TurneroGanaGanaTV"
