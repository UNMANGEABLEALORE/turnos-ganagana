@echo off
rem ===========================================================================
rem  Hace que la PANTALLA DE TURNOS se abra SOLA cada vez que se enciende el equipo de la TV.
rem  Ejecutalo UNA vez en el equipo conectado a la TV (doble clic). No necesita ser administrador.
rem  Para quitarlo: borra "Turnero GanaGana TV.bat" de la carpeta que abre  shell:startup
rem ===========================================================================
set "DESTINO=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\Turnero GanaGana TV.bat"
copy /y "%~dp0pantalla-tv.bat" "%DESTINO%" >nul
if errorlevel 1 (
  echo No se pudo instalar. Copia pantalla-tv.bat a mano en la carpeta: shell:startup
  pause
  exit /b 1
)
echo Listo: la pantalla de turnos se abrira sola al encender este equipo.
echo Ahora se abre una vez para probar...
call "%~dp0pantalla-tv.bat"
